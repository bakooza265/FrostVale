package com.novavault.core;

class TopKeyTest {
    void testValidKeys() {
        Check.eq(new TopKey(1, "name"), TopKey.parse("top_1_name"));
        Check.eq(new TopKey(10, "balance"), TopKey.parse("TOP_10_Balance"));
        Check.eq(new TopKey(25, "balance"), TopKey.parse("top_25_value"));
    }

    void testPeriodsAndSkin() {
        Check.eq(new TopKey(3, "name", "weekly"), TopKey.parse("top_3_weekly"));
        Check.eq(new TopKey(3, "skin", "weekly"), TopKey.parse("top_3_weekly_skin"));
        Check.eq(new TopKey(2, "skin", "minutely"), TopKey.parse("top_2_minutely_skin"));
        Check.eq(new TopKey(3, "name", "hourly"), TopKey.parse("top_3_hourly"));
        Check.eq(new TopKey(1, "balance", "yearly"), TopKey.parse("top_1_yearly_value"));
        Check.eq(new TopKey(2, "skin", "alltime"), TopKey.parse("top_2_skin"));
        Check.eq(new TopKey(2, "name", "alltime"), TopKey.parse("top_2_alltime"));
        Check.yes(TopKey.parse("top_2_weekly_weekly") == null, "double period");
        Check.yes(TopKey.parse("top_2_name_weekly") == null, "period must come first");
        Check.yes(TopKey.parse("top_2_secondly") == null, "unknown period");
    }

    void testInvalidKeysAreRejected() {
        for (String bad : new String[]{"top_0_name", "top_26_name", "top_x_name", "top_1_rank", "top_1", "top__name", "top_1_name_x", "top_-1_name", "balance", "", "top_001_name"})
            Check.yes(TopKey.parse(bad) == null, "should be rejected: " + bad);
        Check.yes(TopKey.parse(null) == null, "null");
    }
}
