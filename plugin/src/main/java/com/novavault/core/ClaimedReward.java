package com.novavault.core;

import java.util.List;
import java.util.Map;
import java.util.UUID;

/** A reward the website handed to this server for delivery. */
public record ClaimedReward(String rewardId, String purchaseId, UUID mcUuid, String username, String productName,
                            List<String> commands, int commandsCompleted) {

    public static ClaimedReward fromJson(Map<String, Object> m) {
        return new ClaimedReward(
                Json.str(m, "rewardId", ""), Json.str(m, "purchaseId", ""),
                UUID.fromString(Json.str(m, "mcUuid", "")), Json.str(m, "username", ""),
                Json.str(m, "productName", ""), Json.strings(m, "commands"), (int) Json.num(m, "commandsCompleted", 0));
    }
}
