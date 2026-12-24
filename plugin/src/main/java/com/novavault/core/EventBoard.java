package com.novavault.core;

import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * What the event placeholders read: the running/upcoming events, each online player's event-token balances and each running
 * event's top holders, as last fetched from the website. Always read from memory, never from the network.
 */
public final class EventBoard {
    public record Row(String name, long balance) {}
    record Event(String slug, String name, String tokenName, long startsAt, long endsAt, List<Row> top) {}
    private record Snap(Map<String, Event> events, Map<String, Map<String, Long>> balances) {}

    private volatile Snap snap = new Snap(Map.of(), Map.of());

    /** Replaces the data with the answer of the website's "eventsync" route. */
    public void load(Map<String, Object> data) {
        Map<String, Event> events = new HashMap<>();
        for (Map<String, Object> e : Json.objects(data, "events")) {
            List<Row> top = new ArrayList<>();
            for (Map<String, Object> r : Json.objects(e, "top")) top.add(new Row(Json.str(r, "username", "?"), Json.num(r, "balance", 0)));
            String slug = Json.str(e, "slug", "").toLowerCase();
            if (slug.isEmpty()) continue;
            events.put(slug, new Event(slug, Json.str(e, "name", slug), Json.str(e, "tokenName", "tokens"), time(Json.str(e, "startsAt", "")), time(Json.str(e, "endsAt", "")), List.copyOf(top)));
        }
        Map<String, Map<String, Long>> balances = new HashMap<>();
        Map<String, Object> b = Json.obj(data, "balances");
        for (String uuid : b.keySet()) {
            Map<String, Long> mine = new HashMap<>();
            Map<String, Object> raw = Json.obj(b, uuid);
            for (String slug : raw.keySet()) mine.put(slug.toLowerCase(), Json.num(raw, slug, 0));
            balances.put(uuid.toLowerCase(), mine);
        }
        snap = new Snap(Map.copyOf(events), Map.copyOf(balances));
    }

    private static long time(String iso) {
        try { return Instant.parse(iso).toEpochMilli(); } catch (RuntimeException e) { return 0; }
    }

    /** The top holders of one event (richest first), empty when the event is unknown. */
    public List<Row> topRows(String slug) { Event e = snap.events.get(slug.toLowerCase()); return e == null ? List.of() : e.top; }

    /** The display name of an event, or the id when it is not known. */
    public String eventName(String slug) { Event e = snap.events.get(slug.toLowerCase()); return e == null ? slug : e.name; }

    /** Event ids currently known (for tab-completion). */
    public List<String> slugs() { return new ArrayList<>(snap.events.keySet()); }

    /** True once the website has told us about this player (so an unknown offline player can answer "nothing" instead of 0). */
    public boolean knows(UUID player) { return snap.balances.containsKey(player.toString().toLowerCase()); }

    /** The placeholder's answer. emptyName/emptyBalance are what an empty top place shows. */
    public String value(UUID player, EventKey k, long nowMs, String emptyName, String emptyBalance) {
        Snap s = snap;
        Event e = s.events.get(k.slug());
        boolean active = e != null && e.startsAt <= nowMs && nowMs < e.endsAt;
        return switch (k.field()) {
            case "balance" -> String.valueOf(s.balances.getOrDefault(player.toString().toLowerCase(), Map.of()).getOrDefault(k.slug(), 0L));
            case "tokenname" -> e == null ? "" : e.tokenName;
            case "name" -> e == null ? "" : e.name;
            case "active" -> String.valueOf(active);
            case "timeleft" -> active ? left(e.endsAt - nowMs) : "";
            case "top_name" -> top(e, k.place()) == null ? emptyName : top(e, k.place()).name;
            case "top_balance" -> top(e, k.place()) == null ? emptyBalance : String.valueOf(top(e, k.place()).balance);
            default -> "";
        };
    }

    private static Row top(Event e, int place) { return e == null || place < 1 || place > e.top.size() ? null : e.top.get(place - 1); }

    static String left(long ms) {
        long mins = Math.max(ms, 0) / 60_000, d = mins / 1440, h = (mins % 1440) / 60, m = mins % 60;
        if (d > 0) return d + "d " + h + "h";
        if (h > 0) return h + "h " + m + "m";
        return mins < 1 ? "<1m" : m + "m";
    }
}
