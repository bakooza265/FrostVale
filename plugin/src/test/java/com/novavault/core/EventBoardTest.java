package com.novavault.core;

import java.time.Instant;
import java.util.Map;
import java.util.UUID;

class EventBoardTest {
    static final long NOW = Instant.parse("2026-10-30T12:00:00Z").toEpochMilli();
    final UUID me = UUID.randomUUID(), other = UUID.randomUUID();

    EventBoard board() {
        EventBoard b = new EventBoard();
        String json = "{'events':["
                + "{'slug':'halloween','name':'Halloween','tokenName':'Pumpkin Tokens','startsAt':'2026-10-25T00:00:00.000Z','endsAt':'2026-11-02T00:00:00.000Z','active':true,'top':[{'rank':1,'username':'Ann','balance':90},{'rank':2,'username':'Bob','balance':40}]},"
                + "{'slug':'xmas_2026','name':'Christmas','tokenName':'Candy Canes','startsAt':'2026-12-20T00:00:00.000Z','endsAt':'2027-01-02T00:00:00.000Z','active':false,'top':[]}],"
                + "'balances':{'" + me + "':{'halloween':25}}}";
        b.load(Json.parseObject(json.replace('\'', '"')));
        return b;
    }

    String v(EventBoard b, UUID p, String key) { return b.value(p, EventKey.parse(key), NOW, "-", "0"); }

    void testKeys() {
        Check.eq(new EventKey("halloween", "balance", 0), EventKey.parse("event_halloween_balance"));
        Check.eq(new EventKey("xmas_2026", "top_name", 3), EventKey.parse("EVENT_xmas_2026_top_3_name"));
        Check.eq(new EventKey("my-event", "top_balance", 10), EventKey.parse("event_my-event_top_10_value"));
        Check.eq(new EventKey("a_name", "balance", 0), EventKey.parse("event_a_name_balance"));
        Check.eq(new EventKey("halloween", "balance", 0), EventKey.parse("event_halloween_top"));
        Check.eq(new EventKey("halloween", "balance", 0), EventKey.parse("event_halloween_tokens"));
        Check.eq(new EventKey("halloween", "top_balance", 1), EventKey.parse("event_halloween_top_1_balance"));
        for (String bad : new String[]{"event_x", "event__balance", "event_halloween_top_0_name", "event_halloween_top_26_name", "event_halloween_cheese", "balance", ""})
            Check.yes(EventKey.parse(bad) == null, "should be rejected: " + bad);
    }

    void testValues() {
        EventBoard b = board();
        Check.eq("25", v(b, me, "event_halloween_balance"));
        Check.eq("0", v(b, other, "event_halloween_balance"));
        Check.eq("Pumpkin Tokens", v(b, me, "event_halloween_tokenname"));
        Check.eq("Halloween", v(b, me, "event_halloween_name"));
        Check.eq("true", v(b, me, "event_halloween_active"));
        Check.eq("false", v(b, me, "event_xmas_2026_active"));
        Check.eq("2d 12h", v(b, me, "event_halloween_timeleft"));
        Check.eq("", v(b, me, "event_xmas_2026_timeleft"));          // not started: nothing to count down
        Check.eq("Ann", v(b, me, "event_halloween_top_1_name"));
        Check.eq("40", v(b, me, "event_halloween_top_2_balance"));
        Check.eq("-", v(b, me, "event_halloween_top_3_name"));         // empty place
        Check.eq("0", v(b, me, "event_halloween_top_3_balance"));
        Check.eq("false", v(b, me, "event_gone_active"));              // an event that does not exist (or ended)
        Check.eq("", v(b, me, "event_gone_tokenname"));
    }

    void testKnowsAndTimeFormat() {
        EventBoard b = board();
        Check.yes(b.knows(me) && !b.knows(other), "only players the website told us about");
        Check.eq("<1m", EventBoard.left(30_000));
        Check.eq("12m", EventBoard.left(12 * 60_000));
        Check.eq("3h 5m", EventBoard.left((3 * 60 + 5) * 60_000));
        Check.eq("2d 3h", EventBoard.left(((2 * 24 + 3) * 60 + 7) * 60_000));
        Check.yes(b.slugs().containsAll(java.util.List.of("halloween", "xmas_2026")), "slugs");
    }
}
