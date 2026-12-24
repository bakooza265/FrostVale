package com.novavault.core;

import java.util.List;

/** The few config lookups the core needs; the Paper layer adapts config.yml to this. */
public interface ConfigView {
    String getString(String path, String def);
    int getInt(String path, int def);
    boolean getBoolean(String path, boolean def);
    List<String> getStringList(String path);
    /** Names directly below a section (empty when there is none). Used for lists of named entries such as custom commands. */
    default List<String> keys(String path) { return List.of(); }
}
