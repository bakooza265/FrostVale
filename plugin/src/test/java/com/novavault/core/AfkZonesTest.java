package com.novavault.core;

import java.util.ArrayList;
import java.util.List;

class AfkZonesTest {
    void testBoxFromAnyTwoCornersAndEdges() {
        AfkZones.Zone z = AfkZones.of("Pit", "world", 10, 70, 10, 0, 60, 0);
        Check.eq("pit", z.name());
        Check.yes(z.contains("world", 0.0, 60.0, 0.0) && z.contains("WORLD", 10.99, 70.99, 10.99), "corners inside");
        Check.yes(!z.contains("world", 11.0, 65, 5) && !z.contains("world", 5, 59.9, 5) && !z.contains("nether", 5, 65, 5), "outside");
        Check.yes(AfkZones.inAny(List.of(z), "world", 5, 65, 5) && !AfkZones.inAny(List.of(), "world", 5, 65, 5), "inAny");
    }

    void testSaveLoadAndBadLinesAreSkipped() {
        List<AfkZones.Zone> in = List.of(AfkZones.of("a", "world", 1, 2, 3, 4, 5, 6), AfkZones.of("b_2", "world_nether", -5, 0, -5, 5, 10, 5));
        List<String> lines = new ArrayList<>(AfkZones.format(in));
        lines.add("broken line");
        lines.add("x\tworld\t1\t2\tnotanumber\t4\t5\t6");
        lines.add("bad name!\tworld\t1\t2\t3\t4\t5\t6");
        List<String> bad = new ArrayList<>();
        Check.eq(in, AfkZones.parse(lines, bad));
        Check.eq(3, bad.size());
        Check.yes(AfkZones.validName("Pit_1") && !AfkZones.validName("a b") && !AfkZones.validName(""), "names");
    }
}
