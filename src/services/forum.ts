import type { Db } from "../lib/db.ts";
import { writeAudit } from "../lib/audit.ts";
import { AppError } from "../lib/errors.ts";
import { consume } from "../lib/rate-limit.ts";
import { getSetting, setSetting } from "./settings.ts";

type Actor = { actorUserId?: string | null; actorLabel?: string | null };
const UUID = /^[0-9a-f-]{36}$/i;
const SLUG = /^[a-z0-9][a-z0-9-]{0,39}$/;
const clean = (v: string) => v.replace(/[\u0000-\u0008\u000b-\u001f\u007f<>]/g, "");
export const POST_MAX = 4000;
export const PAGE_SIZE = 20;
const KEY = "forum.enabled";

export async function forumEnabled(db: Db): Promise<boolean> { return (await getSetting(db, KEY)) !== "off"; }
export async function setForumEnabled(db: Db, on: boolean, actor: Actor): Promise<void> {
  await db.$transaction(async (tx) => { await setSetting(tx, KEY, on ? "on" : "off"); await writeAudit(tx, { ...actor, action: "forum.enabled", targetType: "forum", details: { on } }); });
}

export interface PosterCtx { userId: string; username: string; isAdmin: boolean }

// ---------------------------------------------------------------- categories (admin)
export async function saveCategory(db: Db, id: string | null, i: { slug: string; name: string; description?: string; position?: number; staffOnly?: boolean }, actor: Actor) {
  const slug = i.slug.trim().toLowerCase();
  if (!SLUG.test(slug)) throw new AppError("VALIDATION", "Short name: lowercase letters, digits and dashes, up to 40");
  const name = clean(i.name).trim().replace(/\s+/g, " ");
  if (name.length < 1 || name.length > 60) throw new AppError("VALIDATION", "The name must be 1 to 60 characters");
  const description = clean(i.description ?? "").trim().slice(0, 200) || null;
  const position = Number.isInteger(i.position) ? Math.max(0, Math.min(i.position!, 999)) : 0;
  const data = { slug, name, description, position, staffOnly: i.staffOnly === true };
  try {
    return await db.$transaction(async (tx) => {
      let row;
      if (id) {
        if (!UUID.test(id) || !(await tx.forumCategory.findUnique({ where: { id } }))) throw new AppError("NOT_FOUND", "That category does not exist");
        row = await tx.forumCategory.update({ where: { id }, data });
      } else row = await tx.forumCategory.create({ data });
      await writeAudit(tx, { ...actor, action: id ? "forum.category.edit" : "forum.category.create", targetType: "forum_category", targetId: row.id, details: { slug } });
      return row;
    });
  } catch (e) { if ((e as { code?: string }).code === "P2002") throw new AppError("VALIDATION", `"${slug}" is already used`); throw e; }
}
export async function deleteCategory(db: Db, id: string, actor: Actor): Promise<void> {
  if (!UUID.test(id)) throw new AppError("NOT_FOUND", "That category does not exist");
  await db.$transaction(async (tx) => {
    const c = await tx.forumCategory.findUnique({ where: { id } });
    if (!c) throw new AppError("NOT_FOUND", "That category does not exist");
    await tx.forumCategory.delete({ where: { id } });
    await writeAudit(tx, { ...actor, action: "forum.category.delete", targetType: "forum_category", targetId: id, details: { slug: c.slug } });
  });
}
export async function addDefaultCategories(db: Db, actor: Actor): Promise<number> {
  if ((await db.forumCategory.count()) > 0) throw new AppError("INVALID_STATE", "There are categories already");
  const rows = [{ slug: "announcements", name: "Announcements", description: "News from the staff", position: 0, staffOnly: true }, { slug: "general", name: "General", description: "Talk about anything", position: 1, staffOnly: false }, { slug: "help", name: "Help and questions", description: "Ask the community", position: 2, staffOnly: false }, { slug: "suggestions", name: "Suggestions", description: "Ideas for the server", position: 3, staffOnly: false }];
  await db.$transaction(async (tx) => { await tx.forumCategory.createMany({ data: rows }); await writeAudit(tx, { ...actor, action: "forum.category.defaults", targetType: "forum" }); });
  return rows.length;
}

