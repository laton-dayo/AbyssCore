import type { PlayerSkills } from './skills';
export type { PlayerSkills, SkillEntry, SkillId } from './skills';

export enum GamePhase {
  TITLE = 'TITLE',
  PLAYING = 'PLAYING',
  PAUSED = 'PAUSED',
  GAME_OVER = 'GAME_OVER',
}

export enum BiomeType {
  CORE_SANCTUARY = 'CORE_SANCTUARY',
  CLAY_CAVERN = 'CLAY_CAVERN',
  STONE_RUINS = 'STONE_RUINS',
  SUNKEN_SEA = 'SUNKEN_SEA',
  CRYSTAL_ABYSS = 'CRYSTAL_ABYSS',
}

export enum TileType {
  // Floor / Ground tiles (walkable) [0..19]
  DIRT_FLOOR = 0,
  STONE_FLOOR = 1,
  RUIN_FLOOR = 2,
  ABYSS_FLOOR = 3,
  WOOD_FLOOR = 4,
  GOLD_FLOOR = 5,
  TILLED_SOIL = 6,
  WOOD_BRIDGE = 7,
  STONE_BRIDGE = 8,
  FREE_FLOORING = 9,

  // Liquid & Gates [10..15]
  WATER = 10,
  LAVA = 11,
  PAINTABLE_FLOOR = 12,
  STONE_FENCE = 13,
  STONE_FENCE_GATE_CLOSED = 14,
  STONE_FENCE_GATE_OPEN = 15,

  // Extended Biome Floors [16..19]
  SAND_FLOOR = 16,
  JUNGLE_FLOOR = 17,
  SEA_FLOOR = 18,
  CRYSTAL_FLOOR = 19,

  // Natural Walls & Ores (solid, minable) [20..39]
  DIRT_WALL = 20,
  CLAY_WALL = 21,
  STONE_WALL = 22,
  RUIN_WALL = 23,
  ABYSS_WALL = 24,
  WOOD_ROOT = 25,
  COPPER_ORE = 26,
  IRON_ORE = 27,
  GOLD_ORE = 28,
  GEM_ORE = 29,
  BEDROCK = 30,
  TIN_ORE = 31,
  PAINTABLE_WALL = 32,
  WOOD_DOOR_CLOSED = 33,
  WOOD_DOOR_OPEN = 34,
  STONE_DOOR_CLOSED = 35,
  STONE_DOOR_OPEN = 36,
  WOOD_FENCE = 37,
  WOOD_FENCE_GATE_CLOSED = 38,
  WOOD_FENCE_GATE_OPEN = 39,

  // Player / World Structures (placed on floor) [40..69]
  TORCH = 40,
  WORKBENCH = 41,
  FURNACE = 42,
  CHEST = 43,
  CORE_ALTAR = 44,
  WOOD_WALL = 45,
  STONE_BRICK_WALL = 46,
  GLOW_PLANT = 47,
  COPPER_WORKBENCH = 48,
  TIN_WORKBENCH = 49,
  IRON_WORKBENCH = 50,
  COPPER_ANVIL = 51,
  TIN_ANVIL = 52,
  IRON_ANVIL = 53,
  SMELTER = 54,
  COOKING_POT = 55,
  ALCHEMY_TABLE = 56,
  JEWELRY_WORKBENCH = 57,
  POUCH_WORKBENCH = 58,
  CARPENTER_TABLE = 59,
  BED = 60,
  WOOD_SPIKE_TRAP = 61,
  TIN_SPIKE_TRAP = 62,
  WOOD_STOOL = 63,
  WOOD_TABLE = 64,
  PEDESTAL = 65,
  WOOD_PILLAR = 66,
  DRESSER = 67,
  MANNEQUIN = 68,
  MAGIC_MIRROR = 69,

  // Extended Natural Ores & Biome Walls [70..79]
  SCARLET_ORE = 70,
  OCTARINE_ORE = 71,
  GALAXITE_ORE = 72,
  SOLARITE_ORE = 73,
  PANDORIUM_ORE = 74,
  SAND_WALL = 75,
  GRASS_WALL = 76,
  CORAL_ROOT = 77,
  GLEAM_ROOT = 78,
  CRYSTAL_WALL = 79,

  // Extended Crafting Stations & Workbenches [80..113]
  SCARLET_WORKBENCH = 80,
  OCTARINE_WORKBENCH = 81,
  GALAXITE_WORKBENCH = 82,
  SOLARITE_WORKBENCH = 83,
  SCARLET_ANVIL = 84,
  OCTARINE_ANVIL = 85,
  GALAXITE_ANVIL = 86,
  SOLARITE_ANVIL = 87,
  FURY_FORGE = 88,
  GLASS_SMELTER = 89,
  TABLE_SAW = 90,
  LABORATORY_TABLE = 91,
  DISTILLERY_TABLE = 92,
  PROFICIENT_JEWELRY_WORKBENCH = 93,
  PAINTERS_TABLE = 94,
  LOOM = 95,
  FISHING_WORKBENCH = 96,
  LIVESTOCK_WORKBENCH = 97,
  MUSIC_WORKBENCH = 98,
  ELECTRONICS_TABLE = 99,
  AUTOMATION_TABLE = 100,
  ADVANCED_AUTOMATION_TABLE = 101,
  RAILWAY_FORGE = 102,
  KEY_CASTING_TABLE = 103,
  BOAT_WORKBENCH = 104,
  GO_KART_WORKBENCH = 105,
  SALVAGE_STATION = 106,
  UPGRADE_STATION = 107,
  CARTOGRAPHY_TABLE = 108,
  EGG_INCUBATOR = 109,
  VALENTINE_WORKBENCH = 110,
  EASTER_WORKBENCH = 111,
  FESTIVE_WORKBENCH = 112,
  SAMHAIN_WORKBENCH = 113,

