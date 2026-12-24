package com.novavault.plugin;

import com.novavault.core.ApiClient;
import com.novavault.core.ConfigView;
import com.novavault.core.CommandSettings;
import com.novavault.core.CustomCommands;
import com.novavault.core.ConsoleLog;
import com.novavault.core.ConsoleSync;
import com.novavault.core.Log4jHook;
import com.novavault.core.SkinTextures;
import com.novavault.core.PlayerInfo;
import com.novavault.core.Settings;
import com.novavault.core.SyncService;
import org.bukkit.Bukkit;
import org.bukkit.configuration.file.FileConfiguration;
import org.bukkit.entity.Player;
import org.bukkit.plugin.java.JavaPlugin;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/** Thin Paper layer. All logic lives in com.novavault.core, which is unit- and end-to-end tested. */
public final class NovaVaultPlugin extends JavaPlugin implements SyncService.Platform, SyncService.Listener {

    private SyncService sync;
    private Placeholders placeholders;
    private final java.util.List<Placeholders> extraPlaceholderList = new java.util.ArrayList<>();
    private TopBoard topBoard;
    /** Skins (textures value) seen for players, so offline top players can still show a skin. */
    private final java.util.Map<java.util.UUID, String> skinCache = new java.util.concurrent.ConcurrentHashMap<>();

    /** The textures value (base64) of this player: live when online, else what was last seen, else empty. */
    String skinOf(String uuid, String name) {
        try {
            java.util.UUID id = java.util.UUID.fromString(uuid);
            Player online = Bukkit.getPlayer(id);
            if (online != null) {
                String v = SkinTextures.find(online, id, online.getName(), getClass().getClassLoader());
                if (v != null && !v.isBlank()) { skinCache.put(id, v); return v; }
            }
            String v = SkinTextures.fromSkinsRestorer(id, name, getClass().getClassLoader());
            if (v != null && !v.isBlank()) { skinCache.put(id, v); return v; }
            return skinCache.getOrDefault(id, "");
        } catch (RuntimeException e) { return ""; }
    }
    private Holograms holograms;
    private org.bukkit.scheduler.BukkitTask holoTask;
    private EventSync eventSync;
    private org.bukkit.scheduler.BukkitTask eventTask;
    private org.bukkit.scheduler.BukkitTask balancesTask;
    private org.bukkit.scheduler.BukkitTask heartbeatTask;
    private org.bukkit.scheduler.BukkitTask consoleTask;
    private ConsoleLog consoleLog;
    private ConsoleSync consoleSync;
    private Log4jHook logHook;
    private AllBalancesSync allBalances;
    private final java.util.List<String> extraNames = new java.util.ArrayList<>();
    private org.bukkit.scheduler.BukkitTask topTask;
    private Settings settings;
    private Messages messages;
    private ShopGui shop;
    private Celebration celebration;
    private EventCommands events;
    private org.bukkit.scheduler.BukkitTask afkTask;
    private AfkZoneManager afkZones;
    AfkZoneManager afkZones() { return afkZones; }
    private final Set<UUID> online = ConcurrentHashMap.newKeySet();
    private CommandRegistry cmds;
    private CommandSettings cmdSettings = CommandSettings.load(new BukkitConfigView(null));
    private TokensCommand tokensCmd;
    private VoteCommand voteCmd;
    private ExtrasCommands extrasCmd;   // null in the lite build
    private ConfirmCommand confirmCmd;

    /** Names, aliases and permissions as set in config.yml. */
    CommandSettings cmdSettings() { return cmdSettings; }

    /** Does this sender hold the permission behind the given id ("use", "shop", "redeem", "vote", "admin", "admin-give"...)? Empty setting = everyone (player commands only). */
    boolean has(org.bukkit.command.CommandSender s, String id) {
        String node = cmdSettings.permissions.get(id);
        if (node == null) node = id.startsWith("novavault.") ? id : CommandSettings.defaultNode(id);
        return node.isEmpty() || s.hasPermission(node);
    }

    java.util.Set<String> blockedCommands() { return settings == null ? java.util.Set.of() : settings.blockedCommands; }
    void openShop(Player p) { if (shop != null) shop.open(p); }
    ExtrasCommands extrasCommands() { return extrasCmd; }
    void openVote(Player p) { if (voteCmd != null) voteCmd.show(p, "gui"); }

