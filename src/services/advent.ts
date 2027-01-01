import type { Db } from "../lib/db.ts";
import { writeAudit } from "../lib/audit.ts";
import { AppError } from "../lib/errors.ts";
import { awardStars, checkReward, getPassConfig, grantReward } from "./pass.ts";
import { getSetting, setSetting } from "./settings.ts";
import { lockBalance } from "./tokens.ts";

type Actor = { actorUserId?: string | null; actorLabel?: string | null };
export const MAX_DOORS = 31;
export interface AdventConfig { enabled: boolean; title: string; /** YYYY-MM-DD of door 1 (UTC) */ start: string; doors: number; /** true = old doors stay open for players who missed a day */ catchUp: boolean }
export const advDefaults = (now: Date = new Date()): AdventConfig => ({ enabled: false, title: "Advent Calendar", start: `${now.getUTCFullYear()}-12-01`, doors: 24, catchUp: false });
const KEY = "advent.config";
const DAY = 86_400_000;
const isDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;

export async function getAdventConfig(db: Db, now: Date = new Date()): Promise<AdventConfig> {
  const d = advDefaults(now);
  let j: Record<string, unknown> = {};
  try { j = JSON.parse((await getSetting(db, KEY)) ?? "{}"); } catch { /* defaults */ }
  return {
    enabled: j.enabled === true,
    title: typeof j.title === "string" && j.title.trim() ? j.title.trim().slice(0, 40) : d.title,
    start: typeof j.start === "string" && isDay(j.start) ? j.start : d.start,
    doors: typeof j.doors === "number" && Number.isInteger(j.doors) && j.doors >= 1 && j.doors <= MAX_DOORS ? j.doors : d.doors,
    catchUp: j.catchUp === true,
  };
}
export async function saveAdventConfig(db: Db, c: AdventConfig, actor: Actor): Promise<void> {
  const title = c.title.replace(/[\u0000-\u001f\u007f<>]/g, "").trim().slice(0, 40);
  if (!title) throw new AppError("VALIDATION", "Give the calendar a name");
  if (!isDay(c.start)) throw new AppError("VALIDATION", "Start date: use year-month-day, e.g. 2026-12-01");
  if (!Number.isInteger(c.doors) || c.doors < 1 || c.doors > MAX_DOORS) throw new AppError("VALIDATION", `Doors: 1 to ${MAX_DOORS}`);
  await db.$transaction(async (tx) => {
    await setSetting(tx, KEY, JSON.stringify({ ...c, title }));
    await writeAudit(tx, { ...actor, action: "advent.config", targetType: "advent", details: { enabled: c.enabled, start: c.start, doors: c.doors } });
  });
}

/** Which door the calendar is on today: 0 = not started yet, 1..doors = that door, doors+1 = over. */
export function currentDoor(c: AdventConfig, now: Date = new Date()): number {
  const n = Math.floor((Date.parse(`${now.toISOString().slice(0, 10)}T00:00:00Z`) - Date.parse(`${c.start}T00:00:00Z`)) / DAY) + 1;
  return n < 1 ? 0 : Math.min(n, c.doors + 1);
}
export const canOpen = (c: AdventConfig, day: number, now: Date = new Date()) => { const cur = currentDoor(c, now); return day >= 1 && day <= c.doors && cur >= 1 && (c.catchUp ? day <= cur : day === cur); };

