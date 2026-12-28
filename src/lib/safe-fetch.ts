import dns from "node:dns/promises";
import https from "node:https";
import net from "node:net";
import { AppError } from "./errors.ts";
import { pinnedLookup } from "../services/skins.ts";
import { isPrivateAddress } from "../services/server-info.ts";

/**
 * A fetch() look-alike for addresses an admin typed in: https only, the name must resolve to a public address (and we connect to
 * exactly that address), no redirects, 64 KB answer limit, 8 second limit. Used for custom sign-in providers.
 */
export async function safeFetch(rawUrl: string, init: { method?: string; headers?: Record<string, string>; body?: string } = {}): Promise<Response> {
  let u: URL;
  try { u = new URL(rawUrl); } catch { throw new AppError("VALIDATION", "Bad link"); }
  if (u.protocol !== "https:" || u.username || u.password || (u.port && u.port !== "443")) throw new AppError("VALIDATION", "Only normal https links are allowed");
  const host = u.hostname.replace(/^\[|\]$/g, "");
  const addrs = net.isIP(host) ? [{ address: host, family: net.isIP(host) }] : await dns.lookup(host, { all: true }).catch(() => []);
  const ok = addrs.find((a) => !isPrivateAddress(a.address));
  if (!ok) throw new AppError("VALIDATION", "Could not reach that address");
  const body = init.body ?? "";
  return new Promise<Response>((resolve, reject) => {
    const req = https.request({
      host, port: 443, path: u.pathname + u.search, method: init.method ?? "GET", timeout: 8000, lookup: pinnedLookup(ok),
      headers: { accept: "application/json", "user-agent": "NovaVault/1", ...(init.headers ?? {}), ...(body ? { "content-length": String(Buffer.byteLength(body)) } : {}) },
    }, (res) => {
      const chunks: Buffer[] = []; let n = 0;
      res.on("data", (c: Buffer) => { n += c.length; if (n > 65536) { req.destroy(); reject(new AppError("VALIDATION", "That address answered with too much data")); } else chunks.push(c); });
      res.on("end", () => resolve(new Response(Buffer.concat(chunks), { status: res.statusCode ?? 500 })));
      res.on("error", () => reject(new AppError("INTERNAL", "Could not read the answer")));
    });
    req.on("timeout", () => { req.destroy(); reject(new AppError("INTERNAL", "The address took too long to answer")); });
    req.on("error", () => reject(new AppError("INTERNAL", "Could not reach that address")));
    req.end(body || undefined);
  });
}
