package com.novavault.core;

import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import com.destroystokyo.paper.profile.ProfileProperty;
import net.skinsrestorer.api.SkinsRestorerProvider;
import org.bukkit.entity.Player;

class SkinTexturesTest {
    private static final UUID ID = UUID.fromString("069a79f4-44e9-4726-a5be-fca90e38aaf5");
    private static Player player(String value) { return () -> () -> value == null ? Set.of() : Set.of(new ProfileProperty("other", "x"), new ProfileProperty("textures", value)); }
    private final ClassLoader cl = getClass().getClassLoader();

    void testSkinsRestorerWinsWhenInstalled() {
        SkinsRestorerProvider.STORAGE = (id, name) -> Optional.of(() -> "SR-VALUE");
        Check.eq("SR-VALUE", SkinTextures.find(player("PROFILE-VALUE"), ID, "Bob", cl));
    }

    void testFallsBackToTheProfileWhenSkinsRestorerKnowsNothing() {
        SkinsRestorerProvider.STORAGE = (id, name) -> Optional.empty();
        Check.eq("PROFILE-VALUE", SkinTextures.find(player("PROFILE-VALUE"), ID, "Bob", cl));
        SkinsRestorerProvider.STORAGE = (id, name) -> { throw new IllegalStateException("not ready"); };
        Check.eq("PROFILE-VALUE", SkinTextures.find(player("PROFILE-VALUE"), ID, "Bob", cl));
    }

    void testNothingFoundIsNullNotAnError() {
        SkinsRestorerProvider.STORAGE = (id, name) -> Optional.empty();
        Check.yes(SkinTextures.find(player(null), ID, "Bob", cl) == null, "no textures anywhere");
        Check.yes(SkinTextures.find(null, ID, "Bob", cl) == null, "no player");
        Check.yes(SkinTextures.find(player("x".repeat(7000)), ID, "Bob", cl) == null, "absurdly long value is ignored");
        Check.yes(SkinTextures.find(player("v"), ID, "Bob", new ClassLoader(null) {}) == null, "neither class available");
    }
}
