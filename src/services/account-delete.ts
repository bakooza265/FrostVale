import type { Db } from "../lib/db.ts";
import { writeAudit } from "../lib/audit.ts";
import { AppError } from "../lib/errors.ts";
import { consume } from "../lib/rate-limit.ts";
import { verifyPassword } from "../lib/password.ts";
import { generateLinkCode, getLinkCodePrefix, hashLinkCode, LINK_CODE_TTL_MS } from "./link-codes.ts";

/**
 * Deleting your own website account needs two things: your password and a confirmation typed in the game with the linked
 * Minecraft account (`/confirmt <code>`). Accounts that never linked a Minecraft name have nothing to confirm in-game.
 */
export type DeleteStatus = "NONE" | "WAITING_FOR_GAME" | "CONFIRMED";

export async function requestAccountDeletion(db: Db, userId: string, password: string, now: Date = new Date()): Promise<{ code: string | null; expiresAt: Date; needsGame: boolean }> {
  await consume(db, `delete:user:${userId}`, 5, 3600, now);
  const user = await db.user.findUnique({ where: { id: userId }, include: { minecraftAccount: true } });
  if (!user) throw new AppError("NOT_FOUND", "Account not found");
  if (!(await verifyPassword(user.passwordHash, String(password ?? "").slice(0, 256)))) throw new AppError("UNAUTHORIZED", "Wrong password");
  if (user.role === "ADMIN" && (await db.user.count({ where: { role: "ADMIN", status: "ACTIVE" } })) <= 1) throw new AppError("FORBIDDEN", "You are the only admin. Make another admin first.");
  const expiresAt = new Date(now.getTime() + LINK_CODE_TTL_MS);
  if (!user.minecraftAccount) return { code: null, expiresAt, needsGame: false };
  const prefix = await getLinkCodePrefix(db);
  const code = generateLinkCode(prefix);
  await db.$transaction(async (tx) => {
    await tx.linkCode.deleteMany({ where: { userId, purpose: "DELETE" } });
    await tx.linkCode.create({ data: { userId, purpose: "DELETE", codeHash: hashLinkCode(code, prefix), expiresAt, createdAt: now } });
  });
  return { code, expiresAt, needsGame: true };
}

export async function deleteStatus(db: Db, userId: string, now: Date = new Date()): Promise<DeleteStatus> {
  const row = await db.linkCode.findFirst({ where: { userId, purpose: "DELETE", expiresAt: { gt: now } } });
  return !row ? "NONE" : row.consumedAt ? "CONFIRMED" : "WAITING_FOR_GAME";
}

export async function finishAccountDeletion(db: Db, userId: string, password: string, typedName: string, now: Date = new Date()): Promise<void> {
  await consume(db, `deletedone:user:${userId}`, 10, 3600, now);
  const user = await db.user.findUnique({ where: { id: userId }, include: { minecraftAccount: true } });
  if (!user) throw new AppError("NOT_FOUND", "Account not found");
  if (!(await verifyPassword(user.passwordHash, String(password ?? "").slice(0, 256)))) throw new AppError("UNAUTHORIZED", "Wrong password");
  if (typedName.trim().toLowerCase() !== user.minecraftUsernameLower) throw new AppError("VALIDATION", `Type your Minecraft name (${user.minecraftUsername}) to confirm`);
  if (user.role === "ADMIN" && (await db.user.count({ where: { role: "ADMIN", status: "ACTIVE" } })) <= 1) throw new AppError("FORBIDDEN", "You are the only admin. Make another admin first.");
  await db.$transaction(async (tx) => {
    if (user.minecraftAccount) {
      const ok = await tx.linkCode.findFirst({ where: { userId, purpose: "DELETE", expiresAt: { gt: now }, consumedAt: { not: null } } });
      if (!ok) throw new AppError("INVALID_STATE", "Confirm the deletion in the game first: type /confirmt with your code");
    }
    await writeAudit(tx, { actorUserId: null, actorLabel: "self-delete", action: "account.delete", targetType: "user", targetId: userId, details: { username: user.minecraftUsernameLower } });
    // Tokens and history stay with the Minecraft account (it only loses its website link); the website account, sessions, profile and posts' owner link go.
    await tx.user.delete({ where: { id: userId } });
  });
}
