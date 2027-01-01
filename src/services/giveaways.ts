import { randomInt } from "node:crypto";
import type { Db } from "../lib/db.ts";
import { writeAudit } from "../lib/audit.ts";
import { AppError } from "../lib/errors.ts";
import { applyEventLocked, lockEventBalance } from "./events.ts";
import { applyLocked, lockBalance } from "./tokens.ts";

type Actor = { actorUserId?: string | null; actorLabel?: string | null };
export const MAX_WINNERS = 100;
export const MAX_PRIZE = 1_000_000;
const UUID = /^[0-9a-f-]{36}$/i;
const clean = (v: string) => v.replace(/[\u0000-\u0008\u000b-\u001f\u007f<>]/g, "").trim();

export interface GiveawayInput {
  title: string; description?: string;
  /** What the staff hand out themselves (needed when the token prize is 0). */
  prizeText?: string;
  /** "" or "main" = the main currency, otherwise an event slug. */
  currency?: string;
  /** Tokens each winner gets; 0 = a prize the staff give by hand. */
  amount: number;
  winners: number;
  endsAt: Date;
}

export async function createGiveaway(db: Db, i: GiveawayInput, actor: Actor, now: Date = new Date()) {
  const title = clean(i.title).replace(/\s+/g, " ");
  if (title.length < 1 || title.length > 80) throw new AppError("VALIDATION", "The title must be 1 to 80 characters");
  const description = clean(i.description ?? "").slice(0, 500) || null;
  const prizeText = clean(i.prizeText ?? "").slice(0, 120) || null;
  if (!Number.isInteger(i.amount) || i.amount < 0 || i.amount > MAX_PRIZE) throw new AppError("VALIDATION", `Tokens per winner: 0 to ${MAX_PRIZE} (0 = a prize you hand out yourself)`);
  if (i.amount === 0 && !prizeText) throw new AppError("VALIDATION", "Say what the prize is (or give tokens)");
  if (!Number.isInteger(i.winners) || i.winners < 1 || i.winners > MAX_WINNERS) throw new AppError("VALIDATION", `Winners: 1 to ${MAX_WINNERS}`);
  if (Number.isNaN(i.endsAt.getTime()) || i.endsAt <= now) throw new AppError("VALIDATION", "The end time must be in the future");
  const slug = (i.currency ?? "").trim().toLowerCase();
  const event = slug && slug !== "main" ? await db.shopEvent.findUnique({ where: { slug } }) : null;
  if (slug && slug !== "main" && !event) throw new AppError("NOT_FOUND", `No event called "${slug}"`);
  return db.$transaction(async (tx) => {
    const g = await tx.giveaway.create({ data: { title, description, prizeText, eventId: event?.id ?? null, amount: i.amount, winners: i.winners, endsAt: i.endsAt, createdBy: actor.actorLabel ?? null } });
    await writeAudit(tx, { ...actor, action: "giveaway.create", targetType: "giveaway", targetId: g.id, details: { title, amount: i.amount, winners: i.winners } });
    return g;
  });
}

export async function enterGiveaway(db: Db, giveawayId: string, mcAccountId: string, now: Date = new Date()): Promise<void> {
  if (!UUID.test(giveawayId)) throw new AppError("NOT_FOUND", "That giveaway does not exist");
  const g = await db.giveaway.findUnique({ where: { id: giveawayId } });
  if (!g) throw new AppError("NOT_FOUND", "That giveaway does not exist");
  if (g.status !== "OPEN" || now >= g.endsAt) throw new AppError("INVALID_STATE", "This giveaway has ended");
  const acct = await db.minecraftAccount.findUnique({ where: { id: mcAccountId }, select: { lbBanned: true } });
  if (!acct) throw new AppError("NOT_FOUND", "Unknown player");
  if (acct.lbBanned) throw new AppError("INVALID_STATE", "This account cannot enter giveaways");
  if (await db.giveawayEntry.findUnique({ where: { giveawayId_mcAccountId: { giveawayId, mcAccountId } } })) throw new AppError("INVALID_STATE", "You are already in this giveaway");
  try { await db.giveawayEntry.create({ data: { giveawayId, mcAccountId } }); }
  catch (e) { if ((e as { code?: string }).code === "P2002") throw new AppError("INVALID_STATE", "You are already in this giveaway"); throw e; }
}

