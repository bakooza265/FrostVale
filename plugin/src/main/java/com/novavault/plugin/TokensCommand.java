package com.novavault.plugin;

import com.novavault.core.ApiClient;
import com.novavault.core.CommandSettings;
import com.novavault.core.ApiException;
import com.novavault.core.Json;
import com.novavault.core.PlayerInfo;
import com.novavault.core.SyncService;
import org.bukkit.Bukkit;
import org.bukkit.command.Command;
import org.bukkit.command.CommandExecutor;
import org.bukkit.command.CommandSender;
import org.bukkit.command.TabCompleter;
import org.bukkit.entity.Player;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

/** /tokens, /tokens shop|top|history, /tokens admin give|take|set|reload|balance. */
final class TokensCommand implements CommandExecutor, TabCompleter {
    private final NovaVaultPlugin plugin;
    private final SyncService sync;
    private final Messages msg;
    private final ShopGui shop;
    private final AdminCommands adminCmds;

    TokensCommand(NovaVaultPlugin plugin, SyncService sync, Messages msg, ShopGui shop) {
        this.plugin = plugin; this.sync = sync; this.msg = msg; this.shop = shop;
        this.adminCmds = new AdminCommands(plugin, sync, msg);
    }

    @Override
    public boolean onCommand(CommandSender sender, Command command, String label, String[] args) {
        // /website (or whatever it is renamed to) is the same as /tokens info
        var websiteSpec = plugin.cmdSettings().commands.get("website");
        boolean viaWebsite = websiteSpec != null && label != null && (label.equalsIgnoreCase(websiteSpec.name()) || websiteSpec.aliases().contains(label.toLowerCase(Locale.ROOT)));
        String sub = viaWebsite ? "info" : args.length == 0 ? "" : CommandSettings.canon(plugin.cmdSettings().topWords, args[0]);
        switch (sub) {
            case "" -> balance(sender);
            case "info" -> info(sender, label);
            case "shop" -> {
                if (!(sender instanceof Player p)) { sender.sendMessage(msg.get("players-only")); return true; }
                if (!plugin.has(p, "shop")) { sender.sendMessage(msg.get("no-permission")); return true; }
                shop.open(p);
            }
            case "link" -> linkStatus(sender);
            case "daily" -> {
                ExtrasCommands x = plugin.extrasCommands();
                if (x == null) sender.sendMessage(msg.get("error", Map.of("message", "This version of NovaVault does not include the daily reward.")));
                else if (!allowed(sender, "daily")) { }
                else x.onCommand(sender, command, label, new String[0]);
            }
            case "placeholders" -> placeholderList(sender);
            case "top" -> top(sender);
            case "history" -> history(sender);
            case "events" -> plugin.events().list(sender);
            case "pay" -> {
                ExtrasCommands x = plugin.extrasCommands();
                if (x == null) sender.sendMessage(msg.get("error", Map.of("message", "This version of NovaVault does not include paying players.")));
                else x.pay(sender, java.util.Arrays.copyOfRange(args, 1, args.length));
            }
            case "admin" -> admin(sender, args);
            default -> sender.sendMessage(msg.get("admin-usage"));
        }
        return true;
    }

    private boolean allowed(CommandSender s, String perm) {
        if (plugin.has(s, perm)) return true;
        s.sendMessage(msg.get("no-permission"));
        return false;
    }

    // ------------------------------------------------------------------ player commands
    /** /tokens info (also /ts info, /store info, /website): the website address and, always as the last line, the version. */
    private void info(CommandSender sender, String label) {
        if (!allowed(sender, "use")) return;
        var tokensSpec = plugin.cmdSettings().commands.get("tokens");
        String cmd = tokensSpec == null ? "tokens" : tokensSpec.name();
        sender.sendMessage(msg.get("about-title"));
        sender.sendMessage(msg.get("about-site", Map.of("url", plugin.siteUrl())));
        sender.sendMessage(msg.get("about-commands", Map.of("cmd", cmd)));
        sender.sendMessage(msg.get("about-version", Map.of("version", plugin.pluginVersion())));   // always the last line
    }


