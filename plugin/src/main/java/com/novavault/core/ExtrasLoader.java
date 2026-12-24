package com.novavault.core;

/** Finds the extras if this build has them. The lite build does not contain com.novavault.extras, so this returns null there. */
public final class ExtrasLoader {
    private ExtrasLoader() { }

    public static Extras load() {
        try {
            Object o = Class.forName("com.novavault.extras.ExtrasImpl").getDeclaredConstructor().newInstance();
            return o instanceof Extras e ? e : null;
        } catch (ReflectiveOperationException | LinkageError e) {
            return null;
        }
    }
}
