import React, { useEffect, useState } from "react";
import ReportCard from "./ReportCard.jsx";
import { canonicalJSON } from "../shared/canonical.js";
import { explorerTxUrl } from "../shared/memo.js";
import { lisbon, sha256HexBrowser, short } from "./format.js";

function Tick({ ok, children }) {
  const cls = ok === true ? "ok" : ok === false ? "flag" : "unknown";
  return <li className={cls}><span className={`pill ${cls}`}>{ok === true ? "Pass" : ok === false ? "Fail" : "n/a"}</span> {children}</li>;
}

export default function Verify({ config }) {
  const q = new URLSearchParams(window.location.hash.split("?")[1] || "");
  const [sig, setSig] = useState(q.get("sig") || "");
  const [cluster, setCluster] = useState(q.get("cluster") || config?.cluster || "devnet");
  const [st, setSt] = useState({});
  const [pasted, setPasted] = useState("");
  const [local, setLocal] = useState(null);

  async function run(s = sig, c = cluster) {
    if (!s.trim()) return;
    setSt({ busy: true }); setLocal(null);
    try {
      const res = await fetch(`/api/verify/${s.trim()}?cluster=${c}`);
      const j = await res.json();
      if (!res.ok) throw new Error(j.error);
      // Re-hash the stored report in the browser too, so the check does not rely on the server alone.
      if (j.report) j.browserHash = await sha256HexBrowser(canonicalJSON(j.report));
      setSt({ data: j });
      history.replaceState(null, "", `#/verify?sig=${s.trim()}&cluster=${c}`);
    } catch (e) {
      setSt({ error: e.message });
    }
  }

  async function checkPasted() {
    try {
      const obj = JSON.parse(pasted);
      const h = await sha256HexBrowser(canonicalJSON(obj));
      setLocal({ hash: h, report: obj });
    } catch (e) {
      setLocal({ error: "That is not valid report JSON." });
    }
  }

  useEffect(() => { if (q.get("sig")) run(q.get("sig"), q.get("cluster") || cluster); /* eslint-disable-next-line */ }, []);

  const d = st.data;
  const rc = d?.onchain?.receipt;
  return (
    <>
      <section className="hero">
        <h1>Verify a receipt</h1>
        <p>Paste a transaction signature. This page reads it from Solana, pulls the memo, and re-hashes the saved report to see if it matches.</p>
        <form onSubmit={(e) => { e.preventDefault(); run(); }} className="search">
          <input value={sig} onChange={(e) => setSig(e.target.value)} placeholder="Transaction signature" spellCheck={false} aria-label="Transaction signature" />
          <select value={cluster} onChange={(e) => setCluster(e.target.value)} aria-label="cluster">
            {(config?.clusters || ["devnet", "mainnet-beta"]).map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <button disabled={st.busy}>{st.busy ? "Reading…" : "Verify"}</button>
        </form>
      </section>
      {st.error && <div className="error">{st.error}</div>}
      {d && (
        <section className="receipt">
          {!d.onchain.found ? (
            <div className="error">No transaction with that signature on {d.cluster}.</div>
          ) : (
            <>
              <h3>Onchain receipt</h3>
              <dl className="kv">
                <dt>Signed by</dt><dd className="mono">{d.onchain.signers.join(", ")}</dd>
                <dt>Block time</dt><dd>{lisbon(d.onchain.block_time)} (slot {d.onchain.slot})</dd>
                <dt>Explorer</dt><dd><a href={explorerTxUrl(d.signature, d.cluster)} target="_blank" rel="noreferrer">{short(d.signature)} on {d.cluster}</a></dd>
              </dl>
              <pre className="memo">{d.onchain.memos[0] || "(no memo)"}</pre>
              <ul className="checks">
                <Tick ok={d.onchain.success}>Transaction succeeded</Tick>
                <Tick ok={!!rc}>Memo is a Before I Shill receipt</Tick>
                {rc && <Tick ok={d.checks.report_on_server === false ? null : d.checks.hash_matches}>Saved report hashes to the value in the memo (server){d.checks.report_on_server === false && " — this server has no copy; paste the JSON below"}</Tick>}
                {d.browserHash && <Tick ok={d.browserHash === rc?.reportHash}>Same hash recomputed in your browser</Tick>}
                {d.report && <Tick ok={d.checks.mint_matches}>Report is for the mint in the memo</Tick>}
                {d.report && <Tick ok={d.checks.time_matches}>Report time matches the memo time</Tick>}
                {d.report && <Tick ok={d.checks.signed_after_report}>Signed after the report was generated</Tick>}
              </ul>
            </>
          )}
          {rc && (
            <div className="paste">
              <div className="small">Have the report JSON? Paste it to hash it in your browser:</div>
              <textarea value={pasted} onChange={(e) => setPasted(e.target.value)} rows={4} spellCheck={false} />
              <button onClick={checkPasted}>Hash pasted report</button>
              {local?.error && <div className="error">{local.error}</div>}
              {local?.hash && (
                <div className={local.hash === rc.reportHash ? "ok-box" : "error"}>
                  {local.hash === rc.reportHash ? "Match: this is the exact report that was signed." : "No match: this JSON is not the signed report."}
                  <div className="mono small">{local.hash}</div>
                </div>
              )}
            </div>
          )}
        </section>
      )}
      {d?.report && <ReportCard report={d.report} hash={rc?.reportHash} />}
    </>
  );
}
