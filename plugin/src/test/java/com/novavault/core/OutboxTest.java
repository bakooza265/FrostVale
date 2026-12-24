package com.novavault.core;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.util.List;
import java.util.Map;

class OutboxTest {
    Path dir() throws IOException { return Files.createTempDirectory("ts-outbox"); }

    void testEntriesSurviveARestart() throws Exception {
        Path d = dir();
        Outbox a = new Outbox(d, m -> {});
        a.add("k1", "playtime", Map.of("n", 1L), 100);
        a.add("k2", "playtime", Map.of("n", 2L), 200);
        Outbox b = new Outbox(d, m -> {});
        Check.eq(2, b.size());
        List<Outbox.Entry> due = b.due(0, 10);
        Check.eq("k1", due.get(0).id);
        Check.eq(2L, due.get(1).body.get("n"));
    }

    void testCompletedEntriesAreRemovedFromDiskToo() throws Exception {
        Path d = dir();
        Outbox a = new Outbox(d, m -> {});
        a.add("k1", "playtime", Map.of(), 1);
        a.add("k2", "playtime", Map.of(), 2);
        a.complete(a.due(0, 10).get(0));
        Check.eq(1, new Outbox(d, m -> {}).size());
        Check.eq("k2", new Outbox(d, m -> {}).due(0, 1).get(0).id);
    }

    void testBackoffGrowsAndIsCapped() throws Exception {
        Outbox o = new Outbox(dir(), m -> {});
        o.add("k", "playtime", Map.of(), 0);
        Outbox.Entry e = o.due(0, 1).get(0);
        o.retryLater(e, 1000, 0);
        Check.eq(0, o.due(1000, 1).size());
        Check.eq(1, o.due(1000 + 10_000, 1).size());
        for (int i = 0; i < 20; i++) o.retryLater(e, 0, 0);
        Check.eq(0, o.due(299_000, 1).size());
        Check.eq(1, o.due(300_001, 1).size());
        o.retryLater(e, 0, 900_000);   // a Retry-After longer than the backoff wins
        Check.eq(0, o.due(600_000, 1).size());
    }

    void testRejectedEntriesAreKeptForInspectionButNotRetried() throws Exception {
        Path d = dir();
        Outbox o = new Outbox(d, m -> {});
        o.add("bad", "playtime", Map.of("x", "y"), 5);
        o.reject(o.due(0, 1).get(0), "VALIDATION: nope");
        Check.eq(0, o.size());
        Check.eq(0, new Outbox(d, m -> {}).size());
        String dead = Files.readString(d.resolve("outbox-rejected.jsonl"));
        Check.yes(dead.contains("VALIDATION: nope") && dead.contains("\"bad\""), "dead letter content");
    }

    void testATornLastLineDoesNotLoseTheRest() throws Exception {
        Path d = dir();
        Outbox a = new Outbox(d, m -> {});
        a.add("good", "playtime", Map.of(), 1);
        Files.writeString(d.resolve("outbox.jsonl"), "{\"id\":\"half", StandardCharsets.UTF_8, StandardOpenOption.APPEND);
        List<String> logs = new java.util.ArrayList<>();
        Outbox b = new Outbox(d, logs::add);
        Check.eq(1, b.size());
        Check.eq(1, logs.size());
    }
}