  // Extended Building Blocks, Automation & Decor [114..162]
  SCARLET_FLOOR = 114,
  SCARLET_WALL = 115,
  SCARLET_BRIDGE = 116,
  SCARLET_DOOR_CLOSED = 117,
  SCARLET_DOOR_OPEN = 118,
  CORAL_FLOOR = 119,
  CORAL_WALL = 120,
  CORAL_BRIDGE = 121,
  CORAL_DOOR_CLOSED = 122,
  CORAL_DOOR_OPEN = 123,
  GALAXITE_FLOOR = 124,
  GALAXITE_WALL = 125,
  GALAXITE_BRIDGE = 126,
  GALAXITE_DOOR_CLOSED = 127,
  GALAXITE_DOOR_OPEN = 128,
  GLEAM_FLOOR = 129,
  GLEAM_WALL = 130,
  GLEAM_BRIDGE = 131,
  GLEAM_DOOR_CLOSED = 132,
  GLEAM_DOOR_OPEN = 133,
  GLASS_WALL = 134,
  GLASS_BRIDGE = 135,
  DRILL = 136,
  CONVEYOR_BELT = 137,
  ROBOT_ARM = 138,
  SPRINKLER = 139,
  GENERATOR = 140,
  ELECTRICAL_WIRE = 141,
  LEVER = 142,
  ELECTRICAL_DOOR_CLOSED = 143,
  ELECTRICAL_DOOR_OPEN = 144,
  RAIL = 145,
  PORTAL = 146,
  WAYPOINT = 147,
  GALAXITE_TRAP = 148,
  RUG = 149,
  PET_BED = 150,
  FLOOR_PILLOW = 151,
  FEEDING_TRAY = 152,
  HEART_RUG = 153,
  EASTER_MEADOW_STOOL = 154,
  EASTER_MEADOW_TABLE = 155,
  EASTER_PEDESTAL = 156,
  WINTER_TREE = 157,
  FESTIVE_TABLE = 158,
  EERIE_STOOL = 159,
  EERIE_TABLE = 160,
  EERIE_DRESSER = 161,
  EERIE_RUG = 162,
  GALAXITE_TURRET = 163,
  CRUDE_DRILL = 164,
  ITEM_COLLECTOR = 165,
  PRESSURE_PLATE = 166,
  LAMP = 167,
  PLANTER_BOX = 168,
  STONE_STOOL = 169,
  STONE_TABLE = 170,
  GLASS_WORKBENCH = 171,
  GLASS_FLOOR = 172,
  SCARLET_FENCE = 173,
  SCARLET_FENCE_GATE_CLOSED = 174,
  SCARLET_FENCE_GATE_OPEN = 175,
  CORAL_FENCE = 176,
  CORAL_FENCE_GATE_CLOSED = 177,
  CORAL_FENCE_GATE_OPEN = 178,
  GALAXITE_FENCE = 179,
  GALAXITE_FENCE_GATE_CLOSED = 180,
  GALAXITE_FENCE_GATE_OPEN = 181,
  GLEAM_FENCE = 182,
  GLEAM_FENCE_GATE_CLOSED = 183,
  GLEAM_FENCE_GATE_OPEN = 184,
  MEADOW_FLOOR = 185,
  MEADOW_WALL = 186,
  STRAW_BALE_WALL = 187,
  WOVEN_STRAW_FLOOR = 188,
  LIT_FLOOR = 189,
  DECORATIVE_TORCH = 190,
  DIG_SPOT = 191,
  HYDRA_ALTAR = 192,

  // Three Titans Bosses, Statues, Sigils, Hazards & Great Wall [193..208]
  SLIME_GROUND = 193,
  FLOOR_FIRE = 194,
  THRONE_WALL = 195,
  GREAT_WALL = 196,
  GLURCH_SIGIL = 197,
  GHORM_SIGIL = 198,
  THRONE_CREST = 199,
  GLURCH_STATUE = 200,
  GHORM_STATUE = 201,
  MALUGAZ_STATUE = 202,
  GLURCH_CHEST = 203,
  GHORM_CHEST = 204,
  MALUGAZ_CHEST = 205,
  SLIME_OIL_TILE = 206,
  MYSTERIOUS_IDOL_TILE = 207,
  GLURCH_FIGURINE_TILE = 208,
}

export enum ItemCategory {
  MATERIAL = 'MATERIAL',
  ORE = 'ORE',
  TOOL = 'TOOL',
  WEAPON = 'WEAPON',
  ARMOR = 'ARMOR',
  FOOD = 'FOOD',
  POTION = 'POTION',
  PLACEABLE = 'PLACEABLE',
  SEED = 'SEED',
  RARE = 'RARE',
}

export enum EquipSlotType {
  HEAD = 'HEAD',
  BODY = 'BODY',
  PANTS = 'PANTS',
  NECKLACE = 'NECKLACE',
  RING = 'RING',
  OFFHAND = 'OFFHAND',
  LANTERN = 'LANTERN',
  BAG = 'BAG',
  PET = 'PET',
  POUCH = 'POUCH',
}

export type EquipmentSlotKey =
  | 'helm'
  | 'breast'
  | 'pants'
  | 'necklace'
  | 'ring1'
  | 'ring2'
  | 'offhand'
  | 'lantern'
  | 'bag'
  | 'pet';

