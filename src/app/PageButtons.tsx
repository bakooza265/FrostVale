"use client";
import { pageWindow } from "../lib/pager.ts";

const base = "inline-flex h-8 min-w-8 items-center justify-center rounded-lg px-2 text-sm";
/** The same pager as PageLinks, for lists that page without leaving the screen (the shop). */
export function PageButtons({ page, pages, onPage }: { page: number; pages: number; onPage: (n: number) => void }) {
  if (pages <= 1) return null;
  return (
    <nav aria-label="Pages" className="flex flex-wrap items-center justify-center gap-1">
      <button type="button" disabled={page <= 1} aria-label="Previous page" onClick={() => onPage(page - 1)} className={`${base} text-zinc-300 hover:bg-zinc-800 disabled:text-zinc-700 disabled:hover:bg-transparent`}>‹</button>
      {pageWindow(page, pages).map((n, i) => n === "…" ? <span key={`g${i}`} className={`${base} text-zinc-500`}>…</span>
        : <button key={n} type="button" aria-current={n === page ? "page" : undefined} onClick={() => onPage(n)}
            className={`${base} ${n === page ? "bg-emerald-900/70 font-semibold text-emerald-200 ring-1 ring-emerald-700" : "text-zinc-300 hover:bg-zinc-800"}`}>{n}</button>)}
      <button type="button" disabled={page >= pages} aria-label="Next page" onClick={() => onPage(page + 1)} className={`${base} text-zinc-300 hover:bg-zinc-800 disabled:text-zinc-700 disabled:hover:bg-transparent`}>›</button>
    </nav>
  );
}
