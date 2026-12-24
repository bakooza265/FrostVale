package com.novavault.plugin;

import com.novavault.core.AfkZones;
import com.novavault.core.SyncService;
import org.bukkit.Bukkit;
import org.bukkit.Location;
import org.bukkit.command.CommandSender;
import org.bukkit.entity.Player;
import org.bukkit.scheduler.BukkitTask;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * AFK zones: standing in one still earns tokens, but at a reduced speed (earning.afk-zone.rate-percent).
 * A zone is either one of our own boxes (/tokens admin afkzone ..., saved in afkzones.tsv) or whatever another plugin says through
 * a PlaceholderAPI placeholder (for example the WorldGuard region name). Off unless earning.afk-zone.enabled is true.
 * The earning itself happens in the core's PlaytimeTracker; this class only tells it who is inside.
 */
final class AfkZoneManager {
    private final NovaVaultPlugin plugin;
    private final SyncService sync;
    private final Messages msg;
    private final Path file;
    private volatile List<AfkZones.Zone> zones = List.of();
    private final Map<UUID, Location> pos1 = new ConcurrentHashMap<>(), pos2 = new ConcurrentHashMap<>();
    private BukkitTask task;

    AfkZoneManager(NovaVaultPlugin plugin, SyncService sync, Messages msg) {
        this.plugin = plugin; this.sync = sync; this.msg = msg;
        this.file = plugin.getDataFolder().toPath().resolve("afkzones.tsv");
        load();
    }

    private void load() {
        List<String> bad = new ArrayList<>();
        try { zones = Files.exists(file) ? List.copyOf(AfkZones.parse(Files.readAllLines(file, StandardCharsets.UTF_8), bad)) : List.of(); }
        catch (IOException e) { plugin.getLogger().warning("Could not read afkzones.tsv: " + e.getMessage()); }
        for (String b : bad) plugin.getLogger().warning("afkzones.tsv: skipped a line I cannot read: " + b);
    }

    private void save() {
        try { Files.createDirectories(file.getParent()); Files.write(file, AfkZones.format(zones), StandardCharsets.UTF_8); }
        catch (IOException e) { plugin.getLogger().warning("Could not save afkzones.tsv: " + e.getMessage()); }
    }

    void stop() { if (task != null) { task.cancel(); task = null; } }

    /** (Re)starts from config.yml. Safe to call again after /tokens admin reload. */
    void setup() {
        stop();
        var cfg = plugin.getConfig();
        boolean on = Flags.of(cfg, "earning.afk-zone.enabled", false);
        int pct = Math.max(1, Math.min(100, cfg.getInt("earning.afk-zone.rate-percent", 50)));
        sync.setZonePercent(on ? pct : 0);
        if (!on) {
            for (Player p : Bukkit.getOnlinePlayers()) sync.inZone(p.getUniqueId(), false);
            return;
        }
        String mode = cfg.getString("earning.afk-zone.mode", "builtin").trim().toLowerCase(Locale.ROOT);
        if (!mode.equals("builtin") && !mode.equals("placeholder") && !mode.equals("both")) {
            plugin.getLogger().warning("earning.afk-zone.mode must be builtin, placeholder or both (it is '" + mode + "'). Using builtin.");
            mode = "builtin";
        }
        final boolean useBuiltin = !mode.equals("placeholder");
        AfkPlaceholder reader = null;
        if (!mode.equals("builtin")) {
            String ph = cfg.getString("earning.afk-zone.placeholder", "").trim();
            if (!ph.matches("%[^%\\s]+%")) plugin.getLogger().warning("earning.afk-zone.placeholder must look like %plugin_something% (it is '" + ph + "'). The placeholder part is ignored.");
            else if (Bukkit.getPluginManager().getPlugin("PlaceholderAPI") == null) plugin.getLogger().warning("earning.afk-zone.mode uses a placeholder but PlaceholderAPI is not installed. The placeholder part is ignored.");
            else {
                List<String> values = cfg.getStringList("earning.afk-zone.placeholder-values");
                reader = new AfkPlaceholder(ph, values.isEmpty() ? List.of("afk") : values);
            }
        }
        final AfkPlaceholder placeholder = reader;
        task = Bukkit.getScheduler().runTaskTimer(plugin, () -> {
            for (Player p : Bukkit.getOnlinePlayers()) {
                try {
                    Location l = p.getLocation();
                    boolean in = useBuiltin && AfkZones.inAny(zones, l.getWorld() == null ? "" : l.getWorld().getName(), l.getX(), l.getY(), l.getZ());
                    if (!in && placeholder != null) in = placeholder.isAfk(p);
                    sync.inZone(p.getUniqueId(), in);
                } catch (RuntimeException | LinkageError e) { /* a broken placeholder must never stop playtime tracking */ }
            }
        }, 100L, 100L);
        plugin.getLogger().info("AFK zones are ON: time inside earns at " + pct + "% speed (" + mode + ", " + zones.size() + " built-in zone(s)).");
    }

