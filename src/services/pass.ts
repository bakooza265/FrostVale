import type { Db, DbOrTx, Tx } from "../lib/db.ts";
import { writeAudit } from "../lib/audit.ts";
import { AppError } from "../lib/errors.ts";
import { applyEventLocked, lockEventBalance } from "./events.ts";
import { getSetting, setSetting } from "./settings.ts";
import { applyLocked, lockBalance } from "./tokens.ts";

type Actor = { actorUserId?: string | null; actorLabel?: string | null };
const UUID = /^[0-9a-f-]{36}$/i;
const clean = (v: string) => v.replace(/[\u0000-\u0008\u000b-\u001f\u007f<>]/g, "").trim();
export const MAX_TIERS = 100;
export const MAX_STARS = 100_000;
export const MAX_REWARD_TOKENS = 1_000_000;

// ---------------------------------------------------------------- settings
export interface PassConfig {
  enabled: boolean; title: string;
  /** stars for the daily reward, and extra stars on every 7th day of a streak */
  starsDaily: number; starsStreak7: number;
  /** stars per vote */
  starsVote: number;
  /** stars for every full hour of playtime */
  starsHour: number;
  /** stars for opening an advent door */
  starsAdvent: number;
}
export const PASS_DEFAULTS: PassConfig = { enabled: false, title: "Reward Pass", starsDaily: 1, starsStreak7: 3, starsVote: 1, starsHour: 1, starsAdvent: 1 };
const PASS_KEY = "pass.config";

const num = (v: unknown, def: number, max = 1000) => (typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= max ? v : def);
export async function getPassConfig(db: DbOrTx): Promise<PassConfig> {
  let j: Record<string, unknown> = {};
  try { j = JSON.parse((await getSetting(db, PASS_KEY)) ?? "{}"); } catch { /* defaults */ }
  const title = typeof j.title === "string" && j.title.trim() ? j.title.trim().slice(0, 40) : PASS_DEFAULTS.title;
  return { enabled: j.enabled === true, title, starsDaily: num(j.starsDaily, PASS_DEFAULTS.starsDaily), starsStreak7: num(j.starsStreak7, PASS_DEFAULTS.starsStreak7), starsVote: num(j.starsVote, PASS_DEFAULTS.starsVote), starsHour: num(j.starsHour, PASS_DEFAULTS.starsHour), starsAdvent: num(j.starsAdvent, PASS_DEFAULTS.starsAdvent) };
}
export async function savePassConfig(db: Db, c: PassConfig, actor: Actor): Promise<void> {
  const title = clean(c.title).slice(0, 40);
  if (!title) throw new AppError("VALIDATION", "Give the pass a name");
  for (const [k, v] of Object.entries({ "Daily": c.starsDaily, "7-day streak bonus": c.starsStreak7, "Vote": c.starsVote, "Per hour": c.starsHour, "Advent door": c.starsAdvent })) {
    if (!Number.isInteger(v) || v < 0 || v > 1000) throw new AppError("VALIDATION", `${k}: stars must be a whole number from 0 to 1000`);
  }
  await db.$transaction(async (tx) => {
    await setSetting(tx, PASS_KEY, JSON.stringify({ ...c, title }));
    await writeAudit(tx, { ...actor, action: "pass.config", targetType: "pass", details: { enabled: c.enabled } });
  });
}

// ---------------------------------------------------------------- stars
/** Gives stars once per key. The caller already holds the player's balance lock, so two parallel calls cannot both pay. Does nothing when the pass is off. */
export async function awardStars(tx: Tx, p: { mcAccountId: string; amount: number; source: string; key: string; reason?: string }, cfg?: PassConfig): Promise<number> {
  const c = cfg ?? (await getPassConfig(tx));
  if (!c.enabled || !Number.isInteger(p.amount) || p.amount <= 0) return 0;
  if (await tx.starEntry.findUnique({ where: { idempotencyKey: p.key }, select: { id: true } })) return 0;
  await tx.starEntry.create({ data: { mcAccountId: p.mcAccountId, amount: p.amount, source: p.source.slice(0, 16), reason: p.reason?.slice(0, 120) ?? null, idempotencyKey: p.key.slice(0, 128) } });
  return p.amount;
}

export async function getStars(db: DbOrTx, mcAccountId: string): Promise<number> {
  const r = await db.starEntry.aggregate({ where: { mcAccountId }, _sum: { amount: true } });
  return r._sum.amount ?? 0;
}

