package com.novavault.core;

import dev.realtotim.api.RealtotimAPI;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

class RealtotimApiLinkTest {
    void testSettingsComeFromTheApiPluginAndReloadIsAsked() throws Exception {
        RealtotimAPI.answer = new LinkedHashMap<>(Map.of("earning", new LinkedHashMap<>(Map.of("seconds-per-token", 1800)),
                "messages", new LinkedHashMap<>(Map.of("balance", "&7{balance}")), "api", Map.of("secret", "x")));
        int before = RealtotimAPI.reloads;
        Map<String, Object> flat = RealtotimApiLink.fetch(getClass().getClassLoader(), true);
        Check.eq(1800, flat.get("earning.seconds-per-token"));
        Check.eq("&7{balance}", flat.get("messages.balance"));
        Check.yes(!flat.containsKey("api.secret"), "secret stays local");
        Check.eq(before + 1, RealtotimAPI.reloads);
        RealtotimApiLink.fetch(getClass().getClassLoader(), false);
        Check.eq(before + 1, RealtotimAPI.reloads);
    }

    void testAnEmptyOrMissingSectionIsRefusedWithAReason() {
        RealtotimAPI.answer = new LinkedHashMap<>();
        try { RealtotimApiLink.fetch(getClass().getClassLoader(), false); Check.yes(false, "must refuse an empty answer"); }
        catch (RealtotimApiLink.Problem p) { Check.yes(p.getMessage().contains("no 'novavault:' section"), p.getMessage()); }
        RealtotimAPI.answer = new LinkedHashMap<>(Map.of("api", Map.of("secret", "x")));
        try { RealtotimApiLink.fetch(getClass().getClassLoader(), false); Check.yes(false, "only-api must be refused"); }
        catch (RealtotimApiLink.Problem p) { Check.yes(p.getMessage().contains("empty"), p.getMessage()); }
    }

    void testVersionRangeIsEnforcedOnBothEnds() {
        RealtotimAPI.answer = new LinkedHashMap<>(Map.of("messages", new LinkedHashMap<>(Map.of("balance", "x"))));
        String[][] cases = {{"5.6.0", "too old"}, {"4.9.9", "too old"}, {"6.0.0", "newer"}, {"5.100.0", "newer"}, {"banana", "cannot read"}, {"", "cannot read"}};
        for (String[] c : cases) {
            RealtotimAPI.version = c[0];
            try { RealtotimApiLink.fetch(getClass().getClassLoader(), false); Check.yes(false, "version '" + c[0] + "' must be refused"); }
            catch (RealtotimApiLink.Problem p) { Check.yes(p.getMessage().contains(c[1]), "'" + c[0] + "': " + p.getMessage()); }
        }
        for (String ok : new String[]{"5.6.1", "5.7.0", "5.99.99", "5.6.1-SNAPSHOT"}) {
            RealtotimAPI.version = ok;
            try { RealtotimApiLink.fetch(getClass().getClassLoader(), false); } catch (RealtotimApiLink.Problem p) { Check.yes(false, "'" + ok + "' must be accepted: " + p.getMessage()); }
        }
        RealtotimAPI.version = "5.6.1";
    }

    void testRulesComeFromTheHiddenFileInsideTheJar() throws Exception {
        RealtotimAPI.answer = new LinkedHashMap<>(Map.of("messages", new LinkedHashMap<>(Map.of("balance", "x"))));
        RealtotimAPI.version = "5.7.0";
        // The real jar's file (defaults here: no file on the test classpath).
        Check.eq("5.6.1", GuardSettings.load(getClass().getClassLoader()).minVersion());
        GuardSettings tight = GuardSettings.parse("min-version=5.8.0\nmax-version=5.9.0\n");
        try { RealtotimApiLink.fetch(getClass().getClassLoader(), false, tight); Check.yes(false, "5.7.0 is below the edited min"); }
        catch (RealtotimApiLink.Problem p) { Check.yes(p.getMessage().contains("too old") && p.getMessage().contains("5.8.0"), p.getMessage()); }
        GuardSettings needsMore = GuardSettings.parse("required-methods=apiVersion,novavaultSettings,doesNotExist");
        try { RealtotimApiLink.fetch(getClass().getClassLoader(), false, needsMore); Check.yes(false, "missing method"); }
        catch (RealtotimApiLink.Problem p) { Check.yes(p.getMessage().contains("doesNotExist"), p.getMessage()); }
        GuardSettings pinned = GuardSettings.parse("allowed-sha256=" + "ab".repeat(32));
        try { RealtotimApiLink.fetch(getClass().getClassLoader(), false, pinned); Check.yes(false, "a hash list must reject a class that is not in an approved jar"); }
        catch (RealtotimApiLink.Problem p) { Check.yes(p.getMessage().contains("not one of the approved jars"), p.getMessage()); }
        // A custom class loader that serves the file proves the plugin really reads it from its jar.
        ClassLoader withFile = new ClassLoader(getClass().getClassLoader()) {
            @Override public java.io.InputStream getResourceAsStream(String n) {
                return n.equals(GuardSettings.RESOURCE) ? new java.io.ByteArrayInputStream("max-version=5.6.9\n".getBytes(java.nio.charset.StandardCharsets.UTF_8)) : super.getResourceAsStream(n);
            }
        };
        Check.eq("5.6.9", GuardSettings.load(withFile).maxVersion());
        RealtotimAPI.version = "5.6.1";
    }

