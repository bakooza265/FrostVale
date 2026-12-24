package com.novavault.core;

import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

/**
 * Everybody's token and event-token balances, including players who are offline. Leaderboard plugins such as AJLeaderboards
 * ask PlaceholderAPI for offline players too, and without this list they would get nothing for them.
 * Filled by a background call to the website's "balances" route; placeholders only read this copy.
 */
public final class AllBalances {
    private record Snap(Map<UUID, Long> tokens, Map<UUID, Map<String, Long>> events) {}
    private volatile Snap snap = new Snap(Map.of(), Map.of());

    /** data is the website answer: {"rows":[{"u":"<uuid>","b":12,"e":{"halloween":5}}]}. Bad rows are skipped. */
    public void load(Map<String, Object> data) {
        Map<UUID, Long> t = new HashMap<>();
        Map<UUID, Map<String, Long>> ev = new HashMap<>();
        for (Map<String, Object> r : Json.objects(data, "rows")) {
            UUID id = parse(Json.str(r, "u", ""));
            if (id == null) continue;
            t.put(id, Math.max(Json.num(r, "b", 0), 0));
            Map<String, Long> mine = new HashMap<>();
            for (Map.Entry<String, Object> e : Json.obj(r, "e").entrySet())
                if (e.getValue() instanceof Number n) mine.put(e.getKey().toLowerCase(Locale.ROOT), Math.max(n.longValue(), 0));
            if (!mine.isEmpty()) ev.put(id, mine);
        }
        snap = new Snap(t, ev);
    }

    /** null when the player is not known. */
    public Long tokens(UUID id) { return snap.tokens.get(id); }

    /** null when the player is not known at all; 0 for a known player with no tokens of that event. */
    public Long event(UUID id, String slug) {
        Snap s = snap;
        if (!s.tokens.containsKey(id) && !s.events.containsKey(id)) return null;
        Map<String, Long> m = s.events.get(id);
        Long v = m == null ? null : m.get(slug.toLowerCase(Locale.ROOT));
        return v == null ? 0L : v;
    }

    public int size() { return snap.tokens.size(); }

    private static UUID parse(String s) {
        try { return UUID.fromString(s); } catch (IllegalArgumentException e) { return null; }
    }
}
