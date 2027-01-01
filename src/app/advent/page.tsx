import { getPrisma } from "../../lib/db.ts";
import { csrfToken, currentAuth } from "../../web/session.ts";
import { adventStatus } from "../../services/advent.ts";
import { adventOpenAction } from "../actions.ts";
import { Notice } from "../Notice.tsx";

export const dynamic = "force-dynamic";

export default async function Advent({ searchParams }: { searchParams: Promise<{ e?: string; ok?: string }> }) {
  const { e, ok } = await searchParams;
  const db = getPrisma();
  const auth = await currentAuth();
  const acct = auth?.user.status === "ACTIVE" ? await db.minecraftAccount.findUnique({ where: { userId: auth.user.id } }) : null;
  const st = await adventStatus(db, acct?.id ?? null).catch(() => null);
  if (!st) return <p className="text-sm text-zinc-400">The calendar is not available right now.</p>;
  const { cfg } = st;
  if (!cfg.enabled) return <div className="space-y-4"><h1 className="text-2xl font-bold">{cfg.title}</h1><p className="text-zinc-400">The calendar is not running right now.</p></div>;
  const csrf = auth ? await csrfToken() : "";
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">{cfg.title}</h1>
      <Notice error={e} ok={ok} />
      <p className="text-sm text-zinc-400">
        {st.current === 0 ? `Opens on ${cfg.start}.` : st.current > cfg.doors ? "The calendar is over. Thanks for playing!" : cfg.catchUp ? "Open today's door, or any earlier door you missed." : "Open one door each day."}
        {!acct && " Log in and link your Minecraft account to open doors."}
      </p>
      <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-6">
        {st.doors.map((d) => (
          <div key={d.day} className={`card flex min-h-28 flex-col items-center justify-between gap-1 text-center ${d.opened ? "border-emerald-700/50" : d.day === st.current ? "border-orange-500" : ""}`}>
            <p className="text-2xl font-bold">{d.day}</p>
            {d.opened ? <p className="text-xs text-emerald-400">{d.reward?.label ?? "Opened"}</p>
              : d.openable && acct ? <form action={adventOpenAction}><input type="hidden" name="_csrf" value={csrf} /><input type="hidden" name="day" value={d.day} /><button className="btn text-sm">Open</button></form>
              : <p className="text-xs text-zinc-500">{st.current !== 0 && d.day < st.current ? "Missed" : "Locked"}</p>}
          </div>))}
      </div>
    </div>
  );
}
