package dev.realtotim.api;

import java.util.LinkedHashMap;
import java.util.Map;

/** A stand-in for the real plugin, with the same two static methods NovaVault calls. Tests set what it answers. */
public final class RealtotimAPI {
    public static volatile Map<String, Object> answer = new LinkedHashMap<>();
    public static volatile int reloads = 0;
    public static volatile String version = "5.6.1";
    public static String apiVersion() { return version; }
    public static Map<String, Object> novavaultSettings() { return answer; }
    public static void reload() { reloads++; }
}
