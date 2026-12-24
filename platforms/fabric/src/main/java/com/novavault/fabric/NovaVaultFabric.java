package com.novavault.fabric;

import com.novavault.mc.McModCore;
import net.fabricmc.api.DedicatedServerModInitializer;
import net.fabricmc.fabric.api.command.v2.CommandRegistrationCallback;
import net.fabricmc.fabric.api.event.lifecycle.v1.ServerLifecycleEvents;
import net.fabricmc.fabric.api.message.v1.ServerMessageEvents;
import net.fabricmc.fabric.api.networking.v1.ServerPlayConnectionEvents;
import net.fabricmc.loader.api.FabricLoader;

/** NovaVault for Fabric servers (needs Fabric API). */
public final class NovaVaultFabric implements DedicatedServerModInitializer {
    @Override
    public void onInitializeServer() {
        McModCore.init(FabricLoader.getInstance().getConfigDir().resolve("novavault"), getClass().getResourceAsStream("/config.yml"), "6.41.0", "fabric");
        ServerLifecycleEvents.SERVER_STARTING.register(McModCore::serverStarting);
        ServerLifecycleEvents.SERVER_STARTED.register(s -> McModCore.serverStarted());
        ServerLifecycleEvents.SERVER_STOPPING.register(s -> McModCore.serverStopping());
        ServerPlayConnectionEvents.JOIN.register((handler, sender, server) -> McModCore.joined(handler.getPlayer()));
        ServerPlayConnectionEvents.DISCONNECT.register((handler, server) -> McModCore.left(handler.getPlayer()));
        ServerMessageEvents.CHAT_MESSAGE.register((message, sender, params) -> McModCore.activity(sender));
        CommandRegistrationCallback.EVENT.register((dispatcher, registryAccess, environment) -> McModCore.registerCommands(dispatcher));
    }
}
