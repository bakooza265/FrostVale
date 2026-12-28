import https from "node:https";
import dns from "node:dns/promises";
import net from "node:net";
import { createHmac } from "node:crypto";
import type { Db, DbOrTx } from "../lib/db.ts";
import { AppError } from "../lib/errors.ts";
import { writeAudit, type AuditEntry } from "../lib/audit.ts";
import { getSetting, setSetting } from "./settings.ts";
import { pinnedLookup } from "./skins.ts";
import { isPrivateAddress } from "./server-info.ts";

/**
 * Where messages for the staff go. Every feature that needs to tell someone something is a "topic" here, and each topic
 * can be sent a different way (or switched off), changed any time from Admin > Alerts:
 *   webhook = a Discord webhook link          bot = a Discord bot (token + channel id)
 *   custom  = any https address that receives JSON (your own bot, Slack bridge, n8n, a script in any language)
 * To add a new thing that needs a webhook or bot, add one line to TOPICS and call notify(db, "<topic>", ...).
 */
type Actor = Omit<AuditEntry, "action">;
export const TOPICS = {
  p2w_request: "A player asks for pay-to-win tokens",
} as const;
export type Topic = keyof typeof TOPICS;
export type Mode = "off" | "webhook" | "bot" | "custom";
export const MODES: Mode[] = ["off", "webhook", "bot", "custom"];
export interface Route { mode: Mode; webhook: string; channelId: string; customUrl: string; customSecret: string }
const EMPTY: Route = { mode: "off", webhook: "", channelId: "", customUrl: "", customSecret: "" };

export const CFG_KEY = "notify.config", BOT_KEY = "notify.bot_token";
const WEBHOOK = /^https:\/\/(?:discord|discordapp)\.com\/api\/webhooks\/\d{5,25}\/[A-Za-z0-9_-]{20,120}$/;
const CHANNEL = /^\d{5,25}$/;
const BOT_TOKEN = /^[A-Za-z0-9._-]{30,120}$/;

export async function getRoutes(db: DbOrTx): Promise<Record<Topic, Route>> {
  let raw: Record<string, Partial<Route>> = {};
  try { raw = JSON.parse((await getSetting(db, CFG_KEY)) ?? "{}"); } catch { raw = {}; }
  const out = {} as Record<Topic, Route>;
  for (const t of Object.keys(TOPICS) as Topic[]) {
    const r = raw[t] ?? {};
    out[t] = { ...EMPTY, ...r, mode: MODES.includes(r.mode as Mode) ? (r.mode as Mode) : "off" };
  }
  return out;
}
export const botTokenSet = async (db: DbOrTx): Promise<boolean> => Boolean(await getSetting(db, BOT_KEY));

function check(r: Route): Route {
  const c: Route = { mode: r.mode, webhook: r.webhook.trim(), channelId: r.channelId.trim(), customUrl: r.customUrl.trim(), customSecret: r.customSecret.trim().slice(0, 100) };
  if (c.mode === "webhook" && !WEBHOOK.test(c.webhook)) throw new AppError("VALIDATION", "That is not a Discord webhook link (https://discord.com/api/webhooks/123.../abc...)");
  if (c.mode === "bot" && !CHANNEL.test(c.channelId)) throw new AppError("VALIDATION", "The channel id is only digits (right-click the channel in Discord > Copy Channel ID)");
  if (c.mode === "custom") {
    let u: URL; try { u = new URL(c.customUrl); } catch { throw new AppError("VALIDATION", "The custom address is not a valid link"); }
    if (u.protocol !== "https:" || u.username || u.password) throw new AppError("VALIDATION", "The custom address must start with https://");
  }
  return c;
}

/** Saves the way for each topic. `botToken`: undefined/"" keeps the saved one, "-" removes it. */
export async function saveRoutes(db: Db, routes: Partial<Record<Topic, Route>>, botToken: string | undefined, actor: Actor): Promise<void> {
  const cur = await getRoutes(db);
  const next = { ...cur };
  for (const t of Object.keys(routes) as Topic[]) if (t in TOPICS && routes[t]) next[t] = check(routes[t]!);
  const tok = (botToken ?? "").trim();
  if (tok && tok !== "-" && !BOT_TOKEN.test(tok)) throw new AppError("VALIDATION", "That does not look like a Discord bot token");
  if ((Object.values(next) as Route[]).some((r) => r.mode === "bot") && !tok && !(await botTokenSet(db))) throw new AppError("VALIDATION", "Paste the bot token to use the bot way");
  await db.$transaction(async (tx) => {
    await setSetting(tx, CFG_KEY, JSON.stringify(next));
    if (tok === "-") await setSetting(tx, BOT_KEY, ""); else if (tok) await setSetting(tx, BOT_KEY, tok);
    await writeAudit(tx, { ...actor, action: "notify.config", details: Object.fromEntries(Object.entries(next).map(([k, v]) => [k, v.mode])) });
  });
}