    EventCommands events() { return events; }
    Holograms holograms() { return holograms; }

    /** Tells the website "I am alive" with the player count and TPS, so admins see uptime. Non-blocking; a failure is simply ignored. */
    /** main or backup: the "server-role" setting, or (auto) whatever the ServerLink plugin says. Looked at each time, so a changed ServerLink config is noticed. */
    com.novavault.core.ServerRole role() {
        String link = null;
        try {
            org.bukkit.plugin.Plugin sl = Bukkit.getPluginManager().getPlugin("ServerLink");
            if (sl != null) link = sl.getConfig().getString("role", null);
        } catch (RuntimeException | LinkageError ignored) { /* no ServerLink: auto means main */ }
        return com.novavault.core.ServerRole.resolve(getConfig().getString("server-role", "auto"), link);
    }

    private void sendHeartbeat() {
        try {
            Map<String, Object> body = new LinkedHashMap<>();
            body.put("role", role().wire());
            body.put("players", Bukkit.getOnlinePlayers().size());
            body.put("maxPlayers", Bukkit.getMaxPlayers());
            try { double tps = Bukkit.getTPS()[0]; if (!Double.isNaN(tps)) body.put("tps", Math.round(Math.min(tps, 20.0) * 100.0) / 100.0); } catch (Throwable ignored) { /* not Paper */ }
            sync.api().post("heartbeat", body);
        } catch (RuntimeException ignored) { /* the website will show the gap */ }
    }

    /** Admin console: a command typed on the website arrives here; it runs as the console on the main thread and its outcome is reported back. */
    private void runConsoleCommand(ConsoleSync.Command c) {
        Bukkit.getScheduler().runTask(this, () -> {
            try {
                boolean ok = Bukkit.dispatchCommand(Bukkit.getConsoleSender(), c.command());
                consoleSync.result(c.id(), ok, ok ? null : "Unknown command, or it did not work");
            } catch (Throwable t) { consoleSync.result(c.id(), false, String.valueOf(t)); }
        });
    }

    /** A board was added: fetch the website lists right now (long enough for the biggest board). */
    void refreshHologramData() {
        if (topBoard != null) topBoard.refresh(Math.max(getConfig().getInt("placeholders.top-size", 10), holograms == null ? 0 : holograms.biggest()));
        if (eventSync != null) eventSync.refresh(Math.max(getConfig().getInt("placeholders.top-size", 10), holograms == null ? 0 : holograms.biggest()));
    }

    /** NovaVault's settings and messages as last received from RealtotimAPI (flat dotted keys). */
    private java.util.Map<String, Object> apiSettings;

    /**
     * Lays the settings from RealtotimAPI over our own config.yml, in memory only (this plugin never saves its config, so the
     * file on disk keeps holding just the website connection).
     * @return null when it worked, otherwise a plain-English reason
     */
    private String loadFromApi(boolean reloadFirst) {
        try {
            apiSettings = com.novavault.core.RealtotimApiLink.fetch(getClass().getClassLoader(), reloadFirst);
        } catch (com.novavault.core.RealtotimApiLink.Problem p) {
            if (apiSettings == null) return p.getMessage();
            getLogger().warning(p.getMessage() + " Keeping the settings from before.");
        }
        apiSettings.forEach((k, v) -> getConfig().set(k, v));
        return null;
    }

