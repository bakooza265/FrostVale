package com.novavault.plugin;

import me.clip.placeholderapi.PlaceholderAPI;
import org.bukkit.Bukkit;
import org.bukkit.entity.Player;

import java.util.List;

/** Runs the console commands from config.yml "integrations.on-link" (LuckPerms, TAB, anything) when a player links. */
final class Integrations {
    private final NovaVaultPlugin plugin;
    Integrations(NovaVaultPlugin plugin) { this.plugin = plugin; }

    /** Must run on the main thread. {player} {uuid} are replaced; PlaceholderAPI placeholders too when it is installed. */
    void onLinked(Player p) {
        if (!plugin.getConfig().getBoolean("integrations.enabled", true)) return;
        List<String> cmds = plugin.getConfig().getStringList("integrations.on-link");
        boolean papi = Bukkit.getPluginManager().isPluginEnabled("PlaceholderAPI");
        for (String raw : cmds) {
            String c = raw.trim();
            if (c.startsWith("/")) c = c.substring(1);
            if (c.isEmpty()) continue;
            c = c.replace("{player}", p.getName()).replace("{uuid}", p.getUniqueId().toString());
            if (papi) c = parse(p, c);
            try {
                if (!Bukkit.dispatchCommand(Bukkit.getConsoleSender(), c))
                    plugin.getLogger().warning("integrations.on-link: the server did not accept: " + c);
            } catch (RuntimeException e) {
                plugin.getLogger().warning("integrations.on-link failed for '" + c + "': " + e.getMessage());
            }
        }
    }

    static String parse(Player p, String c) { return PlaceholderAPI.setPlaceholders(p, c); }
}
