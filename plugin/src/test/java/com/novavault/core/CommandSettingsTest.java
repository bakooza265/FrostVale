package com.novavault.core;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

class CommandSettingsTest {
    static final class View implements ConfigView {
        final Map<String, Object> v = new HashMap<>();
        View set(String k, Object o) { v.put(k, o); return this; }
        public String getString(String p, String d) { return v.get(p) instanceof String s ? s : d; }
        public int getInt(String p, int d) { return v.get(p) instanceof Integer i ? i : d; }
        public boolean getBoolean(String p, boolean d) { return v.get(p) instanceof Boolean b ? b : d; }
        @SuppressWarnings("unchecked") public List<String> getStringList(String p) { return v.get(p) instanceof List<?> l ? (List<String>) l : List.of(); }
        public List<String> keys(String path) {
            java.util.LinkedHashSet<String> k = new java.util.LinkedHashSet<>();
            for (String key : v.keySet()) if (key.startsWith(path + ".")) k.add(key.substring(path.length() + 1).split("\\.")[0]);
            return List.copyOf(k);
        }
    }

    void testWebrankIsAnAdminWordAndCanBeRenamed() {
        CommandSettings s = CommandSettings.load(new View());
        Check.eq(List.of("webrank"), s.adminWords.get("webrank"));
        CommandSettings t = CommandSettings.load(new View().set("admin-subcommands.webrank", List.of("wr", "badge")));
        Check.eq(List.of("wr", "badge"), t.adminWords.get("webrank"));
        Check.eq("webrank", CommandSettings.canon(t.adminWords, "BADGE"));
    }

    void testDefaultsMatchTheOriginalCommands() {
        CommandSettings s = CommandSettings.load(new View());
        Check.eq("tokens", s.commands.get("tokens").name());
        Check.eq("novavault.use", s.commands.get("tokens").permission());
        Check.eq("novavault.redeem", s.commands.get("redeem").permission());
        Check.eq("novavault.admin.give", s.permissions.get("admin-give"));
        Check.eq(0, s.warnings.size());
        Check.eq("shop", CommandSettings.canon(s.topWords, "SHOP"));
    }

    void testTsNovavaultStoreWebsiteAndInfo() {
        CommandSettings s = CommandSettings.load(new View());
        Check.eq(List.of("ts", "novavault", "store"), s.commands.get("tokens").aliases());
        Check.eq("website", s.commands.get("website").name());
        Check.eq("novavault.use", s.commands.get("website").permission());
        Check.eq("info", CommandSettings.canon(s.topWords, "VERSION"));
        Check.eq("info", CommandSettings.canon(s.topWords, "about"));
        Check.eq(0, s.warnings.size());
        CommandSettings off = CommandSettings.load(new View().set("commands.tokens.default-aliases", false));
        Check.eq(List.of(), off.commands.get("tokens").aliases());
        CommandSettings named = CommandSettings.load(new View().set("commands.tokens.name", "ts"));   // the name itself is never repeated as an alias
        Check.eq(List.of("novavault", "store"), named.commands.get("tokens").aliases());
    }

    void testRenameAliasesAndOwnPermission() {
        CommandSettings s = CommandSettings.load(new View().set("commands.tokens.name", "/Coins").set("commands.tokens.aliases", List.of("c", "bal", "coins"))
                .set("commands.tokens.permission", "").set("permissions.admin-give", "my.give").set("subcommands.shop", List.of("store", "buy")));
        Check.eq("coins", s.commands.get("tokens").name());
        Check.eq(List.of("c", "bal", "ts", "novavault", "store"), s.commands.get("tokens").aliases());   // own aliases first, then the built-in /ts /novavault /store
        Check.eq("", s.commands.get("tokens").permission());   // "no permission needed" is allowed for player commands
        Check.eq("my.give", s.permissions.get("admin-give"));
        Check.eq("shop", CommandSettings.canon(s.topWords, "buy"));
        Check.eq("top", CommandSettings.canon(s.topWords, "top"));
        Check.eq(List.of("store", "top"), CommandSettings.shown(s.topWords, List.of("shop", "top")));
    }