    private void balance(CommandSender sender) {
        if (!(sender instanceof Player p)) { sender.sendMessage(msg.get("players-only")); return; }
        if (!allowed(p, "use")) return;
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("mcUuid", p.getUniqueId().toString());
        sync.api().post("balance", body).whenComplete((d, err) -> plugin.sync(() -> {
            if (err != null) {
                // Fall back to the last value we knew, clearly better than nothing during an outage.
                PlayerInfo cached = sync.cache().get(p.getUniqueId());
                if (cached != null) p.sendMessage(msg.get("balance", Map.of("balance", String.valueOf(cached.balance()),
                        "playtime", duration(cached.playtimeTotalSeconds()))));
                else fail(p, ApiClient.unwrap(err));
                return;
            }
            long bal = Json.num(d, "balance", 0);
            sync.cache().setBalance(p.getUniqueId(), bal, System.currentTimeMillis());
            p.sendMessage(msg.get("balance", Map.of("balance", String.valueOf(bal),
                    "playtime", duration(Json.num(d, "playtimeTotalSeconds", 0)))));
            if (!Json.bool(d, "linked", false)) p.sendMessage(msg.get("not-linked", Map.of("site", plugin.siteUrl())));
        }));
    }

    /** /tokens link: tells the player whether the Minecraft name is linked to a website account, and how to do it if not. */
    private void linkStatus(CommandSender sender) {
        if (!(sender instanceof Player p)) { sender.sendMessage(msg.get("players-only")); return; }
        if (!allowed(p, "use")) return;
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("mcUuid", p.getUniqueId().toString());
        sync.api().post("balance", body).whenComplete((d, err) -> plugin.sync(() -> {
            if (err != null) { fail(p, ApiClient.unwrap(err)); return; }
            if (Json.bool(d, "linked", false)) p.sendMessage(msg.get("link-status-yes", Map.of("name", p.getName())));
            else p.sendMessage(msg.get("link-status-no", Map.of("site", plugin.siteUrl(), "name", p.getName())));
        }));
    }

    private static final String[][] PLACEHOLDERS = {
        {"balance", "token balance (tokens is the same)"}, {"balance_formatted", "balance with separators"},
        {"playtime", "total playtime"}, {"rank", "highest rank"}, {"rank_colored", "rank with colours/gradient"},
        {"rank_plain", "rank without colours"}, {"linked", "yes/no: website account linked"},
        {"linked_tag", "text from integrations.linked-tag / unlinked-tag"},
        {"top_1_name", "name of #1 (1-25; add _daily/_weekly/_alltime...)"}, {"top_1_balance", "tokens of #1"},
        {"top_1_skin", "skin texture of #1"}, {"event_<id>_balance", "your balance in an event"},
        {"event_<id>_timeleft", "time left of an event"}};

    /** /tokens placeholders: every placeholder, with your own current value when PlaceholderAPI is installed. */
    private void placeholderList(CommandSender sender) {
        if (!allowed(sender, "use")) return;
        boolean papi = sender instanceof Player && org.bukkit.Bukkit.getPluginManager().isPluginEnabled("PlaceholderAPI");
        sender.sendMessage(msg.get("placeholder-head", Map.of("id", "novavault")));
        for (String[] row : PLACEHOLDERS) {
            String key = "%novavault_" + row[0] + "%";
            String value = "";
            if (papi && !row[0].contains("<")) {
                String v = Integrations.parse((Player) sender, key);
                if (v != null && !v.equals(key)) value = " &8= &f" + (v.isEmpty() ? "(empty)" : v);
            }
            sender.sendMessage(msg.get("placeholder-line", Map.of("key", key, "desc", row[1], "value", value)));
        }
    }

    private void top(CommandSender sender) {
        if (!allowed(sender, "use")) return;
        sync.api().post("top", new LinkedHashMap<>(Map.of("limit", 10))).whenComplete((d, err) -> plugin.sync(() -> {
            if (err != null) { fail(sender, ApiClient.unwrap(err)); return; }
            sender.sendMessage(msg.line("top-header", Map.of()));
            for (Map<String, Object> r : Json.objects(d, "rows")) {
                sender.sendMessage(msg.line("top-row", Map.of("rank", String.valueOf(Json.num(r, "rank", 0)),
                        "player", Json.str(r, "username", "?"), "balance", String.valueOf(Json.num(r, "balance", 0)))));
            }
        }));
    }

