import Link from "next/link";
import { getPrisma } from "../../lib/db.ts";
import { getBranding, BRANDING_DEFAULTS } from "../../services/branding.ts";
import { buildMenu, getSiteConfig, menuPages, TOP_MENU_KEYS } from "../../services/site-config.ts";
import { getPassConfig } from "../../services/pass.ts";
import { getAdventConfig } from "../../services/advent.ts";
import { forumEnabled } from "../../services/forum.ts";
import { getDiscordUrl } from "../../services/server-info.ts";

export const dynamic = "force-dynamic";

export default async function More() {
  const db = getPrisma();
  const [brand, site, pages, pass, advent, forum, discord] = await Promise.all([
    getBranding(db).catch(() => BRANDING_DEFAULTS), getSiteConfig(db).catch(() => null), menuPages(db).catch(() => []),
    getPassConfig(db).catch(() => null), getAdventConfig(db).catch(() => null), forumEnabled(db).catch(() => false), getDiscordUrl(db).catch(() => ""),
  ]);
  const menu = buildMenu(site?.menu ?? { labels: {}, order: ["shop", "vote", "events", "news", "profiles", "profile-shop"] }, brand.hiddenNav, pages);
  const items: { href: string; label: string; about: string; external?: boolean }[] = menu.filter((m) => !(TOP_MENU_KEYS as readonly string[]).includes(m.key)).map((m) => ({ href: m.href, label: m.label, about: m.key.startsWith("page:") ? "" : m.key === "news" ? "Changes and announcements" : m.key === "profile-shop" ? "Badges and effects for your profile" : "" }));
  if (forum) items.push({ href: "/forum", label: "Forum", about: "Talk with the community" });
  items.push({ href: "/clips", label: "Sneak peeks & clips", about: "Videos of what is coming and what changed" }, { href: "/giveaways", label: "Giveaways", about: "Enter to win prizes" });
  if (pass?.enabled) items.push({ href: "/pass", label: pass.title, about: "Collect stars, unlock rewards" });
  if (advent?.enabled) items.push({ href: "/advent", label: advent.title, about: "A new door every day" });
  if (discord) items.push({ href: "/discord", label: "Discord", about: "Join our server", external: true });
  for (const l of brand.links) items.push({ href: l.url, label: l.label, about: "", external: true });
  items.push({ href: "/dev/docs", label: "Docs", about: "Guides and information" });
  const seen = new Set<string>();
  const list = items.filter((i) => (seen.has(i.href) ? false : (seen.add(i.href), true)));
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">More</h1>
      <div className="grid gap-3 sm:grid-cols-2">
        {list.map((i) => i.external
          ? <a key={i.href} href={i.href} target="_blank" rel="noopener noreferrer" className="card block hover:border-orange-500"><p className="font-semibold">{i.label}</p>{i.about && <p className="text-sm text-zinc-400">{i.about}</p>}</a>
          : <Link key={i.href} href={i.href} className="card block hover:border-orange-500"><p className="font-semibold">{i.label}</p>{i.about && <p className="text-sm text-zinc-400">{i.about}</p>}</Link>)}
      </div>
    </div>
  );
}
