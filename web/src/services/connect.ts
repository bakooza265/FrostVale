import { serverSecret } from "../lib/server-secret.ts";

export interface ConnectInfo {
  url: string;
  secretSet: boolean;
  secretOk: boolean;      // long enough (32+)
  revealed: boolean;      // the real secret is in the command (only when NOVAVAULT_SHOW_SECRET=on)
  command: string;        // the in-game / console command that sets the plugin up
  yaml: string;           // the same as text for config.yml
}

/** The address players and the plugin use: SITE_URL when set, otherwise the address this page was opened on. No trailing slash. */
export function siteOrigin(env: NodeJS.ProcessEnv, host: string | null, proto: string | null): string {
  const set = (env.SITE_URL ?? "").trim().replace(/\/+$/, "");
  if (/^https?:\/\/[^/\s]+$/i.test(set) && !/example\.com$/i.test(set)) return set;
  if (host && /^[a-z0-9.:-]+$/i.test(host)) return `${proto === "http" ? "http" : "https"}://${host}`;
  return set;
}

/** NOVAVAULT_SHOW_SECRET=on lets this page print the real secret. Off by default: website admins are not always the people who own the hosting. */
export function revealSecret(env: NodeJS.ProcessEnv): boolean {
  return /^(on|true|yes|1|enabled)$/i.test((env.NOVAVAULT_SHOW_SECRET ?? "").trim());
}

/** What an admin needs to connect a Minecraft server: one command, or the lines for config.yml. */
export function connectInfo(env: NodeJS.ProcessEnv, host: string | null, proto: string | null, serverName = "main"): ConnectInfo {
  const url = siteOrigin(env, host, proto);
  const secret = serverSecret(env);
  const name = /^[A-Za-z0-9_-]{1,32}$/.test(serverName) ? serverName : "main";
  const revealed = revealSecret(env) && secret.length > 0;
  const shown = revealed ? secret : "YOUR-SECRET";
  return {
    url,
    secretSet: secret.length > 0,
    secretOk: secret.length >= 32,
    revealed,
    command: `nvsetup ${url} ${shown} ${name}`,
    yaml: `api:\n  url: "${url}"\n  server-name: "${name}"\n  secret: "${shown}"\n`,
  };
}
