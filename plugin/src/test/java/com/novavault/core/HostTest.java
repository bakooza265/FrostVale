package com.novavault.core;

import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/** The platform-neutral host, driven through a fake platform and a fake website (signing is covered by the real end-to-end run). */
class HostTest {
    static final class Site implements AutoCloseable {
        final HttpServer srv;
        final List<String> routes = Collections.synchronizedList(new ArrayList<>());
        Site() throws Exception {
            srv = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
            srv.createContext("/api/server/", ex -> {
                String route = ex.getRequestURI().getPath().substring("/api/server/".length());
                String body = new String(ex.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
                routes.add(route + " " + body);
                String data = switch (route) {
                    case "hello" -> "{\"serverName\":\"t\",\"secondsPerToken\":3600}";
                    case "balance" -> "{\"balance\":42,\"playtimeTotalSeconds\":7200,\"linked\":false}";
                    case "redeem" -> body.contains("MAINCODE") ? "{\"tokens\":10,\"balance\":52,\"eventName\":\"\",\"tokenName\":\"coins\"}" : "{\"tokens\":5,\"balance\":5,\"eventName\":\"Halloween\",\"tokenName\":\"Pumpkins\"}";
                    case "daily" -> body.contains("aaaaaaaa-0000") ? "{\"claimed\":false,\"reward\":0,\"streak\":3,\"balance\":9,\"nextInSeconds\":5400}" : "{\"claimed\":true,\"reward\":4,\"streak\":2,\"balance\":46,\"nextInSeconds\":3600}";
                    case "pay" -> body.contains("Broke") ? null : "{\"sent\":10,\"received\":9,\"fee\":1,\"balance\":32,\"toName\":\"Alex\"}";
                    case "rewards/claim" -> "{\"rewards\":[]}";
                    case "skin" -> "{\"result\":\"NONE\"}";
                    default -> "{}";
                };
                if (data == null) {
                    byte[] err = "{\"ok\":false,\"error\":{\"code\":\"INSUFFICIENT_FUNDS\",\"message\":\"Not enough tokens\"}}".getBytes(StandardCharsets.UTF_8);
                    ex.getResponseHeaders().add("content-type", "application/json");
                    ex.sendResponseHeaders(409, err.length); ex.getResponseBody().write(err); ex.close(); return;
                }
                byte[] out = ("{\"ok\":true,\"data\":" + data + "}").getBytes(StandardCharsets.UTF_8);
                ex.getResponseHeaders().add("content-type", "application/json");
                ex.sendResponseHeaders(200, out.length);
                ex.getResponseBody().write(out); ex.close();
            });
            srv.start();
        }
        String url() { return "http://127.0.0.1:" + srv.getAddress().getPort(); }
        public void close() { srv.stop(0); }
    }

    static final class Bridge implements Host.Bridge {
        final List<String> told = Collections.synchronizedList(new ArrayList<>());
        final Set<UUID> online = ConcurrentHashMap.newKeySet();
        volatile boolean immediate;
        public void log(String l, String m) { }
        public void runOnMain(Runnable r) { r.run(); }
        public Host.Cancel later(Runnable r, int s) { if (immediate) r.run(); return () -> { }; }
        public Host.Cancel repeat(Runnable r, int s) { return () -> { }; }
        public boolean runConsole(String c) { return true; }
        public Set<UUID> onlineUuids() { return online; }
        public int maxPlayers() { return 20; }
        public String serverVersion() { return "test"; }
        public boolean onlineMode() { return false; }
        public void tell(UUID p, String t) { told.add(t); }
    }

    record Who(String name, UUID uuid, List<String> out, Set<String> perms) implements Host.Sender {
        public boolean has(String n) { return perms.contains(n); }
        public void tell(String t) { out.add(t); }
    }

    static void waitFor(java.util.function.BooleanSupplier c) throws InterruptedException { for (int i = 0; i < 200 && !c.getAsBoolean(); i++) Thread.sleep(25); }

    static Host host(Site site, Bridge b, String extra) throws Exception {
        String yaml = "api:\n  url: \"" + site.url() + "\"\n  server-name: test\n  secret: \"0123456789abcdef0123456789abcdef\"\n" + extra;
        return new Host(b, SimpleYaml.parse(yaml), Files.createTempDirectory("ts-host"), "test", "test");
    }

