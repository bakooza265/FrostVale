/** Page numbers to show, Modrinth style: 1 2 … 4106 (first, last, the page you are on and its neighbours; "…" for a gap). */
export function pageWindow(page: number, pages: number): (number | "…")[] {
  const p = Math.min(Math.max(Math.trunc(page) || 1, 1), Math.max(pages, 1));
  const want = new Set<number>([1, pages, p - 1, p, p + 1]);
  if (p <= 2) { want.add(2); want.add(3); }                 // near the start keep a few numbers: 1 2 3 … N
  if (p >= pages - 1) { want.add(pages - 1); want.add(pages - 2); }
  const list = [...want].filter((n) => n >= 1 && n <= pages).sort((a, b) => a - b);
  const out: (number | "…")[] = [];
  for (const n of list) {
    const prev = out[out.length - 1];
    if (typeof prev === "number" && n - prev === 2) out.push(prev + 1);   // a gap of one number: show it instead of "…"
    else if (typeof prev === "number" && n - prev > 2) out.push("…");
    out.push(n);
  }
  return out;
}
