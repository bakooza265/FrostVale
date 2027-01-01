import { getPrisma } from "../../lib/db.ts";
import { csrfToken, currentAuth } from "../../web/session.ts";
import { getPassConfig, listTiers, passStatus } from "../../services/pass.ts";
import { passClaimAction } from "../actions.ts";
import { Notice } from "../Notice.tsx";

export const dynamic = "force-dynamic";

export default async function Pass({ searchParams }: { searchParams: Promise<{ e?: string; ok?: string }> }) {
  const { e, ok } = await searchParams;
  const db = getPrisma();
  const cfg = await getPassConfig(db).catch(() => null);
  if (!cfg) return <p className="text-sm text-zinc-400">The reward pass is not available right now.</p>;
  if (!cfg.enabled) return <div className="space-y-4"><h1 className="text-2xl font-bold">{cfg.title}</h1><p className="text-zinc-400">The reward pass is not running right now.</p></div>;
  const auth = await currentAuth();
  const acct = auth?.user.status === "ACTIVE" ? await db.minecraftAccount.findUnique({ where: { userId: auth.user.id } }) : null;
  const st = acct ? await passStatus(db, acct.id) : null;
  const tiers = st?.tiers ?? (await listTiers(db)).map((t) => ({ ...t, claimed: false, unlocked: false }));
  const csrf = auth ? await csrfToken() : "";
  const earn: string[] = [];
  if (cfg.starsDaily > 0) earn.push(`Daily reward: ${cfg.starsDaily} star${cfg.starsDaily > 1 ? "s" : ""}${cfg.starsStreak7 > 0 ? ` (+${cfg.starsStreak7} on every 7th day in a row)` : ""}`);
  if (cfg.starsVote > 0) earn.push(`Every vote: ${cfg.starsVote}`);
  if (cfg.starsHour > 0) earn.push(`Every full hour you play: ${cfg.starsHour}`);
  if (cfg.starsAdvent > 0) earn.push(`Every advent calendar door: ${cfg.starsAdvent}`);
  const top = tiers.length ? tiers[tiers.length - 1]!.stars : 0;
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">{cfg.title}</h1>
      <Notice error={e} ok={ok} />
      <section className="card space-y-2">
        <p className="text-lg">{st ? <>Your stars: <b className="text-orange-400">★ {st.stars}</b></> : "Log in and link your Minecraft account to collect stars."}</p>
        {st && top > 0 && <div className="h-2 overflow-hidden rounded-full bg-zinc-800"><div className="h-full bg-orange-500" style={{ width: `${Math.min(100, Math.round((st.stars / top) * 100))}%` }} /></div>}
        {earn.length > 0 && <div className="text-sm text-zinc-400"><p className="font-medium text-zinc-300">How to earn stars</p><ul className="list-disc pl-5">{earn.map((x) => <li key={x}>{x}</li>)}</ul></div>}
      </section>
      {tiers.length === 0 && <p className="text-zinc-400">No rewards have been added yet.</p>}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {tiers.map((t) => (
          <div key={t.id} className={`card space-y-1 ${t.claimed ? "opacity-60" : ""}`}>
            <p className="text-xs text-zinc-500">Level {t.level} · ★ {t.stars}</p>
            <p className="font-semibold">{t.label}</p>
            {t.claimed ? <p className="text-sm text-emerald-400">Claimed</p>
              : t.unlocked ? <form action={passClaimAction}><input type="hidden" name="_csrf" value={csrf} /><input type="hidden" name="id" value={t.id} /><button className="btn">Claim</button></form>
              : <p className="text-sm text-zinc-400">{st ? `${t.stars - st.stars} more star${t.stars - st.stars > 1 ? "s" : ""} to unlock` : "Locked"}</p>}
          </div>))}
      </div>
    </div>
  );
}
