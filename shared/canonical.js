// Deterministic JSON: object keys sorted at every level, no whitespace.
// The same function runs on the server (to hash a report) and in the browser
// (to re-hash a report on the verify page), so both sides get the same bytes.
export function canonicalJSON(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value ?? null);
  if (Array.isArray(value)) return "[" + value.map(canonicalJSON).join(",") + "]";
  const keys = Object.keys(value).filter((k) => value[k] !== undefined).sort();
  return "{" + keys.map((k) => JSON.stringify(k) + ":" + canonicalJSON(value[k])).join(",") + "}";
}
