package com.novavault.core;

import java.util.List;
import java.util.UUID;

class PlaytimeTrackerTest {
    static final long S = 1000, MIN = 60_000, T0 = 1_000_000_000_000L;
    final UUID p = UUID.randomUUID();

    PlaytimeTracker tracker(boolean afk) { return new PlaytimeTracker(afk, 5 * MIN, 5 * MIN, 60 * S); }

    /** Plays `minutes` of continuous activity, ticking every 10 s. Returns the final time. */
    long play(PlaytimeTracker t, long from, long minutes, boolean active) {
        long now = from;
        for (long end = from + minutes * MIN; now < end; ) {
            now += 10 * S;
            if (active) t.activity(p, now);
            t.tick(now);
        }
        return now;
    }

    void testAnActiveHourIsSixtyMinutes() {
        PlaytimeTracker t = tracker(true);
        t.join(p, "Steve", T0);
        long end = play(t, T0, 60, true);
        PlaytimeBlock b = t.leave(p, end);
        Check.eq(3600L, b.eligibleSeconds());
        Check.eq(0L, b.afkSeconds());
    }

    void testPausedTimeNeverEarnsEvenWithAfkDetectionOff() {
        PlaytimeTracker t = tracker(false);          // proxies run with AFK detection off
        t.join(p, "Steve", T0);
        long end = play(t, T0, 10, true);             // 10 min on a normal server
        t.setPaused(p, true, end);
        end = play(t, end, 30, true);                 // 30 min in the lobby: active, but must not earn
        t.setPaused(p, false, end);
        end = play(t, end, 5, true);                  // back on a normal server
        PlaytimeBlock b = t.leave(p, end);
        Check.eq(15L * 60, b.eligibleSeconds());
        Check.eq(30L * 60, b.afkSeconds());
    }

    void testAfkZoneEarnsAtTheZoneRateEvenWhenIdle() {
        PlaytimeTracker t = tracker(true);
        t.setZonePercent(50);                         // zone = half speed
        t.join(p, "Steve", T0);
        long end = play(t, T0, 10, true);             // 10 min active outside
        t.setInZone(p, true, end);
        end = play(t, end, 60, false);                // 60 min standing idle in the zone: counts, at half
        t.setInZone(p, false, end);
        end = play(t, end, 10, true);                 // 10 min active outside again
        PlaytimeBlock b = t.leave(p, end);
        Check.eq((10 + 30 + 10) * 60L, b.eligibleSeconds());
        Check.eq(30L * 60, b.afkSeconds());
        Check.yes(b.eligibleSeconds() + b.afkSeconds() <= 80 * 60, "never more than the real time");
    }

    void testZoneDoesNothingWhenSwitchedOffAndPausedStillWins() {
        PlaytimeTracker off = tracker(false);         // zone percent stays 0 = feature off
        off.join(p, "Steve", T0);
        off.setInZone(p, true, T0);
        Check.eq(20L * 60, off.leave(p, play(off, T0, 20, true)).eligibleSeconds());
        PlaytimeTracker t = tracker(false);
        t.setZonePercent(50);
        t.join(p, "Steve", T0);
        t.setInZone(p, true, T0);
        t.setPaused(p, true, T0);                     // a lobby on a proxy beats the zone
        long end = play(t, T0, 20, true);
        Check.yes(t.leave(p, end) == null, "paused time never earns, even in a zone");
    }

    void testAfkTimeIsNotCounted() {
        PlaytimeTracker t = tracker(true);
        t.join(p, "Steve", T0);
        long end = play(t, T0, 20, true);       // 20 min active
        end = play(t, end, 40, false);           // then 40 min idle (first 5 still count as "not yet AFK")
        PlaytimeBlock b = t.leave(p, end);
        Check.eq(25L * 60, b.eligibleSeconds());  // 20 active + 5 grace
        Check.eq(35L * 60, b.afkSeconds());
    }

    void testWithAfkDetectionOffEverythingCounts() {
        PlaytimeTracker t = tracker(false);
        t.join(p, "Steve", T0);
        long end = play(t, T0, 30, false);
        Check.eq(1800L, t.leave(p, end).eligibleSeconds());
    }

    void testAFrozenServerDoesNotEarnTime() {
        PlaytimeTracker t = tracker(true);
        t.join(p, "Steve", T0);
        t.activity(p, T0 + 3 * 3600_000L);
        t.tick(T0 + 3 * 3600_000L);              // 3 h gap between ticks: only one clamped step counts
        PlaytimeBlock b = t.leave(p, T0 + 3 * 3600_000L);
        Check.yes(b.eligibleSeconds() <= 60, "clamped, got " + b.eligibleSeconds());
    }

