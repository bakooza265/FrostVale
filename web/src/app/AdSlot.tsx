/** The owner's ad code, shown in a sandboxed frame: it can run, but it can not reach this site's cookies, storage or page. */
export function AdSlot({ html, height }: { html: string; height: number }) {
  return (
    <div className="my-4" data-ad-slot>
      <iframe title="Advertisement" sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox" referrerPolicy="no-referrer" loading="lazy"
        srcDoc={`<!doctype html><meta charset="utf-8"><style>html,body{margin:0}</style>${html}`}
        style={{ width: "100%", height, border: 0, background: "transparent" }} />
      <p className="mt-1 text-center text-[10px] uppercase tracking-wide text-zinc-500">Advertisement</p>
    </div>
  );
}
