package com.novavault.core;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Turns the nested settings that RealtotimAPI hands over (the "novavault:" section of its config.yml) into flat dotted keys
 * ("messages.balance", "earning.seconds-per-token") that are laid over the plugin's own config.yml in memory.
 * Keys listed in {@code keepLocal} (the website connection: "api") are never taken from the other plugin.
 */
public final class ConfigOverlay {
    private ConfigOverlay() { }

    public static Map<String, Object> flatten(Map<?, ?> nested, Set<String> keepLocal) {
        Map<String, Object> out = new LinkedHashMap<>();
        for (Map.Entry<?, ?> e : nested.entrySet()) {
            String key = String.valueOf(e.getKey());
            if (keepLocal.contains(key)) continue;
            walk(key, e.getValue(), out);
        }
        return out;
    }

    private static void walk(String path, Object value, Map<String, Object> out) {
        if (value == null) return;
        if (value instanceof Map<?, ?> m) {
            for (Map.Entry<?, ?> e : m.entrySet()) walk(path + "." + e.getKey(), e.getValue(), out);
        } else if (value instanceof List<?> l) {
            out.put(path, new ArrayList<>(l));
        } else {
            out.put(path, value);
        }
    }
}
