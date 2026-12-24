package com.novavault.plugin;

import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.minimessage.MiniMessage;
import net.kyori.adventure.text.minimessage.tag.resolver.TagResolver;
import net.kyori.adventure.text.minimessage.tag.standard.StandardTags;
import org.bukkit.configuration.file.FileConfiguration;

import java.util.Map;

/**
 * Chat text from config.yml (messages.*). Supports MiniMessage (<gold>, <bold>, <gradient:#ff0000:#0000ff>, <rainbow>)
 * AND the old '&' colour codes. Only look-and-feel tags are allowed (no click/hover/insert), so text coming from the website
 * or from players cannot add clickable links or run commands. {placeholders} are escaped before they are inserted.
 */
final class Messages {
    private static final MiniMessage MM = MiniMessage.builder()
            .tags(TagResolver.resolver(StandardTags.color(), StandardTags.decorations(), StandardTags.gradient(),
                    StandardTags.rainbow(), StandardTags.reset(), StandardTags.newline()))
            .build();

    private static final Map<Character, String> LEGACY = Map.ofEntries(
            Map.entry('0', "black"), Map.entry('1', "dark_blue"), Map.entry('2', "dark_green"), Map.entry('3', "dark_aqua"),
            Map.entry('4', "dark_red"), Map.entry('5', "dark_purple"), Map.entry('6', "gold"), Map.entry('7', "gray"),
            Map.entry('8', "dark_gray"), Map.entry('9', "blue"), Map.entry('a', "green"), Map.entry('b', "aqua"),
            Map.entry('c', "red"), Map.entry('d', "light_purple"), Map.entry('e', "yellow"), Map.entry('f', "white"),
            Map.entry('l', "bold"), Map.entry('o', "italic"), Map.entry('n', "underlined"), Map.entry('m', "strikethrough"),
            Map.entry('r', "reset"));

