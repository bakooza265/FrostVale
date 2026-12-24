package com.novavault.core;

import java.io.IOException;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Future;
import java.util.concurrent.ScheduledThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.function.LongSupplier;

/**
 * Ties the core together and runs it OFF the server thread: playtime measurement, the durable
 * outbox with retries, reward claiming/delivery/acknowledgement, and the website heartbeat.
 * The only thing that touches the game thread is {@link Platform#runOnMain} for commands.
 */
public final class SyncService implements AutoCloseable {

    /** Everything the core needs from the game server. */
    public interface Platform {
        void log(String level, String message);          // INFO, WARN, ERROR
        void runOnMain(Runnable task);
        boolean runCommand(String command);              // main thread only
        boolean isOnline(UUID id);                       // main thread only
        Set<UUID> onlineUuids();                         // any thread: a snapshot
        String serverVersion();
        boolean onlineMode();
    }

    /** Notifications for the game layer (all called from background threads). */
    public interface Listener {
        default void onTokensEarned(UUID id, long awarded, long balance) {}
        default void onPlayerInfo(UUID id, PlayerInfo info) {}
        default void onRewardDelivered(UUID id, String productName) {}
        default void onRewardProblem(UUID id, String productName, String outcome, String detail) {}
        /** A queued vote was accepted by the website. awarded is 0 when the player voted on that site too recently. */
        default void onVoteProcessed(String username, String serviceName, long awarded, long balance) {}
    }

    public record Status(boolean connected, String lastError, int queued, int online) {}

    private static final long TICK_MS = 10_000;

    private final Settings settings;
    private final ApiClient api;
    private final Platform platform;
    private final Listener listener;
    private final LongSupplier clock;
    private final String pluginVersion;
    private final PlaytimeTracker tracker;
    private final Outbox outbox;
    private final RewardJournal journal;
    private final RewardExecutor executor;
    private final BalanceCache cache = new BalanceCache();
    private final Map<String, ClaimedReward> inFlight = new ConcurrentHashMap<>();
    private final ScheduledThreadPoolExecutor scheduler;
    private final Object sendLock = new Object();
    private volatile boolean connected;
    private volatile String lastError = "not connected yet";
    private volatile int secondsPerToken;
    private volatile boolean closed;

    public SyncService(Settings settings, ApiClient api, Platform platform, Listener listener,
                       Path dataDir, String pluginVersion, LongSupplier clock) throws IOException {
        this.settings = settings;
        this.api = api;
        this.platform = platform;
        this.listener = listener;
        this.clock = clock;
        this.pluginVersion = pluginVersion;
        this.secondsPerToken = settings.secondsPerToken;
        this.tracker = new PlaytimeTracker(settings.afkEnabled, settings.afkTimeoutSeconds * 1000L,
                settings.flushIntervalSeconds * 1000L, TICK_MS * 6);
        this.tracker.setZonePercent(settings.afkZoneEnabled ? settings.afkZonePercent : 0);
        this.outbox = new Outbox(dataDir, m -> platform.log("WARN", m));
        this.journal = new RewardJournal(dataDir, settings.journalFsync, m -> platform.log("WARN", m));
        this.executor = new RewardExecutor(journal, settings.blockedCommands, settings.allowRankLinks);
        this.scheduler = new ScheduledThreadPoolExecutor(2, r -> {
            Thread t = new Thread(r, "NovaVault-sync");
            t.setDaemon(true);
            return t;
        });
    }

    public ApiClient api() { return api; }
    public BalanceCache cache() { return cache; }
    public int secondsPerToken() { return secondsPerToken; }
    public Status status() { return new Status(connected, lastError, outbox.size(), tracker.onlineCount()); }

    /**
     * Rewards whose outcome the website was never told (crash, outage) are reported again, and
     * remembered as "in flight" so the website offering them again cannot make them run twice.
     * Must run once at startup, before any delivery.
     */
    public void recover() {
        for (Decision d : journal.recover()) {
            platform.log("WARN", "Recovered unconfirmed reward " + d.rewardId() + " -> " + d.outcome());
            inFlight.putIfAbsent(d.rewardId(), placeholder(d.rewardId()));
        }
    }

