import Link from "next/link";
import { pageWindow } from "../lib/pager.ts";

const base = "inline-flex h-8 min-w-8 items-center justify-center rounded-lg px-2 text-sm";
/** Page links like Modrinth: ‹ 1 2 … 4106 ›. `href(n)` gives the address of page n. Shows nothing for a single page. */
export function PageLinks({ page, pages, href }: { page: number; pages: number; href: (n: number) => string }) {
  if (pages <= 1) return null;
  return (
    <nav aria-label="Pages" className="flex flex-wrap items-center justify-center gap-1">
      {page > 1 ? <Link href={href(page - 1)} aria-label="Previous page" className={`${base} text-zinc-300 hover:bg-zinc-800`}>‹</Link> : <span className={`${base} text-zinc-700`}>‹</span>}
      {pageWindow(page, pages).map((n, i) => n === "…" ? <span key={`g${i}`} className={`${base} text-zinc-500`}>…</span>
        : n === page ? <span key={n} aria-current="page" className={`${base} bg-emerald-900/70 font-semibold text-emerald-200 ring-1 ring-emerald-700`}>{n}</span>
        : <Link key={n} href={href(n)} className={`${base} text-zinc-300 hover:bg-zinc-800`}>{n}</Link>)}
      {page < pages ? <Link href={href(page + 1)} aria-label="Next page" className={`${base} text-zinc-300 hover:bg-zinc-800`}>›</Link> : <span className={`${base} text-zinc-700`}>›</span>}
    </nav>
  );
}
