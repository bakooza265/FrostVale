import type { Db } from "../lib/db.ts";
import { writeAudit } from "../lib/audit.ts";
import { AppError } from "../lib/errors.ts";

type Actor = { actorUserId?: string | null; actorLabel?: string | null };
export const CLIP_KINDS = ["SNEAK_PEEK", "UPDATE"] as const;
export type ClipKind = (typeof CLIP_KINDS)[number];
export const CLIP_KIND_LABEL: Record<ClipKind, string> = { SNEAK_PEEK: "Sneak peek", UPDATE: "Update" };
const UUID = /^[0-9a-f-]{36}$/i;
const clean = (v: string) => v.replace(/[\u0000-\u0008\u000b-\u001f\u007f<>]/g, "").trim();

/** How the page shows a link: a YouTube player, the browser's own video player, or a plain button. */
export type ClipEmbed = { type: "youtube"; src: string } | { type: "video"; src: string } | { type: "link"; src: string };

export function parseClipUrl(raw: string): ClipEmbed {
  let u: URL;
  try { u = new URL(raw.trim()); } catch { throw new AppError("VALIDATION", "That is not a link. Paste the full address, starting with https://"); }
  if (u.protocol !== "https:") throw new AppError("VALIDATION", "The link must start with https://");
  if (u.username || u.password) throw new AppError("VALIDATION", "The link must not contain a login");
  const host = u.hostname.toLowerCase().replace(/^www\./, "");
  let yt: string | null = null;
  const isYt = host === "youtu.be" || host === "youtube.com" || host === "m.youtube.com" || host === "youtube-nocookie.com";
  if (host === "youtu.be") yt = u.pathname.slice(1).split("/")[0] ?? null;
  else if (host === "youtube.com" || host === "m.youtube.com" || host === "youtube-nocookie.com") {
    if (u.pathname === "/watch") yt = u.searchParams.get("v");
    else { const m = /^\/(?:shorts|embed|live)\/([^/?#]+)/.exec(u.pathname); yt = m?.[1] ?? null; }
  }
  if (isYt && yt === null) throw new AppError("VALIDATION", "That YouTube link has no video in it");
  if (yt !== null) {
    if (!/^[A-Za-z0-9_-]{6,20}$/.test(yt)) throw new AppError("VALIDATION", "That YouTube link has no video in it");
    return { type: "youtube", src: `https://www.youtube-nocookie.com/embed/${yt}` };
  }
  if (/\.(mp4|webm|ogg|mov)$/i.test(u.pathname)) return { type: "video", src: u.toString() };
  return { type: "link", src: u.toString() };
}

export interface ClipInput { kind: string; title: string; description?: string; url?: string; /** an id from storeClipFile */ fileId?: string | null; versionTag?: string; published: boolean; pinned: boolean }

// ---------------------------------------------------------------- uploaded videos
/** Upload limit in bytes. Default 50 MB (set NOVAVAULT_CLIP_MAX_MB to change). Vercel itself refuses requests over about 4.5 MB, so big files need the Hosting or Local package. */
export function maxClipBytes(): number { const mb = Number(process.env.NOVAVAULT_CLIP_MAX_MB); return Math.round((Number.isFinite(mb) && mb > 0 && mb <= 500 ? mb : 50) * 1024 * 1024); }
/** Looks at the first bytes, not the file name: only real MP4 / WebM files are kept. */
export function sniffVideo(b: Uint8Array): "video/mp4" | "video/webm" | null {
  if (b.length > 12 && b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70) return "video/mp4";
  if (b.length > 4 && b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return "video/webm";
  return null;
}
export async function storeClipFile(db: Db, bytes: Uint8Array): Promise<string> {
  if (bytes.length === 0) throw new AppError("VALIDATION", "The file is empty");
  if (bytes.length > maxClipBytes()) throw new AppError("VALIDATION", `The video is too big (limit ${Math.round(maxClipBytes() / 1048576)} MB)`);
  const type = sniffVideo(bytes);
  if (!type) throw new AppError("VALIDATION", "Only MP4 or WebM videos can be uploaded");
  const row = await db.clipFile.create({ data: { contentType: type, size: bytes.length, data: Buffer.from(bytes) }, select: { id: true } });
  return row.id;
}
/** One slice of a stored video for Range requests (the whole file is never loaded just to seek). */
export async function readClipFile(db: Db, id: string, start: number, endInclusive: number): Promise<{ type: string; size: number; chunk: Buffer } | null> {
  if (!UUID.test(id)) return null;
  const meta = await db.clipFile.findUnique({ where: { id }, select: { contentType: true, size: true } });
  if (!meta) return null;
  const s = Math.max(0, start), e = Math.min(endInclusive, meta.size - 1);
  if (s > e) return { type: meta.contentType, size: meta.size, chunk: Buffer.alloc(0) };
  const rows = await db.$queryRaw<{ c: Buffer }[]>`SELECT substring(data FROM ${s + 1}::int FOR ${e - s + 1}::int) AS c FROM clip_files WHERE id = ${id}::uuid`;
  return { type: meta.contentType, size: meta.size, chunk: rows[0]?.c ?? Buffer.alloc(0) };
}
function check(i: ClipInput) {
  const kind = i.kind.toUpperCase() as ClipKind;
  if (!CLIP_KINDS.includes(kind)) throw new AppError("VALIDATION", "Pick Sneak peek or Update");
  const title = clean(i.title).replace(/\s+/g, " ");
  if (title.length < 1 || title.length > 100) throw new AppError("VALIDATION", "The title must be 1 to 100 characters");
  const description = clean(i.description ?? "").slice(0, 1000) || null;
  const versionTag = clean(i.versionTag ?? "").slice(0, 32) || null;
  const url = (i.url ?? "").trim();
  if (url.length > 500) throw new AppError("VALIDATION", "The link is too long");
  if (url) parseClipUrl(url);
  const fileId = i.fileId && UUID.test(i.fileId) ? i.fileId : null;
  if (!url && !fileId) throw new AppError("VALIDATION", "Add a video link or upload a video file");
  return { kind, title, description, versionTag, url: url || null, published: i.published, pinned: i.pinned, fileId };
}

export async function saveClip(db: Db, id: string | null, input: ClipInput, actor: Actor) {
  let keep: string | null = null;   // editing only the text of a clip that has an uploaded video keeps that video
  if (id && UUID.test(id) && !input.fileId && !(input.url ?? "").trim()) keep = (await db.clip.findUnique({ where: { id }, select: { fileId: true } }))?.fileId ?? null;
  const d = check(keep ? { ...input, fileId: keep } : input);
  return db.$transaction(async (tx) => {
    let row;
    if (id) {
      const old = UUID.test(id) ? await tx.clip.findUnique({ where: { id } }) : null;
      if (!old) throw new AppError("NOT_FOUND", "That clip does not exist");
      row = await tx.clip.update({ where: { id }, data: d });
      if (old.fileId && old.fileId !== d.fileId) await tx.clipFile.deleteMany({ where: { id: old.fileId } });   // replaced by a link or a new file
    } else row = await tx.clip.create({ data: d });
    await writeAudit(tx, { ...actor, action: id ? "clip.edit" : "clip.create", targetType: "clip", targetId: row.id, details: { title: d.title, kind: d.kind } });
    return row;
  });
}

export async function deleteClip(db: Db, id: string, actor: Actor): Promise<void> {
  if (!UUID.test(id)) throw new AppError("NOT_FOUND", "That clip does not exist");
  await db.$transaction(async (tx) => {
    const c = await tx.clip.findUnique({ where: { id } });
    if (!c) throw new AppError("NOT_FOUND", "That clip does not exist");
    await tx.clip.delete({ where: { id } });
    if (c.fileId) await tx.clipFile.deleteMany({ where: { id: c.fileId } });
    await writeAudit(tx, { ...actor, action: "clip.delete", targetType: "clip", targetId: id, details: { title: c.title } });
  });
}

export async function listClips(db: Db, opts: { kind?: string; drafts?: boolean; take?: number } = {}) {
  const kind = opts.kind && (CLIP_KINDS as readonly string[]).includes(opts.kind.toUpperCase()) ? opts.kind.toUpperCase() : undefined;
  return db.clip.findMany({ where: { ...(opts.drafts ? {} : { published: true }), ...(kind ? { kind } : {}) }, orderBy: [{ pinned: "desc" }, { createdAt: "desc" }], take: Math.min(opts.take ?? 50, 200) });
}
