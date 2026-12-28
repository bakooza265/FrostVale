import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "./helpers/db.ts";
import { createLanguage, deleteLanguage, exportLanguage, fill, gameTable, getLangs, importLanguage, setDefaults, setGameDefaults, setStrings, updateLanguage, webTable } from "../src/services/languages.ts";
import { builtinAdmin, ensureBuiltinAdmin, removeBuiltinAdmin } from "../src/services/builtin-admin.ts";
import { login } from "../src/services/auth.ts";
import { createStaffAccount } from "../src/services/staff-accounts.ts";
import { EN } from "../src/lib/i18n/en.ts";

let t: TestDb;
beforeAll(async () => { t = await createTestDb(); });
afterAll(async () => { await t.close(); });
const actor = { actorLabel: "test" };

describe("languages", () => {
  it("English is built in; a new language falls back to English for missing text", async () => {
    let l = await getLangs(t.prisma);
    expect(Object.keys(l.packs)).toEqual(["en"]); expect(webTable(l, "en")["login.submit"]).toBe(EN["login.submit"]);
    await createLanguage(t.prisma, { code: "RO", name: "Română" }, actor);
    await setStrings(t.prisma, "ro", "web", { "login.submit": "Autentificare", "nope.key": "x", "nav.login": "   " }, actor);
    l = await getLangs(t.prisma);
    const ro = webTable(l, "ro");
    expect(ro["login.submit"]).toBe("Autentificare"); expect(ro["nav.logout"]).toBe(EN["nav.logout"]); expect(l.packs.ro!.web).toEqual({ "login.submit": "Autentificare" });
  });
  it("rejects bad codes and duplicates; English can't be deleted or switched off", async () => {
    await expect(createLanguage(t.prisma, { code: "r", name: "x" }, actor)).rejects.toThrow(/Language code/);
    await expect(createLanguage(t.prisma, { code: "../x", name: "x" }, actor)).rejects.toThrow(/Language code/);
    await expect(createLanguage(t.prisma, { code: "ro", name: "Again" }, actor)).rejects.toThrow(/already exists/);
    await expect(deleteLanguage(t.prisma, "en", actor)).rejects.toThrow(/built in/);
    await expect(updateLanguage(t.prisma, "en", { enabled: false }, actor)).rejects.toThrow(/English/);
  });
  it("in-game messages: the plugin reports its keys, packs translate them, the default language is served", async () => {
    await setGameDefaults(t.prisma, { balance: "&7You have {balance}", "shop-title": "Shop", "bad key!": "x" });
    await setStrings(t.prisma, "ro", "game", { balance: "Ai {balance} tokenuri", missing: "x" }, actor);
    let l = await getLangs(t.prisma);
    expect(gameTable(l, "ro")).toEqual({ balance: "Ai {balance} tokenuri" });
    expect(gameTable(l, "en")).toEqual({});
    await setStrings(t.prisma, "en", "game", { "shop-title": "Store" }, actor);       // rewording English itself
    l = await getLangs(t.prisma);
    expect(gameTable(l, "ro")).toEqual({ "shop-title": "Store", balance: "Ai {balance} tokenuri" });
    await setDefaults(t.prisma, { game: "ro", web: "ro" }, actor);
    l = await getLangs(t.prisma); expect([l.defaultGame, l.defaultWeb]).toEqual(["ro", "ro"]);
    await updateLanguage(t.prisma, "ro", { enabled: false }, actor);
    l = await getLangs(t.prisma); expect(l.defaultGame).toBe("en");                      // a switched-off language is never served
    await updateLanguage(t.prisma, "ro", { enabled: true }, actor);
    await expect(setDefaults(t.prisma, { web: "xx" }, actor)).rejects.toThrow(/exists/);
  });
  it("export and import round-trip; foreign keys are ignored; bad files refused", async () => {
    const json = await exportLanguage(t.prisma, "ro");
    const o = JSON.parse(json); o.code = "de"; o.name = "Deutsch"; o.web["unknown.key"] = "x";
    const r = await importLanguage(t.prisma, JSON.stringify(o), actor);
    expect(r).toEqual({ code: "de", web: 1, game: 1 });
    await expect(importLanguage(t.prisma, "not json", actor)).rejects.toThrow(/valid/);
    await expect(importLanguage(t.prisma, JSON.stringify({ code: "fr", name: "x" }), actor)).rejects.toThrow(/not a NovaVault/);
    await deleteLanguage(t.prisma, "de", actor);
    expect((await getLangs(t.prisma)).packs.de).toBeUndefined();
  });
  it("fill() puts values into {placeholders} and leaves unknown ones", () => {
    expect(fill("Hi {name}, {x}", { name: "Tim" })).toBe("Hi Tim, {x}");
  });
});

describe("built-in admin", () => {
  it("is made once when there is no admin; password works; removal is refused while it is the only admin", async () => {
    const made = await ensureBuiltinAdmin(t.prisma);
    expect(made).toMatchObject({ username: "admin" }); expect(made!.password.length).toBeGreaterThanOrEqual(20);
    const l = await login(t.prisma, { username: "admin", password: made!.password });
    expect(l.user).toMatchObject({ role: "ADMIN", status: "ACTIVE" });
    expect(await ensureBuiltinAdmin(t.prisma)).toBeNull();                                // not made twice
    expect(await builtinAdmin(t.prisma)).toMatchObject({ username: "admin" });
    await expect(removeBuiltinAdmin(t.prisma, actor)).rejects.toThrow(/only working admin/);
  });
  it("can be removed once another admin exists, and is never made again", async () => {
    const pw = "Another-long-pass-1";
    await createStaffAccount(t.prisma, { websiteName: "Real Owner", playerName: "RealOwner", password: pw, confirmPassword: pw, preGivenRank: "admin" }, actor);
    await t.prisma.user.update({ where: { minecraftUsernameLower: "realowner" }, data: { status: "ACTIVE" } });
    await removeBuiltinAdmin(t.prisma, actor);
    expect(await builtinAdmin(t.prisma)).toBeNull();
    expect(await t.prisma.user.findUnique({ where: { minecraftUsernameLower: "admin" } })).toBeNull();
    expect(await ensureBuiltinAdmin(t.prisma)).toBeNull();
    await expect(removeBuiltinAdmin(t.prisma, actor)).rejects.toThrow(/no built-in/);
  });
  it("is not made when an admin already exists", async () => {
    const t2 = await createTestDb();
    try {
      const pw = "Another-long-pass-1";
      await createStaffAccount(t2.prisma, { websiteName: "Existing", playerName: "Existing", password: pw, confirmPassword: pw, preGivenRank: "admin" }, actor);
      expect(await ensureBuiltinAdmin(t2.prisma)).toBeNull();
    } finally { await t2.close(); }
  });
});
