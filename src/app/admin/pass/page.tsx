import { notFound, redirect } from "next/navigation";
import { getPrisma } from "../../../lib/db.ts";
import { csrfToken, currentAuth } from "../../../web/session.ts";
import { getPassConfig, listTiers } from "../../../services/pass.ts";
import { passConfigAction, passExamplesAction, passGiveStarsAction, passTierDeleteAction, passTierSaveAction } from "../../actions.ts";
import { AdminNav } from "../AdminNav.tsx";
import { Notice } from "../../Notice.tsx";

export const dynamic = "force-dynamic";

export default async function AdminPass({ searchParams }: { searchParams: Promise<{ ok?: string; e?: string }> }) {
  const auth = await currentAuth();
  if (!auth) redirect("/login");
  if (auth.user.role !== "ADMIN" || auth.user.status !== "ACTIVE") notFound();
  const sp = await searchParams;
  const db = getPrisma();
  const [cfg, tiers] = await Promise.all([getPassConfig(db), listTiers(db)]);
  const csrf = await csrfToken();
  const hidden = <input type="hidden" name="_csrf" value={csrf} />;
  const tierFields = (t?: (typeof tiers)[number]) => (
    <>
      {t && <input type="hidden" name="id" value={t.id} />}
      <div><label className="label">Level</label><input name="level" type="number" min={1} max={100} className="input" required defaultValue={t?.level ?? tiers.length + 1} /></div>
      <div><label className="label">Stars needed</label><input name="stars" type="number" min={1} className="input" required defaultValue={t?.stars ?? 5} /></div>
      <div className="sm:col-span-2"><label className="label">Name shown to players</label><input name="label" className="input" maxLength={60} required defaultValue={t?.label ?? ""} /></div>
      <div><label className="label">Reward</label><select name="kind" className="input" defaultValue={t?.kind ?? "TOKENS"}><option value="TOKENS">Tokens</option><option value="ITEM">Item (commands)</option></select></div>
      <div><label className="label">Tokens (for Tokens)</label><input name="tokens" type="number" min={0} className="input" defaultValue={t?.tokens ?? 10} /></div>
      <div><label className="label">Event id (empty = main tokens)</label><input name="eventSlug" className="input" maxLength={32} defaultValue={t?.eventSlug ?? ""} /></div>
      <div className="sm:col-span-2"><label className="label">Commands (for Item, one per line, {"{player}"} = the player)</label><textarea name="commands" className="input font-mono text-xs" rows={2} defaultValue={t?.commands.join("\n") ?? ""} /></div>
    </>
  );
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Admin</h1>
      <AdminNav current="pass" />
      <Notice ok={sp.ok} error={sp.e} />
      <p className="text-sm text-zinc-400">The reward pass at <a href="/pass">/pass</a>: players collect <b>stars</b> by playing and tick off tiers to unlock rewards. Switch it on and set how many stars each activity gives. Stars only start counting once the pass is on.</p>
      <form action={passConfigAction} className="card grid gap-3 sm:grid-cols-3">{hidden}
        <label className="flex items-center gap-2 text-sm sm:col-span-3"><input type="checkbox" name="enabled" value="1" defaultChecked={cfg.enabled} /> Reward pass is on</label>
        <div className="sm:col-span-3"><label className="label">Name</label><input name="title" className="input" maxLength={40} defaultValue={cfg.title} /></div>
        <div><label className="label">Stars: daily reward</label><input name="starsDaily" type="number" min={0} className="input" defaultValue={cfg.starsDaily} /></div>
        <div><label className="label">Extra on every 7th day in a row</label><input name="starsStreak7" type="number" min={0} className="input" defaultValue={cfg.starsStreak7} /></div>
        <div><label className="label">Stars: each vote</label><input name="starsVote" type="number" min={0} className="input" defaultValue={cfg.starsVote} /></div>
        <div><label className="label">Stars: each full hour played</label><input name="starsHour" type="number" min={0} className="input" defaultValue={cfg.starsHour} /></div>
        <div><label className="label">Stars: each advent door</label><input name="starsAdvent" type="number" min={0} className="input" defaultValue={cfg.starsAdvent} /></div>
        <div className="sm:col-span-3"><button className="btn">Save</button></div>
      </form>
      <form action={passGiveStarsAction} className="card grid gap-3 sm:grid-cols-4">{hidden}<h2 className="font-semibold sm:col-span-4">Give or take stars</h2>
        <div><label className="label">Player</label><input name="username" className="input" required /></div>
        <div><label className="label">Stars (negative takes)</label><input name="amount" type="number" className="input" required defaultValue={5} /></div>
        <div className="sm:col-span-2"><label className="label">Note (optional)</label><input name="note" className="input" maxLength={120} /></div>
        <div className="sm:col-span-4"><button className="btn">Apply</button></div>
      </form>
      <form action={passTierSaveAction} className="card grid gap-3 sm:grid-cols-2">{hidden}<h2 className="font-semibold sm:col-span-2">Add a tier</h2>{tierFields()}<div className="sm:col-span-2"><button className="btn">Add tier</button></div></form>
      {tiers.length === 0 && <form action={passExamplesAction}>{hidden}<button className="btn-ghost">Add 10 example tiers</button></form>}
      {tiers.map((t) => (
        <details key={t.id} className="card"><summary className="cursor-pointer text-sm"><b>Level {t.level}</b> · ★ {t.stars} · {t.label}</summary>
          <form action={passTierSaveAction} className="mt-3 grid gap-3 sm:grid-cols-2">{hidden}{tierFields(t)}<div className="sm:col-span-2"><button className="btn">Save</button></div></form>
          <form action={passTierDeleteAction} className="mt-2">{hidden}<input type="hidden" name="id" value={t.id} /><button className="btn-ghost text-red-400">Delete</button></form>
        </details>))}
    </div>
  );
}
