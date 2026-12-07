// Builds reports straight from the CoinGecko API (no server needed) and prints the key numbers.
// Usage: npm run smoke -- [mint ...]   (defaults: JUP and BONK)
import "dotenv/config";
import { buildReport } from "../server/report.js";

const mints = process.argv.slice(2).length ? process.argv.slice(2) : [
  "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", // JUP
  "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", // BONK
];
for (const m of mints) {
  const { report: r, hash } = await buildReport(m);
  console.log(`\n${r.token.name} (${r.token.symbol}) ${m}`);
  console.log(`generated ${r.generated_at} via ${r.data_source.label}`);
  console.log(`report sha256 ${hash}`);
  for (const c of r.checks) console.log(`  [${c.status.padEnd(7)}] ${c.label}: ${c.value_text}`);
  const failed = r.calls.filter((c) => !c.ok);
  console.log(`  API calls: ${r.calls.length}, not ok: ${failed.map((c) => `${c.status ?? "skip"} ${c.endpoint.split("?")[0].split("/").slice(-1)[0]}`).join(", ") || "none"}`);
}
