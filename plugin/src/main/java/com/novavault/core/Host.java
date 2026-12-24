package com.novavault.core;

import java.nio.file.Path;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Everything NovaVault does that does not depend on one game platform: talking to the website, playtime, rewards, skins,
 * heartbeat, and the player commands (/tokens, /confirmt, /redeem, /vote). The Velocity, BungeeCord/Waterfall, Sponge,
 * Fabric, Forge and NeoForge versions are thin layers around this class: they only hand over events and show text.
 * (The Paper version has its own richer layer, with menus and PlaceholderAPI.)
 */
public final class Host implements SyncService.Platform, SyncService.Listener, AutoCloseable {

    public interface Cancel { void cancel(); }

    /** What a platform must provide. */
    public interface Bridge {
        void log(String level, String message);
        /** Runs soon on the platform's main thread (or any thread where the platform has none). */
        void runOnMain(Runnable task);
        Cancel later(Runnable task, int seconds);
        Cancel repeat(Runnable task, int seconds);
        /** Runs a command as the console of this platform. */
        boolean runConsole(String command);
        Set<UUID> onlineUuids();
        int maxPlayers();
        String serverVersion();
        boolean onlineMode();
        /** Shows chat text (with & colour codes) to a player; no-op if they are gone. */
        void tell(UUID player, String legacyText);
    }

    /** Whoever typed a command. */
    public interface Sender {
        String name();
        /** null for the console. */
        UUID uuid();
        boolean has(String permissionNode);
        void tell(String legacyText);
    }

    private static final Map<String, String> DEFAULTS = Map.ofEntries(
            Map.entry("server-excluded", "&7Time on &e{server}&7 does not earn tokens."),
            Map.entry("server-counts", "&7Time on &e{server}&7 earns tokens again."),
            Map.entry("balance", "&7You have &e{balance} &7tokens. Playtime: &f{playtime}&7."),
            Map.entry("balance-other", "&e{player} &7has &e{balance} &7tokens."),
            Map.entry("not-linked", "&7Tip: create an account on &f{site}&7 and link it to buy things with tokens."),
            Map.entry("earned", "&aYou earned &e{awarded} &atoken(s)! Balance: &e{balance}"),
            Map.entry("top-header", "&6Top token holders"),
            Map.entry("top-row", "&7#{rank} &f{player} &8- &e{balance}"),
            Map.entry("history-header", "&6Your last token transactions"),
            Map.entry("history-row", "&7{date} &f{type} &{color}{amount} &8(balance {balanceAfter})"),
            Map.entry("history-empty", "&7No transactions yet."),
            Map.entry("no-permission", "&cYou do not have permission to do that."),
            Map.entry("players-only", "&cOnly players can do that."),
            Map.entry("api-down", "&cThe token service is not reachable right now. Please try again in a moment."),
            Map.entry("error", "&c{message}"),
            Map.entry("not-ready", "&cNovaVault is not set up yet. An admin needs to finish the setup (see the console)."),
            Map.entry("link-usage", "&cUsage: /confirmt <code>   (copy the code from the website)"),
            Map.entry("link-ok", "&aDone! Your Minecraft account is now linked to the website account &f{name}&a."),
            Map.entry("reset-ok", "&aPassword reset confirmed. Go back to the website to choose a new password."),
            Map.entry("redeem-usage", "&cUsage: /redeem <code>"),
            Map.entry("redeemed", "&aVoucher redeemed! +&e{tokens} {token-name}&a. You now have &e{balance} {token-name}&a for {event}."),
            Map.entry("redeemed-main", "&aCode redeemed! +&e{tokens} {token-name}&a. You now have &e{balance} {token-name}&a."),
            Map.entry("shop-here", "&7The shop is on the website: &e{site}/shop"),
            Map.entry("vote-here", "&6Vote for the server and earn tokens: &e{site}/vote"),
            Map.entry("reward-delivered", "&aYour purchase &f{product}&a was delivered!"),
            Map.entry("reward-problem", "&cThere was a problem delivering &f{product}&c. An admin has been told."),
            Map.entry("vote-thanks", "&aThanks for voting on &f{site}&a! +&e{awarded} &atoken(s). Balance: &e{balance}"),
            Map.entry("vote-repeat", "&7Thanks for voting on &f{site}&7! You already got tokens for that site recently."),
            Map.entry("admin-usage", "&cUsage: /tokens admin [give|take|set] [player] [amount] | balance [player] | reload | status"),
            Map.entry("admin-done", "&a{player}: {action} done. New balance: &e{balance}"),
            Map.entry("reloaded", "&aNovaVault settings reloaded."),
            Map.entry("cooldown", "&cPlease wait {seconds}s before using that again."),
            Map.entry("extras-missing", "&cThis version of NovaVault does not include that feature."),
            Map.entry("info", "&7{text}"));