    @Override
    public void onEnable() {
        migrateOldFolder();
        saveDefaultConfig();
        var setupCmd = getCommand("nvsetup");
        if (setupCmd != null) setupCmd.setExecutor((sender, command, label, args) -> setupCommand(sender, args));
        String apiProblem = loadFromApi(false);
        if (Flags.of(getConfig(), "console.enabled", true) && logHook == null) {   // start copying the log early so the startup lines are included too
            consoleLog = new ConsoleLog(Math.max(getConfig().getInt("console.buffer-lines", 2000), 200));
            logHook = Log4jHook.install(getClass().getClassLoader(), consoleLog);
            if (logHook == null) getLogger().warning("Admin console: could not attach to the server log, so the website console will stay empty.");
        }
        messages = new Messages(getConfig());
        if (apiProblem != null) {
            getLogger().severe("NovaVault is NOT running: " + apiProblem);
            registerNotReady();
            return;
        }
        try {
            settings = Settings.load(new BukkitConfigView(getConfig()));
        } catch (Settings.Invalid e) {
            getLogger().severe("NovaVault is NOT running because config.yml needs attention:");
            for (String p : e.problems()) getLogger().severe("  - " + p);
            getLogger().severe("Fix plugins/NovaVault/config.yml and restart the server.");
            getLogger().severe("Quick way: run  nvsetup <website address> <secret>  in this console (your website shows it ready to copy under Admin > Connect server), then restart.");
            registerNotReady();
            return;
        }
        for (String w : settings.warnings) getLogger().warning(w);

        try {
            String version = getPluginMeta().getVersion();
            sync = new SyncService(settings, new ApiClient(settings.toApiConfig(version)), this, this,
                    getDataFolder().toPath(), version, System::currentTimeMillis);
        } catch (Exception e) {
            getLogger().severe("Could not start NovaVault: " + e);
            registerNotReady();
            return;
        }

        shop = new ShopGui(this, sync, messages);
        getServer().getPluginManager().registerEvents(new PlayerListener(this, sync), this);
        getServer().getPluginManager().registerEvents(shop, this);

        celebration = new Celebration(this);
        getServer().getPluginManager().registerEvents(celebration, this);
        events = new EventCommands(this, sync, messages, celebration);
        getServer().getPluginManager().registerEvents(events, this);
        tokensCmd = new TokensCommand(this, sync, messages, shop);
        confirmCmd = new ConfirmCommand(this, sync, messages);
        var voteGui = new VoteGui(this, messages);
        getServer().getPluginManager().registerEvents(voteGui, this);
        voteCmd = new VoteCommand(this, sync, messages, voteGui);
        com.novavault.core.Extras extras = com.novavault.core.ExtrasLoader.load();
        extrasCmd = extras == null ? null : new ExtrasCommands(this, sync, messages, extras);
        if (extras == null) getLogger().info("Lite build: the daily reward and /tokens pay are not part of this jar.");
        registerCommands(false);
        if (VoteHook.register(this, sync)) getLogger().info("Votifier found: votes from server lists will earn tokens.");
        else getLogger().info("Votifier/NuVotifier not found: /vote still shows your links, but votes cannot be counted until it is installed.");

        setupAfk();
        if (afkZones == null) afkZones = new AfkZoneManager(this, sync, messages);
        afkZones.setup();
        sync.start();
        for (Player p : Bukkit.getOnlinePlayers()) playerJoined(p);

        if (Bukkit.getPluginManager().getPlugin("PlaceholderAPI") != null) {
            topBoard = new TopBoard(sync);
            eventSync = new EventSync(sync);
            holograms = new Holograms(this, topBoard, eventSync, messages);
            allBalances = new AllBalancesSync(sync);
            placeholders = new Placeholders(this, sync, topBoard, eventSync, allBalances, "novavault");
            startTopRefresh();
            placeholders.register();
            java.util.LinkedHashMap<String, String> wanted = new java.util.LinkedHashMap<>();
            java.util.List<String> listed = getConfig().isList("placeholders.aliases") ? getConfig().getStringList("placeholders.aliases") : java.util.List.of("nv", "ts", "tokens", "tokenstore", "novav");
            for (String n : listed) wanted.put(n, "placeholders.aliases");
            String ex = getConfig().getString("placeholders.extra-identifier", "");
            if (ex != null && !ex.isBlank()) wanted.put(ex, "placeholders.extra-identifier");
            for (var en : wanted.entrySet()) {
                String extra = en.getKey().trim().toLowerCase(java.util.Locale.ROOT), key = en.getValue();
                if (extra.isEmpty() || extra.equals("novavault") || extraNames.contains(extra)) continue;
                if (!extra.matches("[a-z0-9]{2,16}")) { getLogger().warning(key + ": '" + extra + "' must be 2-16 letters/numbers. Ignoring it."); continue; }
                Placeholders ph = new Placeholders(this, sync, topBoard, eventSync, allBalances, extra);
                if (ph.register()) { extraPlaceholderList.add(ph); extraNames.add(extra); }
                else getLogger().warning("Another plugin already uses %" + extra + "_...%. Skipped it (the other names still work).");
            }
            try { getServer().getPluginManager().registerEvents(new PlaceholderComplete(this), this); }
            catch (RuntimeException | LinkageError e) { getLogger().info("Placeholder tab-completion needs Paper; skipped (everything else works)"); }
            getLogger().info("PlaceholderAPI found: %novavault_balance%, %novavault_top_1_name% and more are available" + (extraNames.isEmpty() ? "." : " (also as " + extraNames.stream().map(n -> "%" + n + "_...%").collect(java.util.stream.Collectors.joining(", ")) + ")."));
        }
        getLogger().info("NovaVault enabled. Website: " + settings.apiUrl + " (server name '" + settings.serverName + "')");
    }

