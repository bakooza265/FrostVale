package com.novavault.neoforge;

import com.novavault.mc.McModCore;
import net.minecraft.server.level.ServerPlayer;
import net.neoforged.bus.api.SubscribeEvent;
import net.neoforged.fml.common.Mod;
import net.neoforged.fml.loading.FMLPaths;
import net.neoforged.neoforge.common.NeoForge;
import net.neoforged.neoforge.event.RegisterCommandsEvent;
import net.neoforged.neoforge.event.ServerChatEvent;
import net.neoforged.neoforge.event.entity.player.PlayerEvent;
import net.neoforged.neoforge.event.server.ServerStartedEvent;
import net.neoforged.neoforge.event.server.ServerStartingEvent;
import net.neoforged.neoforge.event.server.ServerStoppingEvent;

/** NovaVault for NeoForge servers. */
@Mod("novavault")
public final class NovaVaultNeoForge {
    public NovaVaultNeoForge() {
        McModCore.init(FMLPaths.CONFIGDIR.get().resolve("novavault"), getClass().getResourceAsStream("/config.yml"), "6.41.0", "neoforge");
        NeoForge.EVENT_BUS.register(this);
    }

    @SubscribeEvent public void starting(ServerStartingEvent e) { McModCore.serverStarting(e.getServer()); }
    @SubscribeEvent public void started(ServerStartedEvent e) { McModCore.serverStarted(); }
    @SubscribeEvent public void stopping(ServerStoppingEvent e) { McModCore.serverStopping(); }
    @SubscribeEvent public void commands(RegisterCommandsEvent e) { McModCore.registerCommands(e.getDispatcher()); }
    @SubscribeEvent public void login(PlayerEvent.PlayerLoggedInEvent e) { if (e.getEntity() instanceof ServerPlayer p) McModCore.joined(p); }
    @SubscribeEvent public void logout(PlayerEvent.PlayerLoggedOutEvent e) { if (e.getEntity() instanceof ServerPlayer p) McModCore.left(p); }
    @SubscribeEvent public void chat(ServerChatEvent e) { McModCore.activity(e.getPlayer()); }
}
