package com.novavault.plugin;

import com.novavault.core.AllBalances;
import com.novavault.core.SyncService;

import java.util.LinkedHashMap;
import java.util.Map;

/** Refreshes AllBalances from the website with one non-blocking call. Main thread only; returns at once. */
final class AllBalancesSync {
    private final SyncService sync;
    private final AllBalances all = new AllBalances();
    private volatile boolean refreshing;

    AllBalancesSync(SyncService sync) { this.sync = sync; }

    AllBalances all() { return all; }

    void refresh(int limit) {
        if (refreshing) return;
        refreshing = true;
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("limit", Math.min(Math.max(limit, 1), 10000));
        try {
            sync.api().post("balances", body).whenComplete((d, err) -> {
                try { if (err == null) all.load(d); }   // on an error keep the last good list
                catch (RuntimeException ignored) { }
                finally { refreshing = false; }
            });
        } catch (RuntimeException e) { refreshing = false; }
    }
}
