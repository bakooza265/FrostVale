package com.novavault.core;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * Commands the server owner invents in config.yml ("custom-commands"). Each runs a short list of actions:
 * message, console, player, url, open. Typed words are cleaned before they can reach a command line.
 */
public final class CustomCommands {
    public enum Kind { MESSAGE, CONSOLE, PLAYER, URL, OPEN }
    public record Action(Kind kind, String text) {}
    public record Custom(String id, String name, List<String> aliases, String permission, int cooldownSeconds, boolean playersOnly, List<Action> actions) {}

    private static final Pattern NAME = Pattern.compile("[a-z0-9_-]{1,32}");
    private static final int MAX_ACTIONS = 20;

    public static List<Custom> load(ConfigView c, List<String> warnings) {
        List<Custom> out = new ArrayList<>();
        java.util.Set<String> seen = new java.util.HashSet<>();
        for (String id : c.keys("custom-commands")) {
            String base = "custom-commands." + id + ".";
            if (!c.getBoolean(base + "enabled", true)) continue;
            String name = c.getString(base + "name", id).trim().toLowerCase(Locale.ROOT);
            if (name.startsWith("/")) name = name.substring(1);
            if (!NAME.matcher(name).matches()) { warnings.add("custom-commands." + id + ": the name '" + name + "' is not usable. Skipped."); continue; }
            if (!seen.add(name)) { warnings.add("custom-commands." + id + ": the word '" + name + "' is already used by another custom command. Skipped."); continue; }
            List<String> aliases = new ArrayList<>();
            for (String a : c.getStringList(base + "aliases")) {
                String x = a == null ? "" : a.trim().toLowerCase(Locale.ROOT);
                if (NAME.matcher(x).matches() && !x.equals(name) && seen.add(x)) aliases.add(x);
                else warnings.add("custom-commands." + id + ": alias '" + a + "' is not usable or already taken. Ignored.");
            }
            List<Action> actions = new ArrayList<>();
            for (String line : c.getStringList(base + "actions")) {
                Action a = parseAction(line);
                if (a == null) warnings.add("custom-commands." + id + ": the action '" + line + "' starts with an unknown word (use message:, console:, player:, url:, open:). Ignored.");
                else if (actions.size() < MAX_ACTIONS) actions.add(a);
            }
            if (actions.isEmpty()) { warnings.add("custom-commands." + id + " has no actions. Skipped."); continue; }
            String perm = c.getString(base + "permission", "");
            out.add(new Custom(id, name, List.copyOf(aliases), perm == null ? "" : perm.trim(), Math.max(0, Math.min(c.getInt(base + "cooldown-seconds", 0), 3600)),
                    c.getBoolean(base + "players-only", false), List.copyOf(actions)));
        }
        return out;
    }

    public static Action parseAction(String line) {
        if (line == null) return null;
        int i = line.indexOf(':');
        if (i <= 0) return null;
        String k = line.substring(0, i).trim().toLowerCase(Locale.ROOT), text = line.substring(i + 1).trim();
        Kind kind = switch (k) { case "message" -> Kind.MESSAGE; case "console" -> Kind.CONSOLE; case "player" -> Kind.PLAYER; case "url" -> Kind.URL; case "open" -> Kind.OPEN; default -> null; };
        if (kind == null || text.isEmpty()) return null;
        if (text.startsWith("/") && (kind == Kind.CONSOLE || kind == Kind.PLAYER)) text = text.substring(1);
        return new Action(kind, text);
    }

    /** Only these characters survive from what a player typed, so a typed word can never add a second command or odd syntax. */
    public static String safeWord(String typed) {
        StringBuilder sb = new StringBuilder();
        for (char ch : typed == null ? new char[0] : typed.toCharArray()) {
            if ((ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || (ch >= '0' && ch <= '9') || "_.,:@#-".indexOf(ch) >= 0) sb.append(ch);
            if (sb.length() >= 64) break;
        }
        return sb.toString();
    }

    /** Fills {player} {uuid} {site} {args} {arg1}..{arg9}; typed words are cleaned, missing ones become empty. */
    public static String fill(String template, Map<String, String> fixed, String[] args) {
        String s = template;
        for (var e : fixed.entrySet()) s = s.replace("{" + e.getKey() + "}", e.getValue());
        List<String> clean = new ArrayList<>();
        for (String a : args) clean.add(safeWord(a));
        s = s.replace("{args}", String.join(" ", clean));
        for (int n = 1; n <= 9; n++) s = s.replace("{arg" + n + "}", n <= clean.size() ? clean.get(n - 1) : "");
        return s.replaceAll("\\s{2,}", " ").trim();
    }

    /** Is this command line allowed to run? First word (also without "minecraft:") must not be on the blocked list. */
    public static boolean allowed(String commandLine, java.util.Collection<String> blocked) {
        String first = commandLine.trim().split("\\s+", 2)[0].toLowerCase(Locale.ROOT);
        if (first.startsWith("/")) first = first.substring(1);
        String bare = first.contains(":") ? first.substring(first.indexOf(':') + 1) : first;
        for (String b : blocked) {
            String x = b.trim().toLowerCase(Locale.ROOT);
            if (x.equals(first) || x.equals(bare)) return false;
        }
        return !first.isEmpty();
    }
}
