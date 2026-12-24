package com.novavault.core;

import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Reads event placeholder names:
 *   event_halloween_tokens         the same number; use THIS name for AJLeaderboards (it dislikes names with "top" in them)
 *   event_halloween_balance        the player's Halloween tokens (a plain number)
 *   event_halloween_top            the same number (a name leaderboard plugins like AJLeaderboards accept)
 *   event_halloween_tokenname      e.g. "Pumpkin Tokens"
 *   event_halloween_name           e.g. "Halloween"
 *   event_halloween_active         true / false
 *   event_halloween_timeleft       e.g. "2d 3h" while it runs, empty otherwise
 *   event_halloween_top_1_name / event_halloween_top_1_balance   (places 1 to 25; _value = _balance)
 */
public record EventKey(String slug, String field, int place) {
    private static final Pattern P = Pattern.compile("^event_([a-z0-9][a-z0-9_-]{0,31}?)_(balance|tokens|top|tokenname|name|active|timeleft|top_([0-9]{1,2})_(name|balance|value))$");

    /** Returns null when the text is not a valid event placeholder. */
    public static EventKey parse(String key) {
        if (key == null) return null;
        Matcher m = P.matcher(key.toLowerCase(Locale.ROOT));
        if (!m.matches()) return null;
        if (m.group(3) == null) return new EventKey(m.group(1), m.group(2).equals("top") || m.group(2).equals("tokens") ? "balance" : m.group(2), 0);   // event_<id>_top = the player's own number (for AJLeaderboards)
        int place = Integer.parseInt(m.group(3));
        if (place < 1 || place > TopKey.MAX_PLACE) return null;
        return new EventKey(m.group(1), "top_" + (m.group(4).equals("name") ? "name" : "balance"), place);
    }
}