    private final Extras extras = ExtrasLoader.load();
    private final Bridge bridge;
    private final ConfigView cfg;
    private final Path dataDir;
    private final String version;
    private final String kind;
    private final CommandSettings cmd;
    private final Settings settings;
    private final SyncService sync;
    private final Set<UUID> online = ConcurrentHashMap.newKeySet();
    private final Map<UUID, Long> lastRun = new ConcurrentHashMap<>();
    private Cancel heartbeat;
    private final List<String> startupProblems;

    /** @param kind short platform name sent to the website ("velocity", "fabric"...) */
    public Host(Bridge bridge, ConfigView cfg, Path dataDir, String version, String kind) {
        this.bridge = bridge; this.cfg = cfg; this.dataDir = dataDir; this.version = version; this.kind = kind;
        this.cmd = CommandSettings.load(cfg);
        for (String w : cmd.warnings) bridge.log("WARN", w);
        Settings s = null; SyncService sv = null; List<String> problems = List.of();
        try {
            s = Settings.load(cfg);
            for (String w : s.warnings) bridge.log("WARN", w);
            sv = new SyncService(s, new ApiClient(s.toApiConfig(version)), this, this, dataDir, version, System::currentTimeMillis);
        } catch (Settings.Invalid e) {
            problems = e.problems();
            bridge.log("ERROR", "NovaVault is NOT running because config.yml needs attention:");
            for (String p : problems) bridge.log("ERROR", "  - " + p);
        } catch (Exception e) {
            problems = List.of(String.valueOf(e));
            bridge.log("ERROR", "Could not start NovaVault: " + e);
        }
        this.settings = s; this.sync = sv; this.startupProblems = problems;
    }

    public boolean ready() { return sync != null; }
    public CommandSettings commands() { return cmd; }
    public List<String> startupProblems() { return startupProblems; }

    public void start() {
        if (sync == null) return;
        sync.start();
        int beat = cfg.getInt("uptime.heartbeat-seconds", 60);
        if (beat > 0) heartbeat = bridge.repeat(this::sendHeartbeat, Math.max(beat, 15));
        bridge.log("INFO", "NovaVault (" + kind + ") enabled. Website: " + settings.apiUrl + " (server name '" + settings.serverName + "')");
    }

    @Override public void close() {
        if (heartbeat != null) heartbeat.cancel();
        if (sync != null) sync.close();
        online.clear();
    }

    // ------------------------------------------------------------------ events from the platform
    /** @param textures the "textures" value of the player's profile (base64), or null */
    public void playerJoined(UUID id, String name, String textures) {
        if (sync == null) return;
        online.add(id);
        names.put(id, name);
        sync.playerJoined(id, name);
        if (cfg.getBoolean("skins.push", true)) bridge.later(() -> pushSkin(id, textures), 8);
    }

    public void playerLeft(UUID id) { online.remove(id); names.remove(id); onExcluded.remove(id); if (sync != null) sync.playerQuit(id); }

    private final Set<UUID> onExcluded = java.util.concurrent.ConcurrentHashMap.newKeySet();

    /**
     * Proxies (Velocity, BungeeCord/Waterfall) call this when a player connects to or switches backend servers.
     * Servers named in earning.excluded-servers do not earn tokens; the player is told once when that changes.
     */
    public void serverChanged(UUID id, String server) {
        if (sync == null || !online.contains(id) || server == null) return;
        boolean excluded = cfg.getStringList("earning.excluded-servers").stream().anyMatch((x) -> x.trim().equalsIgnoreCase(server.trim()));
        boolean was = onExcluded.contains(id);
        sync.setPaused(id, excluded);
        if (excluded) onExcluded.add(id); else onExcluded.remove(id);
        if (cfg.getBoolean("earning.server-notices", true) && excluded != was) {
            bridge.tell(id, text(excluded ? "server-excluded" : "server-counts", Map.of("server", server)));
        }
    }

    /** Any sign the player is active (chat, command, movement where the platform can see it). */
    public void activity(UUID id) { if (sync != null) sync.activity(id); }

    private final Map<UUID, String> names = new java.util.concurrent.ConcurrentHashMap<>();

    /** Tells the website which skin the player wears: the platform's own profile data first, then SkinsRestorer (asked again a couple of times, it can apply the skin a little late). */
    private void pushSkin(UUID id, String textures) { pushSkin(id, textures, 1); }

