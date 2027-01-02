"use server";

import { setSetting } from "../services/settings.ts";
import { LB_LINKED_ONLY_KEY } from "../services/queries.ts";
import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { queueCommand, setCommandsAllowed } from "../services/console.ts";
import { deleteAnnouncement, deletePost, savePost, saveAnnouncement, setAnnouncementActive } from "../services/news.ts";
import { redirect } from "next/navigation";
import { getPrisma } from "../lib/db.ts";
import { AppError } from "../lib/errors.ts";
import { adminAdjustTokens } from "../services/admin-tokens.ts";
import { login, registerUser, reissueLinkCode } from "../services/auth.ts";
import { createPurchase } from "../services/purchases.ts";
import { removeBuiltinAdmin } from "../services/builtin-admin.ts";
import { createLanguage, deleteLanguage, exportLanguage, importLanguage, setDefaults, setStrings, updateLanguage, getLangs, type Ns } from "../services/languages.ts";
import { LANG_COOKIE } from "../lib/i18n/server.ts";
import { getDual, requestP2wTokens, saveDualConfig, setDualEnabled, setP2wPolicy } from "../services/dual-tokens.ts";
import { notify, saveRoutes, TOPICS, MODES, type Mode, type Route, type Topic } from "../services/notify.ts";
import { requireAdmin, requireLinked } from "../services/authz.ts";
import { applyUpdateKey, activateLicenseKey, reasonText, refreshLicense, resetLicenseCache } from "../services/license.ts";
import { revokeSession } from "../services/sessions.ts";
import { setEarningFromAdmin, validateRate } from "../services/settings.ts";
import { findAccountByUsername } from "../services/queries.ts";
import { revalidatePath } from "next/cache";
import { ALL_THEMES, isAnimated, setAppearance } from "../services/appearance.ts";
import { canUseTheme, isSoundTheme, userHasSoundAccess, setAudioEnabled, setMinRank, setThemeAudio } from "../services/theme-audio.ts";
import { setShopStatus } from "../services/shop-status.ts";
import { runProbe } from "../services/uptime.ts";
import { getServerInfo } from "../services/server-info.ts";
import { clearSkin, setSkin } from "../services/skins.ts";
import { clearProfileImage, saveProfileImage, saveProfileText, setStaffRanks } from "../services/profiles.ts";
import { setDiscordUrl, setServerInfo } from "../services/server-info.ts";
import { getBranding, setBranding } from "../services/branding.ts";
import { authorizeUrl, getProviderConfig, isProvider, saveProviderConfig, unlinkAccount } from "../services/oauth-link.ts";
import { siteOrigin } from "../services/connect.ts";
import { consume } from "../lib/rate-limit.ts";
import { randomBytes } from "node:crypto";
import { headers } from "next/headers";
import { OAUTH_STATE_COOKIE } from "../web/session.ts";
import { saveLinkCodePrefix } from "../services/link-codes.ts";
import { MENU_KEYS, TEXT_FIELDS, deleteSitePage, saveGeneral, saveHome, saveMenu, saveSitePage, saveTexts, type MenuKey, type TextKey } from "../services/site-config.ts";
import { cancelGiveaway, createGiveaway, deleteGiveaway, drawGiveaway, enterGiveaway } from "../services/giveaways.ts";
import { addExampleDoors, clearDoor, openDoor, saveAdventConfig, saveDoor } from "../services/advent.ts";
import { addExampleTiers, adminGiveStars, claimTier, deleteTier, saveTier, savePassConfig } from "../services/pass.ts";
import { banPlayer, unbanPlayer } from "../services/bans.ts";
import { finishAccountDeletion, requestAccountDeletion } from "../services/account-delete.ts";
import { addDefaultCategories, createThread, deleteCategory as deleteForumCategory, deletePost as deleteForumPost, editPost, moderateThread, replyToThread, saveCategory as saveForumCategory, setForumEnabled } from "../services/forum.ts";
import { deleteClip, saveClip } from "../services/clips.ts";
import { createCodes, deleteCode, redeemAnyCode, setCodeEnabled } from "../services/codes.ts";
import { getExtras, saveExtras } from "../services/extras.ts";
import { flashUrl } from "../lib/flash.ts";
import { applyTemplate, checkTemplateFields, deleteCustomTemplate, saveCustomTemplate } from "../services/templates.ts";
import { HOOK_IDS, setRankHooks, type HookId } from "../services/rank-hooks.ts";
import { DEV_DOCS, deleteCustomDoc, saveCustomDoc, setPublicDocs } from "../services/devdocs.ts";
import { deleteWebRank, giveWebRank, saveWebRank } from "../services/web-ranks.ts";
import { buyItem, deleteItem, saveItem, setEquipped } from "../services/profile-shop.ts";
import { installPack, parsePack, slugify } from "../services/template-pack.ts";
import { importShopPack } from "../services/shop-pack.ts";
import { PREMADE_SHOP_PACKS } from "../services/premade-shop.ts";
import { giveItem, installPremadeProfileItems, removeItem, setBadges } from "../services/profile-admin.ts";
import { safeGet } from "../services/skins.ts";
import { claimPendingName, createStaffAccount, setColorName } from "../services/staff-accounts.ts";
import { saveAdConfig } from "../services/ads.ts";
import { saveAntiInspect } from "../services/anti-inspect.ts";
import { COLOR_KEYS, deleteCustomTheme, resetBuiltinOverride, saveBuiltinOverride, listCustomThemes, mineCookie, mineFromCode, parseMine, saveCustomTheme } from "../services/themes.ts";
import { deleteCategory, deleteProduct, saveCategory, saveProduct } from "../services/catalog-admin.ts";
import { createVouchers, deleteEvent, parseEventDate, redeemVoucher, saveEvent, setEventEnabled } from "../services/events.ts";
import { createRank, deleteRank, updateRank } from "../services/ranks.ts";
import { saveImage } from "../services/images.ts";
import { nextWebsiteVoteAt, parseVoteSites, replaceVoteSites, setVoteConfig, setVoteMode, voteOnWebsite } from "../services/votes.ts";
import { clearSessionCookies, clientContext, currentAuth, FLASH_COOKIE, guard, safeMessage, setSessionCookies } from "../web/session.ts";

const fail = (to: string, e: unknown): never => redirect(flashUrl(to, "e", safeMessage(e)));
const str = (f: FormData, k: string) => String(f.get(k) ?? "");

