// Reads a receipt transaction back from Solana and checks it against a stored report.
import { Connection, clusterApiUrl } from "@solana/web3.js";
import { MEMO_PROGRAM_ID, parseMemoText } from "../shared/memo.js";

// "localnet" = a solana-test-validator on this machine, used for offline end-to-end tests.
export const ALL_CLUSTERS = ["devnet", "mainnet-beta", "localnet"];
const LOCALNET_RPC = "http://127.0.0.1:8899";
const defaultRpc = (c) => (c === "localnet" ? LOCALNET_RPC : clusterApiUrl(c));

export function allowedClusters() {
  const c = clusterConfig().cluster;
  return c === "localnet" ? ALL_CLUSTERS : ["devnet", "mainnet-beta"];
}

export function clusterConfig() {
  const cluster = ALL_CLUSTERS.includes(process.env.SOLANA_CLUSTER) ? process.env.SOLANA_CLUSTER : "devnet";
  // SOLANA_RPC_URL may contain a private provider key, so it stays on the server.
  // SOLANA_PUBLIC_RPC_URL is what the browser wallet flow uses.
  const serverRpc = process.env.SOLANA_RPC_URL || defaultRpc(cluster);
  const publicRpc = process.env.SOLANA_PUBLIC_RPC_URL || defaultRpc(cluster);
  return { cluster, serverRpc, publicRpc };
}

export function rpcFor(cluster) {
  const cfg = clusterConfig();
  if (cluster === cfg.cluster) return cfg.serverRpc;
  return defaultRpc(cluster);
}

export async function readReceipt(signature, cluster) {
  const conn = new Connection(rpcFor(cluster), "confirmed");
  const tx = await conn.getParsedTransaction(signature, { maxSupportedTransactionVersion: 0, commitment: "confirmed" });
  if (!tx) return { found: false };
  const ixs = tx.transaction.message.instructions || [];
  const memoIxs = ixs.filter((ix) => ix.programId?.toBase58?.() === MEMO_PROGRAM_ID);
  const memos = memoIxs.map((ix) => (typeof ix.parsed === "string" ? ix.parsed : null)).filter(Boolean);
  const parsed = memos.map(parseMemoText).find(Boolean) || null;
  const signers = tx.transaction.message.accountKeys.filter((k) => k.signer).map((k) => k.pubkey.toBase58());
  return {
    found: true,
    success: tx.meta?.err === null,
    error: tx.meta?.err ?? null,
    slot: tx.slot,
    block_time: tx.blockTime ? new Date(tx.blockTime * 1000).toISOString().replace(/\.\d{3}Z$/, "Z") : null,
    fee_lamports: tx.meta?.fee ?? null,
    signers,
    memos,
    receipt: parsed,
  };
}