export interface Outgoing { url: string; headers: Record<string, string>; body: string }
export type Sender = (o: Outgoing) => Promise<{ ok: boolean; status: number }>;

/** https POST that only connects to public addresses (the address is checked, then used as-is), no redirects, 6 s limit. */
export const safePost: Sender = async (o) => {
  let u: URL; try { u = new URL(o.url); } catch { throw new AppError("VALIDATION", "Bad link"); }
  if (u.protocol !== "https:" || u.username || u.password || (u.port && u.port !== "443")) throw new AppError("VALIDATION", "Only normal https links are allowed");
  const host = u.hostname.replace(/^\[|\]$/g, "");
  const addrs = net.isIP(host) ? [{ address: host, family: net.isIP(host) }] : await dns.lookup(host, { all: true }).catch(() => []);
  const ok = addrs.find((a) => !isPrivateAddress(a.address));
  if (!ok) throw new AppError("VALIDATION", "Could not reach that address");
  return new Promise((resolve, reject) => {
    const req = https.request({ host, port: 443, path: u.pathname + u.search, method: "POST", timeout: 6000, lookup: pinnedLookup(ok), headers: { ...o.headers, "content-length": String(Buffer.byteLength(o.body)) } },
      (res) => { res.resume(); res.on("end", () => resolve({ ok: (res.statusCode ?? 500) >= 200 && (res.statusCode ?? 500) < 300, status: res.statusCode ?? 0 })); });
    req.on("timeout", () => { req.destroy(); reject(new AppError("INTERNAL", "The address took too long to answer")); });
    req.on("error", () => reject(new AppError("INTERNAL", "Could not reach that address")));
    req.end(o.body);
  });
};

const clean = (s: string, n: number) => s.replace(/[`@*_~|>\\]/g, "").slice(0, n);

/**
 * Sends one message for a topic the way the admin chose. Returns false when the topic is switched off (nothing sent),
 * throws when it is on but delivery failed.
 */
export async function notify(db: DbOrTx, topic: Topic, msg: { title: string; fields: Record<string, string> }, send: Sender = safePost): Promise<boolean> {
  const r = (await getRoutes(db))[topic];
  if (r.mode === "off") return false;
  const lines = [`**${clean(msg.title, 100)}**`, ...Object.entries(msg.fields).map(([k, v]) => `${clean(k, 30)}: ${clean(v, 200)}`)];
  const text = lines.join("\n").slice(0, 1800);
  let o: Outgoing;
  if (r.mode === "webhook") o = { url: r.webhook, headers: { "content-type": "application/json" }, body: JSON.stringify({ username: "NovaVault", content: text, allowed_mentions: { parse: [] } }) };
  else if (r.mode === "bot") {
    const tok = await getSetting(db, BOT_KEY);
    if (!tok) throw new AppError("INVALID_STATE", "The Discord bot token is missing (Admin > Alerts)");
    o = { url: `https://discord.com/api/v10/channels/${r.channelId}/messages`, headers: { "content-type": "application/json", authorization: `Bot ${tok}` }, body: JSON.stringify({ content: text, allowed_mentions: { parse: [] } }) };
  } else {
    const body = JSON.stringify({ topic, title: msg.title, text, fields: msg.fields, time: new Date().toISOString() });
    const headers: Record<string, string> = { "content-type": "application/json" };
    if (r.customSecret) headers["x-novavault-signature"] = createHmac("sha256", r.customSecret).update(body).digest("hex");
    o = { url: r.customUrl, headers, body };
  }
  let res; try { res = await send(o); } catch (e) { if (e instanceof AppError) throw e; throw new AppError("INTERNAL", "Could not send the alert"); }
  if (!res.ok) throw new AppError("INTERNAL", `The alert was refused (error ${res.status}). Tell the staff.`);
  return true;
}
