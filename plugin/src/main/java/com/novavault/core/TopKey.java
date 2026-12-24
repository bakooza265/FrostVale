package com.novavault.core;

import java.util.List;
import java.util.Locale;

/**
 * Reads top placeholders: top_3_name, top_10_balance (places 1 to 25; "value" = "balance"), and with a period and/or the skin:
 * top_3_weekly (name), top_3_weekly_balance, top_3_weekly_skin, top_3_skin. Periods: alltime (default), minutely, hourly, daily, weekly, monthly, yearly.
 * For the periods other than alltime the balance is the tokens EARNED in that period.
 */
public record TopKey(int place, String field, String period) {
    public static final int MAX_PLACE = 25;
    public static final List<String> PERIODS = List.of("alltime", "minutely", "hourly", "daily", "weekly", "monthly", "yearly");

    public TopKey(int place, String field) { this(place, field, "alltime"); }

    /** Returns null when the text is not a valid top placeholder. */
    public static TopKey parse(String key) {
        if (key == null) return null;
        String[] p = key.toLowerCase(Locale.ROOT).split("_", -1);
        if (p.length < 3 || p.length > 4 || !p[0].equals("top") || !p[1].matches("[0-9]{1,2}")) return null;
        int place = Integer.parseInt(p[1]);
        if (place < 1 || place > MAX_PLACE) return null;
        String period = "alltime", field = null;
        int i = 2;
        boolean sawPeriod = false;
        if (PERIODS.contains(p[i])) { period = p[i++]; sawPeriod = true; }
        if (i < p.length) {
            field = switch (p[i]) {
                case "name" -> "name";
                case "balance", "value" -> "balance";
                case "skin" -> "skin";
                default -> null;
            };
            if (field == null || i != p.length - 1) return null;
        } else if (!sawPeriod) {
            return null;
        }
        return new TopKey(place, field == null ? "name" : field, period);
    }
}
