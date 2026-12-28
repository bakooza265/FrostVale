import crypto from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "./helpers/db.ts";
import { K, activateLicenseKey, checkToken, getLicenseStatus, licenseEnv, refreshLicense, resetLicenseCache } from "../src/services/license.ts";
import { setSetting } from "../src/services/settings.ts";

let t: TestDb;
const kp = crypto.generateKeyPairSync("ed25519");
const pub = kp.publicKey.export({ type: "spki", format: "der" }).subarray(-32).toString("base64");
const env = { NOVAVAULT_LICENSE_DEV: "1", NOVAVAULT_LICENSE_URL: "http://lic.test", NOVAVAULT_LICENSE_PUBKEY: pub } as unknown as NodeJS.ProcessEnv;
const KEY = "TSL-AAAA-BBBB-CCCC-DDDD";
const H = 3_600_000;

/** A pretend license server: signs what the real one would sign. */
function server(mode: "ok" | "revoked" | "down" | "replay" | "busy" | "otherkey" = "ok", extra: Record<string, unknown> = {}) {
  const calls: unknown[] = [];
  const fetchImpl = async (_url: string, init?: RequestInit) => {
    const req = JSON.parse(String(init?.body));
    calls.push(req);
    if (mode === "down") throw new Error("ECONNREFUSED");
    if (mode === "busy") return new Response("{}", { status: 503 });
    if (mode === "revoked") return new Response(JSON.stringify({ ok: false, reason: "revoked" }), { status: 403 });
    const signer = mode === "otherkey" ? crypto.generateKeyPairSync("ed25519").privateKey : kp.privateKey;
    const payload = JSON.stringify({ product: "novavault", licensee: "Cool Server", instance: req.instance, nonce: mode === "replay" ? "someoldnonce-0000" : req.nonce, expires: null, issuedAt: new Date().toISOString(), validUntil: new Date(Date.now() + 72 * H).toISOString(), ...extra });
    return new Response(JSON.stringify({ ok: true, payload, sig: crypto.sign(null, Buffer.from(payload), signer).toString("base64") }), { status: 200 });
  };
  return { fetchImpl, calls };
}

beforeAll(async () => { t = await createTestDb(); });
afterAll(async () => { await t.close(); });
beforeEach(async () => { resetLicenseCache(); await t.prisma.setting.deleteMany({ where: { key: { startsWith: "license." } } }); });

