# NovaVault on other platforms

The Paper plugin (`/plugin`) is the main, tested version. This folder holds the same plugin for other servers. They all use the same
platform-neutral core (`plugin/src/main/java/com/novavault/core`) and the same `config.yml` (`platforms/config.yml`).

| Folder | For | Jar |
| --- | --- | --- |
| `velocity` | Velocity proxy | `NovaVault-Velocity-6.41.0.jar` |
| `bungee` | BungeeCord and Waterfall proxies | `NovaVault-Bungee-6.41.0.jar` |
| `sponge` | Sponge (API 8+) | `NovaVault-Sponge-6.41.0.jar` |
| `fabric` | Fabric servers (needs Fabric API) | `NovaVault-Fabric-6.41.0.jar` |
| `neoforge` | NeoForge servers | `NovaVault-NeoForge-6.41.0.jar` |
| `forge` | Forge servers | `NovaVault-Forge-6.41.0.jar` |
| `mc-common` | shared code for the three mod loaders | |

## Honest status

- The shared core is covered by tests (`bash plugin/run-core-tests.sh`): talking to the website, commands, permissions, playtime, rewards, config reading.
- The **adapters in these folders were written without access to the real server APIs and have never been compiled or run.** Names come from memory. Expect small fixes (an import, a renamed method) on the first build, especially for Minecraft 26.x mod loaders.
- Each adapter is small (about 100 lines). All game calls for the three mod loaders live in `mc-common/com/novavault/mc/McModCore.java`.

## Build (Maven, with an automatic builder)

You need a **JDK** (not just a JRE): 21 or newer for Velocity, Bungee, Sponge and Forge; **25** for Fabric and NeoForge (Minecraft 26). Plus Node.js, which you already have for the website. Nothing else: the builder downloads its own Maven if you have none.

| Windows | Linux / Mac | Builds |
| --- | --- | --- |
| `build-velocity.bat` | `./build-velocity.sh` | Velocity |
| `build-bungee.bat` | `./build-bungee.sh` | BungeeCord and Waterfall |
| `build-sponge.bat` | `./build-sponge.sh` | Sponge |
| `build-fabric.bat` | `./build-fabric.sh` | Fabric |
| `build-neoforge.bat` | `./build-neoforge.sh` | NeoForge |
| `build-forge.bat` | `./build-forge.sh` | Forge |
| `build-all.bat` | `./build-all.sh` | all of them, then tells you which worked |

Double-click the `.bat` (or run the `.sh`). The finished jar appears in `platforms/dist/`. Copy it into the server's `plugins` folder (proxies, Sponge) or `mods` folder (Fabric, Forge, NeoForge). The first start writes `config.yml` (proxies/Sponge: `plugins/novavault/`; mods: `config/novavault/`): put your site URL, server id and secret there.

For the three mod loaders the builder also downloads **Mojang's own server jar** and prepares it as the "Minecraft" library to compile against (once; kept in `platforms/.tools`, safe to delete), and looks up the newest Fabric API / NeoForge / Forge build for your Minecraft version. Options (add after the script name): `--mc 26.3` (Minecraft version, default 26.3), `--fabric-api`, `--fabric-loader`, `--neoforge`, `--forge` (name an exact loader version), `--offline`.

The mod builds rely on Minecraft 26 being unobfuscated (the game's own names are the real names), so they target Minecraft 26 and newer, not 1.21 and older.

Maven files: `pom.xml` (shared) plus one `pom.xml` per folder. Everything is plain Maven, so IDEs open it as a Java/Maven project.

## Skins and SkinsRestorer

On every platform the plugin sends the player's skin to the website when they join: first the skin SkinsRestorer has for them (if SkinsRestorer is installed on that server or proxy), otherwise the skin on their login profile. If the website finds nothing it asks again twice, 12 seconds apart (SkinsRestorer sometimes applies the skin a moment late). Set `skins.debug: true` in `config.yml` to see each step in the console. SkinsRestorer is an optional dependency (installed on the same server/proxy as NovaVault). The SkinsRestorer part is checked against a stand-in of its API, not the real plugin.

## Differences from the Paper version

- No shop GUI, holograms, PlaceholderAPI, leaderboards in-game.
- Mods and Sponge have no permission plugin by default: console and the names in `mod-admins` get admin commands; everyone else gets player commands.
- Proxies use their own permission system (LuckPerms etc.). Reward commands run on the proxy console. AFK detection is off by default.
- Run the plugin on the proxy OR on the backend servers for the same players, not both, or playtime is counted twice.

## Servers that do not earn (proxies)

On Velocity and BungeeCord/Waterfall the plugin sees which backend server a player is on. In `config.yml`, `earning.excluded-servers` lists server names (as in your proxy config, any capitalisation) where time does not earn tokens, e.g. `[lobby]`. `earning.server-notices` controls the short "does not earn / earns again" message. `/daily` and `/tokens pay` are included in these jars (the lite build only concerns the Paper plugin).
