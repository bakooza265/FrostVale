package com.novavault.core;

class ServerRoleTest {
    void testExplicitSettingAlwaysWins() {
        Check.eq(ServerRole.BACKUP, ServerRole.resolve("backup", "main"));
        Check.eq(ServerRole.MAIN, ServerRole.resolve(" MAIN ", "backup"));
    }

    void testAutoFollowsServerLinkAndDefaultsToMain() {
        Check.eq(ServerRole.BACKUP, ServerRole.resolve("auto", "backup"));
        Check.eq(ServerRole.BACKUP, ServerRole.resolve("auto", "Backup "));
        Check.eq(ServerRole.MAIN, ServerRole.resolve("auto", "main"));
        Check.eq(ServerRole.MAIN, ServerRole.resolve("auto", null));
        Check.eq(ServerRole.MAIN, ServerRole.resolve(null, null));
        Check.eq(ServerRole.MAIN, ServerRole.resolve("nonsense", "garbage"));
        Check.eq("backup", ServerRole.BACKUP.wire());
    }
}
