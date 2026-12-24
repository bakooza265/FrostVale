package com.novavault.core;

/**
 * One place that understands every way an admin may write "on" or "off" in a config file:
 * true/false, enabled/disabled, on/off, yes/no, 1/0 (any capitals). Anything else keeps the default.
 */
public final class Flag {
    private Flag() {}

    /** @return TRUE, FALSE, or null when the value is not a recognised word. */
    public static Boolean parse(Object o) {
        if (o == null) return null;
        if (o instanceof Boolean b) return b;
        if (o instanceof Number n) return n.intValue() != 0;
        switch (String.valueOf(o).trim().toLowerCase(java.util.Locale.ROOT)) {
            case "true": case "enabled": case "enable": case "on": case "yes": case "y": case "1": return Boolean.TRUE;
            case "false": case "disabled": case "disable": case "off": case "no": case "n": case "0": return Boolean.FALSE;
            default: return null;
        }
    }

    public static boolean of(Object o, boolean def) { Boolean b = parse(o); return b == null ? def : b; }
}
