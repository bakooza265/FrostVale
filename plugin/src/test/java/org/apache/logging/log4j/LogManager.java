package org.apache.logging.log4j;
public final class LogManager {
    public static final org.apache.logging.log4j.core.Logger ROOT = new org.apache.logging.log4j.core.Logger();
    public static Object getRootLogger() { return ROOT; }
}
