// Easy setup helper. Run it with:  node scripts/setup.mjs     (or double-click SETUP-WEBSITE.bat on Windows)
// It asks for your Neon database link, makes a secret, writes .env, builds the database tables,
// and then prints exactly what to paste into Vercel and into the Minecraft plugin.
import { randomBytes } from "node:crypto";
import { execSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";

const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const rl = createInterface({ input: process.stdin, output: process.stdout });
const ask = async (q, given) => (given ?? (await rl.question(q))).trim();

console.log(`
=============================================
   NovaVault website setup  (about 5 minutes)
=============================================
I will ask you 2 things, then do the rest by myself:
  1) your database link (from Neon, free)
  2) your website address (from Vercel, you can skip it for now)
Tip: to paste in this window, right-click it (Windows) or press Cmd+V (Mac).
`);

const nodeMajor = Number(process.versions.node.split(".")[0]);
if (nodeMajor < 20) {
  console.log(`Your Node.js is too old (${process.versions.node}). Please install the LTS version from https://nodejs.org and run this again.`);
  process.exit(1);
}

const clean = (u) => u.replace(/^["']|["']$/g, "").replace(/([?&])channel_binding=[^&]*&?/, "$1").replace(/[?&]$/, "");
async function dbWorks(u) {
  let pg; try { pg = (await import("pg")).default; } catch { return null; }   // can't check: carry on, the next step will tell
  const pool = new pg.Pool({ connectionString: u, max: 1, connectionTimeoutMillis: 25000 });
  try { await pool.query("select 1"); return ""; }
  catch (e) { return String(e?.message ?? e).replace(/postgres(ql)?:\/\/[^\s]+/gi, "(your link)"); }
  finally { await pool.end().catch(() => undefined); }
}

console.log("STEP 1 of 4: your database");
console.log("  Don't have one? Go to https://neon.tech , sign up (free), make a project, press the 'Connect' button,");
console.log("  and copy the long link that starts with  postgresql://\n");
let url = "";
for (let tries = 0; ; tries++) {
  url = clean(await ask("Paste the link here and press Enter:\n> ", tries === 0 ? arg("url") : undefined));
  if (!/^postgres(ql)?:\/\//.test(url)) { console.log("\n  That is not the right thing. The link must start with  postgresql://  Try again.\n"); if (arg("url")) process.exit(1); continue; }
  process.stdout.write("  Checking that the database answers (Neon may need up to 20 seconds to wake up)... ");
  const bad = await dbWorks(url);
  if (bad === null || bad === "") { console.log(bad === "" ? "yes, it works." : "(skipped)"); break; }
  console.log("no.\n  " + bad + "\n  Most common reasons: the link was copied wrong, or Neon is asleep (try again in 20 seconds).\n");
  if (arg("url")) process.exit(1);
}
if (/-pooler\./.test(url)) console.log("  Note: this is the 'pooled' link. It usually works. If a later step fails, turn OFF 'Connection pooling' in Neon and copy the link again.");

console.log("\nSTEP 2 of 4: your website address");
console.log("  This is the address Vercel gives your site, like  https://my-store.vercel.app");
console.log("  Not on Vercel yet? Just press Enter. You can run this setup again later.\n");
let site = "";
for (;;) {
  site = (await ask("Website address (or Enter to skip):\n> ", arg("site") ?? undefined)).replace(/\/+$/, "");
  if (!site || /^https?:\/\/[^/\s]+$/.test(site)) break;
  console.log("\n  Only the address, nothing after it. Example: https://my-store.vercel.app  Try again.\n");
  if (arg("site")) process.exit(1);
}

// Keep an existing secret so re-running this never breaks a working plugin.
let secret = "";
if (existsSync(".env")) secret = /^NOVAVAULT_SERVER_SECRET="?([^"\r\n]{32,})"?/m.exec(readFileSync(".env", "utf8"))?.[1] ?? "";
const reused = Boolean(secret);
if (!secret) secret = randomBytes(32).toString("hex");

writeFileSync(".env", `DATABASE_URL="${url}"\nNOVAVAULT_SERVER_SECRET="${secret}"\nSITE_URL="${site || "http://localhost:3000"}"\n`);
console.log("\nSTEP 3 of 4: saving and building (nothing to type)\nSaved your settings in the file web/.env" + (reused ? " (kept your existing secret)" : ""));

const run = (cmd, what) => {
  console.log(`\n--- ${what} ---`);
  try { execSync(cmd, { stdio: "inherit", env: { ...process.env, DATABASE_URL: url } }); }
  catch {
    console.log(`\n*** This step did not work: ${what}. ***\nWhat to do: read the red/last lines above. Then wait 20 seconds and double-click the setup again. It is safe to run it again,\nit keeps your secret and never makes things twice. Still stuck? Send the last lines above to Realtotim.`);
    process.exit(1);
  }
};
run("npx prisma migrate deploy", "Creating the database tables");
run("npx prisma db seed", "Adding the sample shop items");

// Built-in admin: only made when the site has no admin yet. The password is shown ONCE, below, and is never saved anywhere.
let admin = null;
if (!process.argv.includes("--no-admin")) {
  console.log("\nSTEP 4 of 4: making your first admin login (only if you have none yet)");
  try {
    const out = execSync("npx tsx scripts/builtin-admin.ts", { env: { ...process.env, DATABASE_URL: url }, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
    const line = out.split(/\r?\n/).find((l) => l.startsWith("BUILTIN_ADMIN "));
    admin = line ? JSON.parse(line.slice(14)) : null;
  } catch { console.log("Could not make the built-in admin (not a problem: use  npm run admin:register  to make one)."); }
}
const adminText = admin?.password
  ? `4) LOG IN AS ADMIN. Log in to the website as the built-in admin. THE PASSWORD IS SHOWN ONLY NOW, write it down:

   username   ${admin.username}
   password   ${admin.password}

         Then open Admin. Make your own admin account (Admin > Web ranks) and press "Remove the built-in admin" on the
         Admin start page. Languages and in-game messages: Admin > Languages & messages.`
  : `4) ADMIN: ${admin?.skipped ? "an admin already exists (or the built-in one was removed), so none was made. Log in with yours." : "make one with  npm run admin:register  in the web folder."}
         Languages and in-game messages: Admin > Languages & messages.`;

console.log(`
=============================================================
 ALL DONE. Your database is ready.   Now 4 small things to do:
=============================================================

1) PUT 3 SETTINGS IN VERCEL
   Open vercel.com > your project > Settings > Environment Variables.
   Add these three (name on the left, value on the right), then press Redeploy:

     DATABASE_URL              ${url}
     NOVAVAULT_SERVER_SECRET  ${secret}
     SITE_URL                  ${site || "(your Vercel address, like https://my-store.vercel.app)"}

2) CONNECT THE MINECRAFT PLUGIN
   Open the file  plugins/NovaVault/config.yml  on your server and set these lines.
   Then restart the server:

     api:
       url: "${site || "https://YOUR-VERCEL-ADDRESS"}"
       server-name: "main"
       secret: "${secret}"

3) CHECK THAT IT WORKS
   - In your browser open  ${site || "https://YOUR-VERCEL-ADDRESS"}/api/health   It should show  "ok":true
   - In the game type  /tokens admin status  (you must be an op). It should say "connected".

${adminText}

IMPORTANT: the secret is like a password. Anyone who has it can give themselves tokens.
Never post it or send it to anybody. Running this setup again is safe: it keeps your secret.
`);
rl.close();
