package com.novavault.core;

class ApiSetupTest {
    private static final String SECRET = "s".repeat(40);
    private static final String YAML = "# top comment\nprefix: \"\"\n\napi:\n  # address\n  url: \"https://store.example.com\"\n  server-name: \"main\"   # name\n  secret: \"CHANGE_ME\"\n  connect-timeout-seconds: 5\n\nplaceholders:\n  aliases: [nv]\n";

    void testValidate() {
        Check.yes(ApiSetup.validate("https://a.vercel.app", SECRET, "main") == null, "good");
        Check.yes(ApiSetup.validate("https://a.vercel.app:8443", SECRET, "main") == null, "port ok");
        Check.yes(ApiSetup.validate("https://a.vercel.app/", SECRET, "main") != null, "trailing slash");
        Check.yes(ApiSetup.validate("a.vercel.app", SECRET, "main") != null, "no scheme");
        Check.yes(ApiSetup.validate("https://a.app/x", SECRET, "main") != null, "path");
        Check.yes(ApiSetup.validate("https://a.app", "YOUR-SECRET", "main") != null, "placeholder secret");
        Check.yes(ApiSetup.validate("https://a.app", "short", "main") != null, "short secret");
        Check.yes(ApiSetup.validate("https://a.app", "a".repeat(40) + "\"", "main") != null, "quote in secret");
        Check.yes(ApiSetup.validate("https://a.app", SECRET, "bad name") != null, "bad name");
    }

    void testApplyKeepsEverythingElse() {
        String out = ApiSetup.apply(YAML, "https://new.app", "survival", SECRET);
        Check.yes(out.contains("  url: \"https://new.app\"\n"), "url");
        Check.yes(out.contains("  server-name: \"survival\"\n"), "name");
        Check.yes(out.contains("  secret: \"" + SECRET + "\"\n"), "secret");
        Check.yes(out.contains("# top comment") && out.contains("  # address") && out.contains("connect-timeout-seconds: 5") && out.contains("aliases: [nv]"), "rest kept");
        Check.yes(!out.contains("CHANGE_ME") && !out.contains("store.example.com"), "old values gone");
    }

    void testApplyAddsMissingKeysAndKeepsCrLf() {
        String out = ApiSetup.apply("api:\r\n  connect-timeout-seconds: 5\r\nother: 1\r\n", "https://x.app", "main", SECRET);
        Check.yes(out.contains("  url: \"https://x.app\"\r\n") && out.contains("  secret: \"" + SECRET + "\"\r\n") && out.contains("connect-timeout-seconds: 5\r\nother: 1"), "added keys, CRLF kept");
    }

    void testApplyOnlyTouchesTheApiBlock() {
        String out = ApiSetup.apply("votes:\n  url: \"keep\"\napi:\n  url: \"old\"\n", "https://x.app", "main", SECRET);
        Check.yes(out.contains("votes:\n  url: \"keep\"\n"), "other url untouched");
    }

    void testNoApiBlockFails() {
        boolean threw = false;
        try { ApiSetup.apply("a: 1\n", "https://x.app", "main", SECRET); } catch (IllegalArgumentException e) { threw = true; }
        Check.yes(threw, "no api block");
    }

    void testMask() {
        Check.yes(!ApiSetup.mask(SECRET).contains(SECRET), "masked");
    }
}
