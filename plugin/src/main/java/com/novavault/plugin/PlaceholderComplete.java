package com.novavault.plugin;

import com.destroystokyo.paper.event.server.AsyncTabCompleteEvent;
import com.novavault.core.PlaceholderSuggest;
import org.bukkit.event.EventHandler;
import org.bukkit.event.Listener;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

/** Suggests our placeholders while an admin types "/papi parse me %novavault_". Turn it off with placeholders.autocomplete: false. */
final class PlaceholderComplete implements Listener {
    private final NovaVaultPlugin plugin;

    PlaceholderComplete(NovaVaultPlugin plugin) { this.plugin = plugin; }

    @EventHandler
    public void onTab(AsyncTabCompleteEvent e) {
        if (!e.isCommand() || !Flags.of(plugin.getConfig(), "placeholders.autocomplete", true)) return;
        if (!(e.getSender().hasPermission("placeholderapi.admin") || plugin.has(e.getSender(), "admin"))) return;
        List<String> mine = PlaceholderSuggest.suggest(e.getBuffer(), plugin.placeholderNames(), plugin.getConfig().getInt("placeholders.top-size", 10), plugin.eventIds());
        if (mine.isEmpty()) return;
        Set<String> merged = new LinkedHashSet<>(mine);
        merged.addAll(e.getCompletions());
        e.setCompletions(new ArrayList<>(merged));
    }
}
