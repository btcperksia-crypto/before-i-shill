// CoinGecko API client (server side only). The key is read from env and only ever
// sent as a request header to CoinGecko. It is never logged and never sent to the browser.
//
// CG_API_MODE:
//   pro    -> https://pro-api.coingecko.com/api/v3   header x-cg-pro-api-key  (Analyst key from the hackathon)
//   demo   -> https://api.coingecko.com/api/v3       header x-cg-demo-api-key (free Demo key)
//   public -> https://api.geckoterminal.com/api/v2   no key; CoinGecko's keyless GeckoTerminal API.
//             Development fallback only: same onchain data, paths without the /onchain prefix,
//             no Analyst endpoints, ~30 calls/min.

const MODES = {
  pro: { base: "https://pro-api.coingecko.com/api/v3", header: "x-cg-pro-api-key", keyEnv: "CG_PRO_API_KEY" },
  demo: { base: "https://api.coingecko.com/api/v3", header: "x-cg-demo-api-key", keyEnv: "CG_DEMO_API_KEY" },
  public: { base: "https://api.geckoterminal.com/api/v2", header: null, keyEnv: null },
};

export function resolveMode() {
  let mode = (process.env.CG_API_MODE || "").trim().toLowerCase();
  if (!mode) mode = process.env.CG_PRO_API_KEY ? "pro" : process.env.CG_DEMO_API_KEY ? "demo" : "public";
  if (!MODES[mode]) throw new Error(`CG_API_MODE must be pro, demo or public (got "${mode}")`);
  const cfg = MODES[mode];
  if (cfg.keyEnv && !process.env[cfg.keyEnv]) {
    throw new Error(`CG_API_MODE=${mode} needs ${cfg.keyEnv} in .env`);
  }
  return mode;
}

const cache = new Map(); // path -> { t, value }
const TTL_MS = 60_000;

export class CgError extends Error {
  constructor(status, path, body) {
    super(`CoinGecko API ${status} on ${path}`);
    this.status = status;
    this.path = path;
    this.body = body;
  }
}

/** Path is always written the Pro way, e.g. /onchain/networks/solana/tokens/{a}/info */
export async function cgGet(path, params = {}) {
  const mode = resolveMode();
  const cfg = MODES[mode];
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== null)).toString();
  const apiPath = mode === "public" ? path.replace(/^\/onchain/, "") : path;
  const url = cfg.base + apiPath + (qs ? "?" + qs : "");
  const shown = path + (qs ? "?" + qs : "");

  const hit = cache.get(url);
  if (hit && Date.now() - hit.t < TTL_MS) return { ...hit.value, cached: true };

  const headers = { accept: "application/json", "user-agent": "before-i-shill/0.1" };
  if (cfg.header) headers[cfg.header] = process.env[cfg.keyEnv];

  const t0 = Date.now();
  let res;
  // Retry on 429 with backoff (the keyless public API allows only a few calls per minute).
  const tries = mode === "public" ? 5 : 3;
  for (let attempt = 0; attempt < tries; attempt++) {
    res = await fetch(url, { headers });
    if (res.status !== 429 || attempt === tries - 1) break;
    const ra = Number(res.headers.get("retry-after"));
    await new Promise((r) => setTimeout(r, ra > 0 ? ra * 1000 : 2000 * 2 ** attempt));
  }
  const ms = Date.now() - t0;
  const call = { endpoint: shown, status: res.status, ms, mode };
  if (!res.ok) {
    let body = "";
    try { body = (await res.text()).slice(0, 300); } catch {}
    const err = new CgError(res.status, shown, body);
    err.call = call;
    throw err;
  }
  const json = await res.json();
  const value = { json, call };
  cache.set(url, { t: Date.now(), value });
  return value;
}

export function apiLabel(mode) {
  return mode === "pro"
    ? "CoinGecko Pro API (pro-api.coingecko.com)"
    : mode === "demo"
      ? "CoinGecko Demo API (api.coingecko.com)"
      : "GeckoTerminal public API by CoinGecko (api.geckoterminal.com), dev fallback";
}
