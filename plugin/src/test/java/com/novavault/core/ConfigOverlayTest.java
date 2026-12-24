package com.novavault.core;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

class ConfigOverlayTest {
    void testNestedBecomesDottedAndTheWebsiteConnectionStaysLocal() {
        Map<String, Object> earning = new LinkedHashMap<>();
        earning.put("seconds-per-token", 1800);
        earning.put("afk-zone", new LinkedHashMap<>(Map.of("enabled", true, "placeholder-values", List.of("afk", "pit"))));
        Map<String, Object> top = new LinkedHashMap<>();
        top.put("earning", earning);
        top.put("messages", new LinkedHashMap<>(Map.of("balance", "&7Hi {balance}")));
        top.put("custom-commands", new LinkedHashMap<>());
        top.put("api", new LinkedHashMap<>(Map.of("secret", "from-the-other-plugin", "url", "https://evil.example")));
        top.put("store-name", "Shop");
        top.put("nothing", null);
        Map<String, Object> flat = ConfigOverlay.flatten(top, Set.of("api"));
        Check.eq(1800, flat.get("earning.seconds-per-token"));
        Check.eq(true, flat.get("earning.afk-zone.enabled"));
        Check.eq(List.of("afk", "pit"), flat.get("earning.afk-zone.placeholder-values"));
        Check.eq("&7Hi {balance}", flat.get("messages.balance"));
        Check.eq("Shop", flat.get("store-name"));
        Check.yes(flat.keySet().stream().noneMatch(k -> k.startsWith("api")), "the secret and url can only come from NovaVault's own config.yml: " + flat.keySet());
        Check.yes(!flat.containsKey("custom-commands") && !flat.containsKey("nothing"), "empty sections and nulls add nothing");
    }
}
