package com.novavault.plugin;

import org.bukkit.configuration.ConfigurationSection;

/** Reads an on/off option the lenient way (true/false, enabled/disabled, on/off, yes/no). */
final class Flags {
    private Flags() {}
    static boolean of(ConfigurationSection c, String path, boolean def) { return c == null ? def : com.novavault.core.Flag.of(c.get(path), def); }
}
