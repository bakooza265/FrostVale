package com.novavault.core;

import java.util.LinkedHashMap;
import java.util.Map;

/** What happened to a reward, to be reported to the website. */
public record Decision(String rewardId, String outcome, int commandsCompleted, String error) {
    public static final String DELIVERED = "DELIVERED";
    public static final String FAILED = "FAILED";
    public static final String UNCERTAIN = "UNCERTAIN";
    public static final String RELEASED = "RELEASED";

    public Map<String, Object> toRequest() {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("rewardId", rewardId);
        m.put("outcome", outcome);
        m.put("commandsCompleted", commandsCompleted);
        if (error != null) m.put("error", error.length() > 400 ? error.substring(0, 400) : error);
        return m;
    }
}