async function flashCode(code: string) {
  (await cookies()).set(FLASH_COOKIE, code, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/link", maxAge: 900 });
}

export async function registerAction(form: FormData) {
  let code: string;
  try {
    const r = await registerUser(getPrisma(), {
      displayName: str(form, "displayName"), minecraftUsername: str(form, "minecraftUsername"),
      accountType: str(form, "accountType"), password: str(form, "password"), confirmPassword: str(form, "confirmPassword"),
    }, await clientContext());
    await setSessionCookies(r.session);
    code = r.linkCode;
  } catch (e) { return fail("/register", e); }
  await flashCode(code);
  redirect("/link");
}

export async function loginAction(form: FormData) {
  try {
    const r = await login(getPrisma(), { username: str(form, "username"), password: str(form, "password") }, await clientContext());
    await setSessionCookies(r.session);
  } catch (e) { return fail("/login", e); }
  redirect("/account");
}

export async function logoutAction(form: FormData) {
  try {
    const ctx = await guard(form);
    await revokeSession(getPrisma(), ctx.session.id);
  } catch { /* already signed out */ }
  await clearSessionCookies();
  redirect("/");
}

/** First login of an account an admin made with player name "*": asks which Minecraft name it is for, then shows the link code. */
export async function claimNameAction(form: FormData) {
  try {
    const ctx = await guard(form);
    await claimPendingName(getPrisma(), ctx.user.id, { minecraftUsername: str(form, "minecraftUsername"), accountType: str(form, "accountType") });
    const r = await reissueLinkCode(getPrisma(), ctx.user.id, await clientContext());
    await flashCode(r.linkCode);
  } catch (e) { return fail("/link", e); }
  redirect("/link");
}

/** Admin: make a tester / staff / admin account (same as `npm run admin:register`). */
export async function createStaffAccountAction(form: FormData) {
  let ok = "";
  try {
    const ctx = requireAdmin(await guard(form));
    const r = await createStaffAccount(getPrisma(), {
      websiteName: str(form, "websiteName"), playerName: str(form, "playerName") || "*", password: String(form.get("password") ?? ""), confirmPassword: String(form.get("confirmPassword") ?? ""),
      preGivenRank: str(form, "rank"), allowColors: form.get("allowColors") === "on", accountType: str(form, "accountType") === "OFFLINE" ? "OFFLINE" : "PREMIUM",
    }, actorOf(ctx));
    ok = `Account "${r.websiteName}" made${r.rank ? ` with rank ${r.rank}` : ""}. Login name: ${r.loginName}${r.namePending ? " (they are asked for the real Minecraft name at first login)" : ""}. They finish with /confirmt in game.`;
  } catch (e) { return fail("/admin/webranks", e); }
  redirect(flashUrl("/admin/webranks", "ok", ok.slice(0, 500)));
}

/** Admin: allow or forbid colour codes in one person's display name. */
export async function setColorNameAction(form: FormData) {
  let ok = "";
  try {
    const ctx = requireAdmin(await guard(form));
    const on = str(form, "mode") !== "off";
    const name = await setColorName(getPrisma(), { player: str(form, "player"), on }, actorOf(ctx));
    ok = on ? `${name} may now use colours in their display name.` : `${name} may no longer use colours in their display name.`;
  } catch (e) { return fail("/admin/webranks", e); }
  revalidatePath("/u/[name]", "page");
  redirect(flashUrl("/admin/webranks", "ok", ok));
}

export async function newCodeAction(form: FormData) {
  try {
    const ctx = await guard(form);
    const r = await reissueLinkCode(getPrisma(), ctx.user.id, await clientContext());
    await flashCode(r.linkCode);
  } catch (e) { return fail("/link", e); }
  redirect("/link");
}

export async function buyAction(form: FormData) {
  let message = "";
  try {
    const ctx = requireLinked(await guard(form));
    const db = getPrisma();
    const account = await db.minecraftAccount.findUnique({ where: { userId: ctx.user.id } });
    if (!account) throw new AppError("ACCOUNT_NOT_LINKED", "Link your Minecraft account first");
    const key = str(form, "idempotencyKey");
    if (key.length < 8 || key.length > 128) throw new AppError("VALIDATION", "Please reload the page and try again");
    // Only the product id and the idempotency key come from the browser. Price and commands come from the database.
    const r = await createPurchase(db, { mcAccountId: account.id, userId: ctx.user.id, productId: str(form, "productId"), source: "WEB", idempotencyKey: `web-${key}` });
    message = r.replayed ? "That purchase was already completed." : `Bought ${r.purchase.productName}. It will be delivered next time you are online.${r.purchase.eventId ? "" : ` Balance: ${r.balance}`}`;
  } catch (e) { return fail("/shop", e); }
  redirect(flashUrl("/shop", "ok", message));
}

export async function adminAdjustAction(form: FormData) {
  let message = "";
  try {
    const ctx = requireAdmin(await guard(form));
    const db = getPrisma();
    const action = str(form, "action");
    if (action !== "give" && action !== "take" && action !== "set") throw new AppError("VALIDATION", "Unknown action");
    const amount = Number(str(form, "amount"));
    const account = await findAccountByUsername(db, str(form, "username").trim());
    if (!account) throw new AppError("NOT_FOUND", "That player has never joined the server");
    const r = await adminAdjustTokens(db, {
      mcAccountId: account.id, action, amount, idempotencyKey: `web-admin-${randomUUID()}`,
      actorUserId: ctx.user.id, actorLabel: `web:${ctx.user.minecraftUsername}`, reason: `${action} from admin panel`,
    });
    message = `${account.username}: new balance ${r.balance}`;
  } catch (e) { return fail("/admin", e); }
  redirect(flashUrl("/admin", "ok", message));
}

export async function adminRateAction(form: FormData) {
  let message = "";
  try {
    requireAdmin(await guard(form));
    const minutes = Number(str(form, "minutes"));
    if (!Number.isFinite(minutes)) throw new AppError("VALIDATION", "Enter a number of minutes");
    const seconds = Math.round(minutes * 60);
    validateRate(seconds);
    await setEarningFromAdmin(getPrisma(), { secondsPerToken: seconds, source: "admin" });
    message = `Earning rate set: 1 token per ${minutes} minutes`;
  } catch (e) { return fail("/admin", e); }
  redirect(flashUrl("/admin", "ok", message));
}

export async function websiteVoteAction(form: FormData) {
  let message = "";
  try {
    const ctx = requireLinked(await guard(form));
    const db = getPrisma();
    const account = await db.minecraftAccount.findUnique({ where: { userId: ctx.user.id } });
    if (!account) throw new AppError("ACCOUNT_NOT_LINKED", "Link your Minecraft account first");
    const key = str(form, "idempotencyKey");
    if (key.length < 8 || key.length > 100) throw new AppError("VALIDATION", "Please reload the page and try again");
    const r = await voteOnWebsite(db, account.id, `web-vote-${key}`);
    if (r.reason === "REWARDED") message = `Thank you for voting! +${r.awarded} token(s). Balance: ${r.balance}`;
    else if (r.reason === "DISABLED") message = "Thank you for voting! Vote rewards are switched off right now.";
    else {
      const next = await nextWebsiteVoteAt(db, account.id);
      const mins = next ? Math.max(1, Math.ceil((next.getTime() - Date.now()) / 60000)) : 0;
      message = `You already voted. You can vote again in ${Math.floor(mins / 60)}h ${mins % 60}m.`;
    }
  } catch (e) { return fail("/vote", e); }
  redirect(flashUrl("/vote", "ok", message));
}

export async function consoleCommandAction(form: FormData): Promise<{ ok: boolean; message: string }> {
  try {
    const ctx = requireAdmin(await guard(form));
    const { ip } = await clientContext();
    const row = await queueCommand(getPrisma(), str(form, "command"), { ...actorOf(ctx), ip });
    return { ok: true, message: `Sent to the server: ${row.command}` };
  } catch (e) {
    return { ok: false, message: safeMessage(e) };
  }
}

export async function consoleSwitchAction(form: FormData) {
  let msg = "";
  try {
    const ctx = requireAdmin(await guard(form));
    const on = form.get("enabled") === "1";
    await setCommandsAllowed(getPrisma(), on, actorOf(ctx));
    msg = on ? "Commands from the website are ON" : "Commands from the website are OFF (you can still read the log)";
  } catch (e) { return fail("/admin/console", e); }
  redirect(flashUrl("/admin/console", "ok", msg));
}

export async function postSaveAction(form: FormData) {
  let message = "";
  try {
    const ctx = requireAdmin(await guard(form));
    const a = actorOf(ctx);
    await savePost(getPrisma(), str(form, "id") || null, { kind: str(form, "kind"), title: str(form, "title"), body: str(form, "body"), pinned: form.get("pinned") === "1", published: form.get("published") === "1" }, a);
    message = str(form, "id") ? "Post saved" : "Post created";
  } catch (e) { return fail("/admin/news", e); }
  revalidatePath("/news");
  redirect(flashUrl("/admin/news", "ok", message));
}

export async function postDeleteAction(form: FormData) {
  try { const ctx = requireAdmin(await guard(form)); await deletePost(getPrisma(), str(form, "id"), actorOf(ctx)); } catch (e) { return fail("/admin/news", e); }
  revalidatePath("/news");
  redirect(flashUrl("/admin/news", "ok", "Post deleted"));
}

export async function announcementSaveAction(form: FormData) {
  try {
    const ctx = requireAdmin(await guard(form));
    await saveAnnouncement(getPrisma(), { text: str(form, "text"), style: str(form, "style"), active: form.get("active") === "1", startsAt: str(form, "startsAt"), endsAt: str(form, "endsAt") }, actorOf(ctx));
  } catch (e) { return fail("/admin/news", e); }
  redirect(flashUrl("/admin/news", "ok", "Announcement added"));
}

export async function announcementToggleAction(form: FormData) {
  try { const ctx = requireAdmin(await guard(form)); await setAnnouncementActive(getPrisma(), str(form, "id"), form.get("active") === "1", actorOf(ctx)); } catch (e) { return fail("/admin/news", e); }
  redirect(flashUrl("/admin/news", "ok", "Announcement updated"));
}

export async function announcementDeleteAction(form: FormData) {
  try { const ctx = requireAdmin(await guard(form)); await deleteAnnouncement(getPrisma(), str(form, "id"), actorOf(ctx)); } catch (e) { return fail("/admin/news", e); }
  redirect(flashUrl("/admin/news", "ok", "Announcement deleted"));
}

export async function probeNowAction(form: FormData) {
  let message = "";
  try {
    requireAdmin(await guard(form));
    const db = getPrisma();
    const info = await getServerInfo(db);
    if (!info.javaAddress && !info.bedrockAddress) throw new AppError("VALIDATION", "Set the server address first (Admin > Overview > Server address)");
    const r = await runProbe(db, info);
    const w = (v: boolean | null) => (v === null ? "not set" : v ? "online" : "OFFLINE");
    message = `Checked${r.throttled ? " (a check just ran, showing its result)" : ""}: Java ${w(r.java)}, Bedrock ${w(r.bedrock)}`;
  } catch (e) { return fail("/admin/uptime", e); }
  redirect(flashUrl("/admin/uptime", "ok", message));
}

export async function saveSkinAction(form: FormData) {
  let message = "";
  try {
    const ctx = requireLinked(await guard(form));
    const db = getPrisma();
    const account = await db.minecraftAccount.findUnique({ where: { userId: ctx.user.id } });
    if (!account) throw new AppError("ACCOUNT_NOT_LINKED", "Link your Minecraft account first");
    if (str(form, "remove") === "1") { await clearSkin(db, account.id); message = "Skin removed"; }
    else {
      const type = str(form, "type") === "URL" ? "URL" : "MOJANG";
      await setSkin(db, account.id, { type, value: str(form, "value") });
      message = "Skin saved. It now shows next to you on the leaderboard.";
    }
  } catch (e) { return fail("/account", e); }
  revalidatePath("/");
  redirect(flashUrl("/account", "ok", message));
}

export async function adminDiscordAction(form: FormData) {
  let message = "";
  try {
    requireAdmin(await guard(form));
    await setDiscordUrl(getPrisma(), str(form, "discordUrl"));
    message = str(form, "discordUrl").trim() ? "Discord link saved. /discord now sends people there." : "Discord link removed";
  } catch (e) { return fail("/admin", e); }
  revalidatePath("/", "layout");
  redirect(flashUrl("/admin", "ok", message));
}

/** Admin: one sign-in provider's switch, Client ID and Secret (empty ID = off; Google and Custom start off). */
export async function adminOauthAction(form: FormData) {
  let message = "";
  try {
    const a = requireAdmin(await guard(form));
    const provider = str(form, "provider");
    if (!isProvider(provider)) throw new AppError("VALIDATION", "Unknown provider");
    const custom = provider === "custom" ? { label: str(form, "label"), authorizeUrl: str(form, "authorizeUrl"), tokenUrl: str(form, "tokenUrl"), userinfoUrl: str(form, "userinfoUrl"), scope: str(form, "scope"), idField: str(form, "idField") || "id", nameField: str(form, "nameField") || "name" } : undefined;
    await saveProviderConfig(getPrisma(), provider, { enabled: str(form, "enabled") === "1", clientId: str(form, "clientId"), clientSecret: str(form, "clientSecret"), custom }, { actorUserId: a.user.id });
    message = !str(form, "clientId").trim() ? "Turned off and cleared." : str(form, "enabled") === "1" ? "Saved. Players now see the Link button in Settings." : "Saved, but it is still switched off (tick the box to turn it on).";
  } catch (e) { return fail("/admin/linking", e); }
  revalidatePath("/", "layout");
  redirect(flashUrl("/admin/linking", "ok", message));
}

/** Player: "Link ..." sends them to the provider to approve; the way back is /api/discord/callback or /api/oauth/callback/<provider>. */
export async function oauthStartAction(form: FormData) {
  let to = "";
  try {
    const a = await guard(form);
    const provider = str(form, "provider");
    if (!isProvider(provider)) throw new AppError("VALIDATION", "Unknown provider");
    const db = getPrisma();
    await consume(db, `oauth:start:${a.user.id}`, 10, 3600);
    const cfg = await getProviderConfig(db, provider);
    if (!cfg.enabled) throw new AppError("VALIDATION", `Linking with ${cfg.label} is not turned on on this website.`);
    const h = await headers();
    const origin = siteOrigin(process.env, h.get("x-forwarded-host") ?? h.get("host"), h.get("x-forwarded-proto"));
    const state = randomBytes(24).toString("hex");
    (await cookies()).set(OAUTH_STATE_COOKIE(), `${provider}:${state}`, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 600 });
    to = authorizeUrl(cfg, origin, state);
  } catch (e) { return fail("/settings", e); }
  redirect(to);
}

