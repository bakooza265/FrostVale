package com.novavault.core;

/** What the plugin last learned about a player from the website. Used by placeholders and messages. */
public record PlayerInfo(long balance, boolean linked, long playtimeTotalSeconds, long updatedMs, String rank, String rankDisplay, boolean rankAnimated) {
}
