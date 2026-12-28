import type { DbOrTx } from "../lib/db.ts";
import { isUniqueViolation } from "../lib/db.ts";
import { AppError } from "../lib/errors.ts";
import { writeAudit } from "../lib/audit.ts";
import { safeFetch } from "../lib/safe-fetch.ts";
import { getSetting, setSetting } from "./settings.ts";

/**
 * Linking a website account with a Discord, Google or custom account ("Link ..." in Settings).
 * It uses the provider's own sign-in page (OAuth2): we never see a password, and we only keep the provider's account id and a display name
 * (no e-mail address). Each provider has its own switch in Admin. Google and Custom are OFF until an admin turns them on.
 */
export const PROVIDER_IDS = ["discord", "google", "custom"] as const;
export type ProviderId = (typeof PROVIDER_IDS)[number];
export const isProvider = (x: unknown): x is ProviderId => typeof x === "string" && (PROVIDER_IDS as readonly string[]).includes(x);

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export interface CustomConfig { label: string; authorizeUrl: string; tokenUrl: string; userinfoUrl: string; scope: string; idField: string; nameField: string }
export interface Endpoints { authorize: string; token: string; userinfo: string; scope: string; revoke?: string; extra: Record<string, string>; idField: string; nameFields: string[] }
export interface ProviderConfig {
  provider: ProviderId; label: string; clientId: string; clientSecret: string;
  configured: boolean;   // id and secret are present and look right
  enabled: boolean;      // an admin switched it on (and it is configured)
  fromEnv: boolean;
  endpoints: Endpoints | null;
  custom: CustomConfig | null;
}

const ID_RES: Record<ProviderId, RegExp> = { discord: /^[0-9]{15,25}$/, google: /^[A-Za-z0-9._-]{10,120}$/, custom: /^[\x21-\x7e]{1,200}$/ };
const SECRET_RES: Record<ProviderId, RegExp> = { discord: /^[A-Za-z0-9_-]{20,128}$/, google: /^[A-Za-z0-9_-]{10,128}$/, custom: /^[\x21-\x7e]{1,300}$/ };
const EXTERNAL_ID = /^[A-Za-z0-9._@:-]{1,64}$/;

const key = (p: ProviderId, what: "client_id" | "client_secret" | "enabled" | "cfg") => (p === "discord" && what !== "enabled" && what !== "cfg" ? `discord.${what}` : `oauth.${p}.${what}`);
const ENV: Record<ProviderId, [string, string]> = { discord: ["NOVAVAULT_DISCORD_CLIENT_ID", "NOVAVAULT_DISCORD_CLIENT_SECRET"], google: ["NOVAVAULT_GOOGLE_CLIENT_ID", "NOVAVAULT_GOOGLE_CLIENT_SECRET"], custom: ["NOVAVAULT_CUSTOM_CLIENT_ID", "NOVAVAULT_CUSTOM_CLIENT_SECRET"] };

const FIXED: Record<"discord" | "google", Endpoints & { label: string }> = {
  discord: { label: "Discord", authorize: "https://discord.com/oauth2/authorize", token: "https://discord.com/api/v10/oauth2/token", userinfo: "https://discord.com/api/v10/users/@me", scope: "identify", revoke: "https://discord.com/api/v10/oauth2/token/revoke", extra: { prompt: "consent" }, idField: "id", nameFields: ["global_name", "username"] },
  google: { label: "Google", authorize: "https://accounts.google.com/o/oauth2/v2/auth", token: "https://oauth2.googleapis.com/token", userinfo: "https://openidconnect.googleapis.com/v1/userinfo", scope: "openid profile", revoke: "https://oauth2.googleapis.com/revoke", extra: { prompt: "select_account" }, idField: "sub", nameFields: ["name", "given_name"] },
};

async function getCustom(db: DbOrTx): Promise<CustomConfig | null> {
  try {
    const raw = await getSetting(db, key("custom", "cfg"));
    if (!raw) return null;
    const j = JSON.parse(raw) as CustomConfig;
    return checkCustom(j);
  } catch { return null; }
}

