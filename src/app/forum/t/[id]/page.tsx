import Link from "next/link";
import { notFound } from "next/navigation";
import { getPrisma } from "../../../../lib/db.ts";
import { csrfToken, currentAuth } from "../../../../web/session.ts";
import { forumEnabled, getThread, PAGE_SIZE, POST_MAX } from "../../../../services/forum.ts";
import { forumDeleteAction, forumEditAction, forumModerateAction, forumReplyAction } from "../../../actions.ts";
import { Notice } from "../../../Notice.tsx";

export const dynamic = "force-dynamic";
const when = (d: Date) => d.toISOString().slice(0, 16).replace("T", " ") + " UTC";

export default async function ThreadPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ e?: string; page?: string; edit?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const db = getPrisma();
  if (!(await forumEnabled(db).catch(() => false))) notFound();
  let pageNo = Number(sp.page) || 1;
  if (sp.page === "last") { const t = await db.forumThread.findUnique({ where: { id: id.length === 36 ? id : "00000000-0000-0000-0000-000000000000" }, select: { postCount: true } }); pageNo = Math.max(1, Math.ceil((t?.postCount ?? 1) / PAGE_SIZE)); }
  const r = await getThread(db, id, pageNo);
  if (!r) notFound();
  const auth = await currentAuth();
  const linked = auth?.user.status === "ACTIVE";
  const isAdmin = auth?.user.role === "ADMIN";
  const csrf = auth ? await csrfToken() : "";
  const hidden = <input type="hidden" name="_csrf" value={csrf} />;
  const canReply = linked && (!r.thread.locked || isAdmin) && (!r.thread.category.staffOnly || isAdmin);
  return (
    <div className="space-y-4">
      <p className="text-sm"><Link href="/forum">Forum</Link> / <Link href={`/forum/${r.thread.category.slug}`}>{r.thread.category.name}</Link></p>
      <h1 className="text-2xl font-bold">{r.thread.title}</h1>
      <Notice error={sp.e} />
      {isAdmin && (
        <div className="flex gap-2">
          {(["pin", "unpin", "lock", "unlock"] as const).filter((w) => (w === "pin" ? !r.thread.pinned : w === "unpin" ? r.thread.pinned : w === "lock" ? !r.thread.locked : r.thread.locked)).map((w) => (
            <form key={w} action={forumModerateAction}>{hidden}<input type="hidden" name="thread" value={id} /><input type="hidden" name="what" value={w} /><button className="btn-ghost text-xs">{w[0]!.toUpperCase() + w.slice(1)}</button></form>))}
        </div>)}
      {r.thread.locked && <p className="text-sm text-amber-400">This thread is locked.</p>}
      <div className="space-y-3">
        {r.posts.map((p) => {
          const mine = auth && p.userId === auth.user.id;
          return (
            <article key={p.id} className="card space-y-2">
              <p className="text-xs text-zinc-500"><b className="text-zinc-300">{p.authorName}</b> · {when(p.createdAt)}{p.editedAt ? " · edited" : ""}</p>
              {sp.edit === p.id && (mine || isAdmin) && linked ? (
                <form action={forumEditAction} className="space-y-2">{hidden}<input type="hidden" name="post" value={p.id} /><input type="hidden" name="thread" value={id} />
                  <textarea name="body" className="input" rows={5} maxLength={POST_MAX} defaultValue={p.body} required /><button className="btn">Save</button></form>
              ) : <p className="whitespace-pre-wrap break-words text-sm">{p.body}</p>}
              {linked && (mine || isAdmin) && (
                <div className="flex gap-3 text-xs">
                  <Link href={`/forum/t/${id}?page=${r.page}&edit=${p.id}`}>Edit</Link>
                  <form action={forumDeleteAction}>{hidden}<input type="hidden" name="post" value={p.id} /><input type="hidden" name="thread" value={id} /><button className="text-red-400">Delete</button></form>
                </div>)}
            </article>);
        })}
      </div>
      {r.pages > 1 && <p className="flex gap-3 text-sm">{r.page > 1 && <Link href={`/forum/t/${id}?page=${r.page - 1}`}>← Earlier</Link>}<span className="text-zinc-500">Page {r.page} of {r.pages}</span>{r.page < r.pages && <Link href={`/forum/t/${id}?page=${r.page + 1}`}>Later →</Link>}</p>}
      {canReply ? (
        <form action={forumReplyAction} className="card space-y-3">{hidden}<input type="hidden" name="thread" value={id} />
          <h2 className="font-semibold">Reply</h2>
          <textarea name="body" className="input" rows={4} maxLength={POST_MAX} placeholder="Write your reply (plain text)" required /><button className="btn">Reply</button></form>
      ) : <p className="text-sm text-zinc-400">{!auth ? "Sign in to reply." : !linked ? "Link your Minecraft account to reply." : "You cannot reply here."}</p>}
    </div>
  );
}
