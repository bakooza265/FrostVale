import type { ShopPack, PackItem, PackCategory } from "./shop-pack.ts";
import { SHOP_PACK_FORMAT, SHOP_PACK_VERSION } from "./shop-pack.ts";

/**
 * Ready-made shop packs. EVERY item and category here is switched OFF (nothing is for sale) and the importer forces that too,
 * so adding a pack never puts anything on sale by accident. Read the commands, set your own prices, then switch the items on
 * under Admin > Shop. Commands use plain vanilla Minecraft where possible; change them to match your plugins.
 */
const item = (name: string, price: number, type: string, icon: string, description: string, commands: string[], extra: Partial<PackItem> = {}): PackItem => ({
  name, description, price, type, iconMaterial: icon, lore: [`<gray>${description}`], commands, stockLimit: null, perPlayerLimit: null, sortOrder: 0, enabled: false, rankName: null, eventSlug: null, ...extra,
});
const cat = (name: string, icon: string, description: string, items: PackItem[]): PackCategory => ({
  name, description, iconMaterial: icon, sortOrder: 0, enabled: false, items: items.map((it, i) => ({ ...it, sortOrder: i })),
});

export interface PremadePack { id: string; label: string; about: string; pack: ShopPack }
const mk = (id: string, label: string, about: string, categories: PackCategory[]): PremadePack => ({ id, label, about, pack: { format: SHOP_PACK_FORMAT, version: SHOP_PACK_VERSION, categories } });

