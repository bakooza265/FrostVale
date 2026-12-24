package com.novavault.core;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.StandardOpenOption;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Consumer;

/**
 * Durable queue of requests that must reach the website (playtime). An entry is written to
 * disk BEFORE it is ever sent and removed only after the website confirmed it, so neither an
 * outage nor a crash loses playtime. Re-sending is safe: every entry carries an idempotency
 * key, and the website applies each key once.
 */
public final class Outbox {
    public static final class Entry {
        public final String id;
        public final String route;
        public final Map<String, Object> body;
        public final long createdMs;
        int attempts;
        long nextAttemptMs;

        Entry(String id, String route, Map<String, Object> body, long createdMs) {
            this.id = id;
            this.route = route;
            this.body = body;
            this.createdMs = createdMs;
        }

        public int attempts() { return attempts; }
    }

    private final Path file;
    private final Path deadLetter;
    private final Consumer<String> log;
    private final List<Entry> entries = new ArrayList<>();

    public Outbox(Path dir, Consumer<String> log) throws IOException {
        Files.createDirectories(dir);
        this.file = dir.resolve("outbox.jsonl");
        this.deadLetter = dir.resolve("outbox-rejected.jsonl");
        this.log = log;
        load();
    }

    private void load() throws IOException {
        if (!Files.exists(file)) return;
        int bad = 0;
        for (String line : Files.readAllLines(file, StandardCharsets.UTF_8)) {
            if (line.isBlank()) continue;
            try {
                Map<String, Object> m = Json.parseObject(line);
                entries.add(new Entry(Json.str(m, "id", ""), Json.str(m, "route", ""), Json.obj(m, "body"), Json.num(m, "createdMs", 0)));
            } catch (RuntimeException e) {
                bad++;
            }
        }
        if (bad > 0) log.accept("Ignored " + bad + " unreadable line(s) in outbox.jsonl");
        entries.removeIf(e -> e.id.isEmpty() || e.route.isEmpty());
    }

    public synchronized void add(String id, String route, Map<String, Object> body, long nowMs) throws IOException {
        for (Entry existing : entries) if (existing.id.equals(id)) return;   // already queued: adding it again must not duplicate
        Entry e = new Entry(id, route, body, nowMs);
        append(file, line(e));
        entries.add(e);
    }

    public synchronized int size() { return entries.size(); }

    /** Entries ready to send now, oldest first. */
    public synchronized List<Entry> due(long nowMs, int max) {
        List<Entry> out = new ArrayList<>();
        for (Entry e : entries) {
            if (e.nextAttemptMs <= nowMs) out.add(e);
            if (out.size() >= max) break;
        }
        return out;
    }

    /** The website confirmed this entry: remove it. */
    public synchronized void complete(Entry e) throws IOException {
        if (entries.remove(e)) rewrite();
    }

    /** Try again later, with exponential backoff (5 s, 10 s ... capped at 5 min). */
    public synchronized void retryLater(Entry e, long nowMs, long minDelayMs) {
        e.attempts++;
        long backoff = Math.min(300_000L, 5_000L << Math.min(e.attempts, 6));
        e.nextAttemptMs = nowMs + Math.max(backoff, minDelayMs);
    }

    /** The website permanently refused it: keep a copy for inspection, stop retrying. */
    public synchronized void reject(Entry e, String reason) throws IOException {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("reason", reason);
        m.put("entry", Json.parseObject(line(e)));
        append(deadLetter, Json.stringify(m));
        if (entries.remove(e)) rewrite();
    }

    private static String line(Entry e) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", e.id);
        m.put("route", e.route);
        m.put("createdMs", e.createdMs);
        m.put("body", e.body);
        return Json.stringify(m);
    }

    private static void append(Path p, String line) throws IOException {
        Files.writeString(p, line + "\n", StandardCharsets.UTF_8,
                StandardOpenOption.CREATE, StandardOpenOption.APPEND, StandardOpenOption.SYNC);
    }

    private void rewrite() throws IOException {
        Path tmp = file.resolveSibling(file.getFileName() + ".tmp");
        StringBuilder sb = new StringBuilder();
        for (Entry e : entries) sb.append(line(e)).append('\n');
        Files.writeString(tmp, sb.toString(), StandardCharsets.UTF_8,
                StandardOpenOption.CREATE, StandardOpenOption.TRUNCATE_EXISTING, StandardOpenOption.WRITE, StandardOpenOption.SYNC);
        try {
            Files.move(tmp, file, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
        } catch (AtomicMoveNotSupportedException e) {
            Files.move(tmp, file, StandardCopyOption.REPLACE_EXISTING);
        }
    }
}
