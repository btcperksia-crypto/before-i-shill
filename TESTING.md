# Test log

All times UTC (same as Lisbon in December). Data from the live CoinGecko API; nothing in here is made up.

## 7 Dec 2026, CoinGecko Pro API (Analyst key), all 10 endpoints returned 200

Also checked: `/ping` 200, `/onchain/networks/solana/pools/{pool}/trades` 200 (300 trades).

### JUP `JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN`, report 18:55:37, sha256 f83c0de0…b0f4
- GT Score 89.61; mint and freeze authority revoked
- 824,930 holders; top 10 hold 64.69% (top_holders: #1 24.78%, #2 24.52%); holders 827,470 → 824,930 over the week (−0.31%)
- liquidity $3,134,298; 24h volume $4,314,559; volume ÷ liquidity 1.38×
- oldest pool 1,033 days; deepest pool JUP/SOL on Meteora, 993 days
- top 5 pools, 24h: 12,661 buys / 11,416 sells, 3,138 unique traders (sum), 7.67 tx per trader
- last 300 token trades covered 5.4 min: 60 wallets, $16,021, top 3 wallets 84.36%
- 7-day volume over 3 busiest pools $34.6M; busiest 8 hours 21.34%; busiest hour 22:00 UTC (10.79%)
- flags: top 10 share, top 3 wallets of recent trades (2 of 10)

### BONK `DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263`, report 18:55:29, sha256 167af969…f5f5
- GT Score 59.42; mint and freeze authority revoked
- 1,015,247 holders; top 10 hold 40.78% (#1 10.40%, #2 9.49%); holders 1,026,978 → 1,015,247 (−1.14%)
- liquidity $1,302,072; 24h volume $1,108,091; volume ÷ liquidity 0.85×
- oldest pool 1,432 days; deepest pool Bonk/SOL on Orca, 220 days
- top 5 pools, 24h: 11,310 buys / 13,273 sells, 5,029 unique traders (sum), 4.89 tx per trader
- last 300 token trades covered 12.2 min: 116 wallets, $7,283, top 3 wallets 54.67%
- 7-day volume $9.74M; busiest 8 hours 51.66%; busiest hour 03:00 UTC (22.55%)
- flags: busiest 8 hours, top 3 wallets of recent trades (2 of 10)

## Receipt flow

- devnet: `requestAirdrop` returns 410 "The RPC faucet is closed on this cluster", so the throwaway key could not be funded. The identical Memo message was simulated on devnet with signature verification off (fee payer = a public, funded devnet address; nothing signed or sent): `err: null`, Memo program logged the receipt, 74,415 compute units.
- localnet (`solana-test-validator` 4.4.2): real sends, then verified through `/api/verify`:
  - BONK `4EKcU3m95DDfS9MML5AE6e5GtBTA5dspqgGjuf3yYZu3yM2gk44FKxV4JD2sd5vVAqtfRRAeGRZBMmY2uBEkCYMQ`: success, hash/mint/time match, signed after report
  - JUP `2iCEPfJB425bo6ZR7jpcqNh962oHW7Jec1Hjgj3xgkYcK6xuF7VEi4FZKsRTtESXJMaNi2RHnLr94exdoPdGng8`: success, hash match
  - fee 5,000 lamports each
- tamper test: changed `top_10_pct` in a stored report → `hash_matches: false`; restored → `true`.
- browser re-hash on the verify page matched the server hash.
- browser wallet signing (Phantom etc.) has not been tested; there is no wallet on the test machine.
