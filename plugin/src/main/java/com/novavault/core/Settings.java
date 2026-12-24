package com.novavault.core;

import java.net.URI;
import java.time.Duration;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;

/** Validated plugin settings. Loading fails with ALL problems listed, so one edit fixes them. */
public final class Settings {
    public static final class Invalid extends Exception {
        private static final long serialVersionUID = 1L;
        private final transient List<String> problems;

        Invalid(List<String> problems) {
            super(String.join("; ", problems));
            this.problems = List.copyOf(problems);
        }

        public List<String> problems() { return problems; }
    }

    private static final Pattern SERVER_NAME = Pattern.compile("^[A-Za-z0-9_-]{1,64}$");
    public static final int MIN_SECRET_LENGTH = 32;

    public final String apiUrl;
    public final String serverName;
    public final String secret;
    public final Duration connectTimeout;
    public final Duration requestTimeout;
    public final int secondsPerToken;
    public final int flushIntervalSeconds;
    public final boolean afkEnabled;
    public final int afkTimeoutSeconds;
    /** AFK zones (Paper only): off by default; inside a zone time earns at this percent of normal speed. */
    public final boolean afkZoneEnabled;
    public final int afkZonePercent;
    public final int pollIntervalSeconds;
    public final boolean journalFsync;
    public final Set<String> blockedCommands;
    /** true = the exact LuckPerms rank-link commands (lp user <uuid> parent add|remove <group>) may run even though lp is on the blocked list. */
    public final boolean allowRankLinks;
    public final List<String> warnings;

    private Settings(String apiUrl, String serverName, String secret, Duration connectTimeout, Duration requestTimeout,
                     int secondsPerToken, int flushIntervalSeconds, boolean afkEnabled, int afkTimeoutSeconds,
                     boolean afkZoneEnabled, int afkZonePercent, int pollIntervalSeconds, boolean journalFsync, Set<String> blockedCommands, boolean allowRankLinks, List<String> warnings) {
        this.apiUrl = apiUrl;
        this.serverName = serverName;
        this.secret = secret;
        this.connectTimeout = connectTimeout;
        this.requestTimeout = requestTimeout;
        this.secondsPerToken = secondsPerToken;
        this.flushIntervalSeconds = flushIntervalSeconds;
        this.afkEnabled = afkEnabled;
        this.afkTimeoutSeconds = afkTimeoutSeconds;
        this.afkZoneEnabled = afkZoneEnabled;
        this.afkZonePercent = afkZonePercent;
        this.pollIntervalSeconds = pollIntervalSeconds;
        this.journalFsync = journalFsync;
        this.blockedCommands = blockedCommands;
        this.allowRankLinks = allowRankLinks;
        this.warnings = warnings;
    }

    /** Makes any text a name the website accepts: spaces become '-', other odd characters are dropped, empty becomes "main". */
    public static String cleanServerName(String raw) {
        String n = (raw == null ? "" : raw.trim()).replaceAll("\\s+", "-").replaceAll("[^A-Za-z0-9_-]", "");
        if (n.length() > 64) n = n.substring(0, 64);
        return n.isEmpty() ? "main" : n;
    }

    public static Settings load(ConfigView c) throws Invalid {
        List<String> problems = new ArrayList<>();
        List<String> warnings = new ArrayList<>();

        String url = c.getString("api.url", "").trim();
        String origin = "";
        try {
            URI u = URI.create(url);
            String scheme = u.getScheme() == null ? "" : u.getScheme().toLowerCase(Locale.ROOT);
            if (!scheme.equals("http") && !scheme.equals("https")) problems.add("api.url must start with https:// (or http:// for local testing)");
            else if (u.getHost() == null) problems.add("api.url has no host name");
            else {
                String path = u.getRawPath() == null ? "" : u.getRawPath();
                if (!path.isEmpty() && !path.equals("/")) problems.add("api.url must be just the site address, without a path (e.g. https://store.example.com)");
                origin = scheme + "://" + u.getRawAuthority();
                boolean local = u.getHost().equals("localhost") || u.getHost().equals("127.0.0.1") || u.getHost().equals("::1");
                if (scheme.equals("http") && !local) warnings.add("api.url uses plain http. Use https in production: the signature protects requests, but not their contents.");
            }
        } catch (IllegalArgumentException e) {
            problems.add("api.url is not a valid address");
        }

        String rawName = c.getString("api.server-name", "main").trim();
        String name = cleanServerName(rawName);
        if (!name.equals(rawName)) warnings.add("api.server-name '" + rawName + "' has characters the website does not accept (only letters, numbers, '_' and '-', max 64), so '" + name + "' is used instead. Change it in config.yml to remove this notice.");

        String secret = c.getString("api.secret", "").trim();
        if (secret.isEmpty() || secret.toUpperCase(Locale.ROOT).contains("CHANGE_ME")) problems.add("api.secret is not set: paste the NOVAVAULT_SERVER_SECRET from your website's environment");
        else if (secret.length() < MIN_SECRET_LENGTH) problems.add("api.secret must be at least " + MIN_SECRET_LENGTH + " characters");

        int spt = c.getInt("earning.seconds-per-token", 3600);
        if (spt < 60 || spt > 7 * 24 * 3600) problems.add("earning.seconds-per-token must be between 60 and 604800");

        int flush = c.getInt("earning.flush-interval-seconds", 300);
        if (flush < 60 || flush > 3600) problems.add("earning.flush-interval-seconds must be between 60 and 3600");

        int afk = c.getInt("earning.afk.timeout-seconds", 300);
        if (afk < 30 || afk > 7200) problems.add("earning.afk.timeout-seconds must be between 30 and 7200");

        int zonePct = c.getInt("earning.afk-zone.rate-percent", 50);
        if (zonePct < 1 || zonePct > 100) problems.add("earning.afk-zone.rate-percent must be between 1 and 100");

        int poll = c.getInt("rewards.poll-interval-seconds", 5);
        if (poll < 2 || poll > 300) problems.add("rewards.poll-interval-seconds must be between 2 and 300");

        int connect = Math.max(1, Math.min(60, c.getInt("api.connect-timeout-seconds", 5)));
        int request = Math.max(2, Math.min(120, c.getInt("api.request-timeout-seconds", 15)));

        Set<String> blocked = new HashSet<>();
        for (String s : c.getStringList("rewards.blocked-commands")) blocked.add(s.trim().toLowerCase(Locale.ROOT));

        if (!problems.isEmpty()) throw new Invalid(problems);
        return new Settings(origin, name, secret, Duration.ofSeconds(connect), Duration.ofSeconds(request), spt, flush,
                c.getBoolean("earning.afk.enabled", true), afk, c.getBoolean("earning.afk-zone.enabled", false), zonePct, poll, c.getBoolean("rewards.journal-fsync", false),
                Set.copyOf(blocked), c.getBoolean("rewards.allow-rank-links", true), List.copyOf(warnings));
    }

    public ApiConfig toApiConfig(String pluginVersion) {
        return new ApiConfig(apiUrl, serverName, secret, connectTimeout, requestTimeout, pluginVersion);
    }
}