export async function oauthUnlinkAction(form: FormData) {
  try {
    const a = await guard(form);
    const provider = str(form, "provider");
    if (!isProvider(provider)) throw new AppError("VALIDATION", "Unknown provider");
    await unlinkAccount(getPrisma(), a.user.id, provider, await clientContext());
  } catch (e) { return fail("/settings", e); }
  revalidatePath("/settings");
  redirect(flashUrl("/settings", "ok", "Unlinked"));
}

export async function saveBrandingAction(form: FormData) {
  try {
    const ctx = requireAdmin(await guard(form));
    await setBranding(getPrisma(), {
      currencyOne: str(form, "currencyOne"), currencyMany: str(form, "currencyMany"), description: str(form, "description"), footer: str(form, "footer"),
      poweredBy: form.get("poweredBy") === "1", serverName: str(form, "serverName"), hiddenNav: form.getAll("hiddenNav").map(String), linksText: str(form, "links"),
    }, actorOf(ctx));
  } catch (e) { return fail("/admin/branding", e); }
  revalidatePath("/", "layout");
  redirect(flashUrl("/admin/branding", "ok", "Branding saved"));
}

export async function saveLicenseAction(form: FormData) {
  let why: string | null;
  try {
    requireAdmin(await guard(form));
    const key = str(form, "key");
    why = key ? await activateLicenseKey(getPrisma(), key) : await refreshLicense(getPrisma());
    resetLicenseCache();
  } catch (e) { return fail("/admin/license", e); }
  revalidatePath("/", "layout");
  redirect(why ? flashUrl("/admin/license", "e", reasonText(why)) : flashUrl("/admin/license", "ok", "License is active"));
}

export async function updateKeyAction(form: FormData) {
  let why: string | null;
  try {
    requireAdmin(await guard(form));
    const code = str(form, "code");
    if (!code) return fail("/admin/license", new AppError("VALIDATION", "Type the update key first"));
    why = await applyUpdateKey(getPrisma(), code);
    resetLicenseCache();
  } catch (e) { return fail("/admin/license", e); }
  revalidatePath("/", "layout");
  redirect(why ? flashUrl("/admin/license", "e", reasonText(why)) : flashUrl("/admin/license", "ok", "Update key accepted"));
}

export async function profileTextAction(form: FormData) {
  const dest = form.get("from") === "settings" ? "/settings" : "/account";
  try {
    const ctx = requireLinked(await guard(form));
    await saveProfileText(getPrisma(), ctx.user.id, { bio: str(form, "bio"), isPublic: form.get("isPublic") === "1" });
  } catch (e) { return fail(dest, e); }
  revalidatePath("/u/[name]", "page");
  redirect(flashUrl(dest, "ok", "Profile saved") + (dest === "/account" ? "#profile" : ""));
}

export async function profileImageAction(form: FormData) {
  let message = "";
  try {
    const ctx = requireLinked(await guard(form));
    const kind = str(form, "kind") === "banner" ? "banner" : "avatar";
    const db = getPrisma();
    if (str(form, "remove") === "1") { await clearProfileImage(db, ctx.user.id, kind); message = `${kind === "avatar" ? "Avatar" : "Banner"} removed`; }
    else {
      const f = form.get("file");
      if (!(f instanceof File) || f.size === 0) throw new AppError("VALIDATION", "Choose a picture file first");
      if (f.size > 2_800_000) throw new AppError("VALIDATION", "That picture is too big");
      const info = await saveProfileImage(db, ctx.user, kind, new Uint8Array(await f.arrayBuffer()));
      message = `${kind === "avatar" ? "Avatar" : "Banner"} saved${info.animated ? " (moving picture)" : ""}`;
    }
  } catch (e) { return fail("/account", e); }
  revalidatePath("/u/[name]", "page");
  redirect(flashUrl("/account", "ok", message) + "#profile");
}

export async function adminProfileStaffAction(form: FormData) {
  let message = "";
  try {
    requireAdmin(await guard(form));
    const list = await setStaffRanks(getPrisma(), str(form, "ranks"));
    message = list.length ? `Staff ranks for moving pictures: ${list.join(", ")}` : "Only website admins can use moving pictures now";
  } catch (e) { return fail("/admin", e); }
  redirect(flashUrl("/admin", "ok", message));
}

export async function adminServerInfoAction(form: FormData) {
  let message = "";
  try {
    requireAdmin(await guard(form));
    await setServerInfo(getPrisma(), {
      javaAddress: str(form, "javaAddress"), bedrockAddress: str(form, "bedrockAddress"),
      bedrockPort: Number(str(form, "bedrockPort") || "19132"), showStatus: str(form, "showStatus") === "1",
      bedrockConnectUrl: str(form, "bedrockConnectUrl"), motd: str(form, "motd"),
    });
    message = "Server info saved";
  } catch (e) { return fail("/admin", e); }
  revalidatePath("/");
  redirect(flashUrl("/admin", "ok", message));
}

export async function adminVoteAction(form: FormData) {
  let message = "";
  try {
    requireAdmin(await guard(form));
    const db = getPrisma();
    const sites = parseVoteSites(str(form, "sites"));
    await setVoteConfig(db, { tokens: Number(str(form, "tokens")), cooldownHours: Number(str(form, "cooldownHours")) });
    await setVoteMode(db, str(form, "mode"));
    await replaceVoteSites(db, sites);
    message = `Voting saved: ${sites.length} site(s)`;
  } catch (e) { return fail("/admin", e); }
  redirect(flashUrl("/admin", "ok", message));
}

export async function leaderboardLinkedOnlyAction(form: FormData) {
  let message = "";
  try {
    requireAdmin(await guard(form));
    const on = str(form, "linkedOnly") === "1";
    await setSetting(getPrisma(), LB_LINKED_ONLY_KEY, on ? "1" : "0");
    message = on ? "Leaderboard now lists only players with a website account" : "Leaderboard lists every player again";
  } catch (e) { return fail("/admin", e); }
  redirect(flashUrl("/admin", "ok", message));
}

// ------------------------------------------------------------------ theme
const themeCookie = (v: string, maxAge = 60 * 60 * 24 * 365) => ({ value: v, sameSite: "lax" as const, secure: process.env.NODE_ENV === "production", path: "/", maxAge });

/** Display preferences (no account needed, only two cookies): turn all animations off, compact spacing. */
export async function setPrefsAction(form: FormData) {
  const jar = await cookies();
  jar.set("ts_motion", form.get("motionOff") === "1" ? "off" : "on", themeCookie(form.get("motionOff") === "1" ? "off" : "on"));
  jar.set("ts_dense", form.get("dense") === "1" ? "1" : "0", themeCookie(form.get("dense") === "1" ? "1" : "0"));
  const tv = str(form, "tv");
  jar.set("ts_tv", tv === "on" || tv === "off" ? tv : "auto", themeCookie(tv === "on" || tv === "off" ? tv : "auto"));
  revalidatePath("/", "layout");
  redirect(flashUrl("/settings", "ok", "Saved"));
}

export async function setThemeAction(form: FormData) {
  const theme = str(form, "theme");
  const ctx = await currentAuth();
  const jar = await cookies();
  // Animated themes: admins on every page, everybody else only on the developer docs (setDocsThemeAction). Enforced here (and again when rendering), so a crafted request gets nothing.
  let ok = false;
  const admin = ctx?.user.role === "ADMIN";
  if (ALL_THEMES.includes(theme)) ok = !isAnimated(theme) || admin;
  else if (isSoundTheme(theme)) ok = canUseTheme(theme, { admin, sound: admin || (await userHasSoundAccess(getPrisma(), ctx?.user.id ?? null).catch(() => false)) });
  else if (theme === "mine") ok = parseMine(jar.get("ts_mine")?.value) !== null;
  else { const c = (await listCustomThemes(getPrisma()).catch(() => [])).find((t) => t.id === theme); ok = !!c && (c.fx === "none" || ctx?.user.role === "ADMIN"); }
  if (!ok) return;
  jar.set("ts_theme", theme, themeCookie(theme));
  revalidatePath("/", "layout");
}

/**
 * The developer docs (/dev/docs) let EVERYONE try every theme, animated ones too. This is kept in its own cookie that only the docs pages read,
 * so it never changes how the rest of the site looks and the "animated themes are admin-only" rule stays true everywhere else.
 */
export async function setDocsThemeAction(form: FormData) {
  const theme = str(form, "theme");
  const jar = await cookies();
  if (theme === "") { jar.delete("ts_doctheme"); revalidatePath("/", "layout"); return; }
  let ok = ALL_THEMES.includes(theme) || isSoundTheme(theme);
  if (!ok && theme === "mine") ok = parseMine(jar.get("ts_mine")?.value) !== null;
  if (!ok && !ALL_THEMES.includes(theme) && !isSoundTheme(theme) && theme !== "mine") ok = (await listCustomThemes(getPrisma()).catch(() => [])).some((t) => t.id === theme);
  if (!ok) return;
  jar.set("ts_doctheme", theme, themeCookie(theme));
  revalidatePath("/", "layout");
}

/** Every visitor can make one colours-only theme of their own (kept in their browser, no animation, always readable). */
export async function setMyThemeAction(form: FormData) {
  const code = str(form, "code").trim();
  const value = code ? mineFromCode(code) : mineCookie(Object.fromEntries(COLOR_KEYS.map((k) => [k, str(form, k)])));
  if (!value) return;
  const jar = await cookies();
  jar.set("ts_mine", value, themeCookie(value));
  jar.set("ts_theme", "mine", themeCookie("mine"));
  jar.delete("ts_doctheme");   // the docs pages follow "my colours" too
  revalidatePath("/", "layout");
}

