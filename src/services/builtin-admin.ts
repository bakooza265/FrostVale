import { randomBytes } from "node:crypto";
import type { Db } from "../lib/db.ts";
import { writeAudit, type AuditEntry } from "../lib/audit.ts";
import { AppError } from "../lib/errors.ts";
import { getSetting, setSetting } from "./settings.ts";
import { createStaffAccount } from "./staff-accounts.ts";

/**
 * The built-in admin: a fresh install gets one admin account ("admin") with a random password that setup shows once,
 * so you can open the admin panel right away. Admin > Overview has a button that removes it (do that after making your own admin).
 * Once removed it is never made again. It is only made when there is no admin at all.
 */
type Actor = Omit<AuditEntry, "action">;
export const BUILTIN_NAME = "admin";
const K = { id: "builtin_admin.user_id", removed: "builtin_admin.removed" } as const;

export async function builtinAdmin(db: Db): Promise<{ id: string; username: string } | null> {
  const id = await getSetting(db, K.id);
  if (!id) return null;
  const u = await db.user.findUnique({ where: { id }, select: { id: true, minecraftUsername: true } });
  return u ? { id: u.id, username: u.minecraftUsername } : null;
}

/** Makes the built-in admin if the site has no admin yet and it was never removed. Returns the one-time password, or null if nothing was made. */
export async function ensureBuiltinAdmin(db: Db): Promise<{ username: string; password: string } | null> {
  if ((await getSetting(db, K.removed)) === "1") return null;
  if (await builtinAdmin(db)) return null;
  if ((await db.user.count({ where: { role: "ADMIN" } })) > 0) return null;
  if (await db.user.findUnique({ where: { minecraftUsernameLower: BUILTIN_NAME } })) return null;   // the name is taken by someone: do not touch
  const password = randomBytes(15).toString("base64url");                                           // 20 characters
  await createStaffAccount(db, { websiteName: "Built-in admin", playerName: BUILTIN_NAME, password, confirmPassword: password, preGivenRank: "admin", accountType: "OFFLINE" }, { actorLabel: "setup" });
  const u = await db.user.update({ where: { minecraftUsernameLower: BUILTIN_NAME }, data: { status: "ACTIVE" }, select: { id: true } });
  await setSetting(db, K.id, u.id);
  await writeAudit(db, { actorLabel: "setup", action: "builtin_admin.create", targetType: "user", targetId: u.id });
  return { username: BUILTIN_NAME, password };
}

/** Removes the built-in admin. Refused while it is the only admin, so you can never lock yourself out. */
export async function removeBuiltinAdmin(db: Db, actor: Actor): Promise<void> {
  const b = await builtinAdmin(db);
  if (!b) throw new AppError("NOT_FOUND", "There is no built-in admin (it was already removed)");
  const others = await db.user.count({ where: { role: "ADMIN", status: "ACTIVE", id: { not: b.id } } });
  if (others < 1) throw new AppError("INVALID_STATE", "It is your only working admin. Make your own admin first (Admin > Web ranks > Make a tester, staff or admin account), log in with it, then remove this one.");
  await db.$transaction(async (tx) => {
    await tx.session.deleteMany({ where: { userId: b.id } });
    await tx.user.delete({ where: { id: b.id } });
    await setSetting(tx, K.id, "");
    await setSetting(tx, K.removed, "1");
    await writeAudit(tx, { ...actor, action: "builtin_admin.remove", targetType: "user", targetId: b.id });
  });
}
