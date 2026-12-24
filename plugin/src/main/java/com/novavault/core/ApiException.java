package com.novavault.core;

/** A failed API call, classified so callers know whether to retry or give up. */
public final class ApiException extends Exception {
    private static final long serialVersionUID = 1L;
    private final String code;
    private final int status;
    private final long retryAfterSeconds;

    public ApiException(String code, int status, String message, long retryAfterSeconds) {
        super(message);
        this.code = code;
        this.status = status;
        this.retryAfterSeconds = retryAfterSeconds;
    }

    public ApiException(String code, int status, String message) {
        this(code, status, message, 0);
    }

    public String code() { return code; }
    public int status() { return status; }
    public long retryAfterSeconds() { return retryAfterSeconds; }

    /**
     * True when the same request might succeed later: network trouble, server errors,
     * rate limits, and authentication or license problems (wrong secret, clock skew or a missing website license are configuration
     * issues; data must be kept until the owner fixes them, never discarded).
     */
    public boolean keepForRetry() {
        return status == 0 || status == 401 || status == 402 || status == 429 || status >= 500;   // 402 = website not licensed yet: keep everything until the owner fixes it
    }

    /** True when the server understood and permanently refused this exact request. */
    public boolean isPermanent() {
        return !keepForRetry();
    }
}
