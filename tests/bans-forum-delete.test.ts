import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "./helpers/db.ts";
import { PASSWORD, ip, makeLinkedUser, regInput } from "./helpers/users.ts";
import { login, registerUser } from "../src/services/auth.ts";
import { validateSession } from "../src/services/sessions.ts";
import { banPlayer, listBans, unbanPlayer } from "../src/services/bans.ts";
import { confirmInGame } from "../src/services/linking.ts";
import { deleteStatus, finishAccountDeletion, requestAccountDeletion } from "../src/services/account-delete.ts";
import { addDefaultCategories, createThread, deletePost, editPost, getThread, listCategories, listThreads, moderateThread, replyToThread, saveCategory, setForumEnabled, forumEnabled } from "../src/services/forum.ts";
import { maxClipBytes, readClipFile, saveClip, sniffVideo, storeClipFile } from "../src/services/clips.ts";

let t: TestDb;
beforeAll(async () => { t = await createTestDb(); });
afterAll(async () => { await t.close(); });
const actor = { actorLabel: "test" };
const MP4 = Uint8Array.from([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);

describe("bans", () => {
  it("blocks login after the right password, ends sessions, blocks registering, and lifts", async () => {
    const u = await makeLinkedUser(t.prisma);
    const l = await login(t.prisma, { username: u.username, password: PASSWORD }, { ip: ip() });
    expect(await validateSession(t.prisma, l.session.sessionToken)).not.toBeNull();
    await banPlayer(t.prisma, { username: u.username, reason: "griefing", minutes: 60 }, actor);
    expect(await validateSession(t.prisma, l.session.sessionToken)).toBeNull();
    await expect(login(t.prisma, { username: u.username, password: PASSWORD }, { ip: ip() })).rejects.toMatchObject({ code: "FORBIDDEN", message: expect.stringContaining("griefing") });
    await expect(login(t.prisma, { username: u.username, password: "wrong wrong wrong" }, { ip: ip() })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    expect((await listBans(t.prisma)).some((b) => b.usernameLower === u.username.toLowerCase())).toBe(true);
    await unbanPlayer(t.prisma, u.username, actor);
    await expect(unbanPlayer(t.prisma, u.username, actor)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(login(t.prisma, { username: u.username, password: PASSWORD }, { ip: ip() })).resolves.toBeTruthy();
  });
  it("timed bans expire, banned names cannot register, admins cannot be banned", async () => {
    const name = "Banned" + Math.floor(Math.random() * 1e6);
    await banPlayer(t.prisma, { username: name }, actor);
    await expect(registerUser(t.prisma, regInput({ minecraftUsername: name }), { ip: ip() })).rejects.toMatchObject({ code: "FORBIDDEN" });
    const u = await makeLinkedUser(t.prisma);
    const now = new Date();
    await banPlayer(t.prisma, { username: u.username, minutes: 5 }, actor, now);
    const later = new Date(now.getTime() + 6 * 60_000);
    await expect(login(t.prisma, { username: u.username, password: PASSWORD }, { ip: ip(), now })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(login(t.prisma, { username: u.username, password: PASSWORD }, { ip: ip(), now: later })).resolves.toBeTruthy();
    const a = await makeLinkedUser(t.prisma);
    await t.prisma.user.update({ where: { id: a.user.id }, data: { role: "ADMIN" } });
    await expect(banPlayer(t.prisma, { username: a.username }, actor)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

describe("account deletion", () => {
  it("needs the password, the in-game confirmation and the typed name", async () => {
    const u = await makeLinkedUser(t.prisma);
    await expect(requestAccountDeletion(t.prisma, u.user.id, "nope nope nope")).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    const r = await requestAccountDeletion(t.prisma, u.user.id, PASSWORD);
    expect(r.needsGame).toBe(true);
    expect(await deleteStatus(t.prisma, u.user.id)).toBe("WAITING_FOR_GAME");
    await expect(finishAccountDeletion(t.prisma, u.user.id, PASSWORD, u.username)).rejects.toMatchObject({ code: "INVALID_STATE" });
    const o = await confirmInGame(t.prisma, { mcUuid: u.mcUuid, username: u.username, onlineMode: false, code: r.code! });
    expect(o.kind).toBe("DELETE_CONFIRMED");
    expect(await deleteStatus(t.prisma, u.user.id)).toBe("CONFIRMED");
    await expect(finishAccountDeletion(t.prisma, u.user.id, PASSWORD, "someoneelse")).rejects.toMatchObject({ code: "VALIDATION" });
    await finishAccountDeletion(t.prisma, u.user.id, PASSWORD, u.username);
    expect(await t.prisma.user.findUnique({ where: { id: u.user.id } })).toBeNull();
  });
  it("another player's UUID cannot confirm, and the only admin cannot delete", async () => {
    const u = await makeLinkedUser(t.prisma);
    const other = await makeLinkedUser(t.prisma);
    const r = await requestAccountDeletion(t.prisma, u.user.id, PASSWORD);
    await expect(confirmInGame(t.prisma, { mcUuid: other.mcUuid, username: other.username, onlineMode: false, code: r.code! })).rejects.toBeTruthy();
    expect(await deleteStatus(t.prisma, u.user.id)).toBe("WAITING_FOR_GAME");
    await t.prisma.user.updateMany({ where: { role: "ADMIN" }, data: { role: "PLAYER" } });
    await t.prisma.user.update({ where: { id: u.user.id }, data: { role: "ADMIN" } });
    await expect(requestAccountDeletion(t.prisma, u.user.id, PASSWORD)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

describe("forum", () => {
  it("threads, replies, edit, lock, pin, staff-only, deleting the first post, switch off", async () => {
    expect(await forumEnabled(t.prisma)).toBe(true);
    expect(await addDefaultCategories(t.prisma, actor)).toBeGreaterThan(0);
    const cats = await listCategories(t.prisma);
    const slug = cats.find((c) => !c.staffOnly)!.slug;
    const u = await makeLinkedUser(t.prisma);
    const me = { userId: u.user.id, username: u.username, isAdmin: false };
    const th = await createThread(t.prisma, me, { categorySlug: slug, title: "Hello there", body: "first <b>post</b>" });
    const r1 = await replyToThread(t.prisma, me, th.id, "a reply", new Date(Date.now() + 20_000));
    let got = await getThread(t.prisma, th.id);
    expect(got!.posts.length).toBe(2);
    expect(got!.posts[0]!.body).not.toContain("<");
    await editPost(t.prisma, me, r1.id, "edited reply");
    const o = await makeLinkedUser(t.prisma);
    await expect(editPost(t.prisma, { userId: o.user.id, username: o.username, isAdmin: false }, r1.id, "hax")).rejects.toMatchObject({ code: "FORBIDDEN" });
    const adm = { userId: o.user.id, username: o.username, isAdmin: true };
    await moderateThread(t.prisma, adm, th.id, "lock");
    await expect(replyToThread(t.prisma, me, th.id, "late", new Date(Date.now() + 40_000))).rejects.toMatchObject({ code: "INVALID_STATE" });
    await moderateThread(t.prisma, adm, th.id, "unlock");
    await moderateThread(t.prisma, adm, th.id, "pin");
    expect((await listThreads(t.prisma, slug))!.threads[0]!.id).toBe(th.id);
    await saveCategory(t.prisma, null, { slug: "staff-x", name: "Staff", staffOnly: true }, actor);
    await expect(createThread(t.prisma, me, { categorySlug: "staff-x", title: "nope nope", body: "x" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    got = await getThread(t.prisma, th.id);
    const res = await deletePost(t.prisma, me, got!.posts[0]!.id);
    expect(res.threadGone).toBe(true);
    expect(await getThread(t.prisma, th.id)).toBeNull();
    await setForumEnabled(t.prisma, false, actor);
    expect(await forumEnabled(t.prisma)).toBe(false);
    await setForumEnabled(t.prisma, true, actor);
  });
  it("rate limits fast posting", async () => {
    const u = await makeLinkedUser(t.prisma);
    const me = { userId: u.user.id, username: u.username, isAdmin: false };
    const slug = (await listCategories(t.prisma)).find((c) => !c.staffOnly)!.slug;
    const now = new Date();
    let failed = false;
    for (let i = 0; i < 8; i++) { try { await createThread(t.prisma, me, { categorySlug: slug, title: `Thread ${i} x`, body: "hi" }, now); } catch { failed = true; } }
    expect(failed).toBe(true);
  });
});

describe("clip uploads", () => {
  it("accepts only real MP4/WebM, serves ranges, keeps the video on text edits, replaces on new file", async () => {
    expect(sniffVideo(MP4)).toBe("video/mp4");
    expect(sniffVideo(Uint8Array.from([0x1a, 0x45, 0xdf, 0xa3, 1, 2, 3]))).toBe("video/webm");
    expect(sniffVideo(Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]))).toBeNull();
    await expect(storeClipFile(t.prisma, Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]))).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(storeClipFile(t.prisma, new Uint8Array(0))).rejects.toMatchObject({ code: "VALIDATION" });
    expect(maxClipBytes()).toBe(50 * 1024 * 1024);
    const f1 = await storeClipFile(t.prisma, MP4);
    const part = await readClipFile(t.prisma, f1, 4, 7);
    expect([...part!.chunk]).toEqual([0x66, 0x74, 0x79, 0x70]);
    expect(part!.size).toBe(MP4.length);
    const c = await saveClip(t.prisma, null, { kind: "SNEAK_PEEK", title: "Peek", fileId: f1, published: true, pinned: false }, actor);
    await saveClip(t.prisma, c.id, { kind: "SNEAK_PEEK", title: "Peek 2", published: true, pinned: false }, actor);
    expect((await t.prisma.clip.findUniqueOrThrow({ where: { id: c.id } })).fileId).toBe(f1);
    const f2 = await storeClipFile(t.prisma, MP4);
    await saveClip(t.prisma, c.id, { kind: "UPDATE", title: "Peek 3", fileId: f2, published: true, pinned: false }, actor);
    expect(await t.prisma.clipFile.findUnique({ where: { id: f1 } })).toBeNull();
    await expect(saveClip(t.prisma, null, { kind: "UPDATE", title: "empty", published: true, pinned: false }, actor)).rejects.toMatchObject({ code: "VALIDATION" });
  });
});