export async function applyTemplateAction(form: FormData) {
  let msg = "";
  const back = str(form, "back") === "/admin/templates" ? "/admin/templates" : "/admin/appearance";
  try {
    const ctx = requireAdmin(await guard(form));
    const t = await applyTemplate(getPrisma(), str(form, "template"), str(form, "branding") === "1", { actorUserId: ctx.user.id, actorLabel: `web:${ctx.user.minecraftUsername}` });
    msg = `Template "${t.label}" is on`;
  } catch (e) { return fail(back, e); }
  revalidatePath("/", "layout");
  redirect(flashUrl(back, "ok", msg));
}

/** Shop packs: check or import the store (categories and items) from JSON text or a file. Items with commands arrive switched off. */
export async function importShopPackAction(form: FormData) {
  let ok = "";
  try {
    const ctx = requireAdmin(await guard(form));
    const f = form.get("file");
    let text = str(form, "pack");
    if (f instanceof File && f.size > 0) {
      if (f.size > 150_000) throw new AppError("VALIDATION", "That file is too big to be a shop pack");
      text = await f.text();
    }
    const dry = form.get("check") === "on";
    const r = await importShopPack(getPrisma(), text, actorOf(ctx), dry);
    const more = (l: string[]) => (l.length ? ` ${l.slice(0, 3).join("; ")}${l.length > 3 ? ` (+${l.length - 3} more)` : ""}.` : "");
    ok = `${dry ? "Check passed, nothing was changed: it would add" : "Added"} ${r.categoriesNew} categories and ${r.itemsNew} items.`
      + (r.needReview.length ? ` ${r.needReview.length} item(s) with server commands ${dry ? "will arrive" : "arrived"} switched OFF so you can read the commands first:${more(r.needReview)}` : "")
      + (r.itemsSkipped.length ? ` Skipped ${r.itemsSkipped.length}:${more(r.itemsSkipped)}` : "");
  } catch (e) { return fail("/admin/shop", e); }
  revalidatePath("/", "layout");
  redirect(flashUrl("/admin/shop", "ok", ok.slice(0, 700)));
}

/** Premade shop packs: everything arrives switched OFF (nothing goes on sale until the admin switches it on). */
export async function importPremadeShopAction(form: FormData) {
  let ok = "";
  try {
    const ctx = requireAdmin(await guard(form));
    const p = PREMADE_SHOP_PACKS.find((x) => x.id === str(form, "id"));
    if (!p) throw new AppError("NOT_FOUND", "That premade pack does not exist");
    const r = await importShopPack(getPrisma(), JSON.stringify(p.pack), actorOf(ctx), false, true);
    ok = `Added "${p.label}": ${r.categoriesNew} categories and ${r.itemsNew} items, all switched OFF.${r.itemsSkipped.length ? ` ${r.itemsSkipped.length} already there.` : ""} Set your prices, then switch them on under Admin > Shop.`;
  } catch (e) { return fail("/admin/shop", e); }
  revalidatePath("/", "layout");
  redirect(flashUrl("/admin/shop", "ok", ok.slice(0, 700)));
}

/** Template packs: install a pack (pasted text or an uploaded file), make a template by hand, or delete one of the admins' own. */
export async function installPackAction(form: FormData) {
  let msg = "";
  try {
    const ctx = requireAdmin(await guard(form));
    const f = form.get("file");
    let text = str(form, "pack");
    if (f instanceof File && f.size > 0) {
      if (f.size > 40_000) throw new AppError("VALIDATION", "That file is too big to be a template pack");
      text = await f.text();
    } else if (str(form, "url")) {
      // "other: a direct link to a pack file" (https only, public addresses only, small file)
      text = (await safeGet(str(form, "url"), 40_000)).toString("utf8");
    }
    if (!text.trim()) throw new AppError("VALIDATION", "Choose a file, paste the pack text, or give a direct link to a pack file");
    parsePack(text);   // reads it first so a bad pack never changes anything
    const r = await installPack(getPrisma(), text, actorOf(ctx));
    msg = `Installed "${r.template.label}"${r.theme ? ` with the theme "${r.theme.name}"` : ""}. Switch it on below.`;
  } catch (e) { return fail("/admin/templates", e); }
  revalidatePath("/", "layout");
  redirect(flashUrl("/admin/templates", "ok", msg));
}

export async function saveTemplateAction(form: FormData) {
  let msg = "";
  try {
    const ctx = requireAdmin(await guard(form));
    const fields = checkTemplateFields({
      label: str(form, "label"), about: str(form, "about"), siteName: str(form, "siteName"), eyebrow: str(form, "eyebrow"),
      words: [str(form, "w1"), str(form, "w2"), str(form, "w3")], tagline: str(form, "tagline"), coin: str(form, "coin"),
      primary: str(form, "primary"), secondary: str(form, "secondary"),
      steps: [1, 2, 3].map((i) => [str(form, `s${i}t`), str(form, `s${i}x`)]),
    });
    const t = await saveCustomTemplate(getPrisma(), str(form, "slug") || slugify(fields.label), fields, str(form, "theme") || "dark", actorOf(ctx));
    msg = `Template "${t.label}" saved`;
  } catch (e) { return fail("/admin/templates", e); }
  revalidatePath("/", "layout");
  redirect(flashUrl("/admin/templates", "ok", msg));
}

export async function deleteTemplateAction(form: FormData) {
  try {
    const ctx = requireAdmin(await guard(form));
    await deleteCustomTemplate(getPrisma(), str(form, "id"), actorOf(ctx));
  } catch (e) { return fail("/admin/templates", e); }
  revalidatePath("/", "layout");
  redirect(flashUrl("/admin/templates", "ok", "Template deleted"));
}

export async function saveThemeAction(form: FormData) {
  let msg = "";
  try {
    const ctx = requireAdmin(await guard(form));
    const t = await saveCustomTheme(getPrisma(), {
      slug: str(form, "slug"), name: str(form, "name"), colors: Object.fromEntries(COLOR_KEYS.map((k) => [k, str(form, k)])),
      fx: str(form, "fx") || "none", fx1: str(form, "fx1"), fx2: str(form, "fx2"),
    }, { actorUserId: ctx.user.id, actorLabel: `web:${ctx.user.minecraftUsername}` });
    msg = `Theme "${t.name}" saved`;
  } catch (e) { return fail("/admin/themes", e); }
  revalidatePath("/", "layout");
  redirect(flashUrl("/admin/themes", "ok", msg));
}

export async function saveBuiltinThemeAction(form: FormData) {
  let msg = "";
  try {
    const ctx = requireAdmin(await guard(form));
    const id = str(form, "id");
    await saveBuiltinOverride(getPrisma(), id, Object.fromEntries(COLOR_KEYS.map((k) => [k, str(form, k)])), ALL_THEMES, { actorUserId: ctx.user.id, actorLabel: `web:${ctx.user.minecraftUsername}` });
    msg = `Colours of "${id}" saved`;
  } catch (e) { return fail("/admin/themes", e); }
  revalidatePath("/", "layout");
  redirect(flashUrl("/admin/themes", "ok", msg));
}

export async function resetBuiltinThemeAction(form: FormData) {
  try {
    const ctx = requireAdmin(await guard(form));
    await resetBuiltinOverride(getPrisma(), str(form, "id"), { actorUserId: ctx.user.id, actorLabel: `web:${ctx.user.minecraftUsername}` });
  } catch (e) { return fail("/admin/themes", e); }
  revalidatePath("/", "layout");
  redirect(flashUrl("/admin/themes", "ok", "Original colours restored"));
}

export async function deleteThemeAction(form: FormData) {
  try {
    const ctx = requireAdmin(await guard(form));
    await deleteCustomTheme(getPrisma(), str(form, "id"), { actorUserId: ctx.user.id, actorLabel: `web:${ctx.user.minecraftUsername}` });
  } catch (e) { return fail("/admin/themes", e); }
  revalidatePath("/", "layout");
  redirect(flashUrl("/admin/themes", "ok", "Theme deleted"));
}

// ------------------------------------------------------------------ shop editor
const actorOf = (ctx: { user: { id: string; minecraftUsername: string } }) => ({ actorUserId: ctx.user.id, actorLabel: `web:${ctx.user.minecraftUsername}` });
/** An uploaded picture file wins over the link box; with no file, the link box (https link, or an earlier /img/ upload) is used. */
async function pictureFrom(form: FormData, fileKey: string, linkKey: string, ctx: Parameters<typeof actorOf>[0]): Promise<string> {
  const f = form.get(fileKey);
  if (f instanceof File && f.size > 0) {
    const a = actorOf(ctx);
    return saveImage(getPrisma(), new Uint8Array(await f.arrayBuffer()), a.actorLabel, a.actorUserId);
  }
  return str(form, linkKey);
}
const back = (to: string, m: { ok?: string; e?: string }) => redirect(flashUrl(to, m.e ? "e" : "ok", m.e ?? m.ok ?? ""));

export async function saveShopStatusAction(form: FormData) {
  let msg = "";
  try {
    const ctx = requireAdmin(await guard(form));
    const st = await setShopStatus(getPrisma(), { closed: str(form, "closed") === "1", message: str(form, "message") }, actorOf(ctx));
    msg = st.closed ? "Shop is now CLOSED" : "Shop is now open";
  } catch (e) { return back("/admin/shop", { e: safeMessage(e) }); }
  revalidatePath("/shop");
  back("/admin/shop", { ok: msg });
}

export async function saveCategoryAction(form: FormData) {
  let msg = "";
  try {
    const ctx = requireAdmin(await guard(form));
    await saveCategory(getPrisma(), { id: str(form, "id") || undefined, name: str(form, "name"), description: str(form, "description"),
      iconMaterial: str(form, "iconMaterial"), sortOrder: str(form, "sortOrder") || "0", enabled: form.get("enabled") === "on" }, actorOf(ctx));
    msg = "Category saved";
  } catch (e) { return back("/admin/shop", { e: safeMessage(e) }); }
  back("/admin/shop", { ok: msg });
}

export async function deleteCategoryAction(form: FormData) {
  let msg = "";
  try {
    const ctx = requireAdmin(await guard(form));
    const r = await deleteCategory(getPrisma(), str(form, "id"), actorOf(ctx));
    msg = r === "deleted" ? "Category deleted" : "Category hidden (removed items still refer to it)";
  } catch (e) { return back("/admin/shop", { e: safeMessage(e) }); }
  back("/admin/shop", { ok: msg });
}

