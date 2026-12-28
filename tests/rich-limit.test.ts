import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "./helpers/db.ts";
import { checkRich } from "../src/lib/rich-limit.ts";
import { visibleLength } from "../src/lib/minimessage.ts";
import { saveProduct, saveCategory } from "../src/services/catalog-admin.ts";
import { saveAnnouncement } from "../src/services/news.ts";
import { readGeneral, saveGeneral, GENERAL_DEFAULTS } from "../src/services/site-config.ts";

let t: TestDb;
beforeAll(async () => { t = await createTestDb(); });
afterAll(async () => { await t.close(); });
const actor = { actorLabel: "web:Boss" };
const tags = (n: number, text = "x") => `<gradient:#ff0000:#00ff00:#0000ff>${"<bold>".repeat(2)}${text.repeat(n)}${"</bold>".repeat(2)}</gradient>&#ff8800&c`;

describe("colour codes do not count toward message limits", () => {
  it("visibleLength ignores MiniMessage, hex and &-codes", () => {
    expect(visibleLength("<red>Hi</red> &#ff8800there &c!")).toBe("Hi there !".length);
    expect(visibleLength(tags(10))).toBe(10);
  });
  it("checkRich allows exactly the visible limit with any number of normal tags, and refuses one more", () => {
    expect(() => checkRich(tags(64), "Name", { max: 64 })).not.toThrow();
    expect(() => checkRich(tags(65), "Name", { max: 64 })).toThrow(/at most 64/);
    expect(() => checkRich("<red></red>", "Name", { max: 64, min: 1 })).toThrow(/filled in/);
    expect(() => checkRich("<red>".repeat(600) + "x", "Name", { max: 64 })).toThrow(/too many colour codes/);
  });
  it("shop names, descriptions and announcements store the full text (columns are wide enough)", async () => {
    const catId = await saveCategory(t.prisma, { name: tags(64), description: tags(255) }, actor);
    const cat = await t.prisma.category.findFirstOrThrow({ where: { name: tags(64) } });
    expect(cat.description).toBe(tags(255));
    const pid = await saveProduct(t.prisma, { categoryId: typeof catId === "string" ? catId : cat.id, name: tags(64), description: tags(2000), price: 5, type: "ITEM", commands: "give {player} stone 1" } as never, actor);
    const p = await t.prisma.product.findFirstOrThrow({ where: { name: tags(64) } });
    expect(pid).toBeTruthy();
    expect(p.description.length).toBeGreaterThan(2000);
    const a = await saveAnnouncement(t.prisma, { text: tags(300), style: "INFO", active: true }, actor);
    expect(a).toBeTruthy();
    expect((await t.prisma.announcement.findFirstOrThrow({ where: { text: tags(300) } })).text).toBe(tags(300));
  });
  it("site messages count visible characters too", async () => {
    const g = await saveGeneral(t.prisma, { ...GENERAL_DEFAULTS, maintenance: true, maintenanceMessage: tags(300) }, actor);
    expect(readGeneral(JSON.stringify(g)).maintenanceMessage).toBe(tags(300));
    await expect(saveGeneral(t.prisma, { ...GENERAL_DEFAULTS, maintenanceMessage: tags(301) }, actor)).rejects.toThrow(/at most 300/);
  });
});
