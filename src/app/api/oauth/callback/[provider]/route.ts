import { oauthCallback } from "../../../../../web/oauth-callback.ts";
import { isProvider } from "../../../../../services/oauth-link.ts";

export const dynamic = "force-dynamic";

/** Google (and the custom provider) send the person back here after they press Allow: /api/oauth/callback/google, /api/oauth/callback/custom. */
export async function GET(req: Request, ctx: { params: Promise<{ provider: string }> }) {
  const { provider } = await ctx.params;
  if (!isProvider(provider) || provider === "discord") return new Response("Not found", { status: 404 });
  return oauthCallback(req, provider);
}
