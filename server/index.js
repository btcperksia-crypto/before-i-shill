import "dotenv/config";
import express from "express";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildReport, sha256Hex, MINT_RE, THRESHOLDS } from "./report.js";
import { resolveMode, apiLabel } from "./cg.js";
import { clusterConfig, readReceipt, allowedClusters } from "./solana.js";
import { canonicalJSON } from "../shared/canonical.js";
import { buildMemoText } from "../shared/memo.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const REPORTS = path.join(ROOT, "data", "reports");
await fs.mkdir(REPORTS, { recursive: true });

// Fail fast on a bad API config, without printing any key.
const mode = resolveMode();

const app = express();
app.use(express.json({ limit: "1mb" }));

app.get("/api/config", (_req, res) => {
  const { cluster, publicRpc } = clusterConfig();
  res.json({ cluster, clusters: allowedClusters(), rpcUrl: publicRpc, apiMode: mode, apiLabel: apiLabel(mode), thresholds: THRESHOLDS });
});

app.get("/api/report", async (req, res) => {
  const mint = String(req.query.mint || "").trim();
  if (!MINT_RE.test(mint)) return res.status(400).json({ error: "That doesn't look like a Solana token address." });
  try {
    const { report, hash } = await buildReport(mint);
    await fs.writeFile(path.join(REPORTS, `${hash}.json`), canonicalJSON(report));
    const memo = buildMemoText({ mint, reportHash: hash, generatedAt: report.generated_at });
    res.json({ hash, memo, report });
  } catch (e) {
    console.error("report failed:", e.message);
    res.status(e.http || 502).json({ error: e.message, calls: e.calls });
  }
});

app.get("/api/reports/:hash", async (req, res) => {
  const h = req.params.hash;
  if (!/^[0-9a-f]{64}$/.test(h)) return res.status(400).json({ error: "bad hash" });
  try {
    const raw = await fs.readFile(path.join(REPORTS, `${h}.json`), "utf8");
    res.type("application/json").send(raw);
  } catch {
    res.status(404).json({ error: "This server has no stored report with that hash." });
  }
});

app.get("/api/verify/:signature", async (req, res) => {
  const sig = req.params.signature;
  const cluster = allowedClusters().includes(req.query.cluster) ? req.query.cluster : clusterConfig().cluster;
  if (!/^[1-9A-HJ-NP-Za-km-z]{64,90}$/.test(sig)) return res.status(400).json({ error: "That doesn't look like a transaction signature." });
  try {
    const onchain = await readReceipt(sig, cluster);
    const out = { signature: sig, cluster, onchain, report: null, checks: {} };
    if (onchain.found && onchain.receipt) {
      const { reportHash, mint, generatedAt } = onchain.receipt;
      try {
        const raw = await fs.readFile(path.join(REPORTS, `${reportHash}.json`), "utf8");
        const report = JSON.parse(raw);
        const recomputed = sha256Hex(canonicalJSON(report));
        out.report = report;
        out.checks = {
          hash_matches: recomputed === reportHash,
          recomputed_hash: recomputed,
          mint_matches: report.mint === mint,
          time_matches: report.generated_at === generatedAt,
          signed_after_report: onchain.block_time ? Date.parse(onchain.block_time) >= Date.parse(report.generated_at) : null,
        };
      } catch {
        out.checks = { report_on_server: false };
      }
    }
    res.json(out);
  } catch (e) {
    console.error("verify failed:", e.message);
    res.status(502).json({ error: `Could not read the transaction from ${cluster}: ${e.message}` });
  }
});

// Hash a pasted report JSON the same way the server does (the browser also re-hashes locally).
app.post("/api/hash", (req, res) => {
  if (!req.body || typeof req.body !== "object") return res.status(400).json({ error: "send the report JSON" });
  res.json({ hash: sha256Hex(canonicalJSON(req.body)) });
});

if (process.env.NODE_ENV === "production") {
  const dist = path.join(ROOT, "dist");
  app.use(express.static(dist));
  app.get(/^(?!\/api\/).*/, (_req, res) => res.sendFile(path.join(dist, "index.html")));
}

const port = Number(process.env.PORT || 8787);
app.listen(port, () => {
  console.log(`Before I Shill API on http://localhost:${port} | data: ${apiLabel(mode)} | Solana: ${clusterConfig().cluster}`);
});
