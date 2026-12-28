import { getPrisma } from "../../../../lib/db.ts";
import { AdminNav } from "../../AdminNav.tsx";
import { Notice } from "../../../Notice.tsx";
import { SiteNav } from "../SiteNav.tsx";
import { adminOnly } from "../guard.ts";
import { MAINTENANCE_FALLBACK, REGISTRATION_CLOSED_FALLBACK, getSiteConfig } from "../../../../services/site-config.ts";
import { saveSiteGeneralAction } from "../../../actions.ts";
import { getAdConfig } from "../../../../services/ads.ts";
import { getAntiInspect } from "../../../../services/anti-inspect.ts";
import { DEFAULT_LINK_CODE_PREFIX, getLinkCodePrefix } from "../../../../services/link-codes.ts";

export default async function SiteGeneral({ searchParams }: { searchParams: Promise<{ e?: string; ok?: string }> }) {
  const { csrf } = await adminOnly();
  const { e, ok } = await searchParams;
  const g = (await getSiteConfig(getPrisma())).general;
  const linkPrefix = await getLinkCodePrefix(getPrisma());
  const ads = await getAdConfig(getPrisma());
  const antiInspect = await getAntiInspect(getPrisma());
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Admin</h1>
      <AdminNav current="site" />
      <SiteNav current="general" />
      <Notice error={e} ok={ok} />
      <form action={saveSiteGeneralAction} className="space-y-6">
        <input type="hidden" name="_csrf" value={csrf} />
        <section className="card space-y-3">
          <h2 className="font-semibold">Maintenance mode</h2>
          <p className="text-sm text-zinc-400">While it is on, visitors and players see only your message. Admins still see the whole site (with a red bar on top), and the sign-in page stays open so you can log in. The game server keeps working: tokens, playtime and purchases from in game are not affected.</p>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="maintenance" value="1" defaultChecked={g.maintenance} /> Maintenance mode is on</label>
          <div><label className="label" htmlFor="maintenanceMessage">Message shown to visitors (empty = &quot;{MAINTENANCE_FALLBACK}&quot;)</label>
            <textarea id="maintenanceMessage" name="maintenanceMessage" rows={3} maxLength={300} defaultValue={g.maintenanceMessage} className="input" /></div>
        </section>
        <section className="card space-y-3">
          <h2 className="font-semibold">Registration</h2>
          <p className="text-sm text-zinc-400">Closing registration stops new accounts from being made (the check is done on the server, not only on the page). People who already have an account can still sign in and link.</p>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="registrationOpen" value="1" defaultChecked={g.registrationOpen} /> New players can register</label>
          <div><label className="label" htmlFor="registrationClosedMessage">Message when it is closed (empty = &quot;{REGISTRATION_CLOSED_FALLBACK}&quot;)</label>
            <textarea id="registrationClosedMessage" name="registrationClosedMessage" rows={2} maxLength={300} defaultValue={g.registrationClosedMessage} className="input" /></div>
        </section>
        <section className="card space-y-3">
          <h2 className="font-semibold">Anti inspect</h2>
          <p className="text-sm text-zinc-400">Makes it harder for visitors to poke at the page: right click, F12, Ctrl+Shift+I/J/C, Ctrl+U and Ctrl+S are blocked, and the page blurs while developer tools are docked open (Chrome, Edge, Firefox and Safari). Admins never get it. <b>This is a deterrent, not security:</b> a determined person can always read what their browser receives. What protects you is that prices, commands and rewards are decided on the server, never in the browser.</p>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="antiInspect" value="1" defaultChecked={antiInspect} /> Anti inspect is on for visitors</label>
        </section>
        <section className="card space-y-3">
          <h2 className="font-semibold">Ads and ad blockers</h2>
          <p className="text-sm text-zinc-400">Ads and the ad-blocker message appear <b>only on the pages in this list</b> (by default just <code>/vote</code>), never anywhere else, and never for admins. Admin, login, register and api pages can not be added. Paste your ad network&apos;s code below; it runs inside a sandboxed frame, so it can not touch your site&apos;s cookies or page. The ad-blocker message is a nudge, not a lock: a determined visitor can get around it.</p>
          <div><label className="label" htmlFor="adPages">Pages (one per line, e.g. /vote)</label>
            <textarea id="adPages" name="adPages" rows={3} defaultValue={ads.pages.join("\n")} className="input font-mono text-sm" spellCheck={false} /></div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="blockAdblock" value="1" defaultChecked={ads.blockAdblock} /> Ask visitors with an ad blocker to turn it off on those pages</label>
          <div><label className="label" htmlFor="adHtml">Ad code (HTML or the script your ad network gave you; empty = no ad)</label>
            <textarea id="adHtml" name="adHtml" rows={4} maxLength={4000} defaultValue={ads.adHtml} className="input font-mono text-xs" spellCheck={false} /></div>
          <div><label className="label" htmlFor="adHeight">Ad height in pixels (50 to 600)</label>
            <input id="adHeight" name="adHeight" type="number" min={50} max={600} defaultValue={ads.adHeight} className="input w-32" /></div>
        </section>
        <section className="card space-y-3">
          <h2 className="font-semibold">Link code start</h2>
          <p className="text-sm text-zinc-400">Every code players type in-game with /confirmt starts with this word, for example <code>{linkPrefix}-7K3Q-9XMD-2WPF</code>. Use 2 to 12 letters or digits (it is made upper case). Leave it empty to go back to <code>{DEFAULT_LINK_CODE_PREFIX}</code>. Codes that are already on screen keep working for their 15 minutes.</p>
          <div><label className="label" htmlFor="linkCodePrefix">Code start</label>
            <input id="linkCodePrefix" name="linkCodePrefix" maxLength={12} defaultValue={linkPrefix === DEFAULT_LINK_CODE_PREFIX ? "" : linkPrefix} placeholder={DEFAULT_LINK_CODE_PREFIX} className="input" autoComplete="off" /></div>
        </section>
        <button className="btn">Save general settings</button>
      </form>
    </div>
  );
}
