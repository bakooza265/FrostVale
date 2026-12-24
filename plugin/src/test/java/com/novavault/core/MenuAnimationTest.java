package com.novavault.core;

import java.util.HashSet;
import java.util.List;
import java.util.Set;

class MenuAnimationTest {
    private static MenuAnimation cfg(String yaml) { return MenuAnimation.load(SimpleYaml.parse(yaml)); }

    void testOffByDefault() {
        Check.eq(false, MenuAnimation.off().enabled);
        Check.eq(false, cfg("api:\n  site: x\n").enabled);
        Check.eq(false, cfg("experimental:\n  animated-menus:\n    shop: true\n").enabled);   // section without enabled: still off
        Check.eq(false, MenuAnimation.off().idleActive());
    }

    void testSwitchedOnAcceptsWords() {
        Check.eq(true, cfg("experimental:\n  animated-menus:\n    enabled: enabled\n").enabled);
        Check.eq(true, cfg("experimental:\n  animated-menus:\n    enabled: on\n").enabled);
        Check.eq(false, cfg("experimental:\n  animated-menus:\n    enabled: disabled\n").enabled);
    }

    void testDefaultsWhenOn() {
        MenuAnimation a = cfg("experimental:\n  animated-menus:\n    enabled: true\n");
        Check.eq("sweep", a.openEffect); Check.eq("wave", a.idleEffect);
        Check.eq(1, a.openStepTicks); Check.eq(6, a.idleTicks); Check.eq(0, a.maxSeconds);
        Check.eq(true, a.shop); Check.eq(true, a.vote); Check.eq(true, a.idleActive());
        Check.eq(0, a.warnings.size());
    }

    void testWrongValuesFallBackWithWarning() {
        MenuAnimation a = cfg("experimental:\n  animated-menus:\n    enabled: true\n    open-effect: spin\n    idle-effect: disco\n    open-step-ticks: 99\n    idle-interval-ticks: 0\n");
        Check.eq("sweep", a.openEffect); Check.eq("wave", a.idleEffect);
        Check.eq(5, a.openStepTicks); Check.eq(2, a.idleTicks);
        Check.eq(4, a.warnings.size());
    }

    void testColoursMustBeGlassPanes() {
        MenuAnimation a = cfg("experimental:\n  animated-menus:\n    enabled: true\n    colors:\n      - red_stained_glass_pane\n      - DIAMOND_SWORD\n      - blue_stained_glass_pane\n");
        Check.eq(List.of("RED_STAINED_GLASS_PANE", "BLUE_STAINED_GLASS_PANE"), a.palette);
        Check.eq(1, a.warnings.size());
        MenuAnimation one = cfg("experimental:\n  animated-menus:\n    enabled: true\n    colors:\n      - red_stained_glass_pane\n");
        Check.eq(MenuAnimation.DEFAULT_PALETTE, one.palette);
        Check.yes(!one.warnings.isEmpty(), "warns about a single colour");
    }

    void testEveryRevealStepCoversEachSlotExactlyOnce() {
        for (int size : new int[]{9, 18, 27, 36, 45, 54}) {
            for (String effect : new String[]{"none", "sweep", "center", "rows"}) {
                Set<Integer> seen = new HashSet<>();
                int count = 0;
                for (List<Integer> step : MenuAnimation.revealSteps(size, effect)) for (int s : step) { seen.add(s); count++; }
                Check.eq(size + " " + effect + " unique", size, seen.size());
                Check.eq(size + " " + effect + " total", size, count);
                for (int s : seen) Check.yes(s >= 0 && s < size, "slot in range");
            }
        }
    }

    void testRevealShapes() {
        Check.eq(9, MenuAnimation.revealSteps(54, "sweep").size());
        Check.eq(6, MenuAnimation.revealSteps(54, "rows").size());
        Check.eq(1, MenuAnimation.revealSteps(54, "none").size());
        Check.eq(List.of(0, 9, 18, 27, 36, 45), MenuAnimation.revealSteps(54, "sweep").get(0));
        List<List<Integer>> c = MenuAnimation.revealSteps(27, "center");
        Check.yes(c.get(0).contains(13), "centre slot first");
        Check.yes(c.get(c.size() - 1).contains(0) && c.get(c.size() - 1).contains(8), "corners last");
    }