export async function saveProductAction(form: FormData) {
  let msg = "";
  try {
    const ctx = requireAdmin(await guard(form));
    await saveProduct(getPrisma(), {
      id: str(form, "id") || undefined, categoryId: str(form, "categoryId"), name: str(form, "name"), description: str(form, "description"),
      imageUrl: await pictureFrom(form, "imageFile", "imageUrl", ctx), rankName: str(form, "rankName"), eventSlug: str(form, "eventSlug"), cosmeticOnly: form.get("cosmeticOnly") === "on", price: str(form, "price"), type: str(form, "type") || "ITEM", iconMaterial: str(form, "iconMaterial"),
      lore: str(form, "lore"), priceFormat: str(form, "priceFormat"), commands: str(form, "commands"), stockLimit: str(form, "stockLimit"), perPlayerLimit: str(form, "perPlayerLimit"),
      sortOrder: str(form, "sortOrder") || "0", enabled: form.get("enabled") === "on",
    }, actorOf(ctx));
    msg = "Item saved";
  } catch (e) { return back("/admin/shop", { e: safeMessage(e) }); }
  back("/admin/shop", { ok: msg });
}

export async function deleteProductAction(form: FormData) {
  let msg = "";
  try {
    const ctx = requireAdmin(await guard(form));
    await deleteProduct(getPrisma(), str(form, "id"), actorOf(ctx));
    msg = "Item removed from the shop";
  } catch (e) { return back("/admin/shop", { e: safeMessage(e) }); }
  back("/admin/shop", { ok: msg });
}

export async function saveAppearanceAction(form: FormData) {
  let msg = "";
  try {
    const ctx = requireAdmin(await guard(form));
    await setAppearance(getPrisma(), { siteName: str(form, "siteName"), logoUrl: await pictureFrom(form, "logoFile", "logoUrl", ctx), backgroundUrl: await pictureFrom(form, "backgroundFile", "backgroundUrl", ctx), faviconUrl: await pictureFrom(form, "faviconFile", "faviconUrl", ctx), defaultTheme: str(form, "defaultTheme") }, actorOf(ctx));
    revalidatePath("/", "layout");
    msg = "Appearance saved";
  } catch (e) { return back("/admin/appearance", { e: safeMessage(e) }); }
  back("/admin/appearance", { ok: msg });
}

export async function saveRankAction(form: FormData) {
  let msg = "";
  try {
    const ctx = requireAdmin(await guard(form));
    const name = str(form, "name").toLowerCase();
    const priority = Number.parseInt(str(form, "priority") || "0", 10);
    if (!Number.isInteger(priority)) throw new Error("Priority must be a whole number");
    const data = { name, displayName: str(form, "displayName") || name, priority, animated: form.get("animated") === "on", lpGroup: str(form, "lpGroup"), tabPrefix: str(form, "tabPrefix") };
    const db = getPrisma();
    if (form.get("isNew") === "1") { await createRank(db, data, actorOf(ctx)); msg = `Rank ${name} created`; }
    else { await updateRank(db, data, actorOf(ctx)); msg = `Rank ${name} saved`; }
  } catch (e) { return back("/admin/ranks", { e: safeMessage(e) }); }
  back("/admin/ranks", { ok: msg });
}

/** Rank automation: which plugins' commands are added when a rank is given or taken away, and what they are. */
export async function saveRankHooksAction(form: FormData) {
  try {
    const ctx = requireAdmin(await guard(form));
    const input: Partial<Record<HookId, { enabled: boolean; grant: string; revoke: string }>> = {};
    for (const id of HOOK_IDS) input[id] = { enabled: form.get(`${id}_enabled`) === "on", grant: str(form, `${id}_grant`), revoke: str(form, `${id}_revoke`) };
    await setRankHooks(getPrisma(), input, actorOf(ctx));
  } catch (e) { return back("/admin/ranks", { e: safeMessage(e) }); }
  back("/admin/ranks", { ok: "Rank automation saved" });
}

/** Which developer docs ordinary visitors may read (admins always see all). */
export async function savePublicDocsAction(form: FormData) {
  try {
    const ctx = requireAdmin(await guard(form));
    await setPublicDocs(getPrisma(), DEV_DOCS.map((d) => d.slug as string).filter((slug) => form.get(`doc_${slug}`) === "on"), actorOf(ctx));
  } catch (e) { return back("/admin/docs", { e: safeMessage(e) }); }
  back("/admin/docs", { ok: "Public docs saved" });
}

// ------------------------------------------------------------------------------------------------ profile shop
export async function buyProfileItemAction(form: FormData) {
  let message = "";
  try {
    const ctx = requireLinked(await guard(form));
    // Only the item id comes from the browser. The price is read from the database.
    const r = await buyItem(getPrisma(), { userId: ctx.user.id, itemId: str(form, "itemId") });
    message = r.replayed ? `You already own ${r.item.name}.` : `Bought ${r.item.name}. Balance: ${r.balance}`;
  } catch (e) { return fail("/profile-shop", e); }
  redirect(flashUrl("/profile-shop", "ok", message));
}

export async function equipProfileItemAction(form: FormData) {
  let message = "";
  const dest = form.get("from") === "settings" ? "/settings" : "/profile-shop";
  try {
    const ctx = requireLinked(await guard(form));
    const r = await setEquipped(getPrisma(), { userId: ctx.user.id, itemId: str(form, "itemId"), on: str(form, "on") === "1" });
    message = r.on ? `${r.item.name} is on your profile.` : `${r.item.name} is off your profile.`;
  } catch (e) { return fail(dest, e); }
  redirect(flashUrl(dest, "ok", message));
}

export async function saveProfileItemAction(form: FormData) {
  try {
    const ctx = requireAdmin(await guard(form));
    await saveItem(getPrisma(), {
      slug: str(form, "slug"), kind: str(form, "kind"), name: str(form, "name"), description: str(form, "description"), icon: str(form, "icon"), color: str(form, "color"),
      style: str(form, "style"), price: Number(str(form, "price") || "0"), enabled: form.get("enabled") === "on", sortOrder: Number(str(form, "sortOrder") || "0"),
    }, actorOf(ctx));
  } catch (e) { return back("/admin/profile-shop", { e: safeMessage(e) }); }
  back("/admin/profile-shop", { ok: "Item saved" });
}

export async function deleteProfileItemAction(form: FormData) {
  try {
    const ctx = requireAdmin(await guard(form));
    await deleteItem(getPrisma(), str(form, "slug"), actorOf(ctx));
  } catch (e) { return back("/admin/profile-shop", { e: safeMessage(e) }); }
  back("/admin/profile-shop", { ok: "Item deleted" });
}

/** Admin: give a badge or effect to a player, take it away, set exactly which badges a player wears, or add the premade (not for sale) items. */
export async function adminProfileItemAction(form: FormData) {
  let ok = "";
  try {
    const ctx = requireAdmin(await guard(form));
    const op = str(form, "op"), db = getPrisma(), actor = actorOf(ctx);
    if (op === "give") { const r = await giveItem(db, { player: str(form, "player"), slug: str(form, "slug"), equip: form.get("equip") === "on" }, actor); ok = r.already ? `${r.username} already had ${r.itemName}.` : `Gave ${r.itemName} to ${r.username}.`; }
    else if (op === "remove") { const r = await removeItem(db, { player: str(form, "player"), slug: str(form, "slug") }, actor); ok = `Removed ${r.itemName} from ${r.username}.`; }
    else if (op === "set") { const r = await setBadges(db, { player: str(form, "player"), slugs: str(form, "slugs").split(/[\s,]+/).filter(Boolean) }, actor); ok = `${r.username} now wears: ${r.shown.join(", ") || "no badges"}.`; }
    else if (op === "premade") { const r = await installPremadeProfileItems(db, actor); ok = r.added ? `Added ${r.added} premade items, all not for sale.` : "The premade items were already there."; }
    else throw new AppError("VALIDATION", "Unknown action");
  } catch (e) { return back("/admin/profile-shop", { e: safeMessage(e) }); }
  revalidatePath("/", "layout");
  back("/admin/profile-shop", { ok: ok.slice(0, 400) });
}

/** A page of the developer docs written by an admin (new or changed). */
export async function saveCustomDocAction(form: FormData) {
  try {
    const ctx = requireAdmin(await guard(form));
    await saveCustomDoc(getPrisma(), { slug: str(form, "slug"), title: str(form, "title"), body: String(form.get("body") ?? ""), isPublic: form.get("isPublic") === "on" }, actorOf(ctx));
  } catch (e) { return back("/admin/docs", { e: safeMessage(e) }); }
  back("/admin/docs", { ok: "Page saved" });
}

export async function deleteCustomDocAction(form: FormData) {
  try {
    const ctx = requireAdmin(await guard(form));
    await deleteCustomDoc(getPrisma(), str(form, "slug"), actorOf(ctx));
  } catch (e) { return back("/admin/docs", { e: safeMessage(e) }); }
  back("/admin/docs", { ok: "Page deleted" });
}

/** Website ranks (the badges on profiles): make or change one. */
export async function saveWebRankAction(form: FormData) {
  try {
    const ctx = requireAdmin(await guard(form));
    await saveWebRank(getPrisma(), { name: str(form, "name"), display: str(form, "display"), priority: Number(str(form, "priority") || "0"), staff: form.get("staff") === "on", admin: form.get("admin") === "on" }, actorOf(ctx));
  } catch (e) { return back("/admin/webranks", { e: safeMessage(e) }); }
  back("/admin/webranks", { ok: "Website rank saved" });
}

export async function deleteWebRankAction(form: FormData) {
  try {
    const ctx = requireAdmin(await guard(form));
    await deleteWebRank(getPrisma(), str(form, "name"), actorOf(ctx));
  } catch (e) { return back("/admin/webranks", { e: safeMessage(e) }); }
  back("/admin/webranks", { ok: "Website rank deleted" });
}