export interface DoorInput { day: number; label: string; kind: string; tokens: number; eventSlug?: string; commands?: string }
export async function saveDoor(db: Db, i: DoorInput, actor: Actor) {
  if (!Number.isInteger(i.day) || i.day < 1 || i.day > MAX_DOORS) throw new AppError("VALIDATION", `Day: 1 to ${MAX_DOORS}`);
  const r = checkReward(i);
  if (r.eventSlug && !(await db.shopEvent.findUnique({ where: { slug: r.eventSlug } }))) throw new AppError("NOT_FOUND", `No event called "${r.eventSlug}"`);
  const data = { label: r.label, kind: r.kind, tokens: r.tokens, eventSlug: r.eventSlug, commands: r.commands };
  return db.$transaction(async (tx) => {
    const row = await tx.adventDoor.upsert({ where: { day: i.day }, create: { day: i.day, ...data }, update: data });
    await writeAudit(tx, { ...actor, action: "advent.door", targetType: "advent_door", targetId: String(i.day), details: { label: r.label } });
    return row;
  });
}
export async function clearDoor(db: Db, day: number, actor: Actor): Promise<void> {
  await db.$transaction(async (tx) => {
    await tx.adventDoor.deleteMany({ where: { day } });
    await writeAudit(tx, { ...actor, action: "advent.door.clear", targetType: "advent_door", targetId: String(day) });
  });
}
/** Fills every empty door with a small token prize (10 + day) and a bigger one on the last door. */
export async function addExampleDoors(db: Db, actor: Actor): Promise<number> {
  const c = await getAdventConfig(db);
  const have = new Set((await db.adventDoor.findMany({ select: { day: true } })).map((d) => d.day));
  const rows = Array.from({ length: c.doors }, (_, k) => k + 1).filter((d) => !have.has(d)).map((day) => ({ day, label: day === c.doors ? "Grand prize: 500 tokens" : `${10 + day} tokens`, kind: "TOKENS", tokens: day === c.doors ? 500 : 10 + day, eventSlug: null, commands: [] as string[] }));
  if (rows.length) await db.$transaction(async (tx) => { await tx.adventDoor.createMany({ data: rows }); await writeAudit(tx, { ...actor, action: "advent.examples", targetType: "advent", details: { added: rows.length } }); });
  return rows.length;
}

export async function adventStatus(db: Db, mcAccountId: string | null, now: Date = new Date()) {
  const cfg = await getAdventConfig(db, now);
  const [doors, opens] = await Promise.all([db.adventDoor.findMany({ orderBy: { day: "asc" } }), mcAccountId ? db.adventOpen.findMany({ where: { calendar: cfg.start, mcAccountId }, select: { day: true } }) : Promise.resolve([])]);
  const byDay = new Map(doors.map((d) => [d.day, d]));
  const opened = new Set(opens.map((o) => o.day));
  const cur = currentDoor(cfg, now);
  return { cfg, current: cur, doors: Array.from({ length: cfg.doors }, (_, k) => k + 1).map((day) => ({ day, reward: byDay.get(day) ?? null, opened: opened.has(day), openable: canOpen(cfg, day, now) && opened.has(day) === false && byDay.has(day) })) };
}

export async function openDoor(db: Db, mcAccountId: string, day: number, now: Date = new Date()): Promise<{ label: string; stars: number }> {
  const cfg = await getAdventConfig(db, now);
  if (!cfg.enabled) throw new AppError("INVALID_STATE", "The advent calendar is switched off");
  if (!Number.isInteger(day) || day < 1 || day > cfg.doors) throw new AppError("VALIDATION", "That door does not exist");
  if (currentDoor(cfg, now) === 0) throw new AppError("INVALID_STATE", `The calendar opens on ${cfg.start}`);
  if (!canOpen(cfg, day, now)) throw new AppError("INVALID_STATE", cfg.catchUp ? "This door is not open yet" : "You can only open today's door");
  return db.$transaction(async (tx) => {
    await lockBalance(tx, mcAccountId);
    const door = await tx.adventDoor.findUnique({ where: { day } });
    if (!door) throw new AppError("NOT_FOUND", "Nothing is behind this door yet");
    if (await tx.adventOpen.findUnique({ where: { calendar_mcAccountId_day: { calendar: cfg.start, mcAccountId, day } } })) throw new AppError("INVALID_STATE", "You already opened this door");
    await tx.adventOpen.create({ data: { calendar: cfg.start, mcAccountId, day, createdAt: now } });
    await grantReward(tx, mcAccountId, door, `advent:${cfg.start}:${mcAccountId}:${day}`, `Advent door ${day}`);
    const pc = await getPassConfig(tx);
    const stars = await awardStars(tx, { mcAccountId, amount: pc.starsAdvent, source: "advent", key: `star:advent:${cfg.start}:${mcAccountId}:${day}`, reason: `Advent door ${day}` }, pc);
    return { label: door.label, stars };
  });
}