    private void pushSkin(UUID id, String platformTextures, int attempt) {
        if (sync == null || !online.contains(id)) return;
        String name = names.getOrDefault(id, "");
        String srSkin = SkinTextures.fromSkinsRestorer(id, name, Host.class.getClassLoader());
        String textures = srSkin != null ? srSkin : platformTextures;   // SkinsRestorer's skin is the one players actually see
        boolean debug = cfg.getBoolean("skins.debug", false);
        if (debug) bridge.log("INFO", "skins: " + name + " attempt " + attempt + ": SkinsRestorer " + (srSkin != null ? "has a skin" : "has none (or is not installed)") + "; platform profile " + (platformTextures != null && !platformTextures.isEmpty() ? "has one" : "has none"));
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("mcUuid", id.toString());
        if (textures != null && !textures.isEmpty()) body.put("textures", textures);
        try {
            sync.api().post("skin", body).whenComplete((d, err) -> {
                String result = err != null ? "ERROR" : Json.str(d, "result", "?");
                if (debug) bridge.log("INFO", "skins: " + name + " attempt " + attempt + ": website says " + result);
                if ((result.equals("NONE") || result.equals("ERROR")) && attempt < 3 && online.contains(id)) bridge.later(() -> pushSkin(id, platformTextures, attempt + 1), 12);
            });
        } catch (RuntimeException ignored) { /* never worth bothering the player */ }
    }

    private void sendHeartbeat() {
        try {
            Map<String, Object> body = new LinkedHashMap<>();
            body.put("role", ServerRole.resolve(cfg.getString("server-role", "main"), null).wire());
            body.put("players", online.size());
            body.put("maxPlayers", Math.max(0, bridge.maxPlayers()));
            sync.api().post("heartbeat", body);
        } catch (RuntimeException ignored) { /* the website shows the gap */ }
    }

    // ------------------------------------------------------------------ text
    public String text(String key, Map<String, String> vars) {
        String t = cfg.getString("messages." + key, DEFAULTS.getOrDefault(key, "&7" + key));
        Map<String, String> v = new LinkedHashMap<>(vars);
        v.putIfAbsent("site", settings == null ? "" : settings.apiUrl);
        return LegacyText.fill(t, v);
    }
    private String text(String key) { return text(key, Map.of()); }

    // ------------------------------------------------------------------ commands
    private boolean has(Sender s, String permId) {
        String node = cmd.permissions.getOrDefault(permId, CommandSettings.defaultNode(permId));
        return node.isEmpty() || s.has(node);
    }

    /** Runs one of our built-in commands. id is "tokens", "rconfirmt", "redeem", "vote", "votelink" or "votegui". Returns quickly; web calls finish later. */
    public void run(Sender s, String id, String[] args) {
        if (sync == null) { s.tell(text("not-ready")); return; }
        CommandSettings.Spec spec = cmd.commands.get(id);
        if (spec != null && !spec.permission().isEmpty() && !s.has(spec.permission())) { s.tell(text("no-permission")); return; }
        if (spec != null && spec.cooldownSeconds() > 0 && s.uuid() != null) {
            long now = System.currentTimeMillis(), prev = lastRun.getOrDefault(s.uuid(), 0L);
            if (now - prev < spec.cooldownSeconds() * 1000L) { s.tell(text("cooldown", Map.of("seconds", String.valueOf((spec.cooldownSeconds() * 1000L - (now - prev) + 999) / 1000)))); return; }
            lastRun.put(s.uuid(), now);
        }
        switch (id) {
            case "tokens" -> tokens(s, args);
            case "rconfirmt" -> confirm(s, args);
            case "redeem" -> redeem(s, args);
            case "daily" -> extra(s, "daily", null);
            case "vote", "votelink", "votegui" -> s.tell(text("vote-here"));
            default -> s.tell(text("admin-usage"));
        }
    }

    /** /daily and /tokens pay: only in builds that contain the extras. */
    private void extra(Sender s, String what, String[] args) {
        if (extras == null) { s.tell(text("extras-missing")); return; }
        if (s.uuid() == null) { s.tell(text("players-only")); return; }
        if ("pay".equals(what) && !has(s, "pay")) { s.tell(text("no-permission")); return; }
        Extras.Env env = new Extras.Env() {
            @Override public ApiClient api() { return sync.api(); }
            @Override public String message(String key, String fallback, Map<String, String> vars) {
                Map<String, String> v = new LinkedHashMap<>(vars);
                v.putIfAbsent("site", settings == null ? "" : settings.apiUrl);
                return LegacyText.fill(cfg.getString("messages." + key, fallback), v);
            }
        };
        if ("daily".equals(what)) extras.daily(env, s.uuid(), s::tell);
        else extras.pay(env, s.uuid(), args, s::tell);
    }

