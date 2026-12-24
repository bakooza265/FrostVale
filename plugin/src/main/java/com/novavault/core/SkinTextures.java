package com.novavault.core;

import java.lang.reflect.Method;
import java.util.Optional;
import java.util.UUID;

/**
 * Finds the skin a player is wearing, as the "textures" value (base64 text) the website can turn into a picture.
 * First asks SkinsRestorer (if installed), then falls back to the skin data on the player's own profile, which is where
 * SkinsRestorer puts its skin once it has applied it. Everything is done by name (reflection), so the plugin
 * builds and runs without SkinsRestorer, and any mismatch simply means "no skin found" (the website then asks Mojang by UUID).
 */
public final class SkinTextures {
    private SkinTextures() {}

    public static String find(Object player, UUID uuid, String name, ClassLoader loader) {
        String v = fromSkinsRestorer(uuid, name, loader);
        return v != null ? v : fromProfile(player, loader);
    }

    /** SkinsRestorer's skin for this player, or null (not installed, not ready, or no skin set). Works on every platform SkinsRestorer supports. */
    public static String fromSkinsRestorer(UUID uuid, String name, ClassLoader loader) {
        try {
            Class<?> provider = Class.forName("net.skinsrestorer.api.SkinsRestorerProvider", false, loader);
            Object api = provider.getMethod("get").invoke(null);
            Class<?> apiType = Class.forName("net.skinsrestorer.api.SkinsRestorer", false, loader);
            Object storage = apiType.getMethod("getPlayerStorage").invoke(api);
            Class<?> storageType = Class.forName("net.skinsrestorer.api.storage.PlayerStorage", false, loader);
            Object result = storageType.getMethod("getSkinForPlayer", UUID.class, String.class).invoke(storage, uuid, name);
            if (!(result instanceof Optional<?> opt) || opt.isEmpty()) return null;
            Class<?> propType = Class.forName("net.skinsrestorer.api.property.SkinProperty", false, loader);
            Object value = propType.getMethod("getValue").invoke(opt.get());
            return clean(value);
        } catch (Throwable t) { return null; }
    }

    static String fromProfile(Object player, ClassLoader loader) {
        if (player == null) return null;
        try {
            Method get = Class.forName("org.bukkit.entity.Player", false, loader).getMethod("getPlayerProfile");
            Object profile = get.invoke(player);
            if (profile == null) return null;
            Object props = Class.forName("com.destroystokyo.paper.profile.PlayerProfile", false, loader).getMethod("getProperties").invoke(profile);
            if (!(props instanceof Iterable<?> it)) return null;
            Class<?> propType = Class.forName("com.destroystokyo.paper.profile.ProfileProperty", false, loader);
            Method getName = propType.getMethod("getName"), getValue = propType.getMethod("getValue");
            for (Object p : it) if ("textures".equals(getName.invoke(p))) return clean(getValue.invoke(p));
        } catch (Throwable t) { /* not available on this server */ }
        return null;
    }

    private static String clean(Object v) {
        if (!(v instanceof String s)) return null;
        s = s.trim();
        return s.isEmpty() || s.length() > 6000 ? null : s;
    }
}
