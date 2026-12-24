package com.novavault.core;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

class SettingsTest {
    static final class MapView implements ConfigView {
        final Map<String, Object> v = new HashMap<>();
        MapView set(String k, Object o) { v.put(k, o); return this; }
        public String getString(String p, String d) { return v.get(p) instanceof String s ? s : d; }
        public int getInt(String p, int d) { return v.get(p) instanceof Integer i ? i : d; }
        public boolean getBoolean(String p, boolean d) { return v.get(p) instanceof Boolean b ? b : d; }
        @SuppressWarnings("unchecked")
        public List<String> getStringList(String p) { return v.get(p) instanceof List<?> l ? (List<String>) l : List.of(); }
    }

    static MapView valid() {
        return new MapView().set("api.url", "https://store.example.com").set("api.server-name", "main")
                .set("api.secret", "0123456789abcdef0123456789abcdef");
    }

    void testAcceptsAGoodConfigAndAppliesDefaults() throws Exception {
        Settings s = Settings.load(valid().set("rewards.blocked-commands", List.of("OP", " stop ")));
        Check.eq("https://store.example.com", s.apiUrl);
        Check.eq(3600, s.secondsPerToken);
        Check.eq(300, s.flushIntervalSeconds);
        Check.yes(s.afkEnabled, "afk on by default");
        Check.eq(java.util.Set.of("op", "stop"), s.blockedCommands);
        Check.eq(0, s.warnings.size());
    }

    void testAnOddServerNameIsCleanedInsteadOfBreakingTheConnection() throws Exception {
        Settings s = Settings.load(valid().set("api.server-name", "My Server!"));
        Check.eq("My-Server", s.serverName);
        Check.yes(s.warnings.stream().anyMatch(w -> w.contains("My-Server")), "warns about it: " + s.warnings);
        Check.eq("main", Settings.cleanServerName("!!!"));
        Check.eq("main", Settings.cleanServerName(""));
        Check.eq(64, Settings.cleanServerName("a".repeat(100)).length());
    }

    void testNormalisesTheUrlToAnOrigin() throws Exception {
        Check.eq("https://store.example.com:8443", Settings.load(valid().set("api.url", "https://store.example.com:8443/")).apiUrl);
    }

    void testListsEveryProblemAtOnce() {
        Settings.Invalid e = Check.throwsA(Settings.Invalid.class, () -> Settings.load(new MapView()
                .set("api.url", "ftp://x").set("api.server-name", "bad name").set("api.secret", "CHANGE_ME_please")
                .set("earning.seconds-per-token", 5).set("earning.flush-interval-seconds", 1)));
        Check.yes(e.problems().size() >= 4, "problems: " + e.problems());
    }

    void testRejectsAUrlWithAPathBecauseTheSignatureCoversThePath() {
        Check.throwsA(Settings.Invalid.class, () -> Settings.load(valid().set("api.url", "https://example.com/shop")));
    }

    void testRejectsShortAndMissingSecrets() {
        Check.throwsA(Settings.Invalid.class, () -> Settings.load(valid().set("api.secret", "short")));
        Check.throwsA(Settings.Invalid.class, () -> Settings.load(valid().set("api.secret", "")));
    }

    void testWarnsAboutPlainHttpExceptLocally() throws Exception {
        Check.eq(1, Settings.load(valid().set("api.url", "http://store.example.com")).warnings.size());
        Check.eq(0, Settings.load(valid().set("api.url", "http://127.0.0.1:3100")).warnings.size());
    }
}
