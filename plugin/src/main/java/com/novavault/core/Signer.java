package com.novavault.core;

import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.HexFormat;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

/**
 * Request signing. MUST stay byte-for-byte compatible with web/src/lib/server-auth.ts:
 *
 *   signature = HMAC-SHA256(secret, SERVER \n METHOD \n PATH \n TIMESTAMP_MS \n NONCE \n SHA256(BODY))
 *
 * The secret is never sent over the wire.
 */
public final class Signer {
    private static final SecureRandom RANDOM = new SecureRandom();
    private static final HexFormat HEX = HexFormat.of();

    private Signer() {}

    public static String sha256Hex(byte[] data) {
        try {
            return HEX.formatHex(MessageDigest.getInstance("SHA-256").digest(data));
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException(e);
        }
    }

    public static String sign(String secret, String serverName, String method, String path,
                              long timestampMs, String nonce, byte[] body) {
        String canonical = String.join("\n", serverName, method.toUpperCase(), path,
                Long.toString(timestampMs), nonce, sha256Hex(body));
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            return HEX.formatHex(mac.doFinal(canonical.getBytes(StandardCharsets.UTF_8)));
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException(e);
        }
    }

    /** 32 hex characters from a secure random source. */
    public static String nonce() {
        byte[] b = new byte[16];
        RANDOM.nextBytes(b);
        return HEX.formatHex(b);
    }
}