    void testBalanceAndMainCurrencyCodeAndEventVoucher() throws Exception {
        try (Site site = new Site()) {
            Bridge b = new Bridge();
            try (Host h = host(site, b, "")) {
                Check.yes(h.ready(), "host starts: " + h.startupProblems());
                Who p = new Who("Steve", UUID.randomUUID(), Collections.synchronizedList(new ArrayList<>()), Set.of("novavault.use", "novavault.redeem"));
                h.run(p, "tokens", new String[0]);
                waitFor(() -> p.out().size() >= 2);
                Check.yes(p.out().get(0).contains("42") && p.out().get(0).contains("2h 0m"), "balance text: " + p.out());
                Check.yes(p.out().get(1).contains("create an account"), "not-linked tip: " + p.out());
                h.run(p, "redeem", new String[]{"maincode"});
                waitFor(() -> p.out().size() >= 3);
                Check.yes(p.out().get(2).contains("Code redeemed") && p.out().get(2).contains("coins"), "main code: " + p.out());
                h.run(p, "redeem", new String[]{"HALLOWEENV-ABCD-EFGH"});
                waitFor(() -> p.out().size() >= 4);
                Check.yes(p.out().get(3).contains("Pumpkins") && p.out().get(3).contains("Halloween"), "event voucher: " + p.out());
            }
        }
    }

    void testDailyAndPayGoThroughTheWebsiteAndAreCheckedHere() throws Exception {
        if (ExtrasLoader.load() == null) return;   // a lite build has no extras: covered by testLiteBuildSaysSo
        try (Site site = new Site()) {
            try (Host h = host(site, new Bridge(), "")) {
                Who p = new Who("Steve", UUID.randomUUID(), Collections.synchronizedList(new ArrayList<>()), Set.of("novavault.use", "novavault.daily", "novavault.pay"));
                h.run(p, "daily", new String[0]);
                waitFor(() -> p.out().size() >= 1);
                Check.yes(p.out().get(0).contains("+&e4") && p.out().get(0).contains("Streak"), "daily text: " + p.out());
                Who again = new Who("Eve", UUID.fromString("aaaaaaaa-0000-0000-0000-000000000001"), Collections.synchronizedList(new ArrayList<>()), Set.of("novavault.daily"));
                h.run(again, "daily", new String[0]);
                waitFor(() -> again.out().size() >= 1);
                Check.yes(again.out().get(0).contains("already claimed") && again.out().get(0).contains("1h 30m"), "second claim text: " + again.out());
                h.run(p, "tokens", new String[]{"pay", "Alex", "10"});
                waitFor(() -> p.out().size() >= 2);
                Check.yes(p.out().get(1).contains("Alex") && p.out().get(1).contains("&e9"), "pay text: " + p.out());
                h.run(p, "tokens", new String[]{"pay", "Broke", "10"});
                waitFor(() -> p.out().size() >= 3);
                Check.yes(p.out().get(2).contains("Not enough tokens"), "pay refused text: " + p.out());
                int before = site.routes.size();
                h.run(p, "tokens", new String[]{"pay", "Alex", "-5"});
                h.run(p, "tokens", new String[]{"pay", "Alex"});
                h.run(p, "tokens", new String[]{"pay", "bad name!", "5"});
                waitFor(() -> p.out().size() >= 6);
                Check.eq(before, site.routes.size());   // bad input never reaches the website
                Check.yes(p.out().get(3).contains("Usage"), "usage: " + p.out());
                Who noPerm = new Who("Bob", UUID.randomUUID(), Collections.synchronizedList(new ArrayList<>()), Set.of("novavault.use"));
                h.run(noPerm, "tokens", new String[]{"pay", "Alex", "5"});
                Check.yes(noPerm.out().get(0).contains("do not have permission"), "pay needs its permission: " + noPerm.out());
            }
        }
    }

