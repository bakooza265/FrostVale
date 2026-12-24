package com.novavault.core;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.regex.Pattern;

/**
 * Floating leaderboards ("holograms") placed in the world. This file holds the plain-Java parts (saving, loading, building the
 * text) so they can be tested without a server; the part that spawns the text entity is in the plugin layer.
 */
public final class Hologram {
    public record Def(String name, String world, double x, double y, double z, String kind, int size) {}
    public record Row(String name, long balance) {}

    public static final Pattern NAME = Pattern.compile("[a-z0-9_-]{1,24}");
    public static final Pattern KIND = Pattern.compile("tokens|event:[a-z0-9-]{1,40}");
    public static final int MAX_SIZE = 25;

    private Hologram() {}

    /** One line per hologram: name, world, x, y, z, kind, size separated by tabs. Bad lines are skipped. */
    public static List<Def> parse(List<String> lines) {
        List<Def> out = new ArrayList<>();
        for (String line : lines) {
            String[] p = line.split("\t");
            if (p.length != 7 || !NAME.matcher(p[0]).matches() || !KIND.matcher(p[5]).matches() || p[1].isEmpty() || p[1].length() > 100) continue;
            try {
                int size = Math.min(Math.max(Integer.parseInt(p[6]), 1), MAX_SIZE);
                out.add(new Def(p[0], p[1], Double.parseDouble(p[2]), Double.parseDouble(p[3]), Double.parseDouble(p[4]), p[5], size));
            } catch (NumberFormatException ignored) { /* skip a damaged line */ }
        }
        return out;
    }

    public static List<String> format(List<Def> defs) {
        List<String> out = new ArrayList<>();
        for (Def d : defs) out.add(String.join("\t", d.name, d.world, Double.toString(d.x), Double.toString(d.y), Double.toString(d.z), d.kind, Integer.toString(d.size)));
        return out;
    }

    /** "tokens" or an event id -> the stored kind, or null when it is not valid. */
    public static String kindOf(String text) {
        String t = text.toLowerCase(Locale.ROOT);
        String k = t.equals("tokens") ? t : "event:" + t.replaceFirst("^event:", "");
        return KIND.matcher(k).matches() ? k : null;
    }

    /**
     * The text of one hologram: the title, then one line per place. Templates use {rank}, {player}, {balance}, {event}.
     * Empty places use emptyFmt. Values are plain text (player names cannot contain formatting), and a "{" in a name cannot add a placeholder.
     */
    public static String text(String title, String rowFmt, String emptyFmt, int size, List<Row> rows, String eventName) {
        StringBuilder sb = new StringBuilder(fill(title, "", "", "", eventName));
        for (int i = 1; i <= size; i++) {
            Row r = i <= rows.size() ? rows.get(i - 1) : null;
            sb.append('\n');
            sb.append(r == null ? fill(emptyFmt, String.valueOf(i), "", "", eventName)
                    : fill(rowFmt, String.valueOf(i), r.name(), String.format(Locale.US, "%,d", r.balance()), eventName));
        }
        return sb.toString();
    }

    private static String fill(String t, String rank, String player, String balance, String event) {
        // one pass so that a value containing "{rank}" is not substituted again
        StringBuilder out = new StringBuilder();
        for (int i = 0; i < t.length(); ) {
            int close;
            if (t.charAt(i) == '{' && (close = t.indexOf('}', i)) > 0) {
                String k = t.substring(i + 1, close);
                String v = switch (k) { case "rank" -> rank; case "player" -> player; case "balance" -> balance; case "event" -> event; default -> null; };
                if (v != null) { out.append(v); i = close + 1; continue; }
            }
            out.append(t.charAt(i++));
        }
        return out.toString();
    }
}
