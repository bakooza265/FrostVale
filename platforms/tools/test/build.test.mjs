import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { parseArgs, metadataVersions, pickFabricApi, pickNeoForge, pickForge, pickLatest, neoforgePrefix, bundleParts, mergeBundle } from "../build.mjs";

const xml = (...v) => `<metadata><versioning><versions>${v.map((x) => `<version>${x}</version>`).join("")}</versions></versioning></metadata>`;

test("arguments", () => {
  assert.deepEqual(parseArgs(["fabric", "--mc", "26.3", "--offline", "--fabric-api", "0.1+26.3"]), { platform: "fabric", opts: { mc: "26.3", offline: true, "fabric-api": "0.1+26.3" } });
});
test("version picking", () => {
  assert.deepEqual(metadataVersions(xml("1", "2")), ["1", "2"]);
  assert.equal(pickFabricApi(xml("0.100.0+1.21.4", "0.130.0+26.3", "0.131.0+26.3", "0.140.0+26.4"), "26.3"), "0.131.0+26.3");
  assert.equal(pickFabricApi(xml("0.100.0+1.21.4"), "26.3"), null);
  assert.equal(neoforgePrefix("1.21.4"), "21.4."); assert.equal(neoforgePrefix("26.3"), "26.3.");
  assert.equal(pickNeoForge(xml("26.3.1", "26.3.2-beta", "26.4.1"), "26.3"), "26.3.1");   // stable preferred over beta
  assert.equal(pickNeoForge(xml("26.3.2-beta"), "26.3"), "26.3.2-beta");                   // only a beta exists: use it
  assert.equal(pickForge(xml("1.21.4-54.0.1", "26.3-60.1.0", "26.3-60.2.0"), "26.3"), "60.2.0");
  assert.equal(pickLatest(xml("0.15.0", "0.16.5", "0.17.0-beta.1")), "0.16.5");
});
test("bundle layout recognised", () => {
  const e = ["META-INF/MANIFEST.MF", "META-INF/versions/26.3/server-26.3.jar", "META-INF/libraries/a/b/c.jar", "META-INF/libraries.list", "net/minecraft/bundler/Main.class"];
  assert.deepEqual(bundleParts(e), { server: ["META-INF/versions/26.3/server-26.3.jar"], libs: ["META-INF/libraries/a/b/c.jar"] });
  assert.equal(bundleParts(["net/minecraft/server/Main.class"]), null);
});
test("merging a bundled server jar gives one jar with the classes of all parts (uses the JDK's jar tool)", { skip: spawnSync("jar", ["--version"]).error ? "no JDK here" : false }, () => {
  const t = fs.mkdtempSync(path.join(os.tmpdir(), "mc-"));
  const mk = (name, files) => { const d = path.join(t, name + "-src"); for (const [f, c] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), c); } const out = path.join(t, name + ".jar"); spawnSync("jar", ["--create", "--file", out, "-C", d, "."]); return out; };
  const server = mk("inner", { "net/minecraft/server/MinecraftServer.class": "x", "META-INF/MANIFEST.MF": "Manifest-Version: 1.0\n" });
  const lib = mk("lib", { "com/mojang/brigadier/CommandDispatcher.class": "y", "META-INF/ABC.SF": "sig" });
  const bundle = mk("bundle", { "net/minecraft/bundler/Main.class": "z", "META-INF/versions/9/server-9.jar": fs.readFileSync(server), "META-INF/libraries/x/lib.jar": fs.readFileSync(lib) });
  const out = mergeBundle(bundle, path.join(t, "work"));
  const names = spawnSync("jar", ["tf", out], { encoding: "utf8" }).stdout;
  assert.match(names, /net\/minecraft\/server\/MinecraftServer\.class/);
  assert.match(names, /com\/mojang\/brigadier\/CommandDispatcher\.class/);
  assert.doesNotMatch(names, /\.SF/);
});
