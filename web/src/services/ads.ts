import type { Db } from "../lib/db.ts";
import { writeAudit } from "../lib/audit.ts";
import { AppError } from "../lib/errors.ts";
import { getSetting, setSetting } from "./settings.ts";

/**
 * Ads and the ad-blocker wall. Both only ever apply to the pages in "pages" (default: just /vote). Everywhere else there are
 * no ads and no wall. Admins never see the wall. The ad code the owner pastes is shown inside a sandboxed frame, so it can
 * not read the site's cookies or touch the page around it.
 * Honest limit: the wall is a nudge. A blocker-detection trick can be got around by a determined visitor.
 */
export interface AdConfig { pages: string[]; blockAdblock: boolean; adHtml: string; adHeight: number }
export const AD_DEFAULTS: AdConfig = { pages: ["/vote"], blockAdblock: false, adHtml: "", adHeight: 120 };
const KEY = "site.ads";
export const MAX_AD_PAGES = 20, MAX_AD_HTML = 4000;

export function normalizePath(raw: string): string | null {
  let p = raw.trim().toLowerCase();
  if (!p) return null;
  if (!p.startsWith("/")) p = `/${p}`;
  p = p.replace(/\/+/g, "/");
  if (p.length > 1) p = p.replace(/\/$/, "");
  if (!/^\/[a-z0-9/_-]*$/.test(p) || p.length > 64) return null;
  if (/^\/(admin|login|register|api)(\/|$)/.test(p)) return null;   // the owner's own pages can never be walled off
  return p;
}

export function parsePages(text: string): string[] {
  const out: string[] = [];
  for (const line of text.split(/[\n,]/)) {
    if (!line.trim()) continue;
    const p = normalizePath(line);
    if (!p) throw new AppError("VALIDATION", `"${line.trim().slice(0, 40)}" is not a page path I can use. Use something like /vote or /news (letters, digits, - and _ only; admin, login, register and api pages are not allowed).`);
    if (!out.includes(p)) out.push(p);
  }
  if (out.length > MAX_AD_PAGES) throw new AppError("VALIDATION", `At most ${MAX_AD_PAGES} pages`);
  return out;
}

export const pageMatches = (pages: readonly string[], path: string): boolean => {
  const p = path.toLowerCase().split("?")[0]!.replace(/\/$/, "") || "/";
  return pages.some((x) => p === x || p.startsWith(`${x}/`));
};

export async function getAdConfig(db: Db): Promise<AdConfig> {
  const raw = await getSetting(db, KEY);
  if (!raw) return { ...AD_DEFAULTS, pages: [...AD_DEFAULTS.pages] };
  try {
    const o = JSON.parse(raw) as Partial<AdConfig>;
    const pages = Array.isArray(o.pages) ? o.pages.map((x) => normalizePath(String(x))).filter((x): x is string => !!x) : AD_DEFAULTS.pages;
    return { pages, blockAdblock: !!o.blockAdblock, adHtml: String(o.adHtml ?? "").slice(0, MAX_AD_HTML), adHeight: Math.min(600, Math.max(50, Math.round(Number(o.adHeight) || AD_DEFAULTS.adHeight))) };
  } catch { return { ...AD_DEFAULTS, pages: [...AD_DEFAULTS.pages] }; }
}

export async function saveAdConfig(db: Db, p: { pagesText: string; blockAdblock: boolean; adHtml: string; adHeight: number }, actor: { actorUserId?: string | null; actorLabel?: string | null }): Promise<AdConfig> {
  const adHtml = p.adHtml.trim();
  if (adHtml.length > MAX_AD_HTML) throw new AppError("VALIDATION", `The ad code is too long (max ${MAX_AD_HTML} characters)`);
  const h = Number(p.adHeight);
  if (!Number.isFinite(h) || h < 50 || h > 600) throw new AppError("VALIDATION", "Ad height must be 50 to 600 pixels");
  const pages = parsePages(p.pagesText);
  const v: AdConfig = { pages, blockAdblock: !!p.blockAdblock, adHtml, adHeight: Math.round(h) };
  await db.$transaction(async (tx) => {
    await setSetting(tx, KEY, JSON.stringify(v));
    await writeAudit(tx, { ...actor, action: "site.ads.save", details: { pages, blockAdblock: v.blockAdblock, hasAd: !!adHtml } });
  });
  return v;
}
