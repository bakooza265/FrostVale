package com.novavault.core;

import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Properties;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * The rules for accepting RealtotimAPI: its name, the version range, the methods that must exist and (optionally) which jar files are approved.
 * They live in the file realtotim-guard.properties INSIDE the plugin jar (src/main/resources). The file is never copied to the plugins
 * folder, so server owners do not see it; you change it in the source and rebuild. (A jar is a zip file, so this hides it from the
 * normal install, it does not make it secret.) Missing file = the built-in defaults below.
 */
public record GuardSettings(String pluginName, String apiClass, String minVersion, String maxVersion, List<String> requiredMethods, Set<String> allowedSha256) {

    public static final String RESOURCE = "realtotim-guard.properties";

    public static GuardSettings defaults() {
        return new GuardSettings("RealtotimAPI", "dev.realtotim.api.RealtotimAPI", "5.6.1", "5.99.99",
                List.of("apiVersion", "novavaultSettings"), Set.of());
    }

    /** Thrown when the file is there but wrong: the plugin must not guess, it stays off and says what to fix. */
    public static final class Invalid extends Exception {
        public Invalid(String message) { super(message); }
    }

    /** Reads the file from a class loader (the plugin's own jar). Missing = defaults. */
    public static GuardSettings load(ClassLoader loader) throws Invalid {
        try (InputStream in = loader.getResourceAsStream(RESOURCE)) {
            if (in == null) return defaults();
            return parse(new String(in.readAllBytes(), StandardCharsets.UTF_8));
        } catch (IOException e) {
            throw new Invalid(RESOURCE + " could not be read: " + e.getMessage());
        }
    }

    public static GuardSettings parse(String text) throws Invalid {
        Properties p = new Properties();
        try { p.load(new InputStreamReader(new java.io.ByteArrayInputStream(text.getBytes(StandardCharsets.UTF_8)), StandardCharsets.UTF_8)); }
        catch (IOException | IllegalArgumentException e) { throw new Invalid(RESOURCE + " is not readable: " + e.getMessage()); }
        GuardSettings d = defaults();
        String name = p.getProperty("plugin-name", d.pluginName()).trim();
        String cls = p.getProperty("api-class", d.apiClass()).trim();
        String min = p.getProperty("min-version", d.minVersion()).trim();
        String max = p.getProperty("max-version", d.maxVersion()).trim();
        if (!name.matches("[A-Za-z0-9_.-]{1,64}")) throw new Invalid(RESOURCE + ": plugin-name '" + name + "' is not a valid plugin name");
        if (!cls.matches("([A-Za-z_][A-Za-z0-9_]*\\.)+[A-Za-z_][A-Za-z0-9_]*")) throw new Invalid(RESOURCE + ": api-class '" + cls + "' is not a class name");
        if (ApiVersion.parse(min) == null) throw new Invalid(RESOURCE + ": min-version '" + min + "' is not a version number like 5.6.1");
        if (ApiVersion.parse(max) == null) throw new Invalid(RESOURCE + ": max-version '" + max + "' is not a version number like 5.99.99");
        if (ApiVersion.compare(min, max) > 0) throw new Invalid(RESOURCE + ": min-version " + min + " is higher than max-version " + max);
        List<String> methods = list(p.getProperty("required-methods"), d.requiredMethods());
        for (String m : methods) if (!m.matches("[A-Za-z_][A-Za-z0-9_]*")) throw new Invalid(RESOURCE + ": required-methods has a bad name '" + m + "'");
        List<String> hashes = list(p.getProperty("allowed-sha256"), List.of());
        for (String h : hashes) if (!h.toLowerCase(Locale.ROOT).matches("[0-9a-f]{64}")) throw new Invalid(RESOURCE + ": allowed-sha256 has an entry that is not a 64-character SHA-256 hash: " + h);
        return new GuardSettings(name, cls, min, max, methods, hashes.stream().map(h -> h.toLowerCase(Locale.ROOT)).collect(Collectors.toUnmodifiableSet()));
    }

    private static List<String> list(String raw, List<String> fallback) {
        if (raw == null) return fallback;
        List<String> out = new ArrayList<>();
        for (String s : raw.split(",")) if (!s.isBlank()) out.add(s.trim());
        return out;
    }
}
