package com.novavault.core;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.BooleanSupplier;

class SyncServiceTest {
    static final String SECRET = SignerTest.SECRET;

    final AtomicLong now = new AtomicLong(1_800_000_000_000L);
    final UUID player = UUID.randomUUID();
    final Set<UUID> online = Collections.synchronizedSet(new HashSet<>());
    final List<String> commands = Collections.synchronizedList(new ArrayList<>());
    final List<String> logs = Collections.synchronizedList(new ArrayList<>());
    final List<String> earned = Collections.synchronizedList(new ArrayList<>());
    final List<String> delivered = Collections.synchronizedList(new ArrayList<>());
    final List<String> votes = Collections.synchronizedList(new ArrayList<>());

    final SyncService.Platform platform = new SyncService.Platform() {
        public void log(String level, String message) { logs.add(level + ": " + message); }
        public void runOnMain(Runnable task) { task.run(); }
        public boolean runCommand(String command) { commands.add(command); return true; }
        public boolean isOnline(UUID id) { return online.contains(id); }
        public Set<UUID> onlineUuids() { return Set.copyOf(online); }
        public String serverVersion() { return "Paper test"; }
        public boolean onlineMode() { return false; }
    };

    final SyncService.Listener listener = new SyncService.Listener() {
        public void onTokensEarned(UUID id, long awarded, long balance) { earned.add(awarded + "/" + balance); }
        public void onRewardDelivered(UUID id, String product) { delivered.add(product); }
        public void onVoteProcessed(String username, String service, long awarded, long balance) { votes.add(username + "/" + service + "/" + awarded + "/" + balance); }
    };

    Settings settings(String url) throws Exception {
        return Settings.load(new SettingsTest.MapView().set("api.url", url).set("api.secret", SECRET)
                .set("earning.seconds-per-token", 60));
    }

    SyncService service(MockSite site, Path dir) throws Exception {
        Settings s = settings(site.url());
        return new SyncService(s, new ApiClient(s.toApiConfig("test")), platform, listener, dir, "test", now::get);
    }

    static void await(BooleanSupplier cond, String what) throws InterruptedException {
        for (int i = 0; i < 400; i++) {
            if (cond.getAsBoolean()) return;
            Thread.sleep(25);
        }
        throw new AssertionError("timed out waiting for " + what);
    }

    /** Plays one active minute-per-iteration for `minutes`. */
    void playMinutes(SyncService svc, int minutes) {
        for (int i = 0; i < minutes * 6; i++) {
            now.addAndGet(10_000);
            svc.activity(player);
            svc.tick();
        }
    }

    void respondOk(MockSite site) {
        site.route("join", s -> MockSite.Reply.ok("{\"balance\":0,\"linked\":false,\"playtimeTotalSeconds\":0}"));
        site.route("playtime", s -> MockSite.Reply.ok("{\"replayed\":false,\"tokensAwarded\":10,\"balance\":10,\"secondsPerToken\":60}"));
    }

    void testPlaytimeSurvivesAnOutageAndIsSentExactlyOnceWithTheSameKey() throws Exception {
        try (MockSite site = new MockSite(SECRET)) {
            AtomicReference<Boolean> down = new AtomicReference<>(true);
            respondOk(site);
            site.route("playtime", s -> down.get() ? MockSite.Reply.error(503, "INTERNAL", "down")
                    : MockSite.Reply.ok("{\"replayed\":false,\"tokensAwarded\":10,\"balance\":10,\"secondsPerToken\":60}"));
            Path dir = Files.createTempDirectory("ts-sync");
            try (SyncService svc = service(site, dir)) {
                online.add(player);
                svc.playerJoined(player, "Steve");
                playMinutes(svc, 10);
                svc.playerQuit(player);
                await(() -> svc.status().queued() == 1, "playtime queued");

                svc.sendOutbox();                                     // site is down
                Check.eq(1, svc.status().queued());
                Check.no(svc.status().connected(), "reported as disconnected");
                int attempts = site.requestsTo("playtime").size();
                svc.sendOutbox();                                     // inside the backoff window: no hammering
                Check.eq(attempts, site.requestsTo("playtime").size());

                down.set(false);
                now.addAndGet(10 * 60_000);                           // backoff elapsed
                svc.sendOutbox();
                Check.eq(0, svc.status().queued());
                Check.eq(List.of("10/10"), earned);
                Set<Object> keys = new HashSet<>();
                site.requestsTo("playtime").forEach(r -> keys.add(r.body().get("idempotencyKey")));
                Check.eq("every retry reuses the same key", 1, keys.size());
                Check.eq(600L, site.requestsTo("playtime").get(0).body().get("eligibleSeconds"));
            }
        }
    }

