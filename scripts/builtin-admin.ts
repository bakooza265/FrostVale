// Used by the easy setup: makes the built-in admin if the site has no admin yet. Prints one line the setup reads.
import { createPrisma } from "../src/lib/db.ts";
import { ensureBuiltinAdmin } from "../src/services/builtin-admin.ts";

const db = createPrisma(process.env.DATABASE_URL!);
try {
  const r = await ensureBuiltinAdmin(db);
  console.log("BUILTIN_ADMIN " + JSON.stringify(r ?? { skipped: true }));
} finally { await db.$disconnect(); }
