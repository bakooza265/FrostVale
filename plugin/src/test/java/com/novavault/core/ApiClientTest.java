package com.novavault.core;

import java.time.Duration;
import java.util.Map;
import java.util.concurrent.ExecutionException;

class ApiClientTest {
    static final String SECRET = SignerTest.SECRET;

    ApiClient client(String url, Duration timeout) {
        ApiConfig cfg = new ApiConfig(url, "main", SECRET, Duration.ofSeconds(2), timeout, "test");
        return new ApiClient(cfg);
    }

    void testSendsASignedRequestTheSiteAccepts() throws Exception {
        try (MockSite site = new MockSite(SECRET)) {
            site.route("hello", s -> MockSite.Reply.ok("{\"secondsPerToken\":3600}"));
            Map<String, Object> data = client(site.url(), Duration.ofSeconds(5)).postAndWait("hello", Map.of("onlineMode", true), 10);
            Check.eq(3600L, data.get("secondsPerToken"));
            MockSite.Seen s = site.requestsTo("hello").get(0);
            Check.eq("main", s.headers().get("x-ts-server"));
            Check.eq(Boolean.TRUE, s.body().get("onlineMode"));
            Check.yes(s.headers().get("x-request-id") != null, "request id");
            Check.yes(s.headers().get("user-agent").startsWith("NovaVault-Plugin/"), "user agent");
        }
    }

    /** Regression: "Upgrade: h2c" made Node servers drop the request body, so signatures never matched. */
    void testNeverAsksForAnHttp2Upgrade() throws Exception {
        try (MockSite site = new MockSite(SECRET)) {
            site.route("hello", s -> MockSite.Reply.ok("{}"));
            client(site.url(), Duration.ofSeconds(5)).postAndWait("hello", Map.of("a", "b"), 10);
            Map<String, String> h = site.requestsTo("hello").get(0).headers();
            Check.no(h.containsKey("upgrade"), "no Upgrade header");
            Check.no(String.valueOf(h.get("connection")).toLowerCase().contains("upgrade"), "no Connection: Upgrade");
        }
    }

    void testEveryRequestUsesAFreshNonce() throws Exception {
        try (MockSite site = new MockSite(SECRET)) {
            site.route("hello", s -> MockSite.Reply.ok("{}"));
            ApiClient c = client(site.url() + "/", Duration.ofSeconds(5));   // trailing slash is fine
            c.postAndWait("hello", Map.of(), 10);
            c.postAndWait("hello", Map.of(), 10);
            Check.no(site.requestsTo("hello").get(0).headers().get("x-ts-nonce").equals(site.requestsTo("hello").get(1).headers().get("x-ts-nonce")), "nonce reused");
        }
    }

    void testUnlicensedWebsiteNeverMakesTheOutboxThrowDataAway() {
        ApiException e = new ApiException("LICENSE_REQUIRED", 402, "NovaVault is not licensed", 0);
        Check.yes(e.keepForRetry() && !e.isPermanent(), "402 must keep queued playtime");
        Check.yes(SyncService.hintFor(e).contains("Admin > License"), "hint tells the owner what to do");
    }

    void testWrongSecretIsReportedAsAnAuthenticationProblemToKeepForRetry() throws Exception {
        try (MockSite site = new MockSite("another-secret-another-secret-another-secret")) {
            ApiException e = Check.throwsA(ApiException.class, () -> client(site.url(), Duration.ofSeconds(5)).postAndWait("hello", Map.of(), 10));
            Check.eq("UNAUTHORIZED", e.code());
            Check.yes(e.keepForRetry(), "auth problems must never discard data");
        }
    }

