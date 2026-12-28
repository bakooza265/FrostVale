import type { Db, DbOrTx } from "../lib/db.ts";
import { AppError } from "../lib/errors.ts";
import { writeAudit, type AuditEntry } from "../lib/audit.ts";
import { EN, WEB_KEYS } from "../lib/i18n/en.ts";
import { getSetting, setSetting } from "./settings.ts";

/**
 * Languages. English is built in (website text in lib/i18n/en.ts, in-game messages sent by the plugin). Everything else is
 * a language pack an admin adds: a code, a name and two lists of translated text ("web" for the website, "game" for the
 * in-game messages). A missing translation falls back to the English text, so a pack can be half finished.
 * Editing the "en" pack changes the English wording itself.
 */
type Actor = Omit<AuditEntry, "action">;
export type Ns = "web" | "game";
export interface Pack { code: string; name: string; enabled: boolean; web: Record<string, string>; game: Record<string, string> }
export interface Langs { packs: Record<string, Pack>; defaultWeb: string; defaultGame: string }

const K = { packs: "i18n.packs", web: "i18n.default_web", game: "i18n.default_game", gameDefaults: "i18n.game_defaults" } as const;
export const CODE = /^[a-z]{2,3}(-[a-z0-9]{2,8})?$/;
const MAX_KEYS = 1500, MAX_TEXT = 2000;

const blank = (code: string, name: string): Pack => ({ code, name, enabled: true, web: {}, game: {} });
const parse = (raw: string | null): Record<string, Pack> => { try { const o = JSON.parse(raw ?? "{}"); return o && typeof o === "object" ? o : {}; } catch { return {}; } };

export async function getLangs(db: DbOrTx): Promise<Langs> {
  const packs = parse(await getSetting(db, K.packs));
  packs.en = { ...blank("en", "English"), ...(packs.en ?? {}), code: "en", enabled: true };
  const web = (await getSetting(db, K.web)) || "en", game = (await getSetting(db, K.game)) || "en";
  return { packs, defaultWeb: packs[web]?.enabled ? web : "en", defaultGame: packs[game]?.enabled ? game : "en" };
}

/** The in-game message keys with their English text, as reported by the plugin (so the panel always lists what the plugin really has). */
export async function getGameDefaults(db: DbOrTx): Promise<Record<string, string>> { return parse(await getSetting(db, K.gameDefaults)) as unknown as Record<string, string>; }
export async function setGameDefaults(db: Db, defaults: Record<string, string>): Promise<void> {
  const clean: Record<string, string> = {};
  for (const [k, v] of Object.entries(defaults).slice(0, 600)) if (/^[a-z0-9._-]{1,60}$/.test(k) && typeof v === "string") clean[k] = v.slice(0, MAX_TEXT);
  const cur = await getSetting(db, K.gameDefaults);
  const next = JSON.stringify(clean);
  if (cur !== next) await setSetting(db, K.gameDefaults, next);
}

const cleanStrings = (src: unknown, allowed: ReadonlySet<string> | null): Record<string, string> => {
  const out: Record<string, string> = {};
  if (!src || typeof src !== "object") return out;
  for (const [k, v] of Object.entries(src as Record<string, unknown>)) {
    if (typeof v !== "string" || !v.trim()) continue;                       // empty = "use the fallback"
    if (allowed && !allowed.has(k)) continue;                                // unknown keys are ignored (e.g. a pack from an older version)
    if (!/^[a-z0-9._-]{1,60}$/.test(k)) continue;
    if (v.length > MAX_TEXT) throw new AppError("VALIDATION", `Text for "${k}" is too long (max ${MAX_TEXT} characters)`);
    out[k] = v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "");
  }
  if (Object.keys(out).length > MAX_KEYS) throw new AppError("VALIDATION", "Too many texts in one pack");
  return out;
};

async function save(db: DbOrTx, packs: Record<string, Pack>) { await setSetting(db, K.packs, JSON.stringify(packs)); }

export async function createLanguage(db: Db, p: { code: string; name: string; copyFrom?: string }, actor: Actor): Promise<void> {
  const code = p.code.trim().toLowerCase(), name = p.name.trim();
  if (!CODE.test(code)) throw new AppError("VALIDATION", "Language code: 2-3 letters like ro, de, pt, or with a region like pt-br");
  if (!name || [...name].length > 40) throw new AppError("VALIDATION", "Language name: 1-40 characters (e.g. Română)");
  await db.$transaction(async (tx) => {
    const l = await getLangs(tx);
    if (l.packs[code]) throw new AppError("INVALID_STATE", "That language already exists");
    const from = p.copyFrom ? l.packs[p.copyFrom] : undefined;
    l.packs[code] = { ...blank(code, name), web: { ...(from?.web ?? {}) }, game: { ...(from?.game ?? {}) } };
    await save(tx, l.packs);
    await writeAudit(tx, { ...actor, action: "lang.create", details: { code } });
  });
}

