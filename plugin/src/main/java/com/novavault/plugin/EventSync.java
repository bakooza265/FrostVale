package com.novavault.plugin;

import com.novavault.core.EventBoard;
import com.novavault.core.SyncService;
import org.bukkit.Bukkit;
import org.bukkit.entity.Player;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Keeps the EventBoard (event tokens, event names, time left, event top lists) fresh for the event placeholders.
 * One non-blocking call to the website covers every online player, and placeholders only ever read the stored copy.
 */
final class EventSync {
    private final SyncService sync;
    private final EventBoard board = new EventBoard();
    private volatile boolean refreshing;
    private volatile long lastMs;

    EventSync(SyncService sync) { this.sync = sync; }

    EventBoard board() { return board; }

    /** Main thread only; returns at once. Calls within 3 seconds of the last one are skipped. */
    void refresh(int topSize) {
        long now = System.currentTimeMillis();
        if (refreshing || now - lastMs < 3000) return;
        refreshing = true; lastMs = now;
        List<String> uuids = new ArrayList<>();
        for (Player p : Bukkit.getOnlinePlayers()) uuids.add(p.getUniqueId().toString());
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("mcUuids", uuids.size() > 500 ? uuids.subList(0, 500) : uuids);
        body.put("topSize", Math.min(Math.max(topSize, 0), 25));
        try {
            sync.api().post("eventsync", body).whenComplete((d, err) -> {
                try { if (err == null) board.load(d); }   // on an error keep the last good data
                catch (RuntimeException ignored) { }
                finally { refreshing = false; }
            });
        } catch (RuntimeException e) { refreshing = false; }
    }
}
