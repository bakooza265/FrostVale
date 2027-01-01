// Makes the generated database client safe to bundle.
// The generator writes `fileURLToPath(import.meta.url)`; a bundler freezes that into the path of the machine that built the
// site (for example /tmp/build/...), and on Windows that path is not a valid file path, so the site crashes with
// "File URL path must be absolute". This swaps it for a version that falls back to the current folder.
import { readFileSync, writeFileSync, existsSync } from "node:fs";

const file = new URL("../src/generated/prisma/client.ts", import.meta.url);
if (!existsSync(file)) { console.log("fix-generated: nothing to fix yet"); process.exit(0); }
const src = readFileSync(file, "utf8");
const bad = "globalThis['__dirname'] = path.dirname(fileURLToPath(import.meta.url))";
const good = "try { globalThis['__dirname'] = path.dirname(fileURLToPath(import.meta.url)) } catch { globalThis['__dirname'] = process.cwd() }";
if (src.includes(good)) { console.log("fix-generated: already fixed"); process.exit(0); }
if (!src.includes(bad)) { console.log("fix-generated: pattern not found (client layout changed?), left as is"); process.exit(0); }
writeFileSync(file, src.replace(bad, good));
console.log("fix-generated: patched the client");