/** Saves translated text. Only the keys given are touched; an empty text removes that key (the fallback is used again). */
export async function setStrings(db: Db, code: string, ns: Ns, strings: Record<string, string>, actor: Actor): Promise<number> {
  return db.$transaction(async (tx) => {
    const l = await getLangs(tx);
    const pack = l.packs[code]; if (!pack) throw new AppError("NOT_FOUND", "No such language");
    const allowed = new Set(ns === "web" ? (WEB_KEYS as string[]) : Object.keys(await getGameDefaults(tx)));
    const merged = { ...pack[ns] };
    for (const [k, v] of Object.entries(strings)) {
      if (!allowed.has(k)) continue;
      if (typeof v !== "string" || !v.trim()) delete merged[k]; else merged[k] = cleanStrings({ [k]: v }, null)[k]!;
    }
    pack[ns] = merged; await save(tx, l.packs);
    await writeAudit(tx, { ...actor, action: "lang.strings", details: { code, ns, keys: Object.keys(strings).length } });
    return Object.keys(merged).length;
  });
}

export async function updateLanguage(db: Db, code: string, p: { name?: string; enabled?: boolean }, actor: Actor): Promise<void> {
  await db.$transaction(async (tx) => {
    const l = await getLangs(tx); const pack = l.packs[code]; if (!pack) throw new AppError("NOT_FOUND", "No such language");
    if (p.name !== undefined) { const n = p.name.trim(); if (!n || [...n].length > 40) throw new AppError("VALIDATION", "Language name: 1-40 characters"); pack.name = n; }
    if (p.enabled !== undefined) { if (code === "en" && !p.enabled) throw new AppError("INVALID_STATE", "English can not be switched off"); pack.enabled = p.enabled; }
    await save(tx, l.packs);
    await writeAudit(tx, { ...actor, action: "lang.update", details: { code, ...p } });
  });
}

export async function deleteLanguage(db: Db, code: string, actor: Actor): Promise<void> {
  if (code === "en") throw new AppError("INVALID_STATE", "English is built in and can not be deleted (you can edit its wording instead)");
  await db.$transaction(async (tx) => {
    const l = await getLangs(tx); if (!l.packs[code]) throw new AppError("NOT_FOUND", "No such language");
    delete l.packs[code]; await save(tx, l.packs);
    if ((await getSetting(tx, K.web)) === code) await setSetting(tx, K.web, "en");
    if ((await getSetting(tx, K.game)) === code) await setSetting(tx, K.game, "en");
    await writeAudit(tx, { ...actor, action: "lang.delete", details: { code } });
  });
}

export async function setDefaults(db: Db, p: { web?: string; game?: string }, actor: Actor): Promise<void> {
  await db.$transaction(async (tx) => {
    const l = await getLangs(tx);
    for (const [k, v] of [[K.web, p.web], [K.game, p.game]] as const) {
      if (v === undefined) continue;
      if (!l.packs[v]?.enabled) throw new AppError("VALIDATION", "Pick a language that exists and is switched on");
      await setSetting(tx, k, v);
    }
    await writeAudit(tx, { ...actor, action: "lang.defaults", details: p });
  });
}

/** A whole pack as JSON (download / copy). */
export async function exportLanguage(db: DbOrTx, code: string): Promise<string> {
  const pack = (await getLangs(db)).packs[code]; if (!pack) throw new AppError("NOT_FOUND", "No such language");
  return JSON.stringify({ novavaultLanguage: 1, code: pack.code, name: pack.name, web: pack.web, game: pack.game }, null, 2);
}

/** Adds or replaces a language from a pack file. Unknown keys are ignored, so old packs keep working. */
export async function importLanguage(db: Db, json: string, actor: Actor): Promise<{ code: string; web: number; game: number }> {
  if (json.length > 400_000) throw new AppError("VALIDATION", "That file is too big");
  let o: any; try { o = JSON.parse(json); } catch { throw new AppError("VALIDATION", "That is not a valid language file (JSON)"); }
  if (!o || o.novavaultLanguage !== 1) throw new AppError("VALIDATION", "That is not a NovaVault language file (download one from this page to see the format)");
  const code = String(o.code ?? "").toLowerCase(), name = String(o.name ?? "").trim();
  if (!CODE.test(code) || !name || [...name].length > 40) throw new AppError("VALIDATION", "The file has a bad language code or name");
  return db.$transaction(async (tx) => {
    const l = await getLangs(tx);
    const web = cleanStrings(o.web, new Set(WEB_KEYS as string[])), game = cleanStrings(o.game, new Set(Object.keys(await getGameDefaults(tx))));
    const old = l.packs[code];
    l.packs[code] = { code, name, enabled: old?.enabled ?? true, web, game };
    await save(tx, l.packs);
    await writeAudit(tx, { ...actor, action: "lang.import", details: { code, web: Object.keys(web).length, game: Object.keys(game).length } });
    return { code, web: Object.keys(web).length, game: Object.keys(game).length };
  });
}

// ------------------------------------------------------------------ reading text
/** Website text for a language: that language, else the English wording an admin set, else the built-in English. */
export function webTable(l: Langs, code: string): Record<string, string> {
  const out: Record<string, string> = { ...EN };
  Object.assign(out, l.packs.en?.web ?? {});
  if (code !== "en" && l.packs[code]?.enabled) Object.assign(out, l.packs[code]!.web);
  return out;
}
/** In-game messages for a language (only the ones that differ from the plugin's own text). */
export function gameTable(l: Langs, code: string): Record<string, string> {
  const out: Record<string, string> = { ...(l.packs.en?.game ?? {}) };
  if (code !== "en" && l.packs[code]?.enabled) Object.assign(out, l.packs[code]!.game);
  return out;
}
export const fill = (s: string, vars?: Record<string, string | number>): string => vars ? s.replace(/\{([a-z0-9_-]+)\}/gi, (m, k) => (k in vars ? String(vars[k]) : m)) : s;
