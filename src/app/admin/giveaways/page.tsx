import { notFound, redirect } from "next/navigation";
import { getPrisma } from "../../../lib/db.ts";
import { csrfToken, currentAuth } from "../../../web/session.ts";
import { drawDue, listGiveaways, MAX_WINNERS } from "../../../services/giveaways.ts";
import { getBranding } from "../../../services/branding.ts";
import { giveawayAdminAction, giveawayCreateAction } from "../../actions.ts";
import { AdminNav } from "../AdminNav.tsx";
import { Notice } from "../../Notice.tsx";

export const dynamic = "force-dynamic";
const stamp = (d: Date | null) => (d ? d.toISOString().slice(0, 16).replace("T", " ") + " UTC" : "");

export default async function AdminGiveaways({ searchParams }: { searchParams: Promise<{ ok?: string; e?: string }> }) {
  const auth = await currentAuth();
  if (!auth) redirect("/login");
  if (auth.user.role !== "ADMIN" || auth.user.status !== "ACTIVE") notFound();
  const sp = await searchParams;
  const db = getPrisma();
  await drawDue(db).catch(() => 0);
  const [list, events, brand] = await Promise.all([listGiveaways(db), db.shopEvent.findMany({ orderBy: { createdAt: "desc" }, select: { slug: true, name: true, tokenName: true } }), getBranding(db)]);
  const csrf = await csrfToken();
  const hidden = <input type="hidden" name="_csrf" value={csrf} />;
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Admin</h1>
      <AdminNav current="giveaways" />
      <Notice ok={sp.ok} error={sp.e} />
      <p className="text-sm text-zinc-400">Start a giveaway. Players with a linked account press Enter on the <a href="/giveaways">Giveaways page</a>. When the time is up the winners are drawn at random and paid automatically (or press Draw now). Give 0 tokens to hand out a prize yourself (a rank, an item): the winners are shown here and on the page.</p>
      <form action={giveawayCreateAction} className="card grid gap-3 sm:grid-cols-2">{hidden}
        <div className="sm:col-span-2"><label className="label" htmlFor="title">Title</label><input id="title" name="title" className="input" maxLength={80} required placeholder="Winter giveaway" /></div>
        <div className="sm:col-span-2"><label className="label" htmlFor="description">Text (optional)</label><textarea id="description" name="description" className="input" rows={2} maxLength={500} /></div>
        <div><label className="label" htmlFor="currency">Currency</label>
          <select id="currency" name="currency" className="input" defaultValue="main"><option value="main">{brand.currencyMany} (main)</option>{events.map((ev) => <option key={ev.slug} value={ev.slug}>{ev.tokenName} ({ev.name} event)</option>)}</select></div>
        <div><label className="label" htmlFor="amount">Tokens each winner gets (0 = a prize you give yourself)</label><input id="amount" name="amount" type="number" min={0} defaultValue={100} className="input" /></div>
        <div><label className="label" htmlFor="winners">How many winners (max {MAX_WINNERS})</label><input id="winners" name="winners" type="number" min={1} max={MAX_WINNERS} defaultValue={1} className="input" /></div>
        <div><label className="label" htmlFor="endsAt">Ends (UTC, e.g. 2026-12-31 or 2026-12-31 18:00)</label><input id="endsAt" name="endsAt" className="input" required placeholder="2026-12-31 18:00" /></div>
        <div className="sm:col-span-2"><label className="label" htmlFor="prizeText">Prize wording (shown to players; needed when tokens are 0)</label><input id="prizeText" name="prizeText" className="input" maxLength={120} placeholder="VIP rank for a month" /></div>
        <div className="sm:col-span-2"><button className="btn">Start giveaway</button></div>
      </form>
      <div className="space-y-3">
        {list.length === 0 && <p className="text-sm text-zinc-400">No giveaways yet.</p>}
        {list.map((g) => (
          <div key={g.id} className={`card space-y-1 ${g.status === "CANCELLED" ? "opacity-60" : ""}`}>
            <div className="flex flex-wrap items-center gap-2"><h2 className="font-semibold">{g.title}</h2><span className="rounded-full bg-zinc-800 px-2 py-0.5 text-xs">{g.status === "OPEN" ? "Open" : g.status === "DRAWN" ? "Drawn" : "Cancelled"}</span></div>
            <p className="text-sm text-zinc-400">{g.amount > 0 ? `${g.amount} ${g.event?.tokenName ?? brand.currencyMany} each` : g.prizeText} · {g.winners} winner(s) · {g.entryCount} entered · ends {stamp(g.endsAt)}</p>
            {g.status === "DRAWN" && <p className="text-sm">Winners: <b className="text-orange-400">{g.winnerNames.join(", ") || "nobody entered"}</b>{g.amount === 0 && g.winnerNames.length > 0 && <span className="text-zinc-400"> (give the prize to them yourself)</span>}</p>}
            <div className="flex gap-2 pt-1">
              {g.status === "OPEN" && <form action={giveawayAdminAction}>{hidden}<input type="hidden" name="id" value={g.id} /><input type="hidden" name="what" value="draw" /><button className="btn-ghost">Draw now</button></form>}
              {g.status === "OPEN" && <form action={giveawayAdminAction}>{hidden}<input type="hidden" name="id" value={g.id} /><input type="hidden" name="what" value="cancel" /><button className="btn-ghost">Cancel</button></form>}
              {g.status !== "OPEN" && <form action={giveawayAdminAction}>{hidden}<input type="hidden" name="id" value={g.id} /><input type="hidden" name="what" value="delete" /><button className="btn-ghost text-red-400">Delete</button></form>}
            </div>
          </div>))}
      </div>
    </div>
  );
}
