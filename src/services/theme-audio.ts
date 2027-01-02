import type { Db, DbOrTx } from "../lib/db.ts";
import { AppError } from "../lib/errors.ts";
import { writeAudit } from "../lib/audit.ts";
import { getSetting, setSetting } from "./settings.ts";
import { ALL_THEMES, ANIMATED_THEMES, SOUND_THEMES_INDEX, STATIC_THEMES } from "./appearance.ts";

/**
 * Background sound for themes. Sounds are made live in the visitor's browser (Web Audio), so there are no
 * audio files to ship, license or download. An admin can also point a theme at their own sound file (a link).
 * Nothing plays until the visitor presses the Sound button (browsers do not allow sound before a click).
 */
export const AUDIO_PRESETS = ["waves", "wind", "rain", "fire", "chimes", "space", "synth", "hum", "night"] as const;
export type AudioPreset = (typeof AUDIO_PRESETS)[number];
export const PRESET_LABELS: Record<AudioPreset, string> = {
  waves: "Ocean waves", wind: "Soft wind", rain: "Rain", fire: "Crackling fire", chimes: "Gentle chimes",
  space: "Space pad", synth: "Synth pad", hum: "Digital hum", night: "Dark night drone",
};

/**
 * Theme categories. "sound" themes look like a normal theme but also play a gentle sound (VIP and above);
 * "animated-sound" themes add the moving background too (admins and above). Plain themes stay silent for everybody.
 */
export type ThemeCategory = "standard" | "seasonal" | "cats" | "sound" | "animated" | "animated-sound";
export const CATEGORY_LABELS: Record<ThemeCategory, string> = {
  standard: "Standard", seasonal: "Seasonal", cats: "Cats", sound: "Sound themes", animated: "Animated", "animated-sound": "Animated + sound",
};
export const CATEGORY_ORDER: ThemeCategory[] = ["standard", "seasonal", "cats", "sound", "animated", "animated-sound"];

export const SEASONAL_THEMES = ["halloween", "christmas", "easter", "summer", "newyear"] as const;
export const CAT_THEMES = ["tabby", "midnight-cat"] as const;

export interface SoundTheme { id: string; label: string; base: string; preset: AudioPreset; animated: boolean }
const snd = (base: string, label: string, preset: AudioPreset, animated = false): SoundTheme => ({ id: `snd-${base}`, label, base, preset, animated });
export const SOUND_THEMES: readonly SoundTheme[] = [
  snd("ocean", "Ocean waves", "waves"), snd("forest", "Forest wind", "wind"), snd("midnight", "Midnight space", "space"),
  snd("sunset", "Sunset fire", "fire"), snd("christmas", "Christmas chimes", "chimes"), snd("halloween", "Halloween night", "night"),
  snd("neon-lights", "Neon synth", "synth"), snd("nord", "Nord rain", "rain"), snd("mocha", "Cosy rain", "rain"),
  snd("aurora", "Aurora space", "space", true), snd("tide", "Tide waves", "waves", true), snd("lava", "Lava fire", "fire", true),
  snd("synthwave", "Synthwave", "synth", true), snd("matrix", "Matrix hum", "hum", true), snd("snow", "Snow chimes", "chimes", true),
  snd("starfield", "Starfield space", "space", true), snd("sakura", "Sakura chimes", "chimes", true), snd("summer-beach", "Summer beach", "waves", true),
  snd("halloween-night", "Haunted night", "night", true), snd("christmas-lights", "Christmas lights", "chimes", true),
];
for (const t of SOUND_THEMES) SOUND_THEMES_INDEX.set(t.id, { animated: t.animated });
export const isSoundTheme = (id: string) => SOUND_THEMES.some((t) => t.id === id);
export const soundThemeOf = (id: string) => SOUND_THEMES.find((t) => t.id === id) ?? null;
/** The look (CSS theme) a theme id uses: sound themes borrow the look of the theme they are named after. */
export const baseThemeOf = (id: string) => soundThemeOf(id)?.base ?? id;

export function categoryOf(id: string): ThemeCategory | null {
  const st = soundThemeOf(id);
  if (st) return st.animated ? "animated-sound" : "sound";
  if ((SEASONAL_THEMES as readonly string[]).includes(id)) return "seasonal";
  if ((CAT_THEMES as readonly string[]).includes(id)) return "cats";
  if (STATIC_THEMES.includes(id as never)) return "standard";
  if (ANIMATED_THEMES.includes(id as never)) return "animated";
  return null;
}

