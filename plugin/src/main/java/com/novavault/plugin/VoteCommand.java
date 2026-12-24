package com.novavault.plugin;

import com.novavault.core.ApiClient;
import com.novavault.core.ApiException;
import com.novavault.core.Json;
import com.novavault.core.SyncService;
import net.kyori.adventure.text.event.ClickEvent;
import org.bukkit.command.Command;
import org.bukkit.command.CommandExecutor;
import org.bukkit.command.CommandSender;
import org.bukkit.command.TabCompleter;
import org.bukkit.entity.Player;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.function.Consumer;

/**
 * /vote (same as /vote link), /votelink, /votegui (also /vote gui). Shows the vote links the website admin set up.
 * The reward itself arrives through Votifier.
 */
final class VoteCommand implements CommandExecutor, TabCompleter {
    private final NovaVaultPlugin plugin;
    private final SyncService sync;
    private final Messages msg;
    private final VoteGui gui;

    VoteCommand(NovaVaultPlugin plugin, SyncService sync, Messages msg, VoteGui gui) {
        this.plugin = plugin; this.sync = sync; this.msg = msg; this.gui = gui;
    }

    @Override
    public boolean onCommand(CommandSender sender, Command command, String label, String[] args) {
        if (!plugin.has(sender, "vote")) { sender.sendMessage(msg.get("no-permission")); return true; }
        String name = CommandRegistry.idOf(command);
        String mode = name.equals("votegui") ? "gui" : name.equals("votelink") ? "link"
                : args.length > 0 ? args[0].toLowerCase(Locale.ROOT) : "link";
        show(sender, mode);
        return true;
    }

    /** mode: "gui" opens the menu, anything else lists the links. */
    void show(CommandSender sender, String mode) {
        if (mode.equals("gui")) {   // in website-only mode the answer is a single link, so the window is skipped (see below)
            if (!(sender instanceof Player p)) { sender.sendMessage(msg.get("players-only")); return; }
            fetch(sender, (d) -> { if (websiteOnly(d)) sendLinks(sender, d); else gui.open(p, d); });
        } else {
            fetch(sender, (d) -> sendLinks(sender, d));
        }
    }

    private void fetch(CommandSender sender, Consumer<Map<String, Object>> then) {
        sync.api().post("vote/info", new LinkedHashMap<>()).whenComplete((d, err) -> plugin.sync(() -> {
            if (err != null) {
                ApiException e = ApiClient.unwrap(err);
                sender.sendMessage(msg.get(e.status() == 0 || e.status() >= 500 ? "api-down" : "error", Map.of("message", e.getMessage())));
                return;
            }
            if (!websiteOnly(d) && Json.objects(d, "sites").isEmpty()) { sender.sendMessage(msg.get("vote-none")); return; }
            then.accept(d);
        }));
    }

    /** The website says votes only count when pressed on the website itself. */
    private static boolean websiteOnly(Map<String, Object> d) { return "website".equals(Json.str(d, "mode", "external")); }

    private void sendLinks(CommandSender sender, Map<String, Object> d) {
        if (websiteOnly(d)) {
            String base = plugin.siteUrl().replaceAll("/+$", "");
            String url = base + "/vote";
            if (!url.startsWith("https://") && !url.startsWith("http://")) { sender.sendMessage(msg.get("vote-none")); return; }
            sender.sendMessage(msg.line("vote-website", Map.of("tokens", String.valueOf(Json.num(d, "tokens", 0)),
                    "hours", String.valueOf(Json.num(d, "cooldownHours", 24)), "url", url)).clickEvent(ClickEvent.openUrl(url)));
            return;
        }
        sender.sendMessage(msg.get("vote-header", Map.of("tokens", String.valueOf(Json.num(d, "tokens", 0)),
                "hours", String.valueOf(Json.num(d, "cooldownHours", 24)))));
        for (Map<String, Object> s : Json.objects(d, "sites")) {
            String url = Json.str(s, "url", "");
            if (!url.startsWith("https://")) continue;   // the website only stores https links; be strict here too
            sender.sendMessage(msg.line("vote-link", Map.of("site", Json.str(s, "serviceName", "?"))).clickEvent(ClickEvent.openUrl(url)));
        }
    }

    @Override
    public List<String> onTabComplete(CommandSender sender, Command command, String alias, String[] args) {
        if (CommandRegistry.idOf(command).equals("vote") && args.length == 1) {
            return List.of("link", "gui").stream().filter(s -> s.startsWith(args[0].toLowerCase(Locale.ROOT))).toList();
        }
        return List.of();
    }
}
