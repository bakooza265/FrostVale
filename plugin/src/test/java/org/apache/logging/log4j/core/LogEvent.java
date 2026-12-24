package org.apache.logging.log4j.core;
public interface LogEvent { org.apache.logging.log4j.Level getLevel(); org.apache.logging.log4j.message.Message getMessage(); long getTimeMillis(); Throwable getThrown(); }
