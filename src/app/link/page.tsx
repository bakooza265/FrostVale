import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { csrfToken, currentAuth, FLASH_COOKIE } from "../../web/session.ts";
import { claimNameAction, newCodeAction } from "../actions.ts";
import { AutoRefresh } from "../AutoRefresh.tsx";
import { Notice } from "../Notice.tsx";

export default async function LinkPage({ searchParams }: { searchParams: Promise<{ e?: string }> }) {
  const auth = await currentAuth();
  if (!auth) redirect("/login");
  if (auth.user.status === "ACTIVE") redirect("/account");
  const { e } = await searchParams;
  const code = (await cookies()).get(FLASH_COOKIE)?.value;
  const csrf = await csrfToken();
  if (auth.user.namePending) return (
    <div className="card mx-auto max-w-lg space-y-4">
      <h1 className="text-xl font-bold">Welcome, {auth.user.displayName}</h1>
      <Notice error={e} />
      <p className="text-sm text-zinc-300">This account was made for you by an admin. Which Minecraft name is it for? You will prove it is yours in game in the next step. It can not be changed afterwards.</p>
      <form action={claimNameAction} className="space-y-3"><input type="hidden" name="_csrf" value={csrf} />
        <div><label className="label" htmlFor="mcname">Minecraft username</label><input id="mcname" name="minecraftUsername" className="input" required minLength={3} maxLength={16} pattern="[A-Za-z0-9_]{3,16}" autoComplete="off" /></div>
        <div><label className="label" htmlFor="mctype">Account type</label><select id="mctype" name="accountType" className="input"><option value="PREMIUM">Premium (paid Minecraft)</option><option value="OFFLINE">Offline (cracked)</option></select></div>
        <button className="btn">Continue</button>
      </form>
    </div>
  );
  return (
    <div className="card mx-auto max-w-lg space-y-4">
      <AutoRefresh everyMs={5000} />
      <h1 className="text-xl font-bold">Link your Minecraft account</h1>
      <Notice error={e} />
      {code ? (
        <>
          <p className="text-sm text-zinc-300">Join the server as <b>{auth.user.minecraftUsername}</b> and type:</p>
          <pre className="select-all rounded-lg bg-zinc-950 p-3 text-center text-lg text-amber-400">/confirmt {code}</pre>
          <p className="text-xs text-zinc-500">The code works once and expires in 15 minutes. This page updates by itself when you are linked.</p>
        </>
      ) : <p className="text-sm text-zinc-300">Your code is not shown any more. Get a new one below.</p>}
      <form action={newCodeAction}><input type="hidden" name="_csrf" value={csrf} /><button className="btn-ghost">Get a new code</button></form>
    </div>
  );
}
