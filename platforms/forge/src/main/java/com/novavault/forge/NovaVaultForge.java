package com.novavault.forge;

import com.novavault.mc.McModCore;
import net.minecraft.server.level.ServerPlayer;
import net.minecraftforge.common.MinecraftForge;
import net.minecraftforge.event.RegisterCommandsEvent;
import net.minecraftforge.event.ServerChatEvent;
import net.minecraftforge.event.entity.player.PlayerEvent;
import net.minecraftforge.event.server.ServerStartedEvent;
import net.minecraftforge.event.server.ServerStartingEvent;
import net.minecraftforge.event.server.ServerStoppingEvent;
import net.minecraftforge.eventbus.api.SubscribeEvent;
import net.minecraftforge.fml.common.Mod;
import net.minecraftforge.fml.loading.FMLPaths;

/** NovaVault for Forge servers. */
@Mod("novavault")
public final class NovaVaultForge {
    public NovaVaultForge() {
        McModCore.init(FMLPaths.CONFIGDIR.get().resolve("novavault"), getClass().getResourceAsStream("/config.yml"), "6.41.0", "forge");
        MinecraftForge.EVENT_BUS.register(this);
    }

    @SubscribeEvent public void starting(ServerStartingEvent e) { McModCore.serverStarting(e.getServer()); }
    @SubscribeEvent public void started(ServerStartedEvent e) { McModCore.serverStarted(); }
    @SubscribeEvent public void stopping(ServerStoppingEvent e) { McModCore.serverStopping(); }
    @SubscribeEvent public void commands(RegisterCommandsEvent e) { McModCore.registerCommands(e.getDispatcher()); }
    @SubscribeEvent public void login(PlayerEvent.PlayerLoggedInEvent e) { if (e.getEntity() instanceof ServerPlayer p) McModCore.joined(p); }
    @SubscribeEvent public void logout(PlayerEvent.PlayerLoggedOutEvent e) { if (e.getEntity() instanceof ServerPlayer p) McModCore.left(p); }
    @SubscribeEvent public void chat(ServerChatEvent e) { McModCore.activity(e.getPlayer()); }
}
