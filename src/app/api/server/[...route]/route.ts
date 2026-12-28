import { handleServerApi } from "../../../../api/server-api.ts";
import { getPrisma } from "../../../../lib/db.ts";
import { serverSecret } from "../../../../lib/server-secret.ts";
import { cmpVersion, pluginAsWebVersion } from "../../../../lib/version.ts";
import { getLicenseStatus, licenseRequired, reasonText } from "../../../../services/license.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request): Promise<Response> {
  // No valid license: the plugin gets a clear answer (it shows it in the console) and nothing else works.
  const lic = await getLicenseStatus(getPrisma());
  // The "license" route is the one thing that must work without a license (it is how an admin types the key in-game).
  if (licenseRequired() && !lic.licensed && !new URL(req.url).pathname.endsWith("/license")) {
    return Response.json({ ok: false, error: { code: "LICENSE_REQUIRED", message: `NovaVault is not licensed: ${reasonText(lic.reason)}` } }, { status: 402 });
  }
  // A plugin newer than the license allows is refused the same way (plugin 6.N.P counts as website 5.N.P).
  if (licenseRequired() && lic.licensed && lic.maxVersion && !new URL(req.url).pathname.endsWith("/license")) {
    const pv = pluginAsWebVersion((/^NovaVault-Plugin\/([0-9.]+)/.exec(req.headers.get("user-agent") ?? "") ?? [])[1] ?? "");
    if (pv && cmpVersion(pv, lic.maxVersion) > 0) {
      return Response.json({ ok: false, error: { code: "LICENSE_REQUIRED", message: `NovaVault is not licensed: ${reasonText("update_key_needed")}` } }, { status: 402 });
    }
  }
  return handleServerApi(getPrisma(), req, { secret: serverSecret() });
}
export const GET = POST; // the handler itself answers 405 for anything but POST
