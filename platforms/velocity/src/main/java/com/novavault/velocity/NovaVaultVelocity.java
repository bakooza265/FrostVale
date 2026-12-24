package com.novavault.velocity;

import com.google.inject.Inject;
import com.novavault.core.CommandSettings;
import com.novavault.core.Host;
import com.novavault.core.LegacyText;
import com.novavault.core.SimpleYaml;
import com.novavault.core.ThreadedBridge;
import com.velocitypowered.api.command.CommandSource;
import com.velocitypowered.api.command.SimpleCommand;
import com.velocitypowered.api.event.Subscribe;
import com.velocitypowered.api.event.command.CommandExecuteEvent;
import com.velocitypowered.api.event.connection.DisconnectEvent;
import com.velocitypowered.api.event.connection.PostLoginEvent;
import com.velocitypowered.api.event.player.ServerConnectedEvent;
import com.velocitypowered.api.event.player.PlayerChatEvent;
import com.velocitypowered.api.event.proxy.ProxyInitializeEvent;
import com.velocitypowered.api.event.proxy.ProxyShutdownEvent;
import com.velocitypowered.api.plugin.Plugin;
import com.velocitypowered.api.plugin.annotation.DataDirectory;
import com.velocitypowered.api.proxy.Player;
import com.velocitypowered.api.proxy.ProxyServer;
import com.velocitypowered.api.util.GameProfile;
import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.format.TextColor;
import net.kyori.adventure.text.format.TextDecoration;
import org.slf4j.Logger;

import java.io.InputStream;
import java.nio.file.Path;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.TimeUnit;
import java.util.stream.Collectors;

/** NovaVault for Velocity. Runs on the proxy: counts network-wide playtime and handles /tokens, /confirmt, /redeem. */
@Plugin(id = "novavault", name = "NovaVault", version = "6.41.0", authors = {"Realtotim"}, description = "Earn tokens by playing, spend them on the website.", dependencies = {@com.velocitypowered.api.plugin.Dependency(id = "skinsrestorer", optional = true), @com.velocitypowered.api.plugin.Dependency(id = "luckperms", optional = true)})
public final class NovaVaultVelocity {
    private final ProxyServer proxy;
    private final Logger logger;
    private final Path dir;
    private Host host;
    private Bridge bridge;

    @Inject
    public NovaVaultVelocity(ProxyServer proxy, Logger logger, @DataDirectory Path dir) { this.proxy = proxy; this.logger = logger; this.dir = dir; }

    private final class Bridge extends ThreadedBridge {
        public void log(String level, String message) { switch (level) { case "ERROR" -> logger.error(message); case "WARN" -> logger.warn(message); default -> logger.info(message); } }
        public void runOnMain(Runnable task) { proxy.getScheduler().buildTask(NovaVaultVelocity.this, task).schedule(); }
        public boolean runConsole(String command) {
            try { return proxy.getCommandManager().executeAsync(proxy.getConsoleCommandSource(), command).get(10, TimeUnit.SECONDS); }
            catch (Exception e) { return false; }
        }
        public Set<UUID> onlineUuids() { return proxy.getAllPlayers().stream().map(Player::getUniqueId).collect(Collectors.toSet()); }
        public int maxPlayers() { return proxy.getConfiguration().getShowMaxPlayers(); }
        public String serverVersion() { return "Velocity " + proxy.getVersion().getVersion(); }
        public boolean onlineMode() { return proxy.getConfiguration().isOnlineMode(); }
        public void tell(UUID id, String text) { proxy.getPlayer(id).ifPresent(p -> p.sendMessage(component(text))); }
    }

    static Component component(String legacy) {
        Component out = Component.empty();
        for (LegacyText.Piece p : LegacyText.parse(legacy)) {
            Component c = Component.text(p.text());
            if (p.color() != null) c = c.color(TextColor.fromHexString(p.color()));
            if (p.bold()) c = c.decorate(TextDecoration.BOLD);
            if (p.italic()) c = c.decorate(TextDecoration.ITALIC);
            if (p.underlined()) c = c.decorate(TextDecoration.UNDERLINED);
            if (p.strike()) c = c.decorate(TextDecoration.STRIKETHROUGH);
            out = out.append(c);
        }
        return out;
    }

    @Subscribe
    public void onInit(ProxyInitializeEvent e) {
        try (InputStream def = getClass().getResourceAsStream("/config.yml")) {
            SimpleYaml cfg = ThreadedBridge.loadConfig(dir, def);
            bridge = new Bridge();
            host = new Host(bridge, cfg, dir, "6.41.0", "velocity");
            if (host.ready()) host.start();
            registerCommands();
        } catch (Exception ex) { logger.error("NovaVault could not start: " + ex); }
    }

    private void registerCommands() {
        for (CommandSettings.Spec spec : host.commands().commands.values()) {
            if (!spec.enabled()) continue;
            var meta = proxy.getCommandManager().metaBuilder(spec.name()).aliases(spec.aliases().toArray(new String[0])).plugin(this).build();
            proxy.getCommandManager().register(meta, (SimpleCommand) inv -> {
                CommandSource src = inv.source();
                host.run(new Host.Sender() {
                    public String name() { return src instanceof Player p ? p.getUsername() : "Console"; }
                    public UUID uuid() { return src instanceof Player p ? p.getUniqueId() : null; }
                    public boolean has(String node) { return node.isEmpty() || src.hasPermission(node); }
                    public void tell(String text) { src.sendMessage(component(text)); }
                }, spec.id(), inv.arguments());
            });
        }
    }

    @Subscribe
    public void onLogin(PostLoginEvent e) {
        if (host == null || !host.ready()) return;
        Player p = e.getPlayer();
        String textures = null;
        for (GameProfile.Property prop : p.getGameProfile().getProperties()) if (prop.getName().equals("textures")) textures = prop.getValue();
        host.playerJoined(p.getUniqueId(), p.getUsername(), textures);
    }

    /** A player reached (or switched to) a backend server: lets earning.excluded-servers take effect. */
    @Subscribe public void onServer(ServerConnectedEvent e) { if (host != null) host.serverChanged(e.getPlayer().getUniqueId(), e.getServer().getServerInfo().getName()); }
    @Subscribe public void onQuit(DisconnectEvent e) { if (host != null) host.playerLeft(e.getPlayer().getUniqueId()); }
    @Subscribe public void onChat(PlayerChatEvent e) { if (host != null) host.activity(e.getPlayer().getUniqueId()); }
    @Subscribe public void onCommand(CommandExecuteEvent e) { if (host != null && e.getCommandSource() instanceof Player p) host.activity(p.getUniqueId()); }

    @Subscribe
    public void onShutdown(ProxyShutdownEvent e) { if (host != null) host.close(); if (bridge != null) bridge.shutdown(); }
}
