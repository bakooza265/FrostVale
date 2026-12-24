package com.novavault.plugin;

import com.novavault.core.RankAnimation;
import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.serializer.legacy.LegacyComponentSerializer;

import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Turns a rank's look (MiniMessage / & codes, gradients, rainbow) into the section-sign colour text that chat, tab and
 * scoreboard plugins understand. An animated rank gets a different "phase" every fraction of a second, so the colours move
 * whenever the other plugin asks for the placeholder again.
 */
final class RankText {
    private static final LegacyComponentSerializer LEGACY = LegacyComponentSerializer.builder()
            .character('\u00a7').hexColors().useUnusualXRepeatedCharacterHexFormat().build();
    private static final long FRAME_MS = RankAnimation.FRAME_MS;
    private static final Map<String, String> CACHE = new ConcurrentHashMap<>();

    private RankText() { }

    /** The coloured text for in-game plugins. Cheap: results are kept per (rank look, animation frame). */
    static String colored(String display, boolean animated, long nowMs) {
        if (display == null || display.isEmpty()) return "";
        long frame = animated ? nowMs / FRAME_MS : 0;
        String key = frame + "|" + display;
        String hit = CACHE.get(key);
        if (hit != null) return hit;
        String text = animated ? RankAnimation.withPhase(Messages.legacyToMini(display), RankAnimation.phase(nowMs)) : display;
        Component c = Messages.rich(text);
        String out = LEGACY.serialize(c);
        if (CACHE.size() > 400) CACHE.clear();
        CACHE.put(key, out);
        return out;
    }
}
