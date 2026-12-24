package net.skinsrestorer.api;
/** Test stand-in for SkinsRestorer's API entry point. */
public final class SkinsRestorerProvider {
    public static net.skinsrestorer.api.storage.PlayerStorage STORAGE;
    public static SkinsRestorer get() { return () -> STORAGE; }
}
