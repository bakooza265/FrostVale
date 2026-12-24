package com.novavault.core;

import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Method;
import java.util.Map;
import java.util.Set;

/**
 * Asks the RealtotimAPI plugin for NovaVault's settings and messages (its "novavault:" config section).
 * It is called by name (reflection), so NovaVault needs no RealtotimAPI file to be built, and a plugin that merely has the right
 * name but not the right content is refused with a plain-English reason.
 */
public final class RealtotimApiLink {
    private RealtotimApiLink() { }

    /** Never taken from the other plugin: the website connection (URL and secret) stays in NovaVault's own config.yml. */
    public static final Set<String> KEEP_LOCAL = Set.of("api");

    /** Thrown with a message meant for the server owner. */
    public static final class Problem extends Exception {
        public Problem(String message) { super(message); }
    }

    /** @param reloadFirst ask RealtotimAPI to re-read its config.yml from disk before answering */
    public static Map<String, Object> fetch(ClassLoader loader, boolean reloadFirst) throws Problem {
        GuardSettings g;
        try { g = GuardSettings.load(RealtotimApiLink.class.getClassLoader()); }
        catch (GuardSettings.Invalid e) { throw new Problem(e.getMessage()); }
        return fetch(loader, reloadFirst, g);
    }

    /** The rules come from {@link GuardSettings} (the hidden file inside the jar). */
    public static Map<String, Object> fetch(ClassLoader loader, boolean reloadFirst, GuardSettings g) throws Problem {
        String name = g.pluginName();
        Class<?> api;
        try {
            api = Class.forName(g.apiClass(), true, loader);
        } catch (ClassNotFoundException | LinkageError e) {
            throw new Problem("The plugin called " + name + " is not the real one (class " + g.apiClass() + " is missing). Install the real " + name + ".");
        }
        try {
            for (String m : g.requiredMethods()) {
                boolean found = false;
                for (Method x : api.getMethods()) if (x.getName().equals(m) && java.lang.reflect.Modifier.isStatic(x.getModifiers())) { found = true; break; }
                if (!found) throw new Problem(name + " is too old or not the real one: it has no method '" + m + "'. Use " + name + " " + g.minVersion() + " or newer.");
            }
            if (!g.allowedSha256().isEmpty()) {
                String hash = jarHash(api);
                if (hash == null || !g.allowedSha256().contains(hash)) throw new Problem(name + " is not one of the approved jars (its hash is " + hash + ").");
            }
            if (reloadFirst) {
                try { api.getMethod("reload").invoke(null); } catch (NoSuchMethodException ignored) { /* older API: nothing to reload */ }
            }
            String v = String.valueOf(api.getMethod("apiVersion").invoke(null));
            if (ApiVersion.parse(v) == null) throw new Problem(name + " reports a version I cannot read ('" + v + "'). Install the real " + name + ".");
            if (ApiVersion.compare(v, g.minVersion()) < 0) throw new Problem(name + " " + v + " is too old: NovaVault needs " + g.minVersion() + " or newer. Update " + name + ".");
            if (ApiVersion.compare(v, g.maxVersion()) > 0) throw new Problem(name + " " + v + " is newer than this NovaVault supports (up to " + g.maxVersion() + "). Update NovaVault.");
            Method m = api.getMethod("novavaultSettings");
            Object r = m.invoke(null);
            if (!(r instanceof Map<?, ?> map) || map.isEmpty()) {
                throw new Problem(name + " has no 'novavault:' section in its config.yml. Use " + name + " " + g.minVersion() + " or newer and keep its default config.yml (delete plugins/" + name + "/config.yml and restart to get a fresh one).");
            }
            Map<String, Object> flat = ConfigOverlay.flatten(map, KEEP_LOCAL);
            if (flat.isEmpty()) throw new Problem("The 'novavault:' section of " + name + "'s config.yml is empty.");
            return flat;
        } catch (NoSuchMethodException e) {
            throw new Problem("This " + name + " is too old or not the real one: it cannot report its version or hand over NovaVault's settings. Use " + name + " " + g.minVersion() + " or newer.");
        } catch (InvocationTargetException | IllegalAccessException e) {
            throw new Problem(name + " could not hand over NovaVault's settings: " + (e.getCause() != null ? e.getCause() : e));
        }
    }

    /** SHA-256 (lowercase hex) of the jar file the class was loaded from, or null if it did not come from a file. */
    static String jarHash(Class<?> c) {
        try {
            var src = c.getProtectionDomain().getCodeSource();
            if (src == null) return null;
            java.nio.file.Path jar = java.nio.file.Path.of(src.getLocation().toURI());
            if (!java.nio.file.Files.isRegularFile(jar)) return null;
            java.security.MessageDigest d = java.security.MessageDigest.getInstance("SHA-256");
            try (java.io.InputStream in = java.nio.file.Files.newInputStream(jar)) {
                byte[] buf = new byte[8192];
                for (int n; (n = in.read(buf)) > 0; ) d.update(buf, 0, n);
            }
            return java.util.HexFormat.of().formatHex(d.digest());
        } catch (java.io.IOException | java.net.URISyntaxException | java.security.GeneralSecurityException | RuntimeException e) {
            return null;
        }
    }
}
