// End-to-end test of the receipt flow without a browser wallet:
//   1. ask the local server for a report (it stores the snapshot by hash)
//   2. build the same Memo instruction the browser builds, with a throwaway devnet keypair
//   3. simulate, send and confirm it on devnet
//   4. call the server's verify endpoint and print the result
// Usage: node scripts/devnet-selftest.mjs [mint] [baseUrl]
import fs from "node:fs";
import * as web3 from "@solana/web3.js";
import { createMemoInstruction, explorerTxUrl } from "../shared/memo.js";

const mint = process.argv[2] || "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN";
const base = process.argv[3] || "http://localhost:8787";
const KP = ".devnet-keypair.json"; // throwaway, gitignored, test clusters only
// SELFTEST_CLUSTER=localnet runs the same flow against a local solana-test-validator (faucet works there).
const CLUSTER = process.env.SELFTEST_CLUSTER || "devnet";
const RPC = CLUSTER === "localnet" ? "http://127.0.0.1:8899" : web3.clusterApiUrl(CLUSTER);
const conn = new web3.Connection(RPC, "confirmed");
console.log("cluster:", CLUSTER, RPC);

let kp;
if (fs.existsSync(KP)) kp = web3.Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(KP, "utf8"))));
else { kp = web3.Keypair.generate(); fs.writeFileSync(KP, JSON.stringify([...kp.secretKey]), { mode: 0o600 }); }
console.log("throwaway devnet signer:", kp.publicKey.toBase58());

let bal = await conn.getBalance(kp.publicKey);
console.log("balance (lamports):", bal);
if (bal < 10_000) {
  for (const amt of [1, 0.5, 0.1]) {
    try {
      const s = await conn.requestAirdrop(kp.publicKey, amt * web3.LAMPORTS_PER_SOL);
      const bh = await conn.getLatestBlockhash();
      await conn.confirmTransaction({ signature: s, ...bh }, "confirmed");
      console.log(`airdropped ${amt} SOL:`, s);
      break;
    } catch (e) {
      console.log(`airdrop ${amt} SOL failed:`, e.message.split("\n")[0]);
    }
  }
  bal = await conn.getBalance(kp.publicKey);
  console.log("balance after airdrop:", bal);
}

const rep = await (await fetch(`${base}/api/report?mint=${mint}`)).json();
if (!rep.hash) throw new Error("report failed: " + JSON.stringify(rep));
console.log("report hash:", rep.hash, "generated_at:", rep.report.generated_at);
console.log("memo:", rep.memo);

const tx = new web3.Transaction().add(createMemoInstruction(web3, rep.memo, kp.publicKey));
const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash("confirmed");
tx.recentBlockhash = blockhash;
tx.feePayer = kp.publicKey;
tx.sign(kp);
const sim = await conn.simulateTransaction(tx);
console.log("simulation err:", sim.value.err, "| logs:", sim.value.logs);
if (bal < 5000) {
  // The public devnet faucet is closed to scripts, so the throwaway key has no SOL and the
  // simulation above fails with InvalidAccountForFee. To still prove the Memo instruction is
  // accepted by the devnet Memo program, simulate the identical message with signature
  // verification off, using the public address of a recent devnet Memo user as fee payer/signer.
  // Nothing is signed or sent; this is a read-only simulation.
  const sigs = await conn.getSignaturesForAddress(new web3.PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr"), { limit: 10 });
  let payer = null;
  for (const s of sigs.filter((x) => !x.err)) {
    const t = await conn.getTransaction(s.signature, { maxSupportedTransactionVersion: 0 });
    const k = t?.transaction.message.staticAccountKeys?.[0] || t?.transaction.message.accountKeys?.[0];
    if (k && (await conn.getBalance(k)) > 100_000) { payer = k; break; }
  }
  if (!payer) { console.log("No funded devnet address found for the read-only simulation."); process.exit(2); }
  const tx2 = new web3.Transaction().add(createMemoInstruction(web3, rep.memo, payer));
  tx2.recentBlockhash = blockhash;
  tx2.feePayer = payer;
  const msg = tx2.compileMessage();
  const vtx = new web3.VersionedTransaction(web3.MessageV0.compile({ payerKey: payer, instructions: tx2.instructions, recentBlockhash: blockhash }));
  const sim2 = await conn.simulateTransaction(vtx, { sigVerify: false, replaceRecentBlockhash: true });
  console.log("read-only simulation with fee payer", payer.toBase58(), "(sigVerify off):");
  console.log("  err:", sim2.value.err, "| units:", sim2.value.unitsConsumed);
  console.log("  logs:", sim2.value.logs);
  void msg;
  console.log("No devnet SOL for the throwaway key, so nothing was sent.");
  process.exit(2);
}

const signature = await conn.sendRawTransaction(tx.serialize());
await conn.confirmTransaction({ signature, blockhash, lastValidBlockHeight }, "confirmed");
console.log("SENT:", signature);
console.log("explorer:", explorerTxUrl(signature, CLUSTER));

for (let i = 0; i < 10; i++) {
  const v = await (await fetch(`${base}/api/verify/${signature}?cluster=${CLUSTER}`)).json();
  if (v.onchain?.found) {
    console.log("verify:", JSON.stringify({ onchain: { ...v.onchain }, checks: v.checks }, null, 1));
    break;
  }
  await new Promise((r) => setTimeout(r, 2000));
}