/** Give or take a website rank from the admin page (the same thing as /tokens admin webrank give|remove). */
export async function giveWebRankAction(form: FormData) {
  let msg = "";
  try {
    const ctx = requireAdmin(await guard(form));
    const account = await findAccountByUsername(getPrisma(), str(form, "player"));
    if (!account) throw new AppError("NOT_FOUND", "That player has never joined the server");
    const give = str(form, "mode") !== "remove";
    const r = await giveWebRank(getPrisma(), { mcAccountId: account.id, rank: str(form, "rank"), give }, actorOf(ctx));
    msg = r.changed ? `${r.username} ${give ? "now has" : "no longer has"} the website rank ${r.rank}` : `${r.username} ${give ? "already has" : "does not have"} ${r.rank}`;
  } catch (e) { return back("/admin/webranks", { e: safeMessage(e) }); }
  back("/admin/webranks", { ok: msg });
}

export async function deleteRankAction(form: FormData) {
  let msg = "";
  try {
    const ctx = requireAdmin(await guard(form));
    const name = str(form, "name");
    const r = await deleteRank(getPrisma(), name, actorOf(ctx));
    msg = `Rank ${name} deleted` + (r.holders ? ` (${r.holders} player(s) had it; their in-game permissions are not changed)` : "");
  } catch (e) { return back("/admin/ranks", { e: safeMessage(e) }); }
  back("/admin/ranks", { ok: msg });
}

export async function redeemVoucherAction(form: FormData) {
  let msg = "";
  try {
    const ctx = requireLinked(await guard(form));
    const db = getPrisma();
    const account = await db.minecraftAccount.findUnique({ where: { userId: ctx.user.id } });
    if (!account) throw new AppError("ACCOUNT_NOT_LINKED", "Link your Minecraft account first");
    const r = await redeemAnyCode(db, { mcAccountId: account.id, code: str(form, "code"), mainName: (await getBranding(db).catch(() => null))?.currencyMany ?? "tokens" });
    msg = r.eventName ? `+${r.tokens} ${r.tokenName}! You now have ${r.balance}. Spend them in the Shop while ${r.eventName} lasts.` : `+${r.tokens} ${r.tokenName}! You now have ${r.balance}. Spend them in the Shop.`;
  } catch (e) { return fail("/events", e); }
  redirect(flashUrl("/events", "ok", msg));
}

export async function createCodesAction(form: FormData) {
  let msg = "";
  try {
    const ctx = requireAdmin(await guard(form));
    const exp = str(form, "expiresAt").trim();
    const codes = await createCodes(getPrisma(), {
      code: str(form, "code"), count: Number(str(form, "count") || "1"), currency: str(form, "currency"), amount: Number(str(form, "amount")),
      maxUses: Number(str(form, "maxUses") || "1"), expiresAt: exp ? parseEventDate(exp, true) : null, note: str(form, "note"),
    }, actorOf(ctx));
    msg = codes.length === 1 ? `Code ${codes[0]} is ready` : `${codes.length} codes made: ${codes.slice(0, 5).join(", ")}${codes.length > 5 ? " …" : ""} (all are listed below)`;
  } catch (e) { return back("/admin/codes", { e: safeMessage(e) }); }
  back("/admin/codes", { ok: msg });
}

export async function codeToggleAction(form: FormData) {
  try {
    const ctx = requireAdmin(await guard(form));
    const id = str(form, "id");
    if (form.get("delete") === "1") await deleteCode(getPrisma(), id, actorOf(ctx));
    else await setCodeEnabled(getPrisma(), id, form.get("enable") === "1", actorOf(ctx));
  } catch (e) { return back("/admin/codes", { e: safeMessage(e) }); }
  back("/admin/codes", { ok: "Done" });
}

export async function saveEventAction(form: FormData) {
  let msg = "";
  try {
    const ctx = requireAdmin(await guard(form));
    const slug = str(form, "slug").toLowerCase();
    await saveEvent(getPrisma(), { slug, name: str(form, "name") || undefined, tokenName: str(form, "tokenName") || undefined,
      startsAt: parseEventDate(str(form, "startsAt"), false), endsAt: parseEventDate(str(form, "endsAt"), true), enabled: form.get("enabled") === "on" },
      actorOf(ctx), { create: form.get("isNew") === "1" });
    msg = `Event ${slug} saved`;
  } catch (e) { return back("/admin/events", { e: safeMessage(e) }); }
  back("/admin/events", { ok: msg });
}

export async function deleteEventAction(form: FormData) {
  let msg = "";
  try {
    const ctx = requireAdmin(await guard(form));
    await deleteEvent(getPrisma(), str(form, "slug"), actorOf(ctx));
    msg = "Event deleted";
  } catch (e) { return back("/admin/events", { e: safeMessage(e) }); }
  back("/admin/events", { ok: msg });
}

export async function makeVouchersAction(form: FormData) {
  let msg = "";
  try {
    const ctx = requireAdmin(await guard(form));
    const codes = await createVouchers(getPrisma(), { slug: str(form, "slug"), count: Number.parseInt(str(form, "count") || "1", 10), tokens: Number.parseInt(str(form, "tokens") || "1", 10) }, actorOf(ctx));
    msg = `Made ${codes.length} voucher code(s). They are listed under the event below.`;
  } catch (e) { return back("/admin/events", { e: safeMessage(e) }); }
  back("/admin/events", { ok: msg });
}

export async function toggleEventAction(form: FormData) {
  let msg = "";
  try {
    const ctx = requireAdmin(await guard(form));
    const on = str(form, "enabled") === "1";
    await setEventEnabled(getPrisma(), str(form, "slug"), on, actorOf(ctx));
    msg = on ? "Event switched on" : "Event switched off";
  } catch (e) { return back("/admin/events", { e: safeMessage(e) }); }
  back("/admin/events", { ok: msg });
}

export async function saveExtrasAction(form: FormData) {
  try {
    const ctx = requireAdmin(await guard(form));
    const old = await getExtras(getPrisma());
    const n = (k: string) => Number(str(form, k));
    const when = (k: string, end: boolean) => { const v = str(form, k).trim(); return v ? parseEventDate(v, end) : null; };
    await saveExtras(getPrisma(), {
      dailyOn: form.get("dailyOn") === "on", dailyBase: n("dailyBase"), dailyBonus: n("dailyBonus"), dailyMaxStreak: n("dailyMaxStreak"),
      payOn: form.get("payOn") === "on", payMin: n("payMin"), payDailyCap: n("payDailyCap"), payFeePercent: n("payFeePercent"),
      boostMultiplier: n("boostMultiplier") || old.boostMultiplier, boostStart: when("boostStart", false), boostEnd: when("boostEnd", true), boostLabel: str(form, "boostLabel"),
    }, actorOf(ctx));
  } catch (e) { return back("/admin/extras", { e: safeMessage(e) }); }
  back("/admin/extras", { ok: "Saved" });
}

// ---------------------------------------------------------------- Admin > Site settings (one action per page)
const SITE = "/admin/site";
const siteDone = (page: string, ok: string): never => { revalidatePath("/", "layout"); return redirect(flashUrl(`${SITE}/${page}`, "ok", ok)); };

export async function saveSiteGeneralAction(form: FormData) {
  try {
    const ctx = requireAdmin(await guard(form));
    await saveGeneral(getPrisma(), {
      maintenance: form.get("maintenance") === "1", maintenanceMessage: String(form.get("maintenanceMessage") ?? ""),
      registrationOpen: form.get("registrationOpen") === "1", registrationClosedMessage: String(form.get("registrationClosedMessage") ?? ""),
    }, actorOf(ctx));
    await saveLinkCodePrefix(getPrisma(), String(form.get("linkCodePrefix") ?? ""), actorOf(ctx));
    await saveAntiInspect(getPrisma(), form.get("antiInspect") === "1", actorOf(ctx));
    await saveAdConfig(getPrisma(), { pagesText: String(form.get("adPages") ?? ""), blockAdblock: form.get("blockAdblock") === "1", adHtml: String(form.get("adHtml") ?? ""), adHeight: Number(String(form.get("adHeight") ?? "120")) }, actorOf(ctx));
  } catch (e) { return fail(`${SITE}/general`, e); }
  return siteDone("general", "General settings saved");
}

export async function saveSiteHomeAction(form: FormData) {
  try {
    const ctx = requireAdmin(await guard(form));
    await saveHome(getPrisma(), {
      eyebrow: String(form.get("eyebrow") ?? ""), title: String(form.get("title") ?? ""), tagline: String(form.get("tagline") ?? ""),
      primaryLabel: String(form.get("primaryLabel") ?? ""), secondaryLabel: String(form.get("secondaryLabel") ?? ""),
      welcome: String(form.get("welcome") ?? ""), howTitle: String(form.get("howTitle") ?? ""),
      showEventBanner: form.get("showEventBanner") === "1", showServerStatus: form.get("showServerStatus") === "1",
      showHowItWorks: form.get("showHowItWorks") === "1", showTopHolders: form.get("showTopHolders") === "1",
      topCount: Number(String(form.get("topCount") ?? "10")),
    }, actorOf(ctx));
  } catch (e) { return fail(`${SITE}/home`, e); }
  return siteDone("home", "Home page saved");
}

export async function saveSiteMenuAction(form: FormData) {
  try {
    const ctx = requireAdmin(await guard(form));
    const labels: Partial<Record<MenuKey, string>> = {}, position: Partial<Record<MenuKey, number>> = {};
    for (const k of MENU_KEYS) { labels[k] = String(form.get(`label_${k}`) ?? ""); const n = Number(String(form.get(`pos_${k}`) ?? "")); if (Number.isFinite(n)) position[k] = n; }
    await saveMenu(getPrisma(), { labels, position, hidden: form.getAll("hidden").map(String) }, actorOf(ctx));
  } catch (e) { return fail(`${SITE}/menu`, e); }
  return siteDone("menu", "Menu saved");
}

export async function saveSiteTextsAction(form: FormData) {
  try {
    const ctx = requireAdmin(await guard(form));
    const v: Partial<Record<TextKey, string>> = {};
    for (const f of TEXT_FIELDS) v[f.key] = String(form.get(f.key) ?? "");
    await saveTexts(getPrisma(), v, actorOf(ctx));
  } catch (e) { return fail(`${SITE}/texts`, e); }
  return siteDone("texts", "Page texts saved");
}

