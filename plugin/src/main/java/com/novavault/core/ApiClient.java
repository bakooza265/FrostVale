package com.novavault.core;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.HttpTimeoutException;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionException;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.function.LongSupplier;

/**
 * Signed JSON-over-HTTPS client for the website's /api/server/* endpoints. Everything is
 * asynchronous: nothing here may ever be called in a way that blocks the server thread.
 */
public final class ApiClient {
    private final ApiConfig cfg;
    private final HttpClient http;
    private final LongSupplier clock;
    private final String origin;

    public ApiClient(ApiConfig cfg) {
        // HTTP/1.1 on purpose: the default client tries an "Upgrade: h2c" handshake on plain http://,
        // and several servers (Node among them) then drop the POST body. Requests are tiny anyway.
        this(cfg, HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).connectTimeout(cfg.connectTimeout()).build(),
                System::currentTimeMillis);
    }

    public ApiClient(ApiConfig cfg, HttpClient http, LongSupplier clock) {
        this.cfg = cfg;
        this.http = http;
        this.clock = clock;
        URI base = URI.create(cfg.baseUrl());
        this.origin = base.getScheme() + "://" + base.getRawAuthority();
    }

    /** Completes with the response's "data" object, or exceptionally with an {@link ApiException}. */
    public CompletableFuture<Map<String, Object>> post(String route, Map<String, Object> body) {
        final String path = "/api/server/" + route;
        final byte[] payload = Json.stringify(body).getBytes(StandardCharsets.UTF_8);
        final long ts = clock.getAsLong();
        final String nonce = Signer.nonce();
        final String signature = Signer.sign(cfg.secret(), cfg.serverName(), "POST", path, ts, nonce, payload);

        HttpRequest request = HttpRequest.newBuilder(URI.create(origin + path))
                .timeout(cfg.requestTimeout())
                .header("Content-Type", "application/json")
                .header("Accept", "application/json")
                .header("User-Agent", "NovaVault-Plugin/" + cfg.pluginVersion())
                .header("X-TS-Server", cfg.serverName())
                .header("X-TS-Timestamp", Long.toString(ts))
                .header("X-TS-Nonce", nonce)
                .header("X-TS-Signature", signature)
                .header("X-Request-Id", UUID.randomUUID().toString())
                .POST(HttpRequest.BodyPublishers.ofByteArray(payload))
                .build();

        return http.sendAsync(request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8))
                .handle((response, error) -> {
                    if (error != null) throw new CompletionException(translate(error));
                    return parse(response.statusCode(), response.body(), response.headers().firstValue("retry-after").orElse(null));
                });
    }

    /**
     * A plain-English connection check for /tokens admin test: (1) can the website be reached and is it a healthy NovaVault,
     * (2) does it accept this server's signature. Blocks, so call it from a background thread only. Never throws.
     */
    public java.util.List<String> diagnose() {
        java.util.List<String> out = new java.util.ArrayList<>();
        out.add("Website address in config.yml: " + origin);
        boolean reached = false;
        try {
            HttpRequest r = HttpRequest.newBuilder(URI.create(origin + "/api/health")).timeout(cfg.requestTimeout()).GET().build();
            HttpResponse<String> resp = http.send(r, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            String body = resp.body() == null ? "" : resp.body().replaceAll("\\s+", " ");
            if (body.length() > 200) body = body.substring(0, 200) + "...";
            int st = resp.statusCode();
            if (st == 200) { out.add("Step 1 OK: the website is online and healthy."); reached = true; }
            else if (st == 503) { out.add("Step 1 PROBLEM: the website is online but not set up (" + body + "). Fix DATABASE_URL / NOVAVAULT_SERVER_SECRET in Vercel and redeploy."); reached = true; }
            else if (st == 404) out.add("Step 1 PROBLEM: that address answers, but there is no NovaVault there (HTTP 404). Check api.url, and on Vercel check that the latest deployment says 'Ready' (a failed build leaves nothing, or an old version, online).");
            else out.add("Step 1 PROBLEM: the website answered HTTP " + st + ". " + body);
        } catch (IOException e) {
            out.add("Step 1 FAILED: cannot reach the website (" + e.getClass().getSimpleName() + ": " + e.getMessage() + "). Check api.url for typos (it must start with https://), and that this machine can go online.");
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            out.add("Step 1 interrupted.");
        } catch (RuntimeException e) {
            out.add("Step 1 FAILED: api.url is not a valid web address (" + e.getMessage() + ").");
        }
        if (!reached) { out.add("Step 2 skipped."); return out; }
        try {
            Map<String, Object> body = new java.util.LinkedHashMap<>();
            body.put("onlineMode", false);
            Map<String, Object> d = postAndWait("hello", body, 20);
            out.add("Step 2 OK: the website accepted this server's secret (server name '" + cfg.serverName() + "', "
                    + Json.num(d, "secondsPerToken", 0) + " seconds per token).");
        } catch (ApiException e) {
            out.add("Step 2 FAILED: " + e.getMessage() + SyncService.hintFor(e));
            if (e.status() == 401) out.add("Tip: copy the secret again with no spaces or quote marks at the ends. In Vercel, change NOVAVAULT_SERVER_SECRET, then redeploy, because Vercel only reads it at deploy time.");
        }
        return out;
    }

    /** Releases the connection threads (needed when the plugin is unloaded and reloaded, e.g. by PlugManX). */
    public void close() {
        try { http.close(); } catch (RuntimeException ignored) { }
    }

    /** Blocking convenience for background threads only. */
    public Map<String, Object> postAndWait(String route, Map<String, Object> body, long timeoutSeconds) throws ApiException {
        try {
            return post(route, body).get(timeoutSeconds, TimeUnit.SECONDS);
        } catch (ExecutionException e) {
            throw unwrap(e.getCause());
        } catch (TimeoutException e) {
            throw new ApiException("NETWORK", 0, "Timed out waiting for the website");
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new ApiException("NETWORK", 0, "Interrupted");
        }
    }

    public static ApiException unwrap(Throwable t) {
        while (t instanceof CompletionException && t.getCause() != null) t = t.getCause();
        if (t instanceof ApiException a) return a;
        return new ApiException("INTERNAL", 0, String.valueOf(t.getMessage()));
    }

    private static ApiException translate(Throwable t) {
        while (t instanceof CompletionException && t.getCause() != null) t = t.getCause();
        if (t instanceof ApiException a) return a;
        if (t instanceof HttpTimeoutException) return new ApiException("NETWORK", 0, "The website did not answer in time");
        if (t instanceof IOException) return new ApiException("NETWORK", 0, "Cannot reach the website: " + t.getMessage());
        if (t instanceof IllegalArgumentException) return new ApiException("CONFIG", 0, "Bad API configuration: " + t.getMessage());
        return new ApiException("NETWORK", 0, "Request failed: " + t);
    }

    private static Map<String, Object> parse(int status, String text, String retryAfterHeader) {
        Map<String, Object> json;
        try {
            json = Json.parseObject(text);
        } catch (RuntimeException e) {
            throw new CompletionException(new ApiException("BAD_RESPONSE", status == 200 ? 502 : status,
                    "The website returned something that is not a NovaVault API response (HTTP " + status + ")"));
        }
        if (Json.bool(json, "ok", false)) return Json.obj(json, "data");
        Map<String, Object> err = Json.obj(json, "error");
        long retry = Json.num(err, "retryAfterSeconds", 0);
        if (retry == 0 && retryAfterHeader != null) {
            try { retry = Long.parseLong(retryAfterHeader.trim()); } catch (NumberFormatException ignored) { /* ignore */ }
        }
        throw new CompletionException(new ApiException(
                Json.str(err, "code", "ERROR"), status, Json.str(err, "message", "Request failed (HTTP " + status + ")"), retry));
    }
}
