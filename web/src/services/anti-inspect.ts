import type { Db } from "../lib/db.ts";
import { writeAudit } from "../lib/audit.ts";
import { getSetting, setSetting } from "./settings.ts";

/**
 * Optional "anti inspect" for the public pages (Admin > Site settings > General). It only makes casual poking harder
 * (right click, F12 and the usual shortcuts, and a blur while the developer tools are docked open). It is NOT security:
 * everything the browser shows is downloadable, and the real protection is that prices and commands are decided on the server.
 * Admins never get it, so they can still debug their own site.
 */
const KEY = "site.anti_inspect";
export const getAntiInspect = async (db: Db): Promise<boolean> => (await getSetting(db, KEY)) === "1";

export async function saveAntiInspect(db: Db, on: boolean, actor: { actorUserId?: string | null; actorLabel?: string | null }): Promise<boolean> {
  await db.$transaction(async (tx) => {
    await setSetting(tx, KEY, on ? "1" : "0");
    await writeAudit(tx, { ...actor, action: "site.anti_inspect.save", details: { on } });
  });
  return on;
}