export async function saveSitePageAction(form: FormData) {
  const id = str(form, "id") || undefined;
  try {
    const ctx = requireAdmin(await guard(form));
    await saveSitePage(getPrisma(), {
      id, slug: str(form, "slug"), title: str(form, "title"), body: String(form.get("body") ?? ""),
      published: form.get("published") === "1", inMenu: form.get("inMenu") === "1", sortOrder: Number(str(form, "sortOrder") || "0"),
    }, actorOf(ctx));
  } catch (e) { return fail(`${SITE}/pages`, e); }
  return siteDone("pages", "Page saved");
}

export async function deleteSitePageAction(form: FormData) {
  try {
    const ctx = requireAdmin(await guard(form));
    await deleteSitePage(getPrisma(), str(form, "id"), actorOf(ctx));
  } catch (e) { return fail(`${SITE}/pages`, e); }
  return siteDone("pages", "Page deleted");
}

// ---------------------------------------------------------------- two token kinds, owner policy, alerts
export async function saveDualAction(form: FormData) {
  try {
    const ctx = requireAdmin(await guard(form));
    const db = getPrisma();
    await saveDualConfig(db, { tokenName: str(form, "tokenName"), perHour: Number(str(form, "perHour") || 3), maxAmount: Number(str(form, "maxAmount") || 100000) }, actorOf(ctx));
    await setDualEnabled(db, form.get("enabled") === "on", actorOf(ctx));
  } catch (e) { return fail("/admin/dual", e); }
  redirect(flashUrl("/admin/dual", "ok", "Saved"));
}

/** The owner's answer to "may real money buy gameplay advantages?". Can be changed again any time. */
export async function setP2wPolicyAction(form: FormData) {
  const to = str(form, "next") === "/admin/dual" ? "/admin/dual" : "/admin";
  try {
    const ctx = requireAdmin(await guard(form));
    await setP2wPolicy(getPrisma(), str(form, "answer") === "allow", actorOf(ctx));
  } catch (e) { return fail(to, e); }
  redirect(flashUrl(to, "ok", "Saved"));
}

export async function saveAlertsAction(form: FormData) {
  try {
    const ctx = requireAdmin(await guard(form));
    const routes: Partial<Record<Topic, Route>> = {};
    for (const t of Object.keys(TOPICS) as Topic[]) {
      const mode = str(form, `mode_${t}`) as Mode;
      routes[t] = { mode: MODES.includes(mode) ? mode : "off", webhook: str(form, `webhook_${t}`), channelId: str(form, `channel_${t}`), customUrl: str(form, `custom_${t}`), customSecret: str(form, `secret_${t}`) };
    }
    await saveRoutes(getPrisma(), routes, form.get("clearToken") === "on" ? "-" : str(form, "botToken"), actorOf(ctx));
  } catch (e) { return fail("/admin/dual", e); }
  redirect(flashUrl("/admin/dual", "ok", "Alert settings saved"));
}

export async function testAlertAction(form: FormData) {
  try {
    const ctx = requireAdmin(await guard(form));
    const t = str(form, "topic") as Topic;
    if (!(t in TOPICS)) throw new AppError("VALIDATION", "Unknown alert");
    const sent = await notify(getPrisma(), t, { title: `Test: ${TOPICS[t]}`, fields: { From: ctx.user.displayName.slice(0, 40) } });
    if (!sent) throw new AppError("INVALID_STATE", "That alert is switched off. Pick a way and save first.");
  } catch (e) { return fail("/admin/dual", e); }
  redirect(flashUrl("/admin/dual", "ok", "Test message sent"));
}

export async function requestP2wAction(form: FormData) {
  try {
    const ctx = requireLinked(await guard(form));
    const db = getPrisma();
    const account = await db.minecraftAccount.findUnique({ where: { userId: ctx.user.id } });
    if (!account) throw new AppError("ACCOUNT_NOT_LINKED", "Link your Minecraft account first");
    await requestP2wTokens(db, { userId: ctx.user.id, mcAccountId: account.id, username: account.username, amount: Number(str(form, "amount")), note: str(form, "note"), slug: str(form, "slug") || "p2w" });
  } catch (e) { return fail("/events", e); }
  redirect(flashUrl("/events", "ok", "Request sent! The staff will check it and give you the tokens."));
}

