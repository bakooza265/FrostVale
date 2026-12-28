import { describe, expect, it } from "vitest";
import { isTvUserAgent, tvPref, tvOn } from "../src/lib/tv.ts";

const FIRE_TV = "Mozilla/5.0 (Linux; Android 9; AFTMM Build/PS7233; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/114.0 Mobile Safari/537.36";
const FIRE_SILK = "Mozilla/5.0 (Linux; Android 7.1.2; AFTT Build/NS6265) AppleWebKit/537.36 (KHTML, like Gecko) Silk/101.3 like Chrome/101.0 Safari/537.36";
const PC = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";
const PHONE = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36";

describe("TV mode", () => {
  it("is automatic for Fire TV and smart TVs, not for PCs and phones", () => {
    expect(isTvUserAgent(FIRE_TV)).toBe(true); expect(isTvUserAgent(FIRE_SILK)).toBe(true);
    expect(isTvUserAgent("Mozilla/5.0 (SMART-TV; Linux; Tizen 6.0) AppleWebKit/537.36")).toBe(true);
    expect(isTvUserAgent(PC)).toBe(false); expect(isTvUserAgent(PHONE)).toBe(false); expect(isTvUserAgent("")).toBe(false);
  });
  it("the cookie wins over detection", () => {
    expect(tvOn(tvPref("on"), PC)).toBe(true);
    expect(tvOn(tvPref("off"), FIRE_TV)).toBe(false);
    expect(tvOn(tvPref(undefined), FIRE_TV)).toBe(true);
    expect(tvPref("weird")).toBe("auto");
  });
});
