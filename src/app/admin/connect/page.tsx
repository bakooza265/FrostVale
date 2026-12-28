import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { currentAuth } from "../../../web/session.ts";
import { connectInfo } from "../../../services/connect.ts";
import { CopyButton } from "../../CopyButton.tsx";
import { AdminNav } from "../AdminNav.tsx";

export const dynamic = "force-dynamic";

export default async function AdminConnect({ searchParams }: { searchParams: Promise<{ name?: string }> }) {
  const auth = await currentAuth();
  if (!auth) redirect("/login");
  if (auth.user.role !== "ADMIN" || auth.user.status !== "ACTIVE") notFound();
  const { name } = await searchParams;
  const h = await headers();
  const info = connectInfo(process.env, h.get("x-forwarded-host") ?? h.get("host"), h.get("x-forwarded-proto"), name ?? "main");
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Admin</h1>
      <AdminNav current="connect" />
      <section className="card space-y-3">
        <h2 className="font-semibold">Connect a Minecraft server (the easy way)</h2>
        {!info.secretSet && <p className="text-sm text-red-400">This website has no <code>NOVAVAULT_SERVER_SECRET</code> yet. Add it in your hosting settings (Vercel: Settings, Environment Variables), redeploy, then come back here.</p>}
        {info.secretSet && !info.secretOk && <p className="text-sm text-amber-400">The secret is shorter than 32 characters. The plugin will refuse it. Make it longer and redeploy.</p>}
        {!info.revealed && <p className="rounded-lg border border-zinc-800 p-3 text-sm text-zinc-300">For safety this page does not print your secret. Replace <code>YOUR-SECRET</code> in the command with the value of <code>NOVAVAULT_SERVER_SECRET</code> from your hosting settings. Want it filled in for you? Add <code>NOVAVAULT_SHOW_SECRET=on</code> there, redeploy, and turn it off again after you have connected your servers.</p>}
        <ol className="list-decimal space-y-1 pl-5 text-sm text-zinc-300">
          <li>Put the NovaVault jar in the server&apos;s <b>plugins</b> folder and start the server once.</li>
          <li>Open the server <b>console</b> (not the in-game chat) and paste the command below.</li>
          <li>Restart the server. Then run <code>/tokens admin test</code> to check the connection.</li>
        </ol>
        <details className="rounded-lg border border-zinc-800 p-3">
          <summary className="cursor-pointer text-sm">Show the command{info.revealed ? " (it contains your secret: keep it private)" : ""}</summary>
          <div className="mt-3 space-y-2">
            <pre className="overflow-x-auto whitespace-pre-wrap break-all rounded bg-zinc-950 p-3 text-xs">{info.command}</pre>
            <CopyButton text={info.command} />
          </div>
        </details>
        <form method="get" className="flex flex-wrap items-end gap-2 text-sm">
          <div><label className="label" htmlFor="name">Name of this Minecraft server</label>
            <input id="name" name="name" defaultValue={name ?? "main"} className="input" maxLength={32} pattern="[A-Za-z0-9_-]+" /></div>
          <button className="btn-ghost">Update command</button>
        </form>
        <p className="text-xs text-zinc-500">The name only labels the server on this website (letters, digits, _ and -). Use a different one for every Minecraft server you connect.</p>
      </section>
      <section className="card space-y-3">
        <h2 className="font-semibold">Or edit config.yml by hand</h2>
        <details className="rounded-lg border border-zinc-800 p-3">
          <summary className="cursor-pointer text-sm">Show the lines{info.revealed ? " (they contain your secret)" : ""}</summary>
          <div className="mt-3 space-y-2">
            <pre className="overflow-x-auto whitespace-pre-wrap break-all rounded bg-zinc-950 p-3 text-xs">{info.yaml}</pre>
            <CopyButton text={info.yaml} />
          </div>
        </details>
        <p className="text-xs text-zinc-500">File: <code>plugins/NovaVault/config.yml</code>. Replace the 3 lines under <code>api:</code>, then restart.</p>
      </section>
    </div>
  );
}
