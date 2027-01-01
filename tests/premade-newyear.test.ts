import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "./helpers/db.ts";
import { importShopPack, parseShopPack } from "../src/services/shop-pack.ts";
import { PREMADE_SHOP_PACKS } from "../src/services/premade-shop.ts";
import { getAntiInspect, saveAntiInspect } from "../src/services/anti-inspect.ts";
import { ALL_THEMES, ANIMATED_THEMES, STATIC_THEMES, THEME_COLORS } from "../src/services/appearance.ts";
import { contrast } from "../src/services/themes.ts";

let t: TestDb;
beforeAll(async () => { t = await createTestDb(); await t.prisma.product.deleteMany({}); await t.prisma.category.deleteMany({}); });
afterAll(async () => { await t.close(); });
const actor = { actorLabel: "web:Boss" };

describe("premade shop packs", () => {
  it("every premade pack is valid, has items, and starts switched off", () => {
    expect(PREMADE_SHOP_PACKS.length).toBeGreaterThanOrEqual(8);
    for (const p of PREMADE_SHOP_PACKS) {
      const parsed = parseShopPack(JSON.stringify(p.pack));
      expect(parsed.categories.length, p.id).toBeGreaterThan(0);
      for (const c of parsed.categories) { expect(c.enabled, p.id).toBe(false); for (const i of c.items) expect(i.enabled, `${p.id} ${i.name}`).toBe(false); }
    }
  });
  it("importing them puts nothing on sale, and repeating changes nothing", async () => {
    for (const p of PREMADE_SHOP_PACKS) await importShopPack(t.prisma, JSON.stringify(p.pack), actor, false, true);
    const before = await t.prisma.product.count();
    expect(before).toBeGreaterThan(25);
    expect(await t.prisma.product.count({ where: { enabled: true } })).toBe(0);
    expect(await t.prisma.category.count({ where: { enabled: true } })).toBe(0);
    for (const p of PREMADE_SHOP_PACKS) await importShopPack(t.prisma, JSON.stringify(p.pack), actor, false, true);
    expect(await t.prisma.product.count()).toBe(before);
  });
});

describe("new year themes and anti inspect", () => {
  it("newyear is still, newyear-fireworks is animated, both readable, both have CSS", async () => {
    expect(STATIC_THEMES).toContain("newyear"); expect(ANIMATED_THEMES).toContain("newyear-fireworks"); expect(ANIMATED_THEMES).toContain("newyear-confetti");
    const css = (await import("node:fs")).readFileSync(new URL("../src/app/globals.css", import.meta.url), "utf8");
    for (const n of ["newyear", "newyear-fireworks", "newyear-confetti"]) {
      expect(ALL_THEMES).toContain(n); expect(css).toContain(`[data-theme="${n}"]`);
      expect(contrast(THEME_COLORS[n]!.text, THEME_COLORS[n]!.bg)).toBeGreaterThan(7);
    }
  });
  it("anti inspect is off by default and can be switched", async () => {
    expect(await getAntiInspect(t.prisma)).toBe(false);
    await saveAntiInspect(t.prisma, true, actor);
    expect(await getAntiInspect(t.prisma)).toBe(true);
    await saveAntiInspect(t.prisma, false, actor);
    expect(await getAntiInspect(t.prisma)).toBe(false);
  });
});

describe("cat themes", () => {
  it("each cat theme has a still and an animated version, readable, with CSS", async () => {
    const css = (await import("node:fs")).readFileSync(new URL("../src/app/globals.css", import.meta.url), "utf8");
    for (const [still, anim] of [["tabby", "tabby-paws"], ["midnight-cat", "midnight-cat-eyes"]] as const) {
      expect(STATIC_THEMES).toContain(still); expect(ANIMATED_THEMES).toContain(anim);
      for (const n of [still, anim]) { expect(css).toContain(`[data-theme="${n}"]`); expect(contrast(THEME_COLORS[n]!.text, THEME_COLORS[n]!.bg)).toBeGreaterThan(7); }
    }
  });
});
