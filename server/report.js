// Builds one "pre-campaign check" report for a Solana token from CoinGecko API data.
// Every number in the report comes from an API response below; nothing is filled in.
// Missing data stays null and the matching check is marked "unknown".
import crypto from "node:crypto";
import { cgGet, resolveMode, apiLabel } from "./cg.js";
import { canonicalJSON } from "../shared/canonical.js";

const NET = "solana";
export const MINT_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

// Thresholds are this project's own choices for "worth a closer look". They are not
// CoinGecko ratings and not a buy/sell signal. They are shown next to every check.
export const THRESHOLDS = {
  gtScoreMin: 50,
  top10MaxPct: 50,
  liquidityMinUsd: 250_000,
  volToLiqMax: 5,
  poolAgeMinDays: 30,
  txPerTraderMax: 10,
  top8HoursMaxPct: 40,
  top3WalletsMaxPct: 50,
};

const n = (v) => (v === null || v === undefined || v === "" || Number.isNaN(Number(v)) ? null : Number(v));
const r2 = (v) => (v === null ? null : Math.round(v * 100) / 100);
const r4 = (v) => (v === null ? null : Math.round(v * 10000) / 10000);
const sig = (v, d = 8) => (v === null ? null : Number(v.toPrecision(d)));
const iso = (d) => new Date(d).toISOString().replace(/\.\d{3}Z$/, "Z");

async function tryCall(calls, path, params, note) {
  try {
    const { json, call, cached } = await cgGet(path, params);
    calls.push({ endpoint: call.endpoint, status: call.status, ok: true, cached: !!cached, note });
    return json;
  } catch (e) {
    const status = e.status ?? null;
    let why = e.message;
    if (status === 401 || status === 403) why = "not available on this API plan or key";
    if (status === 404) why = "no data for this token";
    if (status === 429) why = "rate limited";
    calls.push({ endpoint: e.call?.endpoint || path, status, ok: false, note: `${note}: ${why}` });
    return null;
  }
}

function skip(calls, path, note) {
  calls.push({ endpoint: path, status: null, ok: false, skipped: true, note });
}

function poolRow(p, nowMs) {
  const a = p.attributes;
  const t = a.transactions?.h24 || {};
  const created = a.pool_created_at ? Date.parse(a.pool_created_at) : null;
  const buys = n(t.buys), sells = n(t.sells), uniq = n(t.unique_traders);
  return {
    address: a.address,
    name: a.name,
    dex: p.relationships?.dex?.data?.id ?? null,
    liquidity_usd: r2(n(a.reserve_in_usd)),
    volume_24h_usd: r2(n(a.volume_usd?.h24)),
    created_at: a.pool_created_at ?? null,
    age_days: created ? r2((nowMs - created) / 86_400_000) : null,
    buys_24h: buys,
    sells_24h: sells,
    buyers_24h: n(t.buyers),
    sellers_24h: n(t.sellers),
    unique_traders_24h: uniq,
    txns_per_trader_24h: buys !== null && sells !== null && uniq ? r2((buys + sells) / uniq) : null,
  };
}

function check(id, label, value, valueText, thresholdText, isFlag, why) {
  const status = value === null || value === undefined ? "unknown" : isFlag ? "flag" : "ok";
  return { id, label, value_text: value === null || value === undefined ? "not available" : valueText, threshold_text: thresholdText, status, why };
}