const httpsUrl = (v: string, what: string): string => {
  let u: URL;
  try { u = new URL(v.trim()); } catch { throw new AppError("VALIDATION", `${what}: that is not a link`); }
  if (u.protocol !== "https:" || u.username || u.password || (u.port && u.port !== "443") || v.length > 300) throw new AppError("VALIDATION", `${what}: must be a normal https:// link`);
  return u.toString();
};
const field = (v: string, what: string): string => {
  const s = v.trim();
  if (!/^[A-Za-z0-9_.-]{1,40}$/.test(s)) throw new AppError("VALIDATION", `${what}: use letters, numbers, dots, dashes (for example "id" or "user.name")`);
  return s;
};
export function checkCustom(c: CustomConfig): CustomConfig {
  const label = String(c.label ?? "").replace(/[\u0000-\u001f\u007f<>]/g, "").trim();
  if (label.length < 1 || label.length > 24) throw new AppError("VALIDATION", "Button name: 1 to 24 characters (for example \"Twitch\")");
  const scope = String(c.scope ?? "").trim();
  if (!/^[A-Za-z0-9 _.:/-]{0,100}$/.test(scope)) throw new AppError("VALIDATION", "Scope: letters, numbers, spaces and . _ : / - only");
  return { label, authorizeUrl: httpsUrl(String(c.authorizeUrl ?? ""), "Authorize link"), tokenUrl: httpsUrl(String(c.tokenUrl ?? ""), "Token link"), userinfoUrl: httpsUrl(String(c.userinfoUrl ?? ""), "User info link"), scope, idField: field(String(c.idField ?? "id"), "Id field"), nameField: field(String(c.nameField ?? "name"), "Name field") };
}

/** NOVAVAULT_<PROVIDER>_CLIENT_ID / _SECRET set on the host win over what an admin saved. */
export async function getProviderConfig(db: DbOrTx, provider: ProviderId, env: NodeJS.ProcessEnv = process.env): Promise<ProviderConfig> {
  const [idVar, secretVar] = ENV[provider];
  const eId = (env[idVar] ?? "").trim(), eSecret = (env[secretVar] ?? "").trim();
  const fromEnv = ID_RES[provider].test(eId) && SECRET_RES[provider].test(eSecret) && eSecret.length >= (provider === "discord" ? 20 : 8);
  const clientId = fromEnv ? eId : ((await getSetting(db, key(provider, "client_id"))) ?? "").trim();
  const clientSecret = fromEnv ? eSecret : ((await getSetting(db, key(provider, "client_secret"))) ?? "").trim();
  const custom = provider === "custom" ? await getCustom(db) : null;
  const configured = ID_RES[provider].test(clientId) && SECRET_RES[provider].test(clientSecret) && (provider !== "custom" || custom !== null);
  const flag = await getSetting(db, key(provider, "enabled"));
  // Discord linking shipped before the switch existed: a configured Discord stays on until an admin switches it off. Google and Custom start OFF.
  const on = flag === "1" || (provider === "discord" && flag === null);
  const endpoints: Endpoints | null = provider === "custom"
    ? (custom ? { authorize: custom.authorizeUrl, token: custom.tokenUrl, userinfo: custom.userinfoUrl, scope: custom.scope, extra: {}, idField: custom.idField, nameFields: [custom.nameField] } : null)
    : FIXED[provider];
  return { provider, label: provider === "custom" ? (custom?.label ?? "Custom") : FIXED[provider].label, clientId, clientSecret, configured, enabled: configured && on, fromEnv, endpoints, custom };
}

export async function enabledProviders(db: DbOrTx, env: NodeJS.ProcessEnv = process.env): Promise<ProviderConfig[]> {
  const all = await Promise.all(PROVIDER_IDS.map((p) => getProviderConfig(db, p, env)));
  return all.filter((c) => c.enabled);
}

