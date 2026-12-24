package org.apache.logging.log4j.core;
public interface LifeCycle { enum State { INITIALIZED, STARTED, STOPPED } State getState(); boolean isStarted(); boolean isStopped(); }