    public void start() {
        recover();
        every(this::heartbeat, 0, 60);
        every(this::tick, 10, 10);
        every(this::collectDue, 15, 15);
        every(this::sendOutbox, 5, 10);
        every(this::pollRewards, 3, settings.pollIntervalSeconds);
        every(this::resendDecisions, 2, 10);
    }

    private void every(Runnable task, long initialSeconds, long periodSeconds) {
        scheduler.scheduleWithFixedDelay(() -> {
            try {
                if (!closed) task.run();
            } catch (Throwable t) {
                platform.log("ERROR", "Background task failed: " + t);
            }
        }, initialSeconds, periodSeconds, TimeUnit.SECONDS);
    }

    // ---------------------------------------------------------------- players

    public void playerJoined(UUID id, String name) {
        tracker.join(id, name, clock.getAsLong());
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("mcUuid", id.toString());
        body.put("username", name);
        api.post("join", body).whenComplete((data, err) -> {
            if (err != null) { noteFailure(ApiClient.unwrap(err)); return; }
            PlayerInfo info = new PlayerInfo(Json.num(data, "balance", 0), Json.bool(data, "linked", false),
                    Json.num(data, "playtimeTotalSeconds", 0), clock.getAsLong(), Json.str(data, "rank", ""),
                    Json.str(data, "rankDisplay", ""), Json.bool(data, "rankAnimated", false));
            cache.put(id, info);
            listener.onPlayerInfo(id, info);
        });
    }

    public void playerQuit(UUID id) {
        PlaytimeBlock b = tracker.leave(id, clock.getAsLong());
        cache.remove(id);
        if (b != null && !closed) scheduler.execute(() -> enqueue(b));
    }

    public void activity(UUID id) { tracker.activity(id, clock.getAsLong()); }

    /** Pauses or resumes earning for one online player (e.g. while on a lobby server of a proxy network). */
    public void setPaused(UUID id, boolean paused) { tracker.setPaused(id, paused, clock.getAsLong()); }

    public void setZonePercent(int percent) { tracker.setZonePercent(percent); }
    public void inZone(UUID id, boolean in) { tracker.setInZone(id, in, clock.getAsLong()); }
    public boolean isInZone(UUID id) { return tracker.inZone(id); }

    public void setAfkSource(PlaytimeTracker.AfkSource source) { tracker.setAfkSource(source); }

    /** Answer of the other plugin's AFK placeholder for a player. */
    public void externalAfk(UUID id, boolean afk) { tracker.setExternalAfk(id, afk, clock.getAsLong()); }

    public boolean isAfk(UUID id) { return tracker.isAfk(id, clock.getAsLong()); }

    // ---------------------------------------------------------------- playtime pipeline

    /** Normally run by the scheduler; public so tools and tests can drive it. */
    public void tick() { tracker.tick(clock.getAsLong()); }

    private void collectDue() {
        for (PlaytimeBlock b : tracker.drainDue(clock.getAsLong())) enqueue(b);
    }

    private void enqueue(PlaytimeBlock b) {
        try {
            outbox.add(b.idempotencyKey(), "playtime", b.toRequest(settings.secondsPerToken), clock.getAsLong());
        } catch (IOException e) {
            platform.log("ERROR", "Cannot save playtime to disk (" + e.getMessage() + "); " + b.eligibleSeconds() + "s for " + b.username() + " may be lost");
        }
    }

    /** Sends queued requests in order; stops at the first temporary failure. */
    public void sendOutbox() {
        synchronized (sendLock) {
            long now = clock.getAsLong();
            for (Outbox.Entry e : outbox.due(now, 25)) {
                try {
                    Map<String, Object> data = api.postAndWait(e.route, e.body, settings.requestTimeout.toSeconds() + 5);
                    outbox.complete(e);
                    markConnected();
                    afterPlaytime(e, data);
                    afterVote(e, data);
                } catch (ApiException ex) {
                    if (ex.isPermanent()) {
                        platform.log("WARN", "The website rejected a queued " + e.route + " (" + ex.code() + ": " + ex.getMessage() + "); saved to outbox-rejected.jsonl");
                        try { outbox.reject(e, ex.code() + ": " + ex.getMessage()); } catch (IOException io) { platform.log("ERROR", io.getMessage()); }
                    } else {
                        outbox.retryLater(e, now, ex.retryAfterSeconds() * 1000);
                        noteFailure(ex);
                        return; // the site is unreachable: don't hammer it, keep the rest queued
                    }
                } catch (IOException io) {
                    platform.log("ERROR", "Outbox file error: " + io.getMessage());
                    return;
                }
            }
        }
    }