    /** Stay loaded but tell players/admins plainly that setup is unfinished (instead of a scary "plugin is disabled" error). */
    private void registerNotReady() {
        org.bukkit.command.CommandExecutor notReady = (sender, command, label, args) -> {
            sender.sendMessage(messages.get("not-ready"));
            return true;
        };
        registerCommands(true, notReady);
    }

    private MenuAnimator animator;

    /** EXPERIMENTAL animated menus: the current settings (read each time a menu opens, so /tokens admin reload applies at once). */
    com.novavault.core.MenuAnimation menuAnimation() { return com.novavault.core.MenuAnimation.load(new BukkitConfigView(getConfig())); }

    MenuAnimator animator() { if (animator == null) animator = new MenuAnimator(this); return animator; }

    private void registerCommands(boolean notReadyOnly) { registerCommands(notReadyOnly, null); }

    /** (Re)registers every command from config.yml: built-ins, their aliases, and the custom commands. */
    private void registerCommands(boolean notReadyOnly, org.bukkit.command.CommandExecutor notReady) {
        if (cmds == null) cmds = new CommandRegistry(this);
        cmds.clear();
        cmdSettings = CommandSettings.load(new BukkitConfigView(getConfig()));
        for (String w : cmdSettings.warnings) getLogger().warning(w);
        com.novavault.core.MenuAnimation anim = menuAnimation();
        for (String w : anim.warnings) getLogger().warning(w);
        if (anim.enabled) getLogger().info("EXPERIMENTAL animated menus are ON (experimental.animated-menus.enabled). If a menu looks wrong, set it to false and run /tokens admin reload.");
        var all = cmdSettings.commands;
        if (notReadyOnly) {
            for (var spec : all.values()) cmds.add(spec, notReady, null);
            cmds.refreshPlayers();
            return;
        }
        cmds.add(all.get("tokens"), tokensCmd, tokensCmd);
        cmds.add(all.get("website"), tokensCmd, null);
        cmds.add(all.get("redeem"), events, null);
        cmds.add(all.get("rconfirmt"), confirmCmd, null);
        if (extrasCmd != null) cmds.add(all.get("daily"), extrasCmd, null);
        for (String n : List.of("vote", "votelink", "votegui")) cmds.add(all.get(n), voteCmd, voteCmd);
        List<String> warnings = new java.util.ArrayList<>();
        for (CustomCommands.Custom c : CustomCommands.load(new BukkitConfigView(getConfig()), warnings)) cmds.addCustom(c, new CustomCommandExec(this, c));
        for (String w : warnings) getLogger().warning(w);
        cmds.refreshPlayers();
    }

    @Override
    public void onDisable() {
        // Everything below also runs when PlugManX (or /reload) unloads the plugin, so nothing may be left behind.
        try { if (placeholders != null) placeholders.unregister(); } catch (RuntimeException | LinkageError ignored) { }
        for (Placeholders ph : extraPlaceholderList) { try { ph.unregister(); } catch (RuntimeException | LinkageError ignored) { } }
        placeholders = null; extraPlaceholderList.clear(); extraNames.clear();
        if (topTask != null) { topTask.cancel(); topTask = null; }
        if (afkZones != null) afkZones.stop();
        if (eventTask != null) { eventTask.cancel(); eventTask = null; }
        if (balancesTask != null) { balancesTask.cancel(); balancesTask = null; }
        if (holoTask != null) { holoTask.cancel(); holoTask = null; }
        if (heartbeatTask != null) { heartbeatTask.cancel(); heartbeatTask = null; }
        if (consoleTask != null) { consoleTask.cancel(); consoleTask = null; }
        if (logHook != null) { logHook.close(); logHook = null; }
        if (cmds != null) { cmds.clear(); }
        ClassLoader mine = getClass().getClassLoader();
        for (Player p : Bukkit.getOnlinePlayers()) {   // our menus would stop working once the old code is gone
            var holder = p.getOpenInventory().getTopInventory().getHolder();
            if (holder != null && holder.getClass().getClassLoader() == mine) p.closeInventory();
        }
        if (sync != null) sync.close();   // flushes open playtime blocks to the durable outbox, stops the background threads
        online.clear();
    }

