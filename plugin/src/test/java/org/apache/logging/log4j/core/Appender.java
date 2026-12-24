package org.apache.logging.log4j.core;
public interface Appender extends LifeCycle { String getName(); void append(LogEvent e); boolean ignoreExceptions(); Object getHandler(); }
