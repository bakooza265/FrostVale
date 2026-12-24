import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "./helpers/db.ts";
import { getAdConfig, normalizePath, pageMatches, parsePages, saveAdConfig } from "../src/services/ads.ts";

let t: TestDb;
beforeAll(async () => { t = await createTestDb(); });
afterAll(async () => { await t.close(); });
const actor = { actorLabel: "web:Boss" };

describe("ads and the ad-blocker wall", () => {
  it("default: only /vote, wall off, no ad", async () => {
    expect(await getAdConfig(t.prisma)).toEqual({ pages: ["/vote"], blockAdblock: false, adHtml: "", adHeight: 120 });
  });
  it("matches the listed page and its sub pages, nothing else", () => {
    expect(pageMatches(["/vote"], "/vote")).toBe(true); expect(pageMatches(["/vote"], "/vote/")).toBe(true); expect(pageMatches(["/vote"], "/vote/x")).toBe(true);
    expect(pageMatches(["/vote"], "/voted")).toBe(false); expect(pageMatches(["/vote"], "/")).toBe(false); expect(pageMatches(["/vote"], "/shop")).toBe(false);
  });
  it("paths are cleaned; admin, login, register and api can never be listed", () => {
    expect(normalizePath("Vote/")).toBe("/vote");
    for (const bad of ["/admin", "/admin/shop", "/login", "/register", "/api/x", "/a b", "/x?y=1"]) expect(normalizePath(bad), bad).toBeNull();
    expect(parsePages("/vote\n/news, /vote")).toEqual(["/vote", "/news"]);
    expect(() => parsePages("/admin")).toThrow(/not a page path/);
  });
  it("saves and reads back, and checks the numbers", async () => {
    const c = await saveAdConfig(t.prisma, { pagesText: "/vote\n/news", blockAdblock: true, adHtml: "<b>ad</b>", adHeight: 90 }, actor);
    expect(c).toMatchObject({ pages: ["/vote", "/news"], blockAdblock: true, adHeight: 90 });
    expect(await getAdConfig(t.prisma)).toEqual(c);
    await expect(saveAdConfig(t.prisma, { pagesText: "/vote", blockAdblock: false, adHtml: "", adHeight: 5 }, actor)).rejects.toThrow(/50 to 600/);
    await expect(saveAdConfig(t.prisma, { pagesText: "/vote", blockAdblock: false, adHtml: "x".repeat(4001), adHeight: 100 }, actor)).rejects.toThrow(/too long/);
  });
});