    void playerJoined(Player p) {
        online.add(p.getUniqueId());
        sync.playerJoined(p.getUniqueId(), p.getName());
        Bukkit.getScheduler().runTaskLater(this, this::refreshEventNumbers, 60L);
        if (Flags.of(getConfig(), "skins.push", true)) Bukkit.getScheduler().runTaskLater(this, () -> pushSkin(p), 80L);
    }

    /** Tells the website which skin this player wears (SkinsRestorer included); the site keeps its own copy as their default profile picture. */
    private void pushSkin(Player p) { pushSkin(p, 1); }

    private void pushSkin(Player p, int attempt) {
        if (!p.isOnline()) return;
        String textures = SkinTextures.find(p, p.getUniqueId(), p.getName(), getClass().getClassLoader());
        java.util.Map<String, Object> body = new java.util.LinkedHashMap<>();
        body.put("mcUuid", p.getUniqueId().toString());
        if (textures != null) body.put("textures", textures);
        boolean debug = Flags.of(getConfig(), "skins.debug", false);
        if (debug) getLogger().info("skins: " + p.getName() + " attempt " + attempt + ": skin data found in game = " + (textures != null ? "yes (" + textures.length() + " chars)" : "no"));
        try {
            sync.api().post("skin", body).whenComplete((d, err) -> {
                String result = err != null ? "ERROR" : com.novavault.core.Json.str(d, "result", "?");
                if (debug) getLogger().info("skins: " + p.getName() + " attempt " + attempt + ": website says " + result + (err != null ? " (" + err.getMessage() + ")" : ""));
                // SkinsRestorer may apply the skin a little after the join: ask again a couple of times when nothing was found yet
                if ((result.equals("NONE") || result.equals("ERROR")) && attempt < 3 && isEnabled()) Bukkit.getScheduler().runTaskLater(this, () -> pushSkin(p, attempt + 1), 20L * 12);
            });
        } catch (RuntimeException ignored) { /* a picture is never worth bothering the player */ }
    }

    void playerLeft(Player p) {
        online.remove(p.getUniqueId());
        sync.playerQuit(p.getUniqueId());
    }

    Messages messages() { return messages; }

    /** /nvsetup <address> <secret> [server name]: writes the website connection into config.yml (works even when NovaVault is not running yet). */
    private boolean setupCommand(org.bukkit.command.CommandSender sender, String[] args) {
        if (args.length < 2 || args.length > 3) {
            sender.sendMessage("Usage: /nvsetup <website address> <secret> [server name]   e.g. /nvsetup https://store.example.com THE-LONG-SECRET main");
            sender.sendMessage("Your website shows this command ready to copy under Admin > Connect server.");
            return true;
        }
        String name = args.length == 3 ? args[2] : getConfig().getString("api.server-name", "main");
        String problem = com.novavault.core.ApiSetup.validate(args[0], args[1], name);
        if (problem != null) { sender.sendMessage("NovaVault setup: " + problem); return true; }
        java.nio.file.Path file = new java.io.File(getDataFolder(), "config.yml").toPath();
        try {
            String text = java.nio.file.Files.readString(file, java.nio.charset.StandardCharsets.UTF_8);
            java.nio.file.Files.writeString(file, com.novavault.core.ApiSetup.apply(text, args[0], name, args[1]), java.nio.charset.StandardCharsets.UTF_8);
        } catch (java.io.IOException | RuntimeException e) {
            sender.sendMessage("NovaVault setup could not write plugins/NovaVault/config.yml: " + e.getMessage());
            return true;
        }
        sender.sendMessage("NovaVault setup: saved. Website " + args[0] + ", server name " + name + ", secret " + com.novavault.core.ApiSetup.mask(args[1]) + ".");
        sender.sendMessage("Now RESTART the server, then run /tokens admin test to check the connection.");
        getLogger().info("Connection settings were changed with /nvsetup by " + sender.getName() + ". Restart the server to use them.");
        return true;
    }

