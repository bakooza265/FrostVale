import { notFound, redirect } from "next/navigation";
import { getPrisma } from "../../../lib/db.ts";
import { csrfToken, currentAuth } from "../../../web/session.ts";
import { ADMIN_RANK, listWebRanks } from "../../../services/web-ranks.ts";
import { createStaffAccountAction, deleteWebRankAction, giveWebRankAction, saveWebRankAction, setColorNameAction } from "../../actions.ts";
import { AdminNav } from "../AdminNav.tsx";
import { Notice } from "../../Notice.tsx";
import { Rich } from "../../Rich.tsx";

export const dynamic = "force-dynamic";

export default async function AdminWebRanks({ searchParams }: { searchParams: Promise<{ ok?: string; e?: string }> }) {
  const auth = await currentAuth();
  if (!auth) redirect("/login");
  if (auth.user.role !== "ADMIN" || auth.user.status !== "ACTIVE") notFound();
  const sp = await searchParams;
  const csrf = await csrfToken();
  const hidden = <input type="hidden" name="_csrf" value={csrf} />;
  const ranks = await listWebRanks(getPrisma());
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Admin</h1>
      <AdminNav current="webranks" />
      <Notice ok={sp.ok} error={sp.e} />

      <section className="card space-y-3">
        <h2 className="font-semibold">Website ranks (badges on profiles)</h2>
        <p className="text-sm text-zinc-400">
          These belong to the <strong>website</strong>, not to the Minecraft server (the ranks on the Ranks page are the server ones). They show as badges on a player&apos;s profile and in the profile list.
          <code className="mx-1">{ADMIN_RANK.name}</code> is built in: giving it makes the player a website admin. <strong>Counts as staff</strong> lets that badge&apos;s owners use moving profile pictures.
          In game: <code>/tokens admin webrank give &lt;player&gt; &lt;rank&gt;</code>, <code>remove</code>, <code>list</code>.
        </p>
        <ul className="space-y-1 text-sm">
          {ranks.map((r) => (
            <li key={r.name} className="flex flex-wrap items-center gap-3">
              <span className="w-28 font-mono text-zinc-400">{r.name}</span>
              <span className="min-w-24"><Rich text={r.display} /></span>
              <span className="text-xs text-zinc-500">priority {r.priority}{r.staff ? ", counts as staff" : ""}{r.admin && r.name !== ADMIN_RANK.name ? ", counts as ADMIN" : ""}{r.name === ADMIN_RANK.name ? ", website admin role" : r.builtin ? ", built in" : ""}</span>
              {!r.builtin && <form action={deleteWebRankAction}>{hidden}<input type="hidden" name="name" value={r.name} /><button className="btn-ghost text-red-400">Delete</button></form>}
            </li>))}
        </ul>
      </section>

      <section className="card space-y-3">
        <h2 className="font-semibold">Make or change a website rank</h2>
        <form action={saveWebRankAction} className="grid gap-3 sm:grid-cols-2">{hidden}
          <div><label className="label" htmlFor="wr-name">Id (small letters, e.g. helper; an existing id is changed)</label><input id="wr-name" name="name" className="input font-mono" required maxLength={32} pattern="[a-zA-Z0-9_\-]{1,32}" /></div>
          <div><label className="label" htmlFor="wr-prio">Priority (higher shows first)</label><input id="wr-prio" name="priority" type="number" min="-1000" max="1000" defaultValue={10} className="input" /></div>
          <div className="sm:col-span-2"><label className="label" htmlFor="wr-disp">Badge text. Colours: &lt;green&gt;Helper, &lt;gradient:#ff0000:#0000ff&gt;Builder&lt;/gradient&gt;, &amp;6Gold</label><input id="wr-disp" name="display" className="input font-mono" required maxLength={120} placeholder="<green>Helper" /></div>
          <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" name="staff" /> Counts as staff (moving profile pictures)</label>
          <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" name="admin" /> <span><strong>Counts as admin</strong>: everyone with this badge gets the full website admin pages and powers (they keep it only while they hold the badge). Only give this to people you trust completely.</span></label>
          <div className="sm:col-span-2"><button className="btn">Save website rank</button></div>
        </form>
      </section>

      <section className="card space-y-3">
        <h2 className="font-semibold">Give or take a website rank</h2>
        <p className="text-sm text-zinc-400">The player needs a linked website account first. Same as the in-game command.</p>
        <form action={giveWebRankAction} className="grid gap-3 sm:grid-cols-4">{hidden}
          <div><label className="label" htmlFor="gw-player">Player</label><input id="gw-player" name="player" className="input font-mono" required maxLength={16} pattern="[A-Za-z0-9_]{1,16}" /></div>
          <div><label className="label" htmlFor="gw-rank">Rank</label>
            <select id="gw-rank" name="rank" className="input">{ranks.map((r) => <option key={r.name} value={r.name}>{r.name}</option>)}</select></div>
          <div><label className="label" htmlFor="gw-mode">Do</label>
            <select id="gw-mode" name="mode" className="input"><option value="give">Give</option><option value="remove">Take away</option></select></div>
          <div className="flex items-end"><button className="btn w-full">Apply</button></div>
        </form>
      </section>
      <section className="card space-y-4">
        <h2 className="font-semibold">Make a tester, staff or admin account</h2>
        <p className="text-sm text-zinc-400">Same as <code>npm run admin:register</code>. The person still proves the Minecraft name in game with <code>/confirmt</code>. Leave the player name empty (or <code>*</code>) when you do not know it: the login name is then <code>pending_xxxxxxxx</code> (shown after you save) and the first person who logs in is asked for the real name. Rank: any website rank above, or <code>admin</code> (admin pages open once the account is linked).</p>
        <form action={createStaffAccountAction} className="grid gap-3 sm:grid-cols-3">{hidden}
          <div><label className="label" htmlFor="sa-web">Website name</label><input id="sa-web" name="websiteName" className="input" required minLength={2} maxLength={32} /></div>
          <div><label className="label" htmlFor="sa-mc">Player name (or * )</label><input id="sa-mc" name="playerName" className="input" maxLength={16} placeholder="*" /></div>
          <div><label className="label" htmlFor="sa-rank">Pre-given rank</label><input id="sa-rank" name="rank" className="input" maxLength={32} placeholder="tester, staff or admin" /></div>
          <div><label className="label" htmlFor="sa-pw">Password (10+ characters)</label><input id="sa-pw" name="password" type="password" className="input" required minLength={10} maxLength={128} autoComplete="new-password" /></div>
          <div><label className="label" htmlFor="sa-pw2">Password again</label><input id="sa-pw2" name="confirmPassword" type="password" className="input" required minLength={10} maxLength={128} autoComplete="new-password" /></div>
          <div><label className="label" htmlFor="sa-type">Account type</label><select id="sa-type" name="accountType" className="input"><option value="PREMIUM">Premium</option><option value="OFFLINE">Offline</option></select></div>
          <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" name="allowColors" /> Let this person use colour codes in their display name</label>
          <div><button className="btn">Make account</button></div>
        </form>
      </section>
      <section className="card space-y-3">
        <h2 className="font-semibold">Colours in names</h2>
        <p className="text-sm text-zinc-400">Players can not use colour codes (<code>&lt;red&gt;</code>, <code>&amp;c</code>, hex) in their website name. Here you allow it for one person, or take it away again.</p>
        <form action={setColorNameAction} className="flex flex-wrap items-end gap-3">{hidden}
          <div><label className="label" htmlFor="cn-p">Player</label><input id="cn-p" name="player" className="input w-44" required maxLength={16} /></div>
          <div><label className="label" htmlFor="cn-m">Colours</label><select id="cn-m" name="mode" className="input"><option value="on">Allowed</option><option value="off">Not allowed</option></select></div>
          <button className="btn">Save</button>
        </form>
      </section>
    </div>
  );
}
