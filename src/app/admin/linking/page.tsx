import { notFound, redirect } from "next/navigation";
import { headers } from "next/headers";
import { getPrisma } from "../../../lib/db.ts";
import { csrfToken, currentAuth } from "../../../web/session.ts";
import { siteOrigin } from "../../../services/connect.ts";
import { PROVIDER_IDS, getProviderConfig, redirectUri, type ProviderConfig, type ProviderId } from "../../../services/oauth-link.ts";
import { adminOauthAction } from "../../actions.ts";
import { AdminNav } from "../AdminNav.tsx";
import { Notice } from "../../Notice.tsx";

export const dynamic = "force-dynamic";

const STEPS: Record<ProviderId, string[]> = {
  discord: [
    "Open discord.com/developers/applications and press New Application. Give it a name.",
    "Open OAuth2 in the left menu. Under Redirects press Add Redirect and paste the redirect address below (exactly).",
    "On the same page copy the Client ID. Press Reset Secret and copy the Client Secret. Paste both below and press Save.",
  ],
  google: [
    "Open console.cloud.google.com and sign in. At the top press the project menu, then New Project, name it and press Create.",
    "In the menu open APIs & Services > OAuth consent screen (Google may call it Google Auth Platform). Choose External, give the app a name, add your e-mail as support and developer contact, and save. Add the scopes openid and profile if it asks. While the app is in Testing mode only e-mails you add under Test users can sign in; press Publish app to let everyone.",
    "Open APIs & Services > Credentials > Create Credentials > OAuth client ID. Application type: Web application. Under Authorized redirect URIs press Add URI and paste the redirect address below (exactly).",
    "Press Create. Copy the Client ID and the Client secret, paste both below, tick Turn on, and press Save.",
  ],
  custom: [
    "Pick any service that supports the standard OAuth 2.0 \"authorization code\" sign-in (Twitch, GitHub, Microsoft, Steam bridges, your own login...). Create an app there and add the redirect address below.",
    "Find three links in that service's developer docs: the Authorize link, the Token link and the User info link. All three must start with https://.",
    "Find the name of the field in the User info answer that holds the account id (for example id or sub) and one for the display name (for example name or login). Use dots for nested fields, like data.id.",
    "Paste everything below, tick Turn on, and press Save. Only the account id and display name are kept. No e-mail.",
  ],
};
const DEFAULTS: Record<ProviderId, string> = { discord: "A long number, like 123456789012345678", google: "Like 1234567890-abc.apps.googleusercontent.com", custom: "From the service's developer page" };

