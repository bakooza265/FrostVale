package com.novavault.core;

import java.lang.reflect.InvocationHandler;
import java.lang.reflect.Method;
import java.lang.reflect.Proxy;

/**
 * Copies every server log line into a {@link ConsoleLog}. Paper logs through Log4j; to avoid needing Log4j at build
 * time this talks to it by name (reflection) and hands it a stand-in "appender". Any problem simply means no hook:
 * {@link #install} returns null and the plugin carries on without the live log.
 */
public final class Log4jHook implements AutoCloseable {
    private final Object root;
    private final Object appender;
    private final Class<?> appenderType;

    private Log4jHook(Object root, Object appender, Class<?> appenderType) { this.root = root; this.appender = appender; this.appenderType = appenderType; }

    public static Log4jHook install(ClassLoader loader, ConsoleLog log) {
        try {
            Class<?> appenderType = Class.forName("org.apache.logging.log4j.core.Appender", false, loader);
            Class<?> coreLogger = Class.forName("org.apache.logging.log4j.core.Logger", false, loader);
            Class<?> manager = Class.forName("org.apache.logging.log4j.LogManager", false, loader);
            Object root = manager.getMethod("getRootLogger").invoke(null);
            if (!coreLogger.isInstance(root)) return null;
            Object appender = Proxy.newProxyInstance(loader, new Class<?>[] { appenderType }, new Handler(log, loader));
            coreLogger.getMethod("addAppender", appenderType).invoke(root, appender);
            return new Log4jHook(root, appender, appenderType);
        } catch (Throwable t) { return null; }
    }

    @Override public void close() {
        try { root.getClass().getMethod("removeAppender", appenderType).invoke(root, appender); } catch (Throwable ignored) { }
    }

    private static final class Handler implements InvocationHandler {
        private final ConsoleLog log;
        private final ClassLoader loader;
        Handler(ConsoleLog log, ClassLoader loader) { this.log = log; this.loader = loader; }

        @Override public Object invoke(Object proxy, Method m, Object[] args) {
            switch (m.getName()) {
                case "append" -> { if (args != null && args.length == 1) copy(args[0]); return null; }
                case "getName" -> { return "NovaVaultConsole"; }
                case "isStarted", "ignoreExceptions" -> { return true; }
                case "isStopped" -> { return false; }
                case "getState" -> { return state(m.getReturnType()); }
                case "equals" -> { return args != null && args.length == 1 && proxy == args[0]; }
                case "hashCode" -> { return System.identityHashCode(proxy); }
                case "toString" -> { return "NovaVaultConsole"; }
                default -> { return empty(m.getReturnType()); }
            }
        }

        private Object state(Class<?> type) {
            try { if (type.isEnum()) for (Object c : type.getEnumConstants()) if (c.toString().equals("STARTED")) return c; } catch (Throwable ignored) { }
            return null;
        }

        private static Object empty(Class<?> t) {
            if (!t.isPrimitive()) return null;
            if (t == boolean.class) return false;
            if (t == char.class) return (char) 0;
            if (t == byte.class) return (byte) 0;
            if (t == short.class) return (short) 0;
            if (t == int.class) return 0;
            if (t == long.class) return 0L;
            if (t == float.class) return 0f;
            return 0d;
        }

        // Methods are looked up on the public interfaces (the event's own class may not be public).
        private Method getLevel, getMessage, getTime, getThrown, getFormatted;

        private synchronized void resolve() throws ReflectiveOperationException {
            if (getLevel != null) return;
            Class<?> ev = Class.forName("org.apache.logging.log4j.core.LogEvent", false, loader);
            Class<?> msg = Class.forName("org.apache.logging.log4j.message.Message", false, loader);
            getMessage = ev.getMethod("getMessage"); getTime = ev.getMethod("getTimeMillis"); getThrown = ev.getMethod("getThrown");
            getFormatted = msg.getMethod("getFormattedMessage");
            getLevel = ev.getMethod("getLevel");
        }

        private void copy(Object event) {
            try {
                resolve();
                Object level = getLevel.invoke(event);
                Object message = getMessage.invoke(event);
                String text = String.valueOf(getFormatted.invoke(message));
                long at = (Long) getTime.invoke(event);
                Object thrown = getThrown.invoke(event);
                if (thrown instanceof Throwable th) text += " | " + th;
                for (String part : text.split("\\r?\\n")) log.add(at, level == null ? "INFO" : String.valueOf(level), part);
            } catch (Throwable ignored) { /* a line we cannot read is skipped; never break the server's logging */ }
        }
    }
}