// ---------------------------------------------------------------- reading
export async function listCategories(db: Db) {
  const cats = await db.forumCategory.findMany({ orderBy: [{ position: "asc" }, { name: "asc" }], include: { _count: { select: { threads: true } } } });
  const last = await Promise.all(cats.map((c) => db.forumThread.findFirst({ where: { categoryId: c.id }, orderBy: { lastPostAt: "desc" }, select: { id: true, title: true, lastPostAt: true } })));
  return cats.map((c, i) => ({ ...c, threadCount: c._count.threads, last: last[i] }));
}
export async function listThreads(db: Db, slug: string, page = 1) {
  const category = await db.forumCategory.findUnique({ where: { slug } });
  if (!category) return null;
  const p = Math.max(1, Math.min(Math.floor(page) || 1, 10_000));
  const [threads, total] = await Promise.all([
    db.forumThread.findMany({ where: { categoryId: category.id }, orderBy: [{ pinned: "desc" }, { lastPostAt: "desc" }], skip: (p - 1) * PAGE_SIZE, take: PAGE_SIZE }),
    db.forumThread.count({ where: { categoryId: category.id } }),
  ]);
  return { category, threads, page: p, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)) };
}
export async function getThread(db: Db, id: string, page = 1) {
  if (!UUID.test(id)) return null;
  const thread = await db.forumThread.findUnique({ where: { id }, include: { category: true } });
  if (!thread) return null;
  const p = Math.max(1, Math.min(Math.floor(page) || 1, 10_000));
  const posts = await db.forumPost.findMany({ where: { threadId: id }, orderBy: { createdAt: "asc" }, skip: (p - 1) * PAGE_SIZE, take: PAGE_SIZE });
  return { thread, posts, page: p, pages: Math.max(1, Math.ceil(thread.postCount / PAGE_SIZE)) };
}

// ---------------------------------------------------------------- writing (signed-in, linked players)
function body(raw: string): string {
  const b = clean(raw).replace(/\r\n/g, "\n").trim();
  if (b.length < 1) throw new AppError("VALIDATION", "Write something first");
  if (b.length > POST_MAX) throw new AppError("VALIDATION", `Posts can be up to ${POST_MAX} characters`);
  return b;
}
async function gate(db: Db, who: PosterCtx, now: Date) {
  if (!(await forumEnabled(db))) throw new AppError("INVALID_STATE", "The forum is switched off");
  await consume(db, `forum:post:${who.userId}`, 6, 600, now);
}

