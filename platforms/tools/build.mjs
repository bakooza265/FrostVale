// Builds one NovaVault platform jar with Maven. You normally run build-<platform>.bat / .sh, which call this.
//   node tools/build.mjs <velocity|bungee|sponge|fabric|neoforge|forge> [--mc 26.3] [--fabric-api X] [--fabric-loader X] [--neoforge X] [--forge X] [--offline]
// What it does, so you never have to: finds Java, finds (or downloads) Maven, and for the three mod loaders downloads
// Mojang's own server jar and prepares it as the "Minecraft" library to compile against. The finished jar lands in platforms/dist/.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");                // platforms/
const tools = path.join(root, ".tools");              // downloaded Maven + Minecraft files live here (safe to delete)
const IS_WIN = process.platform === "win32";
export const PLATFORMS = {
  velocity: { name: "Velocity", java: 21, mc: false },
  bungee: { name: "Bungee", java: 21, mc: false },
  sponge: { name: "Sponge", java: 21, mc: false },
  fabric: { name: "Fabric", java: 25, mc: true },
  neoforge: { name: "NeoForge", java: 25, mc: true },
  forge: { name: "Forge", java: 21, mc: true },
};
export const DEFAULT_MC = "26.3";
const MAVEN_VERSION = "3.9.9";

// ------------------------------------------------------------------ pure helpers (tested in tools/test)
export function parseArgs(argv) {
  const out = { platform: null, opts: {} };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const k = a.slice(2);
      if (k === "offline") out.opts.offline = true;
      else out.opts[k] = argv[++i];
    } else if (!out.platform) out.platform = a;
  }
  return out;
}
/** Versions listed in a maven-metadata.xml, oldest first. */
export const metadataVersions = (xml) => [...xml.matchAll(/<version>([^<]+)<\/version>/g)].map((m) => m[1]);
const stable = (v) => !/(alpha|beta|rc|snapshot|pre)/i.test(v);
function last(list) { const s = list.filter(stable); return (s.length ? s : list).at(-1) ?? null; }
/** "26.3" -> NeoForge uses "26.3.x"; old "1.21.4" -> "21.4.x". */
export const neoforgePrefix = (mc) => (mc.startsWith("1.") ? mc.slice(2) : mc) + ".";
export const pickFabricApi = (xml, mc) => last(metadataVersions(xml).filter((v) => v.endsWith("+" + mc)));
export const pickNeoForge = (xml, mc) => last(metadataVersions(xml).filter((v) => v.startsWith(neoforgePrefix(mc))));
export const pickForge = (xml, mc) => { const v = last(metadataVersions(xml).filter((x) => x.startsWith(mc + "-"))); return v ? v.slice(mc.length + 1) : null; };
export const pickLatest = (xml) => last(metadataVersions(xml));
/** The jars inside Mojang's "bundled" server.jar (a jar that holds the real server jar and its libraries), or null if it is a plain jar. */
export function bundleParts(entries) {
  const server = entries.filter((e) => /^META-INF\/versions\/[^/]+\/[^/]+\.jar$/.test(e));
  if (!server.length) return null;
  return { server, libs: entries.filter((e) => /^META-INF\/libraries\/.+\.jar$/.test(e)) };
}

