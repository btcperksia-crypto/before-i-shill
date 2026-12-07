import React from "react";
import { usd, num, pct, short, lisbon } from "./format.js";

const STATUS = { flag: "Look closer", ok: "OK", unknown: "No data" };

export function Attribution({ mode }) {
  return (
    <div className="attrib">
      Data by <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">CoinGecko API</a>
      {mode === "public" && <span className="muted"> · dev fallback: keyless GeckoTerminal API by CoinGecko</span>}
    </div>
  );
}

function HourlyChart({ hourly }) {
  const W = 840, H = 120;
  const max = Math.max(...hourly.series.map((s) => s[1]), 1);
  const bw = W / hourly.series.length;
  const hmax = Math.max(...hourly.by_hour_utc, 1);
  return (
    <div className="charts">
      <div>
        <div className="chart-title">Last 168 hours, volume per hour (USD)</div>
        <svg viewBox={`0 0 ${W} ${H}`} className="chart" preserveAspectRatio="none" role="img" aria-label="hourly volume">
          {hourly.series.map(([ts, v], i) => {
            const h = (v / max) * (H - 4);
            const d = new Date(ts * 1000);
            return (
              <g key={ts}>
                {d.getUTCHours() === 0 && <line x1={i * bw} x2={i * bw} y1={0} y2={H} className="dayline" />}
                <rect x={i * bw + 0.5} y={H - h} width={Math.max(bw - 1, 1)} height={h} className="bar">
                  <title>{`${d.toISOString().slice(0, 13)}:00 UTC · ${usd(v)}`}</title>
                </rect>
              </g>
            );
          })}
        </svg>
        <div className="axis"><span>{lisbon(hourly.window_start)}</span><span>now</span></div>
      </div>
      <div>
        <div className="chart-title">Same 7 days folded by hour of day (UTC)</div>
        <svg viewBox="0 0 240 120" className="chart small" preserveAspectRatio="none">
          {hourly.by_hour_utc.map((v, h) => {
            const hh = (v / hmax) * 112;
            return (
              <rect key={h} x={h * 10 + 1} y={120 - hh} width={8} height={hh} className={h === hourly.busiest_hour_utc ? "bar hot" : "bar"}>
                <title>{`${h}:00 UTC · ${usd(v)}`}</title>
              </rect>
            );
          })}
        </svg>
        <div className="axis"><span>00</span><span>06</span><span>12</span><span>18</span><span>23</span></div>
      </div>
    </div>
  );
}

