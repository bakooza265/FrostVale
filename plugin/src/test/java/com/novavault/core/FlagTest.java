package com.novavault.core;

class FlagTest {
    void testEveryWayOfSayingOnAndOff() {
        for (String on : new String[]{"true", "TRUE", "enabled", "Enabled", "enable", "on", "ON", "yes", " Yes ", "y", "1"}) Check.eq(true, Flag.of(on, false));
        for (String off : new String[]{"false", "FALSE", "disabled", "Disabled", "disable", "off", "OFF", "no", "n", "0"}) Check.eq(false, Flag.of(off, true));
        Check.eq(true, Flag.of(Boolean.TRUE, false));
        Check.eq(false, Flag.of(Boolean.FALSE, true));
        Check.eq(true, Flag.of(1, false));
        Check.eq(false, Flag.of(0, true));
    }

    void testUnknownKeepsDefault() {
        Check.eq(true, Flag.of("maybe", true));
        Check.eq(false, Flag.of("maybe", false));
        Check.eq(true, Flag.of(null, true));
        Check.eq(false, Flag.of("", false));
    }

    void testConfigFilesAcceptWords() {
        SimpleYaml y = SimpleYaml.parse("a:\n  enabled: disabled\n  push: on\n  x: no\n  y: Enabled\n  z: banana\n");
        Check.eq(false, y.getBoolean("a.enabled", true));
        Check.eq(true, y.getBoolean("a.push", false));
        Check.eq(false, y.getBoolean("a.x", true));
        Check.eq(true, y.getBoolean("a.y", false));
        Check.eq(true, y.getBoolean("a.z", true));
    }
}
