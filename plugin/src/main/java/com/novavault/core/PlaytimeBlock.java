package com.novavault.core;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

/** A finished stretch of playtime ready to be sent. The key makes sending it repeatable. */
public record PlaytimeBlock(UUID uuid, String username, String idempotencyKey,
                            long periodStartMs, long periodEndMs, long eligibleSeconds, long afkSeconds) {

    public Map<String, Object> toRequest(int secondsPerToken) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("mcUuid", uuid.toString());
        m.put("username", username);
        m.put("idempotencyKey", idempotencyKey);
        m.put("eligibleSeconds", eligibleSeconds);
        m.put("afkSeconds", afkSeconds);
        m.put("periodStart", Instant.ofEpochMilli(periodStartMs).toString());
        m.put("periodEnd", Instant.ofEpochMilli(periodEndMs).toString());
        m.put("secondsPerToken", secondsPerToken);
        return m;
    }
}
