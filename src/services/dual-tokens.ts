import type { Db, DbOrTx } from "../lib/db.ts";
import { AppError } from "../lib/errors.ts";
import { writeAudit, type AuditEntry } from "../lib/audit.ts";
import { consume } from "../lib/rate-limit.ts";
import { setSetting } from "./settings.ts";
import { getRoutes, notify, type Sender } from "./notify.ts";

/**
 * Two kinds of tokens. Free-to-play tokens are the normal ones (earned by playing). Pay-to-win (p2w) tokens are a second
 * currency, built on the event-token machinery: one permanent event with the id "p2w". They are NOT sold on the website:
 * a player asks for some, a Discord message tells the staff, and staff give them by hand (Admin > Events > give tokens).
 * Switched off = the old single-currency shop, and p2w items are hidden.
 */
type Actor = Omit<AuditEntry, "action">;
export const P2W_SLUG = "p2w";
/** Any event id that is "p2w" or starts with "p2w-" (p2w-vip, p2w-gold...) is a pay-to-win token kind: no end-date wording, hidden when the feature is off, and under the owner rule. Several can run at once. */
export const isP2wSlug = (slug: string): boolean => slug === P2W_SLUG || slug.startsWith(`${P2W_SLUG}-`);
export const KEYS = {
  enabled: "dual.enabled", allowed: "dual.p2w_allowed", asked: "dual.policy_asked", name: "dual.p2w_name", perHour: "dual.req_per_hour", maxAmount: "dual.req_max",
} as const;
export const DEFAULT_P2W_NAME = "P2W Tokens";

export interface DualState { enabled: boolean; p2wAllowed: boolean; policyAsked: boolean; alertsOn: boolean; p2wName: string; perHour: number; maxAmount: number }

export async function getDual(db: DbOrTx): Promise<DualState> {
  const rows = await db.setting.findMany({ where: { key: { in: Object.values(KEYS) } } });
  const m = new Map(rows.map((r) => [r.key, r.value]));
  return { enabled: m.get(KEYS.enabled) === "1", p2wAllowed: m.get(KEYS.allowed) === "1", policyAsked: m.get(KEYS.asked) === "1", alertsOn: (await getRoutes(db)).p2w_request.mode !== "off", p2wName: m.get(KEYS.name) || DEFAULT_P2W_NAME, perHour: Number(m.get(KEYS.perHour)) || 3, maxAmount: Number(m.get(KEYS.maxAmount)) || 100_000 };
}

async function syncEvent(db: DbOrTx, d: { enabled: boolean; name: string }) {
  const data = { name: "Pay-to-win tokens", tokenName: d.name, startsAt: new Date("2020-01-01T00:00:00Z"), endsAt: new Date("2100-01-01T00:00:00Z"), enabled: d.enabled };
  await db.shopEvent.upsert({ where: { slug: P2W_SLUG }, create: { slug: P2W_SLUG, ...data }, update: data });
}

/** Turns the two-currency shop on or off. Off = the old way. */
export async function setDualEnabled(db: Db, on: boolean, actor: Actor): Promise<void> {
  await db.$transaction(async (tx) => {
    await setSetting(tx, KEYS.enabled, on ? "1" : "0");
    await syncEvent(tx, { enabled: on, name: (await getDual(tx)).p2wName });
    await writeAudit(tx, { ...actor, action: "dual.enabled", details: { on } });
  });
}

/** The owner's answer to "may real money buy gameplay advantages?". The safe answer is no. */
export async function setP2wPolicy(db: Db, allowed: boolean, actor: Actor): Promise<void> {
  await db.$transaction(async (tx) => {
    await setSetting(tx, KEYS.allowed, allowed ? "1" : "0");
    await setSetting(tx, KEYS.asked, "1");
    await writeAudit(tx, { ...actor, action: "dual.policy", details: { p2wAllowed: allowed } });
  });
}

export async function saveDualConfig(db: Db, p: { tokenName: string; perHour?: number; maxAmount?: number }, actor: Actor): Promise<void> {
  const name = p.tokenName.trim() || DEFAULT_P2W_NAME;
  if ([...name].length > 40) throw new AppError("VALIDATION", "Token name: at most 40 characters");
  await db.$transaction(async (tx) => {
    await setSetting(tx, KEYS.name, name);
    if (p.perHour !== undefined) {
      if (!Number.isInteger(p.perHour) || p.perHour < 1 || p.perHour > 20) throw new AppError("VALIDATION", "Requests per hour: a whole number from 1 to 20");
      await setSetting(tx, KEYS.perHour, String(p.perHour));
    }
    if (p.maxAmount !== undefined) {
      if (!Number.isInteger(p.maxAmount) || p.maxAmount < 1 || p.maxAmount > 1_000_000) throw new AppError("VALIDATION", "Biggest request: a whole number from 1 to 1000000");
      await setSetting(tx, KEYS.maxAmount, String(p.maxAmount));
    }
    await syncEvent(tx, { enabled: (await getDual(tx)).enabled, name });
    await writeAudit(tx, { ...actor, action: "dual.config", details: { name } });
  });
}

/** Can this item be sold / bought for p2w tokens under the owner's current rule? */
export function p2wItemOk(d: Pick<DualState, "p2wAllowed">, cosmeticOnly: boolean): boolean { return d.p2wAllowed || cosmeticOnly; }

/** A player asks staff for p2w tokens. Staff get an alert (Discord webhook, bot or custom, see Admin > Alerts) and give the tokens by hand; nothing is charged here. */
export async function requestP2wTokens(
  db: Db,
  p: { userId: string; mcAccountId: string; username: string; amount: number; note: string; slug?: string; ip?: string | null },
  send?: Sender,
): Promise<void> {
  const d = await getDual(db);
  if (!d.enabled) throw new AppError("INVALID_STATE", `${d.p2wName} are not switched on`);
  const slug = (p.slug ?? P2W_SLUG).trim().toLowerCase();
  const ev = isP2wSlug(slug) ? await db.shopEvent.findUnique({ where: { slug } }) : null;
  if (!ev || !ev.enabled) throw new AppError("NOT_FOUND", "That token kind does not exist");
  if (!d.alertsOn) throw new AppError("INVALID_STATE", "Requests are not set up yet. Ask the staff on Discord.");
  if (!Number.isSafeInteger(p.amount) || p.amount < 1 || p.amount > d.maxAmount) throw new AppError("VALIDATION", `Amount must be a whole number from 1 to ${d.maxAmount}`);
  const note = p.note.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 200);
  await consume(db, `p2wreq:${p.userId}`, d.perHour, 3600);
  await notify(db, "p2w_request", { title: `${ev.tokenName} request`, fields: { Player: p.username, Amount: String(p.amount), ...(note ? { Note: note } : {}), "Give them with": `Admin > Events > ${ev.slug} > give tokens` } }, send);
  await writeAudit(db, { actorUserId: p.userId, ip: p.ip ?? null, action: "p2w.request", targetType: "account", targetId: p.mcAccountId, details: { amount: p.amount } });
}
