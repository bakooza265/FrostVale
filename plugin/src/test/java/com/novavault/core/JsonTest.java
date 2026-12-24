package com.novavault.core;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

class JsonTest {
    void testRoundTripsNestedValues() {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("s", "hi \"there\"\n\t\\ \u00e9 \u2603 \ud83d\ude00");
        m.put("n", 42L);
        m.put("neg", -7L);
        m.put("d", 1.5);
        m.put("t", true);
        m.put("nil", null);
        m.put("list", List.of(1L, "x", List.of()));
        m.put("obj", Map.of("k", "v"));
        Map<String, Object> back = Json.parseObject(Json.stringify(m));
        Check.eq(m.get("s"), back.get("s"));
        Check.eq(42L, back.get("n"));
        Check.eq(-7L, back.get("neg"));
        Check.eq(1.5, back.get("d"));
        Check.eq(true, back.get("t"));
        Check.yes(back.containsKey("nil") && back.get("nil") == null, "null kept");
        Check.eq(List.of(1L, "x", List.of()), back.get("list"));
    }

    void testParsesWhatTheWebsiteSends() {
        Map<String, Object> m = Json.parseObject(" {\"ok\": true, \"data\": {\"balance\": 12, \"rows\": [{\"a\":1},{\"a\":2}], \"x\": 1e3, \"big\": 12345678901234}} ");
        Map<String, Object> data = Json.obj(m, "data");
        Check.eq(12L, Json.num(data, "balance", -1));
        Check.eq(2, Json.objects(data, "rows").size());
        Check.eq(1000.0, data.get("x"));
        Check.eq(12345678901234L, data.get("big"));
        Check.eq(7L, Json.num(data, "missing", 7));
        Check.eq("d", Json.str(data, "missing", "d"));
        Check.eq(List.of(), Json.strings(data, "missing"));
    }

    void testParsesUnicodeEscapes() {
        Check.eq("\u00e9\ud83d\ude00", Json.parse("\"\\u00e9\\ud83d\\ude00\""));
        Check.eq("a/b", Json.parse("\"a\\/b\""));
    }

    void testRejectsMalformedInput() {
        for (String bad : new String[]{"", "{", "{\"a\":}", "[1,]", "{'a':1}", "tru", "\"abc", "{\"a\":1} x", "01x", "\"\\q\"", "[1 2]", "{\"a\" 1}", "-", "1."}) {
            Check.throwsA(IllegalArgumentException.class, () -> Json.parse(bad));
        }
    }

    void testRejectsRunawayNesting() {
        String deep = "[".repeat(200) + "]".repeat(200);
        Check.throwsA(IllegalArgumentException.class, () -> Json.parse(deep));
    }

    void testWriterEscapesControlCharacters() {
        Check.eq("\"\\u0001\\n\"", Json.stringify("\u0001\n"));
        Check.throwsA(IllegalArgumentException.class, () -> Json.stringify(Double.NaN));
        Check.throwsA(IllegalArgumentException.class, () -> Json.stringify(new Object()));
    }
}
