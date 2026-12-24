package com.novavault.core;

/** Compares plain version numbers such as "5.6.1" (numbers separated by dots; anything after a '-' or '+' is ignored). */
public final class ApiVersion {
    private ApiVersion() { }

    /** @return the numeric parts, or null if the text is not a version number */
    public static int[] parse(String v) {
        if (v == null) return null;
        String core = v.trim().split("[-+]", 2)[0];
        if (!core.matches("[0-9]{1,6}(\\.[0-9]{1,6}){0,3}")) return null;
        String[] p = core.split("\\.");
        int[] out = new int[p.length];
        for (int i = 0; i < p.length; i++) out[i] = Integer.parseInt(p[i]);
        return out;
    }

    /** Negative, zero or positive like compareTo. Missing parts count as 0 ("5.6" equals "5.6.0"). Both must be valid versions. */
    public static int compare(String a, String b) {
        int[] x = parse(a), y = parse(b);
        if (x == null || y == null) throw new IllegalArgumentException("not a version number: " + (x == null ? a : b));
        for (int i = 0; i < Math.max(x.length, y.length); i++) {
            int c = Integer.compare(i < x.length ? x[i] : 0, i < y.length ? y[i] : 0);
            if (c != 0) return c;
        }
        return 0;
    }
}