    private void tokens(Sender s, String[] args) {
        String sub = args.length == 0 ? "" : CommandSettings.canon(cmd.topWords, args[0]);
        switch (sub) {
            case "" -> balance(s);
            case "daily" -> { if (has(s, "daily")) extra(s, "daily", null); else s.tell(text("no-permission")); }
            case "shop" -> s.tell(text("shop-here"));
            case "top" -> top(s);
            case "history" -> history(s);
            case "events" -> s.tell(text("shop-here"));
            case "pay" -> extra(s, "pay", Arrays.copyOfRange(args, 1, args.length));
            case "admin" -> admin(s, args);
            default -> s.tell(text("admin-usage"));
        }
    }

    private void fail(Sender s, Throwable err) {
        ApiException e = ApiClient.unwrap(err);
        s.tell(e.status() == 0 || e.status() >= 500 ? text("api-down") : text("error", Map.of("message", String.valueOf(e.getMessage()))));
    }

    private static String duration(long seconds) { long h = seconds / 3600, m = (seconds % 3600) / 60; return h > 0 ? h + "h " + m + "m" : m + "m"; }

    private void balance(Sender s) {
        if (s.uuid() == null) { s.tell(text("players-only")); return; }
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("mcUuid", s.uuid().toString());
        sync.api().post("balance", body).whenComplete((d, err) -> {
            if (err != null) {
                PlayerInfo cached = sync.cache().get(s.uuid());
                if (cached != null) s.tell(text("balance", Map.of("balance", String.valueOf(cached.balance()), "playtime", duration(cached.playtimeTotalSeconds()))));
                else fail(s, err);
                return;
            }
            long bal = Json.num(d, "balance", 0);
            sync.cache().setBalance(s.uuid(), bal, System.currentTimeMillis());
            s.tell(text("balance", Map.of("balance", String.valueOf(bal), "playtime", duration(Json.num(d, "playtimeTotalSeconds", 0)))));
            if (!Json.bool(d, "linked", false)) s.tell(text("not-linked"));
        });
    }

    private void top(Sender s) {
        sync.api().post("top", new LinkedHashMap<>(Map.of("limit", 10))).whenComplete((d, err) -> {
            if (err != null) { fail(s, err); return; }
            s.tell(text("top-header"));
            for (Map<String, Object> r : Json.objects(d, "rows"))
                s.tell(text("top-row", Map.of("rank", String.valueOf(Json.num(r, "rank", 0)), "player", Json.str(r, "username", "?"), "balance", String.valueOf(Json.num(r, "balance", 0)))));
        });
    }

    private void history(Sender s) {
        if (s.uuid() == null) { s.tell(text("players-only")); return; }
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("mcUuid", s.uuid().toString());
        body.put("limit", 10);
        sync.api().post("history", body).whenComplete((d, err) -> {
            if (err != null) { fail(s, err); return; }
            List<Map<String, Object>> rows = Json.objects(d, "rows");
            if (rows.isEmpty()) { s.tell(text("history-empty")); return; }
            s.tell(text("history-header"));
            for (Map<String, Object> r : rows) {
                long amount = Json.num(r, "amount", 0);
                String date = Json.str(r, "createdAt", "");
                s.tell(text("history-row", Map.of("date", date.length() >= 10 ? date.substring(0, 10) : date, "type", Json.str(r, "type", "?").toLowerCase(Locale.ROOT).replace('_', ' '),
                        "amount", (amount > 0 ? "+" : "") + amount, "color", amount < 0 ? "c" : "a", "balanceAfter", String.valueOf(Json.num(r, "balanceAfter", 0)))));
            }
        });
    }

    private void confirm(Sender s, String[] args) {
        if (s.uuid() == null) { s.tell(text("players-only")); return; }
        if (args.length != 1) { s.tell(text("link-usage")); return; }
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("mcUuid", s.uuid().toString());
        body.put("username", s.name());
        body.put("onlineMode", bridge.onlineMode());
        body.put("code", args[0].trim());
        sync.api().post("confirm", body).whenComplete((d, err) -> {
            if (err != null) { fail(s, err); return; }
            if ("RESET_CONFIRMED".equals(Json.str(d, "kind", ""))) s.tell(text("reset-ok"));
            else s.tell(text("link-ok", Map.of("name", Json.str(d, "displayName", s.name()))));
        });
    }

