package com.novavault.core;

import java.util.Locale;

/**
 * Is this server the main one or the backup one? Matters when two servers share one website (ServerLink style setups):
 * the backup must not pretend to be the main server in the uptime monitor, and it must not take website console commands
 * that were typed for the main server.
 */
public enum ServerRole {
    MAIN, BACKUP;

    /**
     * @param configured value of config "server-role": main, backup or auto (anything else counts as auto)
     * @param serverLinkRole the "role" value of the ServerLink plugin's config, or null when ServerLink is not installed
     */
    public static ServerRole resolve(String configured, String serverLinkRole) {
        String c = configured == null ? "auto" : configured.trim().toLowerCase(Locale.ROOT);
        if (c.equals("main")) return MAIN;
        if (c.equals("backup")) return BACKUP;
        String l = serverLinkRole == null ? "" : serverLinkRole.trim().toLowerCase(Locale.ROOT);
        return l.equals("backup") ? BACKUP : MAIN;
    }

    public String wire() { return name().toLowerCase(Locale.ROOT); }
}
