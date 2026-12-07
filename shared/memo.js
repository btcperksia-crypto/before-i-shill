// Receipt memo format, shared by the browser app, the server verifier and the devnet self-test.
// Example:
//   before-i-shill v1 mint=JUPy...DvCN report=sha256:9f2c...e1 t=2026-12-07T19:01:22Z
export const MEMO_PROGRAM_ID = "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr";
export const MEMO_PREFIX = "before-i-shill v1";

export function buildMemoText({ mint, reportHash, generatedAt }) {
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint)) throw new Error("bad mint");
  if (!/^[0-9a-f]{64}$/.test(reportHash)) throw new Error("bad report hash");
  const t = new Date(generatedAt).toISOString().replace(/\.\d{3}Z$/, "Z");
  return `${MEMO_PREFIX} mint=${mint} report=sha256:${reportHash} t=${t}`;
}

export function parseMemoText(text) {
  if (typeof text !== "string") return null;
  // The RPC's parsed memo can come back as "[len] text" in log form; strip that if present.
  const clean = text.replace(/^\[\d+\]\s*/, "").trim();
  const m = clean.match(/^before-i-shill v1 mint=([1-9A-HJ-NP-Za-km-z]{32,44}) report=sha256:([0-9a-f]{64}) t=(\S+)$/);
  if (!m) return null;
  return { mint: m[1], reportHash: m[2], generatedAt: m[3], raw: clean };
}

// Builds the Memo instruction with whichever @solana/web3.js module the caller passes in.
export function createMemoInstruction(web3, memoText, signerPubkey) {
  return new web3.TransactionInstruction({
    programId: new web3.PublicKey(MEMO_PROGRAM_ID),
    keys: [{ pubkey: signerPubkey, isSigner: true, isWritable: false }],
    data: new TextEncoder().encode(memoText),
  });
}

export function explorerTxUrl(signature, cluster) {
  if (cluster === "localnet") return `https://explorer.solana.com/tx/${signature}?cluster=custom&customUrl=${encodeURIComponent("http://127.0.0.1:8899")}`;
  const c = cluster === "mainnet-beta" ? "" : `?cluster=${cluster}`;
  return `https://explorer.solana.com/tx/${signature}${c}`;
}
export function solscanTxUrl(signature, cluster) {
  const c = cluster === "mainnet-beta" ? "" : `?cluster=${cluster}`;
  return `https://solscan.io/tx/${signature}${c}`;
}