export type PouchCategory =
  | 'ORE_BLOCK'
  | 'SEED_CROP'
  | 'VALUABLE'
  | 'POTION'
  | 'FISH'
  | 'CRITTER';
export type PouchIndex = 0 | 1 | 2 | 3;

export type PetSkillId =
  | 'pet_attack'
  | 'pet_crit_chance'
  | 'pet_crit_damage'
  | 'pet_defense'
  | 'pet_hp'
  | 'pet_speed'
  | 'pet_mining'
  | 'pet_dodge'
  | 'pet_boss';

export interface PetState {
  name: string;
  speciesName: string;
  level: number; // 1..10
  exp: number;
  expToNext: number;
  points: number;
  skills: Record<PetSkillId, number>; // 0..3 per skill
}

export type SoulId =
  | 'azeos'
  | 'omoros'
  | 'ra_akar'
  | 'druidra'
  | 'crydra'
  | 'pydra';

export interface SoulEntry {
  unlocked: boolean;
  active: boolean;
}

export type PlayerSouls = Record<SoulId, SoulEntry>;

export type PlayerEquipment = Record<EquipmentSlotKey, ItemId | null>;

export type LoadoutSlotKey =
  | 'helm'
  | 'breast'
  | 'pants'
  | 'necklace'
  | 'ring1'
  | 'ring2'
  | 'offhand';

export type EquipmentLoadout = Record<LoadoutSlotKey, ItemId | null>;

export enum WeaponStyle {
  MELEE = 'MELEE',
  BOW = 'BOW',
}

export enum EnemyType {
  SLIME = 'SLIME',
  SPORE_ARCHER = 'SPORE_ARCHER',
  STONE_GOLEM = 'STONE_GOLEM',
  CRYSTAL_SENTINEL = 'CRYSTAL_SENTINEL',
  GLOW_BEETLE = 'GLOW_BEETLE',
  CAVELING = 'CAVELING',
  BOSS_GLURCH = 'BOSS_GLURCH',
  BOSS_GHORM = 'BOSS_GHORM',
  BOSS_MALUGAZ = 'BOSS_MALUGAZ',
}

