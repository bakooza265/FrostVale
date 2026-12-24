import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "./helpers/db.ts";
import { registerUser } from "../src/services/auth.ts";
import { login } from "../src/services/auth.ts";
import { claimPendingName, createStaffAccount, setColorName } from "../src/services/staff-accounts.ts";
import { saveWebRank, webRanksOf } from "../src/services/web-ranks.ts";

let t: TestDb;
beforeAll(async () => { t = await createTestDb(); await saveWebRank(t.prisma, { name: "tester", display: "<green>Tester", priority: 10, staff: false }, { actorLabel: "t" }); });
afterAll(async () => { await t.close(); });
const actor = { actorLabel: "cli" };
const PW = "A-long-secret-pass-1";

describe("admin-made accounts", () => {
  it("makes a tester with a named player, who can log in and still has to link", async () => {
    const r = await createStaffAccount(t.prisma, { websiteName: "Test Person", playerName: "TesterOne", password: PW, confirmPassword: PW, preGivenRank: "tester" }, actor);
    expect(r).toMatchObject({ loginName: "TesterOne", namePending: false, rank: "tester", admin: false });
    const l = await login(t.prisma, { username: "testerone", password: PW });
    expect(l.user.status).toBe("PENDING_LINK");
    const u = await t.prisma.user.findUniqueOrThrow({ where: { minecraftUsernameLower: "testerone" } });
    expect((await webRanksOf(t.prisma, u)).map((x) => x.name)).toEqual(["tester"]);
    expect(u.linkDeadline).toBeNull();
  });
  it("an admin account gets the admin role; unknown ranks and bad passwords are refused", async () => {
    const r = await createStaffAccount(t.prisma, { websiteName: "Boss Two", playerName: "BossTwo", password: PW, confirmPassword: PW, preGivenRank: "admin" }, actor);
    expect(r.admin).toBe(true);
    expect((await t.prisma.user.findUniqueOrThrow({ where: { minecraftUsernameLower: "bosstwo" } })).role).toBe("ADMIN");
    await expect(createStaffAccount(t.prisma, { websiteName: "Nope", playerName: "NopeOne", password: PW, confirmPassword: PW, preGivenRank: "ghost" }, actor)).rejects.toThrow(/no website rank/);
    await expect(createStaffAccount(t.prisma, { websiteName: "Nope", playerName: "NopeTwo", password: PW, confirmPassword: PW + "x" }, actor)).rejects.toThrow(/do not match/);
    await expect(createStaffAccount(t.prisma, { websiteName: "Nope", playerName: "TesterOne", password: PW, confirmPassword: PW }, actor)).rejects.toThrow(/already registered/);
  });
  it("player name * waits for the first login, which chooses the real name", async () => {
    const r = await createStaffAccount(t.prisma, { websiteName: "Mystery Mod", playerName: "*", password: PW, confirmPassword: PW, preGivenRank: "tester" }, actor);
    expect(r.namePending).toBe(true); expect(r.loginName).toMatch(/^pending_[0-9a-f]{8}$/);
    const l = await login(t.prisma, { username: r.loginName, password: PW });
    expect(l.user.namePending).toBe(true);
    await expect(claimPendingName(t.prisma, l.user.id, { minecraftUsername: "TesterOne", accountType: "PREMIUM" })).rejects.toThrow(/already registered/);
    await claimPendingName(t.prisma, l.user.id, { minecraftUsername: "RealName", accountType: "OFFLINE" });
    const u = await t.prisma.user.findUniqueOrThrow({ where: { id: l.user.id } });
    expect(u).toMatchObject({ minecraftUsername: "RealName", namePending: false, accountType: "OFFLINE" });
    await expect(claimPendingName(t.prisma, l.user.id, { minecraftUsername: "Another", accountType: "PREMIUM" })).rejects.toThrow(/already has/);
  });
});

describe("colours in names", () => {
  const reg = (displayName: string, mc: string) => registerUser(t.prisma, { displayName, minecraftUsername: mc, accountType: "PREMIUM", password: PW, confirmPassword: PW }, { ip: `9.9.9.${mc.length}` });
  it("players can not use colour codes in their website name", async () => {
    for (const bad of ["<red>Cool", "&cCool", "&#ff8800Cool", "<gradient:#f00:#00f>Cool</gradient>", "§aCool"]) await expect(reg(bad, "Plainone"), bad).rejects.toThrow(/not allowed in names/);
    await expect(reg("a < b and c > d", "Plaintwo")).resolves.toBeTruthy();   // normal text with < and > is fine
  });
  it("an admin can allow colours for one person, and only through the admin tools", async () => {
    const r = await createStaffAccount(t.prisma, { websiteName: "<gradient:#ff8800:#ffdd00>Star</gradient>", playerName: "StarMod", password: PW, confirmPassword: PW, allowColors: true }, actor);
    expect(r.websiteName).toContain("gradient");
    expect((await t.prisma.user.findUniqueOrThrow({ where: { minecraftUsernameLower: "starmod" } })).colorNameOk).toBe(true);
    await expect(createStaffAccount(t.prisma, { websiteName: "<red>No", playerName: "NoColor", password: PW, confirmPassword: PW }, actor)).rejects.toThrow(/not allowed in names/);
    await t.prisma.minecraftAccount.create({ data: { mcUuid: "22222222-2222-2222-2222-222222222222", username: "Plaintwo", userId: (await t.prisma.user.findUniqueOrThrow({ where: { minecraftUsernameLower: "plaintwo" } })).id } });
    expect(await setColorName(t.prisma, { player: "plaintwo", on: true }, actor)).toBe("Plaintwo");
    expect((await t.prisma.user.findUniqueOrThrow({ where: { minecraftUsernameLower: "plaintwo" } })).colorNameOk).toBe(true);
  });
});
