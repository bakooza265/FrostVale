package com.novavault.plugin;

import com.novavault.core.ApiClient;
import com.novavault.core.Json;
import com.novavault.core.SyncService;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * The top token holders kept in memory for the %novavault_top_<n>_name% / _balance% placeholders.
 * It is refreshed from the website every minute by a non-blocking call, and placeholders only ever read this copy, so a slow
 * website can never lag the server. The website already leaves out hidden and leaderboard-banned players.
 */
final class TopBoard {
    record Row(String name, long balance, String uuid) {}

    private final SyncService sync;
    private volatile List<Row> rows = List.of();
    private volatile boolean refreshing;
    /** Lists for minutely/hourly/daily/weekly/monthly/yearly; a period is only fetched once a placeholder asked for it. */
    private final Map<String, List<Row>> periodRows = new java.util.concurrent.ConcurrentHashMap<>();
    private final java.util.Set<String> refreshingPeriods = java.util.concurrent.ConcurrentHashMap.newKeySet();
    private volatile int lastSize = 10;

    TopBoard(SyncService sync) { this.sync = sync; }

    /** Call from the main thread; returns at once. */
    void refresh(int size) {
        lastSize = size;
        fetch("alltime", size);
        for (String period : periodRows.keySet()) fetch(period, size);
    }

    private void fetch(String period, int size) {
        boolean all = period.equals("alltime");
        if (all ? refreshing : !refreshingPeriods.add(period)) return;
        if (all) refreshing = true;
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("limit", Math.min(Math.max(size, 1), 25));
        if (!all) body.put("period", period);
        try {
            sync.api().post("top", body).whenComplete((d, err) -> {
                try {
                    if (err != null) return;   // keep the last good list
                    List<Row> next = new ArrayList<>();
                    for (Map<String, Object> r : Json.objects(d, "rows"))
                        next.add(new Row(Json.str(r, "username", "?"), Json.num(r, "balance", 0), Json.str(r, "uuid", "")));
                    if (all) rows = List.copyOf(next); else periodRows.put(period, List.copyOf(next));
                } finally { if (all) refreshing = false; else refreshingPeriods.remove(period); }
            });
        } catch (RuntimeException e) { if (all) refreshing = false; else refreshingPeriods.remove(period); }
    }

    /** The whole list, richest first. */
    List<Row> all() { return rows; }

    /** place is 1-based; null when that place is empty. */
    Row at(int place) { return at("alltime", place); }

    /** A period other than alltime is requested from the website the first time it is asked for (empty until it arrives, a moment later). */
    Row at(String period, int place) {
        List<Row> r;
        if (period.equals("alltime")) r = rows;
        else {
            r = periodRows.get(period);
            if (r == null) { periodRows.putIfAbsent(period, List.of()); fetch(period, lastSize); r = List.of(); }
        }
        return place >= 1 && place <= r.size() ? r.get(place - 1) : null;
    }
}