/** Staff gives (or takes, with a negative number) stars. */
export async function adminGiveStars(db: Db, p: { username: string; amount: number; note?: string }, actor: Actor): Promise<{ name: string; stars: number }> {
  if (!Number.isInteger(p.amount) || p.amount === 0 || Math.abs(p.amount) > MAX_STARS) throw new AppError("VALIDATION", `Stars: a whole number, not 0, at most ${MAX_STARS}`);
  const acct = await db.minecraftAccount.findFirst({ where: { username: { equals: p.username.trim(), mode: "insensitive" } } });
  if (!acct) throw new AppError("NOT_FOUND", "No player with that name has joined yet");
  return db.$transaction(async (tx) => {
    await lockBalance(tx, acct.id);
    await tx.starEntry.create({ data: { mcAccountId: acct.id, amount: p.amount, source: "admin", reason: clean(p.note ?? "").slice(0, 120) || null, idempotencyKey: `admin:${crypto.randomUUID()}` } });
    await writeAudit(tx, { ...actor, action: "stars.admin", targetType: "minecraft_account", targetId: acct.id, details: { amount: p.amount } });
    return { name: acct.username, stars: await getStars(tx, acct.id) };
  });
}

// ---------------------------------------------------------------- rewards (shared by the pass and the advent calendar)
export interface RewardSpec { label: string; kind: string; tokens: number; eventSlug: string | null; commands: string[] }
export const REWARD_KINDS = ["TOKENS", "ITEM"] as const;

