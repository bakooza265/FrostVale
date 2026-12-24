package com.novavault.core;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/** Turns "&6Hello &lworld &#ff8800!" (also with the section sign) into pieces a platform can build real chat components from. */
public final class LegacyText {
    public record Piece(String text, String color, boolean bold, boolean italic, boolean underlined, boolean strike) {}

    private static final String NAMES = "0123456789abcdef";
    private static final String[] HEX = {"#000000", "#0000aa", "#00aa00", "#00aaaa", "#aa0000", "#aa00aa", "#ffaa00", "#aaaaaa", "#555555", "#5555ff", "#55ff55", "#55ffff", "#ff5555", "#ff55ff", "#ffff55", "#ffffff"};

    public static List<Piece> parse(String in) {
        List<Piece> out = new ArrayList<>();
        StringBuilder cur = new StringBuilder();
        String color = null; boolean b = false, i = false, u = false, s = false;
        for (int p = 0; p < in.length(); p++) {
            char ch = in.charAt(p);
            if ((ch == '&' || ch == '§') && p + 1 < in.length()) {
                char c = Character.toLowerCase(in.charAt(p + 1));
                String newColor = null; boolean consumed = true, reset = false;
                if (c == '#' && p + 8 <= in.length() && in.substring(p + 2, p + 8).matches("[0-9a-fA-F]{6}")) {
                    newColor = "#" + in.substring(p + 2, p + 8).toLowerCase(Locale.ROOT); p += 6;
                } else if (NAMES.indexOf(c) >= 0) newColor = HEX[NAMES.indexOf(c)];
                else if (c == 'l' || c == 'o' || c == 'n' || c == 'm' || c == 'r') { /* style below */ }
                else consumed = false;
                if (consumed) {
                    if (cur.length() > 0) { out.add(new Piece(cur.toString(), color, b, i, u, s)); cur.setLength(0); }
                    if (newColor != null) { color = newColor; b = i = u = s = false; }   // a colour code resets styles, like the game does
                    else if (c == 'l') b = true; else if (c == 'o') i = true; else if (c == 'n') u = true; else if (c == 'm') s = true;
                    else if (c == 'r') { color = null; b = i = u = s = false; }
                    p++;
                    continue;
                }
            }
            cur.append(ch);
        }
        if (cur.length() > 0) out.add(new Piece(cur.toString(), color, b, i, u, s));
        return out;
    }

    public static String plain(String in) {
        StringBuilder sb = new StringBuilder();
        for (Piece p : parse(in)) sb.append(p.text());
        return sb.toString();
    }

    private static final String ZERO_WIDTH = "\u200b";

    /** Fills {name} slots. A "&" inside a value gets an invisible character behind it, so player-supplied text can never inject colour codes. */
    public static String fill(String template, Map<String, String> vars) {
        String s = template;
        for (var e : vars.entrySet()) s = s.replace("{" + e.getKey() + "}", e.getValue() == null ? "" : e.getValue().replace("&", "&" + ZERO_WIDTH));
        return s;
    }
}
