package com.novavault.core;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Measures eligible playtime. Pure logic with an injected clock (all times are epoch millis
 * passed in), so it is fully testable.
 *
 * - Only players currently online accumulate time; leaving ends the session.
 * - With AFK detection on, time after {@code afkTimeoutMs} without activity is AFK, not eligible.
 * - A single tick can only add up to {@code maxGapMs}, so a frozen or suspended server never
 *   credits the pause as playtime.
 * - Output is whole seconds; sub-second remainders carry into the next block.
 */
public final class PlaytimeTracker {
    private static final class Session {
        String username;
        long periodStartMs;
        long lastTickMs;
        long lastActivityMs;
        long eligibleMs;
        long afkMs;
        boolean externalAfk;
        /** true while the player is somewhere that does not earn (a lobby on a proxy network): time counts as not eligible, regardless of AFK settings. */
        boolean paused;
        /** true while the player is in an AFK zone: all time counts, but only at {@code zonePercent} of normal speed. */
        boolean inZone;
    }

    private final boolean afkEnabled;
    private final long afkTimeoutMs;
    private final long flushIntervalMs;
    private final long maxGapMs;
    /** Where AFK comes from: the plugin's own idle timer, another plugin's placeholder, or either. */
    public enum AfkSource { IDLE, EXTERNAL, EITHER }
    private AfkSource afkSource = AfkSource.IDLE;
    private final Map<UUID, Session> sessions = new HashMap<>();
    /** 0 = no AFK zones. Otherwise 1..100: how much of the time spent in a zone counts toward tokens. */
    private int zonePercent = 0;

    public PlaytimeTracker(boolean afkEnabled, long afkTimeoutMs, long flushIntervalMs, long maxGapMs) {
        this.afkEnabled = afkEnabled;
        this.afkTimeoutMs = afkTimeoutMs;
        this.flushIntervalMs = flushIntervalMs;
        this.maxGapMs = maxGapMs;
    }

    public synchronized void setZonePercent(int percent) { this.zonePercent = Math.max(0, Math.min(100, percent)); }

    /** The player entered or left an AFK zone. Time in a zone counts at the zone rate whether the player is idle or not. */
    public synchronized void setInZone(UUID id, boolean inZone, long nowMs) {
        Session s = sessions.get(id);
        if (s == null || s.inZone == inZone) return;
        accumulate(s, nowMs);
        s.inZone = inZone;
    }

    public synchronized boolean inZone(UUID id) { Session s = sessions.get(id); return s != null && s.inZone; }

    public synchronized void setAfkSource(AfkSource source) { this.afkSource = source; }

    /** Result of the other plugin's AFK placeholder for one player (only used when the source is EXTERNAL or EITHER). */
    public synchronized void setExternalAfk(UUID id, boolean afk, long nowMs) {
        Session s = sessions.get(id);
        if (s == null || s.externalAfk == afk) return;
        accumulate(s, nowMs);   // time up to now is judged by the old answer
        s.externalAfk = afk;
    }

    /** Time while paused is reported like AFK time (never earns). Used for backend servers that should not earn tokens. */
    public synchronized void setPaused(UUID id, boolean paused, long nowMs) {
        Session s = sessions.get(id);
        if (s == null || s.paused == paused) return;
        accumulate(s, nowMs);   // time up to now is judged by the old state
        s.paused = paused;
    }

    public synchronized void join(UUID id, String username, long nowMs) {
        Session s = new Session();
        s.username = username;
        s.periodStartMs = nowMs;
        s.lastTickMs = nowMs;
        s.lastActivityMs = nowMs;
        sessions.put(id, s);
    }

    /** Ends the session and returns whatever is still unreported (empty if nothing eligible). */
    public synchronized PlaytimeBlock leave(UUID id, long nowMs) {
        Session s = sessions.remove(id);
        if (s == null) return null;
        accumulate(s, nowMs);
        return block(id, s, nowMs);
    }

