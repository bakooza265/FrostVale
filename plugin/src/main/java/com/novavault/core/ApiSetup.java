package com.novavault.core;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** The one-line setup: checks the website address, secret and server name, and writes them into the text of config.yml (comments stay). */
public final class ApiSetup {
    private ApiSetup() { }

    private static final Pattern URL = Pattern.compile("https?://[A-Za-z0-9.-]+(:[0-9]{1,5})?");
    private static final Pattern NAME = Pattern.compile("[A-Za-z0-9_-]{1,32}");

    /** @return null when everything is fine, otherwise what to fix (plain English) */
    public static String validate(String url, String secret, String serverName) {
        if (url == null || !URL.matcher(url).matches()) return "The address must look like https://store.example.com (only the address, nothing after it, no / at the end).";
        if (secret == null || secret.equals("YOUR-SECRET") || secret.equals("CHANGE_ME")) return "Replace YOUR-SECRET with the real secret (NOVAVAULT_SERVER_SECRET from your hosting settings).";
        if (secret.length() < 32) return "The secret must be at least 32 characters (the website refuses shorter ones).";
        if (!secret.matches("[\\x21-\\x7E]+") || secret.contains("\"") || secret.contains("\\")) return "The secret may only have visible characters, no spaces, quote marks or backslashes.";
        if (serverName == null || !NAME.matcher(serverName).matches()) return "The server name may only have letters, digits, _ and - (max 32).";
        return null;
    }

    /** Returns config.yml with url, server-name and secret under "api:" replaced (added when missing). Throws when there is no api: block. */
    public static String apply(String yaml, String url, String serverName, String secret) {
        String nl = yaml.contains("\r\n") ? "\r\n" : "\n";
        String[] lines = yaml.split("\r?\n", -1);
        int api = -1;
        for (int i = 0; i < lines.length; i++) if (lines[i].matches("api:\\s*(#.*)?")) { api = i; break; }
        if (api < 0) throw new IllegalArgumentException("config.yml has no api: section");
        int end = lines.length;
        for (int i = api + 1; i < lines.length; i++) {
            String l = lines[i];
            if (!l.isBlank() && !l.startsWith(" ") && !l.startsWith("\t") && !l.startsWith("#")) { end = i; break; }
        }
        String[] keys = {"url", "server-name", "secret"};
        String[] vals = {url, serverName, secret};
        StringBuilder out = new StringBuilder();
        boolean[] done = new boolean[3];
        for (int i = 0; i < lines.length; i++) {
            String l = lines[i];
            if (i > api && i < end) {
                for (int k = 0; k < 3; k++) {
                    Matcher m = Pattern.compile("^(\\s+)" + Pattern.quote(keys[k]) + ":\\s.*$").matcher(l);
                    if (!done[k] && m.matches()) { l = m.group(1) + keys[k] + ": \"" + vals[k] + "\""; done[k] = true; break; }
                }
            }
            out.append(l);
            if (i < lines.length - 1) out.append(nl);
            if (i == api) {
                // keys that are missing are added right under "api:"
                for (int k = 0; k < 3; k++) {
                    boolean present = false;
                    for (int j = api + 1; j < end; j++) if (lines[j].matches("^\\s+" + Pattern.quote(keys[k]) + ":\\s.*$")) present = true;
                    if (!present) { out.append("  ").append(keys[k]).append(": \"").append(vals[k]).append("\"").append(nl); done[k] = true; }
                }
            }
        }
        return out.toString();
    }

    /** The secret hidden for messages: first 4 characters and the length. */
    public static String mask(String secret) {
        return secret.length() <= 4 ? "****" : secret.substring(0, 4) + "... (" + secret.length() + " characters)";
    }
}