    private void redeem(Sender s, String[] args) {
        if (s.uuid() == null) { s.tell(text("players-only")); return; }
        if (args.length != 1 || !args[0].matches("^[A-Za-z0-9][A-Za-z0-9_-]{2,39}$")) { s.tell(text("redeem-usage")); return; }
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("mcUuid", s.uuid().toString());
        body.put("code", args[0].toUpperCase(Locale.ROOT));
        sync.api().post("redeem", body).whenComplete((d, err) -> {
            if (err != null) { fail(s, err); return; }
            boolean main = Json.str(d, "eventName", "").isEmpty();
            s.tell(text(main ? "redeemed-main" : "redeemed", Map.of("tokens", String.valueOf(Json.num(d, "tokens", 0)), "token-name", Json.str(d, "tokenName", "tokens"),
                    "balance", String.valueOf(Json.num(d, "balance", 0)), "event", Json.str(d, "eventName", "event"))));
        });
    }

    private void admin(Sender s, String[] args) {
        if (!has(s, "admin")) { s.tell(text("no-permission")); return; }
        String act = args.length < 2 ? "" : CommandSettings.canon(cmd.adminWords, args[1]);
        switch (act) {
            case "status" -> { SyncService.Status st = sync.status();
                s.tell(text("info", Map.of("text", (st.connected() ? "connected" : "NOT connected") + ", queued " + st.queued() + ", online " + st.online()
                        + (st.lastError() == null || st.lastError().isEmpty() ? "" : ", last error: " + st.lastError())))); }
            case "reload" -> s.tell(text("info", Map.of("text", "Restart the proxy/server to apply config.yml changes (reload is not supported here).")));
            case "give", "take", "set" -> {
                if (!has(s, "admin-" + act)) { s.tell(text("no-permission")); return; }
                if (args.length != 4 || !args[3].matches("\\d{1,10}") || Long.parseLong(args[3]) > 1_000_000_000L) { s.tell(text("admin-usage")); return; }
                Map<String, Object> target = new LinkedHashMap<>(); target.put("username", args[2]);
                Map<String, Object> body = new LinkedHashMap<>();
                body.put("action", act); body.put("target", target); body.put("amount", Long.parseLong(args[3]));
                body.put("idempotencyKey", "cmd-" + UUID.randomUUID()); body.put("actorName", s.name());
                if (s.uuid() != null) body.put("actorUuid", s.uuid().toString());
                sync.api().post("admin", body).whenComplete((d, err) -> {
                    if (err != null) { fail(s, err); return; }
                    s.tell(text("admin-done", Map.of("player", Json.str(d, "username", args[2]), "action", act, "balance", String.valueOf(Json.num(d, "balance", 0)))));
                });
            }
            default -> s.tell(text("admin-usage"));
        }
    }

    /**
     * Permission rule for platforms that have no permission system of their own (Fabric, Forge, NeoForge): the console and the names
     * listed under "mod-admins" in config.yml may do everything; everybody else may use the player permissions only.
     */
    public boolean allows(String node, String playerName, boolean console) {
        if (console || node == null || node.isEmpty()) return true;
        for (String a : cfg.getStringList("mod-admins")) if (a.trim().equalsIgnoreCase(playerName)) return true;
        for (String id : CommandSettings.PLAYER_PERMS) if (node.equals(cmd.permissions.get(id))) return true;
        return false;
    }

    // ------------------------------------------------------------------ SyncService.Platform
    @Override public void log(String level, String message) { bridge.log(level, message); }
    @Override public void runOnMain(Runnable task) { bridge.runOnMain(task); }
    @Override public boolean runCommand(String command) { return bridge.runConsole(command); }
    @Override public boolean isOnline(UUID id) { return online.contains(id); }
    @Override public Set<UUID> onlineUuids() { return Set.copyOf(online); }
    @Override public String serverVersion() { return bridge.serverVersion(); }
    @Override public boolean onlineMode() { return bridge.onlineMode(); }

    // ------------------------------------------------------------------ SyncService.Listener
    @Override public void onTokensEarned(UUID id, long awarded, long balance) {
        if (cfg.getBoolean("messages-enabled.earned", true)) bridge.tell(id, text("earned", Map.of("awarded", String.valueOf(awarded), "balance", String.valueOf(balance))));
    }
    @Override public void onRewardDelivered(UUID id, String product) { bridge.tell(id, text("reward-delivered", Map.of("product", product))); }
    @Override public void onRewardProblem(UUID id, String product, String outcome, String detail) { bridge.tell(id, text("reward-problem", Map.of("product", product))); }
    @Override public void onVoteProcessed(String username, String service, long awarded, long balance) { /* the player is found by name on the platform; kept quiet here */ }
}
