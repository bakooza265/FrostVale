package com.novavault.core;

import java.util.List;

class HologramTest {
    void testSaveAndLoadRoundTrip() {
        List<Hologram.Def> defs = List.of(new Hologram.Def("spawn", "world", 10.5, 64, -3.25, "tokens", 10), new Hologram.Def("hw", "world_nether", 1, 2, 3, "event:halloween", 5));
        Check.eq(defs, Hologram.parse(Hologram.format(defs)));
    }

    void testDamagedLinesAreSkippedAndSizesClamped() {
        List<Hologram.Def> d = Hologram.parse(List.of("bad", "Spawn\tworld\t1\t2\t3\ttokens\t5", "ok\tworld\tx\t2\t3\ttokens\t5", "big\tworld\t1\t2\t3\ttokens\t999", "evil\tworld\t1\t2\t3\tevent:a b\t5", "fine\tworld\t1\t2\t3\ttokens\t0"));
        Check.eq(2, d.size());
        Check.eq(Hologram.MAX_SIZE, d.get(0).size());
        Check.eq(1, d.get(1).size());
    }

    void testKindOf() {
        Check.eq("tokens", Hologram.kindOf("tokens"));
        Check.eq("event:halloween", Hologram.kindOf("halloween"));
        Check.eq("event:halloween", Hologram.kindOf("event:Halloween"));
        Check.yes(Hologram.kindOf("bad name") == null, "spaces are not allowed");
    }

    void testTextHasTitleRowsAndEmptyPlaces() {
        String t = Hologram.text("&6Top", "#{rank} {player} {balance}", "#{rank} ---", 3, List.of(new Hologram.Row("Steve", 12345), new Hologram.Row("{rank}", 7)), "Halloween");
        Check.eq("&6Top\n#1 Steve 12,345\n#2 {rank} 7\n#3 ---", t);
        Check.eq("Halloween Top\n#1 ---", Hologram.text("{event} Top", "x", "#{rank} ---", 1, List.of(), "Halloween"));
    }
}