export function checkReward(i: { label: string; kind: string; tokens: number; eventSlug?: string; commands?: string }): RewardSpec {
  const label = clean(i.label).replace(/\s+/g, " ");
  if (label.length < 1 || label.length > 60) throw new AppError("VALIDATION", "The reward name must be 1 to 60 characters");
  const kind = i.kind.toUpperCase();
  if (!(REWARD_KINDS as readonly string[]).includes(kind)) throw new AppError("VALIDATION", "Pick Tokens or Item");
  const eventSlug = (i.eventSlug ?? "").trim().toLowerCase();
  const commands = (i.commands ?? "").split(/\r?\n/).map((c) => clean(c).replace(/^\//, "")).filter(Boolean);
  if (kind === "TOKENS") {
    if (!Number.isInteger(i.tokens) || i.tokens < 1 || i.tokens > MAX_REWARD_TOKENS) throw new AppError("VALIDATION", `Tokens: 1 to ${MAX_REWARD_TOKENS}`);
    return { label, kind, tokens: i.tokens, eventSlug: eventSlug && eventSlug !== "main" ? eventSlug : null, commands: [] };
  }
  if (commands.length < 1 || commands.length > 10) throw new AppError("VALIDATION", "An item reward needs 1 to 10 commands (one per line, {player} is the winner)");
  if (commands.some((c) => c.length > 256)) throw new AppError("VALIDATION", "A command is too long");
  return { label, kind, tokens: 0, eventSlug: null, commands };
}

/** Pays one reward inside a transaction. TOKENS go to the balance (or an event's balance), ITEM queues the commands like a free shop item. */
export async function grantReward(tx: Tx, mcAccountId: string, r: RewardSpec, key: string, reason: string): Promise<void> {
  if (r.kind === "TOKENS") {
    if (r.eventSlug) {
      const ev = await tx.shopEvent.findUnique({ where: { slug: r.eventSlug } });
      if (!ev) throw new AppError("INVALID_STATE", `The event "${r.eventSlug}" for this reward no longer exists. Ask an admin to fix it.`);
      const cur = await lockEventBalance(tx, mcAccountId, ev.id);
      await applyEventLocked(tx, { mcAccountId, eventId: ev.id, amount: r.tokens, kind: "ADMIN", reason, key }, cur);
    } else {
      const cur = await lockBalance(tx, mcAccountId);
      await applyLocked(tx, { mcAccountId, amount: r.tokens, type: "ADMIN_GIVE", idempotencyKey: key, reason, actorLabel: "pass" }, cur);
    }
    return;
  }
  const purchase = await tx.purchase.create({ data: { mcAccountId, productName: r.label.slice(0, 200), unitPrice: 0, source: "WEB", idempotencyKey: key } });
  await tx.rewardQueue.create({ data: { purchaseId: purchase.id, mcAccountId, commands: r.commands } });
}

// ---------------------------------------------------------------- tiers
export interface TierInput { level: number; stars: number; label: string; kind: string; tokens: number; eventSlug?: string; commands?: string }

export async function saveTier(db: Db, id: string | null, i: TierInput, actor: Actor) {
  if (!Number.isInteger(i.level) || i.level < 1 || i.level > MAX_TIERS) throw new AppError("VALIDATION", `Level: 1 to ${MAX_TIERS}`);
  if (!Number.isInteger(i.stars) || i.stars < 1 || i.stars > MAX_STARS) throw new AppError("VALIDATION", `Stars needed: 1 to ${MAX_STARS}`);
  const r = checkReward(i);
  if (r.eventSlug && !(await db.shopEvent.findUnique({ where: { slug: r.eventSlug } }))) throw new AppError("NOT_FOUND", `No event called "${r.eventSlug}"`);
  const data = { level: i.level, stars: i.stars, label: r.label, kind: r.kind, tokens: r.tokens, eventSlug: r.eventSlug, commands: r.commands };
  try {
    return await db.$transaction(async (tx) => {
      let row;
      if (id) {
        if (!UUID.test(id) || !(await tx.passTier.findUnique({ where: { id } }))) throw new AppError("NOT_FOUND", "That tier does not exist");
        row = await tx.passTier.update({ where: { id }, data });
      } else row = await tx.passTier.create({ data });
      await writeAudit(tx, { ...actor, action: id ? "pass.tier.edit" : "pass.tier.create", targetType: "pass_tier", targetId: row.id, details: { level: i.level, label: r.label } });
      return row;
    });
  } catch (e) {
    if ((e as { code?: string }).code === "P2002") throw new AppError("VALIDATION", `Level ${i.level} already exists`);
    throw e;
  }
}

export async function deleteTier(db: Db, id: string, actor: Actor): Promise<void> {
  if (!UUID.test(id)) throw new AppError("NOT_FOUND", "That tier does not exist");
  await db.$transaction(async (tx) => {
    const t = await tx.passTier.findUnique({ where: { id } });
    if (!t) throw new AppError("NOT_FOUND", "That tier does not exist");
    await tx.passTier.delete({ where: { id } });
    await writeAudit(tx, { ...actor, action: "pass.tier.delete", targetType: "pass_tier", targetId: id, details: { level: t.level } });
  });
}

/** 10 example tiers (tokens, with an item on the last one) for an admin to start from. Only when there are no tiers yet. */
export async function addExampleTiers(db: Db, actor: Actor): Promise<number> {
  if ((await db.passTier.count()) > 0) throw new AppError("INVALID_STATE", "There are tiers already. Delete them first to start over.");
  const rows = Array.from({ length: 10 }, (_, k) => {
    const level = k + 1;
    return level < 10
      ? { level, stars: level * 3, label: `${level * 10} tokens`, kind: "TOKENS", tokens: level * 10, eventSlug: null, commands: [] as string[] }
      : { level, stars: 30, label: "Surprise crate key", kind: "ITEM", tokens: 0, eventSlug: null, commands: ["crate key give {player} common 1"] };
  });
  await db.$transaction(async (tx) => {
    await tx.passTier.createMany({ data: rows });
    await writeAudit(tx, { ...actor, action: "pass.tier.examples", targetType: "pass" });
  });
  return rows.length;
}

export async function listTiers(db: DbOrTx) { return db.passTier.findMany({ orderBy: { level: "asc" } }); }

export async function passStatus(db: Db, mcAccountId: string) {
  const [tiers, claims, stars] = await Promise.all([listTiers(db), db.passClaim.findMany({ where: { mcAccountId }, select: { tierId: true } }), getStars(db, mcAccountId)]);
  const claimed = new Set(claims.map((c) => c.tierId));
  return { stars, tiers: tiers.map((t) => ({ ...t, claimed: claimed.has(t.id), unlocked: stars >= t.stars })) };
}

export async function claimTier(db: Db, mcAccountId: string, tierId: string): Promise<{ label: string }> {
  if (!UUID.test(tierId)) throw new AppError("NOT_FOUND", "That tier does not exist");
  if (!(await getPassConfig(db)).enabled) throw new AppError("INVALID_STATE", "The reward pass is switched off");
  return db.$transaction(async (tx) => {
    await lockBalance(tx, mcAccountId);   // one claim at a time per player
    const t = await tx.passTier.findUnique({ where: { id: tierId } });
    if (!t) throw new AppError("NOT_FOUND", "That tier does not exist");
    if (await tx.passClaim.findUnique({ where: { mcAccountId_tierId: { mcAccountId, tierId } } })) throw new AppError("INVALID_STATE", "You already claimed this reward");
    const stars = await getStars(tx, mcAccountId);
    if (stars < t.stars) throw new AppError("INVALID_STATE", `You need ${t.stars} stars for this (you have ${stars})`);
    await tx.passClaim.create({ data: { mcAccountId, tierId } });
    await grantReward(tx, mcAccountId, { label: t.label, kind: t.kind, tokens: t.tokens, eventSlug: t.eventSlug, commands: t.commands }, `pass:${t.id}:${mcAccountId}`, `Reward pass level ${t.level}`);
    return { label: t.label };
  });
}