describe("license", () => {
  it("is not licensed without configuration or a key", async () => {
    expect((await getLicenseStatus(t.prisma, { env: {} as NodeJS.ProcessEnv, now: new Date() })).reason).toBe("not_configured");
    expect((await getLicenseStatus(t.prisma, { env, now: new Date() })).reason).toBe("no_key");
  });
  it("the dev override only works when switched on on purpose", () => {
    expect(licenseEnv({ NOVAVAULT_LICENSE_URL: "http://x", NOVAVAULT_LICENSE_PUBKEY: pub } as unknown as NodeJS.ProcessEnv).url).toBe("");
    expect(licenseEnv(env).url).toBe("http://lic.test");
  });
  it("activates with a good key and is licensed afterwards without asking again", async () => {
    const s = server();
    expect(await activateLicenseKey(t.prisma, KEY.toLowerCase(), { env, fetchImpl: s.fetchImpl })).toBeNull();
    const st = await getLicenseStatus(t.prisma, { env, now: new Date(), fetchImpl: s.fetchImpl });
    expect(st).toMatchObject({ licensed: true, licensee: "Cool Server" });
    expect(s.calls).toHaveLength(1);
  });
  it("refuses a malformed key without asking the server", async () => {
    const s = server();
    expect(await activateLicenseKey(t.prisma, "hello", { env, fetchImpl: s.fetchImpl })).toBe("unknown_key");
    expect(s.calls).toHaveLength(0);
  });
  it("a revoked answer switches the site off at once", async () => {
    await activateLicenseKey(t.prisma, KEY, { env, fetchImpl: server().fetchImpl });
    const later = new Date(Date.now() + 13 * H);
    const st = await getLicenseStatus(t.prisma, { env, now: later, fetchImpl: server("revoked").fetchImpl });
    expect(st).toMatchObject({ licensed: false, reason: "revoked" });
  });
  it("keeps working for a while when the license server is down, then stops", async () => {
    await activateLicenseKey(t.prisma, KEY, { env, fetchImpl: server().fetchImpl });
    const down = server("down");
    expect((await getLicenseStatus(t.prisma, { env, now: new Date(Date.now() + 13 * H), fetchImpl: down.fetchImpl })).licensed).toBe(true);
    expect((await getLicenseStatus(t.prisma, { env, now: new Date(Date.now() + 80 * H), fetchImpl: down.fetchImpl })).licensed).toBe(false);
  });
  it("a busy license server (503) is not treated as a refusal", async () => {
    await activateLicenseKey(t.prisma, KEY, { env, fetchImpl: server().fetchImpl });
    expect((await getLicenseStatus(t.prisma, { env, now: new Date(Date.now() + 13 * H), fetchImpl: server("busy").fetchImpl })).licensed).toBe(true);
  });
  it("rejects a replayed answer, an answer signed by someone else, and a tampered answer", async () => {
    expect(await activateLicenseKey(t.prisma, KEY, { env, fetchImpl: server("replay").fetchImpl })).toBe("bad_answer");
    expect(await activateLicenseKey(t.prisma, KEY, { env, fetchImpl: server("otherkey").fetchImpl })).toBe("bad_answer");
    const p = JSON.stringify({ product: "novavault", licensee: "A", instance: "i".repeat(10), nonce: "n", expires: null, issuedAt: "", validUntil: new Date(Date.now() + H).toISOString() });
    const sig = crypto.sign(null, Buffer.from(p), kp.privateKey).toString("base64");
    expect(checkToken({ payload: p, sig }, pub, "i".repeat(10), new Date())).toMatchObject({ ok: true });
    expect(checkToken({ payload: p.replace('"A"', '"B"'), sig }, pub, "i".repeat(10), new Date())).toMatchObject({ ok: false, reason: "bad_signature" });
    expect(checkToken({ payload: p, sig }, pub, "other-site-id", new Date())).toMatchObject({ ok: false, reason: "wrong_site" });
    expect(checkToken({ payload: p, sig }, pub, "i".repeat(10), new Date(Date.now() + 2 * H))).toMatchObject({ ok: false, reason: "stale" });
  });
  it("a copied database row from another site does not work", async () => {
    await activateLicenseKey(t.prisma, KEY, { env, fetchImpl: server().fetchImpl });
    await setSetting(t.prisma, K.instance, "a-different-site-id-1234");   // as if the token were pasted into another install
    const st = await getLicenseStatus(t.prisma, { env, now: new Date(), fetchImpl: server("down").fetchImpl });
    expect(st.licensed).toBe(false);
  });
  it("respects the expiry date in the signed answer", async () => {
    const past = new Date(Date.now() - H).toISOString();
    expect(await activateLicenseKey(t.prisma, KEY, { env, fetchImpl: server("ok", { expires: past }).fetchImpl })).toBe("bad_answer");
  });
  it("refreshLicense reports unreachable on network failure", async () => {
    await setSetting(t.prisma, K.key, KEY);
    expect(await refreshLicense(t.prisma, { env, fetchImpl: server("down").fetchImpl })).toBe("unreachable");
  });
});