    void reloadSettings() {
        reloadConfig();
        String apiProblem = loadFromApi(true);
        if (apiProblem != null) getLogger().severe("Could not read the settings from RealtotimAPI: " + apiProblem);
        messages.reload(getConfig());
        if (sync != null && tokensCmd != null) registerCommands(false);   // new names, aliases, permissions and custom commands
        setupAfk();
        if (afkZones == null) afkZones = new AfkZoneManager(this, sync, messages);
        afkZones.setup();
        startTopRefresh();
    }

    /** The plugin used to be called TokenStore: on the first start as NovaVault, copy the old folder's files over. */
    private void migrateOldFolder() {
        try {
            java.util.List<String> copied = com.novavault.core.FolderMigration.copyOldFolder(getDataFolder().toPath(), "TokenStore");
            if (!copied.isEmpty()) getLogger().info("Renamed plugin: copied " + copied + " from plugins/TokenStore to plugins/NovaVault. The old folder is left as it was; delete it when you are happy.");
        } catch (java.io.IOException | RuntimeException e) {
            getLogger().warning("Could not copy the old plugins/TokenStore folder (" + e + "). Copy config.yml over by hand if you want your old settings.");
        }
    }

    /**
     * AFK source: "novavault" (own idle timer, the default), "placeholder" (another plugin's PlaceholderAPI
     * placeholder, e.g. %essentials_afk% = y) or "both" (AFK if either says so).
     */
    /** /tokens admin afk <player>: shows what the AFK placeholders answer, and whether NovaVault counts the player as AFK. */
    void afkCheck(org.bukkit.command.CommandSender sender, Player target) {
        String mode = getConfig().getString("earning.afk.mode", "novavault");
        sender.sendMessage(messages.get("rank-done", Map.of("text", target.getName() + ": counted as AFK = " + sync.isAfk(target.getUniqueId()) + " (mode: " + mode + ")")));
        if (Bukkit.getPluginManager().getPlugin("PlaceholderAPI") == null) {
            sender.sendMessage(messages.get("error", Map.of("message", "PlaceholderAPI is not installed, so placeholders cannot be read")));
            return;
        }
        for (String ph : getConfig().getStringList("earning.afk.debug-placeholders")) {
            sender.sendMessage(messages.get("rank-done", Map.of("text", ph + " = '" + AfkPlaceholder.raw(target, ph) + "'")));
        }
    }

    /** Names our placeholders answer to, for tab-completion. */
    /** Asks the website for fresh event numbers soon (after a redeem, an event purchase, a join). No-op without PlaceholderAPI. */
    void refreshEventNumbers() {
        if (eventSync != null) eventSync.refresh(Math.min(Math.max(getConfig().getInt("placeholders.top-size", 10), 1), 25));
    }

    /** Event ids the website told us about, for tab-completion. */
    List<String> eventIds() { return eventSync == null ? List.of() : eventSync.board().slugs(); }

    List<String> placeholderNames() { var l = new java.util.ArrayList<String>(); l.add("novavault"); l.addAll(extraNames); return l; }

