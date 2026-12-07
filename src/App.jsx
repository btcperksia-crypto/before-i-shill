import React, { useEffect, useMemo, useState } from "react";
import { ConnectionProvider, WalletProvider } from "@solana/wallet-adapter-react";
import { WalletModalProvider } from "@solana/wallet-adapter-react-ui";
import ReportCard, { Attribution } from "./ReportCard.jsx";
import Receipt from "./Receipt.jsx";
import Verify from "./Verify.jsx";

const EXAMPLES = [
  { label: "JUP", mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN" },
  { label: "BONK", mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263" },
];

function useHashRoute() {
  const [h, setH] = useState(window.location.hash);
  useEffect(() => {
    const on = () => setH(window.location.hash);
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  const [pathPart, query = ""] = h.replace(/^#/, "").split("?");
  return { path: pathPart || "/", params: new URLSearchParams(query) };
}

function Check({ config }) {
  const { params } = useHashRoute();
  const [mint, setMint] = useState(params.get("mint") || "");
  const [state, setState] = useState({ loading: false });

  async function run(m) {
    const target = (m ?? mint).trim();
    if (!target) return;
    setMint(target);
    setState({ loading: true });
    try {
      const res = await fetch(`/api/report?mint=${encodeURIComponent(target)}`);
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || `HTTP ${res.status}`);
      setState({ loading: false, data: j });
      history.replaceState(null, "", `#/?mint=${target}`);
    } catch (e) {
      setState({ loading: false, error: e.message });
    }
  }

  const routeMint = params.get("mint");
  useEffect(() => {
    if (routeMint && routeMint !== state.data?.report?.mint) run(routeMint);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeMint]);

  return (
    <>
      <section className="hero">
        <h1>Before I Shill</h1>
        <p>A paid campaign puts your name on a token. Paste its Solana mint and see what the onchain data says first, then leave a public receipt that you checked.</p>
        <form onSubmit={(e) => { e.preventDefault(); run(); }} className="search">
          <input value={mint} onChange={(e) => setMint(e.target.value)} placeholder="Solana token mint address" spellCheck={false} aria-label="Solana token mint address" />
          <button disabled={state.loading}>{state.loading ? "Checking…" : "Run check"}</button>
        </form>
        <div className="examples">Try: {EXAMPLES.map((x) => <button key={x.mint} className="link" onClick={() => run(x.mint)}>{x.label}</button>)}</div>
      </section>
      {state.loading && <div className="loading">Pulling token info, pools, hourly candles and trades from the CoinGecko API…</div>}
      {state.error && <div className="error">{state.error}</div>}
      {state.data && (
        <>
          <ReportCard report={state.data.report} hash={state.data.hash} />
          <Receipt data={state.data} config={config} />
        </>
      )}
    </>
  );
}

export default function App() {
  const [config, setConfig] = useState(null);
  const { path } = useHashRoute();
  useEffect(() => { fetch("/api/config").then((r) => r.json()).then(setConfig).catch(() => setConfig({ error: true })); }, []);
  const endpoint = useMemo(() => config?.rpcUrl || "https://api.devnet.solana.com", [config]);

  return (
    <ConnectionProvider endpoint={endpoint}>
      <WalletProvider wallets={[]} autoConnect>
        <WalletModalProvider>
          <div className="wrap">
            <nav className="top">
              <a href="#/" className="brand">Before I Shill</a>
              <div className="navlinks">
                <a href="#/" className={path === "/" ? "on" : ""}>Check a token</a>
                <a href="#/verify" className={path === "/verify" ? "on" : ""}>Verify a receipt</a>
              </div>
              {config && !config.error && <span className="net">{config.cluster}</span>}
            </nav>
            {path === "/verify" ? <Verify config={config} /> : <Check config={config} />}
            <footer className="site-foot">
              <Attribution mode={config?.apiMode} />
              <div className="muted">Built for the CoinGecko × Superteam Long Tail hackathon. Not financial advice: this tool never says buy or sell and makes no price predictions.</div>
            </footer>
          </div>
        </WalletModalProvider>
      </WalletProvider>
    </ConnectionProvider>
  );
}
