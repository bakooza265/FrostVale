import { getPrisma } from "../../lib/db.ts";
import { csrfToken, currentAuth } from "../../web/session.ts";
import { drawDue, listGiveaways } from "../../services/giveaways.ts";
import { getBranding } from "../../services/branding.ts";
import { giveawayEnterAction } from "../actions.ts";
import { Notice } from "../Notice.tsx";

export const dynamic = "force-dynamic";
const when = (d: Date) => d.toISOString().slice(0, 16).replace("T", " ") + " UTC";

export default async function Giveaways({ searchParams }: { searchParams: Promise<{ e?: string; ok?: string }> }) {
  const { e, ok } = await searchParams;
  const db = getPrisma();
  await drawDue(db).catch(() => 0);
  const auth = await currentAuth();
  const acct = auth?.user.status === "ACTIVE" ? await db.minecraftAccount.findUnique({ where: { userId: auth.user.id } }) : null;
  const [all, brand] = await Promise.all([listGiveaways(db, 30).catch(() => null), getBranding(db).catch(() => null)]);
  const mine = new Set(acct ? (await db.giveawayEntry.findMany({ where: { mcAccountId: acct.id }, select: { giveawayId: true } })).map((x) => x.giveawayId) : []);
  const csrf = auth ? await csrfToken() : "";
  const shown = (all ?? []).filter((g) => g.status !== "CANCELLED");
  const open = shown.filter((g) => g.status === "OPEN"), done = shown.filter((g) => g.status === "DRAWN");
  const prize = (g: (typeof shown)[number]) => (g.amount > 0 ? `${g.amount} ${g.event?.tokenName ?? brand?.currencyMany ?? "tokens"}${g.prizeText ? ` + ${g.prizeText}` : ""}` : g.prizeText ?? "");
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Giveaways</h1>
      <Notice error={e} ok={ok} />
      {all === null && <p className="text-sm text-zinc-400">Giveaways are not available right now.</p>}
      {all !== null && open.length === 0 && <p className="text-zinc-400">No giveaway is running right now. Check back soon!</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        {open.map((g) => (
          <div key={g.id} className="card space-y-2">
            <h2 className="font-semibold">{g.title}</h2>
            {g.description && <p className="text-sm text-zinc-400">{g.description}</p>}
            <p className="text-sm">Prize: <b className="text-orange-400">{prize(g)}</b> · {g.winners} winner(s)</p>
            <p className="text-xs text-zinc-500">{g.entryCount} entered · ends {when(g.endsAt)}</p>
            {acct ? (mine.has(g.id) ? <p className="text-sm text-emerald-400">You are in. Good luck!</p>
              : <form action={giveawayEnterAction}><input type="hidden" name="_csrf" value={csrf} /><input type="hidden" name="id" value={g.id} /><button className="btn">Enter</button></form>)
              : <p className="text-sm text-zinc-400">Log in and link your Minecraft account to enter.</p>}
          </div>))}
      </div>
      {done.length > 0 && (
        <section className="space-y-2"><h2 className="font-semibold">Past giveaways</h2>
          {done.map((g) => <div key={g.id} className="card text-sm"><b>{g.title}</b> ({prize(g)}): {g.winnerNames.length ? <span className="text-orange-400">{g.winnerNames.join(", ")}</span> : <span className="text-zinc-400">nobody entered</span>}</div>)}
        </section>)}
    </div>
  );
}
