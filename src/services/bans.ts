import type { Db, DbOrTx } from "../lib/db.ts";
import { writeAudit } from "../lib/audit.ts";
import { AppError } from "../lib/errors.ts";
import { checkRich } from "../lib/rich-limit.ts";
import { isValidMcUsername } from "./accounts.ts";

type Actor = { actorUserId?: string | null; actorLabel?: string | null };
const clean = (v: string) => v.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").trim();
/** A ban reason may use MiniMessage (<red>, <bold>, <gradient:...>) and several lines (a real new line, or <newline>). */
const cleanReason = (v: string) => v.replace(/\r\n?/g, "\n").replace(/\n{3,}/g, "\n\n").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").trim();
export const MAX_BAN_MINUTES = 60 * 24 * 365 * 10;

/** The ban that applies to this name right now, or null. Bans are by name so they survive deleting the account. */
export async function activeBan(db: DbOrTx, usernameLower: string, now: Date = new Date()) {
  return db.siteBan.findFirst({
    where: { usernameLower: usernameLower.toLowerCase(), revokedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
    orderBy: { createdAt: "desc" },
  });
}

export function banMessage(b: { reason: string | null; expiresAt: Date | null }): string {
  const until = b.expiresAt ? `until ${b.expiresAt.toISOString().slice(0, 16).replace("T", " ")} UTC` : "permanently";
  return `This account is banned ${until}.${b.reason ? `${b.reason.includes("\n") || /<(newline|br)>/i.test(b.reason) ? "\nReason:\n" : " Reason: "}${b.reason}` : ""}`;
}

/** Bans a name. minutes = null means forever. Signs the person out everywhere right away. */
export async function banPlayer(db: Db, p: { username: string; reason?: string; minutes?: number | null }, actor: Actor, now: Date = new Date()) {
  const name = p.username.trim();
  if (!isValidMcUsername(name)) throw new AppError("VALIDATION", "That is not a valid Minecraft name");
  const minutes = p.minutes ?? null;
  if (minutes !== null && (!Number.isInteger(minutes) || minutes < 1 || minutes > MAX_BAN_MINUTES)) throw new AppError("VALIDATION", "Duration: a whole number of minutes, or empty for a permanent ban");
  const reason = cleanReason(p.reason ?? "") || null;
  if (reason) checkRich(reason.replace(/<(newline|br)>/gi, ""), "The reason", { max: 300 });
  const lower = name.toLowerCase();
  return db.$transaction(async (tx) => {
    const user = await tx.user.findUnique({ where: { minecraftUsernameLower: lower } });
    if (user?.role === "ADMIN") throw new AppError("FORBIDDEN", "Admins cannot be banned. Remove the admin role first.");
    await tx.siteBan.updateMany({ where: { usernameLower: lower, revokedAt: null }, data: { revokedAt: now } });
    const ban = await tx.siteBan.create({ data: { usernameLower: lower, username: user?.minecraftUsername ?? name, reason, expiresAt: minutes ? new Date(now.getTime() + minutes * 60_000) : null, createdBy: actor.actorLabel ?? null, createdAt: now } });
    if (user) await tx.session.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: now } });
    await writeAudit(tx, { ...actor, action: "ban.create", targetType: "site_ban", targetId: ban.id, details: { username: lower, minutes, reason } });
    return ban;
  });
}

export async function unbanPlayer(db: Db, username: string, actor: Actor, now: Date = new Date()): Promise<number> {
  const lower = username.trim().toLowerCase();
  return db.$transaction(async (tx) => {
    const r = await tx.siteBan.updateMany({ where: { usernameLower: lower, revokedAt: null }, data: { revokedAt: now } });
    if (r.count === 0) throw new AppError("NOT_FOUND", "That name is not banned");
    await writeAudit(tx, { ...actor, action: "ban.revoke", targetType: "site_ban", details: { username: lower } });
    return r.count;
  });
}

export async function listBans(db: Db, now: Date = new Date(), take = 100) {
  const rows = await db.siteBan.findMany({ orderBy: { createdAt: "desc" }, take });
  return rows.map((b) => ({ ...b, active: b.revokedAt === null && (b.expiresAt === null || b.expiresAt > now) }));
}
