import { getPrisma } from "../../../../../lib/db.ts";
import { currentAuth } from "../../../../../web/session.ts";
import { exportLanguage } from "../../../../../services/languages.ts";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: { params: Promise<{ code: string }> }): Promise<Response> {
  const auth = await currentAuth().catch(() => null);
  if (!auth || auth.user.role !== "ADMIN" || auth.user.status !== "ACTIVE") return new Response("Not found", { status: 404 });
  const { code } = await ctx.params;
  try {
    const json = await exportLanguage(getPrisma(), code);
    return new Response(json, { headers: { "content-type": "application/json; charset=utf-8", "content-disposition": `attachment; filename="novavault-lang-${code.replace(/[^a-z0-9-]/g, "")}.json"`, "cache-control": "no-store" } });
  } catch { return new Response("Not found", { status: 404 }); }
}
