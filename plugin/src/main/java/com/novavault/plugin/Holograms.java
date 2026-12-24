package com.novavault.plugin;

import com.novavault.core.Hologram;
import net.kyori.adventure.text.Component;
import org.bukkit.Bukkit;
import org.bukkit.Location;
import org.bukkit.World;
import org.bukkit.command.CommandSender;
import org.bukkit.entity.Display;
import org.bukkit.entity.Entity;
import org.bukkit.entity.Player;
import org.bukkit.entity.TextDisplay;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * Floating leaderboards: a text display entity that shows the top token holders (or the top holders of one event) and refreshes
 * itself. It reads the same in-memory lists as the placeholders, so it never waits for the website. It is placed with
 * /tokens admin holo create, and saved in holograms.tsv in the plugin folder.
 */
final class Holograms {
    private static final String TAG_PREFIX = "novavault_holo:";

    private final NovaVaultPlugin plugin;
    private final TopBoard top;
    private final EventSync events;
    private final Messages msg;
    private final Path file;
    private final List<Hologram.Def> defs = new ArrayList<>();

    Holograms(NovaVaultPlugin plugin, TopBoard top, EventSync events, Messages msg) {
        this.plugin = plugin; this.top = top; this.events = events; this.msg = msg;
        this.file = plugin.getDataFolder().toPath().resolve("holograms.tsv");
        load();
    }

    private void load() {
        defs.clear();
        try { if (Files.exists(file)) defs.addAll(Hologram.parse(Files.readAllLines(file, StandardCharsets.UTF_8))); }
        catch (IOException e) { plugin.getLogger().warning("Could not read holograms.tsv: " + e.getMessage()); }
    }

    private void save() {
        try {
            Files.createDirectories(file.getParent());
            Files.write(file, Hologram.format(defs), StandardCharsets.UTF_8);
        } catch (IOException e) { plugin.getLogger().warning("Could not save holograms.tsv: " + e.getMessage()); }
    }

    int size() { return defs.size(); }

    /** The biggest number of places any hologram needs, so the website lists are fetched long enough. */
    int biggest() { int m = 0; for (Hologram.Def d : defs) m = Math.max(m, d.size()); return m; }

    // ------------------------------------------------------------------ commands: /tokens admin holo ...
    void command(CommandSender sender, String[] args) {
        String act = args.length < 3 ? "" : args[2].toLowerCase(Locale.ROOT);
        switch (act) {
            case "create" -> {
                if (!(sender instanceof Player p)) { info(sender, "Run this in the game, standing where the board should float."); return; }
                if (args.length < 4) { usage(sender); return; }
                String name = args[3].toLowerCase(Locale.ROOT);
                if (!Hologram.NAME.matcher(name).matches()) { info(sender, "The name can have letters, numbers, - and _ (up to 24)."); return; }
                if (find(name) != null) { info(sender, "There is already a board called " + name + ". Use move, or remove it first."); return; }
                String kind = args.length > 4 ? Hologram.kindOf(args[4]) : "tokens";
                if (kind == null) { info(sender, "Use tokens, or an event id like halloween."); return; }
                int size = 10;
                if (args.length > 5) { try { size = Integer.parseInt(args[5]); } catch (NumberFormatException e) { usage(sender); return; } }
                size = Math.min(Math.max(size, 1), Hologram.MAX_SIZE);
                Location l = p.getLocation();
                defs.add(new Hologram.Def(name, l.getWorld().getName(), l.getX(), l.getY() + 1.0, l.getZ(), kind, size));
                save(); plugin.refreshHologramData();
                info(sender, "Board " + name + " placed. It fills in within a few seconds.");
                refresh();
            }
            case "remove" -> {
                Hologram.Def d = args.length > 3 ? find(args[3].toLowerCase(Locale.ROOT)) : null;
                if (d == null) { info(sender, "No board with that name. See /tokens admin holo list"); return; }
                despawn(d); defs.remove(d); save();
                info(sender, "Board " + d.name() + " removed.");
            }
            case "move" -> {
                if (!(sender instanceof Player p)) { info(sender, "Run this in the game, standing where the board should float."); return; }
                Hologram.Def d = args.length > 3 ? find(args[3].toLowerCase(Locale.ROOT)) : null;
                if (d == null) { info(sender, "No board with that name. See /tokens admin holo list"); return; }
                despawn(d); defs.remove(d);
                Location l = p.getLocation();
                defs.add(new Hologram.Def(d.name(), l.getWorld().getName(), l.getX(), l.getY() + 1.0, l.getZ(), d.kind(), d.size()));
                save(); refresh();
                info(sender, "Board " + d.name() + " moved here.");
            }
            case "list" -> {
                if (defs.isEmpty()) { info(sender, "No boards yet. Stand where you want one and run /tokens admin holo create <name> [tokens|event-id] [places]"); return; }
                for (Hologram.Def d : defs) info(sender, d.name() + ": " + d.kind() + ", " + d.size() + " places, " + d.world() + " " + Math.round(d.x()) + " " + Math.round(d.y()) + " " + Math.round(d.z()));
            }
            default -> usage(sender);
        }
    }

