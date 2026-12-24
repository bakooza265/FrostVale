import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "./helpers/db.ts";
import { registerUser } from "../src/services/auth.ts";
import { getDual, requestP2wTokens, saveDualConfig, setDualEnabled, setP2wPolicy } from "../src/services/dual-tokens.ts";
import { getRoutes, notify, saveRoutes, type Outgoing, type Route } from "../src/services/notify.ts";
import { saveCategory, saveProduct } from "../src/services/catalog-admin.ts";
import { adminChangeEventTokens } from "../src/services/events.ts";
import { createPurchase } from "../src/services/purchases.ts";

let t: TestDb;
beforeAll(async () => { t = await createTestDb(); });
afterAll(async () => { await t.close(); });
const actor = { actorLabel: "test" };
const HOOK = "https://discord.com/api/webhooks/123456789012345678/abcdefghijklmnopqrstuvwxyzABCDEF-_12";
const route = (o: Partial<Route>): Route => ({ mode: "off", webhook: "", channelId: "", customUrl: "", customSecret: "", ...o });
const recorder = () => { const sent: Outgoing[] = []; return { sent, send: async (o: Outgoing) => { sent.push(o); return { ok: true, status: 204 }; } }; };

describe("alerts (webhook, bot, custom)", () => {
  it("is off by default and sends nothing", async () => {
    const r = recorder();
    expect(await notify(t.prisma, "p2w_request", { title: "x", fields: {} }, r.send)).toBe(false);
    expect(r.sent).toHaveLength(0);
  });
  it("webhook: posts to the saved link, no mentions possible", async () => {
    await saveRoutes(t.prisma, { p2w_request: route({ mode: "webhook", webhook: HOOK }) }, undefined, actor);
    const r = recorder();
    await notify(t.prisma, "p2w_request", { title: "T", fields: { Player: "@everyone `x`" } }, r.send);
    expect(r.sent[0]!.url).toBe(HOOK);
    const b = JSON.parse(r.sent[0]!.body); expect(b.allowed_mentions).toEqual({ parse: [] }); expect(b.content).not.toContain("@everyone");
  });
  it("bot: needs a token and a channel id, uses the Bot header", async () => {
    await expect(saveRoutes(t.prisma, { p2w_request: route({ mode: "bot", channelId: "98765432109876" }) }, undefined, actor)).rejects.toThrow(/bot token/);
    await saveRoutes(t.prisma, { p2w_request: route({ mode: "bot", channelId: "98765432109876" }) }, "A".repeat(40), actor);
    const r = recorder(); await notify(t.prisma, "p2w_request", { title: "T", fields: {} }, r.send);
    expect(r.sent[0]!.url).toBe("https://discord.com/api/v10/channels/98765432109876/messages");
    expect(r.sent[0]!.headers.authorization).toBe(`Bot ${"A".repeat(40)}`);
  });
  it("custom: signed JSON for any https address; http and bad links refused", async () => {
    await expect(saveRoutes(t.prisma, { p2w_request: route({ mode: "custom", customUrl: "http://example.com/x" }) }, undefined, actor)).rejects.toThrow(/https/);
    await expect(saveRoutes(t.prisma, { p2w_request: route({ mode: "webhook", webhook: "https://evil.example/api/webhooks/1/2" }) }, undefined, actor)).rejects.toThrow(/webhook/);
    await saveRoutes(t.prisma, { p2w_request: route({ mode: "custom", customUrl: "https://example.com/hook", customSecret: "s3cret" }) }, undefined, actor);
    const r = recorder(); await notify(t.prisma, "p2w_request", { title: "T", fields: { A: "b" } }, r.send);
    expect(r.sent[0]!.headers["x-novavault-signature"]).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.parse(r.sent[0]!.body)).toMatchObject({ topic: "p2w_request", fields: { A: "b" } });
  });
  it("the saved bot token is never part of the routes, and a failed delivery throws", async () => {
    expect(JSON.stringify(await getRoutes(t.prisma))).not.toContain("AAAA");
    await expect(notify(t.prisma, "p2w_request", { title: "T", fields: {} }, async () => ({ ok: false, status: 500 }))).rejects.toThrow(/refused/);
  });
});

