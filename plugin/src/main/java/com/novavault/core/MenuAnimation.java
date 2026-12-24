package com.novavault.core;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * EXPERIMENTAL animated menus: the settings and the maths (which slots appear in which step, which colour a decoration
 * pane has in which frame). Pure Java, so it is tested without a server. The Paper layer only applies the result.
 * Animation touches decoration only: product, category, button and balance slots are never moved or changed by it
 * (the balance item may pulse, but keeps its slot). Every click is still checked the old way.
 */
public final class MenuAnimation {
    public static final List<String> OPEN_EFFECTS = List.of("none", "sweep", "center", "rows");
    public static final List<String> IDLE_EFFECTS = List.of("none", "wave", "rainbow", "pulse");
    public static final List<String> DEFAULT_PALETTE = List.of("RED_STAINED_GLASS_PANE", "ORANGE_STAINED_GLASS_PANE", "YELLOW_STAINED_GLASS_PANE",
            "LIME_STAINED_GLASS_PANE", "LIGHT_BLUE_STAINED_GLASS_PANE", "BLUE_STAINED_GLASS_PANE", "PURPLE_STAINED_GLASS_PANE", "MAGENTA_STAINED_GLASS_PANE");
    private static final String BASE = "GRAY_STAINED_GLASS_PANE";

    public final boolean enabled, shop, vote, balancePulse;
    public final String openEffect, idleEffect;
    public final int openStepTicks, idleTicks, maxSeconds;
    public final List<String> palette;
    public final List<String> warnings;

    private MenuAnimation(boolean enabled, boolean shop, boolean vote, boolean balancePulse, String openEffect, String idleEffect,
                          int openStepTicks, int idleTicks, int maxSeconds, List<String> palette, List<String> warnings) {
        this.enabled = enabled; this.shop = shop; this.vote = vote; this.balancePulse = balancePulse;
        this.openEffect = openEffect; this.idleEffect = idleEffect; this.openStepTicks = openStepTicks; this.idleTicks = idleTicks;
        this.maxSeconds = maxSeconds; this.palette = palette; this.warnings = warnings;
    }

    public static MenuAnimation off() { return load(null); }

    /** Reads experimental.animated-menus.*. Missing section or a null view = everything off. Wrong values fall back and add a warning. */
    public static MenuAnimation load(ConfigView c) {
        List<String> warn = new ArrayList<>();
        if (c == null) return new MenuAnimation(false, false, false, false, "none", "none", 1, 8, 0, DEFAULT_PALETTE, warn);
        String p = "experimental.animated-menus.";
        boolean enabled = c.getBoolean(p + "enabled", false);
        String open = pick(c.getString(p + "open-effect", "sweep"), OPEN_EFFECTS, "sweep", p + "open-effect", warn);
        String idle = pick(c.getString(p + "idle-effect", "wave"), IDLE_EFFECTS, "wave", p + "idle-effect", warn);
        int step = clamp(c.getInt(p + "open-step-ticks", 1), 1, 5, p + "open-step-ticks", warn);
        int idleTicks = clamp(c.getInt(p + "idle-interval-ticks", 6), 2, 40, p + "idle-interval-ticks", warn);
        int max = clamp(c.getInt(p + "stop-after-seconds", 0), 0, 3600, p + "stop-after-seconds", warn);
        List<String> pal = new ArrayList<>();
        for (String s : c.getStringList(p + "colors")) {
            String m = s == null ? "" : s.trim().toUpperCase(Locale.ROOT);
            if (m.endsWith("_STAINED_GLASS_PANE") || m.equals("GLASS_PANE")) pal.add(m);
            else warn.add(p + "colors: \"" + s + "\" is not a glass pane and was skipped");
        }
        if (pal.size() < 2) { if (!pal.isEmpty()) warn.add(p + "colors needs at least 2 glass panes; using the built-in colours"); pal = DEFAULT_PALETTE; }
        if (pal.size() > 16) pal = new ArrayList<>(pal.subList(0, 16));
        return new MenuAnimation(enabled, c.getBoolean(p + "shop", true), c.getBoolean(p + "vote", true),
                c.getBoolean(p + "balance-pulse", true), open, idle, step, idleTicks, max, List.copyOf(pal), List.copyOf(warn));
    }

