package com.novavault.core;

import java.time.Instant;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;

/** Keeps the newest server log lines until the next trip to the website. Cheap, thread-safe, never logs anything itself. */
public final class ConsoleLog {
    public record Line(long at, String level, String text) {}

    private static final Pattern CODES = Pattern.compile("\u001b\\[[0-9;?]*[ -/]*[@-~]|§[0-9a-fk-orx]|[\\u0000-\\u0008\\u000b-\\u001f\\u007f]", Pattern.CASE_INSENSITIVE);
    private static final int MAX_TEXT = 1000;
    private final ArrayDeque<Line> lines = new ArrayDeque<>();
    private final int capacity;
    private long dropped;

    public ConsoleLog(int capacity) { this.capacity = Math.max(50, capacity); }

    public void add(long atMillis, String level, String text) {
        if (text == null) return;
        String t = CODES.matcher(text).replaceAll("").stripTrailing();
        if (t.isEmpty()) return;
        if (t.length() > MAX_TEXT) t = t.substring(0, MAX_TEXT);
        synchronized (lines) {
            if (lines.size() >= capacity) { lines.pollFirst(); dropped++; }
            lines.addLast(new Line(atMillis, level == null ? "INFO" : level, t));
        }
    }

    /** Takes up to {@code max} of the oldest lines. */
    public List<Line> drain(int max) {
        List<Line> out = new ArrayList<>();
        synchronized (lines) { while (out.size() < max && !lines.isEmpty()) out.add(lines.pollFirst()); }
        return out;
    }

    /** A trip failed: put the lines back in front, oldest first (what no longer fits is dropped from the old end). */
    public void putBack(List<Line> back) {
        synchronized (lines) {
            for (int i = back.size() - 1; i >= 0; i--) {
                if (lines.size() >= capacity) { dropped++; continue; }
                lines.addFirst(back.get(i));
            }
        }
    }

    public int size() { synchronized (lines) { return lines.size(); } }
    public long dropped() { synchronized (lines) { return dropped; } }

    public static String iso(long millis) { return Instant.ofEpochMilli(millis).toString(); }
}
