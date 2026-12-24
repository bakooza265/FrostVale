package com.novavault.core;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Consumer;

/**
 * Crash-safe record of reward deliveries. The rule that makes delivery AT MOST ONCE:
 * a command is journaled as "started" BEFORE it runs and as "done" after. If the server
 * dies in between, the journal still says "started", so on restart the plugin knows the
 * outcome is unknown and reports UNCERTAIN instead of running it again.
 *
 * Events (one JSON line each): start, done, final (a decision was made), acked (website knows).
 */
public final class RewardJournal {
    static final class State {
        final String id;
        int total;
        int started = -1;   // command index whose "start" has no matching "done"
        int completed = 0;  // commands known to be finished
        String outcome;     // set once a decision was made
        int decidedCompleted;
        String error;

        State(String id) { this.id = id; }
    }

    private final Path file;
    private final boolean fsync;
    private final Consumer<String> log;
    private final Map<String, State> states = new LinkedHashMap<>();

    public RewardJournal(Path dir, boolean fsync, Consumer<String> log) throws IOException {
        Files.createDirectories(dir);
        this.file = dir.resolve("reward-journal.jsonl");
        this.fsync = fsync;
        this.log = log;
        load();
    }

    private void load() throws IOException {
        if (!Files.exists(file)) return;
        int bad = 0;
        for (String line : Files.readAllLines(file, StandardCharsets.UTF_8)) {
            if (line.isBlank()) continue;
            try {
                apply(Json.parseObject(line));
            } catch (RuntimeException e) {
                bad++; // a torn last line after a crash: everything before it is intact
            }
        }
        if (bad > 0) log.accept("Ignored " + bad + " unreadable line(s) in reward-journal.jsonl");
        compact();
    }

    private void apply(Map<String, Object> m) {
        String e = Json.str(m, "e", "");
        String id = Json.str(m, "id", "");
        if (id.isEmpty()) return;
        switch (e) {
            case "start" -> {
                State s = states.computeIfAbsent(id, State::new);
                s.total = (int) Json.num(m, "total", s.total);
                s.started = (int) Json.num(m, "i", 0);
            }
            case "done" -> {
                State s = states.computeIfAbsent(id, State::new);
                s.completed = Math.max(s.completed, (int) Json.num(m, "i", 0) + 1);
                s.started = -1;
            }
            case "final" -> {
                State s = states.computeIfAbsent(id, State::new);
                s.outcome = Json.str(m, "outcome", null);
                s.decidedCompleted = (int) Json.num(m, "completed", 0);
                s.error = Json.str(m, "error", null);
                s.total = (int) Json.num(m, "total", s.total);
            }
            case "acked" -> states.remove(id);
            default -> { /* ignore unknown events */ }
        }
    }

    /** Rewrites the file with only what is still needed. */
    private void compact() throws IOException {
        StringBuilder sb = new StringBuilder();
        for (State s : states.values()) {
            if (s.completed > 0) sb.append(ev("done", s.id, "i", s.completed - 1)).append('\n');
            if (s.started >= 0) sb.append(ev("start", s.id, "i", s.started, "total", s.total)).append('\n');
            if (s.outcome != null) {
                sb.append(ev("final", s.id, "outcome", s.outcome, "completed", s.decidedCompleted,
                        "error", s.error, "total", s.total)).append('\n');
            }
        }
        Files.writeString(file, sb.toString(), StandardCharsets.UTF_8,
                StandardOpenOption.CREATE, StandardOpenOption.TRUNCATE_EXISTING, StandardOpenOption.WRITE);
    }

    private static String ev(String e, String id, Object... kv) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("e", e);
        m.put("id", id);
        for (int i = 0; i < kv.length; i += 2) m.put((String) kv[i], kv[i + 1]);
        return Json.stringify(m);
    }

    private void write(String line) {
        try {
            Files.writeString(file, line + "\n", StandardCharsets.UTF_8,
                    fsync ? new StandardOpenOption[]{StandardOpenOption.CREATE, StandardOpenOption.APPEND, StandardOpenOption.SYNC}
                          : new StandardOpenOption[]{StandardOpenOption.CREATE, StandardOpenOption.APPEND});
        } catch (IOException e) {
            // Without a journal we cannot guarantee at-most-once delivery: refuse to continue.
            throw new IllegalStateException("Cannot write the reward journal: " + e.getMessage(), e);
        }
    }

    synchronized State state(String id) { return states.get(id); }

    public synchronized void start(String id, int total, int index) {
        State s = states.computeIfAbsent(id, State::new);
        s.total = total;
        s.started = index;
        write(ev("start", id, "i", index, "total", total));
    }

    public synchronized void done(String id, int index) {
        State s = states.computeIfAbsent(id, State::new);
        s.completed = Math.max(s.completed, index + 1);
        s.started = -1;
        write(ev("done", id, "i", index));
    }

    public synchronized Decision decide(String id, int total, String outcome, int completed, String error) {
        State s = states.computeIfAbsent(id, State::new);
        s.total = total;
        s.outcome = outcome;
        s.decidedCompleted = completed;
        s.error = error;
        write(ev("final", id, "outcome", outcome, "completed", completed, "error", error, "total", total));
        return new Decision(id, outcome, completed, error);
    }

    public synchronized void acked(String id) {
        if (states.remove(id) != null) write(ev("acked", id));
    }

    /** The decision for a journaled reward, deriving one if the server died before deciding. */
    synchronized Decision derive(State s) {
        if (s.outcome != null) return new Decision(s.id, s.outcome, s.decidedCompleted, s.error);
        if (s.started >= 0) {
            return decide(s.id, s.total, Decision.UNCERTAIN, s.completed,
                    "The server stopped while running command " + (s.started + 1) + " of " + s.total + "; it may or may not have run");
        }
        return decide(s.id, s.total, Decision.RELEASED, s.completed, null);
    }

    /**
     * STARTUP ONLY, before any delivery runs: a decision for every journaled reward, deriving
     * one where the server died before deciding (UNCERTAIN if a command was mid-run, otherwise
     * RELEASED). Never call this while deliveries are running: an undecided reward may just be
     * executing right now.
     */
    public synchronized List<Decision> recover() {
        List<Decision> out = new ArrayList<>();
        for (State s : new ArrayList<>(states.values())) out.add(derive(s));
        return out;
    }

    /** Decisions already made that the website has not acknowledged yet (safe to call any time). */
    public synchronized List<Decision> decided() {
        List<Decision> out = new ArrayList<>();
        for (State s : states.values()) {
            if (s.outcome != null) out.add(new Decision(s.id, s.outcome, s.decidedCompleted, s.error));
        }
        return out;
    }
}
