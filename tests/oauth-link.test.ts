import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { createTestDb, type TestDb } from "./helpers/db.ts";
import { registerUser } from "../src/services/auth.ts";
import { DEV_DOCS } from "../src/services/devdocs.ts";
import { authorizeUrl, enabledProviders, fetchExternalProfile, getProviderConfig, linkAccount, linksOf, redirectUri, saveProviderConfig, unlinkAccount, type ProviderConfig } from "../src/services/oauth-link.ts";

let t: TestDb;
beforeAll(async () => { t = await createTestDb(); });
afterAll(async () => { await t.close(); });
const PW = "A-long-secret-pass-1";
const NOENV = {} as NodeJS.ProcessEnv;
const D_ID = "123456789012345678", D_SECRET = "s".repeat(32);
const G_ID = "1234567890-abcdefg.apps.googleusercontent.com", G_SECRET = "GOCSPX-" + "g".repeat(24);
let n = 0;
async function user() {
  n += 1;
  const r = await registerUser(t.prisma, { minecraftUsername: `Oauth${n}Pl`, accountType: "OFFLINE", password: PW, confirmPassword: PW, displayName: `Oauth ${n}` } as never);
  return r.user.id;
}
/** A pretend provider: "goodcode" gives a token, the token gives the profile. Remembers every address called. */
function fake(profile: Record<string, unknown>, secret: string) {
  const calls: string[] = [];
  const fetchImpl = async (url: string, init?: RequestInit) => {
    const u = new URL(url);
    calls.push(u.hostname + u.pathname);
    if (/token\/revoke$|\/revoke$/.test(u.pathname)) return new Response("{}", { status: 200 });
    if (/token$/.test(u.pathname)) {
      const body = String(init?.body);
      return body.includes("code=goodcode") && body.includes(`client_secret=${secret}`) ? new Response(JSON.stringify({ access_token: "tok123" }), { status: 200 }) : new Response(JSON.stringify({ error: "invalid_grant" }), { status: 400 });
    }
    return (init?.headers as Record<string, string>).authorization === "Bearer tok123" ? new Response(JSON.stringify(profile), { status: 200 }) : new Response("{}", { status: 401 });
  };
  return { fetchImpl, calls };
}
const cfgOf = async (p: "discord" | "google" | "custom"): Promise<ProviderConfig> => getProviderConfig(t.prisma, p, NOENV);

describe("account linking: setup", () => {
  it("Google and Custom start OFF; Discord is on once configured (as in 6.47.0); the Admin switch works", async () => {
    expect((await enabledProviders(t.prisma, NOENV)).length).toBe(0);
    await saveProviderConfig(t.prisma, "discord", { enabled: true, clientId: D_ID, clientSecret: D_SECRET });
    await saveProviderConfig(t.prisma, "google", { enabled: false, clientId: G_ID, clientSecret: G_SECRET });
    expect(await cfgOf("google")).toMatchObject({ configured: true, enabled: false });
    expect((await enabledProviders(t.prisma, NOENV)).map((c) => c.provider)).toEqual(["discord"]);
    await saveProviderConfig(t.prisma, "google", { enabled: true, clientId: G_ID, clientSecret: "" });   // secret kept
    expect((await cfgOf("google")).clientSecret).toBe(G_SECRET);
    expect((await enabledProviders(t.prisma, NOENV)).map((c) => c.provider)).toEqual(["discord", "google"]);
    await saveProviderConfig(t.prisma, "discord", { enabled: false, clientId: D_ID, clientSecret: "" });
    expect((await cfgOf("discord")).enabled).toBe(false);
    await saveProviderConfig(t.prisma, "google", { enabled: true, clientId: "", clientSecret: "" });   // empty id = clear and off
    expect(await cfgOf("google")).toMatchObject({ configured: false, enabled: false, clientSecret: "" });
  });
  it("refuses wrong-looking values and the host settings win", async () => {
    await expect(saveProviderConfig(t.prisma, "discord", { enabled: true, clientId: "abc", clientSecret: D_SECRET })).rejects.toThrow(/Client ID/);
    await expect(saveProviderConfig(t.prisma, "google", { enabled: true, clientId: G_ID, clientSecret: "short" })).rejects.toThrow(/Client Secret/);
    await expect(saveProviderConfig(t.prisma, "google", { enabled: true, clientId: G_ID, clientSecret: "" })).rejects.toThrow(/paste the Google Client Secret/);
    await saveProviderConfig(t.prisma, "google", { enabled: true, clientId: G_ID, clientSecret: G_SECRET });
    const env = { NOVAVAULT_GOOGLE_CLIENT_ID: "999-env.apps.googleusercontent.com", NOVAVAULT_GOOGLE_CLIENT_SECRET: "GOCSPX-envsecretvalue1" } as unknown as NodeJS.ProcessEnv;
    expect(await getProviderConfig(t.prisma, "google", env)).toMatchObject({ clientId: "999-env.apps.googleusercontent.com", fromEnv: true, enabled: true });
  });
  it("custom provider: needs its links, only https, and is off until switched on", async () => {
    const custom = { label: "Twitch", authorizeUrl: "https://id.twitch.example/authorize", tokenUrl: "https://id.twitch.example/token", userinfoUrl: "https://api.twitch.example/me", scope: "openid", idField: "data.id", nameField: "data.login" };
    await expect(saveProviderConfig(t.prisma, "custom", { enabled: true, clientId: "abc123", clientSecret: "secret1" })).rejects.toThrow(/links/);
    await expect(saveProviderConfig(t.prisma, "custom", { enabled: true, clientId: "abc123", clientSecret: "secret1", custom: { ...custom, tokenUrl: "http://id.twitch.example/token" } })).rejects.toThrow(/https/);
    await expect(saveProviderConfig(t.prisma, "custom", { enabled: true, clientId: "abc123", clientSecret: "secret1", custom: { ...custom, userinfoUrl: "https://user:pw@x.example/me" } })).rejects.toThrow(/https/);
    await expect(saveProviderConfig(t.prisma, "custom", { enabled: true, clientId: "abc123", clientSecret: "secret1", custom: { ...custom, idField: "a b" } })).rejects.toThrow(/Id field/);
    await expect(saveProviderConfig(t.prisma, "custom", { enabled: true, clientId: "abc123", clientSecret: "secret1", custom: { ...custom, label: "<b>" + "x".repeat(30) } })).rejects.toThrow(/Button name/);
    await saveProviderConfig(t.prisma, "custom", { enabled: false, clientId: "abc123", clientSecret: "secret1", custom });
    expect(await cfgOf("custom")).toMatchObject({ label: "Twitch", configured: true, enabled: false });
    await saveProviderConfig(t.prisma, "custom", { enabled: true, clientId: "abc123", clientSecret: "", custom });
    expect((await cfgOf("custom")).enabled).toBe(true);
  });
  it("redirect addresses: Discord keeps its old one, the others are /api/oauth/callback/<name>", () => {
    expect(redirectUri("https://a.b/", "discord")).toBe("https://a.b/api/discord/callback");
    expect(redirectUri("https://a.b", "google")).toBe("https://a.b/api/oauth/callback/google");
    expect(redirectUri("https://a.b", "custom")).toBe("https://a.b/api/oauth/callback/custom");
  });
});

