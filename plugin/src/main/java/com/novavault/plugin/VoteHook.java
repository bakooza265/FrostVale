package com.novavault.plugin;

import com.novavault.core.SyncService;
import org.bukkit.Bukkit;
import org.bukkit.event.Event;
import org.bukkit.event.EventPriority;
import org.bukkit.event.Listener;

import java.lang.reflect.Method;

/**
 * Listens for votes from NuVotifier / Votifier WITHOUT compiling against them (reflection), so the plugin builds and
 * runs whether or not a vote plugin is installed. Votifier has already verified the vote's signature/token.
 */
final class VoteHook implements Listener {
    private VoteHook() {}

    static boolean register(NovaVaultPlugin plugin, SyncService sync) {
        final Class<? extends Event> eventClass;
        try {
            eventClass = Class.forName("com.vexsoftware.votifier.model.VotifierEvent").asSubclass(Event.class);
        } catch (ClassNotFoundException | LinkageError e) {
            return false;
        }
        Bukkit.getPluginManager().registerEvent(eventClass, new VoteHook(), EventPriority.NORMAL, (listener, event) -> {
            try {
                Object vote = event.getClass().getMethod("getVote").invoke(event);
                String username = text(vote, "getUsername");
                String service = text(vote, "getServiceName");
                if (username.isEmpty() || username.length() > 16 || service.isEmpty()) {
                    plugin.getLogger().warning("Ignored a vote with a missing or invalid name/service.");
                    return;
                }
                sync.submitVote(username, service, text(vote, "getTimeStamp"), text(vote, "getAddress"));
            } catch (ReflectiveOperationException | RuntimeException e) {
                plugin.getLogger().warning("Could not read a vote from Votifier: " + e);
            }
        }, plugin);
        return true;
    }

    private static String text(Object o, String getter) throws ReflectiveOperationException {
        Method m = o.getClass().getMethod(getter);
        Object v = m.invoke(o);
        return v == null ? "" : v.toString().trim();
    }
}
