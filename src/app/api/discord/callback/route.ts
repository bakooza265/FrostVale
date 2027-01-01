import { oauthCallback } from "../../../../web/oauth-callback.ts";

export const dynamic = "force-dynamic";

/** Discord sends the person back here after they press Authorize (this address was already set in Discord by 6.51.0 setups). */
export const GET = (req: Request) => oauthCallback(req, "discord");
