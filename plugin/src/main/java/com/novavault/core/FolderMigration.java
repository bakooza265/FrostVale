package com.novavault.core;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.ArrayList;
import java.util.List;

/**
 * The plugin used to be called TokenStore (folder plugins/TokenStore). On the first start under its new name, NovaVault copies the
 * files of the old folder (config.yml, afkzones.tsv, holograms.tsv ...) into plugins/NovaVault so nothing has to be set up again.
 * The old folder is left untouched. Nothing is copied when the new folder already has a config.yml.
 */
public final class FolderMigration {
    private FolderMigration() {}

    /** @return the names of the copied files (empty when nothing had to be done). */
    public static List<String> copyOldFolder(Path newFolder, String oldFolderName) throws IOException {
        List<String> copied = new ArrayList<>();
        if (newFolder == null || oldFolderName == null || oldFolderName.isBlank()) return copied;
        Path old = newFolder.resolveSibling(oldFolderName);
        if (old.equals(newFolder) || !Files.isDirectory(old) || Files.exists(newFolder.resolve("config.yml"))) return copied;
        Files.createDirectories(newFolder);
        try (var files = Files.list(old)) {
            for (Path f : (Iterable<Path>) files::iterator) {
                if (!Files.isRegularFile(f) || Files.isSymbolicLink(f)) continue;
                Path target = newFolder.resolve(f.getFileName().toString());
                if (Files.exists(target)) continue;   // never overwrite
                Files.copy(f, target, StandardCopyOption.COPY_ATTRIBUTES);
                copied.add(f.getFileName().toString());
            }
        }
        return copied;
    }
}