describe("update keys", () => {
  /** A pretend license server that also knows /v1/update: the cap starts at `cap` and a good code raises it to `raiseTo`. */
  function capped(cap: string, raiseTo: string, goodCode = "UPD-AAAA-BBBB-CCCC-DDDD") {
    let max = cap, used = false;
    const calls: string[] = [];
    const fetchImpl = async (url: string, init?: RequestInit) => {
      const req = JSON.parse(String(init?.body));
      calls.push(url.replace("http://lic.test", ""));
      if (url.endsWith("/v1/update")) {
        if (req.code !== goodCode) return new Response(JSON.stringify({ ok: false, reason: "bad_update_key" }), { status: 403 });
        if (used) return new Response(JSON.stringify({ ok: false, reason: "update_key_used" }), { status: 403 });
        used = true; max = raiseTo; return new Response(JSON.stringify({ ok: true, maxVersion: max }), { status: 200 });
      }
      const payload = JSON.stringify({ product: "novavault", licensee: "Cool Server", instance: req.instance, nonce: req.nonce, expires: null, maxVersion: max, issuedAt: new Date().toISOString(), validUntil: new Date(Date.now() + 72 * H).toISOString() });
      return new Response(JSON.stringify({ ok: true, payload, sig: crypto.sign(null, Buffer.from(payload), kp.privateKey).toString("base64") }), { status: 200 });
    };
    return { fetchImpl, calls };
  }

  it("the version constant matches package.json", async () => {
    const { WEB_VERSION } = await import("../src/lib/version.ts");
    const pkg = JSON.parse((await import("node:fs")).readFileSync(new URL("../package.json", import.meta.url), "utf8"));
    expect(WEB_VERSION).toBe(pkg.version);
  });
  it("compares versions and maps plugin versions to website versions", async () => {
    const { cmpVersion, pluginAsWebVersion } = await import("../src/lib/version.ts");
    expect(cmpVersion("3.1.0", "3.2.0")).toBe(-1);
    expect(cmpVersion("3.100.0", "3.43.0")).toBe(1);
    expect(cmpVersion("3.2.0", "3.2.0")).toBe(0);
    expect(pluginAsWebVersion("6.7.3")).toBe("5.7.3");
    expect(pluginAsWebVersion("6.47.0-SNAPSHOT")).toBeNull();
  });
  it("a license that allows this version (or every version) stays licensed", async () => {
    const { WEB_VERSION } = await import("../src/lib/version.ts");
    await activateLicenseKey(t.prisma, KEY, { env, fetchImpl: capped(WEB_VERSION, "9.0.0").fetchImpl });
    expect(await getLicenseStatus(t.prisma, { env, now: new Date() })).toMatchObject({ licensed: true, maxVersion: WEB_VERSION });
    resetLicenseCache();
    await activateLicenseKey(t.prisma, KEY, { env, fetchImpl: server().fetchImpl });
    expect(await getLicenseStatus(t.prisma, { env, now: new Date() })).toMatchObject({ licensed: true, maxVersion: null });
  });
  it("a website newer than the license allows is switched off until the update key is used", async () => {
    const s = capped("5.1.0", "99.0.0");
    expect(await activateLicenseKey(t.prisma, KEY, { env, fetchImpl: s.fetchImpl })).toBeNull();   // the key itself is fine...
    const st = await getLicenseStatus(t.prisma, { env, now: new Date() });
    expect(st).toMatchObject({ licensed: false, reason: "update_key_needed", maxVersion: "5.1.0", licensee: "Cool Server" });
    const { applyUpdateKey } = await import("../src/services/license.ts");
    expect(await applyUpdateKey(t.prisma, "UPD-ZZZZ-ZZZZ-ZZZZ-ZZZZ", { env, fetchImpl: s.fetchImpl })).toBe("bad_update_key");
    expect(await applyUpdateKey(t.prisma, "not a key", { env, fetchImpl: s.fetchImpl })).toBe("bad_update_key");
    expect((await getLicenseStatus(t.prisma, { env, now: new Date() })).licensed).toBe(false);
    expect(await applyUpdateKey(t.prisma, "upd-aaaa-bbbb-cccc-dddd", { env, fetchImpl: s.fetchImpl })).toBeNull();
    expect(await getLicenseStatus(t.prisma, { env, now: new Date() })).toMatchObject({ licensed: true, maxVersion: "99.0.0" });
    expect(await applyUpdateKey(t.prisma, "UPD-AAAA-BBBB-CCCC-DDDD", { env, fetchImpl: s.fetchImpl })).toBe("update_key_used");
  });
  it("an unreachable license server is not a verdict on the update key", async () => {
    await setSetting(t.prisma, K.key, KEY);
    const { applyUpdateKey } = await import("../src/services/license.ts");
    expect(await applyUpdateKey(t.prisma, "UPD-AAAA-BBBB-CCCC-DDDD", { env, fetchImpl: server("down").fetchImpl })).toBe("unreachable");
    expect(await applyUpdateKey(t.prisma, "UPD-AAAA-BBBB-CCCC-DDDD", { env, fetchImpl: server("busy").fetchImpl })).toBe("unreachable");
  });
});
