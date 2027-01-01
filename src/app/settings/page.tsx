import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { getPrisma } from "../../lib/db.ts";
import { csrfToken, currentAuth } from "../../web/session.ts";
import { Notice } from "../Notice.tsx";
import { ShopBadge } from "../ProfileFx.tsx";
import { tvPref } from "../../lib/tv.ts";
import { listShop, MAX_SHOWN_BADGES } from "../../services/profile-shop.ts";
import { BIO_MAX } from "../../services/profiles.ts";
import { enabledProviders, linksOf } from "../../services/oauth-link.ts";
import { oauthStartAction, oauthUnlinkAction } from "../actions.ts";
import { getT } from "../../lib/i18n/server.ts";
import { setLangAction } from "../actions.ts";
import { equipProfileItemAction, profileTextAction, setPrefsAction } from "../actions.ts";

export const metadata: Metadata = { title: "Settings" };
export const dynamic = "force-dynamic";

export default async function Settings({ searchParams }: { searchParams: Promise<{ e?: string; ok?: string }> }) {
  const { e, ok } = await searchParams;
  const auth = await currentAuth().catch(() => null);
  const jar = await cookies();
  const motionOff = jar.get("ts_motion")?.value === "off", dense = jar.get("ts_dense")?.value === "1";
  const tv = tvPref(jar.get("ts_tv")?.value);
  const csrf = auth ? await csrfToken() : "";
  const db = getPrisma();
  const { t, lang, options } = await getT();
  const providers = auth ? await enabledProviders(db) : [];
  const links = auth && providers.length ? await linksOf(db, auth.user.id) : {};
  const linked = !!auth && auth.user.status === "ACTIVE";
  const profile = linked ? await db.profile.findUnique({ where: { userId: auth!.user.id }, select: { bio: true, isPublic: true } }) : null;
  const owned = linked ? (await listShop(db, auth!.user.id)).filter((i) => i.owned) : [];
  const badges = owned.filter((i) => i.kind === "BADGE");
  const effects = owned.filter((i) => i.kind !== "BADGE");
  const shown = badges.filter((b) => b.equipped).length;
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">{t("settings.title")}</h1>
      <Notice error={e} ok={ok} />
      {options.length > 1 && (
        <section className="card space-y-3">
          <h2 className="font-semibold">{t("settings.language")}</h2>
          <p className="text-sm text-zinc-400">{t("settings.language_help")}</p>
          <form action={setLangAction} className="flex gap-2">
            <input type="hidden" name="from" value="/settings" />
            <select name="lang" defaultValue={lang} className="input w-64">{options.map((o) => <option key={o.code} value={o.code}>{o.name}</option>)}</select>
            <button className="btn">{t("settings.save")}</button>
          </form>
        </section>)}
      <section className="card space-y-3">
        <h2 className="font-semibold">{t("settings.display")}</h2>
        <p className="text-sm text-zinc-400">These are saved in your browser only (two small cookies), so they work without an account.</p>
        <form action={setPrefsAction} className="space-y-2">
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="motionOff" value="1" defaultChecked={motionOff} /> Turn off all animations (calmer, saves battery)</label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="dense" value="1" defaultChecked={dense} /> Compact layout (less spacing)</label>
          <div><label className="label" htmlFor="tv">TV mode (big text and a clear focus frame, for a remote control)</label>
            <select id="tv" name="tv" defaultValue={tv} className="input w-64"><option value="auto">Automatic (on for Fire TV and smart TVs)</option><option value="on">Always on</option><option value="off">Always off</option></select></div>
          <button className="btn">Save display settings</button>
        </form>
        <p className="text-xs text-zinc-500">Pick the colours with the <b>Theme</b> menu at the top of every page.</p>
      </section>
      {auth && providers.length > 0 && (
        <section className="card space-y-3">
          <h2 className="font-semibold">Linked accounts</h2>
          <p className="text-sm text-zinc-400">Link another account to this website account. You approve it on that site; we only get the account id and name, never a password.</p>
          <ul className="space-y-2">
            {providers.map((c) => { const l = links[c.provider]; return (
              <li key={c.provider} className="flex flex-wrap items-center gap-3 text-sm">
                <span className="min-w-[6rem] font-medium">{c.label}</span>
                {l ? (<>
                  <span>Linked to <b>{l.name}</b> <span className="text-zinc-500">since {l.linkedAt.toISOString().slice(0, 10)}</span></span>
                  <form action={oauthUnlinkAction}><input type="hidden" name="_csrf" value={csrf} /><input type="hidden" name="provider" value={c.provider} /><button className="btn-ghost text-xs">Unlink</button></form>
                </>) : (
                  <form action={oauthStartAction}><input type="hidden" name="_csrf" value={csrf} /><input type="hidden" name="provider" value={c.provider} /><button className="btn text-xs">Link {c.label}</button></form>)}
              </li>); })}
          </ul>
        </section>)}
      {!linked ? (
        <section className="card"><p className="text-sm text-zinc-400"><Link href="/login">Sign in</Link> and link your Minecraft name to change your profile, badges and more.</p></section>
      ) : (<>
        <section className="card space-y-3">
          <h2 className="font-semibold">Profile</h2>
          <form action={profileTextAction} className="space-y-3"><input type="hidden" name="_csrf" value={csrf} /><input type="hidden" name="from" value="settings" />
            <div><label className="label" htmlFor="s-bio">About you (up to {BIO_MAX} characters)</label><textarea id="s-bio" name="bio" defaultValue={profile?.bio ?? ""} maxLength={BIO_MAX} rows={3} className="input" /></div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="isPublic" value="1" defaultChecked={profile?.isPublic ?? true} /> Anyone can see my profile page</label>
            <button className="btn">Save profile</button>
          </form>
          <p className="text-xs text-zinc-500">Avatar, banner and skin are on <Link href="/account#profile">your account page</Link>. See your page at <Link href={`/u/${auth!.user.minecraftUsername}`}>/u/{auth!.user.minecraftUsername}</Link>.</p>
        </section>
        <section className="card space-y-3">
          <h2 className="font-semibold">My badges <span className="text-sm font-normal text-zinc-500">({shown} of {MAX_SHOWN_BADGES} shown)</span></h2>
          {badges.length === 0 ? <p className="text-sm text-zinc-400">You have no badges yet. Get some in the <Link href="/profile-shop">profile shop</Link>, or earn special ones from the staff.</p> : (
            <ul className="space-y-2">{badges.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center gap-3">
                <ShopBadge item={b} />
                <form action={equipProfileItemAction}><input type="hidden" name="_csrf" value={csrf} /><input type="hidden" name="itemId" value={b.id} /><input type="hidden" name="from" value="settings" /><input type="hidden" name="on" value={b.equipped ? "0" : "1"} />
                  <button className="btn-ghost text-xs">{b.equipped ? "Hide" : "Show"}</button></form>
                {b.description && <span className="text-xs text-zinc-500">{b.description}</span>}
              </li>))}
            </ul>)}
        </section>
        {effects.length > 0 && (
          <section className="card space-y-3">
            <h2 className="font-semibold">My effects</h2>
            <ul className="space-y-2">{effects.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center gap-3 text-sm">
                <span className="min-w-[10rem]">{i.name}</span>
                <form action={equipProfileItemAction}><input type="hidden" name="_csrf" value={csrf} /><input type="hidden" name="itemId" value={i.id} /><input type="hidden" name="from" value="settings" /><input type="hidden" name="on" value={i.equipped ? "0" : "1"} />
                  <button className="btn-ghost text-xs">{i.equipped ? "Take off" : "Put on"}</button></form>
              </li>))}
            </ul>
          </section>)}
      </>)}
      <p className="pt-4 text-sm"><Link href="/settings/delete" className="text-red-400">Delete my account</Link></p>
</div>
  );
}