// ------------------------------------------------------------------ tool plumbing
const say = (m) => console.log(m);
const die = (m) => { console.error("\nERROR: " + m); process.exit(1); };
function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { stdio: opts.quiet ? "pipe" : "inherit", encoding: "utf8", shell: IS_WIN && /\.(cmd|bat)$/i.test(cmd), cwd: opts.cwd });
  return r;
}
function javaMajor() {
  const r = run("java", ["-version"], { quiet: true });
  const m = /version "(\d+)(?:\.(\d+))?/.exec((r.stderr ?? "") + (r.stdout ?? ""));
  return r.error || !m ? null : Number(m[1] === "1" ? m[2] : m[1]);
}
async function download(url, file) {
  say(`  downloading ${url}`);
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url} answered ${r.status}`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, Buffer.from(await r.arrayBuffer()));
}
const getText = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error(`${url} answered ${r.status}`); return r.text(); };
function unzip(zip, dir) {
  fs.mkdirSync(dir, { recursive: true });
  const r = run("jar", ["xf", path.resolve(zip)], { cwd: dir, quiet: true });   // the JDK's own jar tool opens zip files, nothing else to install
  if (r.status !== 0) throw new Error("could not unpack " + zip + ": " + (r.stderr || r.error));
}
function listJar(file) {
  const r = run("jar", ["tf", path.resolve(file)], { quiet: true });
  if (r.status !== 0) throw new Error("could not read " + file);
  return r.stdout.split(/\r?\n/).filter(Boolean);
}

async function findMaven(allowDownload) {
  const probe = run(IS_WIN ? "mvn.cmd" : "mvn", ["-v"], { quiet: true });
  if (!probe.error && probe.status === 0) return IS_WIN ? "mvn.cmd" : "mvn";
  const home = path.join(tools, `apache-maven-${MAVEN_VERSION}`);
  const bin = path.join(home, "bin", IS_WIN ? "mvn.cmd" : "mvn");
  if (!fs.existsSync(bin)) {
    if (!allowDownload) die("Maven is not installed and --offline was given.");
    say("Maven is not installed: downloading a private copy into platforms/.tools (one time, about 9 MB)...");
    const zip = path.join(tools, "maven.zip");
    await download(`https://archive.apache.org/dist/maven/maven-3/${MAVEN_VERSION}/binaries/apache-maven-${MAVEN_VERSION}-bin.zip`, zip);
    unzip(zip, tools); fs.rmSync(zip);
    if (!IS_WIN) fs.chmodSync(bin, 0o755);
  }
  return bin;
}

/** Turns Mojang's server download into one jar with every class we compile against, and installs it as local.mc:minecraft:<mc>. */
async function prepareMinecraft(mvn, mc, offline) {
  const marker = path.join(tools, "mc", mc, "installed");
  if (fs.existsSync(marker)) { say(`Minecraft ${mc} libraries already prepared.`); return; }
  if (offline) die(`Minecraft ${mc} libraries are not prepared yet and --offline was given.`);
  say(`Preparing Minecraft ${mc} from Mojang's server download (one time)...`);
  const dir = path.join(tools, "mc", mc); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  const manifest = JSON.parse(await getText("https://piston-meta.mojang.com/mc/game/version_manifest_v2.json"));
  const entry = manifest.versions.find((v) => v.id === mc);
  if (!entry) die(`Mojang has no Minecraft version "${mc}". Pick one that exists, for example: --mc ${manifest.latest.release}`);
  const detail = JSON.parse(await getText(entry.url));
  const url = detail.downloads?.server?.url;
  if (!url) die(`Minecraft ${mc} has no server download.`);
  const serverJar = path.join(dir, "server.jar");
  await download(url, serverJar);
  const merged = mergeBundle(serverJar, dir);
  say("  installing it into your local Maven repository");
  const r = run(mvn, ["-B", "-q", "install:install-file", `-Dfile=${merged}`, "-DgroupId=local.mc", "-DartifactId=minecraft", `-Dversion=${mc}`, "-Dpackaging=jar", "-DgeneratePom=true"]);
  if (r.status !== 0) die("Maven could not install the Minecraft jar (see above).");
  fs.writeFileSync(marker, new Date().toISOString());
}

/** Unpacks the bundled server jar and merges the real server and all its libraries into one jar (compile-only; never shipped). */
export function mergeBundle(serverJar, dir) {
  const raw = path.join(dir, "raw"); unzip(serverJar, raw);
  const parts = bundleParts(listJar(serverJar));
  const jars = parts ? [...parts.server, ...parts.libs].map((e) => path.join(raw, e)) : [serverJar];
  const all = path.join(dir, "all"); fs.mkdirSync(all, { recursive: true });
  for (const j of jars) unzip(j, all);                                    // later jars overwrite earlier files; fine for compiling
  for (const junk of ["META-INF"]) fs.rmSync(path.join(all, junk), { recursive: true, force: true });   // signatures would make the jar invalid
  fs.rmSync(path.join(all, "module-info.class"), { force: true });
  const out = path.join(dir, "minecraft-all.jar");
  const r = run("jar", ["--create", "--file", out, "-C", all, "."], { quiet: true });
  if (r.status !== 0) throw new Error("could not build the merged jar: " + r.stderr);
  fs.rmSync(raw, { recursive: true, force: true }); fs.rmSync(all, { recursive: true, force: true });
  return out;
}

