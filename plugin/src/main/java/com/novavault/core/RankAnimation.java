package com.novavault.core;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** The maths behind animated rank colours (no Minecraft code, so it can be tested on its own). */
public final class RankAnimation {
    public static final long FRAME_MS = 200;
    private static final Pattern RAINBOW = Pattern.compile("<rainbow>");
    private static final Pattern GRADIENT = Pattern.compile("<gradient((?::[^:<>]+)+)>");
    private static final Pattern NUMBER = Pattern.compile("-?\\d+(\\.\\d+)?");

    private RankAnimation() { }

    /** -1..1, going back and forth so the colours sweep smoothly instead of jumping at the end. */
    public static double phase(long nowMs) {
        double f = (nowMs / (double) (FRAME_MS * 20) % 1.0);
        double tri = f < 0.5 ? f * 2 : (1 - f) * 2;
        return Math.round((tri * 2 - 1) * 20) / 20.0;
    }

    /** Adds a phase to every <rainbow> and <gradient:...> (unless the admin already wrote one). */
    public static String withPhase(String mini, double phase) {
        String ph = Double.toString(phase);
        String out = RAINBOW.matcher(mini).replaceAll("<rainbow:" + ph + ">");
        Matcher m = GRADIENT.matcher(out);
        StringBuilder sb = new StringBuilder();
        while (m.find()) {
            String args = m.group(1);
            String last = args.substring(args.lastIndexOf(':') + 1);
            m.appendReplacement(sb, Matcher.quoteReplacement(NUMBER.matcher(last).matches() ? m.group() : "<gradient" + args + ":" + ph + ">"));
        }
        return m.appendTail(sb).toString();
    }
}
