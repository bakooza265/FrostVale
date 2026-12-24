package com.novavault.core;

import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Method;
import java.util.List;

/** Runs every method named test* in each listed class. Exit code 1 if anything fails. */
public final class TestRunner {
    public static void main(String[] args) throws Exception {
        List<Class<?>> classes = List.of(JsonTest.class, SignerTest.class, SettingsTest.class, PlaytimeTrackerTest.class,
                OutboxTest.class, RankAnimationTest.class, TopKeyTest.class, HologramTest.class, AllBalancesTest.class, EventBoardTest.class, PlaceholderSuggestTest.class, RewardExecutorTest.class, ApiClientTest.class, SyncServiceTest.class, ConsoleTest.class, SkinTexturesTest.class, ServerRoleTest.class, FlagTest.class, CommandSettingsTest.class, AfkZonesTest.class, ShopPagingTest.class, ConfigOverlayTest.class, RealtotimApiLinkTest.class, HostTest.class, MenuAnimationTest.class, FolderMigrationTest.class, ChatPrefixTest.class, ApiSetupTest.class);
        int passed = 0;
        int failed = 0;
        for (Class<?> c : classes) {
            for (Method m : c.getDeclaredMethods()) {
                if (!m.getName().startsWith("test")) continue;
                m.setAccessible(true);
                try {
                    m.invoke(c.getDeclaredConstructor().newInstance());
                    passed++;
                    System.out.println("  ok   " + c.getSimpleName() + "." + m.getName());
                } catch (InvocationTargetException e) {
                    failed++;
                    System.out.println("  FAIL " + c.getSimpleName() + "." + m.getName() + ": " + e.getCause());
                    StackTraceElement[] st = e.getCause().getStackTrace();
                    for (int i = 0; i < Math.min(4, st.length); i++) System.out.println("         at " + st[i]);
                }
            }
        }
        System.out.println("\n" + passed + " passed, " + failed + " failed");
        System.exit(failed == 0 ? 0 : 1);
    }
}