// ---------------------------------------------------------------- languages, messages, built-in admin
/** Visitor picks a language (cookie only, no account needed). */
export async function setLangAction(form: FormData) {
  const code = str(form, "lang");
  const l = await getLangs(getPrisma());
  const back = (str(form, "from") || "/").startsWith("/") && !str(form, "from").startsWith("//") ? str(form, "from") || "/" : "/";
  if (l.packs[code]?.enabled) (await cookies()).set(LANG_COOKIE, code, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax", httpOnly: true });
  redirect(back);
}

export async function createLanguageAction(form: FormData) {
  let code = "";
  try {
    const ctx = requireAdmin(await guard(form));
    code = str(form, "code").toLowerCase();
    await createLanguage(getPrisma(), { code, name: str(form, "name"), copyFrom: str(form, "copyFrom") || undefined }, actorOf(ctx));
  } catch (e) { return fail("/admin/languages", e); }
  redirect(flashUrl(`/admin/languages/${code}`, "ok", "Language added. Translate the texts below."));
}

export async function importLanguageAction(form: FormData) {
  let code = "";
  try {
    const ctx = requireAdmin(await guard(form));
    const file = form.get("file");
    const text = file instanceof File && file.size > 0 ? await file.text() : str(form, "json");
    const r = await importLanguage(getPrisma(), text, actorOf(ctx));
    code = r.code;
  } catch (e) { return fail("/admin/languages", e); }
  redirect(flashUrl(`/admin/languages/${code}`, "ok", "Language file imported"));
}

export async function languageDefaultsAction(form: FormData) {
  try {
    const ctx = requireAdmin(await guard(form));
    await setDefaults(getPrisma(), { web: str(form, "web"), game: str(form, "game") }, actorOf(ctx));
  } catch (e) { return fail("/admin/languages", e); }
  redirect(flashUrl("/admin/languages", "ok", "Saved"));
}

export async function languageStringsAction(form: FormData) {
  const code = str(form, "code"), ns = (str(form, "ns") === "game" ? "game" : "web") as Ns;
  const back = `/admin/languages/${encodeURIComponent(code)}?ns=${ns}`;
  try {
    const ctx = requireAdmin(await guard(form));
    const strings: Record<string, string> = {};
    for (const [k, v] of form.entries()) if (k.startsWith("s_") && typeof v === "string") strings[k.slice(2)] = v;
    const n = await setStrings(getPrisma(), code, ns, strings, actorOf(ctx));
    redirect(flashUrl(back, "ok", `Saved (${n} translated texts)`));
  } catch (e) { return fail(back, e); }
}

export async function languageSettingsAction(form: FormData) {
  const code = str(form, "code");
  try {
    const ctx = requireAdmin(await guard(form));
    const op = str(form, "op");
    if (op === "delete") { await deleteLanguage(getPrisma(), code, actorOf(ctx)); }
    else await updateLanguage(getPrisma(), code, { name: str(form, "name") || undefined, enabled: form.get("enabled") === "on" }, actorOf(ctx));
  } catch (e) { return fail(`/admin/languages/${encodeURIComponent(code)}`, e); }
  redirect(flashUrl(str(form, "op") === "delete" ? "/admin/languages" : `/admin/languages/${encodeURIComponent(code)}`, "ok", "Saved"));
}

export async function removeBuiltinAdminAction(form: FormData) {
  try {
    const ctx = requireAdmin(await guard(form));
    await removeBuiltinAdmin(getPrisma(), actorOf(ctx));
  } catch (e) { return fail("/admin", e); }
  redirect(flashUrl("/admin", "ok", "The built-in admin was removed"));
}

// ---------------------------------------------------------------- giveaways
export async function giveawayCreateAction(form: FormData) {
  try {
    const ctx = requireAdmin(await guard(form));
    await createGiveaway(getPrisma(), {
      title: str(form, "title"), description: str(form, "description"), prizeText: str(form, "prizeText"), currency: str(form, "currency"),
      amount: Number(str(form, "amount") || "0"), winners: Number(str(form, "winners") || "1"), endsAt: parseEventDate(str(form, "endsAt"), true),
    }, actorOf(ctx));
  } catch (e) { return fail("/admin/giveaways", e); }
  revalidatePath("/giveaways");
  redirect(flashUrl("/admin/giveaways", "ok", "Giveaway started"));
}

export async function giveawayAdminAction(form: FormData) {
  let msg = "Done";
  try {
    const ctx = requireAdmin(await guard(form));
    const id = str(form, "id"), db = getPrisma();
    const what = str(form, "what");
    if (what === "draw") {
      const r = await drawGiveaway(db, id, actorOf(ctx));
      msg = r.winners.length ? `Winners: ${r.winners.map((w) => w.name).join(", ")} (${r.entries} entered)` : "Nobody had entered, so there are no winners";
    } else if (what === "cancel") await cancelGiveaway(db, id, actorOf(ctx));
    else if (what === "delete") await deleteGiveaway(db, id, actorOf(ctx));
    else throw new AppError("VALIDATION", "Unknown action");
  } catch (e) { return fail("/admin/giveaways", e); }
  revalidatePath("/giveaways");
  redirect(flashUrl("/admin/giveaways", "ok", msg));
}

export async function giveawayEnterAction(form: FormData) {
  try {
    const ctx = requireLinked(await guard(form));
    const db = getPrisma();
    const account = await db.minecraftAccount.findUnique({ where: { userId: ctx.user.id } });
    if (!account) throw new AppError("ACCOUNT_NOT_LINKED", "Link your Minecraft account first");
    await enterGiveaway(db, str(form, "id"), account.id);
  } catch (e) { return fail("/giveaways", e); }
  redirect(flashUrl("/giveaways", "ok", "You are in! Good luck."));
}

// ---------------------------------------------------------------- clips
export async function clipSaveAction(form: FormData) {
  let msg = "";
  try {
    const ctx = requireAdmin(await guard(form));
    const id = str(form, "id");
    await saveClip(getPrisma(), id || null, { kind: str(form, "kind"), title: str(form, "title"), description: str(form, "description"), url: str(form, "url"), versionTag: str(form, "versionTag"), published: form.get("published") === "1", pinned: form.get("pinned") === "1" }, actorOf(ctx));
    msg = id ? "Clip saved" : "Clip added";
  } catch (e) { return fail("/admin/clips", e); }
  revalidatePath("/clips");
  redirect(flashUrl("/admin/clips", "ok", msg));
}

export async function clipDeleteAction(form: FormData) {
  try { const ctx = requireAdmin(await guard(form)); await deleteClip(getPrisma(), str(form, "id"), actorOf(ctx)); } catch (e) { return fail("/admin/clips", e); }
  revalidatePath("/clips");
  redirect(flashUrl("/admin/clips", "ok", "Clip deleted"));
}

// ---------------------------------------------------------------- reward pass + advent calendar
const adminDo = async (form: FormData, back: string, fn: (ctx: ReturnType<typeof actorOf> , raw: Awaited<ReturnType<typeof guard>>) => Promise<string>) => {
  let msg = "";
  try { const ctx = requireAdmin(await guard(form)); msg = await fn(actorOf(ctx), ctx); } catch (e) { return fail(back, e); }
  revalidatePath("/pass"); revalidatePath("/advent");
  redirect(flashUrl(back, "ok", msg));
};
const n = (form: FormData, k: string) => Number(str(form, k) || "0");

export async function passConfigAction(form: FormData) {
  return adminDo(form, "/admin/pass", async (a) => {
    await savePassConfig(getPrisma(), { enabled: form.get("enabled") === "1", title: str(form, "title"), starsDaily: n(form, "starsDaily"), starsStreak7: n(form, "starsStreak7"), starsVote: n(form, "starsVote"), starsHour: n(form, "starsHour"), starsAdvent: n(form, "starsAdvent") }, a);
    return "Saved";
  });
}
export async function passTierSaveAction(form: FormData) {
  return adminDo(form, "/admin/pass", async (a) => {
    await saveTier(getPrisma(), str(form, "id") || null, { level: n(form, "level"), stars: n(form, "stars"), label: str(form, "label"), kind: str(form, "kind"), tokens: n(form, "tokens"), eventSlug: str(form, "eventSlug"), commands: str(form, "commands") }, a);
    return "Tier saved";
  });
}
export async function passTierDeleteAction(form: FormData) { return adminDo(form, "/admin/pass", async (a) => { await deleteTier(getPrisma(), str(form, "id"), a); return "Tier deleted"; }); }
export async function passExamplesAction(form: FormData) { return adminDo(form, "/admin/pass", async (a) => `Added ${await addExampleTiers(getPrisma(), a)} example tiers`); }
export async function passGiveStarsAction(form: FormData) {
  return adminDo(form, "/admin/pass", async (a) => { const r = await adminGiveStars(getPrisma(), { username: str(form, "username"), amount: n(form, "amount"), note: str(form, "note") }, a); return `${r.name} now has ${r.stars} stars`; });
}
export async function adventConfigAction(form: FormData) {
  return adminDo(form, "/admin/advent", async (a) => { await saveAdventConfig(getPrisma(), { enabled: form.get("enabled") === "1", title: str(form, "title"), start: str(form, "start"), doors: n(form, "doors"), catchUp: form.get("catchUp") === "1" }, a); return "Saved"; });
}
export async function adventDoorSaveAction(form: FormData) {
  return adminDo(form, "/admin/advent", async (a) => { await saveDoor(getPrisma(), { day: n(form, "day"), label: str(form, "label"), kind: str(form, "kind"), tokens: n(form, "tokens"), eventSlug: str(form, "eventSlug"), commands: str(form, "commands") }, a); return `Door ${n(form, "day")} saved`; });
}
export async function adventDoorClearAction(form: FormData) { return adminDo(form, "/admin/advent", async (a) => { await clearDoor(getPrisma(), n(form, "day"), a); return "Door emptied"; }); }
export async function adventExamplesAction(form: FormData) { return adminDo(form, "/admin/advent", async (a) => `Filled ${await addExampleDoors(getPrisma(), a)} empty doors`); }

async function myAccount(form: FormData) {
  const ctx = requireLinked(await guard(form));
  const account = await getPrisma().minecraftAccount.findUnique({ where: { userId: ctx.user.id } });
  if (!account) throw new AppError("ACCOUNT_NOT_LINKED", "Link your Minecraft account first");
  return account;
}
export async function passClaimAction(form: FormData) {
  let msg = "";
  try { const acct = await myAccount(form); msg = `Claimed: ${(await claimTier(getPrisma(), acct.id, str(form, "id"))).label}`; } catch (e) { return fail("/pass", e); }
  redirect(flashUrl("/pass", "ok", msg));
}
export async function adventOpenAction(form: FormData) {
  let msg = "";
  try { const acct = await myAccount(form); const r = await openDoor(getPrisma(), acct.id, n(form, "day")); msg = `You got: ${r.label}${r.stars ? ` (+${r.stars} star${r.stars > 1 ? "s" : ""})` : ""}`; } catch (e) { return fail("/advent", e); }
  redirect(flashUrl("/advent", "ok", msg));
}

// ---------------------------------------------------------------- bans
export async function banAction(form: FormData) {
  let msg = "";
  try {
    const ctx = requireAdmin(await guard(form));
    const mins = str(form, "minutes").trim();
    const b = await banPlayer(getPrisma(), { username: str(form, "username"), reason: str(form, "reason"), minutes: mins ? Number(mins) : null }, actorOf(ctx));
    msg = `${b.username} is banned${b.expiresAt ? "" : " for good"}`;
  } catch (e) { return fail("/admin/bans", e); }
  redirect(flashUrl("/admin/bans", "ok", msg));
}
export async function unbanAction(form: FormData) {
  try { const ctx = requireAdmin(await guard(form)); await unbanPlayer(getPrisma(), str(form, "username"), actorOf(ctx)); } catch (e) { return fail("/admin/bans", e); }
  redirect(flashUrl("/admin/bans", "ok", "Unbanned"));
}

// ---------------------------------------------------------------- delete my account (password + in-game confirmation)
export async function deleteRequestAction(form: FormData) {
  try {
    const ctx = await guard(form);
    const r = await requestAccountDeletion(getPrisma(), ctx.user.id, str(form, "password"));
    if (r.code) (await cookies()).set("nv_del", r.code, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/settings", maxAge: 900 });
  } catch (e) { return fail("/settings/delete", e); }
  redirect("/settings/delete");
}
export async function deleteFinishAction(form: FormData) {
  try {
    const ctx = await guard(form);
    await finishAccountDeletion(getPrisma(), ctx.user.id, str(form, "password"), str(form, "minecraftUsername"));
  } catch (e) { return fail("/settings/delete", e); }
  await clearSessionCookies();
  redirect("/?ok=" + encodeURIComponent("Your account was deleted."));
}

// ---------------------------------------------------------------- forum
async function poster(form: FormData) {
  const ctx = requireLinked(await guard(form));
  return { userId: ctx.user.id, username: ctx.user.minecraftUsername, isAdmin: ctx.user.role === "ADMIN" };
}
export async function forumThreadAction(form: FormData) {
  const slug = str(form, "category");
  let to = `/forum/${slug}`;
  try { const th = await createThread(getPrisma(), await poster(form), { categorySlug: slug, title: str(form, "title"), body: str(form, "body") }); to = `/forum/t/${th.id}`; } catch (e) { return fail(to, e); }
  redirect(to);
}
export async function forumReplyAction(form: FormData) {
  const id = str(form, "thread");
  try { await replyToThread(getPrisma(), await poster(form), id, str(form, "body")); } catch (e) { return fail(`/forum/t/${id}`, e); }
  redirect(`/forum/t/${id}?page=last`);
}
export async function forumEditAction(form: FormData) {
  let id = str(form, "thread");
  try { id = await editPost(getPrisma(), await poster(form), str(form, "post"), str(form, "body")); } catch (e) { return fail(`/forum/t/${id}`, e); }
  redirect(`/forum/t/${id}`);
}
export async function forumDeleteAction(form: FormData) {
  let to = `/forum/t/${str(form, "thread")}`;
  try { const r = await deleteForumPost(getPrisma(), await poster(form), str(form, "post")); to = r.threadGone ? `/forum/${r.categorySlug}` : `/forum/t/${r.threadId}`; } catch (e) { return fail(to, e); }
  redirect(to);
}
export async function forumModerateAction(form: FormData) {
  const id = str(form, "thread");
  try { await moderateThread(getPrisma(), await poster(form), id, str(form, "what") as "pin" | "unpin" | "lock" | "unlock"); } catch (e) { return fail(`/forum/t/${id}`, e); }
  redirect(`/forum/t/${id}`);
}
export async function forumAdminAction(form: FormData) {
  let msg = "Saved";
  try {
    const ctx = requireAdmin(await guard(form)), db = getPrisma(), a = actorOf(ctx), what = str(form, "what");
    if (what === "enabled") await setForumEnabled(db, form.get("enabled") === "1", a);
    else if (what === "defaults") msg = `Added ${await addDefaultCategories(db, a)} categories`;
    else if (what === "delete") { await deleteForumCategory(db, str(form, "id"), a); msg = "Category deleted"; }
    else await saveForumCategory(db, str(form, "id") || null, { slug: str(form, "slug"), name: str(form, "name"), description: str(form, "description"), position: Number(str(form, "position") || "0"), staffOnly: form.get("staffOnly") === "1" }, a);
  } catch (e) { return fail("/admin/forum", e); }
  revalidatePath("/forum");
  redirect(flashUrl("/admin/forum", "ok", msg));
}

export async function audioSettingsAction(form: FormData) {
  try {
    const ctx = requireAdmin(await guard(form));
    await setAudioEnabled(getPrisma(), str(form, "enabled") === "on", actorOf(ctx));
    await setMinRank(getPrisma(), str(form, "minRank").trim() || "none", actorOf(ctx));
  } catch (e) { return fail("/admin/audio", e); }
  redirect(flashUrl("/admin/audio", "ok", "Saved"));
}
export async function themeAudioAction(form: FormData) {
  try {
    const ctx = requireAdmin(await guard(form));
    const choice = str(form, "choice");
    const kind = choice === "default" || choice === "off" || choice === "url" ? choice : "preset";
    const value = kind === "url" ? str(form, "url") : kind === "preset" ? choice : "";
    await setThemeAudio(getPrisma(), str(form, "theme"), kind, value, actorOf(ctx));
  } catch (e) { return fail("/admin/audio", e); }
  redirect(flashUrl("/admin/audio", "ok", "Saved"));
}
