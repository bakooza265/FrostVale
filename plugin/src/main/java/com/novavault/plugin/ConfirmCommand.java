package com.novavault.plugin;

import com.novavault.core.ApiClient;
import com.novavault.core.ApiException;
import com.novavault.core.Json;
import com.novavault.core.SyncService;
import org.bukkit.command.Command;
import org.bukkit.command.CommandExecutor;
import org.bukkit.command.CommandSender;
import org.bukkit.entity.Player;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

/** /confirmt <code from the website> : proves ownership of the in-game name (account link or password reset). */
final class ConfirmCommand implements CommandExecutor {
    private final NovaVaultPlugin plugin;
    private final SyncService sync;
    private final Messages msg;

    ConfirmCommand(NovaVaultPlugin plugin, SyncService sync, Messages msg) { this.plugin = plugin; this.sync = sync; this.msg = msg; }

    @Override
    public boolean onCommand(CommandSender sender, Command command, String label, String[] args) {
        if (!(sender instanceof Player p)) { sender.sendMessage(msg.get("players-only")); return true; }
        if (args.length != 1) { p.sendMessage(msg.get("link-usage")); return true; }
        UUID id = p.getUniqueId();
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("mcUuid", id.toString());
        body.put("username", p.getName());
        body.put("onlineMode", plugin.onlineMode());
        body.put("code", args[0].trim());
        sync.api().post("confirm", body).whenComplete((data, err) -> plugin.sync(() -> {
            if (err != null) { fail(p, ApiClient.unwrap(err)); return; }
            if ("RESET_CONFIRMED".equals(Json.str(data, "kind", ""))) p.sendMessage(msg.get("reset-ok"));
            else {
                p.sendMessage(msg.get("link-ok", Map.of("name", Json.str(data, "displayName", p.getName()))));
                try { new Integrations(plugin).onLinked(p); } catch (RuntimeException | LinkageError ex) { plugin.getLogger().warning("integrations: " + ex); }
                String note = Json.str(data, "note", "");
                if (!note.isEmpty()) p.sendMessage(msg.get("error", Map.of("message", note)));
            }
        }));
        return true;
    }

    private void fail(Player p, ApiException e) {
        if (e.status() == 0 || e.status() >= 500) p.sendMessage(msg.get("api-down"));
        else p.sendMessage(msg.get("error", Map.of("message", e.getMessage())));
    }
}
