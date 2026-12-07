export function usd(v, compact = true) {
  if (v === null || v === undefined) return "n/a";
  if (compact && Math.abs(v) >= 10_000) return "$" + Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 }).format(v);
  const d = Math.abs(v) >= 1 ? 2 : Math.abs(v) >= 0.01 ? 4 : 8;
  return "$" + v.toLocaleString("en-US", { maximumFractionDigits: d });
}
export function num(v) {
  if (v === null || v === undefined) return "n/a";
  return v.toLocaleString("en-US");
}
export function pct(v) {
  return v === null || v === undefined ? "n/a" : `${v}%`;
}
export function short(a = "") {
  return a.length > 12 ? `${a.slice(0, 4)}…${a.slice(-4)}` : a;
}
export function lisbon(isoStr) {
  if (!isoStr) return "n/a";
  return new Date(isoStr).toLocaleString("en-GB", { timeZone: "Europe/Lisbon", dateStyle: "medium", timeStyle: "short" }) + " Lisbon";
}
export async function sha256HexBrowser(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
