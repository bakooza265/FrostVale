package com.novavault.core;

import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicLong;
import org.apache.logging.log4j.Level;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.core.LogEvent;

class ConsoleTest {
    private static final String SECRET = "console-test-secret-0123456789";
    private static final String ID1 = "11111111-1111-4111-8111-111111111111";

    private static LogEvent event(String level, String msg, Throwable t) {
        return new LogEvent() {
            public Level getLevel() { return new Level(level); }
            public org.apache.logging.log4j.message.Message getMessage() { return () -> msg; }
            public long getTimeMillis() { return 1000L; }
            public Throwable getThrown() { return t; }
        };
    }

    void testLogLinesAreCleanedBoundedAndPutBack() {
        ConsoleLog log = new ConsoleLog(50);
        log.add(1, "INFO", "\u001b[31mRed\u001b[0m §aGreen  ");
        log.add(2, "INFO", "   ");
        log.add(3, "WARN", "x".repeat(5000));
        List<ConsoleLog.Line> got = log.drain(10);
        Check.eq(2, got.size());
        Check.eq("Red Green", got.get(0).text());
        Check.eq(1000, got.get(1).text().length());
        for (int i = 0; i < 80; i++) log.add(i, "INFO", "line " + i);
        Check.eq(50, log.size());
        Check.eq(30L, log.dropped());
        List<ConsoleLog.Line> first = log.drain(5);
        log.putBack(first);
        Check.eq("line 30", log.drain(1).get(0).text());
    }

    void testHookCopiesEveryLineAndCanBeRemoved() {
        ConsoleLog log = new ConsoleLog(100);
        Log4jHook hook = Log4jHook.install(getClass().getClassLoader(), log);
        Check.yes(hook != null, "hook installed against a Log4j-shaped logger");
        LogManager.ROOT.fire(event("INFO", "Done (3.2s)! For help, type \"help\"", null));
        LogManager.ROOT.fire(event("ERROR", "Oops\nsecond line", new IllegalStateException("boom")));
        List<ConsoleLog.Line> got = log.drain(10);
        Check.eq(3, got.size());
        Check.eq("INFO", got.get(0).level());
        Check.eq("Done (3.2s)! For help, type \"help\"", got.get(0).text());
        Check.eq("ERROR", got.get(1).level());
        Check.yes(got.get(2).text().contains("java.lang.IllegalStateException: boom"), "exception is shown");
        hook.close();
        Check.eq(0, LogManager.ROOT.appenders.size());
        LogManager.ROOT.fire(event("INFO", "after", null));
        Check.eq(0, log.size());
    }

    void testNoLog4jMeansNoHookNotACrash() {
        ClassLoader empty = new ClassLoader(null) {};
        Check.yes(Log4jHook.install(empty, new ConsoleLog(50)) == null, "returns null when Log4j is missing");
    }

    void testATripSendsLinesRunsCommandsAndReportsResults() throws Exception {
        try (MockSite site = new MockSite(SECRET)) {
            List<ConsoleSync.Command> ran = new ArrayList<>();
            AtomicLong now = new AtomicLong(1_000_000);
            ConsoleLog log = new ConsoleLog(100);
            log.add(5, "INFO", "hello");
            boolean[] first = { true };
            site.route("console", s -> {
                if (first[0]) { first[0] = false; return MockSite.Reply.ok("{\"commands\":[{\"id\":\"" + ID1 + "\",\"command\":\"say hi\"},{\"id\":\"\",\"command\":\"bad\"}],\"nextSeconds\":2}"); }
                return MockSite.Reply.ok("{\"commands\":[],\"nextSeconds\":20}");
            });
            ApiConfig cfg = new ApiConfig(site.url(), "main", SECRET, Duration.ofSeconds(2), Duration.ofSeconds(5), "test");
            ConsoleSync sync = new ConsoleSync(new ApiClient(cfg), log, true, ran::add, now::get);
            Check.yes(sync.tickIfDue(), "first trip starts");
            waitFor(() -> !ran.isEmpty());
            Check.eq(List.of(new ConsoleSync.Command(ID1, "say hi")), ran);
            Map<String, Object> body = site.requestsTo("console").get(0).body();
            Check.eq("hello", Json.objects(body, "lines").get(0).get("text"));
            Thread.sleep(100);
            Check.no(sync.tickIfDue(), "not due again straight away");
            sync.result(ID1, false, "Unknown command");
            Check.yes(sync.tickIfDue(), "a finished command is reported soon");
            waitFor(() -> site.requestsTo("console").size() == 2);
            Map<String, Object> second = site.requestsTo("console").get(1).body();
            Check.eq(Boolean.FALSE, Json.objects(second, "results").get(0).get("ok"));
            Check.eq("Unknown command", Json.objects(second, "results").get(0).get("error"));
        }
    }

    void testAnUnreachableWebsiteKeepsTheLinesForLater() throws Exception {
        AtomicLong now = new AtomicLong(1_000_000);
        ConsoleLog log = new ConsoleLog(100);
        log.add(5, "INFO", "keep me");
        ApiConfig cfg = new ApiConfig("http://127.0.0.1:1", "main", SECRET, Duration.ofSeconds(1), Duration.ofSeconds(1), "test");
        ConsoleSync sync = new ConsoleSync(new ApiClient(cfg), log, true, c -> { throw new AssertionError("no command expected"); }, now::get);
        Check.yes(sync.tickIfDue(), "trip starts");
        waitFor(() -> log.size() == 1);
        Check.eq("keep me", log.drain(1).get(0).text());
    }

    private static void waitFor(java.util.function.BooleanSupplier c) throws Exception {
        long end = System.currentTimeMillis() + 5000;
        while (!c.getAsBoolean()) { if (System.currentTimeMillis() > end) throw new AssertionError("timed out"); Thread.sleep(20); }
    }
}