export interface SaveInput { enabled: boolean; clientId: string; clientSecret: string; custom?: CustomConfig }
/** Empty client id = clear everything and turn it off. An empty secret keeps the saved one. */
export async function saveProviderConfig(db: DbOrTx, provider: ProviderId, input: SaveInput, actor: { actorUserId?: string | null; actorLabel?: string | null } = {}): Promise<void> {
  const name = provider === "custom" ? "Custom" : FIXED[provider].label;
  const id = input.clientId.trim(), secret = input.clientSecret.trim();
  if (id === "") {
    for (const w of ["client_id", "client_secret"] as const) await setSetting(db, key(provider, w), "");
    await setSetting(db, key(provider, "enabled"), "0");
    if (provider === "custom") await setSetting(db, key("custom", "cfg"), "");
    await writeAudit(db, { ...actor, action: "oauth_link.off", targetType: "setting", details: { provider } });
    return;
  }
  const hint = provider === "discord" ? "a long number (15 to 25 digits)" : provider === "google" ? "like 123456-abc.apps.googleusercontent.com" : "letters and numbers, no spaces";
  if (!ID_RES[provider].test(id)) throw new AppError("VALIDATION", `${name} Client ID looks wrong. It is ${hint}.`);
  if (secret !== "" && !SECRET_RES[provider].test(secret)) throw new AppError("VALIDATION", `That does not look like a ${name} Client Secret. Copy it again (no spaces).`);
  const had = ((await getSetting(db, key(provider, "client_secret"))) ?? "").trim();
  if (secret === "" && had === "") throw new AppError("VALIDATION", `Also paste the ${name} Client Secret.`);
  if (provider === "custom") {
    if (!input.custom) throw new AppError("VALIDATION", "Fill in the custom provider's links first.");
    await setSetting(db, key("custom", "cfg"), JSON.stringify(checkCustom(input.custom)));
  }
  await setSetting(db, key(provider, "client_id"), id);
  if (secret !== "") await setSetting(db, key(provider, "client_secret"), secret);
  await setSetting(db, key(provider, "enabled"), input.enabled ? "1" : "0");
  await writeAudit(db, { ...actor, action: "oauth_link.config", targetType: "setting", details: { provider, enabled: input.enabled } });
}

export const redirectUri = (origin: string, provider: ProviderId) => `${origin.replace(/\/+$/, "")}${provider === "discord" ? "/api/discord/callback" : `/api/oauth/callback/${provider}`}`;

export function authorizeUrl(cfg: ProviderConfig, origin: string, state: string): string {
  if (!cfg.endpoints) throw new AppError("VALIDATION", "This sign-in is not set up.");
  const q = new URLSearchParams({ client_id: cfg.clientId, response_type: "code", scope: cfg.endpoints.scope, redirect_uri: redirectUri(origin, cfg.provider), state, ...cfg.endpoints.extra });
  const u = new URL(cfg.endpoints.authorize);
  for (const [k, v] of q) u.searchParams.set(k, v);
  return u.toString();
}

export interface ExternalProfile { id: string; name: string }
const clean = (s: string) => s.replace(/[\u0000-\u001f\u007f<>]/g, "").trim().slice(0, 64);
const pick = (o: unknown, path: string): string | null => {
  let cur: unknown = o;
  for (const part of path.split(".")) { if (cur && typeof cur === "object" && part in (cur as object)) cur = (cur as Record<string, unknown>)[part]; else return null; }
  return typeof cur === "string" || typeof cur === "number" ? String(cur) : null;
};