    void testMapsErrorsToRetryOrGiveUp() throws Exception {
        try (MockSite site = new MockSite(SECRET)) {
            site.route("conflict", s -> MockSite.Reply.error(409, "INSUFFICIENT_FUNDS", "Not enough tokens"));
            site.route("limited", s -> new MockSite.Reply(429, "{\"ok\":false,\"error\":{\"code\":\"RATE_LIMITED\",\"message\":\"slow down\",\"retryAfterSeconds\":42}}"));
            site.route("down", s -> new MockSite.Reply(503, "<html>maintenance</html>"));
            site.route("garbage", s -> new MockSite.Reply(200, "not json"));
            ApiClient c = client(site.url(), Duration.ofSeconds(5));

            ApiException a = Check.throwsA(ApiException.class, () -> c.postAndWait("conflict", Map.of(), 10));
            Check.eq("INSUFFICIENT_FUNDS", a.code());
            Check.yes(a.isPermanent(), "409 is final");
            ApiException b = Check.throwsA(ApiException.class, () -> c.postAndWait("limited", Map.of(), 10));
            Check.yes(b.keepForRetry() && b.retryAfterSeconds() == 42, "429 retry-after");
            ApiException d = Check.throwsA(ApiException.class, () -> c.postAndWait("down", Map.of(), 10));
            Check.yes(d.keepForRetry(), "5xx retried: " + d.code());
            ApiException g = Check.throwsA(ApiException.class, () -> c.postAndWait("garbage", Map.of(), 10));
            Check.eq("BAD_RESPONSE", g.code());
            Check.yes(g.keepForRetry(), "garbage 200 retried");
        }
    }

    void testNetworkFailuresAreRetryable() throws Exception {
        MockSite site = new MockSite(SECRET);
        String url = site.url();
        site.close();                                   // nothing listens any more
        ApiException e = Check.throwsA(ApiException.class, () -> client(url, Duration.ofSeconds(2)).postAndWait("hello", Map.of(), 10));
        Check.eq("NETWORK", e.code());
        Check.yes(e.keepForRetry(), "connection refused is temporary");
    }

    void testASlowSiteTimesOutInsteadOfHanging() throws Exception {
        try (MockSite site = new MockSite(SECRET)) {
            site.route("slow", s -> { try { Thread.sleep(1500); } catch (InterruptedException ignored) { /* test */ } return MockSite.Reply.ok("{}"); });
            long t0 = System.nanoTime();
            ApiException e = Check.throwsA(ApiException.class, () -> client(site.url(), Duration.ofMillis(300)).postAndWait("slow", Map.of(), 10));
            Check.eq("NETWORK", e.code());
            Check.yes((System.nanoTime() - t0) / 1_000_000 < 1400, "returned before the server answered");
        }
    }

    void testFuturesCompleteExceptionallyWithApiException() throws Exception {
        try (MockSite site = new MockSite(SECRET)) {
            site.route("nope", s -> MockSite.Reply.error(400, "VALIDATION", "bad"));
            ExecutionException e = Check.throwsA(ExecutionException.class, () -> client(site.url(), Duration.ofSeconds(5)).post("nope", Map.of()).get());
            Check.eq("VALIDATION", ApiClient.unwrap(e.getCause()).code());
        }
    }

    void testDiagnoseExplainsEachProblemInPlainEnglish() throws Exception {
        try (MockSite site = new MockSite(SECRET)) {
            site.route("hello", s -> MockSite.Reply.ok("{\"secondsPerToken\":1800}"));
            String all = String.join("\n", client(site.url(), Duration.ofSeconds(5)).diagnose());
            Check.yes(all.contains("Step 1 OK") && all.contains("Step 2 OK") && all.contains("1800"), all);

            ApiConfig wrong = new ApiConfig(site.url(), "main", "another-secret-another-secret-another", Duration.ofSeconds(2), Duration.ofSeconds(5), "test");
            String bad = String.join("\n", new ApiClient(wrong).diagnose());
            Check.yes(bad.contains("Step 1 OK") && bad.contains("Step 2 FAILED") && bad.contains("NOVAVAULT_SERVER_SECRET"), bad);

            site.healthStatus = 404;
            String nf = String.join("\n", client(site.url(), Duration.ofSeconds(5)).diagnose());
            Check.yes(nf.contains("Step 1 PROBLEM") && nf.contains("Ready") && nf.contains("Step 2 skipped"), nf);
        }
        String down = String.join("\n", client("http://127.0.0.1:1", Duration.ofSeconds(2)).diagnose());
        Check.yes(down.contains("Step 1 FAILED") && down.contains("api.url"), down);
    }
}