    void testPlaytimeSurvivesTheServerStoppingDuringAnOutage() throws Exception {
        try (MockSite site = new MockSite(SECRET)) {
            respondOk(site);
            site.route("playtime", s -> MockSite.Reply.error(503, "INTERNAL", "down"));
            Path dir = Files.createTempDirectory("ts-sync");
            SyncService first = service(site, dir);
            online.add(player);
            first.playerJoined(player, "Steve");
            playMinutes(first, 5);
            first.close();                                            // server shutting down mid-session
            Check.yes(Files.size(dir.resolve("outbox.jsonl")) > 0, "saved to disk");

            site.route("playtime", s -> MockSite.Reply.ok("{\"replayed\":false,\"tokensAwarded\":5,\"balance\":5,\"secondsPerToken\":60}"));
            try (SyncService second = service(site, dir)) {           // next boot
                Check.eq(1, second.status().queued());
                second.sendOutbox();
                Check.eq(0, second.status().queued());
                Check.eq(300L, site.requestsTo("playtime").get(site.requestsTo("playtime").size() - 1).body().get("eligibleSeconds"));
            }
        }
    }

    void testAPermanentlyRefusedReportIsSetAsideNotRetriedForever() throws Exception {
        try (MockSite site = new MockSite(SECRET)) {
            respondOk(site);
            site.route("playtime", s -> MockSite.Reply.error(409, "OVERLAPPING_PERIOD", "overlap"));
            Path dir = Files.createTempDirectory("ts-sync");
            try (SyncService svc = service(site, dir)) {
                online.add(player);
                svc.playerJoined(player, "Steve");
                playMinutes(svc, 2);
                svc.playerQuit(player);
                await(() -> svc.status().queued() == 1, "queued");
                svc.sendOutbox();
                Check.eq(0, svc.status().queued());
                Check.yes(Files.readString(dir.resolve("outbox-rejected.jsonl")).contains("OVERLAPPING_PERIOD"), "dead letter");
            }
        }
    }

    String rewardJson() {
        return "{\"rewards\":[{\"rewardId\":\"rw-1\",\"purchaseId\":\"pu-1\",\"mcUuid\":\"" + player + "\",\"username\":\"Steve\","
                + "\"productName\":\"Diamond Pack\",\"commands\":[\"give {player} diamond 5\"],\"commandsCompleted\":0,\"attempts\":1}]}";
    }

    void testARewardIsDeliveredOnceEvenWhenTheConfirmationIsLostAndTheSiteOffersItAgain() throws Exception {
        try (MockSite site = new MockSite(SECRET)) {
            AtomicReference<Boolean> ackDown = new AtomicReference<>(true);
            site.route("rewards/claim", s -> MockSite.Reply.ok(rewardJson()));
            site.route("rewards/ack", s -> ackDown.get() ? MockSite.Reply.error(503, "INTERNAL", "down")
                    : MockSite.Reply.ok("{\"replayed\":false,\"status\":\"DELIVERED\"}"));
            Path dir = Files.createTempDirectory("ts-sync");
            try (SyncService svc = service(site, dir)) {
                online.add(player);
                svc.pollRewards();
                await(() -> site.requestsTo("rewards/ack").size() >= 1, "first ack attempt");
                Check.eq(List.of("give Steve diamond 5"), commands);

                svc.pollRewards();                                    // the site offers it again
                Thread.sleep(300);
                Check.eq("never run twice", 1, commands.size());

                ackDown.set(false);
                svc.resendDecisions();
                await(() -> !delivered.isEmpty(), "delivery confirmed");
                Check.eq(List.of("Diamond Pack"), delivered);
                Check.eq(1, commands.size());
                Check.eq("DELIVERED", site.requestsTo("rewards/ack").get(site.requestsTo("rewards/ack").size() - 1).body().get("outcome"));
            }
        }
    }