    void testPanesMoveAndStayInPalette() {
        MenuAnimation a = cfg("experimental:\n  animated-menus:\n    enabled: true\n    idle-effect: wave\n");
        Check.yes(!a.paneAt(0, 45).equals(a.paneAt(1, 45)), "wave changes between frames");
        Check.yes(!a.paneAt(0, 45).equals(a.paneAt(0, 46)), "wave differs between neighbours");
        for (String e : new String[]{"wave", "rainbow", "pulse"}) {
            MenuAnimation b = cfg("experimental:\n  animated-menus:\n    enabled: true\n    idle-effect: " + e + "\n");
            for (int f = 0; f < 200; f++) for (int s = 0; s < 54; s++) Check.yes(b.palette.contains(b.paneAt(f, s)), e + " stays in palette");
        }
        MenuAnimation p = cfg("experimental:\n  animated-menus:\n    enabled: true\n    idle-effect: pulse\n");
        Check.eq(p.paneAt(0, 45), p.paneAt(0, 53));
        Check.eq("GRAY_STAINED_GLASS_PANE", cfg("experimental:\n  animated-menus:\n    enabled: true\n    idle-effect: none\n").paneAt(5, 5));
        Check.eq(false, cfg("experimental:\n  animated-menus:\n    enabled: true\n    idle-effect: none\n").idleActive());
    }

    void testBalancePulse() {
        MenuAnimation a = cfg("experimental:\n  animated-menus:\n    enabled: true\n");
        Check.eq("GOLD_INGOT", a.balanceMaterial(0));
        Check.eq("GOLD_BLOCK", a.balanceMaterial(3));
        Check.eq("GOLD_INGOT", MenuAnimation.off().balanceMaterial(3));
        Check.eq("GOLD_INGOT", cfg("experimental:\n  animated-menus:\n    enabled: true\n    balance-pulse: off\n").balanceMaterial(3));
    }

    void testTickingCoversPaneColoursAndBalancePulse() {
        Check.eq(false, MenuAnimation.off().ticking());
        Check.eq(true, cfg("experimental:\n  animated-menus:\n    enabled: true\n").ticking());
        Check.eq(true, cfg("experimental:\n  animated-menus:\n    enabled: true\n    idle-effect: none\n").ticking());   // balance still pulses
        Check.eq(false, cfg("experimental:\n  animated-menus:\n    enabled: true\n    idle-effect: none\n    balance-pulse: no\n").ticking());
        Check.eq(false, cfg("experimental:\n  animated-menus:\n    enabled: false\n").ticking());
    }

    void testTheShippedConfigHasItOffAndEveryValueIsAccepted() throws Exception {
        String text = java.nio.file.Files.readString(java.nio.file.Path.of("../../../RealApi/RealtotimAPI/src/main/resources/config.yml"));
        SimpleYaml nested = SimpleYaml.parse(text);
        ConfigView y = new ConfigView() {
            public String getString(String p, String d) { return nested.getString("novavault." + p, d); }
            public int getInt(String p, int d) { return nested.getInt("novavault." + p, d); }
            public boolean getBoolean(String p, boolean d) { return nested.getBoolean("novavault." + p, d); }
            public List<String> getStringList(String p) { return nested.getStringList("novavault." + p); }
            public List<String> keys(String p) { return nested.keys("novavault." + p); }
        };
        MenuAnimation a = MenuAnimation.load(y);
        Check.eq(false, a.enabled);            // off by default
        Check.eq(0, a.warnings.size());        // every shipped value is valid
        Check.eq(8, a.palette.size());
        Check.eq("sweep", a.openEffect); Check.eq("wave", a.idleEffect);
        Check.yes(text.contains("EXPERIMENTAL FEATURES"), "the section says it is experimental");
        Check.yes(text.indexOf("EXPERIMENTAL FEATURES") < text.indexOf("animated-menus:"), "the experimental notice is above the option");
    }
}