export async function buildReport(mint) {
  if (!MINT_RE.test(mint)) throw Object.assign(new Error("That doesn't look like a Solana token address."), { http: 400 });
  const mode = resolveMode();
  const now = Date.now();
  const calls = [];
  const T = `/onchain/networks/${NET}/tokens/${mint}`;

  // 1. Core token data, in parallel (4 calls).
  const [info, tok, poolsRes, price] = await Promise.all([
    tryCall(calls, `${T}/info`, {}, "GT Score, mint/freeze authority, holder count and top-10 share"),
    tryCall(calls, T, { include: "top_pools" }, "token liquidity, 24h volume, market cap, top pools"),
    tryCall(calls, `${T}/pools`, { page: 1 }, "every listed pool: liquidity, age, buys/sells, unique traders"),
    tryCall(calls, `/onchain/simple/networks/${NET}/token_price/${mint}`, { include_market_cap: true, include_24hr_vol: true, include_total_reserve_in_usd: true }, "cross-check of price, liquidity and 24h volume"),
  ]);
  if (!info && !tok) {
    const auth = calls.some((c) => c.status === 401 || c.status === 403);
    const e = new Error(auth
      ? "The CoinGecko API rejected the request (401/403). Check CG_API_MODE and the API key in .env."
      : "CoinGecko returned no data for this address on Solana. Check the mint address.");
    e.http = auth ? 502 : 404; e.calls = calls; throw e;
  }

  const ia = info?.data?.attributes || {};
  const ta = tok?.data?.attributes || {};
  const sp = price?.data?.attributes || {};

  const pools = (poolsRes?.data || []).map((p) => poolRow(p, now));
  const byLiq = [...pools].sort((a, b) => (b.liquidity_usd ?? 0) - (a.liquidity_usd ?? 0));
  const byVol = [...pools].sort((a, b) => (b.volume_24h_usd ?? 0) - (a.volume_24h_usd ?? 0));
  const deepest = byLiq[0] || null;
  const oldest = pools.filter((p) => p.age_days !== null).sort((a, b) => b.age_days - a.age_days)[0] || null;
  const busiest = byVol[0] || null;

  // 2. Hourly candles for the 3 busiest pools (last 168 hours).
  const ohlcvPools = byVol.slice(0, 3).filter((p) => (p.volume_24h_usd ?? 0) > 0);
  const candleSets = [];
  for (const p of ohlcvPools) {
    const j = await tryCall(calls, `/onchain/networks/${NET}/pools/${p.address}/ohlcv/hour`, { aggregate: 1, limit: 168, currency: "usd" }, `hourly volume, ${p.name}`);
    if (j?.data?.attributes?.ohlcv_list) candleSets.push({ pool: p.address, list: j.data.attributes.ohlcv_list });
  }

  // 3. Recent trades: token-wide on Pro, busiest pool otherwise.
  let tradesJson = null, tradesScope = null;
  if (mode === "pro") {
    tradesJson = await tryCall(calls, `${T}/trades`, {}, "last 300 trades across all pools (paid plans)");
    tradesScope = "token";
  }
  if (!tradesJson && busiest) {
    tradesJson = await tryCall(calls, `/onchain/networks/${NET}/pools/${busiest.address}/trades`, {}, `last 300 trades, ${busiest.name}`);
    tradesScope = tradesJson ? `pool ${busiest.address}` : null;
  }

  // 4. Analyst-plan holder endpoints.
  let topHolders = null, holdersChart = null;
  if (mode === "pro") {
    topHolders = await tryCall(calls, `${T}/top_holders`, { holders: 10 }, "top 10 holder wallets (Analyst+)");
    holdersChart = await tryCall(calls, `${T}/holders_chart`, { days: 7 }, "holder count over 7 days (Analyst+)");
  } else {
    skip(calls, `${T}/top_holders`, `Analyst+ endpoint, skipped in ${mode} mode`);
    skip(calls, `${T}/holders_chart`, `Analyst+ endpoint, skipped in ${mode} mode`);
  }

  // ---------- derive ----------
  const liquidity = n(ta.total_reserve_in_usd) ?? n(sp.total_reserve_in_usd?.[mint]);
  const vol24 = n(ta.volume_usd?.h24) ?? n(sp.h24_volume_usd?.[mint]);
  const volToLiq = liquidity && vol24 !== null ? vol24 / liquidity : null;

  // Activity over the top 5 pools by 24h volume (unique traders are per pool, so the sum can double count).
  const act = byVol.slice(0, 5);
  const sum = (k) => act.reduce((s, p) => (p[k] === null ? s : s + p[k]), 0);
  const actBuys = act.length ? sum("buys_24h") : null;
  const actSells = act.length ? sum("sells_24h") : null;
  const actUniq = act.length ? sum("unique_traders_24h") : null;
  const txPerTrader = actUniq ? (actBuys + actSells) / actUniq : null;

  // Hourly pattern: sum volume per hour across pools; hours with no candle count as zero.
  let hourly = null;
  if (candleSets.length) {
    const byTs = new Map();
    for (const s of candleSets) for (const c of s.list) byTs.set(c[0], (byTs.get(c[0]) || 0) + (n(c[5]) || 0));
    const endHour = Math.floor(now / 3_600_000) * 3600; // current (partial) hour start
    const series = [];
    for (let i = 167; i >= 0; i--) {
      const ts = endHour - i * 3600;
      series.push([ts, r2(byTs.get(ts) || 0)]);
    }
    const total = series.reduce((s, x) => s + x[1], 0);
    const byHour = Array(24).fill(0);
    for (const [ts, v] of series) byHour[new Date(ts * 1000).getUTCHours()] += v;
    const sorted = series.map((x) => x[1]).sort((a, b) => b - a);
    const top8 = sorted.slice(0, 8).reduce((s, v) => s + v, 0);
    const busiestHour = byHour.indexOf(Math.max(...byHour));
    hourly = {
      pools: candleSets.map((s) => s.pool),
      hours: 168,
      window_start: iso(series[0][0] * 1000),
      window_end: iso((endHour + 3600) * 1000),
      total_usd: r2(total),
      series,
      by_hour_utc: byHour.map(r2),
      busiest_hour_utc: busiestHour,
      busiest_hour_share_pct: total ? r2((byHour[busiestHour] / total) * 100) : null,
      top8_hours_share_pct: total ? r2((top8 / total) * 100) : null,
      zero_volume_hours: series.filter((x) => x[1] === 0).length,
    };
  }

  // Trades sample
  let trades = null;
  const tlist = tradesJson?.data || [];
  if (tlist.length) {
    const wallets = new Map();
    let vol = 0, buys = 0, sells = 0, anomalous = 0;
    for (const t of tlist) {
      const a = t.attributes;
      const v = n(a.volume_in_usd) || 0;
      vol += v;
      if (a.kind === "buy") buys++; else if (a.kind === "sell") sells++;
      if (a.is_anomalous) anomalous++;
      const w = wallets.get(a.tx_from_address) || { trades: 0, vol: 0 };
      w.trades++; w.vol += v;
      wallets.set(a.tx_from_address, w);
    }
    const ranked = [...wallets.entries()].sort((a, b) => b[1].vol - a[1].vol);
    const top3vol = ranked.slice(0, 3).reduce((s, [, w]) => s + w.vol, 0);
    const times = tlist.map((t) => Date.parse(t.attributes.block_timestamp)).filter(Boolean);
    trades = {
      scope: tradesScope,
      count: tlist.length,
      oldest: iso(Math.min(...times)),
      newest: iso(Math.max(...times)),
      span_minutes: r2((Math.max(...times) - Math.min(...times)) / 60000),
      volume_usd: r2(vol),
      buys, sells, anomalous,
      unique_wallets: wallets.size,
      trades_per_wallet: r2(tlist.length / wallets.size),
      top3_wallets_volume_share_pct: vol ? r2((top3vol / vol) * 100) : null,
      top3_wallets: ranked.slice(0, 3).map(([addr, w]) => ({ address: addr, trades: w.trades, volume_usd: r2(w.vol) })),
    };
  }

  // Holders
  const dist = ia.holders?.distribution_percentage || {};
  let th = null;
  const thList = topHolders?.data?.attributes?.holders;
  if (Array.isArray(thList) && thList.length) {
    th = {
      last_updated_at: topHolders.data.attributes.last_updated_at ?? null,
      top10_sum_pct: r2(thList.slice(0, 10).reduce((s, h) => s + (n(h.percentage) || 0), 0)),
      list: thList.slice(0, 10).map((h) => ({ rank: h.rank, address: h.address, label: h.label ?? null, percentage: r4(n(h.percentage)) })),
    };
  }
  let hc = null;
  const hcList = holdersChart?.data?.attributes?.token_holders_list;
  if (Array.isArray(hcList) && hcList.length >= 2) {
    const first = hcList[0], last = hcList[hcList.length - 1];
    hc = {
      first: { t: first[0], holders: n(first[1]) },
      last: { t: last[0], holders: n(last[1]) },
      change_pct: n(first[1]) ? r2(((n(last[1]) - n(first[1])) / n(first[1])) * 100) : null,
      points: hcList.length,
    };
  }

  const top10 = th?.top10_sum_pct ?? r2(n(dist.top_10));
  const authText = (v) => (v === "no" ? "revoked" : v === "yes" ? "still active" : v ?? null);
  const H = THRESHOLDS;

  const checks = [
    check("mint_authority", "Mint authority", ia.mint_authority ?? null, authText(ia.mint_authority), "should be revoked",
      ia.mint_authority === "yes", "An active mint authority can create new supply at any time."),
    check("freeze_authority", "Freeze authority", ia.freeze_authority ?? null, authText(ia.freeze_authority), "should be revoked",
      ia.freeze_authority === "yes", "An active freeze authority can freeze holders' token accounts."),
    check("gt_score", "GT Score", n(ia.gt_score), `${r2(n(ia.gt_score))} / 100`, `flag under ${H.gtScoreMin}`,
      n(ia.gt_score) < H.gtScoreMin, "CoinGecko's onchain trust score built from pool, transaction, creation, info and holder data."),
    check("top10", "Top 10 holders' share of supply", top10, `${top10}%`, `flag over ${H.top10MaxPct}%`,
      top10 > H.top10MaxPct, "High concentration means a few wallets can move the market. Some of these wallets may be pools, exchanges or locked treasury."),
    check("liquidity", "Liquidity across all pools", liquidity, `$${Math.round(liquidity ?? 0).toLocaleString("en-US")}`, `flag under $${H.liquidityMinUsd.toLocaleString("en-US")}`,
      liquidity < H.liquidityMinUsd, "Thin liquidity means followers who act on a post move the price a lot."),
    check("vol_liq", "24h volume ÷ liquidity", volToLiq === null ? null : r2(volToLiq), `${r2(volToLiq)}×`, `flag over ${H.volToLiqMax}×`,
      volToLiq > H.volToLiqMax, "Volume far above liquidity can come from bots or wash trading rather than real demand."),
    check("pool_age", "Age of the oldest listed pool", oldest?.age_days ?? null, `${Math.floor(oldest?.age_days ?? 0)} days (deepest pool: ${Math.floor(deepest?.age_days ?? 0)} days)`, `flag under ${H.poolAgeMinDays} days`,
      oldest?.age_days < H.poolAgeMinDays, "A token whose first pool is very new has little trading history to judge from."),
    check("tx_per_trader", "Transactions per unique trader (24h, top 5 pools)", txPerTrader === null ? null : r2(txPerTrader), `${r2(txPerTrader)}`, `flag over ${H.txPerTraderMax}`,
      txPerTrader > H.txPerTraderMax, "Many trades from few wallets points to bots inflating activity."),
    check("hourly_spike", "Share of 7-day volume in the busiest 8 hours", hourly?.top8_hours_share_pct ?? null, `${hourly?.top8_hours_share_pct}%`, `flag over ${H.top8HoursMaxPct}% (even spread ≈ 4.8%)`,
      hourly?.top8_hours_share_pct > H.top8HoursMaxPct, "Volume packed into a few hours often means one push or one event, not steady interest."),
    check("top3_wallets", "Top 3 wallets' share of recent trade volume", trades?.top3_wallets_volume_share_pct ?? null, `${trades?.top3_wallets_volume_share_pct}% of last ${trades?.count} trades (${Math.round(trades?.span_minutes ?? 0)} min)`, `flag over ${H.top3WalletsMaxPct}%`,
      trades?.top3_wallets_volume_share_pct > H.top3WalletsMaxPct, "A few wallets doing most of the volume is worth knowing before you send followers there."),
  ];

  const report = {
    schema: "before-i-shill/report@1",
    generated_at: iso(now),
    network: NET,
    mint,
    data_source: { provider: "CoinGecko API", attribution: "Data by CoinGecko API", mode, label: apiLabel(mode) },
    token: {
      name: ia.name ?? ta.name ?? null,
      symbol: ia.symbol ?? ta.symbol ?? null,
      image_url: ia.image_url ?? ta.image_url ?? null,
      coingecko_coin_id: ia.coingecko_coin_id ?? ta.coingecko_coin_id ?? null,
      gt_verified: ia.gt_verified ?? null,
      categories: ia.categories ?? [],
      twitter_handle: ia.twitter_handle ?? null,
    },
    security: {
      gt_score: r2(n(ia.gt_score)),
      gt_score_details: ia.gt_score_details ?? null,
      mint_authority: ia.mint_authority ?? null,
      freeze_authority: ia.freeze_authority ?? null,
      is_honeypot: ia.is_honeypot ?? null,
      developer_holding_percentage: r2(n(ia.developer_holding_percentage)),
    },
    holders: {
      count: n(ia.holders?.count),
      top_10_pct: r2(n(dist.top_10)),
      pct_11_20: r2(n(dist["11_20"])),
      pct_21_40: r2(n(dist["21_40"])),
      pct_rest: r2(n(dist.rest)),
      last_updated: ia.holders?.last_updated ?? null,
      top_holders: th,
      chart_7d: hc,
    },
    market: {
      price_usd: sig(n(ta.price_usd) ?? n(sp.token_prices?.[mint])),
      market_cap_usd: r2(n(ta.market_cap_usd) ?? n(sp.market_cap_usd?.[mint])),
      fdv_usd: r2(n(ta.fdv_usd)),
      liquidity_usd: r2(liquidity),
      volume_24h_usd: r2(vol24),
      volume_to_liquidity: volToLiq === null ? null : r2(volToLiq),
    },
    pools: byLiq.slice(0, 10),
    pools_listed: pools.length,
    deepest_pool: deepest?.address ?? null,
    oldest_pool: oldest ? { address: oldest.address, name: oldest.name, created_at: oldest.created_at, age_days: oldest.age_days } : null,
    activity_24h: {
      pools_considered: act.length,
      buys: actBuys,
      sells: actSells,
      unique_traders_sum: actUniq,
      txns_per_trader: txPerTrader === null ? null : r2(txPerTrader),
      note: "Unique traders are counted per pool by CoinGecko; a wallet active in two pools is counted twice in the sum.",
    },
    trades_sample: trades,
    hourly,
    thresholds: THRESHOLDS,
    checks,
    summary: {
      flags: checks.filter((c) => c.status === "flag").length,
      ok: checks.filter((c) => c.status === "ok").length,
      unknown: checks.filter((c) => c.status === "unknown").length,
    },
    calls,
    disclaimer: "A pre-campaign data check, not financial advice and not a buy or sell recommendation. Flags use this tool's own thresholds and only say where to look closer.",
  };
  const hash = sha256Hex(canonicalJSON(report));
  return { report, hash };
}

export function sha256Hex(s) {
  return crypto.createHash("sha256").update(s, "utf8").digest("hex");
}
