package com.novavault.core;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.regex.Pattern;

/** The built-in AFK zones: named boxes in a world. Pure logic (no Bukkit), so it is testable; saved as a tab-separated file. */
public final class AfkZones {
    private AfkZones() { }

    public record Zone(String name, String world, int minX, int minY, int minZ, int maxX, int maxY, int maxZ) {
        public boolean contains(String w, double x, double y, double z) {
            return world.equalsIgnoreCase(w)
                    && x >= minX && x < maxX + 1.0 && y >= minY && y < maxY + 1.0 && z >= minZ && z < maxZ + 1.0;
        }
    }

    private static final Pattern NAME = Pattern.compile("[a-z0-9_-]{1,32}");

    public static boolean validName(String n) { return n != null && NAME.matcher(n.toLowerCase(Locale.ROOT)).matches(); }

    /** A box from any two corners, in either order. */
    public static Zone of(String name, String world, int x1, int y1, int z1, int x2, int y2, int z2) {
        return new Zone(name.toLowerCase(Locale.ROOT), world, Math.min(x1, x2), Math.min(y1, y2), Math.min(z1, z2), Math.max(x1, x2), Math.max(y1, y2), Math.max(z1, z2));
    }

    public static boolean inAny(List<Zone> zones, String world, double x, double y, double z) {
        for (Zone z0 : zones) if (z0.contains(world, x, y, z)) return true;
        return false;
    }

    /** Lines that cannot be read are skipped (and counted in {@code bad}, if given), never fatal. */
    public static List<Zone> parse(List<String> lines, List<String> bad) {
        List<Zone> out = new ArrayList<>();
        for (String raw : lines) {
            String line = raw.strip();
            if (line.isEmpty() || line.startsWith("#")) continue;
            String[] f = line.split("\t");
            try {
                if (f.length != 8 || !validName(f[0]) || f[1].isBlank()) throw new IllegalArgumentException();
                out.add(of(f[0], f[1], Integer.parseInt(f[2]), Integer.parseInt(f[3]), Integer.parseInt(f[4]), Integer.parseInt(f[5]), Integer.parseInt(f[6]), Integer.parseInt(f[7])));
            } catch (IllegalArgumentException e) {
                if (bad != null) bad.add(line);
            }
        }
        return out;
    }

    public static List<String> format(List<Zone> zones) {
        List<String> out = new ArrayList<>();
        out.add("# name<TAB>world<TAB>minX minY minZ maxX maxY maxZ (made with /tokens admin afkzone)");
        for (Zone z : zones) out.add(String.join("\t", z.name(), z.world(), String.valueOf(z.minX()), String.valueOf(z.minY()), String.valueOf(z.minZ()), String.valueOf(z.maxX()), String.valueOf(z.maxY()), String.valueOf(z.maxZ())));
        return out;
    }
}