export async function createThread(db: Db, who: PosterCtx, i: { categorySlug: string; title: string; body: string }, now: Date = new Date()) {
  await gate(db, who, now);
  const title = clean(i.title).trim().replace(/\s+/g, " ");
  if (title.length < 3 || title.length > 100) throw new AppError("VALIDATION", "The title must be 3 to 100 characters");
  const text = body(i.body);
  const cat = await db.forumCategory.findUnique({ where: { slug: i.categorySlug } });
  if (!cat) throw new AppError("NOT_FOUND", "That category does not exist");
  if (cat.staffOnly && !who.isAdmin) throw new AppError("FORBIDDEN", "Only staff can start threads here");
  return db.$transaction(async (tx) => {
    const th = await tx.forumThread.create({ data: { categoryId: cat.id, userId: who.userId, authorName: who.username, title, postCount: 1, createdAt: now, lastPostAt: now } });
    await tx.forumPost.create({ data: { threadId: th.id, userId: who.userId, authorName: who.username, body: text, createdAt: now } });
    return th;
  });
}
export async function replyToThread(db: Db, who: PosterCtx, threadId: string, text: string, now: Date = new Date()) {
  await gate(db, who, now);
  if (!UUID.test(threadId)) throw new AppError("NOT_FOUND", "That thread does not exist");
  const b = body(text);
  return db.$transaction(async (tx) => {
    const th = await tx.forumThread.findUnique({ where: { id: threadId }, include: { category: true } });
    if (!th) throw new AppError("NOT_FOUND", "That thread does not exist");
    if (th.locked && !who.isAdmin) throw new AppError("INVALID_STATE", "This thread is locked");
    if (th.category.staffOnly && !who.isAdmin) throw new AppError("FORBIDDEN", "Only staff can reply here");
    const post = await tx.forumPost.create({ data: { threadId, userId: who.userId, authorName: who.username, body: b, createdAt: now } });
    await tx.forumThread.update({ where: { id: threadId }, data: { postCount: { increment: 1 }, lastPostAt: now } });
    return post;
  });
}
export async function editPost(db: Db, who: PosterCtx, postId: string, text: string, now: Date = new Date()) {
  if (!UUID.test(postId)) throw new AppError("NOT_FOUND", "That post does not exist");
  const b = body(text);
  const post = await db.forumPost.findUnique({ where: { id: postId }, include: { thread: true } });
  if (!post) throw new AppError("NOT_FOUND", "That post does not exist");
  if (post.userId !== who.userId && !who.isAdmin) throw new AppError("FORBIDDEN", "You can only edit your own posts");
  if (post.thread.locked && !who.isAdmin) throw new AppError("INVALID_STATE", "This thread is locked");
  await db.forumPost.update({ where: { id: postId }, data: { body: b, editedAt: now } });
  return post.threadId;
}

// ---------------------------------------------------------------- moderation (admins) and own-post delete
export async function deletePost(db: Db, who: PosterCtx, postId: string): Promise<{ threadGone: boolean; categorySlug: string; threadId: string }> {
  if (!UUID.test(postId)) throw new AppError("NOT_FOUND", "That post does not exist");
  return db.$transaction(async (tx) => {
    const post = await tx.forumPost.findUnique({ where: { id: postId }, include: { thread: { include: { category: true } } } });
    if (!post) throw new AppError("NOT_FOUND", "That post does not exist");
    if (post.userId !== who.userId && !who.isAdmin) throw new AppError("FORBIDDEN", "You can only delete your own posts");
    const first = await tx.forumPost.findFirst({ where: { threadId: post.threadId }, orderBy: { createdAt: "asc" }, select: { id: true } });
    const out = { categorySlug: post.thread.category.slug, threadId: post.threadId };
    if (first?.id === postId) {   // deleting the opening post removes the thread
      await tx.forumThread.delete({ where: { id: post.threadId } });
      if (who.isAdmin) await writeAudit(tx, { actorUserId: who.userId, action: "forum.thread.delete", targetType: "forum_thread", targetId: post.threadId, details: { title: post.thread.title } });
      return { ...out, threadGone: true };
    }
    await tx.forumPost.delete({ where: { id: postId } });
    await tx.forumThread.update({ where: { id: post.threadId }, data: { postCount: { decrement: 1 } } });
    if (who.isAdmin) await writeAudit(tx, { actorUserId: who.userId, action: "forum.post.delete", targetType: "forum_post", targetId: postId });
    return { ...out, threadGone: false };
  });
}
export async function moderateThread(db: Db, who: PosterCtx, threadId: string, what: "pin" | "unpin" | "lock" | "unlock"): Promise<void> {
  if (!who.isAdmin) throw new AppError("FORBIDDEN", "Staff only");
  if (!UUID.test(threadId)) throw new AppError("NOT_FOUND", "That thread does not exist");
  const data = what === "pin" ? { pinned: true } : what === "unpin" ? { pinned: false } : what === "lock" ? { locked: true } : { locked: false };
  const r = await db.forumThread.updateMany({ where: { id: threadId }, data });
  if (r.count !== 1) throw new AppError("NOT_FOUND", "That thread does not exist");
  await writeAudit(db, { actorUserId: who.userId, action: `forum.thread.${what}`, targetType: "forum_thread", targetId: threadId });
}
