import { timingSafeEqual } from "node:crypto";
import { cookies, headers } from "next/headers";
import { getPrisma } from "../lib/db.ts";
import { AppError } from "../lib/errors.ts";
import { consume } from "../lib/rate-limit.ts";
import { flashUrl } from "../lib/flash.ts";
import { siteOrigin } from "../services/connect.ts";
import { fetchExternalProfile, getProviderConfig, linkAccount, type ProviderId } from "../services/oauth-link.ts";
import { clientContext, currentAuth, OAUTH_STATE_COOKIE, safeMessage } from "./session.ts";

const go = (to: string) => new Response(null, { status: 303, headers: { location: to, "cache-control": "no-store", "referrer-policy": "no-referrer" } });
const same = (a: string, b: string) => a.length === b.length && a.length > 0 && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** The provider sends the person back here after they press Authorize. */
export async function oauthCallback(req: Request, provider: ProviderId): Promise<Response> {
  const url = new URL(req.url);
  const jar = await cookies();
  const expected = jar.get(OAUTH_STATE_COOKIE())?.value ?? "";
  jar.delete(OAUTH_STATE_COOKIE());   // one try per click
  try {
    const auth = await currentAuth();
    if (!auth) throw new AppError("UNAUTHORIZED", "Please sign in, then press the Link button again.");
    if (url.searchParams.get("error")) throw new AppError("VALIDATION", "Linking was cancelled.");
    if (!same(`${provider}:${url.searchParams.get("state") ?? ""}`, expected)) throw new AppError("VALIDATION", "That link expired or did not start here. Press the Link button again.");
    const db = getPrisma(), ctx = await clientContext();
    await consume(db, `oauth:cb:${auth.user.id}`, 10, 3600);
    const cfg = await getProviderConfig(db, provider);
    if (!cfg.enabled) throw new AppError("VALIDATION", `Linking with ${cfg.label} is not turned on.`);
    const h = await headers();
    const origin = siteOrigin(process.env, h.get("x-forwarded-host") ?? h.get("host"), h.get("x-forwarded-proto"));
    const profile = await fetchExternalProfile(cfg, origin, url.searchParams.get("code") ?? "");
    await linkAccount(db, auth.user.id, provider, profile, ctx);
    return go(flashUrl("/settings", "ok", `${cfg.label} linked: ${profile.name}`));
  } catch (e) { return go(flashUrl("/settings", "e", safeMessage(e))); }
}
