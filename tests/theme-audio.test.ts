import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "./helpers/db.ts";
import { makeLinkedUser } from "./helpers/users.ts";
import { effectiveTheme, docsTheme } from "../src/services/appearance.ts";
import {
  SOUND_THEMES, baseThemeOf, canUseTheme, categoryOf, getAudioConfig, meetsMinRank, minRankPriority, resolveAudio, setAudioEnabled,
  setMinRank, setThemeAudio, themeMenu, userHasSoundAccess, validateAudioUrl,
} from "../src/services/theme-audio.ts";

let t: TestDb;
beforeAll(async () => { t = await createTestDb(); });
afterAll(async () => { await t.close(); });
const actor = { actorLabel: "test" };

describe("theme categories and access", () => {
  it("puts themes in categories", () => {
    expect(categoryOf("dark")).toBe("standard");
    expect(categoryOf("christmas")).toBe("seasonal");
    expect(categoryOf("snd-ocean")).toBe("sound");
    expect(categoryOf("snd-aurora")).toBe("animated-sound");
    expect(categoryOf("aurora")).toBe("animated");
    expect(baseThemeOf("snd-ocean")).toBe("ocean");
    expect(categoryOf("nonsense")).toBeNull();
  });
  it("access matrix: visitor, VIP, admin", () => {
    const visitor = { admin: false, sound: false }, vip = { admin: false, sound: true }, admin = { admin: true, sound: true };
    expect(canUseTheme("dark", visitor)).toBe(true);
    expect(canUseTheme("snd-ocean", visitor)).toBe(false);
    expect(canUseTheme("snd-ocean", vip)).toBe(true);
    expect(canUseTheme("snd-aurora", vip)).toBe(false);
    expect(canUseTheme("aurora", vip)).toBe(false);
    for (const s of SOUND_THEMES) expect(canUseTheme(s.id, admin)).toBe(true);
    expect(canUseTheme("aurora", admin)).toBe(true);
    const lockedVisitor = themeMenu(visitor).filter((c) => !c.open).map((c) => c.cat);
    expect(lockedVisitor).toEqual(expect.arrayContaining(["sound", "animated", "animated-sound"]));
    expect(themeMenu(admin).every((c) => c.open)).toBe(true);
    expect(themeMenu(visitor, true).every((c) => c.open)).toBe(true);
  });
  it("cannot forge a locked theme through the cookie", () => {
    expect(effectiveTheme("snd-ocean", "dark", false, [], false)).toBe("dark");
    expect(effectiveTheme("snd-ocean", "dark", false, [], true)).toBe("snd-ocean");
    expect(effectiveTheme("snd-aurora", "dark", false, [], true)).toBe("dark");
    expect(effectiveTheme("snd-aurora", "dark", true, [], false)).toBe("snd-aurora");
    expect(docsTheme("snd-aurora", [], false)).toBe("snd-aurora");
  });
  it("meetsMinRank", () => {
    expect(meetsMinRank([5], 5)).toBe(true);
    expect(meetsMinRank([1, 9], 5)).toBe(true);
    expect(meetsMinRank([1], 5)).toBe(false);
    expect(meetsMinRank([], 5)).toBe(false);
    expect(meetsMinRank([99], null)).toBe(false);
  });
});