    private void history(CommandSender sender) {
        if (!(sender instanceof Player p)) { sender.sendMessage(msg.get("players-only")); return; }
        if (!allowed(p, "use")) return;
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("mcUuid", p.getUniqueId().toString());
        body.put("limit", 10);
        sync.api().post("history", body).whenComplete((d, err) -> plugin.sync(() -> {
            if (err != null) { fail(p, ApiClient.unwrap(err)); return; }
            List<Map<String, Object>> rows = Json.objects(d, "rows");
            if (rows.isEmpty()) { p.sendMessage(msg.get("history-empty")); return; }
            p.sendMessage(msg.line("history-header", Map.of()));
            for (Map<String, Object> r : rows) {
                long amount = Json.num(r, "amount", 0);
                String date = Json.str(r, "createdAt", "");
                p.sendMessage(msg.line("history-row", Map.of(
                        "date", date.length() >= 10 ? date.substring(0, 10) : date,
                        "type", Json.str(r, "type", "?").toLowerCase(Locale.ROOT).replace('_', ' '),
                        "amount", (amount > 0 ? "+" : "") + amount,
                        "color", amount < 0 ? "c" : "a",
                        "balanceAfter", String.valueOf(Json.num(r, "balanceAfter", 0)))));
            }
        }));
    }

    // ------------------------------------------------------------------ admin
    private void admin(CommandSender sender, String[] args) {
        if (!allowed(sender, "admin")) return;
        String act = args.length < 2 ? "" : CommandSettings.canon(plugin.cmdSettings().adminWords, args[1]);
        switch (act) {
            case "status" -> {
                SyncService.Status st = sync.status();
                sender.sendMessage(msg.line("status", Map.of("state", st.connected() ? "&aconnected" : "&cNOT connected",
                        "queued", String.valueOf(st.queued()), "online", String.valueOf(st.online()),
                        "error", st.lastError() == null || st.lastError().isEmpty() ? "none" : st.lastError())));
            }
            case "test" -> {
                sender.sendMessage(msg.get("info", Map.of("text", "Testing the website connection...")));
                plugin.async(() -> {
                    var lines = sync.api().diagnose();
                    plugin.sync(() -> { for (String l : lines) sender.sendMessage(msg.get("info", Map.of("text", l))); });
                });
            }
            case "addadmin", "removeadmin", "admins" -> adminCmds.webAdmin(sender, act, args);
            case "webrank" -> adminCmds.webRank(sender, args);
            case "license" -> adminCmds.license(sender, args);
            case "rank" -> adminCmds.rank(sender, args);
            case "lb" -> adminCmds.leaderboard(sender, args);
            case "papi" -> {   // shows exactly what a leaderboard plugin would read for a player
                Player t = args.length > 2 ? Bukkit.getPlayerExact(args[2]) : (sender instanceof Player sp ? sp : null);
                if (t == null) { sender.sendMessage(msg.get("error", Map.of("message", "Usage: /tokens admin papi <online player>"))); return; }
                if (Bukkit.getPluginManager().getPlugin("PlaceholderAPI") == null) { sender.sendMessage(msg.get("error", Map.of("message", "PlaceholderAPI is not installed"))); return; }
                List<String> keys = new ArrayList<>(List.of("%novavault_tokens%", "%novavault_balance%"));
                for (String slug : plugin.eventIds()) keys.add("%novavault_event_" + slug + "_tokens%");
                for (String k : keys) sender.sendMessage(msg.get("info", Map.of("text", k + " = '" + AfkPlaceholder.raw(t, k) + "' (must be a plain number)")));
            }
            case "event" -> plugin.events().admin(sender, args);
            case "holo", "hologram" -> { if (allowed(sender, "admin-hologram")) plugin.holograms().command(sender, args); }
            case "afk" -> {
                Player t = args.length > 2 ? Bukkit.getPlayerExact(args[2]) : (sender instanceof Player sp ? sp : null);
                if (t == null) sender.sendMessage(msg.get("error", Map.of("message", "Usage: /tokens admin afk <online player>")));
                else plugin.afkCheck(sender, t);
            }
            case "afkzone" -> plugin.afkZones().command(sender, args);
            case "reload" -> { plugin.reloadSettings(); sender.sendMessage(msg.get("reloaded")); }
            case "balance" -> {
                if (args.length != 3) { sender.sendMessage(msg.get("admin-usage")); return; }
                sync.api().post("balance", new LinkedHashMap<>(Map.of("username", args[2]))).whenComplete((d, err) -> plugin.sync(() -> {
                    if (err != null) { fail(sender, ApiClient.unwrap(err)); return; }
                    if (!Json.bool(d, "known", false)) { sender.sendMessage(msg.get("error", Map.of("message", "That player has never joined the server"))); return; }
                    sender.sendMessage(msg.get("balance-other", Map.of("player", Json.str(d, "username", args[2]),
                            "balance", String.valueOf(Json.num(d, "balance", 0)))));
                }));
            }
            case "give", "take", "set" -> {
                if (!allowed(sender, "admin-" + act)) return;
                if (args.length != 4) { sender.sendMessage(msg.get("admin-usage")); return; }
                long amount;
                try { amount = Long.parseLong(args[3]); } catch (NumberFormatException e) { sender.sendMessage(msg.get("admin-usage")); return; }
                if (amount < 0 || amount > 1_000_000_000L) { sender.sendMessage(msg.get("error", Map.of("message", "Amount must be between 0 and 1,000,000,000"))); return; }
                Map<String, Object> target = new LinkedHashMap<>();
                target.put("username", args[2]);
                Map<String, Object> body = new LinkedHashMap<>();
                body.put("action", act);
                body.put("target", target);
                body.put("amount", amount);
                body.put("idempotencyKey", "cmd-" + UUID.randomUUID());
                body.put("actorName", sender.getName());
                if (sender instanceof Player p) body.put("actorUuid", p.getUniqueId().toString());
                sync.api().post("admin", body).whenComplete((d, err) -> plugin.sync(() -> {
                    if (err != null) { fail(sender, ApiClient.unwrap(err)); return; }
                    long newBal = Json.num(d, "balance", 0);
                    sender.sendMessage(msg.get("admin-done", Map.of("player", Json.str(d, "username", args[2]),
                            "action", act, "balance", String.valueOf(newBal))));
                    String mc = Json.str(d, "mcUuid", "");
                    if (!mc.isEmpty()) {
                        try { sync.cache().setBalance(UUID.fromString(mc), newBal, System.currentTimeMillis()); } catch (IllegalArgumentException ignored) { }
                    }
                }));
            }
            default -> sender.sendMessage(msg.get("admin-usage"));
        }
    }

