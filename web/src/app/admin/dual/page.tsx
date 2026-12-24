import { notFound, redirect } from "next/navigation";
import { getPrisma } from "../../../lib/db.ts";
import { csrfToken, currentAuth } from "../../../web/session.ts";
import { getDual } from "../../../services/dual-tokens.ts";
import { botTokenSet, getRoutes, MODES, TOPICS, type Topic } from "../../../services/notify.ts";
import { saveAlertsAction, saveDualAction, setP2wPolicyAction, testAlertAction } from "../../actions.ts";
import { AdminNav } from "../AdminNav.tsx";
import { Notice } from "../../Notice.tsx";

const MODE_LABEL: Record<string, string> = { off: "Off", webhook: "Discord webhook", bot: "Discord bot", custom: "Custom (any https address)" };

export default async function DualPage({ searchParams }: { searchParams: Promise<{ e?: string; ok?: string; ask?: string }> }) {
  const auth = await currentAuth();
  if (!auth) redirect("/login");
  if (auth.user.role !== "ADMIN" || auth.user.status !== "ACTIVE") notFound();
  const { e, ok, ask } = await searchParams;
  const db = getPrisma(); const csrf = await csrfToken();
  const [d, routes, hasBot] = await Promise.all([getDual(db), getRoutes(db), botTokenSet(db)]);
  const hidden = <input type="hidden" name="_csrf" value={csrf} />;
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Two token kinds &amp; alerts</h1>
      <AdminNav current="dual" />
      <Notice error={e} ok={ok} />

      {(!d.policyAsked || ask) && (
        <form action={setP2wPolicyAction} className="card space-y-3 border-amber-600">
          {hidden}<input type="hidden" name="next" value="/admin/dual" />
          <h2 className="font-semibold">Owner question: may real money buy gameplay advantages (pay-to-win)?</h2>
          <p className="text-sm text-zinc-400">Mojang&apos;s rules for servers do not allow selling gameplay advantages for real money. The safe answer is the first one. You can change it any time on this page.</p>
          <div className="flex flex-wrap gap-3">
            <button name="answer" value="cosmetic" className="btn">Cosmetics and perks only (recommended)</button>
            <button name="answer" value="allow" className="btn-ghost">Allow pay-to-win</button>
          </div>
        </form>)}

      <form action={saveDualAction} className="card space-y-3">
        {hidden}
        <h2 className="font-semibold">Two token kinds</h2>
        <p className="text-sm text-zinc-400">Off = the normal single-token shop (the old way). On = a second kind of token, for items that are paid for with real money. Free-to-play tokens stay as they are (earned by playing). Players ask for pay-to-win tokens on the Events page, the staff get an alert (see below) and give the tokens by hand. Nothing is charged on the website.</p>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="enabled" defaultChecked={d.enabled} /> Switched on</label>
        <div><label className="label">Name of the pay-to-win tokens</label><input name="tokenName" defaultValue={d.p2wName} maxLength={40} className="input" /></div>
        <div className="grid gap-3 sm:grid-cols-2"><div><label className="label">Requests per player per hour (1-20)</label><input name="perHour" type="number" min="1" max="20" defaultValue={d.perHour} className="input" /></div><div><label className="label">Biggest amount in one request</label><input name="maxAmount" type="number" min="1" max="1000000" defaultValue={d.maxAmount} className="input" /></div></div>
        <p className="text-sm text-zinc-400">Make an item cost these tokens: Admin &gt; Shop items &gt; set its event id to <code>p2w</code> (or <code>p2w-vip</code>, <code>p2w-gold</code>... make as many as you like under Admin &gt; Events, any id starting with <code>p2w-</code> counts as a pay-to-win token kind, and they can all run at the same time). Give tokens to a player: Admin &gt; Events &gt; <code>p2w</code>. Switching this off hides those items; nothing is lost.</p>
        <button className="btn">Save</button>
      </form>

      {d.policyAsked && (
        <form action={setP2wPolicyAction} className="card space-y-2">
          {hidden}<input type="hidden" name="next" value="/admin/dual" />
          <h2 className="font-semibold">Pay-to-win rule</h2>
          <p className="text-sm">Now: <b>{d.p2wAllowed ? "pay-to-win allowed" : "cosmetics and perks only"}</b>. {d.p2wAllowed ? "" : "Items sold for these tokens must be ticked \"cosmetic / perk only\"."} If you change it to cosmetics only, items that are not ticked stop being for sale.</p>
          <div className="flex flex-wrap gap-3">
            <button name="answer" value="cosmetic" className="btn-ghost">Cosmetics and perks only</button>
            <button name="answer" value="allow" className="btn-ghost">Allow pay-to-win</button>
          </div>
        </form>)}

      <form action={saveAlertsAction} className="card space-y-4">
        {hidden}
        <h2 className="font-semibold">Alerts: how the staff get told</h2>
        <p className="text-sm text-zinc-400">Everything that needs a Discord message or a bot is listed here, each with its own way. Webhook = a link from Discord (Channel settings &gt; Integrations &gt; Webhooks). Bot = your own Discord bot token and a channel id. Custom = any https address that receives JSON (a bot written in any language, n8n, a Slack bridge). Custom requests carry an <code>x-novavault-signature</code> header (HMAC-SHA256 of the body) when you set a secret.</p>
        {(Object.keys(TOPICS) as Topic[]).map((t) => (
          <fieldset key={t} className="space-y-2 rounded-xl border border-zinc-800 p-3">
            <legend className="px-1 text-sm font-medium">{TOPICS[t]}</legend>
            <div><label className="label">Way</label><select name={`mode_${t}`} defaultValue={routes[t].mode} className="input">{MODES.map((m) => <option key={m} value={m}>{MODE_LABEL[m]}</option>)}</select></div>
            <div><label className="label">Webhook link (for &quot;Discord webhook&quot;)</label><input name={`webhook_${t}`} defaultValue={routes[t].webhook} className="input font-mono" placeholder="https://discord.com/api/webhooks/..." autoComplete="off" /></div>
            <div><label className="label">Channel id (for &quot;Discord bot&quot;)</label><input name={`channel_${t}`} defaultValue={routes[t].channelId} className="input font-mono" autoComplete="off" /></div>
            <div className="grid gap-2 sm:grid-cols-2">
              <div><label className="label">Custom address (https)</label><input name={`custom_${t}`} defaultValue={routes[t].customUrl} className="input font-mono" autoComplete="off" /></div>
              <div><label className="label">Custom secret (optional)</label><input name={`secret_${t}`} defaultValue={routes[t].customSecret} className="input font-mono" autoComplete="off" /></div>
            </div>
            <button form={`test_${t}`} className="btn-ghost">Send a test message (saves first!)</button>
          </fieldset>))}
        <div><label className="label">Discord bot token {hasBot ? "(one is saved; leave empty to keep it)" : "(none saved)"}</label><input name="botToken" type="password" className="input font-mono" autoComplete="off" placeholder={hasBot ? "••••••••" : "only needed for the bot way"} /></div>
        {hasBot && <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="clearToken" /> Remove the saved bot token</label>}
        <button className="btn">Save alert settings</button>
      </form>
      {(Object.keys(TOPICS) as Topic[]).map((t) => (
        <form key={t} id={`test_${t}`} action={testAlertAction}>{hidden}<input type="hidden" name="topic" value={t} /></form>))}
    </div>
  );
}
