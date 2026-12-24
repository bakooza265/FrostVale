package com.novavault.bungee;

import com.novavault.core.CommandSettings;
import com.novavault.core.Host;
import com.novavault.core.LegacyText;
import com.novavault.core.SimpleYaml;
import com.novavault.core.ThreadedBridge;
import net.md_5.bungee.api.ChatColor;
import net.md_5.bungee.api.CommandSender;
import net.md_5.bungee.api.chat.BaseComponent;
import net.md_5.bungee.api.chat.TextComponent;
import net.md_5.bungee.api.connection.ProxiedPlayer;
import net.md_5.bungee.api.event.ChatEvent;
import net.md_5.bungee.api.event.PlayerDisconnectEvent;
import net.md_5.bungee.api.event.PostLoginEvent;
import net.md_5.bungee.api.event.ServerSwitchEvent;
import net.md_5.bungee.api.plugin.Command;
import net.md_5.bungee.api.plugin.Listener;
import net.md_5.bungee.api.plugin.Plugin;
import net.md_5.bungee.event.EventHandler;

import java.io.InputStream;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

/** NovaVault for BungeeCord and Waterfall (same jar). Runs on the proxy: counts network-wide playtime and handles /tokens, /confirmt, /redeem. */
public final class NovaVaultBungee extends Plugin implements Listener {
    private Host host;
    private Bridge bridge;

    private final class Bridge extends ThreadedBridge {
        public void log(String level, String message) { switch (level) { case "ERROR" -> getLogger().severe(message); case "WARN" -> getLogger().warning(message); default -> getLogger().info(message); } }
        public void runOnMain(Runnable task) { getProxy().getScheduler().runAsync(NovaVaultBungee.this, task); }   // Bungee has no single main thread
        public boolean runConsole(String command) { return getProxy().getPluginManager().dispatchCommand(getProxy().getConsole(), command); }
        public Set<UUID> onlineUuids() { return getProxy().getPlayers().stream().map(ProxiedPlayer::getUniqueId).collect(Collectors.toSet()); }
        public int maxPlayers() { try { return getProxy().getConfig().getListeners().iterator().next().getMaxPlayers(); } catch (RuntimeException e) { return 0; } }
        public String serverVersion() { return getProxy().getName() + " " + getProxy().getVersion(); }
        public boolean onlineMode() { return getProxy().getConfig().isOnlineMode(); }
        public void tell(UUID id, String text) { ProxiedPlayer p = getProxy().getPlayer(id); if (p != null) p.sendMessage(components(text)); }
    }

    static BaseComponent[] components(String legacy) {
        java.util.List<BaseComponent> out = new java.util.ArrayList<>();
        for (LegacyText.Piece p : LegacyText.parse(legacy)) {
            TextComponent c = new TextComponent(p.text());
            if (p.color() != null) c.setColor(ChatColor.of(p.color()));
            c.setBold(p.bold() ? Boolean.TRUE : null); c.setItalic(p.italic() ? Boolean.TRUE : null);
            c.setUnderlined(p.underlined() ? Boolean.TRUE : null); c.setStrikethrough(p.strike() ? Boolean.TRUE : null);
            out.add(c);
        }
        return out.toArray(new BaseComponent[0]);
    }

    @Override
    public void onEnable() {
        try (InputStream def = getResourceAsStream("config.yml")) {
            SimpleYaml cfg = ThreadedBridge.loadConfig(getDataFolder().toPath(), def);
            bridge = new Bridge();
            host = new Host(bridge, cfg, getDataFolder().toPath(), getDescription().getVersion(), "bungee");
            if (host.ready()) host.start();
            for (CommandSettings.Spec spec : host.commands().commands.values()) {
                if (!spec.enabled()) continue;
                getProxy().getPluginManager().registerCommand(this, new Command(spec.name(), null, spec.aliases().toArray(new String[0])) {
                    @Override public void execute(CommandSender s, String[] args) {
                        host.run(new Host.Sender() {
                            public String name() { return s.getName(); }
                            public UUID uuid() { return s instanceof ProxiedPlayer p ? p.getUniqueId() : null; }
                            public boolean has(String node) { return node.isEmpty() || s.hasPermission(node); }
                            public void tell(String text) { s.sendMessage(components(text)); }
                        }, spec.id(), args);
                    }
                });
            }
            getProxy().getPluginManager().registerListener(this, this);
        } catch (Exception ex) { getLogger().severe("NovaVault could not start: " + ex); }
    }

    @Override
    public void onDisable() { if (host != null) host.close(); if (bridge != null) bridge.shutdown(); }

    @EventHandler
    public void onLogin(PostLoginEvent e) {
        if (host == null || !host.ready()) return;
        ProxiedPlayer p = e.getPlayer();
        host.playerJoined(p.getUniqueId(), p.getName(), textures(p));
    }

    /** BungeeCord keeps the login profile in an internal class; read it by reflection and just skip the skin when it is not there. */
    private static String textures(ProxiedPlayer p) {
        try {
            Object profile = p.getPendingConnection().getClass().getMethod("getLoginProfile").invoke(p.getPendingConnection());
            if (profile == null) return null;
            Object[] props = (Object[]) profile.getClass().getMethod("getProperties").invoke(profile);
            for (Object prop : props) if ("textures".equals(prop.getClass().getMethod("getName").invoke(prop))) return (String) prop.getClass().getMethod("getValue").invoke(prop);
        } catch (ReflectiveOperationException | RuntimeException ignored) { /* no skin data: the website falls back to the player's UUID */ }
        return null;
    }

    /** A player reached (or switched to) a backend server: lets earning.excluded-servers take effect. */
    @EventHandler public void onServer(ServerSwitchEvent e) { if (host != null && e.getPlayer().getServer() != null) host.serverChanged(e.getPlayer().getUniqueId(), e.getPlayer().getServer().getInfo().getName()); }
    @EventHandler public void onQuit(PlayerDisconnectEvent e) { if (host != null) host.playerLeft(e.getPlayer().getUniqueId()); }
    @EventHandler public void onChat(ChatEvent e) { if (host != null && e.getSender() instanceof ProxiedPlayer p) host.activity(p.getUniqueId()); }
}
