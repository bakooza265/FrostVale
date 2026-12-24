package com.novavault.core;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.function.Consumer;
import java.util.function.LongSupplier;

/**
 * One trip to the website: sends the new log lines and the results of earlier commands, and gets back the commands
 * admins typed. The website says how soon to come back (every 2 s while an admin watches, every 20 s otherwise).
 * Everything is asynchronous; nothing here blocks the server thread.
 */
public final class ConsoleSync {
    public record Command(String id, String command) {}

    private static final int LINES_PER_TRIP = 200;
    private final ApiClient api;
    private final ConsoleLog log;
    private final Consumer<Command> runner;
    private final LongSupplier clock;
    private final boolean wantCommands;
    private final AtomicBoolean busy = new AtomicBoolean();
    private final ConcurrentLinkedQueue<Map<String, Object>> results = new ConcurrentLinkedQueue<>();
    private volatile long nextAt;
    private volatile int failures;

    public ConsoleSync(ApiClient api, ConsoleLog log, boolean wantCommands, Consumer<Command> runner, LongSupplier clock) {
        this.api = api; this.log = log; this.wantCommands = wantCommands; this.runner = runner; this.clock = clock;
    }

    /** Called by a timer every second or so. Starts a trip only when one is due and none is running. Returns whether it started one. */
    public boolean tickIfDue() {
        if (clock.getAsLong() < nextAt || !busy.compareAndSet(false, true)) return false;
        List<ConsoleLog.Line> lines = log.drain(LINES_PER_TRIP);
        List<Map<String, Object>> res = new ArrayList<>();
        Map<String, Object> r;
        while (res.size() < 20 && (r = results.poll()) != null) res.add(r);
        Map<String, Object> body = new LinkedHashMap<>();
        List<Map<String, Object>> ls = new ArrayList<>();
        for (ConsoleLog.Line l : lines) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("at", ConsoleLog.iso(l.at())); m.put("level", l.level()); m.put("text", l.text());
            ls.add(m);
        }
        body.put("lines", ls); body.put("results", res); body.put("wantCommands", wantCommands);
        try {
            api.post("console", body).whenComplete((data, err) -> {
                try {
                    if (err != null) throw new IllegalStateException(err);
                    failures = 0;
                    long secs = Math.min(60, Math.max(1, Json.num(data, "nextSeconds", 20)));
                    nextAt = clock.getAsLong() + secs * 1000;
                    if (wantCommands) for (Map<String, Object> c : Json.objects(data, "commands")) {
                        String id = Json.str(c, "id", ""), cmd = Json.str(c, "command", "");
                        if (!id.isEmpty() && !cmd.isBlank()) runner.accept(new Command(id, cmd));
                    }
                } catch (RuntimeException e) { failed(lines, res); }
                finally { busy.set(false); }
            });
        } catch (RuntimeException e) { failed(lines, res); busy.set(false); }
        return true;
    }

    private void failed(List<ConsoleLog.Line> lines, List<Map<String, Object>> res) {
        log.putBack(lines);
        results.addAll(res);
        failures++;
        nextAt = clock.getAsLong() + Math.min(60_000L, 5_000L * failures);   // back off while the website is unreachable
    }

    /** The command finished (or could not run). Reported on the next trip. */
    public void result(String id, boolean ok, String error) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", id); m.put("ok", ok);
        if (!ok && error != null) m.put("error", error.length() > 400 ? error.substring(0, 400) : error);
        results.add(m);
        nextAt = 0;   // tell the admin soon
    }
}