describe("sound settings", () => {
  it("validates links", () => {
    expect(validateAudioUrl("https://a.com/x.mp3?v=1")).toBe("https://a.com/x.mp3?v=1");
    expect(validateAudioUrl("/sounds/rain.ogg")).toBe("/sounds/rain.ogg");
    for (const bad of ["http://a.com/x.mp3", "javascript:alert(1)", "https://a.com/x.exe", "https://a.com/\"x.mp3", "//evil.com/x.mp3"]) expect(() => validateAudioUrl(bad)).toThrow();
  });
  it("resolves default, override, off, and the global switch", async () => {
    let cfg = await getAudioConfig(t.prisma);
    expect(resolveAudio("snd-ocean", cfg)).toEqual({ kind: "preset", value: "waves" });
    expect(resolveAudio("dark", cfg)).toBeNull();
    await setThemeAudio(t.prisma, "dark", "preset", "rain", actor);
    await setThemeAudio(t.prisma, "snd-ocean", "off", "", actor);
    await setThemeAudio(t.prisma, "snd-nord", "url", "https://a.com/n.mp3", actor);
    cfg = await getAudioConfig(t.prisma);
    expect(resolveAudio("dark", cfg)).toEqual({ kind: "preset", value: "rain" });
    expect(resolveAudio("snd-ocean", cfg)).toBeNull();
    expect(resolveAudio("snd-nord", cfg)).toEqual({ kind: "url", value: "https://a.com/n.mp3" });
    await setThemeAudio(t.prisma, "snd-ocean", "default", "", actor);
    await expect(setThemeAudio(t.prisma, "dark", "preset", "nope", actor)).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(setThemeAudio(t.prisma, "dark", "url", "http://x/y.mp3", actor)).rejects.toMatchObject({ code: "VALIDATION" });
    await setAudioEnabled(t.prisma, false, actor);
    cfg = await getAudioConfig(t.prisma);
    expect(resolveAudio("dark", cfg)).toBeNull();
    await setAudioEnabled(t.prisma, true, actor);
  });
  it("VIP rank holders get sound themes, others do not", async () => {
    const u = await makeLinkedUser(t.prisma);
    expect(await userHasSoundAccess(t.prisma, u.user.id)).toBe(false);
    expect(await minRankPriority(t.prisma)).toBeNull(); // no "vip" rank yet → admins only
    const vip = await t.prisma.rank.create({ data: { name: "vip", displayName: "VIP", priority: 10 } });
    const mvp = await t.prisma.rank.create({ data: { name: "mvp", displayName: "MVP", priority: 20 } });
    expect(await minRankPriority(t.prisma)).toBe(10);
    expect(await userHasSoundAccess(t.prisma, u.user.id)).toBe(false);
    const acc = await t.prisma.minecraftAccount.findFirstOrThrow({ where: { userId: u.user.id } });
    await t.prisma.accountRank.create({ data: { mcAccountId: acc.id, rankId: mvp.id } });
    expect(await userHasSoundAccess(t.prisma, u.user.id)).toBe(true); // higher than vip counts
    await setMinRank(t.prisma, "none", actor);
    expect(await userHasSoundAccess(t.prisma, u.user.id)).toBe(false);
    await setMinRank(t.prisma, "VIP", actor);
    expect(await userHasSoundAccess(t.prisma, u.user.id)).toBe(true);
    await expect(setMinRank(t.prisma, "bad name!", actor)).rejects.toMatchObject({ code: "VALIDATION" });
    expect(await userHasSoundAccess(t.prisma, null)).toBe(false);
    void vip;
  });
});

describe("website rank that counts as admin", () => {
  it("gives admin powers while the badge is held, and only then", async () => {
    const { saveWebRank, giveWebRank } = await import("../src/services/web-ranks.ts");
    const { login } = await import("../src/services/auth.ts");
    const { validateSession } = await import("../src/services/sessions.ts");
    const { PASSWORD, ip } = await import("./helpers/users.ts");
    const u = await makeLinkedUser(t.prisma);
    const acc = await t.prisma.minecraftAccount.findFirstOrThrow({ where: { userId: u.user.id } });
    const sess = async () => (await validateSession(t.prisma, (await login(t.prisma, { username: u.username, password: PASSWORD }, { ip: ip() })).session.sessionToken))!;
    expect((await sess()).user.role).toBe("PLAYER");
    await saveWebRank(t.prisma, { name: "helper", display: "<green>Helper", priority: 5, staff: true }, actor);
    await saveWebRank(t.prisma, { name: "boss", display: "<red>Boss", priority: 50, staff: false, admin: true }, actor);
    await giveWebRank(t.prisma, { mcAccountId: acc.id, rank: "helper", give: true }, actor);
    expect((await sess()).user.role).toBe("PLAYER");            // a normal badge gives nothing
    await giveWebRank(t.prisma, { mcAccountId: acc.id, rank: "boss", give: true }, actor);
    expect((await sess()).user.role).toBe("ADMIN");
    expect((await t.prisma.user.findUniqueOrThrow({ where: { id: u.user.id } })).role).toBe("PLAYER"); // nothing saved
    await giveWebRank(t.prisma, { mcAccountId: acc.id, rank: "boss", give: false }, actor);
    expect((await sess()).user.role).toBe("PLAYER");
  });
});

describe("sound themes use the website rank weight", () => {
  it("a website rank named in the setting is compared by its priority", async () => {
    const { saveWebRank, giveWebRank } = await import("../src/services/web-ranks.ts");
    const u = await makeLinkedUser(t.prisma);
    const acc = await t.prisma.minecraftAccount.findFirstOrThrow({ where: { userId: u.user.id } });
    await saveWebRank(t.prisma, { name: "donor", display: "Donor", priority: 30, staff: false }, actor);
    await saveWebRank(t.prisma, { name: "donor-plus", display: "Donor+", priority: 40, staff: false }, actor);
    await setMinRank(t.prisma, "donor", actor);
    expect(await minRankPriority(t.prisma)).toBe(30);
    expect(await userHasSoundAccess(t.prisma, u.user.id)).toBe(false);
    await giveWebRank(t.prisma, { mcAccountId: acc.id, rank: "donor-plus", give: true }, actor);
    expect(await userHasSoundAccess(t.prisma, u.user.id)).toBe(true);     // higher weight counts
    await setMinRank(t.prisma, "none", actor);
    expect(await userHasSoundAccess(t.prisma, u.user.id)).toBe(false);
  });
});
