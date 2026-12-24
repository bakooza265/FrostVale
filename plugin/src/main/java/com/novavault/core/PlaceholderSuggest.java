package com.novavault.core;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * Tab-completion for "/papi parse me %novavault_<tab>": works out which placeholders to offer for what is typed so far.
 * Pure text logic (no Bukkit), so it is unit-tested.
 */
public final class PlaceholderSuggest {
    private static final Set<String> PAPI = Set.of("papi", "placeholderapi", "papi:papi", "placeholderapi:papi");
    private static final Set<String> PARSE = Set.of("parse", "bcparse", "cmdparse");
    private static final List<String> OWN = List.of("balance", "tokens", "tokens_top", "balance_formatted", "playtime", "rank", "rank_colored");
    public static final int MAX = 60;

    private PlaceholderSuggest() {}

    /** Every placeholder name (without the % signs and the plugin name) in a stable order. */
    public static List<String> names(int topSize) { return names(topSize, List.of()); }

    /** Same, plus the event placeholders for each event id (event_<id>_balance, ..., event_<id>_top_<n>_name). */
    public static List<String> names(int topSize, List<String> eventIds) {
        List<String> out = new ArrayList<>(OWN);
        for (String e : eventIds) {
            for (String f : List.of("balance", "tokens", "top", "tokenname", "name", "active", "timeleft")) out.add("event_" + e + "_" + f);
            for (int i = 1; i <= Math.min(Math.max(topSize, 0), 3); i++) { out.add("event_" + e + "_top_" + i + "_name"); out.add("event_" + e + "_top_" + i + "_balance"); }
        }
        for (int i = 1; i <= Math.min(Math.max(topSize, 0), TopKey.MAX_PLACE); i++) { out.add("top_" + i + "_name"); out.add("top_" + i + "_balance"); }
        return out;
    }

    /**
     * @param buffer      the whole command line as typed, e.g. "/papi parse me %tokenst"
     * @param identifiers the names the placeholders answer to, e.g. ["novavault", "tokens"]
     * @return full placeholders to offer, such as "%novavault_balance%"; empty when this is not a /papi parse line
     */
    public static List<String> suggest(String buffer, List<String> identifiers, int topSize) { return suggest(buffer, identifiers, topSize, List.of()); }

    public static List<String> suggest(String buffer, List<String> identifiers, int topSize, List<String> eventIds) {
        if (buffer == null || identifiers.isEmpty()) return List.of();
        String line = buffer.startsWith("/") ? buffer.substring(1) : buffer;
        String[] t = line.split(" ", -1);
        if (t.length < 4 || !PAPI.contains(t[0].toLowerCase(Locale.ROOT)) || !PARSE.contains(t[1].toLowerCase(Locale.ROOT))) return List.of();
        String typed = t[t.length - 1].toLowerCase(Locale.ROOT);
        if (!typed.startsWith("%")) return List.of();
        List<String> out = new ArrayList<>();
        for (String id : identifiers) {
            if (!typed.startsWith("%" + id + "_")) continue;   // only once the whole name and the underscore are typed
            for (String n : names(topSize, eventIds)) {
                String full = "%" + id + "_" + n + "%";
                if (full.startsWith(typed)) out.add(full);
                if (out.size() >= MAX) return out;
            }
        }
        return out;
    }
}
