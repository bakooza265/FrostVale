package com.novavault.core;

import java.util.Objects;

/** Minimal assertions (the sandbox cannot download JUnit; the tests need nothing but the JDK). */
final class Check {
    private Check() {}

    static void eq(Object expected, Object actual) {
        if (!Objects.equals(expected, actual)) throw new AssertionError("expected <" + expected + "> but was <" + actual + ">");
    }

    static void eq(String what, Object expected, Object actual) {
        if (!Objects.equals(expected, actual)) throw new AssertionError(what + ": expected <" + expected + "> but was <" + actual + ">");
    }

    static void yes(boolean cond, String what) {
        if (!cond) throw new AssertionError("expected true: " + what);
    }

    static void no(boolean cond, String what) {
        if (cond) throw new AssertionError("expected false: " + what);
    }

    interface Thrower { void run() throws Exception; }

    static <T extends Throwable> T throwsA(Class<T> type, Thrower t) {
        try {
            t.run();
        } catch (Throwable e) {
            if (type.isInstance(e)) return type.cast(e);
            throw new AssertionError("expected " + type.getSimpleName() + " but got " + e, e);
        }
        throw new AssertionError("expected " + type.getSimpleName() + " but nothing was thrown");
    }
}