function Provider({ c, origin, hidden }: { c: ProviderConfig; origin: string; hidden: React.ReactNode }) {
  const p = c.provider;
  const title = p === "custom" ? "Custom sign-in (any OAuth 2.0 service)" : c.label;
  return (
    <section className="card space-y-3">
      <h2 className="font-semibold">{title} <span className={`ml-2 text-xs font-normal ${c.enabled ? "text-emerald-400" : "text-zinc-500"}`}>{c.enabled ? "ON" : c.configured ? "saved, switched off" : "off"}</span></h2>
      {p === "google" && <p className="text-sm text-zinc-400">Google is <b>off by default</b>. It only turns on when you finish the steps and tick Turn on.</p>}
      {c.fromEnv && <p className="text-xs text-zinc-500">The Client ID and Secret are set on your host (NOVAVAULT_{p.toUpperCase()}_CLIENT_ID / _SECRET) and win over the boxes below.</p>}
      <details className="text-sm text-zinc-400">
        <summary className="cursor-pointer text-amber-400">Step by step</summary>
        <ol className="mt-2 list-decimal space-y-1 pl-5">{STEPS[p].map((t, i) => <li key={i}>{t}</li>)}</ol>
      </details>
      <p className="text-sm">Redirect address: <code className="break-all text-amber-400">{redirectUri(origin, p)}</code></p>
      <form action={adminOauthAction} className="space-y-3">{hidden}<input type="hidden" name="provider" value={p} />
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="enabled" value="1" defaultChecked={c.enabled} /> Turn on (players see the Link button in Settings)</label>
        {p === "custom" && (
          <div className="grid gap-3 sm:grid-cols-2">
            <div><label className="label" htmlFor="c-label">Button name</label><input id="c-label" name="label" defaultValue={c.custom?.label ?? ""} className="input" maxLength={24} placeholder="Twitch" /></div>
            <div><label className="label" htmlFor="c-scope">Scope (what to ask for, can be empty)</label><input id="c-scope" name="scope" defaultValue={c.custom?.scope ?? ""} className="input font-mono" maxLength={100} placeholder="openid" /></div>
            <div className="sm:col-span-2"><label className="label" htmlFor="c-auth">Authorize link</label><input id="c-auth" name="authorizeUrl" defaultValue={c.custom?.authorizeUrl ?? ""} className="input font-mono" maxLength={300} placeholder="https://service.example/oauth/authorize" /></div>
            <div className="sm:col-span-2"><label className="label" htmlFor="c-token">Token link</label><input id="c-token" name="tokenUrl" defaultValue={c.custom?.tokenUrl ?? ""} className="input font-mono" maxLength={300} placeholder="https://service.example/oauth/token" /></div>
            <div className="sm:col-span-2"><label className="label" htmlFor="c-info">User info link</label><input id="c-info" name="userinfoUrl" defaultValue={c.custom?.userinfoUrl ?? ""} className="input font-mono" maxLength={300} placeholder="https://service.example/api/me" /></div>
            <div><label className="label" htmlFor="c-id">Account id field</label><input id="c-id" name="idField" defaultValue={c.custom?.idField ?? "id"} className="input font-mono" maxLength={40} /></div>
            <div><label className="label" htmlFor="c-name">Display name field</label><input id="c-name" name="nameField" defaultValue={c.custom?.nameField ?? "name"} className="input font-mono" maxLength={40} /></div>
          </div>)}
        <div className="grid gap-3 sm:grid-cols-2">
          <div><label className="label" htmlFor={`${p}-id`}>Client ID (empty = clear and turn off)</label><input id={`${p}-id`} name="clientId" defaultValue={c.fromEnv ? "" : c.clientId} className="input font-mono" maxLength={200} autoComplete="off" placeholder={DEFAULTS[p]} /></div>
          <div><label className="label" htmlFor={`${p}-secret`}>Client Secret {c.clientSecret && !c.fromEnv ? "(saved, leave empty to keep)" : ""}</label><input id={`${p}-secret`} name="clientSecret" type="password" className="input font-mono" maxLength={300} autoComplete="new-password" /></div>
        </div>
        <button className="btn">Save</button>
      </form>
    </section>);
}

export default async function LinkingPage({ searchParams }: { searchParams: Promise<{ e?: string; ok?: string }> }) {
  const auth = await currentAuth();
  if (!auth) redirect("/login");
  if (auth.user.role !== "ADMIN" || auth.user.status !== "ACTIVE") notFound();
  const { e, ok } = await searchParams;
  const db = getPrisma(), csrf = await csrfToken();
  const h = await headers();
  const origin = siteOrigin(process.env, h.get("x-forwarded-host") ?? h.get("host"), h.get("x-forwarded-proto"));
  const cfgs = await Promise.all(PROVIDER_IDS.map((p) => getProviderConfig(db, p)));
  const hidden = <input type="hidden" name="_csrf" value={csrf} />;
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Account linking</h1>
      <AdminNav current="linking" />
      <Notice error={e} ok={ok} />
      <section className="card space-y-1">
        <p className="text-sm text-zinc-400">Players can link their website account with a Discord or Google account, or with a sign-in you add yourself. They approve on the other site&apos;s own page; we only keep the account id and a display name (no e-mail, no password). Each provider has its own switch. <b>Google and Custom are off until you turn them on.</b> Written guide: <a className="text-amber-400" href="/dev/docs/linking">Dev docs &gt; Account linking</a>.</p>
        <p className="text-xs text-zinc-500">Your site address is {origin}. If that is not your real address, set SITE_URL on your host first, because the providers send players back to it.</p>
      </section>
      {cfgs.map((c) => <Provider key={c.provider} c={c} origin={origin} hidden={hidden} />)}
    </div>
  );
}