export type ItemId =
  // Materials & Ores
  | 'dirt'
  | 'meadow_block'
  | 'clay_block'
  | 'sand_block'
  | 'glass_piece'
  | 'stone'
  | 'wood'
  | 'plank'
  | 'coral_wood'
  | 'coral_plank'
  | 'gleam_wood'
  | 'gleam_plank'
  | 'fiber'
  | 'wool'
  | 'slime_gel'
  | 'poison_slime_gel'
  | 'slippery_slime_gel'
  | 'magma_slime_gel'
  | 'copper_ore'
  | 'tin_ore'
  | 'iron_ore'
  | 'gold_ore'
  | 'scarlet_ore'
  | 'octarine_ore'
  | 'galaxite_ore'
  | 'solarite_ore'
  | 'pandorium_ore'
  | 'relucite_ore'
  | 'gem'
  | 'copper_ingot'
  | 'tin_ingot'
  | 'iron_ingot'
  | 'gold_ingot'
  | 'scarlet_ingot'
  | 'octarine_ingot'
  | 'galaxite_ingot'
  | 'solarite_ingot'
  | 'pandorium_ingot'
  | 'relucite_ingot'
  | 'mechanical_part'
  | 'scrap_part'
  | 'strolly_poly_plate'
  | 'blasting_dung'
  | 'sulfur_bud'
  | 'ancient_coin'
  | 'love_letter'
  | 'brown_easter_egg'
  | 'rose_easter_egg'
  | 'gray_easter_egg'
  | 'green_easter_egg'
  | 'cookies_and_milk'
  | 'pumpkin_coin'
  // Tools & Instruments & Lures & Vehicles & Keys & Paintbrushes
  | 'wood_pickaxe'
  | 'copper_pickaxe'
  | 'tin_pickaxe'
  | 'iron_pickaxe'
  | 'scarlet_pickaxe'
  | 'octarine_pickaxe'
  | 'galaxite_pickaxe'
  | 'solarite_pickaxe'
  | 'wood_shovel'
  | 'copper_shovel'
  | 'tin_shovel'
  | 'iron_shovel'
  | 'scarlet_shovel'
  | 'octarine_shovel'
  | 'galaxite_shovel'
  | 'wood_hoe'
  | 'copper_hoe'
  | 'tin_hoe'
  | 'iron_hoe'
  | 'scarlet_hoe'
  | 'octarine_garden_trowel'
  | 'watering_can'
  | 'large_watering_can'
  | 'roofing_gadget'
  | 'bug_net'
  | 'bucket'
  | 'water_bucket'
  | 'wood_fishing_rod'
  | 'tin_fishing_rod'
  | 'iron_fishing_rod'
  | 'scarlet_fishing_rod'
  | 'octarine_fishing_rod'
  | 'galaxite_fishing_rod'
  | 'solarite_fishing_rod'
  | 'glowing_lure'
  | 'spicy_lure'
  | 'sticky_lure'
  | 'sweet_lure'
  | 'leash'
  | 'flute'
  | 'harp'
  | 'cello'
  | 'drum'
  | 'ocarina'
  | 'red_paint_brush'
  | 'blue_paint_brush'
  | 'green_paint_brush'
  | 'yellow_paint_brush'
  | 'white_paint_brush'
  | 'purple_paint_brush'
  | 'copper_key'
  | 'iron_key'
  | 'scarlet_key'
  | 'octarine_key'
  | 'galaxite_key'
  | 'solarite_key'
  | 'wonky_minecart'
  | 'minecart'
  | 'boat'
  | 'speeder'
  | 'primitive_go_kart'
  | 'speeder_go_kart'
  // Weapons
  | 'wood_sword'
  | 'copper_sword'
  | 'tin_sword'
  | 'tin_axe'
  | 'tin_dagger'
  | 'iron_sword'
  | 'iron_halberd'
  | 'scarlet_sword'
  | 'scarlet_axe'
  | 'scarlet_dagger'
  | 'octarine_sword'
  | 'octarine_axe'
  | 'octarine_dagger'
  | 'galaxite_sword'
  | 'galaxite_dagger'
  | 'galaxite_chakram'
  | 'solarite_sword'
  | 'solarite_dagger'
  | 'solarite_axe'
  | 'wood_bow'
  | 'slingshot'
  | 'iron_bow'
  | 'scarlet_crossbow'
  | 'octarine_bow'
  | 'galaxite_bow'
  | 'solarite_crossbow'
  // Armor, Accessories, Offhand & Utility Gear
  | 'wood_helm'
  | 'wood_armor'
  | 'wood_pants'
  | 'copper_helm'
  | 'copper_armor'
  | 'copper_pants'
  | 'rain_coat'
  | 'rain_boots'
  | 'farmer_hat'
  | 'bronze_helm'
  | 'bronze_armor'
  | 'bronze_pants'
  | 'iron_helm'
  | 'iron_armor'
  | 'iron_pants'
  | 'scarlet_helm'
  | 'scarlet_armor'
  | 'scarlet_pants'
  | 'octarine_helm'
  | 'octarine_armor'
  | 'octarine_pants'
  | 'galaxite_helm'
  | 'galaxite_armor'
  | 'galaxite_pants'
  | 'solarite_helm'
  | 'solarite_armor'
  | 'solarite_pants'
  | 'copper_necklace'
  | 'iron_necklace'
  | 'gem_necklace'
  | 'octarine_necklace'
  | 'stone_ring'
  | 'gold_ring'
  | 'tulip_ring'
  | 'speed_ring'
  | 'octarine_ring'
  | 'wood_shield'
  | 'iron_shield'
  | 'scarlet_shield'
  | 'octarine_shield'
  | 'swift_feather'
  | 'copper_lantern'
  | 'iron_lantern'
  | 'orb_lantern'
  | 'pearl_lantern'
  | 'explorer_bag'
  | 'tin_bag'
  | 'scarlet_bag'
  | 'octarine_backpack'
  | 'ore_pouch'
  | 'seed_pouch'
  | 'valuable_pouch'
  | 'potion_pouch'
  | 'fish_pouch'
  | 'critter_pouch'
  | 'medium_ore_pouch'
  | 'medium_seed_pouch'
  | 'medium_valuable_pouch'
  | 'medium_potion_pouch'
  | 'medium_fish_pouch'
  | 'medium_critter_pouch'
  | 'large_ore_pouch'
  | 'large_seed_pouch'
  | 'large_valuable_pouch'
  | 'large_potion_pouch'
  | 'large_fish_pouch'
  | 'large_critter_pouch'
  | 'slime_pet'
  // Seeds, Crops, Food, Fish, Critters, Potions & Explosives
  | 'heart_berry_seed'
  | 'glow_tulip_seed'
  | 'bomb_pepper_seed'
  | 'carrock_seed'
  | 'puffungi_seed'
  | 'pewpaya_seed'
  | 'pinegrapple_seed'
  | 'bloat_oat_seed'
  | 'grumpkin_seed'
  | 'sunrice_seed'
  | 'lunacorn_seed'
  | 'heart_berry'
  | 'glow_tulip'
  | 'bomb_pepper'
  | 'carrock'
  | 'puffungi'
  | 'pewpaya'
  | 'pinegrapple'
  | 'bloat_oat'
  | 'grumpkin'
  | 'sunrice'
  | 'lunacorn'
  | 'mushroom'
  | 'berry_pudding'
  | 'mushroom_pudding'
  | 'glow_berry_pudding'
  | 'pepper_wrap'
  | 'crunchy_salad'
  | 'tropical_smoothie'
  | 'hearty_oatmeal'
  | 'puffy_risotto'
  | 'grumpkin_pie'
  | 'lunacorn_pudding'
  | 'sea_sashimi'
  | 'fillet_fillet'
  | 'cave_guppy_soup'
  | 'blue_guppy_stew'
  | 'mold_shark_steak'
  | 'golden_oat_bread'
  | 'cooked_dish'
  | 'orange_cave_guppy'
  | 'blue_cave_guppy'
  | 'rock_jaw'
  | 'jewel_crab'
  | 'yellow_blister_head'
  | 'green_blister_head'
  | 'devil_worm'
  | 'vampire_eel'
  | 'mold_shark'
  | 'starlight_nautilus'
  | 'elder_dragonfish'
  | 'emerald_ribbon_eel'
  | 'tornis_kingfish'
  | 'amber_larva'
  | 'blackbug'
  | 'larvlet'
  | 'earthworm'
  | 'glow_bug'
  | 'healing_potion'
  | 'greater_potion'
  | 'enrage_potion'
  | 'keen_potion'
  | 'mana_potion'
  | 'greater_mana_potion'
  | 'stoneskin_potion'
  | 'poison_aid'
  | 'swiftness_potion'
  | 'guardian_potion'
  | 'crude_bomb'
  | 'bomb'
  | 'dynamite_pack'
  | 'large_bomb'
  | 'blunder_bomb'
  | 'proximity_bomb'
  | 'sulfur_bomb'
  | 'void_bomb'
  // Placeables & Crafting Stations
  | 'torch'
  | 'workbench'
  | 'copper_workbench'
  | 'tin_workbench'
  | 'iron_workbench'
  | 'scarlet_workbench'
  | 'octarine_workbench'
  | 'galaxite_workbench'
  | 'solarite_workbench'
  | 'copper_anvil'
  | 'tin_anvil'
  | 'iron_anvil'
  | 'scarlet_anvil'
  | 'octarine_anvil'
  | 'galaxite_anvil'
  | 'solarite_anvil'
  | 'hydra_altar'
  | 'furnace'
  | 'smelter'
  | 'fury_forge'
  | 'glass_smelter'
  | 'glass_workbench'
  | 'table_saw'
  | 'cooking_pot'
  | 'alchemy_table'
  | 'laboratory_table'
  | 'distillery_table'
  | 'jewelry_workbench'
  | 'proficient_jewelry_workbench'
  | 'pouch_workbench'
  | 'carpenter_table'
  | 'painters_table'
  | 'loom'
  | 'fishing_workbench'
  | 'livestock_workbench'
  | 'music_workbench'
  | 'electronics_table'
  | 'automation_table'
  | 'advanced_automation_table'
  | 'railway_forge'
  | 'key_casting_table'
  | 'boat_workbench'
  | 'go_kart_workbench'
  | 'salvage_station'
  | 'upgrade_station'
  | 'cartography_table'
  | 'egg_incubator'
  | 'valentine_workbench'
  | 'easter_workbench'
  | 'festive_workbench'
  | 'samhain_workbench'
  | 'chest'
  | 'bed'
  | 'wood_floor'
  | 'wood_bridge'
  | 'stone_floor'
  | 'stone_bridge'
  | 'paintable_floor'
  | 'free_flooring'
  | 'scarlet_floor'
  | 'scarlet_bridge'
  | 'coral_floor'
  | 'coral_bridge'
  | 'galaxite_floor'
  | 'galaxite_bridge'
  | 'gleam_floor'
  | 'gleam_bridge'
  | 'glass_floor'
  | 'glass_bridge'
  | 'wood_wall'
  | 'stone_wall_item'
  | 'paintable_wall'
  | 'scarlet_wall'
  | 'coral_wall'
  | 'galaxite_wall'
  | 'gleam_wall'
  | 'glass_wall'
  | 'wood_door'
  | 'stone_door'
  | 'scarlet_door'
  | 'coral_door'
  | 'galaxite_door'
  | 'gleam_door'
  | 'electrical_door'
  | 'wood_fence'
  | 'wood_fence_gate'
  | 'stone_fence'
  | 'stone_fence_gate'
  | 'scarlet_fence'
  | 'scarlet_fence_gate'
  | 'coral_fence'
  | 'coral_fence_gate'
  | 'galaxite_fence'
  | 'galaxite_fence_gate'
  | 'gleam_fence'
  | 'gleam_fence_gate'
  | 'wood_spike_trap'
  | 'tin_spike_trap'
  | 'galaxite_trap'
  | 'wood_stool'
  | 'wood_table'
  | 'pedestal'
  | 'wood_pillar'
  | 'dresser'
  | 'mannequin'
  | 'magic_mirror'
  | 'drill'
  | 'conveyor_belt'
  | 'robot_arm'
  | 'sprinkler'
  | 'generator'
  | 'electrical_wire'
  | 'lever'
  | 'rail'
  | 'portal'
  | 'waypoint'
  | 'rug'
  | 'pet_bed'
  | 'floor_pillow'
  | 'feeding_tray'
  | 'heart_rug'
  | 'easter_meadow_stool'
  | 'easter_meadow_table'
  | 'easter_pedestal'
  | 'winter_tree'
  | 'festive_table'
  | 'eerie_stool'
  | 'eerie_table'
  | 'eerie_dresser'
  | 'eerie_rug'
  | 'galaxite_turret'
  | 'crude_drill'
  | 'item_collector'
  | 'pressure_plate'
  | 'lamp'
  | 'planter_box'
  | 'stone_stool'
  | 'stone_table'
  | 'straw_bale_wall'
  | 'woven_straw_floor'
  | 'lit_floor'
  | 'decorative_torch'
  // Three Titans Bosses: Progression, Summons, Scanners, Boss Chests & Unique Loot
  | 'glurch_eye'
  | 'slime_oil'
  | 'jumbo_slime_summon_idol'
  | 'slimy_wand'
  | 'melted_crystal_ring'
  | 'wiggly_rosary_necklace'
  | 'crescent_ring'
  | 'rusty_dagger'
  | 'glurch_figurine'
  | 'glurch_chest_item'
  | 'ghorm_horn'
  | 'mysterious_idol'
  | 'ghorm_stomach_bag'
  | 'larva_meat'
  | 'golden_larva_meat'
  | 'larva_ring'
  | 'larva_chestplate'
  | 'musket'
  | 'arcane_staff'
  | 'hand_drill'
  | 'cooking_pot_lid'
  | 'ghorm_summon_idol'
  | 'ghorm_scanner'
  | 'ghorm_chest_item'
  | 'crystal_skull_shard'
  | 'corrupted_shaman_skull'
  | 'stolen_crystal_heart'
  | 'malugaz_scanner'
  | 'malugaz_chest_item'
  | 'battle_axe'
  | 'fireball_staff'
  | 'hand_mortar'
  | 'sky_hat'
  | 'sky_poncho'
  | 'sky_pants'
  | 'skull_ring'
  | 'skull_necklace'
  | 'hourglass_ring'
  | 'rift_lens';

