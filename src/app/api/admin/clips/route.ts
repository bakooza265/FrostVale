import { getPrisma } from "../../../../lib/db.ts";
import { flashUrl } from "../../../../lib/flash.ts";
import { guard, safeMessage } from "../../../../web/session.ts";
import { AppError } from "../../../../lib/errors.ts";
import { saveClip, storeClipFile } from "../../../../services/clips.ts";
import { revalidatePath } from "next/cache";

export const dynamic = "force-dynamic";
const go = (path: string, kind: "ok" | "e", msg: string) => new Response(null, { status: 303, headers: { location: flashUrl(path, kind, msg) } });

/** Add or edit a clip, with an optional video file. Plain form post (no size limit of server actions); admins only. */
export async function POST(req: Request) {
  try {
    const form = await req.formData();
    const ctx = await guard(form);
    if (ctx.user.role !== "ADMIN" || ctx.user.status !== "ACTIVE") throw new AppError("FORBIDDEN", "Admins only");
    const db = getPrisma();
    const f = form.get("video");
    let fileId: string | null | undefined;
    if (f instanceof File && f.size > 0) fileId = await storeClipFile(db, new Uint8Array(await f.arrayBuffer()));
    const id = String(form.get("id") ?? "");
    try {
      await saveClip(db, id || null, {
        kind: String(form.get("kind") ?? ""), title: String(form.get("title") ?? ""), description: String(form.get("description") ?? ""), url: String(form.get("url") ?? ""),
        fileId, versionTag: String(form.get("versionTag") ?? ""), published: form.get("published") === "1", pinned: form.get("pinned") === "1",
      }, { actorUserId: ctx.user.id, actorLabel: ctx.user.minecraftUsername });
    } catch (e) {
      if (fileId) await db.clipFile.deleteMany({ where: { id: fileId } });   // do not leave an orphan upload behind
      throw e;
    }
    revalidatePath("/clips");
    return go("/admin/clips", "ok", id ? "Clip saved" : "Clip added");
  } catch (e) { return go("/admin/clips", "e", safeMessage(e)); }
}
