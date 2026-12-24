package com.novavault.mc;

import com.mojang.brigadier.CommandDispatcher;
import com.mojang.brigadier.arguments.StringArgumentType;
import com.mojang.brigadier.builder.LiteralArgumentBuilder;
import com.novavault.core.CommandSettings;
import com.novavault.core.Host;
import com.novavault.core.SimpleYaml;
import com.novavault.core.ThreadedBridge;
import net.minecraft.commands.CommandSourceStack;
import net.minecraft.commands.Commands;
import net.minecraft.network.chat.Component;
import net.minecraft.server.MinecraftServer;
import net.minecraft.server.level.ServerPlayer;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.io.InputStream;
import java.nio.file.Path;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * Everything NovaVault needs from Minecraft itself, shared by the Fabric, Forge and NeoForge versions (they only differ in how
 * they hear about events). Written against the official (Mojang) names. If a new Minecraft version renames something, the fix
 * is in this one file: every call into the game is here.
 */
public final class McModCore {
    private static final Logger LOG = LoggerFactory.getLogger("NovaVault");
    private static volatile MinecraftServer server;
    private static Host host;
    private static Bridge bridge;

    private McModCore() { }

    private static final class Bridge extends ThreadedBridge {
        public void log(String level, String message) { switch (level) { case "ERROR" -> LOG.error(message); case "WARN" -> LOG.warn(message); default -> LOG.info(message); } }
        public void runOnMain(Runnable task) { MinecraftServer s = server; if (s != null) s.execute(task); else task.run(); }
        public boolean runConsole(String command) {
            MinecraftServer s = server;
            if (s == null) return false;
            s.getCommands().performPrefixedCommand(s.createCommandSourceStack(), command);
            return true;
        }
        public Set<UUID> onlineUuids() { MinecraftServer s = server; return s == null ? Set.of() : s.getPlayerList().getPlayers().stream().map(ServerPlayer::getUUID).collect(Collectors.toSet()); }
        public int maxPlayers() { MinecraftServer s = server; return s == null ? 0 : s.getMaxPlayers(); }
        public String serverVersion() { MinecraftServer s = server; return s == null ? "?" : s.getServerVersion(); }
        public boolean onlineMode() { MinecraftServer s = server; return s != null && s.usesAuthentication(); }
        public void tell(UUID id, String text) {
            MinecraftServer s = server;
            if (s == null) return;
            ServerPlayer p = s.getPlayerList().getPlayer(id);
            if (p != null) p.sendSystemMessage(Component.literal(toSection(text)));
        }
    }

    /** Reads (and, the first time, writes) config.yml and prepares the host. Call once while the mod loads. */
    public static void init(Path configDir, InputStream packagedConfig, String version, String kind) {
        try {
            SimpleYaml cfg = ThreadedBridge.loadConfig(configDir, packagedConfig);
            bridge = new Bridge();
            host = new Host(bridge, cfg, configDir, version, kind);
        } catch (Exception e) { LOG.error("NovaVault could not start: " + e); }
    }

    public static void serverStarting(MinecraftServer s) { server = s; }
    public static void serverStarted() { if (host != null && host.ready()) host.start(); }
    public static void serverStopping() { if (host != null) host.close(); if (bridge != null) bridge.shutdown(); server = null; }

    public static void joined(ServerPlayer p) { if (host != null && host.ready()) host.playerJoined(p.getUUID(), p.getName().getString(), null); }
    public static void left(ServerPlayer p) { if (host != null) host.playerLeft(p.getUUID()); }
    public static void activity(ServerPlayer p) { if (host != null) host.activity(p.getUUID()); }

    /** Registers /tokens, /redeem, /confirmt, /vote... with the names, aliases and cooldowns from config.yml. */
    public static void registerCommands(CommandDispatcher<CommandSourceStack> dispatcher) {
        if (host == null) return;
        for (CommandSettings.Spec spec : host.commands().commands.values()) {
            if (!spec.enabled()) continue;
            java.util.List<String> names = new java.util.ArrayList<>();
            names.add(spec.name()); names.addAll(spec.aliases());
            for (String n : names) {
                LiteralArgumentBuilder<CommandSourceStack> root = Commands.literal(n)
                        .executes(ctx -> run(ctx.getSource(), spec.id(), ""))
                        .then(Commands.argument("args", StringArgumentType.greedyString()).executes(ctx -> run(ctx.getSource(), spec.id(), StringArgumentType.getString(ctx, "args"))));
                dispatcher.register(root);
            }
        }
    }

    private static int run(CommandSourceStack src, String id, String rawArgs) {
        ServerPlayer player = src.getPlayer();   // null when the console (or a command block) runs it
        String[] args = rawArgs.isBlank() ? new String[0] : rawArgs.trim().split("\\s+");
        host.run(new Host.Sender() {
            public String name() { return player != null ? player.getName().getString() : "Console"; }
            public UUID uuid() { return player != null ? player.getUUID() : null; }
            public boolean has(String node) { return host.allows(node, name(), player == null); }
            public void tell(String text) { src.sendSuccess(() -> Component.literal(ThreadedBridge.toSection(text)), false); }
        }, id, args);
        return 1;
    }
}
