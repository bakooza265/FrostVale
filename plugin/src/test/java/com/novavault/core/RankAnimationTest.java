package com.novavault.core;

class RankAnimationTest {
    void testPhaseStaysInRangeAndMovesBackAndForth() {
        double min = 9, max = -9;
        for (long t = 0; t < 10_000; t += 50) {
            double p = RankAnimation.phase(t);
            Check.yes(p >= -1.0 && p <= 1.0, "phase out of range: " + p);
            min = Math.min(min, p); max = Math.max(max, p);
        }
        Check.yes(min <= -0.9 && max >= 0.9, "phase should sweep the whole range, got " + min + ".." + max);
        Check.yes(RankAnimation.phase(0) != RankAnimation.phase(RankAnimation.FRAME_MS * 5), "the colours must change between frames");
        // smooth: neighbouring frames never jump
        for (long t = 0; t < 8_000; t += RankAnimation.FRAME_MS)
            Check.yes(Math.abs(RankAnimation.phase(t) - RankAnimation.phase(t + RankAnimation.FRAME_MS)) <= 0.21, "jump at " + t);
    }

    void testPhaseIsAddedToRainbowAndGradientButNotTwice() {
        Check.eq("<rainbow:0.5>[Owner]", RankAnimation.withPhase("<rainbow>[Owner]", 0.5));
        Check.eq("<gradient:#ff0000:#0000ff:-0.25>Dev", RankAnimation.withPhase("<gradient:#ff0000:#0000ff>Dev", -0.25));
        Check.eq("<gradient:red:blue:0.1>Dev", RankAnimation.withPhase("<gradient:red:blue:0.1>Dev", 0.9));   // admin already set one
        Check.eq("<gold>[VIP]", RankAnimation.withPhase("<gold>[VIP]", 0.5));
        Check.eq("<bold><rainbow:1.0>x</rainbow></bold>", RankAnimation.withPhase("<bold><rainbow>x</rainbow></bold>", 1.0));
    }
}
