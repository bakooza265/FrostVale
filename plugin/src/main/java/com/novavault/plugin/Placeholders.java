package com.novavault.plugin;

import com.novavault.core.PlayerInfo;
import com.novavault.core.EventKey;
import com.novavault.core.SyncService;
import com.novavault.core.TopKey;
import me.clip.placeholderapi.expansion.PlaceholderExpansion;
import org.bukkit.OfflinePlayer;
import org.jetbrains.annotations.NotNull;

/** Top token holders: %novavault_top_1_name%, %novavault_top_1_balance% (places 1 to 25), also _value as another name for _balance. %novavault_balance_formatted% gives 1,234.
 *  %novavault_balance% and %novavault_tokens_top% are plain numbers (own tokens), so AJLeaderboards can rank it. %novavault_balance%, %novavault_playtime% and %novavault_rank% (highest rank, plain text) and %novavault_rank_colored% (with its colours, gradient and animation). Rank data is refreshed when the player joins. Read from the in-memory cache only: never calls the website. */
final class Placeholders extends PlaceholderExpansion {
    private final NovaVaultPlugin plugin;
    private final SyncService sync;

    private final TopBoard top;
    private final EventSync events;
    private final AllBalancesSync everyone;
    private final String id;

    /** id is "novavault", or the short extra name from config (placeholders.extra-identifier) so %tokens_balance% works too. */
    Placeholders(NovaVaultPlugin plugin, SyncService sync, TopBoard top, EventSync events, AllBalancesSync everyone, String id) { this.plugin = plugin; this.sync = sync; this.top = top; this.events = events; this.everyone = everyone; this.id = id; }

    @Override public @NotNull String getIdentifier() { return id; }
    @Override public @NotNull String getAuthor() { return "Realtotim"; }
    @Override public @NotNull String getVersion() { return plugin.getPluginMeta().getVersion(); }
    @Override public boolean persist() { return false; }   // must go away when the plugin is unloaded (PlugManX / reload)

    @Override
    public String onRequest(OfflinePlayer player, @NotNull String params) {
        String key = params.toLowerCase();
        if (key.startsWith("top_")) return topPlaceholder(key);
        if (key.startsWith("event_")) return eventPlaceholder(player, key);
        if (player == null) return "";
        PlayerInfo info = sync.cache().get(player.getUniqueId());
        return switch (key) {
            // Online players: the live value. Offline players (leaderboard plugins ask for them too): the list loaded from the website.
            // A player nobody knows answers with nothing (not 0), so leaderboard plugins do not record a fake zero.
            case "balance", "tokens", "tokens_top" -> tokens(player, info, false);
            case "balance_formatted" -> tokens(player, info, true);
            case "playtime" -> info == null ? "0m" : TokensCommand.duration(info.playtimeTotalSeconds());
            case "linked" -> info != null && info.linked() ? "yes" : "no";
            case "linked_tag" -> info != null && info.linked() ? plugin.getConfig().getString("integrations.linked-tag", "") : plugin.getConfig().getString("integrations.unlinked-tag", "");
            case "rank_plain" -> info == null ? "" : info.rankDisplay().replaceAll("(?i)[&§][0-9a-fk-or]|&#[0-9a-f]{6}|<[^>]*>", "");
            case "rank" -> info == null ? "" : info.rank();
            case "rank_colored" -> info == null ? "" : RankText.colored(info.rankDisplay(), info.rankAnimated(), System.currentTimeMillis());
            default -> null;
        };
    }

    private String tokens(OfflinePlayer player, PlayerInfo info, boolean pretty) {
        Long v = info != null ? Long.valueOf(info.balance()) : everyone.all().tokens(player.getUniqueId());
        if (v == null) return player.isOnline() ? "0" : "";
        return pretty ? String.format(java.util.Locale.US, "%,d", v) : String.valueOf(v);
    }

    /** event_<id>_balance, _tokenname, _name, _active, _timeleft, _top_<n>_name, _top_<n>_balance */
    private String eventPlaceholder(OfflinePlayer player, String key) {
        EventKey k = EventKey.parse(key);
        if (k == null) return null;
        boolean ownValue = k.field().equals("balance");
        // An offline player we know nothing about answers with nothing (not 0), so leaderboard plugins do not record a fake zero.
        if (ownValue && player != null && !events.board().knows(player.getUniqueId())) {
            Long v = everyone.all().event(player.getUniqueId(), k.slug());   // an offline player: use the full list from the website
            if (v != null) return String.valueOf(v);
        }
        if (ownValue && (player == null || (!player.isOnline() && !events.board().knows(player.getUniqueId())))) return "";
        return events.board().value(player == null ? new java.util.UUID(0, 0) : player.getUniqueId(), k, System.currentTimeMillis(),
                plugin.getConfig().getString("placeholders.top-empty-name", "-"), plugin.getConfig().getString("placeholders.top-empty-balance", "0"));
    }

    /** top_<place>[_period][_name|_balance|_value|_skin]; the skin is the textures value (base64) when it is known, else empty. */
    private String topPlaceholder(String key) {
        TopKey k = TopKey.parse(key);
        if (k == null) return null;
        TopBoard.Row row = top.at(k.period(), k.place());
        return switch (k.field()) {
            case "name" -> row == null ? plugin.getConfig().getString("placeholders.top-empty-name", "-") : row.name();
            case "skin" -> row == null ? "" : plugin.skinOf(row.uuid(), row.name());
            default -> row == null ? plugin.getConfig().getString("placeholders.top-empty-balance", "0") : String.valueOf(row.balance());
        };
    }
}
