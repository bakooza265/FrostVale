import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getPrisma } from "../../../lib/db.ts";
import { csrfToken, currentAuth } from "../../../web/session.ts";
import { deleteStatus } from "../../../services/account-delete.ts";
import { deleteFinishAction, deleteRequestAction } from "../../actions.ts";
import { AutoRefresh } from "../../AutoRefresh.tsx";
import { Notice } from "../../Notice.tsx";

export const dynamic = "force-dynamic";

export default async function DeleteAccount({ searchParams }: { searchParams: Promise<{ e?: string }> }) {
  const auth = await currentAuth();
  if (!auth) redirect("/login");
  const { e } = await searchParams;
  const db = getPrisma();
  const linked = await db.minecraftAccount.findUnique({ where: { userId: auth.user.id }, select: { id: true } });
  const status = await deleteStatus(db, auth.user.id);
  const code = (await cookies()).get("nv_del")?.value;
  const csrf = await csrfToken();
  const hidden = <input type="hidden" name="_csrf" value={csrf} />;
  const ready = !linked || status === "CONFIRMED";
  return (
    <div className="card mx-auto max-w-lg space-y-4">
      <h1 className="text-xl font-bold">Delete my account</h1>
      <Notice error={e} />
      <p className="text-sm text-zinc-300">This removes your website account, profile and sign-in for good. Your Minecraft name and its tokens stay on the server, but the website link is cut. It cannot be undone. {linked ? "To make sure it is really you, you also confirm it in the game." : ""}</p>
      {!linked || status === "NONE" ? (
        !linked ? null : (
          <form action={deleteRequestAction} className="space-y-3">{hidden}
            <div><label className="label" htmlFor="pw">Your password</label><input id="pw" name="password" type="password" className="input" required autoComplete="current-password" /></div>
            <button className="btn">Start deleting</button>
          </form>)
      ) : status === "WAITING_FOR_GAME" ? (
        <div className="space-y-2">
          <AutoRefresh everyMs={5000} />
          {code ? <p className="text-sm">Join the server with <b>{auth.user.minecraftUsername}</b> and type:</p> : <p className="text-sm text-amber-400">Your code is not shown on this device. Start again to get a new one.</p>}
          {code && <p className="rounded-lg bg-zinc-900 p-3 font-mono text-lg">/confirmt {code}</p>}
          <p className="text-xs text-zinc-400">This page updates by itself once the game accepted it (valid for 15 minutes).</p>
        </div>
      ) : null}
      {ready && (
        <form action={deleteFinishAction} className="space-y-3">{hidden}
          {linked && <p className="text-sm text-emerald-400">Confirmed in the game.</p>}
          <div><label className="label" htmlFor="pw2">Your password</label><input id="pw2" name="password" type="password" className="input" required autoComplete="current-password" /></div>
          <div><label className="label" htmlFor="nm">Type your Minecraft name ({auth.user.minecraftUsername}) to confirm</label><input id="nm" name="minecraftUsername" className="input" required autoComplete="off" /></div>
          <button className="btn !bg-red-600">Delete my account</button>
        </form>)}
    </div>
  );
}
