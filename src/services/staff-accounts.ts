import { randomBytes } from "node:crypto";
import type { Db } from "../lib/db.ts";
import { writeAudit } from "../lib/audit.ts";
import { AppError } from "../lib/errors.ts";
import { hashPassword } from "../lib/password.ts";
import { displayName, displayNameAnyColor, minecraftUsername, password as passwordRule, hasColorCodes } from "../lib/validation.ts";
import { ADMIN_RANK, checkWebRankName } from "./web-ranks.ts";

type Actor = { actorUserId?: string | null; actorLabel?: string | null };

export interface StaffAccountInput {
  websiteName: string;
  /** A Minecraft name, or "*" = nobody yet: the first person to log in is asked for it. */
  playerName: string;
  password: string;
  confirmPassword: string;
  /** Name of a website rank (tester, staff, ...) or "admin". Empty = no rank. */
  preGivenRank?: string;
  accountType?: "PREMIUM" | "OFFLINE";
  allowColors?: boolean;
}
export interface StaffAccountResult { loginName: string; websiteName: string; namePending: boolean; rank: string | null; admin: boolean }

const parse = <T>(schema: { safeParse: (v: unknown) => { success: boolean; data?: T; error?: { issues: { message: string }[] } } }, v: unknown): T => {
  const r = schema.safeParse(v);
  if (!r.success) throw new AppError("VALIDATION", r.error!.issues[0]?.message ?? "Invalid value");
  return r.data as T;
};

/**
 * An admin makes an account for a tester, staff member or admin. The person still proves the Minecraft name in game (/confirmt),
 * so nobody can be handed somebody else's name. With player name "*" no name is chosen yet: the login name is "pending_xxxxxxxx" and the first
 * person who logs in with it is asked for the real Minecraft name.
 */
export async function createStaffAccount(db: Db, input: StaffAccountInput, actor: Actor): Promise<StaffAccountResult> {
  const websiteName = parse<string>(input.allowColors ? displayNameAnyColor : displayName, input.websiteName);
  const pwd = parse<string>(passwordRule, input.password);
  if (input.password !== input.confirmPassword) throw new AppError("VALIDATION", "The two passwords do not match");
  const pending = input.playerName.trim() === "*";
  const mc = pending ? `pending_${randomBytes(4).toString("hex")}` : parse<string>(minecraftUsername, input.playerName);
  if (!pending && pwd.toLowerCase() === mc.toLowerCase()) throw new AppError("VALIDATION", "The password must not be the player name");

  const rankRaw = (input.preGivenRank ?? "").trim().toLowerCase();
  const isAdmin = rankRaw === ADMIN_RANK.name;
  const rankName = rankRaw && !isAdmin ? checkWebRankName(rankRaw) : null;
  const hash = await hashPassword(pwd);

  return db.$transaction(async (tx) => {
    let rankId: string | null = null;
    if (rankName) {
      const r = await tx.webRank.findUnique({ where: { name: rankName }, select: { id: true } });
      if (!r) throw new AppError("NOT_FOUND", `There is no website rank "${rankName}". Make it first under Admin > Web ranks (or use "admin").`);
      rankId = r.id;
    }
    if (await tx.user.findUnique({ where: { minecraftUsernameLower: mc.toLowerCase() } })) throw new AppError("VALIDATION", "That player name is already registered");
    const user = await tx.user.create({
      data: {
        displayName: websiteName, minecraftUsername: mc, minecraftUsernameLower: mc.toLowerCase(),
        accountType: input.accountType ?? "PREMIUM", passwordHash: hash, role: isAdmin ? "ADMIN" : "PLAYER",
        namePending: pending, colorNameOk: !!input.allowColors && hasColorCodes(websiteName),
        linkDeadline: null,   // staff accounts do not expire while waiting for the in-game link
      },
    });
    if (rankId) await tx.userWebRank.create({ data: { userId: user.id, webRankId: rankId, givenBy: actor.actorLabel ?? "admin" } });
    await writeAudit(tx, { ...actor, action: "user.staff_account_create", targetType: "user", targetId: user.id, details: { websiteName, player: pending ? "*" : mc, rank: isAdmin ? "admin" : rankName, colors: user.colorNameOk } });
    return { loginName: mc, websiteName, namePending: pending, rank: isAdmin ? "admin" : rankName, admin: isAdmin };
  });
}

/** First login of a "*" account: the person says which Minecraft name this account is for. Returns nothing; the caller then issues the link code. */
export async function claimPendingName(db: Db, userId: string, input: { minecraftUsername: string; accountType: string }): Promise<void> {
  const name = parse<string>(minecraftUsername, input.minecraftUsername);
  const type = input.accountType === "OFFLINE" ? "OFFLINE" : "PREMIUM";
  await db.$transaction(async (tx) => {
    const u = await tx.user.findUnique({ where: { id: userId } });
    if (!u || !u.namePending) throw new AppError("INVALID_STATE", "This account already has a player name");
    const clash = await tx.user.findUnique({ where: { minecraftUsernameLower: name.toLowerCase() } });
    if (clash && clash.id !== userId) throw new AppError("VALIDATION", "That Minecraft username is already registered");
    await tx.user.update({ where: { id: userId }, data: { minecraftUsername: name, minecraftUsernameLower: name.toLowerCase(), accountType: type, namePending: false } });
    await writeAudit(tx, { actorUserId: userId, action: "user.claim_pending_name", targetType: "user", targetId: userId, details: { player: name } });
  });
}

/** Admin: allow (or forbid) colour codes in one person's display name. */
export async function setColorName(db: Db, p: { player: string; on: boolean }, actor: Actor): Promise<string> {
  const acct = await db.minecraftAccount.findFirst({ where: { username: { equals: p.player.trim(), mode: "insensitive" }, userId: { not: null } }, select: { userId: true, username: true } });
  const user = acct?.userId ? await db.user.findUnique({ where: { id: acct.userId } }) : await db.user.findUnique({ where: { minecraftUsernameLower: p.player.trim().toLowerCase() } });
  if (!user) throw new AppError("NOT_FOUND", `No account for "${p.player.trim().slice(0, 20)}"`);
  await db.$transaction(async (tx) => {
    await tx.user.update({ where: { id: user.id }, data: { colorNameOk: p.on } });
    await writeAudit(tx, { ...actor, action: "user.color_name", targetType: "user", targetId: user.id, details: { on: p.on } });
  });
  return user.minecraftUsername;
}
