import Link from "next/link";
import { notFound } from "next/navigation";
import { getPrisma } from "../../../lib/db.ts";
import { csrfToken, currentAuth } from "../../../web/session.ts";
import { forumEnabled, listThreads, POST_MAX } from "../../../services/forum.ts";
import { forumThreadAction } from "../../actions.ts";
import { Notice } from "../../Notice.tsx";

export const dynamic = "force-dynamic";
const when = (d: Date) => d.toISOString().slice(0, 16).replace("T", " ") + " UTC";

export default async function Category({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ e?: string; page?: string }> }) {
  const { slug } = await params;
  const { e, page } = await searchParams;
  const db = getPrisma();
  if (!(await forumEnabled(db).catch(() => false))) notFound();
  const r = await listThreads(db, slug, Number(page) || 1);
  if (!r) notFound();
  const auth = await currentAuth();
  const linked = auth?.user.status === "ACTIVE";
  const isAdmin = auth?.user.role === "ADMIN";
  const canStart = linked && (!r.category.staffOnly || isAdmin);
  const csrf = auth ? await csrfToken() : "";
  return (
    <div className="space-y-4">
      <p className="text-sm"><Link href="/forum">Forum</Link> / {r.category.name}</p>
      <h1 className="text-2xl font-bold">{r.category.name}</h1>
      <Notice error={e} />
      {r.threads.length === 0 && <p className="text-zinc-400">No threads yet.</p>}
      <div className="space-y-2">
        {r.threads.map((t) => (
          <Link key={t.id} href={`/forum/t/${t.id}`} className="card block hover:border-orange-500">
            <p className="font-semibold">{t.pinned && <span className="mr-2 text-amber-400">Pinned</span>}{t.locked && <span className="mr-2 text-zinc-500">Locked</span>}{t.title}</p>
            <p className="text-xs text-zinc-500">by {t.authorName} · {t.postCount - 1} repl{t.postCount === 2 ? "y" : "ies"} · last {when(t.lastPostAt)}</p>
          </Link>))}
      </div>
      {r.pages > 1 && <p className="flex gap-3 text-sm">{r.page > 1 && <Link href={`/forum/${slug}?page=${r.page - 1}`}>← Newer</Link>}<span className="text-zinc-500">Page {r.page} of {r.pages}</span>{r.page < r.pages && <Link href={`/forum/${slug}?page=${r.page + 1}`}>Older →</Link>}</p>}
      {canStart ? (
        <form action={forumThreadAction} className="card space-y-3"><input type="hidden" name="_csrf" value={csrf} /><input type="hidden" name="category" value={slug} />
          <h2 className="font-semibold">New thread</h2>
          <input name="title" className="input" placeholder="Title" minLength={3} maxLength={100} required />
          <textarea name="body" className="input" rows={5} maxLength={POST_MAX} placeholder="Write your post (plain text)" required />
          <button className="btn">Post</button>
        </form>) : <p className="text-sm text-zinc-400">{r.category.staffOnly ? "Only staff can start threads here." : auth ? "Link your Minecraft account to post." : "Sign in to post."}</p>}
    </div>
  );
}