    /** Refreshes the top-holders list used by %novavault_top_<n>_...% (non-blocking). */
    private void startTopRefresh() {
        if (topTask != null) { topTask.cancel(); topTask = null; }
        if (topBoard == null) return;
        int size = Math.min(Math.max(Math.max(getConfig().getInt("placeholders.top-size", 10), holograms == null ? 0 : holograms.biggest()), 1), 25);
        long ticks = 20L * Math.max(getConfig().getInt("placeholders.top-refresh-seconds", 60), 15);
        topTask = Bukkit.getScheduler().runTaskTimer(this, () -> topBoard.refresh(size), 40L, ticks);
        if (eventTask != null) { eventTask.cancel(); eventTask = null; }
        if (eventSync != null) {
            long eticks = 20L * Math.max(getConfig().getInt("placeholders.event-refresh-seconds", 60), 15);
            eventTask = Bukkit.getScheduler().runTaskTimer(this, () -> eventSync.refresh(size), 60L, eticks);
        }
        if (holoTask != null) { holoTask.cancel(); holoTask = null; }
        if (holograms != null) {
            long hticks = 20L * Math.max(getConfig().getInt("hologram.refresh-seconds", 30), 5);
            holoTask = Bukkit.getScheduler().runTaskTimer(this, () -> holograms.refresh(), 100L, hticks);
        }
        if (heartbeatTask != null) { heartbeatTask.cancel(); heartbeatTask = null; }
        int beat = getConfig().getInt("uptime.heartbeat-seconds", 60);
        if (beat > 0) heartbeatTask = Bukkit.getScheduler().runTaskTimer(this, this::sendHeartbeat, 100L, 20L * Math.max(beat, 15));
        if (consoleTask != null) { consoleTask.cancel(); consoleTask = null; }
        if (consoleLog != null && logHook != null && role() == com.novavault.core.ServerRole.BACKUP && !Flags.of(getConfig(), "console.on-backup", false)) {
            getLogger().info("This is the BACKUP server: the website console stays off here, so commands typed for the main server never run on the backup. (console.on-backup: true changes that.)");
        } else if (consoleLog != null && logHook != null) {
            consoleSync = new ConsoleSync(sync.api(), consoleLog, Flags.of(getConfig(), "console.allow-commands", true), this::runConsoleCommand, System::currentTimeMillis);
            consoleTask = Bukkit.getScheduler().runTaskTimer(this, () -> consoleSync.tickIfDue(), 60L, 20L);
        }
        if (balancesTask != null) { balancesTask.cancel(); balancesTask = null; }
        int every = getConfig().getInt("placeholders.balances-refresh-seconds", 120);
        if (allBalances != null && every > 0) {
            int limit = getConfig().getInt("placeholders.balances-max-players", 5000);
            balancesTask = Bukkit.getScheduler().runTaskTimer(this, () -> allBalances.refresh(limit), 80L, 20L * Math.max(every, 30));
        }
    }

    private void setupAfk() {
        if (afkTask != null) { afkTask.cancel(); afkTask = null; }
        String mode = getConfig().getString("earning.afk.mode", "novavault").trim().toLowerCase(java.util.Locale.ROOT);
        String ph = getConfig().getString("earning.afk.placeholder", "").trim();
        boolean wantsPlaceholder = mode.equals("placeholder") || mode.equals("both");
        if (!mode.equals("novavault") && !wantsPlaceholder) {
            getLogger().warning("earning.afk.mode must be novavault, placeholder or both (it is '" + mode + "'). Using novavault.");
            mode = "novavault"; wantsPlaceholder = false;
        }
        if (wantsPlaceholder && !ph.matches("%[^%\\s]+%")) {
            getLogger().warning("earning.afk.placeholder must look like %plugin_something% (it is '" + ph + "'). Using the NovaVault idle timer instead.");
            wantsPlaceholder = false;
        }
        if (wantsPlaceholder && Bukkit.getPluginManager().getPlugin("PlaceholderAPI") == null) {
            getLogger().warning("earning.afk.mode is '" + mode + "' but PlaceholderAPI is not installed. Using the NovaVault idle timer instead.");
            wantsPlaceholder = false;
        }
        if (!wantsPlaceholder) { sync.setAfkSource(com.novavault.core.PlaytimeTracker.AfkSource.IDLE); return; }
        final AfkPlaceholder reader = new AfkPlaceholder(ph, getConfig().getStringList("earning.afk.afk-values").isEmpty()
                ? List.of("y") : getConfig().getStringList("earning.afk.afk-values"));
        sync.setAfkSource(mode.equals("both") ? com.novavault.core.PlaytimeTracker.AfkSource.EITHER : com.novavault.core.PlaytimeTracker.AfkSource.EXTERNAL);
        afkTask = Bukkit.getScheduler().runTaskTimer(this, () -> {
            for (Player p : Bukkit.getOnlinePlayers()) {
                try { sync.externalAfk(p.getUniqueId(), reader.isAfk(p)); }
                catch (RuntimeException | LinkageError e) { /* a broken placeholder must never stop playtime tracking */ }
            }
        }, 100L, 100L);
        getLogger().info("AFK detection: " + (mode.equals("both") ? "NovaVault idle timer OR " : "only ") + ph + " (counts as AFK when it says " + getConfig().getStringList("earning.afk.afk-values").toString() + ").");
    }

