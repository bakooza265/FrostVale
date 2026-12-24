package com.novavault.core;

import java.nio.file.Files;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicLong;

/**
 * End-to-end run of the plugin core against a REAL website backend and database.
 * args: url secret username linkCode productId   (see e2e/e2e.sh)
 */
public final class E2E {
    static int failures = 0;

    static void check(String what, boolean ok) {
        System.out.println((ok ? "  PASS " : "  FAIL ") + what);
        if (!ok) failures++;
    }

    static Map<String, Object> m(Object... kv) {
        Map<String, Object> out = new LinkedHashMap<>();
        for (int i = 0; i < kv.length; i += 2) out.put((String) kv[i], kv[i + 1]);
        return out;
    }

    static void await(java.util.function.BooleanSupplier c, String what) throws InterruptedException {
        for (int i = 0; i < 400 && !c.getAsBoolean(); i++) Thread.sleep(25);
        check(what, c.getAsBoolean());
    }

    public static void main(String[] a) throws Exception {
        String url = a[0], secret = a[1], username = a[2], linkCode = a[3], productId = a[4];
        UUID player = UUID.randomUUID();
        AtomicLong now = new AtomicLong(System.currentTimeMillis() - 4 * 3600_000L);
        final long initial = now.get();
        Set<UUID> online = Collections.synchronizedSet(new java.util.HashSet<>());
        List<String> commands = Collections.synchronizedList(new ArrayList<>());
        List<String> earned = Collections.synchronizedList(new ArrayList<>());
        List<String> delivered = Collections.synchronizedList(new ArrayList<>());

        ConfigView cfg = new ConfigView() {
            public String getString(String p, String d) {
                return switch (p) { case "api.url" -> url; case "api.secret" -> secret; case "api.server-name" -> "e2e"; default -> d; };
            }
            public int getInt(String p, int d) { return d; }
            public boolean getBoolean(String p, boolean d) { return d; }
            public List<String> getStringList(String p) { return List.of(); }
        };
        Settings settings = Settings.load(cfg);
        SyncService.Platform platform = new SyncService.Platform() {
            public void log(String l, String msg) { System.out.println("    [" + l + "] " + msg); }
            public void runOnMain(Runnable r) { r.run(); }
            public boolean runCommand(String c) { commands.add(c); return true; }
            public boolean isOnline(UUID id) { return online.contains(id); }
            public Set<UUID> onlineUuids() { return Set.copyOf(online); }
            public String serverVersion() { return "e2e"; }
            public boolean onlineMode() { return false; }
        };
        SyncService.Listener listener = new SyncService.Listener() {
            public void onTokensEarned(UUID id, long n, long bal) { earned.add(n + "/" + bal); }
            public void onRewardDelivered(UUID id, String p) { delivered.add(p); }
        };
        ApiClient api = new ApiClient(settings.toApiConfig("e2e"));
        try (SyncService svc = new SyncService(settings, api, platform, listener, Files.createTempDirectory("ts-e2e"), "e2e", now::get)) {

            Map<String, Object> hello = api.postAndWait("hello", m("pluginVersion", "e2e", "onlineMode", false, "secondsPerToken", 3600), 15);
            check("hello: backend knows this server and the earning rate", "e2e".equals(hello.get("serverName")) && Json.num(hello, "secondsPerToken", 0) == 3600);

            online.add(player);
            svc.playerJoined(player, username);
            Thread.sleep(500);
            for (int i = 0; i < 61 * 6; i++) { now.addAndGet(10_000); svc.activity(player); svc.tick(); }
            svc.playerQuit(player);
            await(() -> svc.status().queued() == 1, "61 minutes of playtime queued on disk");
            svc.sendOutbox();
            check("playtime delivered; queue empty", svc.status().queued() == 0);
            check("player was told about the earned token", earned.equals(List.of("1/1")));
            Map<String, Object> bal = api.postAndWait("balance", m("mcUuid", player.toString()), 15);
            check("backend balance is 1 token, 61 min recorded", Json.num(bal, "balance", -1) == 1 && Json.num(bal, "playtimeTotalSeconds", -1) == 3660);

            Map<String, Object> pt = m("mcUuid", player.toString(), "username", username, "idempotencyKey", "e2e-dup-" + UUID.randomUUID(),
                    "eligibleSeconds", 3600, "afkSeconds", 0, "periodStart", java.time.Instant.ofEpochMilli(initial - 3 * 3600_000L).toString(),
                    "periodEnd", java.time.Instant.ofEpochMilli(initial - 2 * 3600_000L).toString(), "secondsPerToken", 3600);
            Map<String, Object> first = api.postAndWait("playtime", pt, 15);
            Map<String, Object> second = api.postAndWait("playtime", pt, 15);
            check("a repeated playtime report awards nothing more", !Json.bool(first, "replayed", true) && Json.bool(second, "replayed", false)
                    && Json.num(second, "balance", -1) == Json.num(first, "balance", -2));

            ApiException refused = null;
            try { api.postAndWait("purchase", m("mcUuid", player.toString(), "productId", productId, "idempotencyKey", "e2e-early-" + UUID.randomUUID()), 15); }
            catch (ApiException e) { refused = e; }
            check("purchase refused until the account is linked", refused != null && refused.code().equals("ACCOUNT_NOT_LINKED"));

            Map<String, Object> link = api.postAndWait("confirm", m("mcUuid", player.toString(), "username", username, "onlineMode", false, "code", linkCode), 15);
            check("/confirmt code links the account", "LINKED".equals(link.get("kind")));

            Map<String, Object> shop = api.postAndWait("shop", m(), 15);
            check("shop lists the product without commands", Json.stringify(shop).contains("E2E Diamond") && !Json.stringify(shop).contains("give {player}"));

            long before = Json.num(api.postAndWait("balance", m("mcUuid", player.toString()), 15), "balance", -1);
            String key = "e2e-buy-" + UUID.randomUUID();
            Map<String, Object> buy = api.postAndWait("purchase", m("mcUuid", player.toString(), "productId", productId, "idempotencyKey", key), 15);
            Map<String, Object> buyAgain = api.postAndWait("purchase", m("mcUuid", player.toString(), "productId", productId, "idempotencyKey", key), 15);
            check("purchase charged once (second identical request is a replay)", Json.num(buy, "balance", -1) == before - 1
                    && Json.bool(buyAgain, "replayed", false) && Json.num(buyAgain, "balance", -1) == before - 1);

            svc.pollRewards();
            await(() -> !delivered.isEmpty(), "reward claimed, delivered in-game and confirmed to the website");
            check("the reward command ran exactly once, with the player's name substituted", commands.equals(List.of("give " + username + " diamond 1")));
            svc.pollRewards();
            Thread.sleep(400);
            check("polling again delivers nothing more", commands.size() == 1);

            Map<String, Object> give = api.postAndWait("admin", m("action", "give", "target", m("username", username.toLowerCase()), "amount", 5,
                    "idempotencyKey", "e2e-admin-" + UUID.randomUUID(), "actorName", "E2E"), 15);
            check("in-game admin give works and is audited server-side", Json.num(give, "balance", -1) == before - 1 + 5);
            Map<String, Object> top = api.postAndWait("top", m("limit", 5), 15);
            check("leaderboard shows the player", Json.stringify(top).contains(username));
            Map<String, Object> hist = api.postAndWait("history", m("mcUuid", player.toString(), "limit", 10), 15);
            check("history has playtime, purchase and admin entries", Json.objects(hist, "rows").size() >= 3);

            ApiClient wrong = new ApiClient(new ApiConfig(url, "e2e", "x".repeat(40), settings.connectTimeout, settings.requestTimeout, "e2e"));
            ApiException bad = null;
            try { wrong.postAndWait("hello", m("onlineMode", false), 15); } catch (ApiException e) { bad = e; }
            check("a wrong secret is rejected by the real backend", bad != null && bad.status() == 401 && !bad.isPermanent());
        }
        System.out.println(failures == 0 ? "\nE2E OK" : "\nE2E FAILED (" + failures + ")");
        System.exit(failures == 0 ? 0 : 1);
    }
}
