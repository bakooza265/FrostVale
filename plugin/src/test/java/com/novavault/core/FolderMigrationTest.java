package com.novavault.core;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;

class FolderMigrationTest {
    private static Path tmp() throws Exception { return Files.createTempDirectory("nv-mig"); }

    void testCopiesOldFilesOnFirstStart() throws Exception {
        Path plugins = tmp(); Path old = Files.createDirectories(plugins.resolve("TokenStore")); Path now = plugins.resolve("NovaVault");
        Files.writeString(old.resolve("config.yml"), "api:\n  url: x\n"); Files.writeString(old.resolve("afkzones.tsv"), "z1\n");
        Files.createDirectories(old.resolve("subdir"));
        List<String> c = FolderMigration.copyOldFolder(now, "TokenStore");
        Check.eq(2, c.size());
        Check.eq("api:\n  url: x\n", Files.readString(now.resolve("config.yml")));
        Check.eq("z1\n", Files.readString(now.resolve("afkzones.tsv")));
        Check.yes(Files.exists(old.resolve("config.yml")), "the old folder is left alone");
        Check.yes(!Files.exists(now.resolve("subdir")), "only plain files are copied");
    }

    void testNothingWhenNewFolderAlreadySetUp() throws Exception {
        Path plugins = tmp(); Path old = Files.createDirectories(plugins.resolve("TokenStore")); Path now = Files.createDirectories(plugins.resolve("NovaVault"));
        Files.writeString(old.resolve("config.yml"), "OLD"); Files.writeString(now.resolve("config.yml"), "NEW");
        Check.eq(0, FolderMigration.copyOldFolder(now, "TokenStore").size());
        Check.eq("NEW", Files.readString(now.resolve("config.yml")));
    }

    void testNothingWithoutOldFolderOrWithBadInput() throws Exception {
        Path plugins = tmp(); Path now = plugins.resolve("NovaVault");
        Check.eq(0, FolderMigration.copyOldFolder(now, "TokenStore").size());
        Check.yes(!Files.exists(now), "no folder is made when there is nothing to copy");
        Check.eq(0, FolderMigration.copyOldFolder(now, "").size());
        Check.eq(0, FolderMigration.copyOldFolder(now, "NovaVault").size());   // same folder
        Check.eq(0, FolderMigration.copyOldFolder(null, "TokenStore").size());
    }

    void testNeverOverwritesAFileThatAlreadyExists() throws Exception {
        Path plugins = tmp(); Path old = Files.createDirectories(plugins.resolve("TokenStore")); Path now = Files.createDirectories(plugins.resolve("NovaVault"));
        Files.writeString(old.resolve("config.yml"), "OLD"); Files.writeString(old.resolve("holograms.tsv"), "H"); Files.writeString(now.resolve("holograms.tsv"), "KEEP");
        List<String> c = FolderMigration.copyOldFolder(now, "TokenStore");   // config.yml missing in the new folder, so it runs
        Check.eq(List.of("config.yml"), c);
        Check.eq("KEEP", Files.readString(now.resolve("holograms.tsv")));
    }
}

class ChatPrefixTest {
    void testOwnPrefixWins() {
        Check.eq("&b[Nova] ", ChatPrefix.resolve("&b[Nova] ", "&8[{server-name}] ", "D", "S", "T"));
    }
    void testEmptyOwnUsesTheApiFormat() {
        Check.eq("&8[Sky Shop] ", ChatPrefix.resolve("", "&8[{server-name} {store-name}] ", "D", "Sky", "Shop"));
        Check.eq("&8[Sky Shop] ", ChatPrefix.resolve("   ", "&8[{server-name} {store-name}] ", "D", "Sky", "Shop"));
        Check.eq("&8[Sky Shop] ", ChatPrefix.resolve(null, "&8[{server-name} {store-name}] ", "D", "Sky", "Shop"));
    }
    void testFallsBackToTheBuiltInDefault() {
        Check.eq("[Sky] ", ChatPrefix.resolve("", "", "[{server-name}] ", "Sky", "Shop"));
        Check.eq("[Sky] ", ChatPrefix.resolve(null, null, "[{server-name}] ", "Sky", "Shop"));
    }
    void testPlaceholdersWorkInTheOwnPrefix() {
        Check.eq("Sky Shop> ", ChatPrefix.resolve("{server-name} {store-name}> ", "x", "d", "Sky", "Shop"));
    }
}