export interface ItemDef {
  id: ItemId;
  name: string;
  description: string;
  category: ItemCategory;
  maxStack: number;
  // Tool stats
  miningPower?: number;
  miningSpeed?: number;
  isHoe?: boolean;
  isShovel?: boolean;
  isWateringCan?: boolean;
  waterRange?: number;
  isBossScanner?: 'GHORM' | 'MALUGAZ';
  isBossSummon?: 'GLURCH' | 'GHORM' | 'MALUGAZ';
  projectileType?: 'ARROW' | 'FIREBALL' | 'ARCANE' | 'BULLET' | 'MORTAR';
  projectileColor?: string;
  isGardenTrowel?: boolean;
  plantRange?: number;
  isRoofingGadget?: boolean;
  isBugNet?: boolean;
  isFishingRod?: boolean;
  fishingPower?: number;
  isBucket?: 'EMPTY' | 'WATER';
  isLure?: boolean;
  isKey?: boolean;
  isInstrument?: boolean;
  isVehicle?: 'MINECART' | 'BOAT' | 'KART';
  paintColor?: string;
  isCritter?: boolean;
  isFish?: boolean;
  // Weapon & explosive stats
  weaponStyle?: WeaponStyle;
  attackDamage?: number;
  attackCooldown?: number; // seconds
  attackRange?: number; // tiles
  bombRadius?: number;
  bombDamage?: number;
  bombMiningPower?: number;
  // Armor / Equip stats
  equipSlot?: EquipSlotType;
  defense?: number;
  bonusMaxHp?: number;
  bonusSpeed?: number;
  bonusMiningSpeed?: number;
  bonusAttack?: number;
  bonusCritChancePct?: number;
  bonusCritDamagePct?: number;
  bonusDodgePct?: number;
  slimeSlowResistPct?: number;
  lightRadius?: number;
  isOffhandUsable?: boolean;
  dashPower?: number;
  pouchCapacity?: number;
  pouchCategory?: PouchCategory;
  bagBonusSlots?: number;
  // Consumable stats
  healAmount?: number;
  foodRestore?: number;
  permanentMaxHpBonus?: number;
  buffAttack?: number;
  buffSpeed?: number;
  buffDefense?: number;
  buffMeleePct?: number;
  buffRangePct?: number;
  buffDuration?: number;
  // Placeable / Seed
  placesTile?: TileType;
  plantsCrop?: CropType;
}

