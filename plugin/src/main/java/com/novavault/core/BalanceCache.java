package com.novavault.core;

import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

public final class BalanceCache {
    private final Map<UUID, PlayerInfo> map = new ConcurrentHashMap<>();

    public void put(UUID id, PlayerInfo info) { map.put(id, info); }
    public PlayerInfo get(UUID id) { return map.get(id); }
    public void remove(UUID id) { map.remove(id); }

    public void setBalance(UUID id, long balance, long nowMs) {
        map.merge(id, new PlayerInfo(balance, false, 0, nowMs, "", "", false),
                (old, ignored) -> new PlayerInfo(balance, old.linked(), old.playtimeTotalSeconds(), nowMs, old.rank(), old.rankDisplay(), old.rankAnimated()));
    }
}