    void testARestartBetweenDeliveryAndConfirmationNeitherRepeatsNorForgets() throws Exception {
        try (MockSite site = new MockSite(SECRET)) {
            AtomicReference<Boolean> ackDown = new AtomicReference<>(true);
            site.route("rewards/claim", s -> MockSite.Reply.ok(rewardJson()));
            site.route("rewards/ack", s -> ackDown.get() ? MockSite.Reply.error(503, "INTERNAL", "down")
                    : MockSite.Reply.ok("{\"replayed\":false,\"status\":\"DELIVERED\"}"));
            Path dir = Files.createTempDirectory("ts-sync");
            SyncService first = service(site, dir);
            online.add(player);
            first.pollRewards();
            await(() -> site.requestsTo("rewards/ack").size() >= 1, "ack attempt");
            first.close();                                            // crash/restart before the website was told

            ackDown.set(false);
            try (SyncService second = service(site, dir)) {
                second.recover();
                second.pollRewards();                                 // offered again after the restart
                Thread.sleep(300);
                Check.eq("not repeated after restart", 1, commands.size());
                second.resendDecisions();
                await(() -> site.requestsTo("rewards/ack").stream().anyMatch(r -> r.body().get("outcome").equals("DELIVERED")
                        && site.requestsTo("rewards/ack").size() >= 2), "recovered confirmation");
            }
        }
    }

    void testNoRewardPollWhenNobodyIsOnline() throws Exception {
        try (MockSite site = new MockSite(SECRET)) {
            site.route("rewards/claim", s -> MockSite.Reply.ok("{\"rewards\":[]}"));
            try (SyncService svc = service(site, Files.createTempDirectory("ts-sync"))) {
                online.clear();
                svc.pollRewards();
                Thread.sleep(150);
                Check.eq(0, site.requestsTo("rewards/claim").size());
            }
        }
    }

    static void until(java.util.function.BooleanSupplier c, String what) throws Exception {
        long end = System.currentTimeMillis() + 5000;
        while (!c.getAsBoolean()) { if (System.currentTimeMillis() > end) throw new AssertionError("timed out waiting for: " + what); Thread.sleep(20); }
    }

    void testAVoteIsSavedFirstSentWithAStableKeyAndSurvivesAnOutage() throws Exception {
        Path dir = Files.createTempDirectory("ts-vote");
        try (MockSite site = new MockSite(SECRET)) {
            respondOk(site);
            site.route("vote", seen -> MockSite.Reply.error(503, "INTERNAL", "down"));
            String key1;
            try (SyncService svc = service(site, dir)) {
                svc.submitVote("Alex_1", "listA", "1800000000", "1.2.3.4");
                svc.submitVote("Alex_1", "listA", "1800000000", "1.2.3.4");   // the list delivered it twice
                until(() -> site.requestsTo("vote").size() >= 1, "the vote is attempted");
                Check.eq("nothing is reported as paid while the site is down", 0, votes.size());
                Check.eq("a duplicate delivery is one queued vote, not two", 1, svc.status().queued());
                key1 = (String) site.requestsTo("vote").get(0).body().get("idempotencyKey");
            }
            site.route("vote", seen -> MockSite.Reply.ok("{\"awarded\":2,\"balance\":9,\"replayed\":false}"));
            try (SyncService svc = service(site, dir)) {   // "restart": the vote was kept on disk
                Check.eq(1, svc.status().queued());
                now.addAndGet(10 * 60_000);
                svc.sendOutbox();
                Check.eq("the vote is paid after the restart and the listener hears about it", List.of("Alex_1/listA/2/9"), votes);
                Check.eq(0, svc.status().queued());
            }
            String key2 = (String) site.requestsTo("vote").get(site.requestsTo("vote").size() - 1).body().get("idempotencyKey");
            Check.eq("the retry uses the very same idempotency key", key1, key2);
        }
    }
}
