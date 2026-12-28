import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "./helpers/db.ts";
import { PREMADE_BADGES, giveItem, installPremadeProfileItems, itemsOfPlayer, removeItem, setBadges } from "../src/services/profile-admin.ts";
import { listShop, lookOf, STYLES } from "../src/services/profile-shop.ts";

let t: TestDb;
let userId = "";
beforeAll(async () => {
  t = await createTestDb();
  const u = await t.prisma.user.create({ data: { displayName: "Steve", minecraftUsername: "Steve", minecraftUsernameLower: "steve", accountType: "PREMIUM", passwordHash: "x", status: "ACTIVE" } });
  userId = u.id;
  await t.prisma.minecraftAccount.create({ data: { mcUuid: "11111111-1111-1111-1111-111111111111", username: "Steve", userId } });
});
afterAll(async () => { await t.close(); });
const actor = { actorLabel: "web:Boss" };

describe("badge admin tools", () => {
  it("premade items install not-for-sale and never overwrite", async () => {
    const r = await installPremadeProfileItems(t.prisma, actor);
    expect(r.added).toBeGreaterThanOrEqual(PREMADE_BADGES.length + 10);
    expect(await t.prisma.profileItem.count({ where: { slug: { in: PREMADE_BADGES.map((b) => b.slug) }, enabled: true } })).toBe(0);
    expect((await installPremadeProfileItems(t.prisma, actor)).added).toBe(0);
    for (const s of STYLES.NAME) expect(await t.prisma.profileItem.findUnique({ where: { slug: `name-${s}` } }), s).toBeTruthy();
  });
  it("give works for a not-for-sale badge, is free, can equip, and is safe to repeat", async () => {
    const g = await giveItem(t.prisma, { player: "steve", slug: "staff-mod", equip: true }, actor);
    expect(g).toMatchObject({ username: "Steve", already: false });
    expect((await giveItem(t.prisma, { player: "STEVE", slug: "staff-mod", equip: true }, actor)).already).toBe(true);
    expect((await lookOf(t.prisma, userId)).badges.map((b) => b.slug)).toEqual(["staff-mod"]);
    expect((await listShop(t.prisma, userId)).find((i) => i.slug === "staff-mod")).toMatchObject({ owned: true, equipped: true });
    expect((await itemsOfPlayer(t.prisma, "Steve")).items[0]).toMatchObject({ pricePaid: 0 });
  });
  it("set replaces the worn badges (max 6, only badges), remove takes one away", async () => {
    const s = await setBadges(t.prisma, { player: "Steve", slugs: ["special-founder", "staff-dev"] }, actor);
    expect(s.shown).toEqual(["Founder", "Developer"]);
    expect((await lookOf(t.prisma, userId)).badges.map((b) => b.slug)).toEqual(["special-founder", "staff-dev"]);
    await expect(setBadges(t.prisma, { player: "Steve", slugs: ["name-glow"] }, actor)).rejects.toThrow(/not a badge/);
    await expect(setBadges(t.prisma, { player: "Steve", slugs: PREMADE_BADGES.slice(0, 7).map((b) => b.slug) }, actor)).rejects.toThrow(/At most 6/);
    await removeItem(t.prisma, { player: "Steve", slug: "special-founder" }, actor);
    expect((await lookOf(t.prisma, userId)).badges.map((b) => b.slug)).toEqual(["staff-dev"]);
    await expect(removeItem(t.prisma, { player: "Steve", slug: "special-founder" }, actor)).rejects.toThrow(/does not have/);
    await expect(giveItem(t.prisma, { player: "Nobody", slug: "staff-mod", equip: false }, actor)).rejects.toThrow(/no linked/);
  });
  it("every effect has CSS", async () => {
    const css = (await import("node:fs")).readFileSync(new URL("../src/app/globals.css", import.meta.url), "utf8");
    for (const s of STYLES.NAME) expect(css).toContain(`.pe-name-${s}`);
    for (const s of STYLES.BANNER) expect(css).toContain(`.pe-banner-${s}`);
    for (const s of STYLES.FRAME) expect(css).toContain(`.pe-frame-${s}`);
  });
});
