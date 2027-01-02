import { notFound, redirect } from "next/navigation";
import { getPrisma } from "../../../lib/db.ts";
import { csrfToken, currentAuth } from "../../../web/session.ts";
import { ALL_THEMES } from "../../../services/appearance.ts";
import { listCustomThemes } from "../../../services/themes.ts";
import { AUDIO_PRESETS, PRESET_LABELS, SOUND_THEMES, getAudioConfig, getMinRank, minRankPriority, resolveAudio } from "../../../services/theme-audio.ts";
import { audioSettingsAction, themeAudioAction } from "../../actions.ts";
import { AdminNav } from "../AdminNav.tsx";
import { Notice } from "../../Notice.tsx";

export const dynamic = "force-dynamic";

export default async function AdminAudio({ searchParams }: { searchParams: Promise<{ ok?: string; e?: string }> }) {
  const auth = await currentAuth();
  if (!auth) redirect("/login");
  if (auth.user.role !== "ADMIN" || auth.user.status !== "ACTIVE") notFound();
  const sp = await searchParams;
  const db = getPrisma();
  const [cfg, minRank, prio, customs, csrf] = await Promise.all([getAudioConfig(db), getMinRank(db), minRankPriority(db), listCustomThemes(db).catch(() => []), csrfToken()]);
  const hidden = <input type="hidden" name="_csrf" value={csrf} />;
  const themes: { id: string; label: string }[] = [
    ...ALL_THEMES.map((id) => ({ id, label: id })),
    ...SOUND_THEMES.map((t) => ({ id: t.id, label: t.label })),
    ...customs.map((c) => ({ id: c.id, label: c.name })),
  ];
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Admin</h1>
      <AdminNav current="audio" />
      <Notice ok={sp.ok} error={sp.e} />
      <p className="text-sm text-zinc-400">Sound themes play a quiet looping background sound. Admins can use all of them; other players need the minimum rank below. Anyone can mute with the small speaker button.</p>
      <form action={audioSettingsAction} className="card grid gap-3 sm:grid-cols-3">{hidden}
        <div><label className="label">Theme sound</label><select name="enabled" className="input" defaultValue={cfg.enabled ? "on" : "off"}><option value="on">On</option><option value="off">Off for everyone</option></select></div>
        <div><label className="label">Minimum rank for sound themes (a website rank, by its priority)</label><input name="minRank" className="input" defaultValue={minRank} maxLength={32} /><p className="mt-1 text-xs text-zinc-500">Default vip. Type none for admins only.</p></div>
        <div className="flex items-end"><button className="btn">Save</button></div>
        {minRank !== "none" && prio === null && <p className="sm:col-span-3 text-sm text-amber-400">There is no rank called “{minRank}” yet, so right now only admins get sound themes. Create it under Web ranks (or Ranks).</p>}
      </form>
      <div className="space-y-2">
        {themes.map((t) => {
          const cur = resolveAudio(t.id, cfg);
          const ov = cfg.overrides[t.id];
          return (
            <form key={t.id} action={themeAudioAction} className="card flex flex-wrap items-center gap-2 text-sm">{hidden}
              <input type="hidden" name="theme" value={t.id} />
              <b className="w-40">{t.label}</b>
              <span className="w-44 text-zinc-400">{cur ? (cur.kind === "preset" ? PRESET_LABELS[cur.value] : cur.kind === "url" ? "your file" : "silent") : "silent"}{ov ? " (changed)" : ""}</span>
              <select name="choice" className="input w-auto" defaultValue="default">
                <option value="default">Default</option><option value="off">Silent</option>
                {AUDIO_PRESETS.map((p) => <option key={p} value={p}>{PRESET_LABELS[p]}</option>)}
                <option value="url">My own file (link below)</option>
              </select>
              <input name="url" className="input flex-1 min-w-40" placeholder="https://…/sound.mp3 or /sound.ogg" />
              <button className="btn-ghost">Set</button>
            </form>);
        })}
      </div>
    </div>
  );
}