export const PREMADE_SHOP_PACKS: PremadePack[] = [
  mk("starter-kits", "Starter kits", "Tools, food and building blocks.", [
    cat("Starter Kits", "CHEST", "Quick kits for new players", [
      item("Food kit", 10, "ITEM", "COOKED_BEEF", "32 steak and 8 golden carrots", ["give {player} cooked_beef 32", "give {player} golden_carrot 8"], { perPlayerLimit: 5 }),
      item("Diamond tools kit", 60, "ITEM", "DIAMOND_PICKAXE", "Pickaxe, axe, shovel", ["give {player} diamond_pickaxe 1", "give {player} diamond_axe 1", "give {player} diamond_shovel 1"], { perPlayerLimit: 2 }),
      item("Builder kit", 25, "ITEM", "BRICKS", "Bricks, glass, wood and lanterns", ["give {player} bricks 128", "give {player} glass 64", "give {player} oak_planks 128", "give {player} lantern 16"]),
      item("Farmer kit", 20, "ITEM", "WHEAT", "Seeds, bone meal and a hoe", ["give {player} diamond_hoe 1", "give {player} bone_meal 32", "give {player} wheat_seeds 32", "give {player} carrot 16"]),
      item("Explorer kit", 30, "ITEM", "COMPASS", "Elytra-free exploring gear", ["give {player} compass 1", "give {player} spyglass 1", "give {player} cooked_porkchop 32", "give {player} torch 64"]),
    ]),
  ]),
  mk("crate-keys", "Crate keys", "Keys for a crates plugin (change the commands to your crates plugin).", [
    cat("Crate Keys", "TRIPWIRE_HOOK", "Open crates at spawn", [
      item("Common key", 5, "CRATE_KEY", "TRIPWIRE_HOOK", "One common crate key", ["crate key give {player} common 1"]),
      item("Rare key", 15, "CRATE_KEY", "TRIPWIRE_HOOK", "One rare crate key", ["crate key give {player} rare 1"]),
      item("Epic key", 40, "CRATE_KEY", "TRIPWIRE_HOOK", "One epic crate key", ["crate key give {player} epic 1"]),
      item("Legendary key", 100, "CRATE_KEY", "NETHER_STAR", "One legendary crate key", ["crate key give {player} legendary 1"], { perPlayerLimit: 10 }),
      item("Key bundle (5 rare)", 60, "CRATE_KEY", "ENDER_CHEST", "Five rare keys at a discount", ["crate key give {player} rare 5"]),
    ]),
  ]),
  mk("perks", "Perks", "Small permission perks through LuckPerms (change the nodes to what your server uses).", [
    cat("Perks", "BEACON", "Permanent small perks", [
      item("Fly at spawn", 80, "PERMISSION", "FEATHER", "Fly in the spawn area", ["lp user {uuid} permission set essentials.fly true"], { perPlayerLimit: 1 }),
      item("Colored chat", 40, "PERMISSION", "PAINTING", "Use colour codes in chat", ["lp user {uuid} permission set essentials.chat.color true"], { perPlayerLimit: 1 }),
      item("Extra home", 30, "PERMISSION", "RED_BED", "One more /sethome", ["lp user {uuid} permission set essentials.sethome.multiple.extra true"], { perPlayerLimit: 1 }),
      item("Nickname", 50, "PERMISSION", "NAME_TAG", "Use /nick", ["lp user {uuid} permission set essentials.nick true"], { perPlayerLimit: 1 }),
      item("Portable crafting table", 25, "PERMISSION", "CRAFTING_TABLE", "Use /workbench", ["lp user {uuid} permission set essentials.workbench true"], { perPlayerLimit: 1 }),
      item("Keep XP on death", 45, "PERMISSION", "EXPERIENCE_BOTTLE", "Keep your levels (needs a plugin that checks this node)", ["lp user {uuid} permission set novavault.perk.keepxp true"], { perPlayerLimit: 1 }),
    ]),
  ]),
  mk("cosmetics", "Cosmetics", "Titles, particles and tags. Commands are examples: point them at your cosmetics plugin.", [
    cat("Cosmetics", "FIREWORK_STAR", "Look different", [
      item("Title: Legend", 35, "COSMETIC", "GOLDEN_HELMET", "A [Legend] tag in tab and chat", ["lp user {uuid} meta setprefix 50 \"&6[Legend] \""], { perPlayerLimit: 1 }),
      item("Title: Grinder", 25, "COSMETIC", "IRON_PICKAXE", "A [Grinder] tag", ["lp user {uuid} meta setprefix 49 \"&7[Grinder] \""], { perPlayerLimit: 1 }),
      item("Title: Lucky", 25, "COSMETIC", "RABBIT_FOOT", "A [Lucky] tag", ["lp user {uuid} meta setprefix 48 \"&a[Lucky] \""], { perPlayerLimit: 1 }),
      item("Heart trail", 45, "COSMETIC", "RED_DYE", "Hearts follow you (needs a trails plugin)", ["trail give {player} heart"], { perPlayerLimit: 1 }),
      item("Flame trail", 45, "COSMETIC", "BLAZE_POWDER", "Flames follow you (needs a trails plugin)", ["trail give {player} flame"], { perPlayerLimit: 1 }),
      item("Firework on join", 30, "COSMETIC", "FIREWORK_ROCKET", "A firework when you join", ["lp user {uuid} permission set novavault.cosmetic.joinfirework true"], { perPlayerLimit: 1 }),
    ]),
  ]),
  mk("new-year", "New Year specials", "Party items for the new year. Limited stock is set so they feel special; change it if you like.", [
    cat("New Year", "FIREWORK_ROCKET", "Ring in the new year", [
      item("Firework pack", 15, "ITEM", "FIREWORK_ROCKET", "64 flight-1 fireworks", ["give {player} firework_rocket 64"], { perPlayerLimit: 5 }),
      item("Party hat", 20, "COSMETIC", "GOLDEN_HELMET", "A golden party hat", ["give {player} golden_helmet[custom_name='\"Party Hat\"'] 1"], { perPlayerLimit: 1 }),
      item("Champagne (cosmetic)", 10, "ITEM", "HONEY_BOTTLE", "A bottle to hold and show off", ["give {player} honey_bottle[custom_name='\"Champagne\"'] 1"], { perPlayerLimit: 3 }),
      item("Title: 2027", 30, "COSMETIC", "CLOCK", "A [2027] tag, only this year", ["lp user {uuid} meta setprefix 47 \"&e[2027] \""], { perPlayerLimit: 1, stockLimit: 200 }),
      item("Midnight crate key", 50, "CRATE_KEY", "NETHER_STAR", "A special new year key", ["crate key give {player} newyear 1"], { stockLimit: 100 }),
    ]),
  ]),
  mk("resources", "Resource packs of items", "Bulk materials.", [
    cat("Resources", "IRON_INGOT", "Bulk materials", [
      item("Iron stack", 12, "ITEM", "IRON_INGOT", "64 iron ingots", ["give {player} iron_ingot 64"]),
      item("Gold stack", 20, "ITEM", "GOLD_INGOT", "64 gold ingots", ["give {player} gold_ingot 64"]),
      item("Diamond stack", 90, "ITEM", "DIAMOND", "64 diamonds", ["give {player} diamond 64"], { perPlayerLimit: 3 }),
      item("Netherite scrap pack", 70, "ITEM", "NETHERITE_SCRAP", "8 netherite scrap", ["give {player} netherite_scrap 8"], { perPlayerLimit: 3 }),
      item("XP bottles", 18, "ITEM", "EXPERIENCE_BOTTLE", "64 bottles o' enchanting", ["give {player} experience_bottle 64"]),
      item("Shulker box", 35, "ITEM", "SHULKER_BOX", "An empty shulker box", ["give {player} shulker_box 1"]),
    ]),
  ]),
  mk("spawners", "Spawners", "Mob spawners to buy. The commands give a vanilla spawner block (Minecraft 1.21.5+). If you use a spawner plugin, replace them with its give command.", [
    cat("Spawners", "SPAWNER", "Spawners for your farms", [
      item("Pig spawner", 250, "ITEM", "SPAWNER", "A placeable pig spawner", ["give {player} spawner[block_entity_data={id:\"minecraft:mob_spawner\",SpawnData:{entity:{id:\"minecraft:pig\"}}}]"]),
      item("Cow spawner", 250, "ITEM", "SPAWNER", "A placeable cow spawner", ["give {player} spawner[block_entity_data={id:\"minecraft:mob_spawner\",SpawnData:{entity:{id:\"minecraft:cow\"}}}]"]),
      item("Chicken spawner", 250, "ITEM", "SPAWNER", "A placeable chicken spawner", ["give {player} spawner[block_entity_data={id:\"minecraft:mob_spawner\",SpawnData:{entity:{id:\"minecraft:chicken\"}}}]"]),
      item("Zombie spawner", 300, "ITEM", "SPAWNER", "A placeable zombie spawner", ["give {player} spawner[block_entity_data={id:\"minecraft:mob_spawner\",SpawnData:{entity:{id:\"minecraft:zombie\"}}}]"]),
      item("Skeleton spawner", 300, "ITEM", "SPAWNER", "A placeable skeleton spawner", ["give {player} spawner[block_entity_data={id:\"minecraft:mob_spawner\",SpawnData:{entity:{id:\"minecraft:skeleton\"}}}]"]),
      item("Spider spawner", 300, "ITEM", "SPAWNER", "A placeable spider spawner", ["give {player} spawner[block_entity_data={id:\"minecraft:mob_spawner\",SpawnData:{entity:{id:\"minecraft:spider\"}}}]"]),
      item("Creeper spawner", 350, "ITEM", "SPAWNER", "A placeable creeper spawner", ["give {player} spawner[block_entity_data={id:\"minecraft:mob_spawner\",SpawnData:{entity:{id:\"minecraft:creeper\"}}}]"]),
      item("Blaze spawner", 500, "ITEM", "SPAWNER", "A placeable blaze spawner", ["give {player} spawner[block_entity_data={id:\"minecraft:mob_spawner\",SpawnData:{entity:{id:\"minecraft:blaze\"}}}]"]),
      item("Enderman spawner", 500, "ITEM", "SPAWNER", "A placeable enderman spawner", ["give {player} spawner[block_entity_data={id:\"minecraft:mob_spawner\",SpawnData:{entity:{id:\"minecraft:enderman\"}}}]"]),
      item("Iron golem spawner", 600, "ITEM", "SPAWNER", "A placeable iron golem spawner", ["give {player} spawner[block_entity_data={id:\"minecraft:mob_spawner\",SpawnData:{entity:{id:\"minecraft:iron_golem\"}}}]"]),
    ]),
  ]),
  mk("pets", "Pets and cats", "Tameable pets and cat-themed cosmetics.", [
    cat("Pets", "BONE", "Friends for your base", [
      item("Cat spawn egg", 25, "ITEM", "CAT_SPAWN_EGG", "A cat of your own", ["give {player} cat_spawn_egg 1"], { perPlayerLimit: 3 }),
      item("Wolf spawn egg", 25, "ITEM", "WOLF_SPAWN_EGG", "A loyal wolf", ["give {player} wolf_spawn_egg 1"], { perPlayerLimit: 3 }),
      item("Cat food (fish)", 8, "ITEM", "COD", "64 raw cod to tame cats", ["give {player} cod 64"]),
      item("Name tag x3", 15, "ITEM", "NAME_TAG", "Name your pets", ["give {player} name_tag 3"]),
      item("Title: Cat Person", 20, "COSMETIC", "STRING", "A [Cat Person] tag", ["lp user {uuid} meta setprefix 46 \"&6[Cat Person] \""], { perPlayerLimit: 1 }),
    ]),
  ]),
  mk("pvp", "PvP gear", "Fight-ready gear.", [
    cat("PvP", "DIAMOND_SWORD", "Gear up", [
      item("Healing pack", 14, "ITEM", "SPLASH_POTION", "Golden apples and a shield", ["give {player} golden_apple 8", "give {player} shield 1"]),
      item("Arrow pack", 10, "ITEM", "ARROW", "128 arrows and a bow", ["give {player} bow 1", "give {player} arrow 128"]),
      item("Ender pearls x16", 22, "ITEM", "ENDER_PEARL", "16 ender pearls", ["give {player} ender_pearl 16"], { perPlayerLimit: 5 }),
      item("Totem of undying", 55, "ITEM", "TOTEM_OF_UNDYING", "One totem", ["give {player} totem_of_undying 1"], { perPlayerLimit: 3 }),
    ]),
  ]),
];
