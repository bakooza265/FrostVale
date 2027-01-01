import Link from "next/link";
import { getPrisma } from "../../lib/db.ts";
import { forumEnabled, listCategories } from "../../services/forum.ts";
import { Notice } from "../Notice.tsx";

export const dynamic = "force-dynamic";
const when = (d: Date) => d.toISOString().slice(0, 16).replace("T", " ") + " UTC";

export default async function Forum({ searchParams }: { searchParams: Promise<{ e?: string }> }) {
  const { e } = await searchParams;
  const db = getPrisma();
  const on = await forumEnabled(db).catch(() => false);
  if (!on) return <div className="space-y-3"><h1 className="text-2xl font-bold">Forum</h1><p className="text-zinc-400">The forum is not open right now.</p></div>;
  const cats = await listCategories(db).catch(() => null);
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Forum</h1>
      <Notice error={e} />
      {cats === null && <p className="text-sm text-zinc-400">The forum is not available right now.</p>}
      {cats?.length === 0 && <p className="text-zinc-400">No categories yet.</p>}
      {cats?.map((c) => (
        <Link key={c.id} href={`/forum/${c.slug}`} className="card block hover:border-orange-500">
          <p className="font-semibold">{c.name}{c.staffOnly && <span className="ml-2 rounded-full bg-zinc-800 px-2 py-0.5 text-xs font-normal">staff</span>}</p>
          {c.description && <p className="text-sm text-zinc-400">{c.description}</p>}
          <p className="text-xs text-zinc-500">{c.threadCount} thread{c.threadCount === 1 ? "" : "s"}{c.last ? ` · last: ${c.last.title} (${when(c.last.lastPostAt)})` : ""}</p>
        </Link>))}
    </div>
  );
}