    private void say(CommandSender s, String text) { s.sendMessage(msg.get("info", Map.of("text", text))); }

    /** /tokens admin afkzone pos1 | pos2 | create <name> | remove <name> | list */
    void command(CommandSender sender, String[] args) {
        String sub = args.length < 3 ? "" : args[2].toLowerCase(Locale.ROOT);
        switch (sub) {
            case "list" -> {
                if (zones.isEmpty()) say(sender, "No built-in AFK zones yet. Stand in one corner: /tokens admin afkzone pos1, then the opposite corner: pos2, then create <name>.");
                for (AfkZones.Zone z : zones) say(sender, z.name() + ": " + z.world() + " " + z.minX() + "," + z.minY() + "," + z.minZ() + " to " + z.maxX() + "," + z.maxY() + "," + z.maxZ());
                say(sender, "Zones are " + (Flags.of(plugin.getConfig(), "earning.afk-zone.enabled", false) ? "ON" : "OFF (set earning.afk-zone.enabled: true in config.yml, then /tokens admin reload)") + ".");
            }
            case "pos1", "pos2" -> {
                if (!(sender instanceof Player p)) { say(sender, "Only a player can mark a corner."); return; }
                Location l = p.getLocation().getBlock().getLocation();
                (sub.equals("pos1") ? pos1 : pos2).put(p.getUniqueId(), l);
                say(sender, sub + " set to " + l.getBlockX() + "," + l.getBlockY() + "," + l.getBlockZ() + " in " + l.getWorld().getName() + ".");
            }
            case "create" -> {
                if (!(sender instanceof Player p)) { say(sender, "Only a player can create a zone (it uses your two corners)."); return; }
                String name = args.length > 3 ? args[3].toLowerCase(Locale.ROOT) : "";
                Location a = pos1.get(p.getUniqueId()), b = pos2.get(p.getUniqueId());
                if (!AfkZones.validName(name)) { say(sender, "Usage: /tokens admin afkzone create <name>   (letters, numbers, - or _)"); return; }
                if (a == null || b == null || a.getWorld() == null || !a.getWorld().equals(b.getWorld())) { say(sender, "Set both corners first (pos1 and pos2), in the same world."); return; }
                List<AfkZones.Zone> next = new ArrayList<>(zones);
                next.removeIf(z -> z.name().equals(name));
                next.add(AfkZones.of(name, a.getWorld().getName(), a.getBlockX(), a.getBlockY(), a.getBlockZ(), b.getBlockX(), b.getBlockY(), b.getBlockZ()));
                zones = List.copyOf(next);
                save();
                say(sender, "AFK zone '" + name + "' saved.");
            }
            case "remove" -> {
                String name = args.length > 3 ? args[3].toLowerCase(Locale.ROOT) : "";
                List<AfkZones.Zone> next = new ArrayList<>(zones);
                if (!next.removeIf(z -> z.name().equals(name))) { say(sender, "No zone called '" + name + "'."); return; }
                zones = List.copyOf(next);
                save();
                say(sender, "AFK zone '" + name + "' removed.");
            }
            default -> say(sender, "Usage: /tokens admin afkzone pos1 | pos2 | create <name> | remove <name> | list");
        }
    }

    List<String> complete(String[] args) {
        if (args.length == 3) return List.of("pos1", "pos2", "create", "remove", "list");
        if (args.length == 4 && args[2].equalsIgnoreCase("remove")) return zones.stream().map(AfkZones.Zone::name).toList();
        return List.of();
    }
}
