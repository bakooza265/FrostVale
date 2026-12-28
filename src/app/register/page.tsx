import { redirect } from "next/navigation";
import Link from "next/link";
import { currentAuth } from "../../web/session.ts";
import { registerAction } from "../actions.ts";
import { Notice } from "../Notice.tsx";
import { REGISTRATION_CLOSED_FALLBACK, getSiteGeneral, getSiteTexts } from "../../services/site-config.ts";
import { getPrisma } from "../../lib/db.ts";
import { getT } from "../../lib/i18n/server.ts";
import { Intro } from "../Intro.tsx";
import { Rich } from "../Rich.tsx";

export default async function Register({ searchParams }: { searchParams: Promise<{ e?: string }> }) {
  if (await currentAuth()) redirect("/account");
  const { e } = await searchParams;
  const [texts, general] = await Promise.all([getSiteTexts(getPrisma()), getSiteGeneral(getPrisma()).catch(() => null)]);
  const { t } = await getT();
  if (general && !general.registrationOpen) {
    return (
      <div className="card mx-auto max-w-md space-y-3">
        <h1 className="text-xl font-bold">{texts.registerTitle}</h1>
        <p className="text-sm text-zinc-300" data-testid="registration-closed"><Rich text={general.registrationClosedMessage || REGISTRATION_CLOSED_FALLBACK} /></p>
        <p className="text-sm">Already registered? <Link href="/login">Sign in</Link></p>
      </div>
    );
  }
  return (
    <form action={registerAction} className="card mx-auto max-w-md space-y-4">
      <h1 className="text-xl font-bold">{texts.registerTitle}</h1>
      <Intro text={texts.registerIntro} />
      <Notice error={e} />
      <div><label className="label" htmlFor="displayName">{t("register.display_name")}</label><input id="displayName" name="displayName" className="input" required maxLength={32} /></div>
      <div><label className="label" htmlFor="minecraftUsername">{t("register.username")}</label><input id="minecraftUsername" name="minecraftUsername" className="input" required maxLength={16} autoComplete="username" /></div>
      <div><label className="label" htmlFor="accountType">{t("register.account_type")}</label>
        <select id="accountType" name="accountType" className="input" defaultValue="OFFLINE"><option value="OFFLINE">{t("register.offline")}</option><option value="PREMIUM">{t("register.premium")}</option></select>
        <p className="mt-1 text-xs text-zinc-500">Paid account? Pick Premium. If this server is not in online-mode it cannot check Mojang, so you are linked as Offline and everything still works. Cracked? Pick Offline.</p></div>
      <div><label className="label" htmlFor="password">{t("register.password")}</label><input id="password" name="password" type="password" className="input" required autoComplete="new-password" /></div>
      <div><label className="label" htmlFor="confirmPassword">{t("register.confirm")}</label><input id="confirmPassword" name="confirmPassword" type="password" className="input" required autoComplete="new-password" /></div>
      <p className="text-xs text-zinc-500">Never use your Minecraft or Microsoft password here. After registering you prove you own the name by typing a one-time code in-game.</p>
      <button className="btn w-full">{t("register.submit")}</button>
      <p className="text-center text-sm">{t("register.have_account")} <Link href="/login">{t("nav.login")}</Link></p>
    </form>
  );
}
