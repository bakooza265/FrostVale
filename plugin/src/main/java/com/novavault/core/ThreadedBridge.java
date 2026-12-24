package com.novavault.core;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;

/**
 * The scheduling half of a {@link Host.Bridge} done with plain Java threads, so a platform only needs to provide logging,
 * "run on the main thread", console commands, the online list, and sending text. Also loads (and creates) config.yml.
 */
public abstract class ThreadedBridge implements Host.Bridge {
    private final ScheduledExecutorService pool = Executors.newScheduledThreadPool(1, r -> { Thread t = new Thread(r, "NovaVault-host"); t.setDaemon(true); return t; });

    @Override public Host.Cancel later(Runnable task, int seconds) {
        ScheduledFuture<?> f = pool.schedule(() -> { try { task.run(); } catch (RuntimeException e) { log("WARN", "scheduled task failed: " + e); } }, seconds, TimeUnit.SECONDS);
        return () -> f.cancel(false);
    }

    @Override public Host.Cancel repeat(Runnable task, int seconds) {
        ScheduledFuture<?> f = pool.scheduleAtFixedRate(() -> { try { task.run(); } catch (RuntimeException e) { log("WARN", "scheduled task failed: " + e); } }, seconds, seconds, TimeUnit.SECONDS);
        return () -> f.cancel(false);
    }

    public void shutdown() { pool.shutdownNow(); }

    /** Reads config.yml from the data folder; the first time, writes the packaged default there. */
    public static SimpleYaml loadConfig(Path dir, InputStream packagedDefault) throws IOException {
        Files.createDirectories(dir);
        Path file = dir.resolve("config.yml");
        if (!Files.exists(file) && packagedDefault != null) { try (InputStream in = packagedDefault) { Files.copy(in, file); } }
        return SimpleYaml.parse(Files.exists(file) ? Files.readString(file, StandardCharsets.UTF_8) : "");
    }

    /** "&6Hi" -> "§6Hi" (hex colours as §x§r§r§g§g§b§b): the form Minecraft's plain text components render, for platforms that take a string. */
    public static String toSection(String legacy) {
        StringBuilder sb = new StringBuilder();
        for (LegacyText.Piece p : LegacyText.parse(legacy)) {
            sb.append("§r");
            if (p.color() != null) { sb.append("§x"); for (char c : p.color().substring(1).toCharArray()) sb.append('§').append(c); }
            if (p.bold()) sb.append("§l");
            if (p.italic()) sb.append("§o");
            if (p.underlined()) sb.append("§n");
            if (p.strike()) sb.append("§m");
            sb.append(p.text());
        }
        return sb.toString();
    }
}
