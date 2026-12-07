import React, { useState } from "react";
import * as web3 from "@solana/web3.js";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import { createMemoInstruction, explorerTxUrl } from "../shared/memo.js";

export default function Receipt({ data, config }) {
  const { connection } = useConnection();
  const { publicKey, sendTransaction, connected } = useWallet();
  const [st, setSt] = useState({});
  const cluster = config?.cluster || "devnet";

  async function sign() {
    setSt({ busy: true });
    try {
      const tx = new web3.Transaction().add(createMemoInstruction(web3, data.memo, publicKey));
      const { context: { slot: minContextSlot }, value: { blockhash, lastValidBlockHeight } } = await connection.getLatestBlockhashAndContext("confirmed");
      tx.recentBlockhash = blockhash;
      tx.feePayer = publicKey;
      const signature = await sendTransaction(tx, connection, { minContextSlot });
      await connection.confirmTransaction({ blockhash, lastValidBlockHeight, signature }, "confirmed");
      setSt({ signature });
    } catch (e) {
      setSt({ error: e.message || String(e) });
    }
  }

  return (
    <section className="receipt" id="receipt">
      <h3>Leave a public receipt on Solana</h3>
      <p className="small">
        Sign one Memo program transaction with your wallet. It writes the report's SHA-256 hash, the token mint and the check time onchain,
        so followers can later see you checked this token before posting. No tokens move; you only pay the network fee
        {cluster === "devnet" ? " (devnet SOL, free from a faucet)" : ""}.
      </p>
      <pre className="memo">{data.memo}</pre>
      <div className="row">
        <WalletMultiButton />
        <button onClick={sign} disabled={!connected || st.busy}>{st.busy ? "Waiting for wallet…" : `Sign receipt on ${cluster}`}</button>
        <a className="btn ghost" href={`/api/reports/${data.hash}`} download={`before-i-shill-${data.report.token.symbol || "report"}-${data.hash.slice(0, 8)}.json`}>Download report JSON</a>
      </div>
      {!connected && <div className="muted small">Connect Phantom, Solflare or any Wallet Standard wallet set to {cluster}.</div>}
      {st.error && <div className="error">{st.error}</div>}
      {st.signature && (
        <div className="ok-box">
          Receipt recorded. <a href={explorerTxUrl(st.signature, cluster)} target="_blank" rel="noreferrer">View on Solana Explorer</a>
          {" · "}<a href={`#/verify?sig=${st.signature}&cluster=${cluster}`}>Verify it</a>
          <div className="mono small">{st.signature}</div>
        </div>
      )}
    </section>
  );
}
