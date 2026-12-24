import type { Db } from "../lib/db.ts";
import { writeAudit } from "../lib/audit.ts";
import { AppError } from "../lib/errors.ts";
import { MAX_SHOWN_BADGES, STYLES, saveItem, type ItemKind } from "./profile-shop.ts";

type Actor = { actorUserId?: string | null; actorLabel?: string | null };

/**
 * Admin tools for badges and profile effects: give one to a player, remove it, or set exactly which ones a player wears.
 * Items given this way cost nothing (pricePaid 0) and work even when the item is "not for sale".
 */
async function userByName(db: Db, name: string) {
  const n = name.trim();
  if (!n) throw new AppError("VALIDATION", "Type a player name");
  const acct = await db.minecraftAccount.findFirst({ where: { username: { equals: n, mode: "insensitive" }, userId: { not: null } }, select: { userId: true, username: true } });
  if (!acct?.userId) throw new AppError("NOT_FOUND", `${n} has no linked website account`);
  return { userId: acct.userId, username: acct.username };
}
async function itemBySlug(db: Db, slug: string) {
  const it = await db.profileItem.findUnique({ where: { slug: slug.trim().toLowerCase() } });
  if (!it) throw new AppError("NOT_FOUND", `No item with the id "${slug.trim().slice(0, 40)}"`);
  return it;
}

export async function giveItem(db: Db, p: { player: string; slug: string; equip: boolean }, actor: Actor): Promise<{ username: string; itemName: string; already: boolean }> {
  const u = await userByName(db, p.player);
  return db.$transaction(async (tx) => {
    const it = await itemBySlug(tx as unknown as Db, p.slug);
    const have = await tx.userProfileItem.findUnique({ where: { userId_itemId: { userId: u.userId, itemId: it.id } } });
    if (!have) await tx.userProfileItem.create({ data: { userId: u.userId, itemId: it.id, pricePaid: 0, equipped: false } });
    if (p.equip) await equipTx(tx as unknown as Db, u.userId, it.id, it.kind as ItemKind);
    await writeAudit(tx, { ...actor, action: "profileitem.give", targetType: "profile_item", targetId: it.id, details: { slug: it.slug, player: u.username, equip: p.equip } });
    return { username: u.username, itemName: it.name, already: !!have };
  });
}

export async function removeItem(db: Db, p: { player: string; slug: string }, actor: Actor): Promise<{ username: string; itemName: string }> {
  const u = await userByName(db, p.player);
  return db.$transaction(async (tx) => {
    const it = await itemBySlug(tx as unknown as Db, p.slug);
    const r = await tx.userProfileItem.deleteMany({ where: { userId: u.userId, itemId: it.id } });
    if (r.count === 0) throw new AppError("NOT_FOUND", `${u.username} does not have ${it.name}`);
    await writeAudit(tx, { ...actor, action: "profileitem.remove", targetType: "profile_item", targetId: it.id, details: { slug: it.slug, player: u.username } });
    return { username: u.username, itemName: it.name };
  });
}

/** Puts the item on (and takes the previous one of the same kind off; up to 6 badges). */
async function equipTx(tx: Db, userId: string, itemId: string, kind: ItemKind) {
  if (kind === "BADGE") {
    const shown = await tx.userProfileItem.count({ where: { userId, equipped: true, item: { kind: "BADGE" }, NOT: { itemId } } });
    if (shown >= MAX_SHOWN_BADGES) throw new AppError("INVALID_STATE", `That player already wears ${MAX_SHOWN_BADGES} badges. Use "set badges" to choose the exact list.`);
  } else {
    await tx.userProfileItem.updateMany({ where: { userId, equipped: true, item: { kind }, NOT: { itemId } }, data: { equipped: false } });
  }
  await tx.userProfileItem.update({ where: { userId_itemId: { userId, itemId } }, data: { equipped: true } });
}

/** The exact badges a player wears (in the order given, at most 6). Missing ones are given for free; every other badge is taken off (not removed). */
export async function setBadges(db: Db, p: { player: string; slugs: string[] }, actor: Actor): Promise<{ username: string; shown: string[] }> {
  const slugs = [...new Set(p.slugs.map((x) => x.trim().toLowerCase()).filter(Boolean))];
  if (slugs.length > MAX_SHOWN_BADGES) throw new AppError("VALIDATION", `At most ${MAX_SHOWN_BADGES} badges`);
  const u = await userByName(db, p.player);
  return db.$transaction(async (tx) => {
    const items = [];
    for (const s of slugs) {
      const it = await itemBySlug(tx as unknown as Db, s);
      if (it.kind !== "BADGE") throw new AppError("VALIDATION", `${it.name} is not a badge`);
      items.push(it);
    }
    await tx.userProfileItem.updateMany({ where: { userId: u.userId, equipped: true, item: { kind: "BADGE" } }, data: { equipped: false } });
    const base = Date.now() - items.length * 1000;   // boughtAt decides the order they are shown in
    for (const [i, it] of items.entries()) {
      const have = await tx.userProfileItem.findUnique({ where: { userId_itemId: { userId: u.userId, itemId: it.id } } });
      if (have) await tx.userProfileItem.update({ where: { userId_itemId: { userId: u.userId, itemId: it.id } }, data: { equipped: true, boughtAt: new Date(base + i * 1000) } });
      else await tx.userProfileItem.create({ data: { userId: u.userId, itemId: it.id, pricePaid: 0, equipped: true, boughtAt: new Date(base + i * 1000) } });
    }
    await writeAudit(tx, { ...actor, action: "profileitem.set_badges", details: { player: u.username, slugs } });
    return { username: u.username, shown: items.map((i) => i.name) };
  });
}

