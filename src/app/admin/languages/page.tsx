import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { getPrisma } from "../../../lib/db.ts";
import { csrfToken, currentAuth } from "../../../web/session.ts";
import { getGameDefaults, getLangs } from "../../../services/languages.ts";
import { WEB_KEYS } from "../../../lib/i18n/en.ts";
import { createLanguageAction, importLanguageAction, languageDefaultsAction } from "../../actions.ts";
import { AdminNav } from "../AdminNav.tsx";
import { Notice } from "../../Notice.tsx";

export const dynamic = "force-dynamic";

export default async function Languages({ searchParams }: { searchParams: Promise<{ e?: string; ok?: string }> }) {
  const auth = await currentAuth();
  if (!auth) redirect("/login");
  if (auth.user.role !== "ADMIN" || auth.user.status !== "ACTIVE") notFound();
  const { e, ok } = await searchParams;
  const db = getPrisma(), csrf = await csrfToken();
  const [l, gameKeys] = await Promise.all([getLangs(db), getGameDefaults(db).then((d) => Object.keys(d).length)]);
  const hidden = <input type="hidden" name="_csrf" value={csrf} />;
  const packs = Object.values(l.packs).sort((a, b) => (a.code === "en" ? -1 : b.code === "en" ? 1 : a.code.localeCompare(b.code)));
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Languages &amp; messages</h1>
      <AdminNav current="languages" />
      <Notice error={e} ok={ok} />
      <section className="card space-y-3">
        <h2 className="font-semibold">Your languages</h2>
        <p className="text-sm text-zinc-400">English is built in. Add any language, then translate the <b>website text</b> ({WEB_KEYS.length} texts: menu, login, register, settings, ...) and the <b>in-game messages</b> ({gameKeys || "none yet"}{gameKeys ? " messages" : ": start the server once with the plugin connected so it can report them"}). A text you leave empty falls back to English. Editing <b>English</b> changes the wording itself (for example to reword an in-game message).</p>
        <ul className="divide-y divide-zinc-800">
          {packs.map((p) => (
            <li key={p.code} className="flex flex-wrap items-center gap-3 py-2 text-sm">
              <b>{p.name}</b> <code className="text-zinc-400">{p.code}</code>
              {!p.enabled && <span className="text-amber-400">switched off</span>}
              <span className="text-zinc-500">website {Object.keys(p.web).length}/{WEB_KEYS.length} · in-game {Object.keys(p.game).length}/{gameKeys}</span>
              <span className="flex-1" />
              <Link href={`/admin/languages/${p.code}`} className="btn-ghost">Edit</Link>
            </li>))}
        </ul>
      </section>

      <form action={languageDefaultsAction} className="card space-y-3">
        {hidden}
        <h2 className="font-semibold">Default languages</h2>
        <p className="text-sm text-zinc-400">Visitors can pick their own website language (menu or Settings); this is what they get first. The in-game messages use one language for the whole server.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <div><label className="label">Website default</label><select name="web" defaultValue={l.defaultWeb} className="input">{packs.filter((p) => p.enabled).map((p) => <option key={p.code} value={p.code}>{p.name} ({p.code})</option>)}</select></div>
          <div><label className="label">In-game messages</label><select name="game" defaultValue={l.defaultGame} className="input">{packs.filter((p) => p.enabled).map((p) => <option key={p.code} value={p.code}>{p.name} ({p.code})</option>)}</select></div>
        </div>
        <p className="text-xs text-zinc-500">In-game changes reach the server within 5 minutes (or <code>/tokens admin reload</code>).</p>
        <button className="btn">Save</button>
      </form>

      <form action={createLanguageAction} className="card space-y-3">
        {hidden}
        <h2 className="font-semibold">Add a language</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          <div><label className="label">Code</label><input name="code" required placeholder="ro" maxLength={11} className="input" /></div>
          <div><label className="label">Name (as people see it)</label><input name="name" required placeholder="Română" maxLength={40} className="input" /></div>
          <div><label className="label">Start from</label><select name="copyFrom" className="input"><option value="">Empty (English fallback)</option>{packs.filter((p) => p.code !== "en").map((p) => <option key={p.code} value={p.code}>Copy of {p.name}</option>)}</select></div>
        </div>
        <button className="btn">Add</button>
      </form>

      <form action={importLanguageAction} className="card space-y-3">
        {hidden}
        <h2 className="font-semibold">Import a language file</h2>
        <p className="text-sm text-zinc-400">Got a file someone made (or one you exported from another NovaVault)? Upload it or paste it. A language with the same code is replaced. To see the format, open a language and press Export.</p>
        <input type="file" name="file" accept=".json,application/json" className="input" />
        <textarea name="json" rows={4} className="input font-mono text-xs" placeholder="...or paste the file text here" />
        <button className="btn">Import</button>
      </form>
    </div>
  );
}
