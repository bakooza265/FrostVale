package com.novavault.core;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;

/** A stand-in website that verifies every signature exactly as the real backend does. */
final class MockSite implements AutoCloseable {
    record Reply(int status, String body) {
        static Reply ok(String dataJson) { return new Reply(200, "{\"ok\":true,\"data\":" + dataJson + "}"); }
        static Reply error(int status, String code, String message) {
            return new Reply(status, "{\"ok\":false,\"error\":{\"code\":\"" + code + "\",\"message\":\"" + message + "\"}}");
        }
    }

    record Seen(String route, Map<String, Object> body, Map<String, String> headers) {}

    final String secret;
    final HttpServer server;
    final List<Seen> seen = Collections.synchronizedList(new ArrayList<>());
    final Map<String, Function<Seen, Reply>> routes = new HashMap<>();
    volatile long skewMs = 0;
    volatile int healthStatus = 200;

    MockSite(String secret) throws IOException {
        this.secret = secret;
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/", this::handle);
        server.start();
    }

    String url() { return "http://127.0.0.1:" + server.getAddress().getPort(); }

    void route(String name, Function<Seen, Reply> f) { routes.put(name, f); }

    List<Seen> requestsTo(String route) {
        synchronized (seen) { return seen.stream().filter(s -> s.route().equals(route)).toList(); }
    }

    private void handle(HttpExchange ex) throws IOException {
        byte[] body = ex.getRequestBody().readAllBytes();
        Map<String, String> h = new HashMap<>();
        ex.getRequestHeaders().forEach((k, v) -> h.put(k.toLowerCase(), v.get(0)));
        String path = ex.getRequestURI().getPath();
        if (ex.getRequestMethod().equals("GET") && path.equals("/api/health")) {   // like the real site: no signature needed
            byte[] hb = ("{\"ok\":" + (healthStatus == 200) + "}").getBytes(StandardCharsets.UTF_8);
            ex.sendResponseHeaders(healthStatus, hb.length); ex.getResponseBody().write(hb); ex.close(); return;
        }
        String route = path.startsWith("/api/server/") ? path.substring("/api/server/".length()) : path;
        String expected = Signer.sign(secret, h.getOrDefault("x-ts-server", ""), ex.getRequestMethod(), path,
                Long.parseLong(h.getOrDefault("x-ts-timestamp", "0")), h.getOrDefault("x-ts-nonce", ""), body);
        Reply reply;
        Seen s = null;
        if (!expected.equals(h.get("x-ts-signature"))) {
            reply = Reply.error(401, "UNAUTHORIZED", "Server authentication failed: invalid signature");
        } else {
            s = new Seen(route, Json.parseObject(new String(body, StandardCharsets.UTF_8)), h);
            seen.add(s);
            Function<Seen, Reply> f = routes.get(route);
            reply = f == null ? Reply.error(404, "NOT_FOUND", "Unknown endpoint") : f.apply(s);
        }
        byte[] out = reply.body().getBytes(StandardCharsets.UTF_8);
        ex.getResponseHeaders().add("Content-Type", "application/json");
        ex.sendResponseHeaders(reply.status(), out.length);
        ex.getResponseBody().write(out);
        ex.close();
    }

    @Override public void close() { server.stop(0); }
}
