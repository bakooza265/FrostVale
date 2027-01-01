import { getPrisma } from "../../../../../lib/db.ts";
import { currentAuth } from "../../../../../web/session.ts";
import { readClipFile } from "../../../../../services/clips.ts";

export const dynamic = "force-dynamic";
const CHUNK = 4 * 1024 * 1024;

/** Streams an uploaded clip video. Only clips that are visible to everyone (admins can also see hidden ones). Supports Range, so seeking works. */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const db = getPrisma();
  const shown = await db.clip.findFirst({ where: { fileId: id, published: true }, select: { id: true } }).catch(() => null);
  if (!shown) {
    const a = await currentAuth();
    if (!a || a.user.role !== "ADMIN") return new Response("Not found", { status: 404 });
  }
  const meta = await db.clipFile.findUnique({ where: { id }, select: { size: true } }).catch(() => null);
  if (!meta) return new Response("Not found", { status: 404 });
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("range") ?? "");
  let start = 0, end = Math.min(meta.size - 1, CHUNK - 1), partial = false;
  if (range && (range[1] !== "" || range[2] !== "")) {
    partial = true;
    if (range[1] === "") { start = Math.max(0, meta.size - Number(range[2])); end = meta.size - 1; }
    else { start = Number(range[1]); end = range[2] === "" ? Math.min(meta.size - 1, start + CHUNK - 1) : Math.min(Number(range[2]), meta.size - 1, start + CHUNK - 1); }
    if (start >= meta.size || start > end) return new Response(null, { status: 416, headers: { "content-range": `bytes */${meta.size}` } });
  }
  const r = await readClipFile(db, id, start, end);
  if (!r) return new Response("Not found", { status: 404 });
  const headers: Record<string, string> = { "content-type": r.type, "accept-ranges": "bytes", "content-length": String(r.chunk.length), "cache-control": "public, max-age=3600", "x-content-type-options": "nosniff", "content-disposition": "inline" };
  if (partial || r.chunk.length < r.size) { headers["content-range"] = `bytes ${start}-${start + r.chunk.length - 1}/${r.size}`; return new Response(new Uint8Array(r.chunk), { status: 206, headers }); }
  return new Response(new Uint8Array(r.chunk), { status: 200, headers });
}