export type DishRarity = 'COMMON' | 'RARE' | 'EPIC';

export interface CookedDishData {
  dishKey: string;
  recipeKey: string;
  name: string;
  description: string;
  rarity: DishRarity;
  ingredients: [ItemId, ItemId];
  bowlColor: string;
  mainColor: string;
  accentColor: string;
  healAmount: number;
  foodRestore: number;
  buffDuration?: number;
  buffAttack?: number;
  buffDefense?: number;
  buffSpeed?: number;
  buffMeleePct?: number;
  buffRangePct?: number;
}

export interface EquipItemMeta {
  durability?: number;
  maxDurability?: number;
  reinforced?: boolean;
  upgradeLevel?: number;
  debugItem?: boolean;
}

export interface InventorySlot {
  itemId: ItemId;
  count: number;
  locked?: boolean;
  upgradeLevel?: number;
  dishData?: CookedDishData;
  durability?: number;
  maxDurability?: number;
  reinforced?: boolean;
  debugItem?: boolean;
}

export type CraftingStation =
  | 'WORKBENCH'
  | 'COPPER_WORKBENCH'
  | 'TIN_WORKBENCH'
  | 'IRON_WORKBENCH'
  | 'SCARLET_WORKBENCH'
  | 'OCTARINE_WORKBENCH'
  | 'GALAXITE_WORKBENCH'
  | 'SOLARITE_WORKBENCH'
  | 'COPPER_ANVIL'
  | 'TIN_ANVIL'
  | 'IRON_ANVIL'
  | 'SCARLET_ANVIL'
  | 'OCTARINE_ANVIL'
  | 'GALAXITE_ANVIL'
  | 'SOLARITE_ANVIL'
  | 'FURNACE'
  | 'SMELTER'
  | 'FURY_FORGE'
  | 'GLASS_SMELTER'
  | 'GLASS_WORKBENCH'
  | 'TABLE_SAW'
  | 'COOKING_POT'
  | 'ALCHEMY_TABLE'
  | 'LABORATORY_TABLE'
  | 'DISTILLERY_TABLE'
  | 'JEWELRY_WORKBENCH'
  | 'PROFICIENT_JEWELRY_WORKBENCH'
  | 'POUCH_WORKBENCH'
  | 'CARPENTER_TABLE'
  | 'PAINTERS_TABLE'
  | 'LOOM'
  | 'FISHING_WORKBENCH'
  | 'LIVESTOCK_WORKBENCH'
  | 'MUSIC_WORKBENCH'
  | 'ELECTRONICS_TABLE'
  | 'AUTOMATION_TABLE'
  | 'ADVANCED_AUTOMATION_TABLE'
  | 'RAILWAY_FORGE'
  | 'KEY_CASTING_TABLE'
  | 'BOAT_WORKBENCH'
  | 'GO_KART_WORKBENCH'
  | 'SALVAGE_STATION'
  | 'UPGRADE_STATION'
  | 'CARTOGRAPHY_TABLE'
  | 'EGG_INCUBATOR'
  | 'VALENTINE_WORKBENCH'
  | 'EASTER_WORKBENCH'
  | 'FESTIVE_WORKBENCH'
  | 'SAMHAIN_WORKBENCH'
  | 'GLURCH_STATUE'
  | 'GHORM_STATUE'
  | 'MALUGAZ_STATUE';