    /**
     * A vote from a list site (delivered by Votifier). Saved to disk first, then sent; the key comes from the vote itself,
     * so a duplicate delivery or a retry can never pay twice.
     */
    public void submitVote(String username, String serviceName, String timestamp, String address) {
        String key = "vote-" + Signer.sha256Hex((serviceName + "\n" + username.toLowerCase() + "\n" + timestamp + "\n" + address).getBytes(java.nio.charset.StandardCharsets.UTF_8)).substring(0, 40);
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("username", username);
        body.put("serviceName", serviceName);
        body.put("idempotencyKey", key);
        try {
            outbox.add(key, "vote", body, clock.getAsLong());
        } catch (IOException e) {
            platform.log("ERROR", "Cannot save a vote from " + username + " on " + serviceName + " to disk: " + e.getMessage());
            return;
        }
        if (!closed) scheduler.execute(this::sendOutbox);
    }

    private void afterVote(Outbox.Entry e, Map<String, Object> data) {
        if (!"vote".equals(e.route)) return;
        try {
            listener.onVoteProcessed(Json.str(e.body, "username", ""), Json.str(e.body, "serviceName", ""),
                    Json.num(data, "awarded", 0), Json.num(data, "balance", 0));
        } catch (RuntimeException ex) { platform.log("WARN", "Vote listener failed: " + ex); }
    }

    private void afterPlaytime(Outbox.Entry e, Map<String, Object> data) {
        if (!"playtime".equals(e.route)) return;
        String uuid = Json.str(e.body, "mcUuid", "");
        long balance = Json.num(data, "balance", -1);
        long awarded = Json.num(data, "tokensAwarded", 0);
        secondsPerToken = (int) Json.num(data, "secondsPerToken", secondsPerToken);
        try {
            UUID id = UUID.fromString(uuid);
            if (balance >= 0) cache.setBalance(id, balance, clock.getAsLong());
            if (awarded > 0 && !Json.bool(data, "replayed", false)) listener.onTokensEarned(id, awarded, balance);
        } catch (IllegalArgumentException ignored) {
            // malformed uuid in an old entry: nothing to notify
        }
    }

    // ---------------------------------------------------------------- rewards

    /** Normally run by the scheduler. */
    public void pollRewards() {
        Set<UUID> online = platform.onlineUuids();
        if (online.isEmpty()) return;
        List<String> ids = new ArrayList<>();
        for (UUID u : online) ids.add(u.toString());
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("onlineUuids", ids);
        body.put("limit", 20);
        api.post("rewards/claim", body).whenComplete((data, err) -> {
            if (err != null) { noteFailure(ApiClient.unwrap(err)); return; }
            markConnected();
            for (Map<String, Object> m : Json.objects(data, "rewards")) {
                ClaimedReward r;
                try {
                    r = ClaimedReward.fromJson(m);
                } catch (RuntimeException ex) {
                    platform.log("ERROR", "Ignoring a malformed reward from the website: " + ex.getMessage());
                    continue;
                }
                if (inFlight.putIfAbsent(r.rewardId(), r) != null) continue; // already being handled
                platform.runOnMain(() -> deliverOnMain(r));
            }
        });
    }

    private void deliverOnMain(ClaimedReward r) {
        Decision d;
        platform.log("INFO", "Delivering '" + r.productName() + "' to " + r.username() + " (" + r.commands().size() + " command(s))");
        try {
            d = executor.deliver(r, platform::runCommand, platform::isOnline);
        } catch (RuntimeException e) {
            platform.log("ERROR", "Reward " + r.rewardId() + " not delivered: " + e.getMessage());
            inFlight.remove(r.rewardId());
            return;
        }
        platform.log(Decision.DELIVERED.equals(d.outcome()) ? "INFO" : "WARN",
                "Delivery of '" + r.productName() + "' to " + r.username() + ": " + d.outcome() + (d.error() == null || d.error().isEmpty() ? "" : " (" + d.error() + ")"));
        if (!closed) scheduler.execute(() -> sendDecision(d));
    }