describe("account linking: sign-in steps", () => {
  it("builds each provider's sign-in address with the right permission and no e-mail", async () => {
    await saveProviderConfig(t.prisma, "discord", { enabled: true, clientId: D_ID, clientSecret: D_SECRET });
    await saveProviderConfig(t.prisma, "google", { enabled: true, clientId: G_ID, clientSecret: G_SECRET });
    const d = new URL(authorizeUrl(await cfgOf("discord"), "https://shop.example.net/", "S1"));
    expect(d.origin + d.pathname).toBe("https://discord.com/oauth2/authorize"); expect(d.searchParams.get("scope")).toBe("identify");
    expect(d.searchParams.get("redirect_uri")).toBe("https://shop.example.net/api/discord/callback"); expect(d.searchParams.get("state")).toBe("S1");
    const g = new URL(authorizeUrl(await cfgOf("google"), "https://shop.example.net", "S2"));
    expect(g.origin + g.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth"); expect(g.searchParams.get("scope")).toBe("openid profile");
    expect(g.searchParams.get("client_id")).toBe(G_ID); expect(g.searchParams.get("redirect_uri")).toBe("https://shop.example.net/api/oauth/callback/google");
    expect(g.searchParams.get("scope")).not.toMatch(/email/);
  });
  it("Discord: id and name, token cancelled afterwards; wrong code/secret/odd answers refused", async () => {
    const cfg = await cfgOf("discord");
    const d = fake({ id: "987654321098765432", username: "cooluser", global_name: "Cool User" }, D_SECRET);
    expect(await fetchExternalProfile(cfg, "https://x.y", "goodcode", d.fetchImpl)).toEqual({ id: "987654321098765432", name: "Cool User" });
    await new Promise((r) => setTimeout(r, 10));
    expect(d.calls).toEqual(["discord.com/api/v10/oauth2/token", "discord.com/api/v10/users/@me", "discord.com/api/v10/oauth2/token/revoke"]);
    await expect(fetchExternalProfile(cfg, "https://x.y", "wrongcode", d.fetchImpl)).rejects.toThrow(/Discord did not accept/);
    await expect(fetchExternalProfile(cfg, "https://x.y", "bad code!", d.fetchImpl)).rejects.toThrow(/did not accept/);
    await expect(fetchExternalProfile({ ...cfg, clientSecret: "w".repeat(32) }, "https://x.y", "goodcode", d.fetchImpl)).rejects.toThrow(/did not accept/);
    await expect(fetchExternalProfile(cfg, "https://x.y", "goodcode", fake({ id: "5", username: "x" }, D_SECRET).fetchImpl)).rejects.toThrow(/did not accept/);
    expect((await fetchExternalProfile(cfg, "https://x.y", "goodcode", fake({ id: "987654321098765433", username: "<b>Evil\u0007</b>" }, D_SECRET).fetchImpl)).name).toBe("bEvil/b");
    await expect(fetchExternalProfile(cfg, "https://x.y", "goodcode", (async () => { throw new Error("offline"); }) as never)).rejects.toThrow(/Could not reach Discord/);
  });
  it("Google: uses sub and name from Google's own addresses", async () => {
    const cfg = await cfgOf("google");
    const g = fake({ sub: "109876543210987654321", name: "Gina Example", email: "gina@example.com" }, G_SECRET);
    expect(await fetchExternalProfile(cfg, "https://x.y", "goodcode", g.fetchImpl)).toEqual({ id: "109876543210987654321", name: "Gina Example" });
    await new Promise((r) => setTimeout(r, 10));
    expect(g.calls).toEqual(["oauth2.googleapis.com/token", "openidconnect.googleapis.com/v1/userinfo", "oauth2.googleapis.com/revoke"]);
    await expect(fetchExternalProfile(cfg, "https://x.y", "goodcode", fake({ name: "no id" }, G_SECRET).fetchImpl)).rejects.toThrow(/Google did not accept/);
  });
  it("Custom: reads the configured fields (dotted paths) and never needs an e-mail", async () => {
    const cfg = await cfgOf("custom");
    const c = fake({ data: { id: 4242, login: "streamer_x" } }, "secret1");
    expect(await fetchExternalProfile(cfg, "https://x.y", "goodcode", c.fetchImpl)).toEqual({ id: "4242", name: "streamer_x" });
    expect(c.calls[0]).toBe("id.twitch.example/token"); expect(c.calls[1]).toBe("api.twitch.example/me");
    await expect(fetchExternalProfile(cfg, "https://x.y", "goodcode", fake({ id: "no-path" }, "secret1").fetchImpl)).rejects.toThrow(/Twitch did not accept/);
    await expect(fetchExternalProfile(cfg, "https://x.y", "goodcode", fake({ data: { id: "bad id with spaces", login: "x" } }, "secret1").fetchImpl)).rejects.toThrow(/did not accept/);
  });
  it("the custom provider's real fetcher refuses private and non-https addresses", async () => {
    const { safeFetch } = await import("../src/lib/safe-fetch.ts");
    await expect(safeFetch("http://example.com/x")).rejects.toThrow(/https/);
    await expect(safeFetch("https://127.0.0.1/x")).rejects.toThrow(/Could not reach/);
    await expect(safeFetch("https://10.1.2.3/x")).rejects.toThrow(/Could not reach/);
    await expect(safeFetch("https://localhost/x")).rejects.toThrow(/Could not reach/);
    await expect(safeFetch("https://user:pw@example.com/x")).rejects.toThrow(/https/);
  });
});

describe("account linking: database", () => {
  it("links per provider, one outside account per website account, replaces, unlinks, and cleans up with the user", async () => {
    const a = await user(), b = await user();
    await linkAccount(t.prisma, a, "discord", { id: "111111111111111111", name: "First" });
    await linkAccount(t.prisma, a, "google", { id: "g-1", name: "Gina" });
    expect(Object.keys(await linksOf(t.prisma, a)).sort()).toEqual(["discord", "google"]);
    await linkAccount(t.prisma, a, "discord", { id: "111111111111111111", name: "Renamed" });
    expect((await linksOf(t.prisma, a)).discord?.name).toBe("Renamed");
    await expect(linkAccount(t.prisma, b, "discord", { id: "111111111111111111", name: "Thief" })).rejects.toThrow(/already linked/);
    await linkAccount(t.prisma, b, "google", { id: "111111111111111111", name: "Same id, other provider is fine" });
    await linkAccount(t.prisma, a, "discord", { id: "222222222222222222", name: "Other" });
    await linkAccount(t.prisma, b, "discord", { id: "111111111111111111", name: "Now free" });
    await unlinkAccount(t.prisma, a, "discord");
    expect((await linksOf(t.prisma, a)).discord).toBeUndefined();
    await expect(unlinkAccount(t.prisma, a, "discord")).rejects.toThrow(/No account/);
    const audit = JSON.stringify(await t.prisma.adminAuditLog.findMany({ where: { action: { startsWith: "oauth_link." } } }));
    expect(audit).toContain("oauth_link.link"); expect(audit).not.toContain(D_SECRET); expect(audit).not.toContain(G_SECRET);
    await t.prisma.user.delete({ where: { id: b } });
    expect(await t.prisma.linkedAccount.count({ where: { userId: b } })).toBe(0);
  });
  it("the docs page exists and the Google tutorial is in it", () => {
    const d = DEV_DOCS.find((x) => x.slug === "linking");
    expect(d?.file).toBe("linking.md");
    const text = readFileSync(new URL("../content/dev-docs/linking.md", import.meta.url), "utf8");
    expect(text).toContain("console.cloud.google.com"); expect(text).toContain("/api/oauth/callback/google"); expect(text).toMatch(/off by default/i);
  });
});
