package com.novavault.core;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * Everything about how commands look and who may use them, read from config.yml, so a server owner can rename
 * /tokens to /coins, add aliases, move permissions to their own nodes, or give sub-commands other words.
 * Bad values never stop the plugin: they are reported in {@link #warnings} and the default is used.
 */
public final class CommandSettings {
    /** One command players type. */
    public record Spec(String id, String name, List<String> aliases, String permission, boolean enabled, int cooldownSeconds, String description) {}

    private static final Pattern NAME = Pattern.compile("[a-z0-9_-]{1,32}");

    private static final String[][] BUILTIN = {   // id, default name, default permission, description
            {"tokens", "tokens", "use", "Show your tokens, open the shop, see the leaderboard or history."},
            {"website", "website", "use", "Show the website address and the NovaVault version."},
            {"redeem", "redeem", "redeem", "Redeem a code."},
            {"rconfirmt", "confirmt", "use", "Confirm a NovaVault code from the website."},
            {"daily", "dailyt", "daily", "Claim your daily reward."},
            {"vote", "vote", "vote", "Show the links where you can vote."},
            {"votelink", "votelink", "vote", "Clickable vote links."},
            {"votegui", "votegui", "vote", "Open the vote menu."},
    };
    /** Permission ids and what they default to (novavault.<id with - as .>). Player-level ones may be left empty = everyone. */
    public static final List<String> PLAYER_PERMS = List.of("use", "shop", "redeem", "vote", "daily", "pay");
    public static final List<String> ALL_PERMS = List.of("use", "shop", "redeem", "vote", "daily", "pay", "admin", "admin-give", "admin-take", "admin-set", "admin-manage", "admin-hologram", "admin-event", "admin-rank", "admin-leaderboard");

    /** Extra words that always work for /tokens (unless commands.tokens.default-aliases is false): /ts, /novavault, /store. */
    public static final List<String> DEFAULT_TOKENS_ALIASES = List.of("ts", "novavault", "store");

    public static final Map<String, List<String>> TOP_WORDS = topWords();
    private static Map<String, List<String>> topWords() {
        Map<String, List<String>> m = words("shop", "top", "history", "events", "pay", "link", "daily", "admin");
        m.put("placeholders", List.of("placeholders", "placeholder", "pl", "papi"));   // /tokens placeholders: the list of %novavault_...% placeholders
        m.put("info", List.of("info", "about", "version", "website"));   // /tokens info: website address + version line at the bottom
        return m;
    }
    public static final Map<String, List<String>> ADMIN_WORDS = words("give", "take", "set", "balance", "reload", "status", "test", "addadmin", "removeadmin", "admins", "webrank", "rank", "lb", "event", "holo", "papi", "afk", "afkzone", "license");

    public final Map<String, Spec> commands = new LinkedHashMap<>();
    public final Map<String, String> permissions = new LinkedHashMap<>();
    public final Map<String, List<String>> topWords = new LinkedHashMap<>();
    public final Map<String, List<String>> adminWords = new LinkedHashMap<>();
    public final List<String> warnings = new ArrayList<>();

    private static Map<String, List<String>> words(String... w) {
        Map<String, List<String>> m = new LinkedHashMap<>();
        for (String x : w) m.put(x, List.of(x));
        return m;
    }

    public static String defaultNode(String id) { return "novavault." + id.replace('-', '.'); }

    public static CommandSettings load(ConfigView c) {
        CommandSettings s = new CommandSettings();
        for (String id : ALL_PERMS) {
            String raw = c.getString("permissions." + id, defaultNode(id));
            String v = raw == null ? defaultNode(id) : raw.trim();
            if (v.isEmpty() && !PLAYER_PERMS.contains(id)) {
                s.warnings.add("permissions." + id + " cannot be empty (that would let everyone use admin commands). Using " + defaultNode(id) + ".");
                v = defaultNode(id);
            }
            if (v.length() > 100 || v.matches(".*\\s.*")) { s.warnings.add("permissions." + id + " is not a valid permission name. Using " + defaultNode(id) + "."); v = defaultNode(id); }
            s.permissions.put(id, v);
        }
        java.util.Set<String> used = new java.util.HashSet<>();
        for (String[] b : BUILTIN) {
            String id = b[0], base = "commands." + id + ".";
            boolean enabled = c.getBoolean(base + "enabled", true);
            String name = clean(c.getString(base + "name", b[1]), b[1], base + "name", s);
            List<String> aliases = new ArrayList<>();
            for (String a : c.getStringList(base + "aliases")) { String x = clean(a, null, base + "aliases", s); if (x != null && !x.equals(name) && !aliases.contains(x)) aliases.add(x); }
            if (id.equals("tokens") && c.getBoolean(base + "default-aliases", true)) {
                for (String x : DEFAULT_TOKENS_ALIASES) if (!x.equals(name) && !aliases.contains(x)) aliases.add(x);
            }
            if (id.equals("rconfirmt")) {   // the old word /rconfirmt and the new /confirmt both always work
                for (String x : List.of("confirmt", "rconfirmt")) if (!x.equals(name) && !aliases.contains(x)) aliases.add(x);
            }
            if (id.equals("daily")) {   // /dailyt is the new word, the old /daily keeps working
                for (String x : List.of("dailyt", "daily")) if (!x.equals(name) && !aliases.contains(x)) aliases.add(x);
            }
            String perm = c.getString(base + "permission", null);
            String permission = perm == null ? s.permissions.get(b[2]) : perm.trim();
            if (permission.matches(".*\\s.*")) { s.warnings.add(base + "permission is not valid. Using " + s.permissions.get(b[2]) + "."); permission = s.permissions.get(b[2]); }
            int cd = Math.max(0, Math.min(c.getInt(base + "cooldown-seconds", 0), 3600));
            String desc = c.getString(base + "description", b[3]);
            if (enabled) {
                for (String n : concat(name, aliases)) {
                    if (!used.add(n)) { s.warnings.add("The command word '" + n + "' is used twice in the commands section; the first one wins."); }
                }
            }
            s.commands.put(id, new Spec(id, name, List.copyOf(aliases), permission, enabled, cd, desc == null ? b[3] : desc));
        }
        loadWords(c, "subcommands", TOP_WORDS, s.topWords, s.warnings);
        loadWords(c, "admin-subcommands", ADMIN_WORDS, s.adminWords, s.warnings);
        return s;
    }

    private static List<String> concat(String name, List<String> aliases) { List<String> l = new ArrayList<>(); l.add(name); l.addAll(aliases); return l; }

    private static String clean(String raw, String def, String path, CommandSettings s) {
        String v = raw == null ? "" : raw.trim().toLowerCase(Locale.ROOT);
        if (v.startsWith("/")) v = v.substring(1);
        if (NAME.matcher(v).matches()) return v;
        s.warnings.add(path + ": '" + raw + "' is not a usable command word (use letters, numbers, - or _, up to 32)." + (def == null ? " Ignored." : " Using '" + def + "'."));
        return def;
    }

    private static void loadWords(ConfigView c, String section, Map<String, List<String>> defaults, Map<String, List<String>> out, List<String> warnings) {
        for (var e : defaults.entrySet()) {
            List<String> w = new ArrayList<>();
            for (String x : c.getStringList(section + "." + e.getKey())) {
                String v = x == null ? "" : x.trim().toLowerCase(Locale.ROOT);
                if (NAME.matcher(v).matches() && !w.contains(v)) w.add(v);
                else warnings.add(section + "." + e.getKey() + ": '" + x + "' is not a usable word. Ignored.");
            }
            out.put(e.getKey(), w.isEmpty() ? e.getValue() : List.copyOf(w));
        }
    }

    /** The built-in meaning of a typed word ("store" -> "shop"), or the word itself (lower case) when it is not one of ours. */
    public static String canon(Map<String, List<String>> table, String typed) {
        String t = typed == null ? "" : typed.toLowerCase(Locale.ROOT);
        for (var e : table.entrySet()) if (e.getValue().contains(t)) return e.getKey();
        return t;
    }

    /** The words to offer in tab-completion: the first spelling of each. */
    public static List<String> shown(Map<String, List<String>> table, List<String> canonicals) {
        List<String> out = new ArrayList<>();
        for (String k : canonicals) { List<String> w = table.get(k); if (w != null && !w.isEmpty()) out.add(w.get(0)); }
        return out;
    }
}
