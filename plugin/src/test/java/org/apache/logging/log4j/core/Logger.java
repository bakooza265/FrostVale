package org.apache.logging.log4j.core;
import java.util.ArrayList;
import java.util.List;
public class Logger {
    public final List<Appender> appenders = new ArrayList<>();
    public void addAppender(Appender a) { appenders.add(a); }
    public void removeAppender(Appender a) { appenders.remove(a); }
    /** Like Log4j: every appender sees every event. */
    public void fire(LogEvent e) { for (Appender a : new ArrayList<>(appenders)) a.append(e); }
}
