package org.apache.logging.log4j;
/** Test stand-in for Log4j's Level (only what the console hook touches). */
public final class Level { private final String n; public Level(String n) { this.n = n; } @Override public String toString() { return n; } }