export default function ReportCard({ report, hash }) {
  const r = report;
  const t = r.token;
  return (
    <article className="card" id="report-card">
      <header className="card-head">
        {t.image_url && <img src={t.image_url} alt="" className="logo" />}
        <div>
          <h2>{t.name} <span className="sym">{t.symbol}</span></h2>
          <div className="muted mono">{r.mint}</div>
          <div className="muted">Checked {lisbon(r.generated_at)} · Solana</div>
        </div>
        <div className={`tally ${r.summary.flags ? "has-flags" : ""}`}>
          <div className="big">{r.summary.flags}<span>/{r.checks.length}</span></div>
          <div>checks say look closer</div>
          {r.summary.unknown > 0 && <div className="muted">{r.summary.unknown} without data</div>}
        </div>
      </header>

      <section>
        <h3>Pre-campaign checklist</h3>
        <ul className="checks">
          {r.checks.map((c) => (
            <li key={c.id} className={c.status}>
              <span className={`pill ${c.status}`}>{STATUS[c.status]}</span>
              <div className="check-body">
                <div><b>{c.label}:</b> {c.value_text} <span className="muted">({c.threshold_text})</span></div>
                <div className="muted small">{c.why}</div>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <div className="grid2">
        <section>
          <h3>Security</h3>
          <dl className="kv">
            <dt>GT Score</dt><dd>{r.security.gt_score ?? "n/a"} / 100</dd>
            <dt>Mint authority</dt><dd>{r.security.mint_authority ?? "n/a"}</dd>
            <dt>Freeze authority</dt><dd>{r.security.freeze_authority ?? "n/a"}</dd>
            <dt>Dev wallet holds</dt><dd>{pct(r.security.developer_holding_percentage)}</dd>
            <dt>Honeypot flag</dt><dd>{r.security.is_honeypot ?? "n/a"}</dd>
          </dl>
          {r.security.gt_score_details && (
            <div className="subscores">
              {Object.entries(r.security.gt_score_details).map(([k, v]) => (
                <div key={k} className="sub"><span>{k}</span><div className="meter"><i style={{ width: `${v}%` }} /></div><span>{Math.round(v)}</span></div>
              ))}
            </div>
          )}
        </section>
        <section>
          <h3>Holders</h3>
          <dl className="kv">
            <dt>Holder count</dt><dd>{num(r.holders.count)}</dd>
            <dt>Top 10</dt><dd>{pct(r.holders.top_10_pct)}</dd>
            <dt>Ranks 11 to 20</dt><dd>{pct(r.holders.pct_11_20)}</dd>
            <dt>Ranks 21 to 40</dt><dd>{pct(r.holders.pct_21_40)}</dd>
            <dt>Everyone else</dt><dd>{pct(r.holders.pct_rest)}</dd>
          </dl>
          <div className="stack">
            <i style={{ width: `${r.holders.top_10_pct || 0}%` }} className="s1" />
            <i style={{ width: `${r.holders.pct_11_20 || 0}%` }} className="s2" />
            <i style={{ width: `${r.holders.pct_21_40 || 0}%` }} className="s3" />
            <i style={{ width: `${r.holders.pct_rest || 0}%` }} className="s4" />
          </div>
          {r.holders.top_holders ? (
            <div className="small">
              <div>Top 10 wallets (top_holders) sum to {r.holders.top_holders.top10_sum_pct}%. Largest:</div>
              <ol className="holders">
                {r.holders.top_holders.list.slice(0, 5).map((h) => (
                  <li key={h.address}>
                    <a className="mono" href={`https://solscan.io/account/${h.address}`} target="_blank" rel="noreferrer">{short(h.address)}</a>
                    {h.label && <span className="muted"> {h.label}</span>} <b>{h.percentage}%</b>
                  </li>
                ))}
              </ol>
              <div className="muted">Unlabelled big wallets can be pools, exchanges, vesting or treasury. Check them on Solscan before you judge.</div>
            </div>
          ) : (
            <div className="muted small">Wallet-level top holders and the 7-day holder chart need the Analyst plan (top_holders, holders_chart).</div>
          )}
          {r.holders.chart_7d && (
            <div className="small">Holders over 7 days: {num(r.holders.chart_7d.first.holders)} → {num(r.holders.chart_7d.last.holders)} ({r.holders.chart_7d.change_pct}%)</div>
          )}
        </section>
      </div>

      <section>
        <h3>Liquidity and volume</h3>
        <div className="stats">
          <div><span>Liquidity, all pools</span><b>{usd(r.market.liquidity_usd)}</b></div>
          <div><span>24h volume</span><b>{usd(r.market.volume_24h_usd)}</b></div>
          <div><span>Volume ÷ liquidity</span><b>{r.market.volume_to_liquidity ?? "n/a"}×</b></div>
          <div><span>Market cap</span><b>{usd(r.market.market_cap_usd)}</b></div>
        </div>
        <table className="pools">
          <thead><tr><th>Pool</th><th>DEX</th><th>Liquidity</th><th>24h vol</th><th>Age</th><th>Buys / sells</th><th>Unique traders</th><th>Tx per trader</th></tr></thead>
          <tbody>
            {r.pools.slice(0, 6).map((p) => (
              <tr key={p.address}>
                <td title={p.address}>{p.name}</td><td>{p.dex}</td><td>{usd(p.liquidity_usd)}</td><td>{usd(p.volume_24h_usd)}</td>
                <td>{p.age_days === null ? "n/a" : `${Math.floor(p.age_days)}d`}</td>
                <td>{num(p.buys_24h)} / {num(p.sells_24h)}</td><td>{num(p.unique_traders_24h)}</td><td>{p.txns_per_trader_24h ?? "n/a"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="muted small">{r.pools_listed} pools listed; top 6 by liquidity shown. Liquidity counts both sides of each pool.</div>
      </section>

      <section>
        <h3>Who is trading</h3>
        <div className="stats">
          <div><span>24h buys / sells (top {r.activity_24h.pools_considered} pools)</span><b>{num(r.activity_24h.buys)} / {num(r.activity_24h.sells)}</b></div>
          <div><span>Unique traders (sum)</span><b>{num(r.activity_24h.unique_traders_sum)}</b></div>
          <div><span>Tx per trader</span><b>{r.activity_24h.txns_per_trader ?? "n/a"}</b></div>
        </div>
        <div className="muted small">{r.activity_24h.note}</div>
        {r.trades_sample ? (
          <p className="small">
            Last {r.trades_sample.count} trades ({r.trades_sample.scope === "token" ? "all pools" : "busiest pool"}, covering {Math.round(r.trades_sample.span_minutes)} min):
            {" "}{r.trades_sample.unique_wallets} wallets, {usd(r.trades_sample.volume_usd)} volume, top 3 wallets did {r.trades_sample.top3_wallets_volume_share_pct}% of it.
          </p>
        ) : (
          <p className="muted small">Recent trades were not available for this check.</p>
        )}
      </section>

      {r.hourly && (
        <section>
          <h3>7-day hourly volume pattern</h3>
          <HourlyChart hourly={r.hourly} />
          <div className="small">
            Busiest 8 of 168 hours carried <b>{r.hourly.top8_hours_share_pct}%</b> of {usd(r.hourly.total_usd)} (even spread would be about 4.8%).
            Busiest hour of day: {String(r.hourly.busiest_hour_utc).padStart(2, "0")}:00 UTC. Hours with no trades: {r.hourly.zero_volume_hours}.
            <span className="muted"> Summed over the {r.hourly.pools.length} busiest pools.</span>
          </div>
        </section>
      )}

      <details className="calls">
        <summary>CoinGecko API calls behind this card ({r.calls.length})</summary>
        <ul>
          {r.calls.map((c, i) => (
            <li key={i}><code className={c.ok ? "ok" : "bad"}>{c.status ?? "skip"}</code> <code>GET {c.endpoint}</code> <span className="muted">{c.note}</span></li>
          ))}
        </ul>
        <div className="muted small">Source: {r.data_source.label}</div>
      </details>

      <footer className="card-foot">
        <Attribution mode={r.data_source.mode} />
        <div className="disclaimer">Not financial advice. {r.disclaimer}</div>
        {hash && <div className="muted mono small">report sha256: {hash}</div>}
      </footer>
    </article>
  );
}
