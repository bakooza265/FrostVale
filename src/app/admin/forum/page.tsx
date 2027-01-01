import { notFound, redirect } from "next/navigation";
import { getPrisma } from "../../../lib/db.ts";
import { csrfToken, currentAuth } from "../../../web/session.ts";
import { forumEnabled, listCategories } from "../../../services/forum.ts";
import { forumAdminAction } from "../../actions.ts";
import { AdminNav } from "../AdminNav.tsx";
import { Notice } from "../../Notice.tsx";

export const dynamic = "force-dynamic";

export default async function AdminForum({ searchParams }: { searchParams: Promise<{ ok?: string; e?: string }> }) {
  const auth = await currentAuth();
  if (!auth) redirect("/login");
  if (auth.user.role !== "ADMIN" || auth.user.status !== "ACTIVE") notFound();
  const sp = await searchParams;
  const db = getPrisma();
  const [on, cats] = await Promise.all([forumEnabled(db), listCategories(db)]);
  const csrf = await csrfToken();
  const hidden = <input type="hidden" name="_csrf" value={csrf} />;
  const fields = (c?: (typeof cats)[number]) => (
    <>
      {c && <input type="hidden" name="id" value={c.id} />}
      <div><label className="label">Name</label><input name="name" className="input" maxLength={60} required defaultValue={c?.name ?? ""} /></div>
      <div><label className="label">Short name for the link (e.g. general)</label><input name="slug" className="input" maxLength={40} required defaultValue={c?.slug ?? ""} /></div>
      <div className="sm:col-span-2"><label className="label">Description</label><input name="description" className="input" maxLength={200} defaultValue={c?.description ?? ""} /></div>
      <div><label className="label">Order (small = first)</label><input name="position" type="number" min={0} className="input" defaultValue={c?.position ?? cats.length} /></div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="staffOnly" value="1" defaultChecked={c?.staffOnly ?? false} /> Only admins can start threads (announcements)</label>
    </>
  );
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Admin</h1>
      <AdminNav current="forum" />
      <Notice ok={sp.ok} error={sp.e} />
      <p className="text-sm text-zinc-400">The forum at <a href="/forum">/forum</a>. Players with a linked account can post (6 posts per 10 minutes each). Posts are plain text. Admins can pin, lock and delete on every thread. Banned people cannot sign in, so they cannot post.</p>
      <form action={forumAdminAction} className="card flex items-center gap-3">{hidden}<input type="hidden" name="what" value="enabled" />
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="enabled" value="1" defaultChecked={on} /> Forum is on</label><button className="btn">Save</button></form>
      {cats.length === 0 && <form action={forumAdminAction}>{hidden}<input type="hidden" name="what" value="defaults" /><button className="btn-ghost">Add 4 example categories</button></form>}
      <form action={forumAdminAction} className="card grid gap-3 sm:grid-cols-2">{hidden}<h2 className="font-semibold sm:col-span-2">Add a category</h2>{fields()}<div className="sm:col-span-2"><button className="btn">Add</button></div></form>
      {cats.map((c) => (
        <details key={c.id} className="card"><summary className="cursor-pointer text-sm"><b>{c.name}</b> <span className="text-zinc-500">· {c.threadCount} threads{c.staffOnly ? " · staff only" : ""}</span></summary>
          <form action={forumAdminAction} className="mt-3 grid gap-3 sm:grid-cols-2">{hidden}{fields(c)}<div className="sm:col-span-2"><button className="btn">Save</button></div></form>
          <form action={forumAdminAction} className="mt-2">{hidden}<input type="hidden" name="what" value="delete" /><input type="hidden" name="id" value={c.id} /><button className="btn-ghost text-red-400">Delete (with all its threads)</button></form>
        </details>))}
    </div>
  );
}