// ------------------------------------------------------------------ main
async function main() {
  const { platform, opts } = parseArgs(process.argv.slice(2));
  const P = PLATFORMS[platform];
  if (!P) die(`Say which platform to build: ${Object.keys(PLATFORMS).join(", ")}\nExample: node tools/build.mjs velocity`);
  say(`\n=== NovaVault for ${P.name} ===`);

  const major = javaMajor();
  if (major === null) die("Java was not found. Install a JDK (21 or newer; Fabric and NeoForge need 25) from https://adoptium.net and open a NEW window.");
  if (major < P.java) die(`${P.name} needs a JDK ${P.java} or newer, but Java ${major} was found first. Install a newer JDK (https://adoptium.net) or point JAVA_HOME at it.`);
  if (run("jar", ["--version"], { quiet: true }).error) die("Java is installed but not the JDK tools (no 'jar' command). Install a JDK, not just a JRE.");
  say(`Java ${major} found.`);

  const mvn = await findMaven(!opts.offline);
  const mc = opts.mc ?? DEFAULT_MC;
  const defs = [];
  if (P.mc) {
    await prepareMinecraft(mvn, mc, !!opts.offline);
    defs.push(`-Dmc.version=${mc}`);
    try {
      if (platform === "fabric") {
        const api = opts["fabric-api"] ?? pickFabricApi(await getText("https://maven.fabricmc.net/net/fabricmc/fabric-api/fabric-api/maven-metadata.xml"), mc);
        const loader = opts["fabric-loader"] ?? pickLatest(await getText("https://maven.fabricmc.net/net/fabricmc/fabric-loader/maven-metadata.xml"));
        if (!api) die(`Fabric API has no build for Minecraft ${mc} yet. Try another version with --mc, or name one with --fabric-api.`);
        say(`Fabric API ${api}, Fabric Loader ${loader}`); defs.push(`-Dfabric.api.version=${api}`, `-Dfabric.loader.version=${loader}`);
      } else if (platform === "neoforge") {
        const v = opts.neoforge ?? pickNeoForge(await getText("https://maven.neoforged.net/releases/net/neoforged/neoforge/maven-metadata.xml"), mc);
        if (!v) die(`NeoForge has no build for Minecraft ${mc}. Try another version with --mc, or name one with --neoforge.`);
        say(`NeoForge ${v}`); defs.push(`-Dneoforge.version=${v}`);
      } else {
        const v = opts.forge ?? pickForge(await getText("https://maven.minecraftforge.net/net/minecraftforge/forge/maven-metadata.xml"), mc);
        if (!v) die(`Forge has no build for Minecraft ${mc}. Try another version with --mc, or name one with --forge.`);
        say(`Forge ${v}`); defs.push(`-Dforge.version=${v}`);
      }
    } catch (e) { die("Could not look up the loader version (" + e.message + "). Name it yourself, e.g. --fabric-api 0.130.0+" + mc); }
  }

  say("\nBuilding with Maven (the first run downloads libraries, this can take a few minutes)...");
  const args = ["-B", "-f", path.join(root, "pom.xml"), "-pl", platform, "-am", "clean", "package", ...(opts.offline ? ["-o"] : []), ...defs];
  const r = run(mvn, args);
  if (r.status !== 0) die(`The build failed (messages above). Read the first "ERROR" line:\n  - about downloading / "Could not transfer" / "Cannot access": your internet or a firewall blocked a library site; try again.\n  - naming a .java file and line: the ${P.name} adapter was written without access to the real ${P.name} libraries, so a small fix may be needed there (send me the line).`);

  const target = path.join(root, platform, "target");
  const jar = fs.readdirSync(target).find((f) => /^NovaVault-.*\.jar$/.test(f) && !/(sources|javadoc|original)/.test(f));
  if (!jar) die("Maven finished but no jar was produced in " + target);
  const dist = path.join(root, "dist"); fs.mkdirSync(dist, { recursive: true });
  fs.copyFileSync(path.join(target, jar), path.join(dist, jar));
  say(`\nDONE: platforms/dist/${jar}`);
  say(platform === "velocity" || platform === "bungee" || platform === "sponge" ? "Put it into the proxy's / server's plugins folder, start once, edit plugins/novavault/config.yml." : "Put it into the server's mods folder, start once, edit config/novavault/config.yml.");
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch((e) => die(e.message ?? String(e)));
