import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { getPrisma } from "../../../../lib/db.ts";
import { csrfToken, currentAuth } from "../../../../web/session.ts";
import { getGameDefaults, getLangs } from "../../../../services/languages.ts";
import { EN } from "../../../../lib/i18n/en.ts";
import { languageSettingsAction, languageStringsAction } from "../../../actions.ts";
import { AdminNav } from "../../AdminNav.tsx";
import { Notice } from "../../../Notice.tsx";

export const dynamic = "force-dynamic";

export default async function EditLanguage({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<{ e?: string; ok?: string; ns?: string; q?: string }> }) {
  const auth = await currentAuth();
  if (!auth) redirect("/login");
  if (auth.user.role !== "ADMIN" || auth.user.status !== "ACTIVE") notFound();
  const { code } = await params;
  const { e, ok, ns: nsRaw, q } = await searchParams;
  const db = getPrisma(), csrf = await csrfToken();
  const l = await getLangs(db);
  const pack = l.packs[code];
  if (!pack) notFound();
  const ns = nsRaw === "game" ? "game" : "web";
  const base: Record<string, string> = ns === "web" ? { ...EN } : await getGameDefaults(db);
  const own = pack[ns];
  const needle = (q ?? "").trim().toLowerCase();
  const keys = Object.keys(base).sort().filter((k) => !needle || k.includes(needle) || base[k]!.toLowerCase().includes(needle) || (own[k] ?? "").toLowerCase().includes(needle));
  const hidden = <input type="hidden" name="_csrf" value={csrf} />;
  const done = Object.keys(own).length, total = Object.keys(base).length;
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">{pack.name} <code className="text-base text-zinc-400">{pack.code}</code></h1>
      <AdminNav current="languages" />
      <Notice error={e} ok={ok} />
      <p><Link href="/admin/languages">&larr; All languages</Link></p>

      <div className="flex flex-wrap items-center gap-2">
        <Link href={`/admin/languages/${code}?ns=web`} className={ns === "web" ? "btn" : "btn-ghost"}>Website text</Link>
        <Link href={`/admin/languages/${code}?ns=game`} className={ns === "game" ? "btn" : "btn-ghost"}>In-game messages</Link>
        <span className="text-sm text-zinc-500">{done} of {total} {code === "en" ? "reworded" : "translated"}</span>
        <span className="flex-1" />
        <a href={`/admin/languages/${code}/export`} className="btn-ghost" download>Export (JSON)</a>
      </div>

      <form className="flex gap-2" method="get">
        <input type="hidden" name="ns" value={ns} />
        <input name="q" defaultValue={q ?? ""} placeholder="Search texts..." className="input" />
        <button className="btn-ghost">Search</button>
      </form>

      {ns === "game" && total === 0 ? (
        <div className="card text-sm text-zinc-400">The plugin has not reported its messages yet. Start the server with the plugin connected (version 6.53.1 or newer) and reload this page.</div>
      ) : (
        <form action={languageStringsAction} className="space-y-3">
          {hidden}<input type="hidden" name="code" value={code} /><input type="hidden" name="ns" value={ns} />
          {keys.map((k) => (
            <div key={k} className="card space-y-1 !py-3">
              <label className="label" htmlFor={`s_${k}`}><code>{k}</code></label>
              <p className="text-xs text-zinc-500">English: <span className="font-mono">{base[k]}</span></p>
              <textarea id={`s_${k}`} name={`s_${k}`} rows={Math.min(4, Math.max(1, Math.ceil((own[k] ?? base[k]!).length / 70)))} defaultValue={own[k] ?? ""} placeholder={code === "en" ? "(unchanged)" : "(English is used)"} className="input font-mono text-xs" />
            </div>))}
          {keys.length === 0 && <p className="text-sm text-zinc-400">Nothing matches your search.</p>}
          {ns === "game" && <p className="text-xs text-zinc-500">Keep the <code>{"{placeholders}"}</code> exactly as they are. Colours work: <code>&amp;6</code>, <code>&lt;gold&gt;</code>, <code>&lt;gradient:#ff8800:#ffdd00&gt;</code>. Empty box = use English.</p>}
          <button className="btn sticky bottom-3">Save these texts</button>
        </form>)}

      <form action={languageSettingsAction} className="card space-y-3">
        {hidden}<input type="hidden" name="code" value={code} />
        <h2 className="font-semibold">Language settings</h2>
        <div><label className="label">Name</label><input name="name" defaultValue={pack.name} maxLength={40} className="input" /></div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="enabled" defaultChecked={pack.enabled} disabled={code === "en"} /> Switched on (visitors can pick it)</label>
        <div className="flex gap-3"><button className="btn">Save</button>{code !== "en" && <button name="op" value="delete" className="btn-ghost text-red-400">Delete this language</button>}</div>
      </form>
    </div>
  );
}