/** Everything one player owns, for the admin screen. */
export async function itemsOfPlayer(db: Db, player: string): Promise<{ username: string; items: { slug: string; name: string; kind: string; equipped: boolean; pricePaid: number }[] }> {
  const u = await userByName(db, player);
  const rows = await db.userProfileItem.findMany({ where: { userId: u.userId }, include: { item: true }, orderBy: { boughtAt: "asc" } });
  return { username: u.username, items: rows.map((r) => ({ slug: r.item.slug, name: r.item.name, kind: r.item.kind, equipped: r.equipped, pricePaid: r.pricePaid })) };
}

// ------------------------------------------------------------------------------------------------ premade
/** Staff and special badges. Installed switched OFF with price 0: nobody can buy them, an admin gives them out. */
export const PREMADE_BADGES: { slug: string; name: string; icon: string; color: string; description: string }[] = [
  { slug: "staff-owner", name: "Owner", icon: "👑", color: "#f59e0b", description: "Owns the server" },
  { slug: "staff-admin", name: "Admin", icon: "🛡️", color: "#ef4444", description: "Server admin" },
  { slug: "staff-mod", name: "Moderator", icon: "🔨", color: "#3b82f6", description: "Keeps the server safe" },
  { slug: "staff-helper", name: "Helper", icon: "💬", color: "#22c55e", description: "Here to help" },
  { slug: "staff-builder", name: "Builder", icon: "🧱", color: "#a16207", description: "Builds the worlds" },
  { slug: "staff-dev", name: "Developer", icon: "💻", color: "#8b5cf6", description: "Writes the plugins" },
  { slug: "staff-designer", name: "Designer", icon: "🎨", color: "#ec4899", description: "Makes it look good" },
  { slug: "staff-trial", name: "Trial staff", icon: "⏳", color: "#94a3b8", description: "On trial" },
  { slug: "special-founder", name: "Founder", icon: "🌟", color: "#facc15", description: "There from the start" },
  { slug: "special-supporter", name: "Supporter", icon: "💖", color: "#f43f5e", description: "Supports the server" },
  { slug: "special-verified", name: "Verified", icon: "✅", color: "#10b981", description: "Verified member" },
  { slug: "special-winner", name: "Event winner", icon: "🏆", color: "#fbbf24", description: "Won an event" },
  { slug: "special-bughunter", name: "Bug hunter", icon: "🐞", color: "#14b8a6", description: "Found and reported a bug" },
  { slug: "special-earlybird", name: "Early bird", icon: "🐣", color: "#fde047", description: "Joined in the first days" },
  { slug: "special-newyear-2027", name: "New Year 2027", icon: "🎆", color: "#f97316", description: "Was here for the new year" },
  { slug: "special-og", name: "OG", icon: "🔥", color: "#f97316", description: "A long-time player" },
];

/** Adds the premade badges, and one not-for-sale item for every effect, unless they already exist (existing ones are never changed). */
export async function installPremadeProfileItems(db: Db, actor: Actor): Promise<{ added: number }> {
  let added = 0;
  const has = async (slug: string) => !!(await db.profileItem.findUnique({ where: { slug }, select: { id: true } }));
  for (const [i, b] of PREMADE_BADGES.entries()) {
    if (await has(b.slug)) continue;
    await saveItem(db, { slug: b.slug, kind: "BADGE", name: b.name, description: b.description, icon: b.icon, color: b.color, style: "", price: 0, enabled: false, sortOrder: 900 + i }, actor);
    added++;
  }
  for (const kind of ["NAME", "BANNER", "FRAME"] as const) {
    for (const [i, style] of STYLES[kind].entries()) {
      const slug = `${kind.toLowerCase()}-${style}`;
      if (await has(slug)) continue;
      const label = style[0]!.toUpperCase() + style.slice(1);
      await saveItem(db, { slug, kind, name: `${label} ${kind === "NAME" ? "name" : kind === "BANNER" ? "banner" : "frame"}`, description: `The ${style} look`, icon: "", color: "", style, price: 100, enabled: false, sortOrder: 800 + i }, actor);
      added++;
    }
  }
  return { added };
}