export interface ThemeAccess { admin: boolean; sound: boolean }
/** May this person use a theme from this category? Admins: everything. Sound themes: the minimum rank (VIP by default) or above. */
export function canUseCategory(cat: ThemeCategory, a: ThemeAccess): boolean {
  if (a.admin) return true;
  if (cat === "animated" || cat === "animated-sound") return false;
  if (cat === "sound") return a.sound;
  return true;
}
export const canUseTheme = (id: string, a: ThemeAccess): boolean => { const c = categoryOf(id); return c ? canUseCategory(c, a) : true; };

/** Everything the theme menu needs: each category, its themes and whether this person may use it. */
export function themeMenu(a: ThemeAccess, everythingOpen = false): { cat: ThemeCategory; label: string; open: boolean; themes: { id: string; label: string }[] }[] {
  const nice = (id: string) => id.split("-").map((w) => w[0]!.toUpperCase() + w.slice(1)).join(" ");
  const by: Record<ThemeCategory, { id: string; label: string }[]> = { standard: [], seasonal: [], cats: [], sound: [], animated: [], "animated-sound": [] };
  for (const t of ALL_THEMES) { const c = categoryOf(t); if (c) by[c].push({ id: t, label: nice(t) }); }
  for (const t of SOUND_THEMES) by[t.animated ? "animated-sound" : "sound"].push({ id: t.id, label: t.label });
  return CATEGORY_ORDER.map((cat) => ({ cat, label: CATEGORY_LABELS[cat], open: everythingOpen || canUseCategory(cat, a), themes: by[cat] })).filter((c) => c.themes.length > 0);
}

/** Does this person hold the minimum rank (or a higher one)? `held` = priorities of the ranks their Minecraft accounts hold. */
export function meetsMinRank(held: number[], minPriority: number | null): boolean {
  if (minPriority === null) return false;
  return held.some((p) => p >= minPriority);
}

export type AudioChoice = { kind: "preset"; value: AudioPreset } | { kind: "url"; value: string } | { kind: "off" };
export interface AudioConfig { enabled: boolean; overrides: Record<string, AudioChoice> }

const KEY_ON = "theme_audio.enabled";
const KEY_MAP = "theme_audio.map";
const ID_RE = /^[a-z0-9][a-z0-9-]{0,40}$/;

