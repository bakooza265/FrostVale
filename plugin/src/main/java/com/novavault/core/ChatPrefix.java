package com.novavault.core;

/**
 * The start of every chat message. NovaVault's own config.yml can set `prefix:`. If it is empty (the default), the prefix
 * comes from RealtotimAPI (prefix-format), like before. Both may use {server-name} and {store-name}.
 */
public final class ChatPrefix {
    private ChatPrefix() {}

    public static String resolve(String own, String apiFormat, String defaultFormat, String serverName, String storeName) {
        String f = own != null && !own.isBlank() ? own : (apiFormat != null && !apiFormat.isBlank() ? apiFormat : defaultFormat);
        return f.replace("{server-name}", serverName == null ? "" : serverName).replace("{store-name}", storeName == null ? "" : storeName);
    }
}