export type StationRequirement = 'NONE' | CraftingStation;

export interface CraftRecipe {
  id: string;
  resultId: ItemId;
  resultCount: number;
  station: StationRequirement;
  tab: 'ALL' | 'GEAR' | 'BUILD' | 'SMELT_COOK';
  workbenchPanel?: 'TOOLS' | 'CRAFTING' | 'BASE';
  workbenchOrder?: number;
  ingredients: Array<{ itemId: ItemId; count: number }>;
}

export enum CropType {
  HEART_BERRY = 'HEART_BERRY',
  GLOW_TULIP = 'GLOW_TULIP',
  BOMB_PEPPER = 'BOMB_PEPPER',
  CARROCK = 'CARROCK',
  PUFFUNGI = 'PUFFUNGI',
  PEWPAYA = 'PEWPAYA',
  PINEGRAPPLE = 'PINEGRAPPLE',
  BLOAT_OAT = 'BLOAT_OAT',
  GRUMPKIN = 'GRUMPKIN',
  SUNRICE = 'SUNRICE',
  LUNACORN = 'LUNACORN',
}

export interface CropInstance {
  tx: number;
  ty: number;
  type: CropType;
  progress: number; // 0 to 1
  stage: 0 | 1 | 2;
}

export interface ChestData {
  key: string; // `${tx},${ty}`
  slots: Array<InventorySlot | null>; // 18 slots
}

export type FurnaceStation = 'FURNACE' | 'SMELTER' | 'FURY_FORGE' | 'GLASS_SMELTER';

export interface FurnaceData {
  key: string; // `${tx},${ty}`
  station: FurnaceStation;
  input: InventorySlot | null;
  output: InventorySlot | null;
  progress: number; // elapsed seconds for current smelt
}

export interface ActiveFurnaceView extends FurnaceData {
  smeltDuration: number; // 0 when idle / invalid / output blocked
  expectedOutputId: ItemId | null;
}

export interface CookingPotData {
  key: string; // `${tx},${ty}`
  slot1: InventorySlot | null;
  slot2: InventorySlot | null;
  output: InventorySlot | null;
  progress: number; // elapsed seconds for current dish
}

export interface ActiveCookingPotView extends CookingPotData {
  cookDuration: number; // 0 when idle / invalid / output blocked
  expectedDish: CookedDishData | null;
  expectedOutputId: ItemId | null;
  blockedByOutput: boolean;
}

export interface SalvageStationData {
  key: string; // `${tx},${ty}`
  slots: Array<InventorySlot | null>; // 6 slots (3x2)
}

export interface ActiveSalvageStationView {
  key: string;
  slots: Array<InventorySlot | null>;
}

export interface PlayerState {
  x: number; // world tile float coords
  y: number;
  vx: number;
  vy: number;
  facingX: number;
  facingY: number;
  hp: number;
  maxHp: number;
  hunger: number; // 0..100
  maxHunger: number;
  invulnTimer: number;
  attackCooldown: number;
  swingTimer: number;
  swingAngle: number;
  selectedHotbar: number; // 0..9 (10 slots: keys 1-9, 0)
  inventory: Array<InventorySlot | null>; // 0..9 = hotbar, 10..39 = backpack (40 total)
  equipment: PlayerEquipment;
  equipmentMeta?: Partial<Record<EquipmentSlotKey, EquipItemMeta>>;
  pouches: [ItemId | null, ItemId | null, ItemId | null, ItemId | null];
  pouchInventories: [
    Array<InventorySlot | null>,
    Array<InventorySlot | null>,
    Array<InventorySlot | null>,
    Array<InventorySlot | null>,
  ];
  trashedItem?: InventorySlot | null;
  petState: PetState;
  souls: PlayerSouls;
  activeLoadout?: 0 | 1 | 2;
  loadouts?: [EquipmentLoadout, EquipmentLoadout, EquipmentLoadout];
  loadoutMeta?: [
    Partial<Record<LoadoutSlotKey, EquipItemMeta>>,
    Partial<Record<LoadoutSlotKey, EquipItemMeta>>,
    Partial<Record<LoadoutSlotKey, EquipItemMeta>>,
  ];
  skills: PlayerSkills;
  buffTimer: number;
  buffAttack: number;
  buffSpeed: number;
  buffDefense?: number;
  buffMeleePct?: number;
  buffRangePct?: number;
  spawnX?: number;
  spawnY?: number;
  offhandCooldown?: number;
  guardTimer?: number;
  unlockedWorkbenches?: CraftingStation[];
  discoveredRecipes?: string[];
  permanentHpBonus?: number;
  consumedGoldenLarvaMeat?: boolean;
}

export interface PlacedBomb {
  id: string;
  x: number;
  y: number;
  fuse: number;
  maxFuse: number;
  radius: number;
  damage: number;
  miningPower: number;
}

