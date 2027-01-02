import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "./helpers/db.ts";
import { PASSWORD, ip, makeLinkedUser } from "./helpers/users.ts";
import { login } from "../src/services/auth.ts";
import { banMessage, banPlayer, listBans } from "../src/services/bans.ts";
import { flashUrl, verifyFlash } from "../src/lib/flash.ts";
import { formatPrice, DEFAULT_PRICE_FORMAT } from "../src/lib/price-format.ts";
import { parseMiniMessage } from "../src/lib/minimessage.ts";
import { saveProduct } from "../src/services/catalog-admin.ts";
import { catalog } from "../src/services/queries.ts";

let t: TestDb;
beforeAll(async () => { t = await createTestDb(); process.env.NOVAVAULT_SERVER_SECRET = "x".repeat(32); });
afterAll(async () => { await t.close(); });
const actor = { actorLabel: "test" };

describe("ban reasons with MiniMessage and new lines", () => {
  it("keeps colours and lines, shows them at login and through the banner", async () => {
    const u = await makeLinkedUser(t.prisma);
    const reason = "<red><bold>Griefing</bold></red>\nAppeal on Discord\r\n<gradient:#ff0000:#0000ff>Thanks</gradient>";
    await banPlayer(t.prisma, { username: u.username, reason, minutes: 60 }, actor);
    const b = (await listBans(t.prisma)).find((x) => x.usernameLower === u.username.toLowerCase())!;
    expect(b.reason).toContain("<red>");
    expect(b.reason).toContain("\nAppeal");
    expect(b.reason).not.toContain("\r");
    const err = await login(t.prisma, { username: u.username, password: PASSWORD }, { ip: ip() }).catch((e) => e);
    expect(err.code).toBe("FORBIDDEN");
    expect(err.message).toContain("Reason:\n<red>");
    const url = flashUrl("/login", "e", err.message);
    const q = new URL("http://x" + url).searchParams;
    expect(verifyFlash("e", q.get("e"), q.get("ts"), q.get("sig"))).toBe(err.message);   // new lines survive and stay signed
    const segs = parseMiniMessage(err.message);
    expect(segs.some((s) => s.text.includes("\n"))).toBe(true);
    expect(segs.find((s) => s.text === "Griefing")?.bold).toBe(true);
  });
  it("one-line reasons stay on one line, long ones are refused, html stays text", async () => {
    expect(banMessage({ reason: "cheating", expiresAt: null })).toBe("This account is banned permanently. Reason: cheating");
    const u = await makeLinkedUser(t.prisma);
    await expect(banPlayer(t.prisma, { username: u.username, reason: "x".repeat(400) }, actor)).rejects.toMatchObject({ code: "VALIDATION" });
    const v = await makeLinkedUser(t.prisma);
    await banPlayer(t.prisma, { username: v.username, reason: "<script>alert(1)</script>" }, actor);
    const segs = parseMiniMessage(banMessage({ reason: "<script>alert(1)</script>", expiresAt: null }));
    expect(segs.every((s) => !s.color)).toBe(true);
  });
});

describe("price text per item", () => {
  it("fills {cost} and {currency}, falls back to the default", () => {
    expect(formatPrice("<green>{cost} coins", 12, "tokens")).toBe("<green>12 coins");
    expect(formatPrice("{COST} {Currency}", 5, "Pumpkin Tokens")).toBe("5 Pumpkin Tokens");
    expect(formatPrice(null, 3, "tokens")).toBe("<gold><bold>3 tokens");
    expect(formatPrice("  ", 3, "tokens")).toBe(DEFAULT_PRICE_FORMAT.replace("{cost}", "3").replace("{currency}", "tokens"));
  });
  it("saves it, sends it to the shop/plugin, and checks it", async () => {
    const cat = await t.prisma.category.create({ data: { name: "PF", slug: "pf-" + Date.now() } });
    const base = { categoryId: cat.id, name: "Kit", price: 7, commands: "say hi {player}", iconMaterial: "DIAMOND" };
    const id = await saveProduct(t.prisma, { ...base, priceFormat: "<aqua><bold>{cost} tokens" }, actor);
    const other = await saveProduct(t.prisma, { ...base, name: "Plain" }, actor);
    const items = (await catalog(t.prisma)).flatMap((c) => c.products);
    expect(items.find((p) => p.id === id)!.priceFormat).toBe("<aqua><bold>{cost} tokens");
    expect(items.find((p) => p.id === other)!.priceFormat).toBeNull();
    await expect(saveProduct(t.prisma, { ...base, name: "Bad", priceFormat: "<red>free" }, actor)).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(saveProduct(t.prisma, { ...base, name: "Long", priceFormat: "{cost} " + "a".repeat(80) }, actor)).rejects.toMatchObject({ code: "VALIDATION" });
    await saveProduct(t.prisma, { ...base, id, priceFormat: "" }, actor);
    expect((await catalog(t.prisma)).flatMap((c) => c.products).find((p) => p.id === id)!.priceFormat).toBeNull();
  });
});

describe("pager", () => {
  it("looks like Modrinth: 1 2 … last", async () => {
    const { pageWindow } = await import("../src/lib/pager.ts");
    expect(pageWindow(1, 4106)).toEqual([1, 2, 3, "…", 4106]);
    expect(pageWindow(2, 4106)).toEqual([1, 2, 3, "…", 4106]);
    expect(pageWindow(50, 100)).toEqual([1, "…", 49, 50, 51, "…", 100]);
    expect(pageWindow(100, 100)).toEqual([1, "…", 98, 99, 100]);
    expect(pageWindow(3, 5)).toEqual([1, 2, 3, 4, 5]);
    expect(pageWindow(4, 7)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(pageWindow(1, 1)).toEqual([1]);
    expect(pageWindow(9, 3)).toEqual([1, 2, 3]);
  });
});

describe("shop pack carries the price text", () => {
  it("exports it, and an import brings it back", async () => {
    const { buildShopPack, importShopPack, parseShopPack } = await import("../src/services/shop-pack.ts");
    const cat = await t.prisma.category.create({ data: { name: "PackPF", slug: "packpf-" + Date.now() } });
    await saveProduct(t.prisma, { categoryId: cat.id, name: "Styled", price: 9, commands: "say hi", priceFormat: "<green>{cost} gems" }, actor);
    const pack = await buildShopPack(t.prisma);
    const item = pack.categories.find((c) => c.name === "PackPF")!.items[0]!;
    expect(item.priceFormat).toBe("<green>{cost} gems");
    const text = JSON.stringify({ ...pack, categories: [{ ...pack.categories.find((c) => c.name === "PackPF")!, name: "PackPF copy" }] });
    expect(parseShopPack(text).categories[0]!.items[0]!.priceFormat).toBe("<green>{cost} gems");
    const r = await importShopPack(t.prisma, text, actor);
    expect(r.itemsNew).toBe(1);
    const copy = (await catalog(t.prisma)).flatMap((c) => c.products);   // imported items with commands arrive switched off, so read the table directly
    void copy;
    const row = await t.prisma.product.findFirstOrThrow({ where: { name: "Styled", category: { name: "PackPF copy" } } });
    expect(row.priceFormat).toBe("<green>{cost} gems");
    await expect(importShopPack(t.prisma, JSON.stringify({ ...pack, categories: [{ ...pack.categories[0], items: [{ ...item, priceFormat: "x".repeat(300) }] }] }), actor)).rejects.toMatchObject({ code: "VALIDATION" });
  });
});
