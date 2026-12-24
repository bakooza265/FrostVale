package com.novavault.plugin;

import org.bukkit.Bukkit;
import org.bukkit.Color;
import org.bukkit.FireworkEffect;
import org.bukkit.Location;
import org.bukkit.entity.Firework;
import org.bukkit.entity.Player;
import org.bukkit.event.EventHandler;
import org.bukkit.event.EventPriority;
import org.bukkit.event.Listener;
import org.bukkit.event.entity.EntityDamageByEntityEvent;
import org.bukkit.inventory.meta.FireworkMeta;

import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ThreadLocalRandom;

/**
 * The celebration: a firework over the player when a purchase is delivered or a voucher is redeemed.
 * Fireworks hurt people standing next to them in Minecraft, so damage from the ones made here is always cancelled.
 */
final class Celebration implements Listener {
    private static final List<Color> COLORS = List.of(Color.RED, Color.ORANGE, Color.YELLOW, Color.LIME, Color.AQUA, Color.FUCHSIA, Color.WHITE);
    private final NovaVaultPlugin plugin;
    private final Set<UUID> ours = ConcurrentHashMap.newKeySet();

    Celebration(NovaVaultPlugin plugin) { this.plugin = plugin; }

    /** Must be called on the main thread. */
    void fire(Player p, String configKey) {
        if (p == null || !p.isOnline() || !Flags.of(plugin.getConfig(), "celebration." + configKey, true)) return;
        try {
            ThreadLocalRandom r = ThreadLocalRandom.current();
            Location at = p.getLocation().add(0, 1, 0);
            Firework fw = p.getWorld().spawn(at, Firework.class);
            ours.add(fw.getUniqueId());
            FireworkMeta meta = fw.getFireworkMeta();
            meta.addEffect(FireworkEffect.builder()
                    .with(r.nextBoolean() ? FireworkEffect.Type.BALL_LARGE : FireworkEffect.Type.STAR)
                    .withColor(COLORS.get(r.nextInt(COLORS.size())), COLORS.get(r.nextInt(COLORS.size())))
                    .withFade(COLORS.get(r.nextInt(COLORS.size())))
                    .flicker(true).trail(true).build());
            meta.setPower(1);
            fw.setFireworkMeta(meta);
            Bukkit.getScheduler().runTaskLater(plugin, () -> ours.remove(fw.getUniqueId()), 20L * 15);
        } catch (RuntimeException e) {
            plugin.getLogger().warning("Could not launch the celebration firework: " + e.getMessage());
        }
    }

    @EventHandler(priority = EventPriority.HIGH, ignoreCancelled = true)
    public void noFireworkDamage(EntityDamageByEntityEvent e) {
        if (e.getDamager() instanceof Firework f && ours.contains(f.getUniqueId())) e.setCancelled(true);
    }
}