    void testLiteBuildSaysSo() throws Exception {
        if (ExtrasLoader.load() != null) return;   // only meaningful when the extras are not compiled in (run-core-tests.sh lite)
        try (Site site = new Site()) {
            try (Host h = host(site, new Bridge(), "")) {
                Who p = new Who("Steve", UUID.randomUUID(), Collections.synchronizedList(new ArrayList<>()), Set.of("novavault.use", "novavault.daily", "novavault.pay"));
                h.run(p, "daily", new String[0]);
                h.run(p, "tokens", new String[]{"pay", "Alex", "5"});
                Check.eq(2, p.out().size());
                Check.yes(p.out().get(0).contains("does not include") && p.out().get(1).contains("does not include"), "lite message: " + p.out());
                Check.yes(site.routes.stream().noneMatch((r) -> r.startsWith("daily") || r.startsWith("pay")), "nothing sent to the website: " + site.routes);
            }
        }
    }

    void testPermissionsRenamedWordsAndCooldown() throws Exception {
        try (Site site = new Site()) {
            Bridge b = new Bridge();
            try (Host h = host(site, b, "commands:\n  tokens:\n    name: coins\n    cooldown-seconds: 60\nsubcommands:\n  shop: [store]\n")) {
                Check.eq("coins", h.commands().commands.get("tokens").name());
                Who nobody = new Who("Alex", UUID.randomUUID(), Collections.synchronizedList(new ArrayList<>()), Set.of());
                h.run(nobody, "tokens", new String[0]);
                Check.yes(nobody.out().get(0).contains("do not have permission"), "no permission: " + nobody.out());
                Who p = new Who("Steve", UUID.randomUUID(), Collections.synchronizedList(new ArrayList<>()), Set.of("novavault.use"));
                h.run(p, "tokens", new String[]{"store"});
                Check.yes(p.out().get(0).contains("/shop"), "renamed sub-command: " + p.out());
                h.run(p, "tokens", new String[]{"store"});
                Check.yes(p.out().get(1).contains("wait"), "cooldown: " + p.out());
                Who admin = new Who("Op", UUID.randomUUID(), Collections.synchronizedList(new ArrayList<>()), Set.of("novavault.use"));
                h.run(admin, "tokens", new String[]{"admin", "give", "x", "5"});
                Check.yes(admin.out().get(0).contains("do not have permission"), "admin needs its permission: " + admin.out());
            }
        }
    }

    void testBadConfigDoesNotStartAndSaysWhy() throws Exception {
        Bridge b = new Bridge();
        try (Host h = new Host(b, SimpleYaml.parse("api:\n  url: ftp://x\n"), Files.createTempDirectory("ts-host"), "test", "test")) {
            Check.no(h.ready(), "not ready");
            Check.yes(!h.startupProblems().isEmpty(), "problems listed");
            Who p = new Who("S", UUID.randomUUID(), new ArrayList<>(), Set.of("novavault.use"));
            h.run(p, "tokens", new String[0]);
            Check.yes(p.out().get(0).contains("not set up"), "friendly text: " + p.out());
        }
    }

    void testJoinSendsTheHeartbeatAndSkinThroughTheSite() throws Exception {
        try (Site site = new Site()) {
            Bridge b = new Bridge();
            try (Host h = host(site, b, "")) {
                UUID id = UUID.randomUUID();
                b.online.add(id);
                h.playerJoined(id, "Steve", "abc");
                waitFor(() -> site.routes.stream().anyMatch(r -> r.startsWith("join ")));
                Check.yes(site.routes.stream().anyMatch(r -> r.startsWith("join ") && r.contains("Steve")), "join reported: " + site.routes);
            }
        }
    }