    private static String pick(String v, List<String> allowed, String def, String key, List<String> warn) {
        String s = v == null ? "" : v.trim().toLowerCase(Locale.ROOT);
        if (allowed.contains(s)) return s;
        warn.add(key + ": \"" + v + "\" is not one of " + allowed + "; using " + def);
        return def;
    }

    private static int clamp(int v, int lo, int hi, String key, List<String> warn) {
        if (v >= lo && v <= hi) return v;
        warn.add(key + ": " + v + " is outside " + lo + ".." + hi + "; using " + Math.max(lo, Math.min(hi, v)));
        return Math.max(lo, Math.min(hi, v));
    }

    /** The idle animation does something at all. */
    public boolean idleActive() { return enabled && !"none".equals(idleEffect); }

    /** Something has to run repeatedly after the window is open (pane colours and/or the balance pulse). */
    public boolean ticking() { return enabled && (!"none".equals(idleEffect) || balancePulse); }

    /** Number of whole ticks the idle animation may run (0 = until the window closes). */
    public long maxTicks() { return maxSeconds * 20L; }

    /**
     * The order slots appear in when a window opens: one list of slots per step. Every slot of the window appears exactly once.
     * sweep = column by column from the left, center = rings from the middle outwards, rows = row by row from the top, none = all at once.
     */
    public static List<List<Integer>> revealSteps(int size, String effect) {
        int rows = Math.max(1, size / 9);
        List<List<Integer>> steps = new ArrayList<>();
        if ("sweep".equals(effect)) {
            for (int col = 0; col < 9; col++) { List<Integer> s = new ArrayList<>(); for (int r = 0; r < rows; r++) s.add(r * 9 + col); steps.add(s); }
        } else if ("rows".equals(effect)) {
            for (int r = 0; r < rows; r++) { List<Integer> s = new ArrayList<>(); for (int c = 0; c < 9; c++) s.add(r * 9 + c); steps.add(s); }
        } else if ("center".equals(effect)) {
            double cr = (rows - 1) / 2.0;
            int max = 0;
            int[] ring = new int[rows * 9];
            for (int i = 0; i < ring.length; i++) {
                int r = i / 9, c = i % 9;
                ring[i] = (int) Math.round(Math.max(Math.abs(c - 4), Math.abs(r - cr) * 2) );
                max = Math.max(max, ring[i]);
            }
            for (int k = 0; k <= max; k++) { List<Integer> s = new ArrayList<>(); for (int i = 0; i < ring.length; i++) if (ring[i] == k) s.add(i); if (!s.isEmpty()) steps.add(s); }
        } else {
            List<Integer> all = new ArrayList<>();
            for (int i = 0; i < rows * 9; i++) all.add(i);
            steps.add(all);
        }
        return steps;
    }

    /** The glass pane a decoration slot shows in a given frame (frame counts up from 0). */
    public String paneAt(int frame, int slot) {
        int n = palette.size();
        switch (idleEffect) {
            case "wave": return palette.get(Math.floorMod(frame + slot % 9, n));            // colours travel sideways
            case "rainbow": return palette.get(Math.floorMod(frame / 2 + slot % 9 * 2 + slot / 9, n));   // slower, diagonal
            case "pulse": return palette.get(Math.floorMod(frame / 2, n));                  // all panes share one colour that changes
            default: return BASE;
        }
    }

    /** The plain pane used before and without animation. */
    public static String basePane() { return BASE; }

    /** Material of the balance item in a frame: it pulses between two gold items. */
    public String balanceMaterial(int frame) { return balancePulse && enabled && frame / 3 % 2 == 1 ? "GOLD_BLOCK" : "GOLD_INGOT"; }
}
