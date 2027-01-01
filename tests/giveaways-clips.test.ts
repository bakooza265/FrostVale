import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, makeAccount, type TestDb } from "./helpers/db.ts";
import { cancelGiveaway, createGiveaway, drawDue, drawGiveaway, enterGiveaway, listGiveaways } from "../src/services/giveaways.ts";
import { deleteClip, listClips, parseClipUrl, saveClip } from "../src/services/clips.ts";
import { saveEvent, eventBalancesOf } from "../src/services/events.ts";
import { getBalance } from "../src/services/tokens.ts";

let t: TestDb;
beforeAll(async () => { t = await createTestDb(); });
afterAll(async () => { await t.close(); });
const actor = { actorLabel: "test" };
const HOUR = 3_600_000;
const soon = () => new Date(Date.now() + HOUR);

describe("giveaways", () => {
  it("validates, takes one entry per player and pays winners once", async () => {
    const a = await makeAccount(t.prisma), b = await makeAccount(t.prisma), c = await makeAccount(t.prisma);
    await expect(createGiveaway(t.prisma, { title: "x", amount: 0, winners: 1, endsAt: soon() }, actor)).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(createGiveaway(t.prisma, { title: "x", amount: 5, winners: 1, endsAt: new Date(Date.now() - 1000) }, actor)).rejects.toMatchObject({ code: "VALIDATION" });
    const g = await createGiveaway(t.prisma, { title: "Winter", amount: 25, winners: 2, endsAt: soon() }, actor);
    for (const x of [a, b, c]) await enterGiveaway(t.prisma, g.id, x.id);
    await expect(enterGiveaway(t.prisma, g.id, a.id)).rejects.toMatchObject({ code: "INVALID_STATE" });
    const r = await drawGiveaway(t.prisma, g.id, actor);
    expect(r).toMatchObject({ entries: 3, already: false });
    expect(r.winners).toHaveLength(2);
    const bal = await Promise.all([a, b, c].map((x) => getBalance(t.prisma, x.id)));
    expect(bal.filter((v) => v === 25)).toHaveLength(2);
    expect(bal.filter((v) => v === 0)).toHaveLength(1);
    const again = await drawGiveaway(t.prisma, g.id, actor);
    expect(again.already).toBe(true);
    expect((await Promise.all([a, b, c].map((x) => getBalance(t.prisma, x.id)))).reduce((s, v) => s + v, 0)).toBe(50);
    await expect(enterGiveaway(t.prisma, g.id, a.id)).rejects.toMatchObject({ code: "INVALID_STATE" });
    const row = (await listGiveaways(t.prisma)).find((x) => x.id === g.id)!;
    expect(row.winnerNames).toHaveLength(2);
  });
  it("draws by itself when the time is up, handles no entries, event currency and hand-given prizes", async () => {
    const a = await makeAccount(t.prisma);
    await saveEvent(t.prisma, { slug: "gv", name: "gv", tokenName: "Eggs", startsAt: new Date(Date.now() - HOUR), endsAt: new Date(Date.now() + 5 * HOUR) }, actor, { create: true });
    const ev = await createGiveaway(t.prisma, { title: "Eggs", currency: "gv", amount: 9, winners: 1, endsAt: soon() }, actor);
    const hand = await createGiveaway(t.prisma, { title: "VIP", prizeText: "VIP rank", amount: 0, winners: 1, endsAt: soon() }, actor);
    const empty = await createGiveaway(t.prisma, { title: "Nobody", amount: 3, winners: 1, endsAt: soon() }, actor);
    await enterGiveaway(t.prisma, ev.id, a.id); await enterGiveaway(t.prisma, hand.id, a.id);
    expect(await drawDue(t.prisma, new Date(Date.now() + 2 * HOUR))).toBe(3);
    expect((await eventBalancesOf(t.prisma, a.id)).find((x) => x.slug === "gv")?.balance).toBe(9);
    expect(await getBalance(t.prisma, a.id)).toBe(0);
    const list = await listGiveaways(t.prisma);
    expect(list.find((x) => x.id === hand.id)?.winnerNames).toHaveLength(1);
    expect(list.find((x) => x.id === empty.id)).toMatchObject({ status: "DRAWN", winnerNames: [] });
  });
  it("cancel stops entries and the draw", async () => {
    const a = await makeAccount(t.prisma);
    const g = await createGiveaway(t.prisma, { title: "C", amount: 1, winners: 1, endsAt: soon() }, actor);
    await cancelGiveaway(t.prisma, g.id, actor);
    await expect(enterGiveaway(t.prisma, g.id, a.id)).rejects.toMatchObject({ code: "INVALID_STATE" });
    await expect(drawGiveaway(t.prisma, g.id, actor)).rejects.toMatchObject({ code: "INVALID_STATE" });
  });
});

describe("clips", () => {
  it("reads YouTube, video files and plain links, and refuses unsafe links", () => {
    expect(parseClipUrl("https://youtu.be/dQw4w9WgXcQ")).toEqual({ type: "youtube", src: "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ" });
    expect(parseClipUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=3")).toMatchObject({ type: "youtube" });
    expect(parseClipUrl("https://www.youtube.com/shorts/abcDEF12345")).toMatchObject({ type: "youtube" });
    expect(parseClipUrl("https://cdn.example.com/a/peek.mp4")).toMatchObject({ type: "video" });
    expect(parseClipUrl("https://streamable.com/xyz")).toMatchObject({ type: "link" });
    for (const bad of ["http://youtu.be/dQw4w9WgXcQ", "javascript:alert(1)", "https://user:pw@example.com/a.mp4", "not a link", "https://youtube.com/watch"]) expect(() => parseClipUrl(bad)).toThrow();
  });
  it("saves, hides drafts from visitors, edits and deletes", async () => {
    const c = await saveClip(t.prisma, null, { kind: "sneak_peek", title: "New map", url: "https://youtu.be/dQw4w9WgXcQ", published: false, pinned: false }, actor);
    await saveClip(t.prisma, null, { kind: "UPDATE", title: "1.4", versionTag: "1.4", url: "https://cdn.example.com/u.webm", published: true, pinned: true }, actor);
    expect((await listClips(t.prisma)).map((x) => x.title)).toEqual(["1.4"]);
    expect(await listClips(t.prisma, { drafts: true })).toHaveLength(2);
    await saveClip(t.prisma, c.id, { kind: "SNEAK_PEEK", title: "New map", url: "https://youtu.be/dQw4w9WgXcQ", published: true, pinned: false }, actor);
    expect(await listClips(t.prisma, { kind: "sneak_peek" })).toHaveLength(1);
    await expect(saveClip(t.prisma, null, { kind: "OTHER", title: "x", url: "https://a.com/x.mp4", published: true, pinned: false }, actor)).rejects.toMatchObject({ code: "VALIDATION" });
    await deleteClip(t.prisma, c.id, actor);
    expect(await listClips(t.prisma, { drafts: true })).toHaveLength(1);
  });
});
