# Before I Shill

**A pre-campaign check for KOLs on Solana tokens, with a public onchain receipt.**
Track: **Analytics, Data & Media** · CoinGecko × Superteam "Long Tail" hackathon (1 to 15 Dec 2026)
Team: Perksia Herrn ([@BTC_Perksia](https://x.com/BTC_Perksia)) · Repo: https://github.com/btcperksia-crypto/before-i-shill
Demo video (2 min 50 s, on X): https://x.com/BTC_Perksia/status/2131333026755854755

KOLs and KOL managers get paid campaign offers for Solana tokens every week. Before putting your name on one, you want the same handful of facts every time: can the team still mint or freeze, how concentrated are holders, is the liquidity real, who is actually trading, and is the volume steady or one big push. Before I Shill pulls all of that from the CoinGecko API into one card, then lets you sign a Solana Memo transaction that records the report's hash, so your followers can verify *you checked before you posted*.

It never says buy or sell, makes no price predictions, and is **not financial advice**. Flags use this tool's own thresholds and only say where to look closer.

Data by [CoinGecko API](https://www.coingecko.com/en/api). In the app, "Data by CoinGecko API" is shown in the footer of every page and at the bottom of every report card, including the report shown on the Verify page.

## Screenshots

| | |
|---|---|
| ![JUP report card](docs/screenshots/02-jup-report-card.png) | ![BONK report card](docs/screenshots/05-bonk-report-card.png) |
| JUP report card: 10 checks, 2 say "look closer" | BONK report card: different flags on a different token |
| ![receipt panel](docs/screenshots/03-jup-receipt-panel.png) | ![verify page](docs/screenshots/06-verify-receipt.png) |
| Receipt panel with the exact Memo text | Verify page: receipt read back from Solana (local validator) and re-hashed |

## What's in a check

| Section | What it shows |
|---|---|
| Checklist | 10 checks, each marked OK / Look closer / No data, with the threshold and why it matters |
| Security | GT Score and its 5 sub-scores, mint and freeze authority, dev wallet share, honeypot field |
| Holders | holder count, top 10 / 11 to 20 / 21 to 40 / rest distribution, the 5 largest wallets with Solscan links, 7-day holder count change |
| Liquidity and volume | liquidity across all pools, 24h volume, volume ÷ liquidity, market cap, top pools with age, buys/sells, unique traders, tx per trader |
| Who is trading | 24h buys/sells/unique traders over the 5 busiest pools, and the last 300 trades: unique wallets and the top 3 wallets' share of volume |
| 7-day hourly pattern | 168 hourly volume bars summed over the 3 busiest pools, the same week folded by hour of day, and the share of volume in the busiest 8 hours |
| API calls | every CoinGecko call behind the card, with status |

Then the receipt: connect a wallet, sign one Memo transaction, get an explorer link. The **Verify** page takes any signature, reads it from Solana, and re-hashes the saved report on the server *and* in your browser.

## Setup

Requires Node 20+ (tested on Node 24).

```bash
git clone https://github.com/btcperksia-crypto/before-i-shill.git && cd before-i-shill
npm install
cp .env.example .env      # then put your key in .env (see below)
npm run dev               # API on :8787, app on http://localhost:5173
```

Production-style run (one process, serves the built app):

```bash
npm run build
npm start                 # http://localhost:8787
```

`.env`:

| Variable | Meaning |
|---|---|
| `CG_API_MODE` | `pro`, `demo` or `public`. Empty = auto (pro if `CG_PRO_API_KEY` is set, else demo if `CG_DEMO_API_KEY`, else public) |
| `CG_PRO_API_KEY` | CoinGecko Pro/Analyst key. Sent only as the `x-cg-pro-api-key` header from the server |
| `CG_DEMO_API_KEY` | Free Demo key (`x-cg-demo-api-key`). Top holders, holder chart and token trades are skipped |
| `SOLANA_CLUSTER` | `devnet` (default) or `mainnet-beta` for receipts. `localnet` for a local `solana-test-validator` |
| `SOLANA_RPC_URL` | optional server-side RPC for verification (can hold a provider key; never sent to the browser) |
| `SOLANA_PUBLIC_RPC_URL` | optional RPC for the browser wallet flow |

`public` mode uses CoinGecko's keyless GeckoTerminal API and exists only so the app runs without a key during development.

Other scripts:

```bash
npm run smoke                       # builds JUP and BONK reports from the API and prints every check
npm run devnet-selftest -- <mint>   # report -> Memo tx with a throwaway keypair -> send -> verify (needs devnet SOL)
SELFTEST_CLUSTER=localnet npm run devnet-selftest -- <mint>   # same, against solana-test-validator
```

Receipts without devnet SOL (local validator, how the demo was recorded):

```bash
solana-test-validator --reset                       # Solana CLI, RPC on 127.0.0.1:8899
SOLANA_CLUSTER=localnet npm start                   # app and verify page now use localnet
SELFTEST_CLUSTER=localnet npm run devnet-selftest   # sends a real Memo receipt there and verifies it
```

There is no hosted version yet; a judge runs it locally with their own CoinGecko key in `.env`.

## How CoinGecko API is used

All calls go from the Node server (`server/cg.js`) to `https://pro-api.coingecko.com/api/v3` with `x-cg-pro-api-key`. The browser only talks to this server, so the key never reaches client code. Responses are cached for 60 seconds. One check costs 10 calls.

| Endpoint | Why it's used |
|---|---|
| `GET /onchain/networks/solana/tokens/{address}/info` | GT Score and sub-scores, `mint_authority`, `freeze_authority`, holder count and top-10 / 11-20 / 21-40 / rest distribution, dev holding. Drives 4 of the 10 checks |
| `GET /onchain/networks/solana/tokens/{address}?include=top_pools` | Token-level liquidity (`total_reserve_in_usd`), 24h volume and market cap for the volume ÷ liquidity check |
| `GET /onchain/networks/solana/tokens/{address}/pools` | Every listed pool: liquidity, creation date, 24h buys, sells, buyers, sellers, unique traders. Gives pool age, tx per trader and picks which pools get candles and trades |
| `GET /onchain/simple/networks/solana/token_price/{address}` | Cross-check of price, market cap, liquidity and 24h volume (fallback when the token call lacks a field) |
| `GET /onchain/networks/solana/pools/{pool}/ohlcv/hour?limit=168` | Hourly volume for the 3 busiest pools over 7 days → the hourly pattern and the "busiest 8 hours" check |
| `GET /onchain/networks/solana/tokens/{address}/trades` | Last 300 trades across all pools → unique wallets and the top 3 wallets' share of volume (paid plans) |
| `GET /onchain/networks/solana/pools/{pool}/trades` | Same, from the busiest pool, used when token trades aren't available (Demo) |
| `GET /onchain/networks/solana/tokens/{address}/top_holders?holders=10` | The actual largest wallets (Analyst+), shown with Solscan links, and their summed share |
| `GET /onchain/networks/solana/tokens/{address}/holders_chart?days=7` | Holder count change over the week (Analyst+) |

The data decides the card: every check is computed from these responses, and a field the API doesn't return stays "No data" instead of being guessed.

## How Solana is used

1. **Onchain data.** Every number is Solana onchain data (pools, trades, holders, token authorities) served by CoinGecko's onchain API.
2. **Wallet connection.** `@solana/wallet-adapter-react` with Wallet Standard, so Phantom, Solflare, Backpack and other standard wallets show up automatically.
3. **Receipt transaction.** The user signs one transaction to the SPL Memo program (`MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr`) with this memo:

   ```
   before-i-shill v1 mint=<token mint> report=sha256:<64 hex> t=<report time, UTC>
   ```

   The hash is SHA-256 over the report's canonical JSON (keys sorted, `shared/canonical.js`). The report itself is stored by the server under its hash and can be downloaded as JSON. No tokens move; the cost is the network fee (5,000 lamports in our tests). The memo uses about 75k compute units.
4. **Verify page.** Reads the transaction with `getParsedTransaction`, checks it succeeded, parses the memo, loads the report with that hash, re-hashes it on the server and again in the browser (Web Crypto), and checks that the mint and time match and that the signature came after the report. Anyone can also paste a downloaded report JSON to hash it locally. Changing a single number in a stored report makes the hash check fail (tested).

Devnet is the default; set `SOLANA_CLUSTER=mainnet-beta` for real receipts.

## What's new

Everything here was built from 7 Dec 2026, during the hackathon. It is not based on a builder kit recipe; it shares no code with the kit.

## Testing status

What was tested and what was not, stated plainly:

- **CoinGecko data:** all 10 endpoints return 200 on the Pro API (Analyst key); `npm run smoke` builds JUP and BONK reports end to end. See [TESTING.md](TESTING.md).
- **Receipts:** real Memo transactions were sent and verified only on a local `solana-test-validator` (127.0.0.1:8899). The public devnet faucet refused scripted airdrops (HTTP 410, "faucet is closed"), so on devnet the identical Memo message was only simulated.
- **Wallets:** signing with Phantom, Solflare or another browser wallet has **not** been tested; there is no wallet extension on the test machine. The receipt in the demo video was signed in the real UI by a headless Wallet Standard test signer with a throwaway key, on the local validator.
- **Tamper check:** editing one number in a stored or pasted report makes the hash check fail (tested in the UI and through `/api/verify`).

## Limits

- **The flags are heuristics.** Thresholds (`server/report.js`, `THRESHOLDS`) are this project's choices, not CoinGecko ratings. A big holder can be a pool, exchange, vesting contract or treasury; the card says so.
- **Top 3 wallets of the last 300 trades** covers only a few minutes on busy tokens (5 to 12 minutes for JUP and BONK in testing), so it moves a lot from one run to the next.
- **Unique traders** are counted per pool by CoinGecko, so the sum across pools can double count a wallet.
- **Hourly pattern** uses the 3 busiest pools, not every pool.
- **Receipts prove a check happened,** not that the token is good. The receipt shows what the data said at that moment and who signed.
- **Report storage** is a local folder (`data/reports/`). A hosted version needs persistent storage; without it, a receipt still verifies against a downloaded report JSON.
- The public devnet faucet refuses scripted airdrops, so the self-test's real sends were done on a local `solana-test-validator`; devnet was tested by simulation. A wallet with devnet SOL from faucet.solana.com sends real devnet receipts from the UI.
- Not financial advice. No price predictions. No buy or sell calls.

## Project layout

```
server/index.js     Express API: /api/report, /api/reports/:hash, /api/verify/:sig, /api/config
server/cg.js        CoinGecko client (pro / demo / public), key from env only
server/report.js    builds the report and the 10 checks
server/solana.js    reads receipts back from Solana
shared/memo.js      memo format, Memo instruction, explorer links (browser + server + scripts)
shared/canonical.js canonical JSON for hashing (browser + server)
src/                React app (Vite): check page, report card, receipt panel, verify page
scripts/            smoke test and receipt self-test
```

## License

MIT