describe("two token kinds", () => {
  it("off by default (old way); switching on makes the p2w currency, off hides it, nothing lost", async () => {
    expect((await getDual(t.prisma)).enabled).toBe(false);
    await setDualEnabled(t.prisma, true, actor);
    const ev = await t.prisma.shopEvent.findUniqueOrThrow({ where: { slug: "p2w" } });
    expect(ev.enabled).toBe(true); expect(ev.endsAt.getFullYear()).toBe(2100);
    await saveDualConfig(t.prisma, { tokenName: "Gold Coins" }, actor);
    expect((await t.prisma.shopEvent.findUniqueOrThrow({ where: { slug: "p2w" } })).tokenName).toBe("Gold Coins");
    await setDualEnabled(t.prisma, false, actor);
    expect((await t.prisma.shopEvent.findUniqueOrThrow({ where: { slug: "p2w" } })).enabled).toBe(false);
    await setDualEnabled(t.prisma, true, actor);
  });
  it("owner rule: cosmetics only by default, can be changed later", async () => {
    const d = await getDual(t.prisma); expect(d.policyAsked).toBe(false); expect(d.p2wAllowed).toBe(false);
    const cat = await saveCategory(t.prisma, { slug: "p2w-shop", name: "P2W", sortOrder: 0, enabled: true } as never, actor);
    const base = { categoryId: cat, price: 5, type: "ITEM", commands: "say hi {player}", eventSlug: "p2w", name: "Thing" };
    await expect(saveProduct(t.prisma, { ...base } as never, actor)).rejects.toThrow(/cosmetic/);
    const okId = await saveProduct(t.prisma, { ...base, name: "Hat", cosmeticOnly: true } as never, actor);
    await setP2wPolicy(t.prisma, true, actor);
    expect((await getDual(t.prisma))).toMatchObject({ p2wAllowed: true, policyAsked: true });
    const adv = await saveProduct(t.prisma, { ...base, name: "Sword" } as never, actor);
    // buying works while allowed
    const u = await registerUser(t.prisma, { displayName: "Buyer", minecraftUsername: "BuyerOne", accountType: "PREMIUM", password: "A-long-secret-pass-1", confirmPassword: "A-long-secret-pass-1" }, { ip: "8.8.8.8" });
    const acct = await t.prisma.minecraftAccount.create({ data: { mcUuid: "33333333-3333-3333-3333-333333333333", username: "BuyerOne", userId: u.user.id } });
    await adminChangeEventTokens(t.prisma, { mcAccountId: acct.id, slug: "p2w", amount: 50, key: "p2w-test-give-1" }, actor);
    const buy = (id: string, key: string) => createPurchase(t.prisma, { mcAccountId: acct.id, productId: id, source: "WEB", idempotencyKey: key } as never);
    await expect(buy(String(adv), "p2w-buy-sword-1")).resolves.toBeTruthy();
    // owner changes their mind: the advantage item stops selling, the cosmetic one still does
    await setP2wPolicy(t.prisma, false, actor);
    await expect(buy(String(adv), "p2w-buy-sword-2")).rejects.toThrow(/not on sale/);
    await expect(buy(String(okId), "p2w-buy-hat-0001")).resolves.toBeTruthy();
  });
  it("a request needs the feature on and alerts set up, is limited, and sends the alert", async () => {
    const acct = await t.prisma.minecraftAccount.findFirstOrThrow({ where: { username: "BuyerOne" } });
    const p = { userId: acct.userId!, mcAccountId: acct.id, username: "BuyerOne", amount: 100, note: "paypal id 42" };
    await saveRoutes(t.prisma, { p2w_request: route({ mode: "off" }) }, undefined, actor);
    await expect(requestP2wTokens(t.prisma, p)).rejects.toThrow(/not set up/);
    await saveRoutes(t.prisma, { p2w_request: route({ mode: "webhook", webhook: HOOK }) }, undefined, actor);
    const r = recorder();
    await requestP2wTokens(t.prisma, p, r.send);
    expect(JSON.parse(r.sent[0]!.body).content).toContain("BuyerOne");
    await expect(requestP2wTokens(t.prisma, { ...p, amount: 0 }, r.send)).rejects.toThrow(/Amount/);
    await requestP2wTokens(t.prisma, p, r.send); await requestP2wTokens(t.prisma, p, r.send);
    await expect(requestP2wTokens(t.prisma, p, r.send)).rejects.toThrow(/Too many/);
    await saveDualConfig(t.prisma, { tokenName: "Gold Coins", perHour: 5, maxAmount: 50 }, actor);
    await expect(requestP2wTokens(t.prisma, { ...p, userId: acct.userId!, amount: 51 }, r.send)).rejects.toThrow(/1 to 50/);
    await expect(saveDualConfig(t.prisma, { tokenName: "x", perHour: 0 }, actor)).rejects.toThrow(/1 to 20/);
    await setDualEnabled(t.prisma, false, actor);
    await expect(requestP2wTokens(t.prisma, { ...p, userId: "00000000-0000-0000-0000-000000000000" }, r.send)).rejects.toThrow(/not switched on/);
  });
});

