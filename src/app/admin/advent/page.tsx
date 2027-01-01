import { notFound, redirect } from "next/navigation";
import { getPrisma } from "../../../lib/db.ts";
import { csrfToken, currentAuth } from "../../../web/session.ts";
import { getAdventConfig } from "../../../services/advent.ts";
import { adventConfigAction, adventDoorClearAction, adventDoorSaveAction, adventExamplesAction } from "../../actions.ts";
import { AdminNav } from "../AdminNav.tsx";
import { Notice } from "../../Notice.tsx";

export const dynamic = "force-dynamic";

export default async function AdminAdvent({ searchParams }: { searchParams: Promise<{ ok?: string; e?: string }> }) {
  const auth = await currentAuth();
  if (!auth) redirect("/login");
  if (auth.user.role !== "ADMIN" || auth.user.status !== "ACTIVE") notFound();
  const sp = await searchParams;
  const db = getPrisma();
  const [cfg, doors] = await Promise.all([getAdventConfig(db), db.adventDoor.findMany({ orderBy: { day: "asc" } })]);
  const byDay = new Map(doors.map((d) => [d.day, d]));
  const csrf = await csrfToken();
  const hidden = <input type="hidden" name="_csrf" value={csrf} />;
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Admin</h1>
      <AdminNav current="advent" />
      <Notice ok={sp.ok} error={sp.e} />
      <p className="text-sm text-zinc-400">The advent calendar at <a href="/advent">/advent</a>: one door per day from the start date (UTC days). Each door holds tokens or an item. Opening a door also gives reward-pass stars when the pass is on.</p>
      <form action={adventConfigAction} className="card grid gap-3 sm:grid-cols-3">{hidden}
        <label className="flex items-center gap-2 text-sm sm:col-span-3"><input type="checkbox" name="enabled" value="1" defaultChecked={cfg.enabled} /> Calendar is on</label>
        <div><label className="label">Name</label><input name="title" className="input" maxLength={40} defaultValue={cfg.title} /></div>
        <div><label className="label">First day (year-month-day)</label><input name="start" className="input" defaultValue={cfg.start} /></div>
        <div><label className="label">Number of doors (max 31)</label><input name="doors" type="number" min={1} max={31} className="input" defaultValue={cfg.doors} /></div>
        <label className="flex items-center gap-2 text-sm sm:col-span-3"><input type="checkbox" name="catchUp" value="1" defaultChecked={cfg.catchUp} /> Let players open doors they missed</label>
        <div className="sm:col-span-3"><button className="btn">Save</button></div>
      </form>
      <form action={adventExamplesAction}>{hidden}<button className="btn-ghost">Fill empty doors with example tokens</button></form>
      <div className="space-y-2">
        {Array.from({ length: cfg.doors }, (_, k) => k + 1).map((day) => { const d = byDay.get(day); return (
          <details key={day} className="card"><summary className="cursor-pointer text-sm"><b>Door {day}</b> · {d ? d.label : <span className="text-amber-400">empty</span>}</summary>
            <form action={adventDoorSaveAction} className="mt-3 grid gap-3 sm:grid-cols-2">{hidden}<input type="hidden" name="day" value={day} />
              <div className="sm:col-span-2"><label className="label">Name shown to players</label><input name="label" className="input" maxLength={60} required defaultValue={d?.label ?? ""} /></div>
              <div><label className="label">Reward</label><select name="kind" className="input" defaultValue={d?.kind ?? "TOKENS"}><option value="TOKENS">Tokens</option><option value="ITEM">Item (commands)</option></select></div>
              <div><label className="label">Tokens (for Tokens)</label><input name="tokens" type="number" min={0} className="input" defaultValue={d?.tokens ?? 10} /></div>
              <div><label className="label">Event id (empty = main tokens)</label><input name="eventSlug" className="input" maxLength={32} defaultValue={d?.eventSlug ?? ""} /></div>
              <div className="sm:col-span-2"><label className="label">Commands (for Item, one per line, {"{player}"} = the player)</label><textarea name="commands" className="input font-mono text-xs" rows={2} defaultValue={d?.commands.join("\n") ?? ""} /></div>
              <div className="sm:col-span-2"><button className="btn">Save door</button></div>
            </form>
            {d && <form action={adventDoorClearAction} className="mt-2">{hidden}<input type="hidden" name="day" value={day} /><button className="btn-ghost text-red-400">Empty this door</button></form>}
          </details>); })}
      </div>
    </div>
  );
}