/** Trades the one-time code for the person's account id and name. Known providers: fixed hosts. Custom: public https addresses only. */
export async function fetchExternalProfile(cfg: ProviderConfig, origin: string, code: string, fetchImpl?: FetchLike): Promise<ExternalProfile> {
  const ep = cfg.endpoints;
  if (!ep) throw new AppError("VALIDATION", "This sign-in is not set up.");
  const f: FetchLike = fetchImpl ?? (cfg.provider === "custom"
    ? (url, init) => safeFetch(url, { method: init?.method, headers: init?.headers as Record<string, string>, body: init?.body ? String(init.body) : undefined })
    : (url, init) => fetch(url, init));
  const bad = new AppError("VALIDATION", `${cfg.label} did not accept the link. Please try again.`);
  const down = new AppError("VALIDATION", `Could not reach ${cfg.label}. Please try again in a minute.`);
  if (!/^[A-Za-z0-9._~/+-]{4,2048}$/.test(code)) throw bad;
  let token = "";
  try {
    const r = await f(ep.token, {
      method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" }, signal: AbortSignal.timeout(8000),
      body: new URLSearchParams({ client_id: cfg.clientId, client_secret: cfg.clientSecret, grant_type: "authorization_code", code, redirect_uri: redirectUri(origin, cfg.provider) }).toString(),
    });
    const j = (await r.json()) as { access_token?: string };
    if (!r.ok || typeof j.access_token !== "string" || j.access_token.length < 4 || j.access_token.length > 4000) throw bad;
    token = j.access_token;
  } catch (e) { if (e instanceof AppError && e !== down && e.message === bad.message) throw e; throw down; }
  try {
    const r = await f(ep.userinfo, { headers: { authorization: `Bearer ${token}`, accept: "application/json" }, signal: AbortSignal.timeout(8000) });
    const j = (await r.json()) as unknown;
    const id = pick(j, ep.idField);
    if (!r.ok || !id || !EXTERNAL_ID.test(id) || (cfg.provider === "discord" && !ID_RES.discord.test(id))) throw bad;
    let name = "";
    for (const nf of ep.nameFields) { const v = pick(j, nf); if (v && clean(v)) { name = clean(v); break; } }
    return { id, name: name || id };
  } catch (e) { if (e instanceof AppError && e.message === bad.message) throw e; throw down; }
  finally {   // we only needed the token once; best effort to cancel it
    if (ep.revoke) void f(ep.revoke, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, signal: AbortSignal.timeout(5000),
      body: new URLSearchParams({ client_id: cfg.clientId, client_secret: cfg.clientSecret, token }).toString() }).catch(() => {});
  }
}

export async function linkAccount(db: DbOrTx, userId: string, provider: ProviderId, p: ExternalProfile, ctx: { ip?: string | null } = {}, now = new Date()): Promise<void> {
  const label = provider === "custom" ? "account" : FIXED[provider].label;
  const taken = new AppError("VALIDATION", `That ${label} account is already linked to another website account.`);
  const other = await db.linkedAccount.findUnique({ where: { provider_externalId: { provider, externalId: p.id } }, select: { userId: true } });
  if (other && other.userId !== userId) throw taken;
  try {
    await db.linkedAccount.upsert({ where: { userId_provider: { userId, provider } }, create: { userId, provider, externalId: p.id, name: p.name, linkedAt: now }, update: { externalId: p.id, name: p.name, linkedAt: now } });
  } catch (e) { if (isUniqueViolation(e)) throw taken; throw e; }
  await writeAudit(db, { actorUserId: userId, action: "oauth_link.link", targetType: "user", targetId: userId, ip: ctx.ip ?? null, details: { provider, externalId: p.id } });
}

export async function unlinkAccount(db: DbOrTx, userId: string, provider: ProviderId, ctx: { ip?: string | null } = {}): Promise<void> {
  const row = await db.linkedAccount.findUnique({ where: { userId_provider: { userId, provider } } });
  if (!row) throw new AppError("VALIDATION", "No account is linked.");
  await db.linkedAccount.delete({ where: { id: row.id } });
  await writeAudit(db, { actorUserId: userId, action: "oauth_link.unlink", targetType: "user", targetId: userId, ip: ctx.ip ?? null, details: { provider, externalId: row.externalId } });
}

export async function linksOf(db: DbOrTx, userId: string): Promise<Partial<Record<ProviderId, { name: string; linkedAt: Date }>>> {
  const rows = await db.linkedAccount.findMany({ where: { userId } });
  const out: Partial<Record<ProviderId, { name: string; linkedAt: Date }>> = {};
  for (const r of rows) if (isProvider(r.provider)) out[r.provider] = { name: r.name, linkedAt: r.linkedAt };
  return out;
}
