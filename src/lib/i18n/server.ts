import { cookies } from "next/headers";
import { getPrisma } from "../db.ts";
import { fill, getLangs, webTable } from "../../services/languages.ts";
import type { WebKey } from "./en.ts";

export const LANG_COOKIE = "ts_lang";
export type T = (key: WebKey, vars?: Record<string, string | number>) => string;

/** The visitor's language (cookie, else the site default) and a t() for it. Never throws: the site works even if this fails. */
export async function getT(): Promise<{ t: T; lang: string; options: { code: string; name: string }[] }> {
  try {
    const l = await getLangs(getPrisma());
    const asked = (await cookies()).get(LANG_COOKIE)?.value ?? "";
    const lang = l.packs[asked]?.enabled ? asked : l.defaultWeb;
    const table = webTable(l, lang);
    return { t: (k, v) => fill(table[k] ?? k, v), lang, options: Object.values(l.packs).filter((p) => p.enabled).map((p) => ({ code: p.code, name: p.name })) };
  } catch {
    const { EN } = await import("./en.ts");
    return { t: (k, v) => fill(EN[k] ?? k, v), lang: "en", options: [{ code: "en", name: "English" }] };
  }
}
