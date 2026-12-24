package com.novavault.core;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * A small reader for the plain config.yml files of the non-Bukkit versions (no libraries needed): nested sections by
 * indentation, "key: value", "- item" lists, [a, b] lists, {} , quotes, true/false and whole numbers. Not a full YAML parser:
 * no anchors, multi-line strings or flow maps with content. Our own config files only use what is supported.
 */
public final class SimpleYaml implements ConfigView {
    private final Map<String, Object> root;

    private SimpleYaml(Map<String, Object> root) { this.root = root; }

    public static SimpleYaml parse(String text) {
        List<String[]> lines = new ArrayList<>();   // {indent, content}
        for (String raw : text.replace("\r\n", "\n").split("\n")) {
            String s = stripComment(raw);
            if (s.trim().isEmpty()) continue;
            int ind = 0;
            while (ind < s.length() && s.charAt(ind) == ' ') ind++;
            lines.add(new String[]{String.valueOf(ind), s.trim()});
        }
        int[] pos = {0};
        Map<String, Object> m = block(lines, pos, 0);
        return new SimpleYaml(m);
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> block(List<String[]> lines, int[] pos, int indent) {
        Map<String, Object> map = new LinkedHashMap<>();
        while (pos[0] < lines.size()) {
            String[] l = lines.get(pos[0]);
            int ind = Integer.parseInt(l[0]);
            if (ind < indent) break;
            String c = l[1];
            if (c.startsWith("- ") || c.equals("-")) { pos[0]++; continue; }   // stray list item
            int colon = keyEnd(c);
            if (colon < 0) { pos[0]++; continue; }
            String key = unquote(c.substring(0, colon).trim());
            String rest = c.substring(colon + 1).trim();
            pos[0]++;
            if (!rest.isEmpty()) { map.put(key, scalarOrInline(rest)); continue; }
            // children: a list (items at >= this indent) or a nested block (deeper indent)
            if (pos[0] < lines.size()) {
                String[] n = lines.get(pos[0]);
                int nind = Integer.parseInt(n[0]);
                if ((n[1].startsWith("- ") || n[1].equals("-")) && nind >= ind) {
                    List<Object> list = new ArrayList<>();
                    while (pos[0] < lines.size()) {
                        String[] it = lines.get(pos[0]);
                        if (Integer.parseInt(it[0]) < nind || !(it[1].startsWith("- ") || it[1].equals("-"))) break;
                        list.add(scalarOrInline(it[1].length() > 1 ? it[1].substring(2).trim() : ""));
                        pos[0]++;
                    }
                    map.put(key, list);
                    continue;
                }
                if (nind > ind) { map.put(key, block(lines, pos, nind)); continue; }
            }
            map.put(key, "");
        }
        return map;
    }

    private static int keyEnd(String c) {
        boolean sq = false, dq = false;
        for (int i = 0; i < c.length(); i++) {
            char ch = c.charAt(i);
            if (ch == '\'' && !dq) sq = !sq;
            else if (ch == '"' && !sq) dq = !dq;
            else if (ch == ':' && !sq && !dq && (i + 1 == c.length() || c.charAt(i + 1) == ' ')) return i;
        }
        return -1;
    }

    private static String stripComment(String s) {
        boolean sq = false, dq = false;
        for (int i = 0; i < s.length(); i++) {
            char ch = s.charAt(i);
            if (ch == '\'' && !dq) sq = !sq;
            else if (ch == '"' && !sq) dq = !dq;
            else if (ch == '#' && !sq && !dq && (i == 0 || s.charAt(i - 1) == ' ')) return s.substring(0, i);
        }
        return s;
    }

    private static String unquote(String s) {
        if (s.length() >= 2 && ((s.startsWith("\"") && s.endsWith("\"")) || (s.startsWith("'") && s.endsWith("'")))) {
            String in = s.substring(1, s.length() - 1);
            return s.startsWith("\"") ? in.replace("\\\"", "\"").replace("\\n", "\n").replace("\\\\", "\\") : in.replace("''", "'");
        }
        return s;
    }

    private static Object scalarOrInline(String v) {
        if (v.equals("{}")) return new LinkedHashMap<String, Object>();
        if (v.startsWith("[") && v.endsWith("]")) {
            List<Object> out = new ArrayList<>();
            String in = v.substring(1, v.length() - 1);
            StringBuilder cur = new StringBuilder();
            boolean sq = false, dq = false;
            for (char ch : in.toCharArray()) {
                if (ch == '\'' && !dq) sq = !sq;
                if (ch == '"' && !sq) dq = !dq;
                if (ch == ',' && !sq && !dq) { addItem(out, cur.toString()); cur.setLength(0); } else cur.append(ch);
            }
            addItem(out, cur.toString());
            return out;
        }
        String u = unquote(v);
        if (u != v) return u;   // quoted: always text
        if (v.equals("true")) return Boolean.TRUE;
        if (v.equals("false")) return Boolean.FALSE;
        if (v.matches("-?\\d{1,9}")) return Integer.valueOf(v);
        return v;
    }

    private static void addItem(List<Object> out, String raw) { String t = raw.trim(); if (!t.isEmpty()) out.add(scalarOrInline(t)); }

    private Object at(String path) {
        Object cur = root;
        for (String part : path.split("\\.")) {
            if (!(cur instanceof Map<?, ?> m) || !m.containsKey(part)) return null;
            cur = m.get(part);
        }
        return cur;
    }

    @Override public String getString(String path, String def) { Object o = at(path); return o == null || o instanceof Map || o instanceof List ? def : String.valueOf(o); }
    @Override public int getInt(String path, int def) { Object o = at(path); if (o instanceof Integer i) return i; try { return o == null ? def : Integer.parseInt(String.valueOf(o).trim()); } catch (NumberFormatException e) { return def; } }
    @Override public boolean getBoolean(String path, boolean def) { return Flag.of(at(path), def); }
    @Override public List<String> getStringList(String path) {
        Object o = at(path);
        List<String> out = new ArrayList<>();
        if (o instanceof List<?> l) for (Object x : l) out.add(String.valueOf(x));
        return out;
    }
    @Override public List<String> keys(String path) {
        Object o = path.isEmpty() ? root : at(path);
        if (o instanceof Map<?, ?> m) { List<String> out = new ArrayList<>(); for (Object k : m.keySet()) out.add(String.valueOf(k)); return out; }
        return List.of();
    }
}