    void testABrokenRulesFileIsRefusedNotGuessed() {
        String[] bad = {"min-version=banana", "max-version=", "min-version=6.0.0\nmax-version=5.0.0", "plugin-name=bad name!", "api-class=not a class",
                "required-methods=ok,bad name", "allowed-sha256=1234"};
        for (String b : bad) {
            try { GuardSettings.parse(b); Check.yes(false, "must refuse: " + b); }
            catch (GuardSettings.Invalid e) { Check.yes(e.getMessage().contains("realtotim-guard.properties"), e.getMessage()); }
        }
    }

    void testTheShippedRulesFileMatchesTheBuiltInDefaults() throws Exception {
        GuardSettings file = GuardSettings.parse(java.nio.file.Files.readString(java.nio.file.Path.of("src/main/resources/" + GuardSettings.RESOURCE)));
        Check.eq(GuardSettings.defaults(), file);
        Check.eq(java.nio.file.Files.readString(java.nio.file.Path.of("src/main/resources/" + GuardSettings.RESOURCE)),
                java.nio.file.Files.readString(java.nio.file.Path.of("../../../RealApi/RealtotimAPI/examples/" + GuardSettings.RESOURCE)));
    }

    void testVersionCompare() {
        Check.yes(ApiVersion.compare("5.6", "5.6.0") == 0 && ApiVersion.compare("5.10.0", "5.9.9") > 0 && ApiVersion.compare("5.6.1", "6.0.0") < 0, "compare");
        Check.yes(ApiVersion.parse("1..2") == null && ApiVersion.parse("v5.6") == null && ApiVersion.parse(null) == null && ApiVersion.parse("5.6.1-rc1") != null, "parse");
    }

    void testAFakeWithoutTheClassOrMethodIsRefused() {
        // A class loader that does not know the API class at all = "a plugin with the right name but nothing inside".
        ClassLoader empty = new ClassLoader(null) { };
        try { RealtotimApiLink.fetch(empty, false); Check.yes(false, "must refuse a missing class"); }
        catch (RealtotimApiLink.Problem p) { Check.yes(p.getMessage().contains("not the real one"), p.getMessage()); }
    }

    void testTheShippedDefaultsAreCompleteAndReadTheSameAsBefore() throws Exception {
        String text = java.nio.file.Files.readString(java.nio.file.Path.of("../../../RealApi/RealtotimAPI/src/main/resources/config.yml"));
        SimpleYaml nested = SimpleYaml.parse(text);
        // View the nested "novavault:" section exactly as NovaVault sees it after the overlay.
        ConfigView y = new ConfigView() {
            public String getString(String p, String d) { return nested.getString("novavault." + p, d); }
            public int getInt(String p, int d) { return nested.getInt("novavault." + p, d); }
            public boolean getBoolean(String p, boolean d) { return nested.getBoolean("novavault." + p, d); }
            public List<String> getStringList(String p) { return nested.getStringList("novavault." + p); }
            public List<String> keys(String p) { return nested.keys("novavault." + p); }
        };
        Check.eq(3600, y.getInt("earning.seconds-per-token", -1));
        Check.eq("novavault.admin.give", y.getString("permissions.admin-give", ""));
        Check.eq(List.of("holo", "hologram"), y.getStringList("admin-subcommands.holo"));
        Check.eq(0, CommandSettings.load(y).warnings.size());
        Check.yes(y.getStringList("rewards.blocked-commands").contains("op"), "blocked list");
        Check.yes(y.keys("custom-commands").isEmpty(), "custom-commands: {} has no entries");
        Check.eq("&7You have &e{balance} &7tokens. Playtime: &f{playtime}&7.", y.getString("messages.balance", ""));
        Check.eq(50, y.getInt("earning.afk-zone.rate-percent", -1));
        // The website connection must NOT be in the shared file, and NovaVault's own config.yml must hold only that.
        Check.yes(!text.contains("CHANGE_ME"), "no secret placeholder in the API plugin's config");
        String local = java.nio.file.Files.readString(java.nio.file.Path.of("src/main/resources/config.yml"));
        SimpleYaml l = SimpleYaml.parse(local);
        Check.eq("main", l.getString("api.server-name", ""));
        Check.eq("", l.getString("earning.seconds-per-token", ""));
    }
}
