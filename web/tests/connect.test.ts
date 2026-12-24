import { describe, expect, it } from "vitest";
import { connectInfo, revealSecret, siteOrigin } from "../src/services/connect.ts";

const SECRET = "a".repeat(40);

describe("connect page helper", () => {
  it("uses SITE_URL, drops the trailing slash", () => {
    expect(siteOrigin({ SITE_URL: "https://store.example.org/" } as unknown as NodeJS.ProcessEnv, "x.vercel.app", "https")).toBe("https://store.example.org");
  });
  it("falls back to the address the page was opened on, also when SITE_URL is the placeholder", () => {
    expect(siteOrigin({ SITE_URL: "https://example.com" } as unknown as NodeJS.ProcessEnv, "my-store.vercel.app", "https")).toBe("https://my-store.vercel.app");
    expect(siteOrigin({} as unknown as NodeJS.ProcessEnv, "localhost:3000", "http")).toBe("http://localhost:3000");
  });
  it("never prints the secret unless NOVAVAULT_SHOW_SECRET is on", () => {
    const env = { NOVAVAULT_SERVER_SECRET: SECRET, SITE_URL: "https://s.example.org" } as unknown as NodeJS.ProcessEnv;
    const hidden = connectInfo(env, null, null);
    expect(hidden.command).toBe("nvsetup https://s.example.org YOUR-SECRET main");
    expect(hidden.yaml).not.toContain(SECRET);
    expect(hidden.revealed).toBe(false);
    const shown = connectInfo({ ...env, NOVAVAULT_SHOW_SECRET: "on" } as unknown as NodeJS.ProcessEnv, null, null, "survival");
    expect(shown.command).toBe(`nvsetup https://s.example.org ${SECRET} survival`);
    expect(shown.revealed).toBe(true);
    expect(shown.secretOk).toBe(true);
  });
  it("accepts the old secret name and rejects odd server names", () => {
    const env = { TOKENSTORE_SERVER_SECRET: SECRET, SITE_URL: "https://s.example.org", NOVAVAULT_SHOW_SECRET: "yes" } as unknown as NodeJS.ProcessEnv;
    expect(connectInfo(env, null, null, "bad name!").command.endsWith(" main")).toBe(true);
    expect(connectInfo(env, null, null).secretSet).toBe(true);
  });
  it("flags a missing or short secret", () => {
    expect(connectInfo({} as unknown as NodeJS.ProcessEnv, "h.com", "https").secretSet).toBe(false);
    expect(connectInfo({ NOVAVAULT_SERVER_SECRET: "short" } as unknown as NodeJS.ProcessEnv, "h.com", "https").secretOk).toBe(false);
    expect(revealSecret({} as unknown as NodeJS.ProcessEnv)).toBe(false);
  });
});