/** A sound link must be https (or a path on this site) and look like an audio file. */
export function validateAudioUrl(raw: string): string {
  const u = raw.trim();
  if (u.length > 300) throw new AppError("VALIDATION", "That sound link is too long");
  const ok = /^https:\/\/[^\s"'<>]+$/i.test(u) || (/^\/[A-Za-z0-9._~\-\/]+$/.test(u) && !u.startsWith("//") && !u.includes(".."));
  if (!ok) throw new AppError("VALIDATION", "A sound link must start with https:// (or be a path on this site like /sounds/rain.mp3)");
  const path = u.split("?")[0]!.toLowerCase();
  if (!/\.(mp3|ogg|oga|wav|m4a|aac|webm)$/.test(path)) throw new AppError("VALIDATION", "A sound link must end in .mp3, .ogg, .wav, .m4a, .aac or .webm");
  return u;
}

function parseMap(raw: string | null): Record<string, AudioChoice> {
  if (!raw) return {};
  try {
    const j = JSON.parse(raw) as Record<string, { kind?: string; value?: string }>;
    const out: Record<string, AudioChoice> = {};
    for (const [id, c] of Object.entries(j)) {
      if (!ID_RE.test(id) && id !== "mine") continue;
      if (c?.kind === "off") out[id] = { kind: "off" };
      else if (c?.kind === "preset" && (AUDIO_PRESETS as readonly string[]).includes(c.value ?? "")) out[id] = { kind: "preset", value: c.value as AudioPreset };
      else if (c?.kind === "url") { try { out[id] = { kind: "url", value: validateAudioUrl(c.value ?? "") }; } catch { /* skip a bad saved link */ } }
    }
    return out;
  } catch { return {}; }
}

export async function getAudioConfig(db: DbOrTx): Promise<AudioConfig> {
  const [on, map] = await Promise.all([getSetting(db, KEY_ON), getSetting(db, KEY_MAP)]);
  return { enabled: on !== "off", overrides: parseMap(map) };
}

/** What should play for this theme: an admin choice wins, then the sound theme's own sound, otherwise nothing. */
export function resolveAudio(themeId: string, cfg: AudioConfig): AudioChoice | null {
  if (!cfg.enabled) return null;
  const o = cfg.overrides[themeId];
  if (o) return o.kind === "off" ? null : o;
  const st = soundThemeOf(themeId);
  return st ? { kind: "preset", value: st.preset } : null;
}

const KEY_MINRANK = "theme_audio.min_rank";
/** The rank name needed for sound themes ("vip" by default). An empty answer from the admin page stores "none" = only admins. */
export async function getMinRank(db: DbOrTx): Promise<string> { return (await getSetting(db, KEY_MINRANK)) ?? "vip"; }
export async function setMinRank(db: Db, name: string, actor: { actorUserId?: string | null; actorLabel?: string | null }): Promise<void> {
  const n = name.trim().toLowerCase();
  if (n !== "none" && !/^[a-z0-9_-]{1,32}$/.test(n)) throw new AppError("VALIDATION", "A rank name is letters, numbers, - and _ (or \"none\" for admins only)");
  await db.$transaction(async (tx) => { await setSetting(tx, KEY_MINRANK, n); await writeAudit(tx, { ...actor, action: "theme_audio.min_rank", targetType: "theme_audio", details: { rank: n } }); });
}
/** The minimum rank as a weight. The name is looked up among the WEBSITE ranks first (their priority is the weight), then among the Minecraft ranks.
 *  null = "none", or no rank with that name (then only admins get sound themes). */
export async function resolveMinRank(db: Db): Promise<{ kind: "web" | "mc"; priority: number } | null> {
  const name = await getMinRank(db);
  if (name === "none") return null;
  if (name === "admin") return { kind: "web", priority: 100 };
  const w = await db.webRank.findUnique({ where: { name }, select: { priority: true } });
  if (w) return { kind: "web", priority: w.priority };
  const r = await db.rank.findUnique({ where: { name }, select: { priority: true } });
  return r ? { kind: "mc", priority: r.priority } : null;
}
export async function minRankPriority(db: Db): Promise<number | null> { return (await resolveMinRank(db))?.priority ?? null; }
/** May this signed-in person use the sound themes? Website ranks count by their weight (priority); a Minecraft rank name still works if no website rank has that name. */
export async function userHasSoundAccess(db: Db, userId: string | null): Promise<boolean> {
  if (!userId) return false;
  const min = await resolveMinRank(db);
  if (min === null) return false;
  if (min.kind === "web") {
    const held = await db.userWebRank.findMany({ where: { userId }, select: { webRank: { select: { priority: true } } } });
    return meetsMinRank(held.map((h) => h.webRank.priority), min.priority);
  }
  const held = await db.accountRank.findMany({ where: { account: { userId } }, select: { rank: { select: { priority: true } } } });
  return meetsMinRank(held.map((h) => h.rank.priority), min.priority);
}

type Actor = { actorUserId?: string | null; actorLabel?: string | null };

export async function setAudioEnabled(db: Db, on: boolean, actor: Actor): Promise<void> {
  await db.$transaction(async (tx) => { await setSetting(tx, KEY_ON, on ? "on" : "off"); await writeAudit(tx, { ...actor, action: "theme_audio.enabled", targetType: "theme_audio", details: { on } }); });
}

/** kind: "default" removes the override. */
export async function setThemeAudio(db: Db, themeId: string, kind: "default" | "off" | "preset" | "url", value: string, actor: Actor): Promise<void> {
  const id = themeId.trim().toLowerCase();
  if (!ID_RE.test(id) && id !== "mine") throw new AppError("VALIDATION", "Unknown theme");
  await db.$transaction(async (tx) => {
    const map = parseMap(await getSetting(tx, KEY_MAP));
    if (kind === "default") delete map[id];
    else if (kind === "off") map[id] = { kind: "off" };
    else if (kind === "preset") {
      if (!(AUDIO_PRESETS as readonly string[]).includes(value)) throw new AppError("VALIDATION", "Unknown sound");
      map[id] = { kind: "preset", value: value as AudioPreset };
    } else map[id] = { kind: "url", value: validateAudioUrl(value) };
    await setSetting(tx, KEY_MAP, JSON.stringify(map));
    await writeAudit(tx, { ...actor, action: "theme_audio.set", targetType: "theme", targetId: id, details: { kind, value: kind === "default" || kind === "off" ? null : value } });
  });
}