    void testBlocksAreDueOnlyAfterTheFlushInterval() {
        PlaytimeTracker t = tracker(true);
        t.join(p, "Steve", T0);
        long now = play(t, T0, 4, true);
        Check.eq(0, t.drainDue(now).size());
        now = play(t, now, 2, true);
        List<PlaytimeBlock> due = t.drainDue(now);
        Check.eq(1, due.size());
        Check.eq(6L * 60, due.get(0).eligibleSeconds());
        Check.eq(0, t.drainDue(now).size());     // already drained
    }

    void testConsecutiveBlocksNeverOverlapAndNeverExceedTheirSpan() {
        PlaytimeTracker t = tracker(true);
        t.join(p, "Steve", T0);
        long now = T0;
        long previousEnd = T0;
        long total = 0;
        for (int i = 0; i < 40; i++) {
            now = play(t, now, 5, true) + 1234;   // odd offsets create sub-second remainders
            t.tick(now);
            for (PlaytimeBlock b : t.drainDue(now)) {
                Check.yes(b.periodStartMs() >= previousEnd, "no overlap");
                Check.yes(b.eligibleSeconds() + b.afkSeconds() <= (b.periodEndMs() - b.periodStartMs()) / 1000, "within span");
                previousEnd = b.periodEndMs();
                total += b.eligibleSeconds();
            }
        }
        PlaytimeBlock last = t.leave(p, now);
        if (last != null) total += last.eligibleSeconds();
        Check.yes(total <= (now - T0) / 1000, "never more than elapsed time");
        Check.yes(total >= (now - T0) / 1000 - 600, "almost nothing lost, got " + total + " of " + (now - T0) / 1000);
    }

    void testPlayersWhoLeaveStopAccumulating() {
        PlaytimeTracker t = tracker(true);
        t.join(p, "Steve", T0);
        long end = play(t, T0, 10, true);
        Check.eq(600L, t.leave(p, end).eligibleSeconds());
        Check.yes(t.leave(p, end) == null, "second leave");
        t.tick(end + 3600_000);
        Check.eq(0, t.onlineCount());
    }

    void testKeysAreUniquePerBlock() {
        PlaytimeTracker t = tracker(true);
        t.join(p, "Steve", T0);
        long now = play(t, T0, 6, true);
        String k1 = t.drainDue(now).get(0).idempotencyKey();
        now = play(t, now, 6, true);
        Check.no(k1.equals(t.drainDue(now).get(0).idempotencyKey()), "unique keys");
    }

    void testPlaceholderAfkModeIgnoresIdleTimer() {
        PlaytimeTracker t = tracker(true);
        t.setAfkSource(PlaytimeTracker.AfkSource.EXTERNAL);
        t.join(p, "Steve", T0);
        long end = play(t, T0, 30, false);           // standing still 30 min, but the other plugin says "not AFK"
        t.setExternalAfk(p, true, end);
        end = play(t, end, 20, true);                // moving, but the other plugin says AFK
        PlaytimeBlock b = t.leave(p, end);
        Check.eq(30L * 60, b.eligibleSeconds());
        Check.eq(20L * 60, b.afkSeconds());
    }

    void testEitherModeCountsBothSources() {
        PlaytimeTracker t = tracker(true);
        t.setAfkSource(PlaytimeTracker.AfkSource.EITHER);
        t.join(p, "Steve", T0);
        long end = play(t, T0, 10, true);            // 10 active
        t.setExternalAfk(p, true, end);
        end = play(t, end, 10, true);                // placeholder says AFK
        t.setExternalAfk(p, false, end);
        end = play(t, end, 10, true);                // active again
        PlaytimeBlock b = t.leave(p, end);
        Check.eq(20L * 60, b.eligibleSeconds());
        Check.eq(10L * 60, b.afkSeconds());
        Check.yes(!t.isAfk(p, end), "not afk any more");
    }

    void testAfkQuery() {
        PlaytimeTracker t = tracker(true);
        t.join(p, "Steve", T0);
        Check.no(t.isAfk(p, T0 + 4 * MIN), "not yet");
        Check.yes(t.isAfk(p, T0 + 5 * MIN), "afk");
        t.activity(p, T0 + 6 * MIN);
        Check.no(t.isAfk(p, T0 + 7 * MIN), "active again");
    }
}
