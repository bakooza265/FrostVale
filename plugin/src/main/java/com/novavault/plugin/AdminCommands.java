package com.novavault.plugin;

import com.novavault.core.ApiClient;
import com.novavault.core.ApiException;
import com.novavault.core.Json;
import com.novavault.core.SyncService;
import org.bukkit.Bukkit;
import org.bukkit.command.CommandSender;
import org.bukkit.entity.Player;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * /tokens admin addadmin|removeadmin|admins and /tokens admin rank ... .
 * Everything is decided by the website; the plugin only sends the request and, for rank grants/removals, runs the commands the website returns
 * (minus anything on this server's blocked-commands list).
 */
final class AdminCommands {
    private final NovaVaultPlugin plugin;
    private final SyncService sync;
    private final Messages msg;

    AdminCommands(NovaVaultPlugin plugin, SyncService sync, Messages msg) { this.plugin = plugin; this.sync = sync; this.msg = msg; }

    private boolean allowed(CommandSender s, String perm) {
        if (plugin.has(s, perm)) return true;
        s.sendMessage(msg.get("no-permission"));
        return false;
    }

    private void call(CommandSender sender, String route, Map<String, Object> body, java.util.function.Consumer<Map<String, Object>> ok) {
        body.put("actorName", sender.getName());
        sync.api().post(route, body).whenComplete((d, err) -> plugin.sync(() -> {
            if (err != null) {
                ApiException e = ApiClient.unwrap(err);
                sender.sendMessage(msg.get(e.status() == 0 || e.status() >= 500 ? "api-down" : "error", Map.of("message", e.getMessage())));
                return;
            }
            ok.accept(d);
        }));
    }

    private void say(CommandSender s, String text) { s.sendMessage(msg.get("rank-done", Map.of("text", text))); }

    // ------------------------------------------------------------------ website admins
    void webAdmin(CommandSender sender, String act, String[] args) {
        if (!allowed(sender, "admin-manage")) return;
        if (act.equals("admins")) {
            call(sender, "webadmin", new LinkedHashMap<>(Map.of("action", "list")), d -> {
                List<String> names = Json.strings(d, "admins");
                sender.sendMessage(msg.get("webadmin-list", Map.of("names", names.isEmpty() ? "none" : String.join(", ", names))));
            });
            return;
        }
        if (args.length != 3) { sender.sendMessage(msg.get("admin-usage")); return; }
        boolean add = act.equals("addadmin");
        call(sender, "webadmin", new LinkedHashMap<>(Map.of("action", add ? "add" : "remove", "username", args[2])), d -> {
            String who = Json.str(d, "username", args[2]);
            if (!Json.bool(d, "changed", false)) say(sender, who + (add ? " is already a website admin." : " is not a website admin."));
            else sender.sendMessage(msg.get("webadmin-done", Map.of("player", who, "state", add ? "is now" : "is no longer")));
        });
    }

    // ------------------------------------------------------------------ license
    /** /tokens admin license [status|check|set <key>]. Works even when the website is not licensed yet (that is the point). */
    void license(CommandSender sender, String[] args) {
        if (!allowed(sender, "admin-manage")) return;
        String act = args.length < 3 ? "status" : args[2].toLowerCase(Locale.ROOT);
        if (!List.of("status", "check", "set").contains(act) || (act.equals("set") != (args.length == 4)) || (!act.equals("set") && args.length > 3)) {
            sender.sendMessage(msg.get("error", Map.of("message", "Usage: /tokens admin license [status | check | set <key>]")));
            return;
        }
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("action", act);
        if (act.equals("set")) body.put("key", args[3]);
        call(sender, "license", body, d -> {
            if (Json.bool(d, "licensed", false)) {
                String exp = Json.str(d, "expires", "");
                say(sender, "Licensed to " + Json.str(d, "licensee", "?") + ", expires " + (exp.isEmpty() ? "never" : exp.substring(0, Math.min(10, exp.length()))) + ".");
            } else {
                say(sender, "NOT licensed: " + Json.str(d, "text", Json.str(d, "reason", "unknown")));
                if (!Json.bool(d, "hasKey", false)) say(sender, "Set one with /tokens admin license set TSL-XXXX-XXXX-XXXX-XXXX (or on the website: Admin > License).");
            }
        });
    }

    // ------------------------------------------------------------------ website ranks (the badges on profiles)
    private volatile List<String> webRankNames = List.of("admin", "staff");

    /** /tokens admin webrank give|remove <player> <rank>   and   /tokens admin webrank list. "admin" makes the player a website admin. */
    void webRank(CommandSender sender, String[] args) {
        if (!allowed(sender, "admin-manage")) return;
        String act = args.length < 3 ? "" : args[2].toLowerCase(Locale.ROOT);
        if (act.equals("list") && args.length == 3) {
            call(sender, "webrank", new LinkedHashMap<>(Map.of("action", "list")), d -> {
                List<Map<String, Object>> ranks = Json.objects(d, "ranks");
                List<String> names = new ArrayList<>();
                sender.sendMessage(msg.get("webrank-list"));
                for (Map<String, Object> r : ranks) {
                    String n = String.valueOf(r.get("name"));
                    names.add(n);
                    sender.sendMessage(msg.line("webrank-line", Map.of("name", n, "priority", String.valueOf(r.get("priority")), "staff", Boolean.TRUE.equals(r.get("staff")) ? ", staff" : "")));
                }
                if (!names.isEmpty()) webRankNames = List.copyOf(names);
            });
            return;
        }
        if (args.length != 5 || !(act.equals("give") || act.equals("remove"))) { sender.sendMessage(msg.get("webrank-usage")); return; }
        boolean give = act.equals("give");
        call(sender, "webrank", new LinkedHashMap<>(Map.of("action", act, "username", args[3], "rank", args[4])), d -> {
            String who = Json.str(d, "username", args[3]);
            String rank = Json.str(d, "rank", args[4]);
            if (!Json.bool(d, "changed", false)) say(sender, who + (give ? " already has" : " does not have") + " the website rank " + rank + ".");
            else sender.sendMessage(msg.get("webrank-done", Map.of("player", who, "state", give ? "now has" : "no longer has", "rank", rank)));
        });
    }

    // ------------------------------------------------------------------ leaderboard hide / ban
    /** /tokens admin lb hide|unhide|ban|unban <player> */
    void leaderboard(CommandSender sender, String[] args) {
        if (!allowed(sender, "admin-leaderboard")) return;
        String act = args.length < 3 ? "" : args[2].toLowerCase(Locale.ROOT);
        if (args.length != 4 || !List.of("hide", "unhide", "ban", "unban").contains(act)) { sender.sendMessage(msg.get("admin-usage")); return; }
        call(sender, "lb", new LinkedHashMap<>(Map.of("action", act, "username", args[3])), d -> {
            String who = Json.str(d, "username", args[3]);
            say(sender, Json.bool(d, "changed", false)
                    ? who + " is now " + (Json.bool(d, "hidden", false) ? "hidden" : "not hidden") + " and " + (Json.bool(d, "banned", false) ? "banned" : "not banned") + " on the leaderboard."
                    : "Nothing changed: " + who + " was already like that.");
        });
    }

    // ------------------------------------------------------------------ ranks
    void rank(CommandSender sender, String[] args) {
        if (!allowed(sender, "admin-rank")) return;
        String act = args.length < 3 ? "" : args[2].toLowerCase(Locale.ROOT);
        switch (act) {
            case "list" -> call(sender, "rank", new LinkedHashMap<>(Map.of("action", "list")), d -> {
                List<Map<String, Object>> ranks = Json.objects(d, "ranks");
                if (ranks.isEmpty()) { sender.sendMessage(msg.get("rank-none")); return; }
                for (Map<String, Object> r : ranks) sender.sendMessage(msg.line("rank-line", Map.of(
                        "id", Json.str(r, "name", "?"), "display", Json.str(r, "displayName", "?"),
                        "players", String.valueOf(Json.num(r, "holders", 0)))));
            });
            case "create", "update" -> {
                if (args.length < 4) { sender.sendMessage(msg.get("admin-usage")); return; }
                Map<String, Object> b = new LinkedHashMap<>();
                b.put("action", act);
                b.put("name", args[3]);
                if (args.length > 4) b.put("displayName", String.join(" ", Arrays.copyOfRange(args, 4, args.length)));
                call(sender, "rank", b, d -> say(sender, "Rank '" + Json.str(d, "name", args[3]) + "' saved."));
            }
            case "lp" -> {
                // /tokens admin rank lp <id> <luckperms group | none>
                if (args.length != 5) { sender.sendMessage(msg.get("admin-usage")); return; }
                Map<String, Object> b = new LinkedHashMap<>();
                b.put("action", "update"); b.put("name", args[3]); b.put("lpGroup", args[4]);
                call(sender, "rank", b, d -> say(sender, Json.str(d, "lpGroup", "").isEmpty()
                        ? "Rank '" + args[3] + "' is no longer linked to LuckPerms."
                        : "Rank '" + args[3] + "' is linked to LuckPerms group '" + Json.str(d, "lpGroup", "") + "'. Giving the rank runs: lp user <uuid> parent add " + Json.str(d, "lpGroup", "")));
            }
            case "animate" -> {
                // /tokens admin rank animate <id> on|off
                if (args.length != 5 || !(args[4].equalsIgnoreCase("on") || args[4].equalsIgnoreCase("off"))) { sender.sendMessage(msg.get("admin-usage")); return; }
                boolean on = args[4].equalsIgnoreCase("on");
                Map<String, Object> b = new LinkedHashMap<>();
                b.put("action", "update"); b.put("name", args[3]); b.put("animated", on);
                call(sender, "rank", b, d -> say(sender, "Rank '" + args[3] + "' is now " + (on ? "animated" : "not animated") + "."));
            }
            case "priority" -> {
                // /tokens admin rank priority <id> <number>   (higher = shown first when a player has several ranks)
                int n;
                try { n = args.length == 5 ? Integer.parseInt(args[4]) : Integer.MIN_VALUE; } catch (NumberFormatException e) { n = Integer.MIN_VALUE; }
                if (n == Integer.MIN_VALUE) { sender.sendMessage(msg.get("admin-usage")); return; }
                Map<String, Object> b = new LinkedHashMap<>();
                final int prio = n;
                b.put("action", "update"); b.put("name", args[3]); b.put("priority", prio);
                call(sender, "rank", b, d -> say(sender, "Rank '" + args[3] + "' priority is now " + prio + "."));
            }
            case "delete" -> {
                if (args.length != 4) { sender.sendMessage(msg.get("admin-usage")); return; }
                call(sender, "rank", new LinkedHashMap<>(Map.of("action", "delete", "name", args[3])), d -> say(sender, "Rank '" + args[3] + "' deleted."));
            }
            case "setcmd" -> {
                // /tokens admin rank setcmd <id> <grant|revoke> <command...>   (use "none" to clear)
                if (args.length < 6 && !(args.length == 5 && args[4].equalsIgnoreCase("none"))) { sender.sendMessage(msg.get("admin-usage")); return; }
                // args: [0]=admin [1]=rank [2]=setcmd [3]=id [4]=grant|revoke [5..]=command
                String kind = args[4].toLowerCase(Locale.ROOT);
                if (!kind.equals("grant") && !kind.equals("revoke")) { sender.sendMessage(msg.get("admin-usage")); return; }
                List<String> cmds = new ArrayList<>();
                if (args.length >= 6 && !(args.length == 6 && args[5].equalsIgnoreCase("none"))) cmds.add(String.join(" ", Arrays.copyOfRange(args, 5, args.length)));
                Map<String, Object> b = new LinkedHashMap<>();
                b.put("action", "setcmd"); b.put("name", args[3]); b.put("kind", kind); b.put("commands", cmds);
                String k = kind;
                call(sender, "rank", b, d -> say(sender, "Saved the " + k + " command for '" + args[3] + "' (" + cmds.size() + " command). Use {player} for the player's name."));
            }
            case "give", "remove" -> {
                if (args.length != 5) { sender.sendMessage(msg.get("admin-usage")); return; }   // rank give <rank> <player>
                boolean give = act.equals("give");
                Map<String, Object> b = new LinkedHashMap<>();
                b.put("action", act); b.put("name", args[3]); b.put("username", args[4]);
                call(sender, "rank", b, d -> {
                    String who = Json.str(d, "username", args[4]);
                    boolean nothing = give ? Json.bool(d, "already", false) : !Json.bool(d, "had", false);
                    if (nothing) { say(sender, who + (give ? " already has rank " : " does not have rank ") + args[3] + "."); return; }
                    int ran = runCommands(sender, Json.strings(d, "commands"));
                    say(sender, "Rank '" + args[3] + "' " + (give ? "given to " : "removed from ") + who + ". Ran " + ran + " command(s).");
                });
            }
            case "info" -> {
                if (args.length != 4) { sender.sendMessage(msg.get("admin-usage")); return; }
                call(sender, "rank", new LinkedHashMap<>(Map.of("action", "info", "username", args[3])), d -> {
                    List<String> names = new ArrayList<>();
                    for (Object o : Json.objects(d, "ranks")) names.add(String.valueOf(((Map<?, ?>) o).get("name")));
                    say(sender, Json.str(d, "username", args[3]) + " has: " + (names.isEmpty() ? "no ranks" : String.join(", ", names)));
                });
            }
            default -> sender.sendMessage(msg.get("admin-usage"));
        }
    }

    /** Runs the grant/revoke commands on the main thread as console, skipping anything on the blocked list. */
    private int runCommands(CommandSender sender, List<String> cmds) {
        int ran = 0;
        for (String c : cmds) {
            String cmd = c.startsWith("/") ? c.substring(1) : c;
            if (sync.isBlocked(cmd)) { sender.sendMessage(msg.get("rank-skipped", Map.of("command", cmd))); continue; }
            plugin.getLogger().info("Rank command: " + cmd);
            Bukkit.dispatchCommand(Bukkit.getConsoleSender(), cmd);
            ran++;
        }
        return ran;
    }

    List<String> complete(CommandSender sender, String[] args) {
        List<String> out = new ArrayList<>();
        if (args.length == 3 && args[1].equalsIgnoreCase("rank")) out.addAll(List.of("create", "update", "priority", "lp", "animate", "delete", "list", "give", "remove", "setcmd", "info"));
        else if (args.length == 4 && args[1].equalsIgnoreCase("rank") && args[2].equalsIgnoreCase("info")) for (Player p : Bukkit.getOnlinePlayers()) out.add(p.getName());
        else if (args.length == 5 && args[1].equalsIgnoreCase("rank") && (args[2].equalsIgnoreCase("give") || args[2].equalsIgnoreCase("remove"))) for (Player p : Bukkit.getOnlinePlayers()) out.add(p.getName());
        else if (args.length == 5 && args[1].equalsIgnoreCase("rank") && args[2].equalsIgnoreCase("setcmd")) out.addAll(List.of("grant", "revoke"));
        else if (args.length == 5 && args[1].equalsIgnoreCase("rank") && args[2].equalsIgnoreCase("animate")) out.addAll(List.of("on", "off"));
        else if (args.length == 3 && args[1].equalsIgnoreCase("webrank")) out.addAll(List.of("give", "remove", "list"));
        else if (args.length == 4 && args[1].equalsIgnoreCase("webrank") && !args[2].equalsIgnoreCase("list")) for (Player p : Bukkit.getOnlinePlayers()) out.add(p.getName());
        else if (args.length == 5 && args[1].equalsIgnoreCase("webrank") && !args[2].equalsIgnoreCase("list")) out.addAll(webRankNames);
        else if (args.length == 3 && args[1].equalsIgnoreCase("lb")) out.addAll(List.of("hide", "unhide", "ban", "unban"));
        else if (args.length == 4 && args[1].equalsIgnoreCase("lb")) for (Player p : Bukkit.getOnlinePlayers()) out.add(p.getName());
        return out;
    }
}