    public synchronized void activity(UUID id, long nowMs) {
        Session s = sessions.get(id);
        if (s != null && nowMs > s.lastActivityMs) s.lastActivityMs = nowMs;
    }

    /** Call regularly (every few seconds) for all online players. */
    public synchronized void tick(long nowMs) {
        for (Session s : sessions.values()) accumulate(s, nowMs);
    }

    /** Blocks for sessions whose current period has reached the flush interval. */
    public synchronized List<PlaytimeBlock> drainDue(long nowMs) {
        List<PlaytimeBlock> out = new ArrayList<>();
        for (Map.Entry<UUID, Session> e : sessions.entrySet()) {
            Session s = e.getValue();
            if (nowMs - s.periodStartMs >= flushIntervalMs) {
                accumulate(s, nowMs);
                PlaytimeBlock b = block(e.getKey(), s, nowMs);
                if (b != null) out.add(b);
            }
        }
        return out;
    }

    /** Server shutdown: everything outstanding, sessions stay registered. */
    public synchronized List<PlaytimeBlock> drainAll(long nowMs) {
        List<PlaytimeBlock> out = new ArrayList<>();
        for (Map.Entry<UUID, Session> e : sessions.entrySet()) {
            accumulate(e.getValue(), nowMs);
            PlaytimeBlock b = block(e.getKey(), e.getValue(), nowMs);
            if (b != null) out.add(b);
        }
        return out;
    }

    public synchronized boolean isAfk(UUID id, long nowMs) {
        Session s = sessions.get(id);
        return s != null && afkEnabled && isAfkNow(s, nowMs);
    }

    public synchronized int onlineCount() { return sessions.size(); }

    private boolean isAfkNow(Session s, long nowMs) {
        boolean idle = afkSource != AfkSource.EXTERNAL && nowMs - s.lastActivityMs >= afkTimeoutMs;
        boolean external = afkSource != AfkSource.IDLE && s.externalAfk;
        return idle || external;
    }

    private void accumulate(Session s, long nowMs) {
        long delta = Math.min(Math.max(nowMs - s.lastTickMs, 0), maxGapMs);
        long afkPart = 0;
        if (afkEnabled) {
            long idle = nowMs - s.lastActivityMs;
            // Only the part of this tick AFTER the timeout elapsed is AFK; the rest is still eligible.
            if (afkSource != AfkSource.EXTERNAL && idle >= afkTimeoutMs) afkPart = Math.min(delta, idle - afkTimeoutMs);
            if (afkSource != AfkSource.IDLE && s.externalAfk) afkPart = delta;
        }
        long eligible = delta - afkPart;
        if (s.inZone && zonePercent > 0) {
            // In a zone every moment counts, at a reduced speed (the rest is reported like AFK time).
            eligible = delta * zonePercent / 100;
            afkPart = delta - eligible;
        }
        if (s.paused) { afkPart = delta; eligible = 0; }
        s.afkMs += afkPart;
        s.eligibleMs += eligible;
        s.lastTickMs = nowMs;
    }

    private PlaytimeBlock block(UUID id, Session s, long nowMs) {
        long spanSeconds = Math.max(0, (nowMs - s.periodStartMs) / 1000);
        long elig = s.eligibleMs / 1000;
        long afk = s.afkMs / 1000;
        // Remainders carried between blocks must never push a block past its own wall-clock span.
        if (elig + afk > spanSeconds) {
            long excess = elig + afk - spanSeconds;
            long cutAfk = Math.min(excess, afk);
            afk -= cutAfk;
            elig -= (excess - cutAfk);
        }
        s.eligibleMs -= elig * 1000;
        s.afkMs -= afk * 1000;
        long start = s.periodStartMs;
        s.periodStartMs = nowMs;
        if (elig <= 0) return null; // nothing to credit; AFK-only time is not worth a request
        return new PlaytimeBlock(id, s.username, "pt-" + UUID.randomUUID(), start, nowMs, elig, afk);
    }
}
