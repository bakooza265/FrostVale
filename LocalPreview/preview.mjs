// NovaVault local preview: a private throw-away database + the website, all on your own computer.
// Nothing here touches a real database, a real server or Vercel. Data lives in ./data and can be deleted any time.
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import EmbeddedPostgres from "embedded-postgres";

const here = dirname(fileURLToPath(import.meta.url));
const web = join(here, "..", "web");
const dataDir = join(here, "data", "pg");
const PG_PORT = 54339, WEB_PORT = Number(process.env.PREVIEW_PORT ?? 3000);
const isWin = process.platform === "win32";
const npm = isWin ? "npm.cmd" : "npm", npx = isWin ? "npx.cmd" : "npx";
const run = async (cmd, args, opts = {}) => {
  const r = spawnSync(cmd, args, { stdio: "inherit", shell: isWin, ...opts });
  if (r.status !== 0) { console.error(`\nStopped: "${cmd} ${args.join(" ")}" failed.`); try { await pg.stop(); } catch {} process.exit(1); }
};

console.log("\n=== NovaVault local preview ===\n");
if (!existsSync(web)) { console.error("Can't find the web folder next to LocalPreview."); process.exit(1); }

// 1) database (own folder, own port, throw-away password)
// Older preview databases were made with the Windows code page (WIN1252), which can not store emoji. They hold only demo data, so rebuild them as UTF8.
const marker = join(dataDir, "..", "utf8.ok");
if (existsSync(join(dataDir, "PG_VERSION")) && !existsSync(marker)) { console.log("Rebuilding the old preview database as UTF8 (demo data only)..."); rmSync(join(dataDir, ".."), { recursive: true, force: true }); }
const fresh = !existsSync(join(dataDir, "PG_VERSION"));
const pgPass = "preview";
const pg = new EmbeddedPostgres({ databaseDir: dataDir, user: "preview", password: pgPass, port: PG_PORT, persistent: true, initdbFlags: ["--encoding=UTF8", "--locale=C"] });
if (fresh) { console.log("Setting up the preview database (first time only)..."); await pg.initialise(); }
await pg.start();
if (fresh) { await pg.createDatabase("novavault"); writeFileSync(marker, "ok"); }
const DATABASE_URL = `postgresql://preview:${pgPass}@127.0.0.1:${PG_PORT}/novavault`;

// 2) settings for this preview only (random secrets, never reused anywhere else)
const envFile = join(here, "data", "preview.env");
mkdirSync(join(here, "data"), { recursive: true });
if (!existsSync(envFile)) writeFileSync(envFile, `NOVAVAULT_SERVER_SECRET=${randomBytes(32).toString("hex")}\n`);
const secret = readFileSync(envFile, "utf8").match(/NOVAVAULT_SERVER_SECRET=(\S+)/)[1];
const env = { ...process.env, DATABASE_URL, NOVAVAULT_SERVER_SECRET: secret, SITE_URL: `http://localhost:${WEB_PORT}`, NODE_ENV: "development" };

// 3) website packages, tables, demo accounts
if (!existsSync(join(web, "node_modules"))) { console.log("Installing website packages (first time only, a few minutes)..."); await run(npm, ["install"], { cwd: web, env }); }
console.log("Creating the tables..."); await run(npx, ["prisma", "migrate", "deploy"], { cwd: web, env });
console.log("Adding demo accounts..."); await run(npx, ["tsx", "../LocalPreview/seed-demo.ts"], { cwd: web, env });

// 4) website
console.log(`\nStarting the website... open  http://localhost:${WEB_PORT}  in your browser.`);
console.log("Admin login:  demoadmin  /  Preview-Admin-123!   (player login: demoplayer / Preview-Player-123!)");
console.log("Press Ctrl+C here to stop everything.\n");
const next = spawn(npx, ["next", "dev", "-p", String(WEB_PORT)], { cwd: web, env, stdio: "inherit", shell: isWin });
const stop = async () => { next.kill(); try { await pg.stop(); } catch {} process.exit(0); };
process.on("SIGINT", stop); process.on("SIGTERM", stop);
next.on("exit", stop);