    private void fail(CommandSender s, ApiException e) {
        if (e.status() == 0 || e.status() >= 500) s.sendMessage(msg.get("api-down"));
        else s.sendMessage(msg.get("error", Map.of("message", e.getMessage())));
    }

    static String duration(long seconds) {
        long h = seconds / 3600, m = (seconds % 3600) / 60;
        return h > 0 ? h + "h " + m + "m" : m + "m";
    }

    @Override
    public List<String> onTabComplete(CommandSender sender, Command command, String alias, String[] args) {
        List<String> out = new ArrayList<>();
        CommandSettings cs = plugin.cmdSettings();
        boolean admin = plugin.has(sender, "admin");
        String first = args.length == 0 ? "" : CommandSettings.canon(cs.topWords, args[0]);
        String second = args.length < 2 ? "" : CommandSettings.canon(cs.adminWords, args[1]);
        if (args.length == 1) {
            if (plugin.has(sender, "use")) out.addAll(CommandSettings.shown(cs.topWords, List.of("shop", "top", "history", "info", "link", "daily", "placeholders")));
            if (plugin.extrasCommands() != null && plugin.has(sender, "pay")) out.addAll(CommandSettings.shown(cs.topWords, List.of("pay")));
            if (admin) out.addAll(CommandSettings.shown(cs.topWords, List.of("admin")));
        } else if (args.length == 2 && first.equals("admin") && admin) {
            out.addAll(CommandSettings.shown(cs.adminWords, new ArrayList<>(CommandSettings.ADMIN_WORDS.keySet())));
        } else if (args.length >= 3 && first.equals("admin") && second.equals("afkzone") && admin) {
            out.addAll(plugin.afkZones().complete(args));
        } else if (args.length >= 3 && first.equals("admin") && (second.equals("rank") || second.equals("webrank") || second.equals("lb") || second.equals("event")) && admin) {
            String[] canonArgs = args.clone(); canonArgs[0] = first; canonArgs[1] = second;
            out.addAll(second.equals("event") ? plugin.events().complete(canonArgs) : adminCmds.complete(sender, canonArgs));
        } else if (args.length == 2 && first.equals("pay") && plugin.extrasCommands() != null) {
            for (Player p : Bukkit.getOnlinePlayers()) out.add(p.getName());
        } else if (args.length == 3 && first.equals("admin") && second.equals("license") && admin) {
            out.addAll(List.of("status", "set", "check"));
        } else if (args.length == 3 && first.equals("admin") && admin) {
            for (Player p : Bukkit.getOnlinePlayers()) out.add(p.getName());
        }
        String prefix = args.length == 0 ? "" : args[args.length - 1].toLowerCase(Locale.ROOT);
        out.removeIf(s -> !s.toLowerCase(Locale.ROOT).startsWith(prefix));
        return out;
    }
}