describe("several token kinds and events at once", () => {
  it("p2w-* ids are extra pay-to-win kinds; they run next to normal events; requests name the kind", async () => {
    const { isP2wSlug } = await import("../src/services/dual-tokens.ts");
    const { saveEvent } = await import("../src/services/events.ts");
    expect(["p2w", "p2w-vip", "p2wx", "halloween"].map(isP2wSlug)).toEqual([true, true, false, false]);
    await setDualEnabled(t.prisma, true, actor);
    const now = Date.now();
    const win = { startsAt: new Date(now - 86_400_000), endsAt: new Date(now + 86_400_000 * 30) };
    await saveEvent(t.prisma, { slug: "p2w-vip", name: "VIP", tokenName: "VIP Coins", ...win }, actor, { create: true });
    await saveEvent(t.prisma, { slug: "halloween", name: "Halloween", tokenName: "Pumpkins", ...win }, actor, { create: true });
    await saveEvent(t.prisma, { slug: "easter", name: "Easter", tokenName: "Eggs", ...win }, actor, { create: true });
    const cat = await saveCategory(t.prisma, { slug: "multi", name: "Multi", sortOrder: 0, enabled: true } as never, actor);
    await setP2wPolicy(t.prisma, false, actor);
    const mk = (eventSlug: string, name: string, cosmeticOnly = false) => saveProduct(t.prisma, { categoryId: cat, price: 1, type: "ITEM", commands: "say hi {player}", eventSlug, name, cosmeticOnly } as never, actor);
    await expect(mk("p2w-vip", "Sword")).rejects.toThrow(/cosmetic/);
    await mk("p2w-vip", "VIP Hat", true); await mk("halloween", "Pumpkin"); await mk("easter", "Egg");
    const acct = await t.prisma.minecraftAccount.findFirstOrThrow({ where: { username: "BuyerOne" } });
    for (const [slug] of [["p2w-vip"], ["halloween"], ["easter"]]) await adminChangeEventTokens(t.prisma, { mcAccountId: acct.id, slug: slug!, amount: 5, key: `multi-give-${slug}` }, actor);
    const prods = await t.prisma.product.findMany({ where: { categoryId: cat, deletedAt: null } });
    for (const p of prods) await expect(createPurchase(t.prisma, { mcAccountId: acct.id, productId: p.id, source: "WEB", idempotencyKey: `multi-buy-${p.slug}` } as never), p.name).resolves.toBeTruthy();
    const r = recorder();
    await saveRoutes(t.prisma, { p2w_request: route({ mode: "webhook", webhook: HOOK }) }, undefined, actor);
    await requestP2wTokens(t.prisma, { userId: acct.userId!, mcAccountId: acct.id, username: "BuyerOne", amount: 5, note: "", slug: "p2w-vip" }, r.send);
    expect(JSON.parse(r.sent[0]!.body).content).toContain("VIP Coins");
    await expect(requestP2wTokens(t.prisma, { userId: acct.userId!, mcAccountId: acct.id, username: "BuyerOne", amount: 5, note: "", slug: "halloween" }, r.send)).rejects.toThrow(/does not exist/);
  });
});

