package com.novavault.plugin;

import com.novavault.core.Extras;
import com.novavault.core.LegacyText;
import com.novavault.core.SyncService;
import org.bukkit.command.Command;
import org.bukkit.command.CommandExecutor;
import org.bukkit.command.CommandSender;
import org.bukkit.entity.Player;

import java.util.Map;

/**
 * /daily and /tokens pay for the Paper plugin. The real work is in {@link Extras}, which only exists in the full build:
 * in the lite build {@code extras} is null and this class is simply never created.
 */
final class ExtrasCommands implements CommandExecutor {
    private final NovaVaultPlugin plugin;
    private final Extras extras;
    private final Extras.Env env;
    private final Messages msg;

    ExtrasCommands(NovaVaultPlugin plugin, SyncService sync, Messages msg, Extras extras) {
        this.plugin = plugin; this.extras = extras; this.msg = msg;
        this.env = new Extras.Env() {
            @Override public com.novavault.core.ApiClient api() { return sync.api(); }
            @Override public String message(String key, String fallback, Map<String, String> vars) {
                return LegacyText.fill(plugin.getConfig().getString("messages." + key, fallback), vars);
            }
        };
    }

    private void show(Player p, String legacy) { plugin.sync(() -> p.sendMessage(Messages.rich(legacy))); }

    /** /daily */
    @Override public boolean onCommand(CommandSender sender, Command command, String label, String[] args) {
        if (!(sender instanceof Player p)) { sender.sendMessage(msg.get("players-only")); return true; }
        extras.daily(env, p.getUniqueId(), text -> show(p, text));
        return true;
    }

    /** /tokens pay <player> <amount>; args are what follows "pay". */
    void pay(CommandSender sender, String[] args) {
        if (!(sender instanceof Player p)) { sender.sendMessage(msg.get("players-only")); return; }
        if (!plugin.has(p, "pay")) { sender.sendMessage(msg.get("no-permission")); return; }
        extras.pay(env, p.getUniqueId(), args, text -> show(p, text));
    }
}