    /** Is this console command on the owner's never-run list? Used for rank commands too. */
    public boolean isBlocked(String command) {
        return RewardExecutor.isBlockedCommand(settings.blockedCommands, settings.allowRankLinks, command);
    }

    /** Normally run by the scheduler. */
    public void resendDecisions() {
        for (Decision d : journal.decided()) sendDecision(d);
    }

    private void sendDecision(Decision d) {
        try {
            api.postAndWait("rewards/ack", d.toRequest(), settings.requestTimeout.toSeconds() + 5);
            journal.acked(d.rewardId());
            markConnected();
            finish(d);
        } catch (ApiException ex) {
            if (ex.isPermanent()) {
                platform.log("WARN", "The website refused the report for reward " + d.rewardId() + " (" + ex.code() + ": " + ex.getMessage() + ")");
                journal.acked(d.rewardId());
                inFlight.remove(d.rewardId());
            } else {
                noteFailure(ex); // stays journaled; resendDecisions() retries
            }
        }
    }

    private void finish(Decision d) {
        ClaimedReward r = inFlight.remove(d.rewardId());
        if (r == null || r.mcUuid() == null) return;
        switch (d.outcome()) {
            case Decision.DELIVERED -> listener.onRewardDelivered(r.mcUuid(), r.productName());
            case Decision.FAILED, Decision.UNCERTAIN -> listener.onRewardProblem(r.mcUuid(), r.productName(), d.outcome(), d.error());
            default -> { /* RELEASED: it simply goes back to the queue */ }
        }
    }

    private static ClaimedReward placeholder(String rewardId) {
        return new ClaimedReward(rewardId, "", null, "", "", List.of(), 0);
    }

    // ---------------------------------------------------------------- connection

    private void heartbeat() {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("pluginVersion", pluginVersion);
        body.put("serverVersion", platform.serverVersion());
        body.put("onlineMode", platform.onlineMode());
        body.put("secondsPerToken", settings.secondsPerToken);
        api.post("hello", body).whenComplete((data, err) -> {
            if (err != null) { noteFailure(ApiClient.unwrap(err)); return; }
            secondsPerToken = (int) Json.num(data, "secondsPerToken", secondsPerToken);
            markConnected();
        });
    }

    private void markConnected() {
        if (!connected) platform.log("INFO", "Connected to the website.");
        connected = true;
        lastError = "";
    }

    private void noteFailure(ApiException e) {
        String msg = e.code() + ": " + e.getMessage();
        if (connected || !msg.equals(lastError)) {
            String hint = hintFor(e);
            platform.log("WARN", "Website connection problem: " + msg + hint + ". Playtime keeps being saved and will be sent when it recovers.");
        }
        connected = false;
        lastError = msg;
    }

    /** Plain-English "what to check" for the console. */
    static String hintFor(ApiException e) {
        int st = e.status();
        if (st == 401) return " (check api.secret: it must be exactly the website's NOVAVAULT_SERVER_SECRET, and this machine's clock must be correct)";
        if (st == 402 || "LICENSE_REQUIRED".equals(e.code())) return " (the website has no valid license: the website owner must open Admin > License on the website and enter a license key. Nothing is lost; earning continues once it is fixed)";
        if (st == 404) return " (check api.url: it must be only your website address, like https://your-site.vercel.app, and the website must be deployed)";
        if (st == 0) return " (the website cannot be reached: check api.url, that the website is online, and open https://YOUR-SITE/api/health in a browser)";
        if (st >= 500) return " (the website is up but has a problem, usually the database: open https://YOUR-SITE/api/health in a browser)";
        return "";
    }

    // ---------------------------------------------------------------- shutdown

    @Override
    public void close() {
        if (closed) return;
        long now = clock.getAsLong();
        for (PlaytimeBlock b : tracker.drainAll(now)) enqueue(b); // synchronously: this is the last chance
        closed = true;
        try {
            Future<?> last = scheduler.submit(this::sendOutbox);   // one best-effort delivery attempt
            last.get(4, TimeUnit.SECONDS);
        } catch (Exception ignored) {
            // anything unsent stays in outbox.jsonl and goes out on the next start
        }
        scheduler.shutdownNow();
        api.close();
    }
}
