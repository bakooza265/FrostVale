import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, makeAccount, type TestDb } from "./helpers/db.ts";
import { makeLinkedUser } from "./helpers/users.ts";
import { addExampleDoors, adventStatus, canOpen, currentDoor, getAdventConfig, openDoor, saveAdventConfig, saveDoor } from "../src/services/advent.ts";
import { addExampleTiers, adminGiveStars, claimTier, getPassConfig, getStars, listTiers, passStatus, savePassConfig, saveTier } from "../src/services/pass.ts";
import { claimDaily, saveExtras, getExtras } from "../src/services/extras.ts";
import { getBalance } from "../src/services/tokens.ts";
import { recordPlaytime } from "../src/services/playtime.ts";

let t: TestDb;
beforeAll(async () => { t = await createTestDb(); });
afterAll(async () => { await t.close(); });
const actor = { actorLabel: "test" };
const passOn = (over = {}) => savePassConfig(t.prisma, { enabled: true, title: "Pass", starsDaily: 1, starsStreak7: 3, starsVote: 1, starsHour: 1, starsAdvent: 2, ...over }, actor);

describe("stars and the reward pass", () => {
  it("gives no stars while the pass is off, then stars for the daily reward and playtime hours", async () => {
    const linked = async () => t.prisma.minecraftAccount.findUniqueOrThrow({ where: { mcUuid: (await makeLinkedUser(t.prisma)).mcUuid } });
    const a = await linked();
    await claimDaily(t.prisma, { mcAccountId: a.id, now: new Date("2026-03-01T10:00:00Z") });
    expect(await getStars(t.prisma, a.id)).toBe(0);
    await passOn();
    const b = await linked();
    expect((await claimDaily(t.prisma, { mcAccountId: b.id, now: new Date("2026-03-02T10:00:00Z") })).claimed).toBe(true);
    expect(await getStars(t.prisma, b.id)).toBe(1);
    await claimDaily(t.prisma, { mcAccountId: b.id, now: new Date("2026-03-02T12:00:00Z") });
    expect(await getStars(t.prisma, b.id)).toBe(1);
    const c = await makeAccount(t.prisma);
    const start = new Date(Date.now() - 4 * 3600_000);
    await recordPlaytime(t.prisma, { mcAccountId: c.id, idempotencyKey: "pt-1", eligibleSeconds: 2.5 * 3600, secondsPerToken: 3600, periodStart: start, periodEnd: new Date(start.getTime() + 2.5 * 3600_000) });
    expect(await getStars(t.prisma, c.id)).toBe(2);
    await recordPlaytime(t.prisma, { mcAccountId: c.id, idempotencyKey: "pt-2", eligibleSeconds: 1800, secondsPerToken: 3600, periodStart: new Date(start.getTime() + 2.6 * 3600_000), periodEnd: new Date(start.getTime() + 3.1 * 3600_000) });
    expect(await getStars(t.prisma, c.id)).toBe(3);
  });
  it("tiers unlock with stars, pay tokens or queue item commands, and only once", async () => {
    await passOn();
    expect(await addExampleTiers(t.prisma, actor)).toBe(10);
    await expect(addExampleTiers(t.prisma, actor)).rejects.toMatchObject({ code: "INVALID_STATE" });
    const a = await makeAccount(t.prisma);
    const [t1, , , , , , , , , t10] = await listTiers(t.prisma);
    await expect(claimTier(t.prisma, a.id, t1!.id)).rejects.toMatchObject({ code: "INVALID_STATE" });
    expect((await adminGiveStars(t.prisma, { username: a.username, amount: 30 }, actor)).stars).toBe(30);
    await claimTier(t.prisma, a.id, t1!.id);
    expect(await getBalance(t.prisma, a.id)).toBe(10);
    await expect(claimTier(t.prisma, a.id, t1!.id)).rejects.toMatchObject({ code: "INVALID_STATE" });
    await claimTier(t.prisma, a.id, t10!.id);
    const rq = await t.prisma.rewardQueue.findMany({ where: { mcAccountId: a.id } });
    expect(rq).toHaveLength(1);
    expect(rq[0]!.commands[0]).toContain("{player}");
    const st = await passStatus(t.prisma, a.id);
    expect(st.tiers.filter((x) => x.claimed)).toHaveLength(2);
    await expect(saveTier(t.prisma, null, { level: 1, stars: 5, label: "dup", kind: "TOKENS", tokens: 1 }, actor)).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(saveTier(t.prisma, null, { level: 50, stars: 5, label: "bad", kind: "ITEM", tokens: 0, commands: "" }, actor)).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(claimTier(t.prisma, a.id, "nope")).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
  it("config round-trips and refuses bad numbers", async () => {
    await passOn({ title: "Season 1" });
    expect((await getPassConfig(t.prisma)).title).toBe("Season 1");
    await expect(passOn({ starsVote: -1 })).rejects.toMatchObject({ code: "VALIDATION" });
    expect(await getExtras(t.prisma)).toBeTruthy(); void saveExtras;
  });
});

describe("advent calendar", () => {
  const cfg = { enabled: true, title: "Advent", start: "2026-12-01", doors: 24, catchUp: false };
  it("works out which door is open", () => {
    expect(currentDoor(cfg, new Date("2026-11-30T23:00:00Z"))).toBe(0);
    expect(currentDoor(cfg, new Date("2026-12-05T01:00:00Z"))).toBe(5);
    expect(currentDoor(cfg, new Date("2027-01-02T01:00:00Z"))).toBe(25);
    expect(canOpen(cfg, 5, new Date("2026-12-05T08:00:00Z"))).toBe(true);
    expect(canOpen(cfg, 4, new Date("2026-12-05T08:00:00Z"))).toBe(false);
    expect(canOpen({ ...cfg, catchUp: true }, 4, new Date("2026-12-05T08:00:00Z"))).toBe(true);
    expect(canOpen(cfg, 6, new Date("2026-12-05T08:00:00Z"))).toBe(false);
  });
  it("opens a door once, pays the prize and gives stars", async () => {
    await passOn({ starsAdvent: 2 });
    await saveAdventConfig(t.prisma, cfg, actor);
    expect((await getAdventConfig(t.prisma)).start).toBe("2026-12-01");
    await addExampleDoors(t.prisma, actor);
    await saveDoor(t.prisma, { day: 3, label: "Key", kind: "ITEM", tokens: 0, commands: "crate key give {player} x 1" }, actor);
    const a = await makeAccount(t.prisma);
    const day3 = new Date("2026-12-03T09:00:00Z");
    await expect(openDoor(t.prisma, a.id, 4, day3)).rejects.toMatchObject({ code: "INVALID_STATE" });
    const r = await openDoor(t.prisma, a.id, 3, day3);
    expect(r).toMatchObject({ label: "Key", stars: 2 });
    await expect(openDoor(t.prisma, a.id, 3, day3)).rejects.toMatchObject({ code: "INVALID_STATE" });
    expect(await getStars(t.prisma, a.id)).toBe(2);
    expect(await t.prisma.rewardQueue.count({ where: { mcAccountId: a.id } })).toBe(1);
    const day4 = new Date("2026-12-04T09:00:00Z");
    await openDoor(t.prisma, a.id, 4, day4);
    expect(await getBalance(t.prisma, a.id)).toBe(14);
    const s = await adventStatus(t.prisma, a.id, day4);
    expect(s.doors.filter((d) => d.opened).map((d) => d.day)).toEqual([3, 4]);
  });
  it("is closed when switched off or before the start", async () => {
    const a = await makeAccount(t.prisma);
    await saveAdventConfig(t.prisma, { ...cfg, enabled: false }, actor);
    await expect(openDoor(t.prisma, a.id, 1, new Date("2026-12-01T09:00:00Z"))).rejects.toMatchObject({ code: "INVALID_STATE" });
    await saveAdventConfig(t.prisma, cfg, actor);
    await expect(openDoor(t.prisma, a.id, 1, new Date("2026-11-20T09:00:00Z"))).rejects.toMatchObject({ code: "INVALID_STATE" });
    await expect(saveAdventConfig(t.prisma, { ...cfg, start: "2026-13-40" }, actor)).rejects.toMatchObject({ code: "VALIDATION" });
  });
});
