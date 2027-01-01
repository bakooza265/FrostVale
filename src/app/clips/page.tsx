import Link from "next/link";
import { getPrisma } from "../../lib/db.ts";
import { CLIP_KIND_LABEL, listClips, parseClipUrl, type ClipKind } from "../../services/clips.ts";

export const dynamic = "force-dynamic";
const TABS: [string, string][] = [["", "All"], ["sneak", "Sneak peeks"], ["update", "Updates"]];
const when = (d: Date) => d.toISOString().slice(0, 10);

export default async function Clips({ searchParams }: { searchParams: Promise<{ kind?: string }> }) {
  const { kind } = await searchParams;
  const k = kind === "sneak" || kind === "update" ? kind : "";
  const clips = await listClips(getPrisma(), { kind: k === "sneak" ? "SNEAK_PEEK" : k === "update" ? "UPDATE" : undefined }).catch(() => null);
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Sneak peeks &amp; update clips</h1>
      <div className="flex gap-2">{TABS.map(([v, label]) => <Link key={v} href={v ? `/clips?kind=${v}` : "/clips"} className={`rounded-lg px-3 py-1 text-sm ${k === v ? "bg-zinc-800 text-zinc-100" : "text-zinc-400 hover:bg-zinc-900"}`}>{label}</Link>)}</div>
      {clips === null ? <p className="text-sm text-zinc-400">Clips are not available right now.</p>
        : clips.length === 0 ? <p className="text-sm text-zinc-400">Nothing here yet.</p>
        : <div className="grid gap-4 lg:grid-cols-2">{clips.map((c) => {
          let embed: ReturnType<typeof parseClipUrl> | null = null; if (c.fileId) embed = { type: "video", src: `/api/clips/file/${c.fileId}` }; else if (c.url) { try { embed = parseClipUrl(c.url); } catch { embed = null; } }
          return (
            <article key={c.id} className="card space-y-2">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className={`rounded-full px-2 py-0.5 ${c.kind === "UPDATE" ? "bg-violet-900/60 text-violet-200" : "bg-sky-900/60 text-sky-200"}`}>{CLIP_KIND_LABEL[c.kind as ClipKind] ?? c.kind}</span>
                {c.versionTag && <span className="rounded-full bg-zinc-800 px-2 py-0.5">{c.versionTag}</span>}
                {c.pinned && <span className="rounded-full bg-amber-900/60 px-2 py-0.5 text-amber-200">Pinned</span>}
                <span className="text-zinc-500">{when(c.createdAt)}</span>
              </div>
              <h2 className="text-lg font-semibold">{c.title}</h2>
              {embed?.type === "youtube" && <div className="aspect-video overflow-hidden rounded-lg bg-black"><iframe src={embed.src} title={c.title} className="h-full w-full" loading="lazy" referrerPolicy="strict-origin-when-cross-origin" allow="encrypted-media; picture-in-picture; fullscreen" allowFullScreen /></div>}
              {embed?.type === "video" && <video src={embed.src} controls preload="metadata" className="w-full rounded-lg bg-black" />}
              {embed?.type === "link" && <a href={embed.src} target="_blank" rel="noopener noreferrer" className="btn-ghost inline-block">Watch the clip</a>}
              {c.description && <p className="whitespace-pre-line text-sm text-zinc-300">{c.description}</p>}
            </article>);
        })}</div>}
    </div>
  );
}
