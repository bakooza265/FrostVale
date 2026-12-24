package com.novavault.plugin;

import me.clip.placeholderapi.PlaceholderAPI;
import org.bukkit.entity.Player;

/** Reads another plugin's AFK placeholder. Kept in its own class so the plugin still loads when PlaceholderAPI is missing. */
final class AfkPlaceholder {
    private final String placeholder;
    private final java.util.Set<String> yes;

    AfkPlaceholder(String placeholder, java.util.List<String> yesValues) {
        this.placeholder = placeholder;
        this.yes = new java.util.HashSet<>();
        for (String v : yesValues) this.yes.add(v.trim().toLowerCase(java.util.Locale.ROOT));
    }

    /** Raw answer of any placeholder for one player (main thread only). Used by /tokens admin afk. */
    static String raw(Player p, String placeholder) {
        String out = PlaceholderAPI.setPlaceholders(p, placeholder);
        return out == null ? "" : out;
    }

    /** Main thread only (PlaceholderAPI expansions are not guaranteed thread-safe). */
    boolean isAfk(Player p) {
        String out = PlaceholderAPI.setPlaceholders(p, placeholder);
        if (out == null) return false;
        out = org.bukkit.ChatColor.stripColor(out);   // some plugins colour their answer
        return out != null && yes.contains(out.trim().toLowerCase(java.util.Locale.ROOT));
    }
}