export interface EnemyEntity {
  id: string;
  type: EnemyType;
  name: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  maxHp: number;
  attack: number;
  speed: number;
  radius: number; // in tiles
  isBoss: boolean;
  isPassive?: boolean;
  aggroRange: number;
  attackTimer: number;
  specialTimer: number;
  hitFlash: number;
  patrolAngle: number;
  patrolTimer: number;
  bossId?: string;
  jumpZ?: number; // vertical leap offset in tiles
  jumpVel?: number;
  aiState?: 'IDLE' | 'CHASE' | 'WINDUP' | 'LEAP' | 'ORBIT' | 'DASH';
  stateTimer?: number;
  targetX?: number;
  targetY?: number;
  phase?: 1 | 2;
  enraged?: boolean;
  headingAngle?: number;
  orbitAngle?: number;
  homeX?: number;
  homeY?: number;
  enrageChain?: number;
  leapStartX?: number;
  leapStartY?: number;
  landFlashTimer?: number;
  isAggroed?: boolean;
  segmentHistory?: Array<{ x: number; y: number }>;
}

export interface ProjectileEntity {
  id: string;
  fromPlayer: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  damage: number;
  radius: number;
  life: number;
  color: string;
  leavesFire?: boolean;
  explosiveRadius?: number;
  appliesBurn?: boolean;
  appliesSlow?: boolean;
}

export interface DroppedItem {
  id: string;
  itemId: ItemId;
  count: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  bobPhase: number;
  pickupDelay: number;
  dishData?: CookedDishData;
  durability?: number;
  maxDurability?: number;
  reinforced?: boolean;
  debugItem?: boolean;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
}

export interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

export interface TileDamage {
  tx: number;
  ty: number;
  damage: number;
  maxHp: number;
  lastHit: number;
}

export interface MapPin {
  id: string;
  tx: number;
  ty: number;
  color: string;
  label?: string;
}

export interface LegacyWorldBuffers {
  tiles: Uint8Array;
  baseFloors: Uint8Array; // underlying floor when wall/structure is broken
  explored: Uint8Array; // 0 = unexplored, 1 = explored
}

export interface WorldData {
  width: number;
  height: number;
  seed: number;
  crops: Record<string, CropInstance>;
  chests: Record<string, ChestData>;
  furnaces?: Record<string, FurnaceData>;
  cookingPots?: Record<string, CookingPotData>;
  salvageStations?: Record<string, SalvageStationData>;
  defeatedBosses: string[];
  pins?: MapPin[];
  placedTileKeys?: string[];
  skylights?: string[];
  activatedStatues?: {
    glurch: boolean;
    ghorm: boolean;
    malugaz: boolean;
  };
  coreAwakened?: boolean;
  greatWallOpened?: boolean;
  scannedBosses?: {
    ghorm: boolean;
    malugaz: boolean;
  };
  cloakedMerchantUnlocked?: boolean;
  beardedMerchantPos?: { x: number; y: number };
  cloakedMerchantPos?: { x: number; y: number };
  bossSigils?: {
    glurch: { tx: number; ty: number };
    ghorm: { tx: number; ty: number };
    malugaz: { tx: number; ty: number };
  };
  ghormOrbitAngle?: number;
  floorFires?: Record<string, number>;
}

export type LegacyWorldData = WorldData & LegacyWorldBuffers;

export interface HudSnapshot {
  hp: number;
  maxHp: number;
  hunger: number;
  maxHunger: number;
  totalSkillPoints: number;
  skills: PlayerSkills;
  biomeName: string;
  playerTileX: number;
  playerTileY: number;
  worldWidth?: number;
  worldHeight?: number;
  worldMinX?: number;
  worldMinY?: number;
  worldMaxX?: number;
  worldMaxY?: number;
  dynamicWorldBounds?: boolean;
  selectedHotbar: number;
  hotbar: Array<InventorySlot | null>;
  inventory: Array<InventorySlot | null>;
  equipment: PlayerState['equipment'];
  equipmentMeta?: Partial<Record<EquipmentSlotKey, EquipItemMeta>>;
  pouches: PlayerState['pouches'];
  pouchInventories: PlayerState['pouchInventories'];
  trashedItem: InventorySlot | null;
  petState: PetState;
  souls: PlayerSouls;
  ancientCoins: number;
  activeLoadout: 0 | 1 | 2;
  computedStats: {
    attack: number;
    meleeDamage: number;
    rangeDamage: number;
    defense: number;
    miningPower: number;
    miningDamage: number;
    miningSpeedPct: number;
    moveSpeedPct: number;
    critChancePct: number;
    critDamagePct: number;
    dodgeChancePct: number;
    meleeSpeedPct: number;
    rangeSpeedPct: number;
    bossDamagePct: number;
    thornsDamage: number;
    lifeRegenPerSec: number;
  };
  nearbyStations: CraftingStation[];
  unlockedWorkbenches: CraftingStation[];
  nearbyChestItemCounts?: Partial<Record<ItemId, number>>;
  nearbyChestCount?: number;
  tableSawPowered?: boolean;
  activeFurnace?: ActiveFurnaceView | null;
  activeCookingPot?: ActiveCookingPotView | null;
  activeSalvageStation?: ActiveSalvageStationView | null;
  discoveredRecipes?: string[];
  activeBoss: {
    name: string;
    hp: number;
    maxHp: number;
  } | null;
  bannerText: string | null;
  defeatedBosses: string[];
  activatedStatues?: {
    glurch: boolean;
    ghorm: boolean;
    malugaz: boolean;
  };
  coreAwakened?: boolean;
  greatWallOpened?: boolean;
  scannedBosses?: {
    ghorm: boolean;
    malugaz: boolean;
  };
  cloakedMerchantUnlocked?: boolean;
  buffRemaining: number;
  activeBuffSummary?: string | null;
  torchFocus: boolean;
  offhandCooldown: number;
  guardActive: boolean;
}

export interface MerchantOffer {
  id: string;
  itemId: ItemId;
  count: number;
  costItemId: ItemId;
  costCount: number;
}