    void testSkinsRestorerSkinIsSentAndAskedAgainWhenNothingFound() throws Exception {
        try (Site site = new Site()) {
            Bridge b = new Bridge(); b.immediate = true;
            try (Host h = host(site, b, "")) {
                UUID id = UUID.randomUUID(); b.online.add(id);
                net.skinsrestorer.api.SkinsRestorerProvider.STORAGE = (u, n) -> java.util.Optional.of(() -> "SR-VALUE");
                h.playerJoined(id, "Steve", "profile-value");
                waitFor(() -> site.routes.stream().filter(r -> r.startsWith("skin ")).count() >= 3);
                long skins = site.routes.stream().filter(r -> r.startsWith("skin ")).count();
                Check.eq(3L, skins);   // website said NONE every time: 1 try + 2 retries, then stop
                Check.yes(site.routes.stream().filter(r -> r.startsWith("skin ")).allMatch(r -> r.contains("SR-VALUE") && !r.contains("profile-value")), "SkinsRestorer wins: " + site.routes);
                site.routes.clear();
                net.skinsrestorer.api.SkinsRestorerProvider.STORAGE = (u, n) -> java.util.Optional.empty();
                UUID id2 = UUID.randomUUID(); b.online.add(id2);
                h.playerJoined(id2, "Alex", "profile-value");
                waitFor(() -> site.routes.stream().anyMatch(r -> r.startsWith("skin ")));
                Check.yes(site.routes.stream().anyMatch(r -> r.startsWith("skin ") && r.contains("profile-value")), "falls back to the platform profile: " + site.routes);
            }
        }
    }

    void testExcludedServersPauseEarningAndTellThePlayerOnce() throws Exception {
        try (Site site = new Site()) {
            Bridge b = new Bridge();
            try (Host h = host(site, b, "earning:\n  excluded-servers: [lobby, Limbo]\n")) {
                UUID id = UUID.randomUUID(); b.online.add(id);
                h.playerJoined(id, "Steve", null);
                h.serverChanged(id, "survival");   // normal server: nothing to say
                Check.eq(0, b.told.size());
                h.serverChanged(id, "LOBBY");      // case does not matter
                Check.eq(1, b.told.size());
                Check.yes(b.told.get(0).contains("does not earn"), "excluded notice: " + b.told);
                h.serverChanged(id, "limbo");      // from one excluded server to another: no repeat
                Check.eq(1, b.told.size());
                h.serverChanged(id, "survival");
                Check.eq(2, b.told.size());
                Check.yes(b.told.get(1).contains("earns tokens again"), "back notice: " + b.told);
            }
            try (Host h = host(site, b, "earning:\n  excluded-servers: [lobby]\n  server-notices: false\n")) {
                b.told.clear();
                UUID id = UUID.randomUUID(); b.online.add(id);
                h.playerJoined(id, "Alex", null);
                h.serverChanged(id, "lobby");
                Check.eq(0, b.told.size());       // notices can be switched off
            }
        }
    }

    void testPlatformsDefaultConfigReadsCleanly() throws Exception {
        SimpleYaml y = SimpleYaml.parse(Files.readString(java.nio.file.Path.of("../platforms/config.yml")));
        Check.eq(0, CommandSettings.load(y).warnings.size());
        Check.yes(y.getStringList("rewards.blocked-commands").contains("op"), "blocked list present");
        Check.eq("novavault.admin.give", y.getString("permissions.admin-give", ""));
    }

    void testToSectionAndAllows() throws Exception {
        String sec = ThreadedBridge.toSection("&6Hi &lthere");
        Check.yes(sec.contains("\u00a7x\u00a7f\u00a7f\u00a7a\u00a7a\u00a70\u00a70Hi") && sec.contains("\u00a7lthere") && !sec.contains("&"), "gold as hex, bold kept: " + sec);
        try (Site site = new Site()) {
            try (Host h = host(site, new Bridge(), "mod-admins:\n  - Boss\n")) {
                Check.yes(h.allows("novavault.admin.give", "Boss", false), "mod-admin gets admin");
                Check.yes(h.allows("novavault.admin.give", "Console", true), "console gets admin");
                Check.no(h.allows("novavault.admin.give", "Steve", false), "others do not");
                Check.yes(h.allows("novavault.use", "Steve", false), "players get player commands");
            }
        }
    }

    void testLegacyColoursBecomePieces() {
        List<LegacyText.Piece> p = LegacyText.parse("&6Hi &lthere &#ff8800x&r!");
        Check.eq("Hi ", p.get(0).text()); Check.eq("#ffaa00", p.get(0).color());
        Check.yes(p.get(1).bold(), "bold"); Check.eq("#ff8800", p.get(2).color()); Check.eq(null, p.get(3).color());
        Check.eq("a&​b", LegacyText.fill("{x}", Map.of("x", "a&b")));
        Check.eq("Hello world", LegacyText.plain("&aHello &bworld"));
    }
}
