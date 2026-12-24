package com.novavault.plugin;

import com.novavault.core.CommandSettings;
import com.novavault.core.CustomCommands;
import org.bukkit.Bukkit;
import org.bukkit.command.Command;
import org.bukkit.command.CommandExecutor;
import org.bukkit.command.CommandMap;
import org.bukkit.command.CommandSender;
import org.bukkit.command.TabCompleter;
import org.bukkit.entity.Player;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Registers the commands from config.yml (names, aliases, permissions, cooldowns, custom commands) with the server at
 * runtime, so nothing about them is fixed in plugin.yml. Runs again on /tokens admin reload.
 */
final class CommandRegistry {
    /** A command we registered. {@link #id()} is the built-in meaning ("tokens", "vote", "votegui"...) whatever the typed name is. */
    static final class Dyn extends Command {
        private final String id;
        private final String permission;
        private final int cooldownSeconds;
        private final CommandExecutor exec;
        private final TabCompleter tab;
        private final NovaVaultPlugin plugin;
        private final Map<UUID, Long> last = new ConcurrentHashMap<>();

        Dyn(NovaVaultPlugin plugin, String id, String name, List<String> aliases, String description, String permission, int cooldownSeconds, CommandExecutor exec, TabCompleter tab) {
            super(name, description == null ? "" : description, "/" + name, aliases);
            this.plugin = plugin; this.id = id; this.permission = permission == null ? "" : permission; this.cooldownSeconds = cooldownSeconds; this.exec = exec; this.tab = tab;
        }

        String id() { return id; }

        @Override public boolean execute(CommandSender sender, String label, String[] args) {
            if (!permission.isEmpty() && !sender.hasPermission(permission)) { sender.sendMessage(plugin.messages().get("no-permission")); return true; }
            if (cooldownSeconds > 0 && sender instanceof Player p) {
                long now = System.currentTimeMillis();
                Long prev = last.get(p.getUniqueId());
                if (prev != null && now - prev < cooldownSeconds * 1000L) {
                    sender.sendMessage(plugin.messages().get("cooldown", Map.of("seconds", String.valueOf((cooldownSeconds * 1000L - (now - prev) + 999) / 1000))));
                    return true;
                }
                last.put(p.getUniqueId(), now);
            }
            try { return exec.onCommand(sender, this, label, args); }
            catch (RuntimeException e) { plugin.getLogger().warning("Command /" + label + " failed: " + e); sender.sendMessage(plugin.messages().get("error", Map.of("message", "Something went wrong"))); return true; }
        }

        @Override public List<String> tabComplete(CommandSender sender, String alias, String[] args) {
            if (tab == null) return List.of();
            if (!permission.isEmpty() && !sender.hasPermission(permission)) return List.of();
            List<String> r = tab.onTabComplete(sender, this, alias, args);
            return r == null ? List.of() : r;
        }
    }

    /** The built-in meaning of a command, even when the player typed a renamed word. */
    static String idOf(Command c) { return c instanceof Dyn d ? d.id() : c.getName().toLowerCase(Locale.ROOT); }

    private final NovaVaultPlugin plugin;
    private final List<Command> registered = new ArrayList<>();

    CommandRegistry(NovaVaultPlugin plugin) { this.plugin = plugin; }

    private CommandMap map() {
        try { CommandMap m = Bukkit.getCommandMap(); if (m != null) return m; } catch (NoSuchMethodError | RuntimeException ignored) { /* older server: try below */ }
        try { return (CommandMap) Bukkit.getServer().getClass().getMethod("getCommandMap").invoke(Bukkit.getServer()); }
        catch (ReflectiveOperationException | RuntimeException e) { return null; }
    }

    /** Takes back everything registered earlier (used before registering again and when the plugin stops). */
    void clear() {
        CommandMap m = map();
        if (m != null) for (Command c : registered) { try { c.unregister(m); } catch (RuntimeException ignored) { } }
        registered.clear();
        refreshPlayers();
    }

    /** Registers one built-in command from its config entry. */
    boolean add(CommandSettings.Spec spec, CommandExecutor exec, TabCompleter tab) {
        if (!spec.enabled()) return false;
        return put(new Dyn(plugin, spec.id(), spec.name(), spec.aliases(), spec.description(), spec.permission(), spec.cooldownSeconds(), exec, tab));
    }

    /** Registers a command the owner invented in config.yml. */
    boolean addCustom(CustomCommands.Custom c, CommandExecutor exec) {
        return put(new Dyn(plugin, "custom:" + c.id(), c.name(), c.aliases(), "", c.permission(), c.cooldownSeconds(), exec, null));
    }

    private boolean put(Dyn d) {
        CommandMap m = map();
        if (m == null) { plugin.getLogger().severe("Could not reach the server's command list, so /" + d.getName() + " was not registered."); return false; }
        boolean ok = m.register("novavault", d);
        registered.add(d);
        return ok;
    }

    /** Players' clients cache the command list; ask them to refresh it (Paper). Ignored where the call does not exist. */
    void refreshPlayers() {
        try { for (Player p : Bukkit.getOnlinePlayers()) p.updateCommands(); }
        catch (NoSuchMethodError | RuntimeException ignored) { /* the new names still work, completion just updates on the next join */ }
    }
}
