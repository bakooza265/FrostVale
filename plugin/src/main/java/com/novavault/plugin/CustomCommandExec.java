package com.novavault.plugin;

import com.novavault.core.CustomCommands;
import net.kyori.adventure.text.event.ClickEvent;
import org.bukkit.Bukkit;
import org.bukkit.command.Command;
import org.bukkit.command.CommandExecutor;
import org.bukkit.command.CommandSender;
import org.bukkit.entity.Player;

import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;

/** Runs the actions of one command defined under "custom-commands" in config.yml. */
final class CustomCommandExec implements CommandExecutor {
    private final NovaVaultPlugin plugin;
    private final CustomCommands.Custom def;

    CustomCommandExec(NovaVaultPlugin plugin, CustomCommands.Custom def) { this.plugin = plugin; this.def = def; }

    @Override
    public boolean onCommand(CommandSender sender, Command command, String label, String[] args) {
        Player player = sender instanceof Player p ? p : null;
        if (def.playersOnly() && player == null) { sender.sendMessage(plugin.messages().get("players-only")); return true; }
        Map<String, String> fixed = new LinkedHashMap<>();
        fixed.put("player", sender.getName());
        fixed.put("uuid", player == null ? "" : player.getUniqueId().toString());
        fixed.put("site", plugin.siteUrl());
        for (CustomCommands.Action a : def.actions()) {
            String text = CustomCommands.fill(a.text(), fixed, args);
            switch (a.kind()) {
                case MESSAGE -> sender.sendMessage(Messages.rich(text));
                case URL -> {
                    if (!text.startsWith("https://")) { plugin.getLogger().warning("custom command '" + def.id() + "': url actions must start with https://"); break; }
                    sender.sendMessage(Messages.rich("&e" + text + " &7(click to open)").clickEvent(ClickEvent.openUrl(text)));
                }
                case CONSOLE -> run(text, null);
                case PLAYER -> { if (player == null) sender.sendMessage(plugin.messages().get("players-only")); else run(text, player); }
                case OPEN -> open(sender, player, text.toLowerCase(Locale.ROOT));
            }
        }
        return true;
    }

    private void run(String commandLine, Player as) {
        if (commandLine.isEmpty() || !CustomCommands.allowed(commandLine, plugin.blockedCommands())) {
            plugin.getLogger().warning("custom command '" + def.id() + "': refused to run '" + commandLine + "' (empty, or on rewards.blocked-commands)");
            return;
        }
        Bukkit.dispatchCommand(as == null ? Bukkit.getConsoleSender() : as, commandLine);
    }

    private void open(CommandSender sender, Player player, String what) {
        if (player == null) { sender.sendMessage(plugin.messages().get("players-only")); return; }
        switch (what) {
            case "shop" -> { if (plugin.has(player, "shop")) plugin.openShop(player); else player.sendMessage(plugin.messages().get("no-permission")); }
            case "vote", "votegui" -> plugin.openVote(player);
            default -> plugin.getLogger().warning("custom command '" + def.id() + "': open: " + what + " is unknown (use shop or vote)");
        }
    }
}