/** Draws the winners of one giveaway (random, each entrant at most once) and pays them. Safe to call twice: the second call changes nothing. */
export async function drawGiveaway(db: Db, id: string, actor: Actor, now: Date = new Date()): Promise<{ winners: { mcAccountId: string; name: string }[]; entries: number; already: boolean }> {
  if (!UUID.test(id)) throw new AppError("NOT_FOUND", "That giveaway does not exist");
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM giveaways WHERE id = ${id}::uuid FOR UPDATE`;
    const g = await tx.giveaway.findUnique({ where: { id }, include: { event: true } });
    if (!g) throw new AppError("NOT_FOUND", "That giveaway does not exist");
    if (g.status === "CANCELLED") throw new AppError("INVALID_STATE", "This giveaway was cancelled");
    const names = async (ids: string[]) => (await tx.minecraftAccount.findMany({ where: { id: { in: ids } }, select: { id: true, username: true } })).map((a) => ({ mcAccountId: a.id, name: a.username }));
    if (g.status === "DRAWN") {
      const w = await tx.giveawayEntry.findMany({ where: { giveawayId: id, won: true }, select: { mcAccountId: true } });
      return { winners: await names(w.map((x) => x.mcAccountId)), entries: await tx.giveawayEntry.count({ where: { giveawayId: id } }), already: true };
    }
    const all = (await tx.giveawayEntry.findMany({ where: { giveawayId: id, account: { lbBanned: false } }, select: { mcAccountId: true } })).map((e) => e.mcAccountId);
    const pool = [...all];
    for (let i = pool.length - 1; i > 0; i--) { const j = randomInt(i + 1); [pool[i], pool[j]] = [pool[j]!, pool[i]!]; }
    const chosen = pool.slice(0, g.winners);
    for (const mcAccountId of chosen) {
      await tx.giveawayEntry.update({ where: { giveawayId_mcAccountId: { giveawayId: id, mcAccountId } }, data: { won: true } });
      if (g.amount > 0) {
        const reason = `Giveaway: ${g.title}`, key = `giveaway:${id}:${mcAccountId}`;
        if (g.event) {
          const cur = await lockEventBalance(tx, mcAccountId, g.event.id);
          await applyEventLocked(tx, { mcAccountId, eventId: g.event.id, amount: g.amount, kind: "ADMIN", reason, key }, cur);
        } else {
          const cur = await lockBalance(tx, mcAccountId);
          await applyLocked(tx, { mcAccountId, amount: g.amount, type: "ADMIN_GIVE", idempotencyKey: key, reason, actorLabel: actor.actorLabel ?? "giveaway" }, cur);
        }
      }
    }
    await tx.giveaway.update({ where: { id }, data: { status: "DRAWN", drawnAt: now } });
    await writeAudit(tx, { ...actor, action: "giveaway.draw", targetType: "giveaway", targetId: id, details: { entries: all.length, winners: chosen.length } });
    return { winners: await names(chosen), entries: all.length, already: false };
  });
}

/** Draws every open giveaway whose time is up. Called when someone opens the giveaways pages, so no timer is needed. */
export async function drawDue(db: Db, now: Date = new Date()): Promise<number> {
  const due = await db.giveaway.findMany({ where: { status: "OPEN", endsAt: { lte: now } }, select: { id: true }, take: 20 });
  let n = 0;
  for (const g of due) { try { const r = await drawGiveaway(db, g.id, { actorLabel: "auto-draw" }, now); if (!r.already) n++; } catch { /* the next visit tries again */ } }
  return n;
}

export async function cancelGiveaway(db: Db, id: string, actor: Actor): Promise<void> {
  if (!UUID.test(id)) throw new AppError("NOT_FOUND", "That giveaway does not exist");
  await db.$transaction(async (tx) => {
    const r = await tx.giveaway.updateMany({ where: { id, status: "OPEN" }, data: { status: "CANCELLED" } });
    if (r.count !== 1) throw new AppError("INVALID_STATE", "Only an open giveaway can be cancelled");
    await writeAudit(tx, { ...actor, action: "giveaway.cancel", targetType: "giveaway", targetId: id });
  });
}

export async function deleteGiveaway(db: Db, id: string, actor: Actor): Promise<void> {
  if (!UUID.test(id)) throw new AppError("NOT_FOUND", "That giveaway does not exist");
  await db.$transaction(async (tx) => {
    const g = await tx.giveaway.findUnique({ where: { id } });
    if (!g) throw new AppError("NOT_FOUND", "That giveaway does not exist");
    if (g.status === "OPEN") throw new AppError("INVALID_STATE", "Cancel or draw it first");
    await tx.giveaway.delete({ where: { id } });
    await writeAudit(tx, { ...actor, action: "giveaway.delete", targetType: "giveaway", targetId: id, details: { title: g.title } });
  });
}

export async function listGiveaways(db: Db, take = 50) {
  const rows = await db.giveaway.findMany({
    orderBy: [{ status: "asc" }, { endsAt: "desc" }], take: Math.min(take, 200),
    include: { event: { select: { tokenName: true } }, _count: { select: { entries: true } }, entries: { where: { won: true }, select: { account: { select: { username: true } } } } },
  });
  return rows.map((g) => ({ ...g, entryCount: g._count.entries, winnerNames: g.entries.map((e) => e.account.username) }));
}