    private static final Map<String, String> DEFAULTS = Map.ofEntries(
            Map.entry("balance", "&7You have &e{balance} &7tokens. Playtime: &f{playtime}&7."),
            Map.entry("balance-other", "&e{player} &7has &e{balance} &7tokens."),
            Map.entry("not-linked", "&7Tip: create an account on &f{site}&7 and link it to buy things with tokens."),
            Map.entry("earned", "&aYou earned &e{awarded} &atoken(s)! Balance: &e{balance}"),
            Map.entry("top-header", "&6Top token holders"),
            Map.entry("top-row", "&7#{rank} &f{player} &8- &e{balance}"),
            Map.entry("history-header", "&6Your last token transactions"),
            Map.entry("history-row", "&7{date} &f{type} &{color}{amount} &8(balance {balanceAfter})"),
            Map.entry("history-empty", "&7No transactions yet."),
            Map.entry("no-permission", "&cYou do not have permission to do that."),
            Map.entry("players-only", "&cOnly players can do that."),
            Map.entry("api-down", "&cThe token service is not reachable right now. Please try again in a moment."),
            Map.entry("error", "&c{message}"),
            Map.entry("link-usage", "&cUsage: /confirmt <code>   (copy the code from the website)"),
            Map.entry("placeholder-head", "&6NovaVault placeholders &7(use them in TAB, scoreboards, holograms...). Prefix: &f%{id}_...%"),
            Map.entry("placeholder-line", "&e{key} &7- {desc}{value}"),
            Map.entry("link-status-yes", "&aYour Minecraft name &f{name}&a is linked to a website account."),
            Map.entry("link-status-no", "&eNot linked yet. &71) Register on &f{site}&7 with the name &f{name}&7. 2) The site shows a code. 3) Type &f/confirmt <code>&7 here."),
            Map.entry("link-ok", "&aDone! Your Minecraft account is now linked to the website account &f{name}&a."),
            Map.entry("reset-ok", "&aPassword reset confirmed. Go back to the website to choose a new password."),
            Map.entry("shop-title", "&8Token Shop"),
            Map.entry("shop-empty", "&7The shop is empty right now."),
            Map.entry("shop-closed", "&cThe shop is closed. &7{closed}"),
            Map.entry("shop-need-link", "&cLink your website account first: use /confirmt <code> (see {site})."),
            Map.entry("shop-bought-event", "&aBought &f{product}&a for &e{price} {currency}&a. You have &e{balance} {currency}&a left."),
            Map.entry("redeem-usage", "&cUsage: /redeem <code>   (codes look like HALLOWEENV-ABCD-EFGH)"),
            Map.entry("redeemed-main", "&aCode redeemed! +&e{tokens} {token-name}&a. You now have &e{balance} {token-name}&a."),
            Map.entry("cooldown", "&cPlease wait {seconds}s before using that again."),
            Map.entry("redeemed", "&aVoucher redeemed! +&e{tokens} {token-name}&a. You now have &e{balance} {token-name}&a for {event}."),
            Map.entry("events-none", "&7There are no events running right now."),
            Map.entry("events-header", "&6Events"),
            Map.entry("events-line", "&e{name}&7: you have &f{balance} {token-name} &8({status})"),
            Map.entry("shop-bought", "&aBought &f{product}&a for &e{price}&a tokens. Balance: &e{balance}"),
            Map.entry("shop-repeat", "&7That purchase was already completed."),
            Map.entry("reward-delivered", "&a&l{product}&r&a has been delivered! Enjoy!"),
            Map.entry("reward-problem", "&cThere was a problem delivering &f{product}&c. Staff have been notified; you will not be charged twice."),
            Map.entry("admin-done", "&a{player}: {action} done. New balance &e{balance}&a."),
            Map.entry("admin-usage", "&cUsage: /tokens admin [give|take|set] [player] [amount] | balance [player] | reload | status | addadmin [player] | removeadmin [player] | admins | webrank [give|remove <player> <rank>|list] | lb [hide|unhide|ban|unban] [player] | rank [create|update|priority|lp|animate|delete|list|give|remove|setcmd|info] | event [create <id> <start> <end> <token name>|list|enable|disable|delete|voucher <id> <count> <tokens>|give <id> <player> <amount>|item <id> <player> [tokens]]"),
            Map.entry("status", "&6NovaVault: website {state}&6. Waiting to send: &f{queued}&6. Players tracked: &f{online}&6. Last problem: &f{error}"),
            Map.entry("not-ready", "&cNovaVault is not set up yet. An admin must fix plugins/NovaVault/config.yml (see the server console), then restart the server."),
            Map.entry("vote-header", "&6Vote for the server and earn &e{tokens} &6token(s) per site every &e{hours}&6 hours. Click a link:"),
            Map.entry("vote-website", "&6Vote for the server on our website and earn &e{tokens} &6token(s) every &e{hours}&6 hours: &e{url} &7(click to open)"),
            Map.entry("vote-link", "&e> &f{site} &7(click to open)"),
            Map.entry("vote-none", "&7No vote links are set up yet."),
            Map.entry("vote-thanks", "&aThanks for voting on &f{site}&a! +&e{awarded} &atoken(s). Balance: &e{balance}"),
            Map.entry("vote-repeat", "&7Thanks for voting on &f{site}&7! You already received tokens for that site recently, so no tokens this time."),
            Map.entry("reloaded", "&aConfig reloaded. Changes to the website address, secret and timers need a server restart."),
            Map.entry("vote-gui-title", "&8Vote for the server"),
            Map.entry("info", "&7{text}"),
            Map.entry("about-title", "&6&l{store-name} &r&7- earn tokens by playing, spend them in the shop"),
            Map.entry("about-site", "&7Website: &e{url}"),
            Map.entry("about-commands", "&7Try: &f/{cmd} &8(your tokens) &7| &f/{cmd} shop &7| &f/{cmd} top &7| &f/{cmd} history &7| &f/daily &7| &f/vote"),
            Map.entry("about-version", "&8NovaVault v{version}"),
            Map.entry("webadmin-done", "&a{player} {state} a website admin."),
            Map.entry("webadmin-list", "&6Website admins: &f{names}"),
            Map.entry("webrank-done", "&a{player} {state} the website rank &f{rank}&a."),
            Map.entry("webrank-line", "&7- &f{name} &8(priority {priority}{staff})"),
            Map.entry("webrank-list", "&6Website ranks:"),
            Map.entry("webrank-usage", "&cUsage: /tokens admin webrank give|remove <player> <rank>  or  /tokens admin webrank list"),
            Map.entry("rank-done", "&a{text}"),
            Map.entry("rank-line", "&e{id} &7- &f{display} &8({players} player(s))"),
            Map.entry("rank-none", "&7No ranks yet. Create one with /tokens admin rank create [id] [display name]"),
            Map.entry("rank-skipped", "&cSkipped a command that is on the blocked list: &f{command}")
    );

