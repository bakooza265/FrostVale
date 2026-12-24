package com.novavault.plugin;

import com.novavault.core.SyncService;
import io.papermc.paper.event.player.AsyncChatEvent;
import org.bukkit.event.EventHandler;
import org.bukkit.event.EventPriority;
import org.bukkit.event.Listener;
import org.bukkit.event.block.BlockBreakEvent;
import org.bukkit.event.block.BlockPlaceEvent;
import org.bukkit.event.inventory.InventoryClickEvent;
import org.bukkit.event.player.PlayerCommandPreprocessEvent;
import org.bukkit.event.player.PlayerInteractEvent;
import org.bukkit.event.player.PlayerJoinEvent;
import org.bukkit.event.player.PlayerMoveEvent;
import org.bukkit.event.player.PlayerQuitEvent;

/** Join/quit and the "player is active" signals that keep AFK players from earning. */
final class PlayerListener implements Listener {
    private final NovaVaultPlugin plugin;
    private final SyncService sync;

    PlayerListener(NovaVaultPlugin plugin, SyncService sync) { this.plugin = plugin; this.sync = sync; }

    @EventHandler(priority = EventPriority.MONITOR) public void join(PlayerJoinEvent e) { plugin.playerJoined(e.getPlayer()); }
    @EventHandler(priority = EventPriority.MONITOR) public void quit(PlayerQuitEvent e) { plugin.playerLeft(e.getPlayer()); }

    // Only real movement counts: a head turn alone does not (it can be scripted trivially, but so can everything else;
    // this is a convenience filter, not a security control).
    @EventHandler(ignoreCancelled = true)
    public void move(PlayerMoveEvent e) {
        if (e.getTo() == null) return;
        if (e.getFrom().getX() != e.getTo().getX() || e.getFrom().getY() != e.getTo().getY()
                || e.getFrom().getZ() != e.getTo().getZ()) sync.activity(e.getPlayer().getUniqueId());
    }
    @EventHandler(ignoreCancelled = true) public void chat(AsyncChatEvent e) { sync.activity(e.getPlayer().getUniqueId()); }
    @EventHandler(ignoreCancelled = true) public void command(PlayerCommandPreprocessEvent e) { sync.activity(e.getPlayer().getUniqueId()); }
    @EventHandler(ignoreCancelled = true) public void interact(PlayerInteractEvent e) { sync.activity(e.getPlayer().getUniqueId()); }
    @EventHandler(ignoreCancelled = true) public void breakBlock(BlockBreakEvent e) { sync.activity(e.getPlayer().getUniqueId()); }
    @EventHandler(ignoreCancelled = true) public void place(BlockPlaceEvent e) { sync.activity(e.getPlayer().getUniqueId()); }
    @EventHandler(ignoreCancelled = true)
    public void click(InventoryClickEvent e) { sync.activity(e.getWhoClicked().getUniqueId()); }
}
