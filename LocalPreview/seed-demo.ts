// Demo accounts for the local preview only. Safe to run again.
import { createPrisma } from "../web/src/lib/db.ts";
import { createStaffAccount } from "../web/src/services/staff-accounts.ts";
import { registerUser } from "../web/src/services/auth.ts";

const db = createPrisma(process.env.DATABASE_URL!);
const exists = (n: string) => db.user.findUnique({ where: { minecraftUsernameLower: n } });
if (!(await exists("demoadmin"))) {
  await createStaffAccount(db, { websiteName: "Demo Admin", playerName: "DemoAdmin", password: "Preview-Admin-123!", confirmPassword: "Preview-Admin-123!", preGivenRank: "admin" }, { actorLabel: "preview" });
  await db.user.update({ where: { minecraftUsernameLower: "demoadmin" }, data: { status: "ACTIVE" } });
}
if (!(await exists("demoplayer"))) {
  await registerUser(db, { displayName: "Demo Player", minecraftUsername: "DemoPlayer", accountType: "OFFLINE", password: "Preview-Player-123!", confirmPassword: "Preview-Player-123!" }, { ip: "127.0.0.1" });
  await db.user.update({ where: { minecraftUsernameLower: "demoplayer" }, data: { status: "ACTIVE" } });
}
console.log("Demo accounts ready.");
await db.$disconnect();
