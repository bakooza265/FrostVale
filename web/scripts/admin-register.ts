/**
 * Make an account for a tester, staff member or admin (the person still links the name in game with /confirmt):
 *
 *   npm run admin:register -- <websitename> <playername or *> <password> <password again> [--pre-given-rank=<rank>] [--allow-colors] [--offline]
 *
 *   websitename   the display name on the website (2 to 32 characters; use quotes if it has spaces)
 *   playername    their Minecraft name, or * if you do not know it: the first person to log in is asked for it.
 *                 For * the login name is printed (pending_xxxxxxxx).
 *   --pre-given-rank=<rank>   a website rank (tester, staff, ... any rank from Admin > Web ranks) or admin
 *   --allow-colors            let this person use colour codes in their display name
 *   --offline                 a cracked (offline) account instead of a premium one
 *
 * Needs DATABASE_URL (same as promote-admin). The password is typed on the command line: clear your shell history afterwards
 * or change it after the first login.
 */
import "dotenv/config";
import { createPrisma } from "../src/lib/db.ts";
import { createStaffAccount } from "../src/services/staff-accounts.ts";

const raw = process.argv.slice(2);
if (raw[0]?.toLowerCase() === "register") raw.shift();
const flags = raw.filter((a) => a.startsWith("--"));
const args = raw.filter((a) => !a.startsWith("--"));
const flag = (n: string) => flags.find((f) => f.startsWith(`--${n}=`))?.slice(n.length + 3);
const url = process.env.DATABASE_URL;
if (args.length !== 4 || !url) {
  console.error("usage: DATABASE_URL=... npm run admin:register -- <websitename> <playername|*> <password> <password again> [--pre-given-rank=<rank>] [--allow-colors] [--offline]");
  process.exit(1);
}
const prisma = createPrisma(url);
try {
  const r = await createStaffAccount(prisma, {
    websiteName: args[0]!, playerName: args[1]!, password: args[2]!, confirmPassword: args[3]!,
    preGivenRank: flag("pre-given-rank"), allowColors: flags.includes("--allow-colors"), accountType: flags.includes("--offline") ? "OFFLINE" : "PREMIUM",
  }, { actorLabel: "cli" });
  console.log(`Account "${r.websiteName}" made.${r.rank ? ` Rank: ${r.rank}.` : ""}`);
  console.log(`Log in on the website with the name: ${r.loginName}${r.namePending ? "  (the first person to log in is asked for the real Minecraft name)" : ""}`);
  console.log(r.namePending ? "Then they link it in game with the code shown on the website: /confirmt <code>." : "They must join the server as that name and type /confirmt <code> (the code is shown after login) to finish linking.");
  if (r.admin) console.log("Admin pages open once the account is linked.");
} catch (e) {
  console.error((e as Error).message);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
