package net.skinsrestorer.api.storage;
import java.util.Optional;
import java.util.UUID;
public interface PlayerStorage { Optional<net.skinsrestorer.api.property.SkinProperty> getSkinForPlayer(UUID id, String name); }
