import { notFound, redirect } from "next/navigation";
import { getPrisma } from "../../../lib/db.ts";
import { csrfToken, currentAuth } from "../../../web/session.ts";
import { CLIP_KIND_LABEL, listClips, type ClipKind } from "../../../services/clips.ts";
import { clipDeleteAction } from "../../actions.ts";
import { AdminNav } from "../AdminNav.tsx";
import { Notice } from "../../Notice.tsx";

export const dynamic = "force-dynamic";

export default async function AdminClips({ searchParams }: { searchParams: Promise<{ ok?: string; e?: string }> }) {
  const auth = await currentAuth();
  if (!auth) redirect("/login");
  if (auth.user.role !== "ADMIN" || auth.user.status !== "ACTIVE") notFound();
  const sp = await searchParams;
  const csrf = await csrfToken();
  const hidden = <input type="hidden" name="_csrf" value={csrf} />;
  const clips = await listClips(getPrisma(), { drafts: true }).catch(() => null);
  const fields = (c?: NonNullable<typeof clips>[number]) => (
    <>
      {c && <input type="hidden" name="id" value={c.id} />}
      <div><label className="label">Type</label><select name="kind" className="input" defaultValue={c?.kind ?? "SNEAK_PEEK"}><option value="SNEAK_PEEK">Sneak peek</option><option value="UPDATE">Update</option></select></div>
      <div><label className="label">Version (optional, e.g. 1.4)</label><input name="versionTag" className="input" maxLength={32} defaultValue={c?.versionTag ?? ""} /></div>
      <div className="sm:col-span-2"><label className="label">Title</label><input name="title" className="input" maxLength={100} required defaultValue={c?.title ?? ""} /></div>
      <div className="sm:col-span-2"><label className="label">Video link (YouTube, or a direct .mp4 / .webm link, starting with https://)</label><input name="url" className="input" maxLength={500} defaultValue={c?.url ?? ""} placeholder="https://youtu.be/..." /></div>
      <div className="sm:col-span-2"><label className="label">Or upload a video file (MP4 or WebM{c?.fileId ? ", this replaces the uploaded one" : ""})</label><input name="video" type="file" accept="video/mp4,video/webm" className="input" />{c?.fileId && <p className="mt-1 text-xs text-emerald-400">A video file is uploaded for this clip.</p>}</div>
      <div className="sm:col-span-2"><label className="label">Text (optional)</label><textarea name="description" className="input" rows={2} maxLength={1000} defaultValue={c?.description ?? ""} /></div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="published" value="1" defaultChecked={c ? c.published : true} /> Visible to everyone</label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="pinned" value="1" defaultChecked={c?.pinned ?? false} /> Pin to the top</label>
    </>
  );
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Admin</h1>
      <AdminNav current="clips" />
      <Notice ok={sp.ok} error={sp.e} />
      <p className="text-sm text-zinc-400">Sneak peeks and update clips for your players, shown on <a href="/clips">/clips</a>. Upload a video file here (MP4 or WebM, up to 50 MB; change with NOVAVAULT_CLIP_MAX_MB) and it plays on the page by itself, or paste a YouTube / direct video link. Vercel only accepts uploads up to about 4.5 MB, so for bigger files use YouTube or the Hosting / Local package.</p>
      <form action="/api/admin/clips" method="post" encType="multipart/form-data" className="card grid gap-3 sm:grid-cols-2">{hidden}<h2 className="font-semibold sm:col-span-2">Add a clip</h2>{fields()}<div className="sm:col-span-2"><button className="btn">Add clip</button></div></form>
      {clips === null ? <p className="text-sm text-red-400">Clips could not be read. Run the database update once (npx prisma migrate deploy) and reload.</p> : clips.map((c) => (
        <details key={c.id} className={`card ${c.published ? "" : "opacity-60"}`}>
          <summary className="cursor-pointer text-sm"><b>{c.title}</b> <span className="text-zinc-500">· {CLIP_KIND_LABEL[c.kind as ClipKind] ?? c.kind}{c.published ? "" : " · hidden"}</span></summary>
          <form action="/api/admin/clips" method="post" encType="multipart/form-data" className="mt-3 grid gap-3 sm:grid-cols-2">{hidden}{fields(c)}<div className="sm:col-span-2"><button className="btn">Save</button></div></form>
          <form action={clipDeleteAction} className="mt-2">{hidden}<input type="hidden" name="id" value={c.id} /><button className="btn-ghost text-red-400">Delete</button></form>
        </details>))}
    </div>
  );
}
