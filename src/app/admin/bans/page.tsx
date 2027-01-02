import { notFound, redirect } from "next/navigation";
import { getPrisma } from "../../../lib/db.ts";
import { csrfToken, currentAuth } from "../../../web/session.ts";
import { listBans } from "../../../services/bans.ts";
import { banAction, unbanAction } from "../../actions.ts";
import { AdminNav } from "../AdminNav.tsx";
import { Notice } from "../../Notice.tsx";
import { Rich } from "../../Rich.tsx";

export const dynamic = "force-dynamic";
const at = (d: Date | null) => (d ? d.toISOString().slice(0, 16).replace("T", " ") + " UTC" : "never");

export default async function AdminBans({ searchParams }: { searchParams: Promise<{ ok?: string; e?: string }> }) {
  const auth = await currentAuth();
  if (!auth) redirect("/login");
  if (auth.user.role !== "ADMIN" || auth.user.status !== "ACTIVE") notFound();
  const sp = await searchParams;
  const bans = await listBans(getPrisma());
  const csrf = await csrfToken();
  const hidden = <input type="hidden" name="_csrf" value={csrf} />;
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Admin</h1>
      <AdminNav current="bans" />
      <Notice ok={sp.ok} error={sp.e} />
      <p className="text-sm text-zinc-400">A ban stops the person from signing in to the website. They are signed out everywhere at once and cannot register the name again, even after deleting their account. Admins cannot be banned. (This is the website; it does not ban them on the Minecraft server.)</p>
      <form action={banAction} className="card grid gap-3 sm:grid-cols-4">{hidden}
        <div><label className="label">Minecraft name</label><input name="username" className="input" required maxLength={16} /></div>
        <div><label className="label">Minutes (empty = forever)</label><input name="minutes" type="number" min={1} className="input" placeholder="1440 = 1 day" /></div>
        <div className="sm:col-span-2"><label className="label">Reason (shown to them). Colours like &lt;red&gt;, &lt;bold&gt; or &amp;c work; press Enter for a new line</label><textarea name="reason" rows={3} className="input font-mono" maxLength={700} /></div>
        <div className="sm:col-span-4"><button className="btn">Ban</button></div>
      </form>
      <div className="space-y-2">
        {bans.length === 0 && <p className="text-sm text-zinc-400">Nobody has been banned.</p>}
        {bans.map((b) => (
          <div key={b.id} className={`card flex flex-wrap items-center gap-3 text-sm ${b.active ? "" : "opacity-50"}`}>
            <b>{b.username}</b><span className="text-zinc-400">{b.active ? (b.expiresAt ? `until ${at(b.expiresAt)}` : "permanent") : b.revokedAt ? "lifted" : "expired"}</span>
            <span className="flex-1 text-zinc-300"><Rich text={b.reason ?? ""} /></span>
            {b.active && <form action={unbanAction}>{hidden}<input type="hidden" name="username" value={b.username} /><button className="btn-ghost">Unban</button></form>}
          </div>))}
      </div>
    </div>
  );
}