    private volatile FileConfiguration cfg;

    Messages(FileConfiguration cfg) { this.cfg = cfg; }

    void reload(FileConfiguration cfg) { this.cfg = cfg; }

    /** Converts '&6' / '&l' / '&#ff8800' into MiniMessage tags. */
    static String legacyToMini(String s) {
        StringBuilder out = new StringBuilder(s.length() + 16);
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            if (c == '&' && i + 1 < s.length()) {
                char n = Character.toLowerCase(s.charAt(i + 1));
                if (n == '#' && i + 7 < s.length() + 0 && s.substring(i + 2, Math.min(s.length(), i + 8)).matches("[0-9a-fA-F]{6}")) {
                    out.append("<#").append(s, i + 2, i + 8).append('>');
                    i += 7;
                    continue;
                }
                String tag = LEGACY.get(n);
                if (tag != null) { out.append('<').append(tag).append('>'); i++; continue; }
                if (n == 'k') { i++; continue; }   // obfuscated text is not supported
            }
            out.append(c);
        }
        return out.toString();
    }

    /** Raw (still tagged) text with the {placeholders} filled in; the values are escaped so they can never inject tags. */
    String raw(String key, Map<String, String> vars) {
        String s = cfg.getString("messages." + key, DEFAULTS.getOrDefault(key, key));
        s = s.replace("{server-name}", serverName()).replace("{store-name}", storeName());   // admin-written text, so its colour tags are allowed
        for (Map.Entry<String, String> e : vars.entrySet()) s = s.replace("{" + e.getKey() + "}", value(e.getKey(), e.getValue()));
        return s;
    }

    /** Names an admin typed with colours (product "<yellow>VIP", event names) keep their colours; everything else is escaped. */
    private static final java.util.Set<String> COLOURED_NAMES = java.util.Set.of("product", "event", "closed");

    private static String value(String key, String v) {
        if (!COLOURED_NAMES.contains(key) || v == null) return MM.escapeTags(v == null ? "" : v);
        try {
            MM.deserialize(legacyToMini(v));      // must be valid on its own, otherwise show it as plain text
        } catch (RuntimeException e) {
            return MM.escapeTags(v);
        }
        // Only colour/style tags exist in our MiniMessage (no clicks, no links), so this cannot inject anything harmful.
        // The reset stops the name's colour from leaking into the rest of the sentence.
        return (v.indexOf('<') >= 0 || v.indexOf('&') >= 0) ? v + "<reset>" : v;
    }

    /** The server name and shop name from the top of config.yml (server-name, store-name). */
    String serverName() { return cfg.getString("server-name", "Server"); }
    String storeName() { return cfg.getString("store-name", "Shop"); }

    /** The start of every chat message, e.g. "[MyServer Shop] ". Built from prefix-format in config.yml. */
    String prefix() {
        return com.novavault.core.ChatPrefix.resolve(cfg.getString("prefix", ""), cfg.getString("prefix-format", ""), DEFAULT_PREFIX, serverName(), storeName());
    }

    static final String DEFAULT_PREFIX = "&8[&6{server-name} {store-name}&8] &r";

    Component get(String key, Map<String, String> vars) { return rich(prefix() + raw(key, vars)); }

    Component get(String key) { return get(key, Map.of()); }

    /** A line without the prefix (lists). */
    Component line(String key, Map<String, String> vars) { return rich(raw(key, vars)); }

    /** MiniMessage and/or '&' codes to a component. Never throws on bad input. */
    static Component rich(String text) {
        try {
            return MM.deserialize(legacyToMini(text));
        } catch (RuntimeException e) {
            return Component.text(text);
        }
    }

    /** The text with all colour tags and &-codes taken out. */
    static String plain(String text) {
        try { return MM.stripTags(legacyToMini(text)); } catch (RuntimeException e) { return text; }
    }

    /** Escapes text so that it is shown exactly as typed. */
    static String escape(String text) { return MM.escapeTags(text); }
}
