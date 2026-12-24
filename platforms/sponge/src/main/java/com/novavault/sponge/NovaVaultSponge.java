package com.novavault.sponge;

import com.google.inject.Inject;
import com.novavault.core.CommandSettings;
import com.novavault.core.Host;
import com.novavault.core.SimpleYaml;
import com.novavault.core.ThreadedBridge;
import net.kyori.adventure.text.Component;
import org.apache.logging.log4j.Logger;
import org.spongepowered.api.Server;
import org.spongepowered.api.Sponge;
import org.spongepowered.api.command.Command;
import org.spongepowered.api.command.CommandResult;
import org.spongepowered.api.command.parameter.CommandContext;
import org.spongepowered.api.command.parameter.Parameter;
import org.spongepowered.api.config.ConfigDir;
import org.spongepowered.api.entity.living.player.server.ServerPlayer;
import org.spongepowered.api.event.Listener;
import org.spongepowered.api.event.lifecycle.RegisterCommandEvent;
import org.spongepowered.api.event.lifecycle.StartedEngineEvent;
import org.spongepowered.api.event.lifecycle.StoppingEngineEvent;
import org.spongepowered.api.event.network.ServerSideConnectionEvent;
import org.spongepowered.api.event.message.PlayerChatEvent;
import org.spongepowered.plugin.PluginContainer;
import org.spongepowered.plugin.builtin.jvm.Plugin;

import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

/** NovaVault for Sponge (API 8 and newer). */
@Plugin("novavault")
public final class NovaVaultSponge {
    private final Logger logger;
    private final Path configDir;
    private Host host;
    private Bridge bridge;

    private final class Bridge extends ThreadedBridge {
        public void log(String level, String message) { switch (level) { case "ERROR" -> logger.error(message); case "WARN" -> logger.warn(message); default -> logger.info(message); } }
        public void runOnMain(Runnable task) { if (Sponge.isServerAvailable()) Sponge.server().scheduler().executor(Sponge.pluginManager().plugin("novavault").orElseThrow()).execute(task); else task.run(); }
        public boolean runConsole(String command) {
            if (!Sponge.isServerAvailable()) return false;
            try { Sponge.server().commandManager().process(Sponge.systemSubject(), command); return true; } catch (Exception e) { return false; }
        }
        public Set<UUID> onlineUuids() { return Sponge.isServerAvailable() ? Sponge.server().onlinePlayers().stream().map(ServerPlayer::uniqueId).collect(Collectors.toSet()) : Set.of(); }
        public int maxPlayers() { return Sponge.isServerAvailable() ? Sponge.server().maxPlayers() : 0; }
        public String serverVersion() { return Sponge.platform().minecraftVersion().name(); }
        public boolean onlineMode() { return Sponge.isServerAvailable() && Sponge.server().isOnlineModeEnabled(); }
        public void tell(UUID id, String text) {
            if (!Sponge.isServerAvailable()) return;
            Sponge.server().player(id).ifPresent(p -> p.sendMessage(Component.text(ThreadedBridge.toSection(text))));
        }
    }

    @Inject
    public NovaVaultSponge(Logger logger, @ConfigDir(sharedRoot = false) Path configDir) {
        this.logger = logger;
        this.configDir = configDir;
        try {
            SimpleYaml cfg = ThreadedBridge.loadConfig(configDir, getClass().getResourceAsStream("/config.yml"));
            bridge = new Bridge();
            host = new Host(bridge, cfg, configDir, "6.41.0", "sponge");
        } catch (Exception e) { logger.error("NovaVault could not start: " + e); }
    }

    @Listener public void started(StartedEngineEvent<Server> e) { if (host != null && host.ready()) host.start(); }
    @Listener public void stopping(StoppingEngineEvent<Server> e) { if (host != null) host.close(); if (bridge != null) bridge.shutdown(); }
    @Listener public void join(ServerSideConnectionEvent.Join e) { if (host != null && host.ready()) host.playerJoined(e.player().uniqueId(), e.player().name(), null); }
    @Listener public void leave(ServerSideConnectionEvent.Disconnect e) { if (host != null) e.profile().ifPresent(p -> host.playerLeft(p.uuid())); }
    @Listener public void chat(PlayerChatEvent e) { if (host != null) e.cause().first(ServerPlayer.class).ifPresent(p -> host.activity(p.uniqueId())); }

    @Listener
    public void commands(RegisterCommandEvent<Command.Raw> event, PluginContainer container) {
        if (host == null) return;
        for (CommandSettings.Spec spec : host.commands().commands.values()) {
            if (!spec.enabled()) continue;
            List<String> names = new ArrayList<>();
            names.add(spec.name()); names.addAll(spec.aliases());
            Command.Raw raw = new Command.Raw() {
                public CommandResult process(org.spongepowered.api.command.CommandCause cause, org.spongepowered.api.command.parameter.ArgumentReader.Mutable args) {
                    String rest = args.remaining().trim();
                    ServerPlayer player = cause.first(ServerPlayer.class).orElse(null);
                    host.run(new Host.Sender() {
                        public String name() { return player != null ? player.name() : "Console"; }
                        public UUID uuid() { return player != null ? player.uniqueId() : null; }
                        public boolean has(String node) { return host.allows(node, name(), player == null); }
                        public void tell(String text) { cause.sendMessage(Component.text(ThreadedBridge.toSection(text))); }
                    }, spec.id(), rest.isEmpty() ? new String[0] : rest.split("\\s+"));
                    return CommandResult.success();
                }
                public List<org.spongepowered.api.command.CommandCompletion> complete(org.spongepowered.api.command.CommandCause c, org.spongepowered.api.command.parameter.ArgumentReader.Mutable a) { return List.of(); }
                public boolean canExecute(org.spongepowered.api.command.CommandCause c) { return true; }
                public java.util.Optional<Component> shortDescription(org.spongepowered.api.command.CommandCause c) { return java.util.Optional.of(Component.text(spec.description() == null ? "" : spec.description())); }
                public java.util.Optional<Component> extendedDescription(org.spongepowered.api.command.CommandCause c) { return java.util.Optional.empty(); }
                public Component usage(org.spongepowered.api.command.CommandCause c) { return Component.text("/" + spec.name()); }
            };
            event.register(container, raw, names.get(0), names.subList(1, names.size()).toArray(new String[0]));
        }
    }
}
