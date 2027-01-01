// The version of this website. It must match "version" in package.json (a test checks that) and is what the update-key check compares.
export const WEB_VERSION = "5.51.0";

/** -1, 0 or 1 for versions like 5.51.0 (missing parts count as 0; anything that is not a number counts as 0). */
export function cmpVersion(a: string, b: string): number {
  const x = String(a).split(".").map((n) => Number(n) || 0), y = String(b).split(".").map((n) => Number(n) || 0);
  for (let i = 0; i < 3; i++) { const p = x[i] ?? 0, q = y[i] ?? 0; if (p !== q) return p < q ? -1 : 1; }
  return 0;
}

/** The plugin's version (6.N.P) counts as the website version with the same N.P (5.N.P). Returns null when the text is not a plugin version. */
export function pluginAsWebVersion(plugin: string): string | null {
  const m = /^[0-9]{1,3}\.([0-9]{1,3})\.([0-9]{1,3})$/.exec(plugin.trim());
  return m ? `5.${m[1]}.${m[2]}` : null;
}