    private void usage(CommandSender s) {
        info(s, "/tokens admin holo create <name> [tokens|event-id] [places]  |  remove <name>  |  move <name>  |  list");
    }

    private void info(CommandSender s, String text) { s.sendMessage(msg.get("info", Map.of("text", text))); }

    private Hologram.Def find(String name) { for (Hologram.Def d : defs) if (d.name().equals(name)) return d; return null; }

    // ------------------------------------------------------------------ the entity
    /** Updates every board whose spot is loaded. Main thread; only reads memory. */
    void refresh() {
        for (Hologram.Def d : defs) {
            try { update(d); } catch (RuntimeException e) { plugin.getLogger().warning("Board " + d.name() + ": " + e.getMessage()); }
        }
    }

    private void update(Hologram.Def d) {
        World w = Bukkit.getWorld(d.world());
        if (w == null) return;
        Location loc = new Location(w, d.x(), d.y(), d.z());
        if (!w.isChunkLoaded(loc.getBlockX() >> 4, loc.getBlockZ() >> 4)) return;
        TextDisplay td = existing(w, loc, d);
        if (td == null) {
            td = w.spawn(loc, TextDisplay.class);
            td.addScoreboardTag(TAG_PREFIX + d.name());
            td.setBillboard(Display.Billboard.CENTER);
            td.setPersistent(true);
            td.setViewRange(1.0f);
            td.setSeeThrough(false);
        }
        td.text(text(d));
    }

    private TextDisplay existing(World w, Location loc, Hologram.Def d) {
        for (Entity e : w.getNearbyEntities(loc, 2, 4, 2))
            if (e instanceof TextDisplay t && t.getScoreboardTags().contains(TAG_PREFIX + d.name())) return t;
        return null;
    }

    private void despawn(Hologram.Def d) {
        World w = Bukkit.getWorld(d.world());
        if (w == null) return;
        Location loc = new Location(w, d.x(), d.y(), d.z());
        if (!w.isChunkLoaded(loc.getBlockX() >> 4, loc.getBlockZ() >> 4)) return;
        for (Entity e : w.getNearbyEntities(loc, 2, 4, 2))
            if (e instanceof TextDisplay t && t.getScoreboardTags().contains(TAG_PREFIX + d.name())) t.remove();
    }

    private Component text(Hologram.Def d) {
        var cfg = plugin.getConfig();
        boolean event = d.kind().startsWith("event:");
        String slug = event ? d.kind().substring(6) : "";
        List<Hologram.Row> rows = new ArrayList<>();
        if (event) for (var r : events.board().topRows(slug)) rows.add(new Hologram.Row(r.name(), r.balance()));
        else for (var r : top.all()) rows.add(new Hologram.Row(r.name(), r.balance()));
        String title = event ? cfg.getString("hologram.event-title", "&d&l{event} &7- Top holders") : cfg.getString("hologram.title", "&6&lTop Token Holders");
        String raw = Hologram.text(title, cfg.getString("hologram.row", "&e#{rank} &f{player} &7- &6{balance}"),
                cfg.getString("hologram.empty", "&e#{rank} &8---"), d.size(), rows, event ? events.board().eventName(slug) : "");
        return Messages.rich(raw);
    }
}