    String siteUrl() { return settings.apiUrl; }
    String pluginVersion() { return getPluginMeta().getVersion(); }

    /** Runs on a background thread (for slow checks that must not freeze the server). */
    void async(Runnable task) { getServer().getScheduler().runTaskAsynchronously(this, task); }

    /** Runs on the main thread (the future completes on a background thread). */
    void sync(Runnable task) { runOnMain(task); }

    // ------------------------------------------------------------ Platform
    @Override public void log(String level, String message) {
        switch (level) {
            case "ERROR" -> getLogger().severe(message);
            case "WARN" -> getLogger().warning(message);
            default -> getLogger().info(message);
        }
    }

    @Override public void runOnMain(Runnable task) {
        if (!isEnabled()) return;
        Bukkit.getScheduler().runTask(this, task);
    }

    @Override public boolean runCommand(String command) {
        return Bukkit.dispatchCommand(Bukkit.getConsoleSender(), command);
    }

    @Override public boolean isOnline(UUID id) { return Bukkit.getPlayer(id) != null; }
    @Override public Set<UUID> onlineUuids() { return Set.copyOf(online); }
    @Override public String serverVersion() { return Bukkit.getVersion(); }
    /** link.online-mode: auto = the server's own setting; true = behind an online-mode proxy (Velocity/Bungee) that already checked Mojang; false = never. */
    @Override public boolean onlineMode() {
        String v = getConfig().getString("link.online-mode", "auto").trim().toLowerCase(java.util.Locale.ROOT);
        if (v.equals("true") || v.equals("enabled") || v.equals("yes") || v.equals("on")) return true;
        if (v.equals("false") || v.equals("disabled") || v.equals("no") || v.equals("off")) return false;
        return Bukkit.getOnlineMode();
    }

    // ------------------------------------------------------------ Listener
    @Override public void onTokensEarned(UUID id, long awarded, long balance) {
        runOnMain(() -> {
            Player p = Bukkit.getPlayer(id);
            if (p != null && Flags.of(getConfig(), "messages-enabled.earned", true)) {
                p.sendMessage(messages.get("earned", Map.of("awarded", String.valueOf(awarded), "balance", String.valueOf(balance))));
            }
        });
    }

    @Override public void onRewardDelivered(UUID id, String productName) {
        runOnMain(() -> {
            Player p = Bukkit.getPlayer(id);
            if (p != null) { p.sendMessage(messages.get("reward-delivered", Map.of("product", productName))); celebration.fire(p, "firework"); }
        });
    }

    @Override public void onRewardProblem(UUID id, String productName, String outcome, String detail) {
        runOnMain(() -> {
            Player p = Bukkit.getPlayer(id);
            if (p != null) p.sendMessage(messages.get("reward-problem", Map.of("product", productName)));
        });
    }

    @Override public void onVoteProcessed(String username, String serviceName, long awarded, long balance) {
        runOnMain(() -> {
            Player p = Bukkit.getPlayerExact(username);
            if (p == null) return;
            p.sendMessage(messages.get(awarded > 0 ? "vote-thanks" : "vote-repeat", Map.of("site", serviceName,
                    "awarded", String.valueOf(awarded), "balance", String.valueOf(balance))));
        });
    }

    @Override public void onPlayerInfo(UUID id, PlayerInfo info) { /* cached by the core */ }

    /** Adapts config.yml to the core's tiny config interface. */
    private record BukkitConfigView(FileConfiguration c) implements ConfigView {
        public String getString(String path, String def) { return c == null ? def : c.getString(path, def); }
        public int getInt(String path, int def) { return c == null ? def : c.getInt(path, def); }
        public boolean getBoolean(String path, boolean def) { return c == null ? def : Flags.of(c, path, def); }
        public List<String> getStringList(String path) { return c == null ? List.of() : c.getStringList(path); }
        public List<String> keys(String path) {
            if (c == null) return List.of();
            var sec = c.getConfigurationSection(path);
            return sec == null ? List.of() : List.copyOf(sec.getKeys(false));
        }
    }
}
