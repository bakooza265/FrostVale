package com.novavault.core;

import java.time.Duration;

public record ApiConfig(
        String baseUrl,
        String serverName,
        String secret,
        Duration connectTimeout,
        Duration requestTimeout,
        String pluginVersion) {
}
