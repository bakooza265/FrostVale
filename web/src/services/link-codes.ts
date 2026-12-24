import { randomInt } from "node:crypto";
import type { Db, DbOrTx } from "../lib/db.ts";
import { writeAudit } from "../lib/audit.ts";
import { sha256 } from "./sessions.ts";
import { AppError } from "../lib/errors.ts";
import { getSetting, setSetting } from "./settings.ts";

/** The start of every in-game code unless the admin changes it (Admin > Site settings > General), e.g. ABXMCTSP-7K3Q-9XMD-2WPF. */
export const DEFAULT_LINK_CODE_PREFIX = "ABXMCTSP";
/** Old name, kept so existing imports keep working. */
export const LINK_CODE_PREFIX = DEFAULT_LINK_CODE_PREFIX;
export const LINK_CODE_LENGTH = 12;
export const LINK_CODE_TTL_MS = 15 * 60 * 1000;
export const LINK_PREFIX_KEY = "link.code_prefix";
/** No 0/1/I/O: easy to read aloud and to type. 32 symbols => 60 bits of randomness. */
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** Letters and digits only, 2 to 12 characters. Lower case is turned into upper case. Empty = back to the default. */
export function validateLinkCodePrefix(raw: string): string {
  const p = String(raw ?? "").trim().toUpperCase();
  if (p === "") return DEFAULT_LINK_CODE_PREFIX;
  if (!/^[A-Z0-9]{2,12}$/.test(p)) throw new AppError("VALIDATION", "The code start must be 2 to 12 letters or digits (no spaces or dashes), for example NOVA or ABXMC");
  return p;
}

export async function getLinkCodePrefix(db: DbOrTx): Promise<string> {
  const v = await getSetting(db, LINK_PREFIX_KEY);
  try { return v ? validateLinkCodePrefix(v) : DEFAULT_LINK_CODE_PREFIX; } catch { return DEFAULT_LINK_CODE_PREFIX; }
}

export async function saveLinkCodePrefix(db: Db, raw: string, actor: { actorUserId?: string | null; actorLabel?: string | null }): Promise<string> {
  const p = validateLinkCodePrefix(raw);
  await db.$transaction(async (tx) => {
    await setSetting(tx, LINK_PREFIX_KEY, p);
    await writeAudit(tx, { ...actor, action: "site.link_prefix.save", details: { prefix: p } });
  });
  return p;
}

export function generateLinkCode(prefix: string = DEFAULT_LINK_CODE_PREFIX): string {
  let body = "";
  for (let i = 0; i < LINK_CODE_LENGTH; i++) body += ALPHABET[randomInt(ALPHABET.length)];
  return `${prefix}-${body.slice(0, 4)}-${body.slice(4, 8)}-${body.slice(8, 12)}`;
}

/**
 * Accepts what a person might type (lower case, spaces, missing dashes). Returns the canonical form.
 * The current prefix is the one shown; the original default is still accepted, so a code made before the prefix was changed keeps working.
 */
export function normalizeLinkCode(raw: string, prefix: string = DEFAULT_LINK_CODE_PREFIX): string {
  const compact = String(raw ?? "").toUpperCase().replace(/[\s-]/g, "");
  for (const p of new Set([prefix, DEFAULT_LINK_CODE_PREFIX])) {
    if (!compact.startsWith(p)) continue;
    const body = compact.slice(p.length);
    if (body.length === LINK_CODE_LENGTH && [...body].every((c) => ALPHABET.includes(c))) return `${p}-${body.slice(0, 4)}-${body.slice(4, 8)}-${body.slice(8, 12)}`;
  }
  throw new AppError("VALIDATION", `That is not a valid code. Codes look like ${prefix}-XXXX-XXXX-XXXX`);
}

export function hashLinkCode(rawOrCanonical: string, prefix: string = DEFAULT_LINK_CODE_PREFIX): string {
  return sha256(normalizeLinkCode(rawOrCanonical, prefix));
}