    void testBadValuesFallBackAndAreReported() {
        CommandSettings s = CommandSettings.load(new View().set("commands.tokens.name", "bad name!").set("permissions.admin", "").set("permissions.admin-set", "a b")
                .set("commands.redeem.name", "vote"));
        Check.eq("tokens", s.commands.get("tokens").name());
        Check.eq("novavault.admin", s.permissions.get("admin"));
        Check.eq("novavault.admin.set", s.permissions.get("admin-set"));
        Check.yes(s.warnings.size() >= 4, "warnings: " + s.warnings);   // name, empty admin, bad node, duplicate word
    }

    void testCustomCommandsAreParsedAndLimited() {
        View v = new View().set("custom-commands.store.name", "store").set("custom-commands.store.aliases", List.of("shopnow"))
                .set("custom-commands.store.actions", List.of("open: shop", "message: <gold>Hi {player}"))
                .set("custom-commands.bad.actions", List.of("nonsense: x")).set("custom-commands.empty.name", "empty");
        List<String> w = new java.util.ArrayList<>();
        List<CustomCommands.Custom> list = CustomCommands.load(v, w);
        Check.eq(1, list.size());
        Check.eq(List.of("shopnow"), list.get(0).aliases());
        Check.eq(CustomCommands.Kind.OPEN, list.get(0).actions().get(0).kind());
        Check.yes(w.size() >= 2, "warnings: " + w);
    }

    void testTypedWordsCannotInjectAnything() {
        Check.eq("hello", CustomCommands.safeWord("he;llo\n"));
        Check.eq("a b", CustomCommands.fill("{arg1} {arg2}", Map.of(), new String[]{"a", "b"}));
        Check.eq("give Steve diamond 5opme", CustomCommands.fill("give {player} diamond {arg1}", Map.of("player", "Steve"), new String[]{"5 && op me"}));
        Check.eq("say5opme", CustomCommands.fill("say {args}", Map.of(), new String[]{"5&&op;me"}).replace(" ", ""));
        Check.eq("x", CustomCommands.fill("x{arg3}", Map.of(), new String[]{}));
    }

    void testBlockedCommandsStillApply() {
        List<String> blocked = List.of("op", "stop");
        Check.no(CustomCommands.allowed("op Steve", blocked), "op");
        Check.no(CustomCommands.allowed("/minecraft:op Steve", blocked), "minecraft:op");
        Check.no(CustomCommands.allowed("STOP", blocked), "stop");
        Check.yes(CustomCommands.allowed("give Steve diamond", blocked), "give");
    }

    void testConfirmCommandIsConfirmtAndTheOldWordStillWorks() {
        CommandSettings cs = CommandSettings.load(new View());
        CommandSettings.Spec c = cs.commands.get("rconfirmt");
        Check.eq("confirmt", c.name());
        Check.yes(c.aliases().contains("rconfirmt"), "old name kept as alias: " + c.aliases());
        // a config that still says name: rconfirmt keeps working and gets /confirmt too
        CommandSettings old = CommandSettings.load(new View().set("commands.rconfirmt.name", "rconfirmt"));
        Check.eq("rconfirmt", old.commands.get("rconfirmt").name());
        Check.yes(old.commands.get("rconfirmt").aliases().contains("confirmt"), "new name added");
        Check.eq(0, cs.warnings.size());
    }
    void testTokensLinkIsAKnownSubcommand() {
        Check.yes(CommandSettings.TOP_WORDS.containsKey("link"), "link word");
    }
    void testDailyIsDailytAndTheOldWordStillWorks() {
        CommandSettings cs = CommandSettings.load(new View());
        CommandSettings.Spec d = cs.commands.get("daily");
        Check.eq("dailyt", d.name());
        Check.yes(d.aliases().contains("daily"), "old name kept as alias: " + d.aliases());
        CommandSettings old = CommandSettings.load(new View().set("commands.daily.name", "daily"));
        Check.yes(old.commands.get("daily").aliases().contains("dailyt"), "new name added");
        Check.yes(CommandSettings.TOP_WORDS.containsKey("daily"), "/tokens daily");
        Check.eq(0, cs.warnings.size());
    }
}
