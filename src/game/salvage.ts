import { ITEMS, RECIPES } from './items';
import {
  CraftRecipe,
  EquipItemMeta,
  EquipSlotType,
  InventorySlot,
  ItemCategory,
  ItemId,
} from './types';

export interface ItemDurabilityState {
  baseMax: number;
  current: number;
  max: number;
  reinforced: boolean;
  bonusActive: boolean;
  isBroken: boolean;
}

export interface SalvageMaterialYield {
  itemId: ItemId;
  minCount: number;
  maxCount: number;
  expectedCount: number;
}

export interface SalvagePreview {
  eligible: boolean;
  reason?: string;
  tier: number;
  itemLevel: number;
  durabilityRate: number; // 0.30..0.49
  scrapParts: number; // fixed by tier/level, NOT scaled by remaining durability
  materials: SalvageMaterialYield[];
}

export interface RepairCostInfo {
  eligible: boolean;
  reason?: string;
  scrapCost: number;
  fullScrapCost: number;
  discountPct: number;
  currentDurability: number;
  baseMaxDurability: number;
}

export interface ReinforceCostInfo {
  eligible: boolean;
  reason?: string;
  materials: Array<{ itemId: ItemId; count: number }>;
  repairScrapCost: number;
  discountPct: number;
  targetMaxDurability: number;
}

export type SalvageActionMode = 'NONE' | 'REPAIR' | 'REINFORCE';

// True unique unbreakable legendary items if added in the future
const LEGENDARY_UNBREAKABLE_IDS = new Set<ItemId>([]);

const NON_SALVAGEABLE_IDS = new Set<ItemId>([
  'scrap_part',
  'mechanical_part',
  'ancient_coin',
  'love_letter',
  'brown_easter_egg',
  'rose_easter_egg',
  'gray_easter_egg',
  'green_easter_egg',
  'cookies_and_milk',
  'pumpkin_coin',
  'glurch_eye',
  'ghorm_horn',
  'stolen_crystal_heart',
  'jumbo_slime_summon_idol',
  'ghorm_summon_idol',
  'corrupted_shaman_skull',
  'ghorm_scanner',
  'malugaz_scanner',
  'slime_oil',
  'mysterious_idol',
  'glurch_figurine',
  'glurch_chest_item',
  'ghorm_chest_item',
  'malugaz_chest_item',
  'crystal_skull_shard',
  'larva_meat',
  'golden_larva_meat',
  'bedrock' as ItemId,
]);

const BASE_HANDLE_MATERIALS = new Set<ItemId>([
  'wood',
  'plank',
  'coral_wood',
  'coral_plank',
  'gleam_wood',
  'gleam_plank',
  'fiber',
]);

const TIER_FULL_REPAIR_SCRAP: Record<number, number> = {
  1: 2,
  2: 3,
  3: 4,
  4: 6,
  5: 8,
  6: 10,
  7: 12,
  8: 15,
};

const TIER_FALLBACK_REINFORCE_MAT: Record<number, { itemId: ItemId; count: number }> = {
  1: { itemId: 'wood', count: 3 },
  2: { itemId: 'copper_ingot', count: 2 },
  3: { itemId: 'tin_ingot', count: 2 },
  4: { itemId: 'iron_ingot', count: 3 },
  5: { itemId: 'scarlet_ingot', count: 3 },
  6: { itemId: 'octarine_ingot', count: 3 },
  7: { itemId: 'galaxite_ingot', count: 4 },
  8: { itemId: 'solarite_ingot', count: 4 },
};

const TIER_FALLBACK_SALVAGE_MAT: Record<number, { itemId: ItemId; count: number }> = {
  1: { itemId: 'wood', count: 4 },
  2: { itemId: 'copper_ingot', count: 4 },
  3: { itemId: 'tin_ingot', count: 4 },
  4: { itemId: 'iron_ingot', count: 5 },
  5: { itemId: 'scarlet_ingot', count: 5 },
  6: { itemId: 'octarine_ingot', count: 6 },
  7: { itemId: 'galaxite_ingot', count: 6 },
  8: { itemId: 'solarite_ingot', count: 7 },
};

export function isItemLegendary(id: ItemId): boolean {
  return LEGENDARY_UNBREAKABLE_IDS.has(id);
}

export function getItemTierAndLevel(id: ItemId): { tier: number; itemLevel: number } {
  if (
    id.startsWith('solarite_') ||
    id.startsWith('pandorium_') ||
    id.startsWith('relucite_') ||
    id === 'pearl_lantern' ||
    id.startsWith('large_')
  ) {
    return { tier: 8, itemLevel: 15 };
  }
  if (id.startsWith('galaxite_') || id === 'speeder_go_kart') {
    return { tier: 7, itemLevel: 12 };
  }
  if (
    id.startsWith('octarine_') ||
    id === 'orb_lantern' ||
    id === 'speeder'
  ) {
    return { tier: 6, itemLevel: 10 };
  }
  if (
    id.startsWith('scarlet_') ||
    id === 'primitive_go_kart' ||
    id.startsWith('sky_') ||
    id === 'battle_axe' ||
    id === 'fireball_staff' ||
    id === 'hand_mortar' ||
    id === 'skull_ring' ||
    id === 'skull_necklace' ||
    id === 'hourglass_ring' ||
    id === 'rift_lens'
  ) {
    return { tier: 5, itemLevel: 8 };
  }
  if (
    id.startsWith('iron_') ||
    id === 'large_watering_can' ||
    id === 'roofing_gadget' ||
    id === 'boat' ||
    id.startsWith('larva_') ||
    id === 'ghorm_stomach_bag' ||
    id === 'musket' ||
    id === 'arcane_staff' ||
    id === 'hand_drill' ||
    id === 'cooking_pot_lid'
  ) {
    return { tier: 4, itemLevel: 6 };
  }
  if (
    id.startsWith('tin_') ||
    id.startsWith('bronze_') ||
    id === 'gold_ring' ||
    id === 'gem_necklace' ||
    id === 'speed_ring' ||
    id === 'tulip_ring' ||
    id === 'swift_feather' ||
    id === 'melted_crystal_ring' ||
    id === 'wiggly_rosary_necklace' ||
    id === 'crescent_ring'
  ) {
    return { tier: 3, itemLevel: 4 };
  }
  if (
    id.startsWith('copper_') ||
    id === 'slingshot' ||
    id === 'rain_coat' ||
    id === 'rain_boots' ||
    id === 'farmer_hat' ||
    id === 'explorer_bag' ||
    id === 'watering_can' ||
    id === 'bug_net' ||
    id === 'slimy_wand' ||
    id === 'rusty_dagger'
  ) {
    return { tier: 2, itemLevel: 3 };
  }
  if (id.startsWith('wood_') || id === 'stone_ring') {
    return { tier: 1, itemLevel: 2 };
  }

  const def = ITEMS[id];
  if (def?.miningPower) {
    const t = Math.max(1, Math.min(8, def.miningPower));
    return { tier: t, itemLevel: t * 2 };
  }
  if (def?.attackDamage) {
    const atk = def.attackDamage;
    const t =
      atk >= 120 ? 8 : atk >= 80 ? 7 : atk >= 60 ? 6 : atk >= 44 ? 5 : atk >= 28 ? 4 : atk >= 20 ? 3 : atk >= 14 ? 2 : 1;
    return { tier: t, itemLevel: t * 2 };
  }
  if (def?.defense) {
    const d = def.defense;
    const t = d >= 25 ? 8 : d >= 20 ? 7 : d >= 15 ? 6 : d >= 11 ? 5 : d >= 7 ? 4 : d >= 5 ? 3 : d >= 3 ? 2 : 1;
    return { tier: t, itemLevel: t * 2 };
  }

  const recipe = findPrimaryRecipe(id);
  if (recipe) {
    let bestTier = 1;
    for (const ing of recipe.ingredients) {
      if (ing.itemId === 'solarite_ingot' || ing.itemId === 'pandorium_ingot') bestTier = Math.max(bestTier, 8);
      else if (ing.itemId === 'galaxite_ingot') bestTier = Math.max(bestTier, 7);
      else if (ing.itemId === 'octarine_ingot') bestTier = Math.max(bestTier, 6);
      else if (ing.itemId === 'scarlet_ingot') bestTier = Math.max(bestTier, 5);
      else if (ing.itemId === 'iron_ingot') bestTier = Math.max(bestTier, 4);
      else if (ing.itemId === 'tin_ingot' || ing.itemId === 'gold_ingot') bestTier = Math.max(bestTier, 3);
      else if (ing.itemId === 'copper_ingot') bestTier = Math.max(bestTier, 2);
    }
    return { tier: bestTier, itemLevel: bestTier === 1 ? 1 : bestTier * 2 };
  }

  return { tier: 1, itemLevel: 1 };
}

export function getItemBaseMaxDurability(id: ItemId): number | null {
  if (isItemLegendary(id)) return null;
  const def = ITEMS[id];
  if (!def) return null;

  // Explicitly exclude non-durability equip slots & passive offhand
  if (
    def.equipSlot === EquipSlotType.NECKLACE ||
    def.equipSlot === EquipSlotType.RING ||
    def.equipSlot === EquipSlotType.LANTERN ||
    def.equipSlot === EquipSlotType.BAG ||
    def.equipSlot === EquipSlotType.PET ||
    def.equipSlot === EquipSlotType.POUCH
  ) {
    return null;
  }
  if (def.equipSlot === EquipSlotType.OFFHAND) {
    if (id === 'wood_shield') return 150;
    if (id === 'cooking_pot_lid') return 220;
    if (id === 'iron_shield') return 280;
    if (id === 'scarlet_shield') return 360;
    if (id === 'octarine_shield') return 450;
    // swift_feather, rift_lens, and non-shield passive offhands have no durability
    return null;
  }

  // Armor (HEAD / BODY / PANTS)
  if (
    def.equipSlot === EquipSlotType.HEAD ||
    def.equipSlot === EquipSlotType.BODY ||
    def.equipSlot === EquipSlotType.PANTS
  ) {
    const { tier } = getItemTierAndLevel(id);
    const byTier: Record<number, number> = {
      1: 100,
      2: 140,
      3: 190,
      4: 250,
      5: 320,
      6: 390,
      7: 460,
      8: 540,
    };
    return byTier[tier] ?? 150;
  }

  // Pickaxes (Core Keeper Wiki values: wood 200, copper 400, tin 550, iron+ 800)
  if (def.miningPower && def.miningPower > 0) {
    if (id === 'wood_pickaxe') return 200;
    if (id === 'copper_pickaxe') return 400;
    if (id === 'tin_pickaxe') return 550;
    return 800;
  }

  // Active tools (Shovel, Hoe, Fishing Rod, Trowel, Watering Can, Bug Net, Roofing Gadget)
  if (
    def.isShovel ||
    def.isHoe ||
    def.isGardenTrowel ||
    def.isFishingRod ||
    def.isWateringCan ||
    def.isBugNet ||
    def.isRoofingGadget
  ) {
    const { tier } = getItemTierAndLevel(id);
    const byTier: Record<number, number> = {
      1: 180,
      2: 300,
      3: 450,
      4: 600,
      5: 750,
      6: 750,
      7: 750,
      8: 750,
    };
    return byTier[tier] ?? 300;
  }

  // Weapons (excluding consumables/bombs)
  if (def.category === ItemCategory.WEAPON && !def.bombDamage) {
    if (id === 'wood_sword' || id === 'wood_bow') return 88;
    if (id === 'slingshot') return 160;
    const { tier } = getItemTierAndLevel(id);
    const byTier: Record<number, number> = {
      1: 88,
      2: 250,
      3: 300,
      4: 350,
      5: 420,
      6: 500,
      7: 580,
      8: 650,
    };
    return byTier[tier] ?? 250;
  }

  return null;
}

export function getSlotDurabilityState(
  itemId: ItemId,
  meta?: EquipItemMeta | InventorySlot | null
): ItemDurabilityState | null {
  const baseMax = getItemBaseMaxDurability(itemId);
  if (baseMax === null) return null;

  const rawCur = meta?.durability;
  const current =
    rawCur === undefined || !Number.isFinite(rawCur)
      ? baseMax
      : Math.max(0, Math.min(baseMax * 2, Math.round(rawCur)));

  const bonusActive = current > baseMax && Boolean(meta?.reinforced ?? true);
  const max = bonusActive ? baseMax * 2 : baseMax;

  return {
    baseMax,
    current,
    max,
    reinforced: bonusActive,
    bonusActive,
    isBroken: current <= 0,
  };
}

export function createSlotWithDurability(
  itemId: ItemId,
  count = 1,
  meta?: EquipItemMeta
): InventorySlot {
  const baseMax = getItemBaseMaxDurability(itemId);
  if (baseMax === null) {
    return {
      itemId,
      count,
      ...(meta?.debugItem ? { debugItem: true } : {}),
    };
  }
  const state = getSlotDurabilityState(itemId, meta);
  return {
    itemId,
    count,
    durability: state!.current,
    maxDurability: state!.max,
    ...(state!.reinforced ? { reinforced: true } : {}),
    ...(meta?.upgradeLevel ? { upgradeLevel: meta.upgradeLevel } : {}),
    ...(meta?.debugItem ? { debugItem: true } : {}),
  };
}

export function extractEquipMeta(slot: InventorySlot | null | undefined): EquipItemMeta | undefined {
  if (!slot) return undefined;
  const state = getSlotDurabilityState(slot.itemId, slot);
  if (!state && !slot.upgradeLevel && !slot.debugItem) return undefined;
  return {
    ...(state
      ? {
          durability: state.current,
          maxDurability: state.max,
          ...(state.reinforced ? { reinforced: true } : {}),
        }
      : {}),
    ...(slot.upgradeLevel ? { upgradeLevel: slot.upgradeLevel } : {}),
    ...(slot.debugItem ? { debugItem: true } : {}),
  };
}

export function applyDurabilityLoss<T extends EquipItemMeta>(
  target: T,
  itemId: ItemId,
  loss: number
): { next: T; brokeNow: boolean; reinforceEndedNow: boolean } {
  const state = getSlotDurabilityState(itemId, target);
  if (!state || loss <= 0) {
    return { next: target, brokeNow: false, reinforceEndedNow: false };
  }
  const nextCur = Math.max(0, state.current - Math.round(loss));
  const nextBonusActive = nextCur > state.baseMax && state.reinforced;
  const nextMax = nextBonusActive ? state.baseMax * 2 : state.baseMax;
  const updated: T = {
    ...target,
    durability: nextCur,
    maxDurability: nextMax,
  };
  if (nextBonusActive) {
    updated.reinforced = true;
  } else {
    delete updated.reinforced;
  }
  return {
    next: updated,
    brokeNow: state.current > 0 && nextCur === 0,
    reinforceEndedNow: state.bonusActive && !nextBonusActive,
  };
}

function boostIntStat(val: number | undefined, bonusActive: boolean): number {
  if (!val) return 0;
  if (!bonusActive) return val;
  return val + Math.max(1, Math.round(val * 0.15));
}

function boostFloatStat(val: number | undefined, bonusActive: boolean): number {
  if (!val) return 0;
  if (!bonusActive) return val;
  return Number((val * 1.15).toFixed(4));
}

export function getEffectiveItemStats(
  itemId: ItemId,
  meta?: EquipItemMeta | InventorySlot | null
) {
  const def = ITEMS[itemId];
  const dur = getSlotDurabilityState(itemId, meta);
  const broken = Boolean(dur?.isBroken);
  const bonusActive = Boolean(dur?.bonusActive);

  if (broken) {
    return {
      broken: true,
      bonusActive: false,
      miningPower: 0,
      miningDamageMult: 1,
      miningSpeed: 1,
      attackDamage: 0,
      defense: 0,
      bonusMaxHp: 0,
      bonusAttack: 0,
      bonusSpeed: 0,
      bonusMiningSpeed: 0,
      bonusCritChancePct: 0,
      bonusCritDamagePct: 0,
      bonusDodgePct: 0,
      slimeSlowResistPct: 0,
      fishingPower: 0,
    };
  }

  return {
    broken: false,
    bonusActive,
    miningPower: def.miningPower ?? 0,
    miningDamageMult: bonusActive ? 1.15 : 1,
    miningSpeed: def.miningSpeed ?? 1,
    attackDamage: boostIntStat(def.attackDamage, bonusActive),
    defense: boostIntStat(def.defense, bonusActive),
    bonusMaxHp: boostIntStat(def.bonusMaxHp, bonusActive),
    bonusAttack: boostIntStat(def.bonusAttack, bonusActive),
    bonusSpeed: boostFloatStat(def.bonusSpeed, bonusActive),
    bonusMiningSpeed: boostFloatStat(def.bonusMiningSpeed, bonusActive),
    bonusCritChancePct: boostIntStat(def.bonusCritChancePct, bonusActive),
    bonusCritDamagePct: boostIntStat(def.bonusCritDamagePct, bonusActive),
    bonusDodgePct: boostIntStat(def.bonusDodgePct, bonusActive),
    slimeSlowResistPct: boostIntStat(def.slimeSlowResistPct, bonusActive),
    fishingPower: boostIntStat(def.fishingPower, bonusActive),
  };
}

export function findPrimaryRecipe(id: ItemId): CraftRecipe | null {
  return RECIPES.find((r) => r.resultId === id && r.station !== 'SALVAGE_STATION') ?? null;
}

export function canSalvageItem(id: ItemId): { ok: boolean; reason?: string } {
  const def = ITEMS[id];
  if (!def) return { ok: false, reason: '不明なアイテムです' };
  if (isItemLegendary(id)) {
    return { ok: false, reason: '伝説の装備は分解できません' };
  }
  if (NON_SALVAGEABLE_IDS.has(id)) {
    return { ok: false, reason: 'このアイテムは分解できません' };
  }
  if (def.equipSlot === EquipSlotType.PET) {
    return { ok: false, reason: 'ペットは分解できません' };
  }
  if (
    def.category === ItemCategory.MATERIAL ||
    def.category === ItemCategory.ORE ||
    def.category === ItemCategory.FOOD ||
    def.category === ItemCategory.POTION ||
    def.category === ItemCategory.SEED ||
    def.isKey ||
    def.isFish ||
    def.isCritter ||
    def.isLure ||
    def.bombDamage
  ) {
    return { ok: false, reason: '素材・消耗品・鍵等は分解できません' };
  }

  if (
    def.category === ItemCategory.TOOL ||
    def.category === ItemCategory.WEAPON ||
    def.category === ItemCategory.ARMOR
  ) {
    return { ok: true };
  }

  const recipe = findPrimaryRecipe(id);
  if (recipe && recipe.ingredients.length > 0) {
    return { ok: true };
  }

  return { ok: false, reason: '分解に対応していないアイテムです' };
}

export function getSalvagePreview(slot: InventorySlot | null | undefined): SalvagePreview {
  if (!slot || slot.count <= 0) {
    return {
      eligible: false,
      reason: 'スロットは空です',
      tier: 1,
      itemLevel: 1,
      durabilityRate: 0.49,
      scrapParts: 0,
      materials: [],
    };
  }
  const check = canSalvageItem(slot.itemId);
  const { tier, itemLevel } = getItemTierAndLevel(slot.itemId);
  if (!check.ok) {
    return {
      eligible: false,
      reason: check.reason,
      tier,
      itemLevel,
      durabilityRate: 0,
      scrapParts: 0,
      materials: [],
    };
  }

  const dur = getSlotDurabilityState(slot.itemId, slot);
  // Core Keeper Salvage rate: 30% at 0 durability -> 49% at normal max durability (or items without durability)
  const durabilityRatio = dur ? Math.min(1, Math.max(0, dur.current / dur.baseMax)) : 1;
  const durabilityRate = 0.3 + 0.19 * durabilityRatio;

  // Scrap Parts returned is fixed per item tier/level and does NOT scale with remaining durability
  const scrapPerItem = tier <= 2 ? 1 : tier <= 4 ? 2 : tier <= 6 ? 3 : 4;
  const scrapParts = scrapPerItem * slot.count;

  const recipe = findPrimaryRecipe(slot.itemId);
  const materials: SalvageMaterialYield[] = [];

  if (recipe && recipe.ingredients.length > 0) {
    const outCount = Math.max(1, recipe.resultCount);
    for (const ing of recipe.ingredients) {
      const expected = (ing.count / outCount) * durabilityRate * slot.count;
      materials.push({
        itemId: ing.itemId,
        minCount: Math.floor(expected),
        maxCount: Math.ceil(expected),
        expectedCount: expected,
      });
    }
  } else {
    const fb = TIER_FALLBACK_SALVAGE_MAT[tier] ?? TIER_FALLBACK_SALVAGE_MAT[1];
    const expected = fb.count * durabilityRate * slot.count;
    materials.push({
      itemId: fb.itemId,
      minCount: Math.floor(expected),
      maxCount: Math.ceil(expected),
      expectedCount: expected,
    });
  }

  return {
    eligible: true,
    tier,
    itemLevel,
    durabilityRate,
    scrapParts,
    materials,
  };
}

export function rollSalvageYield(slot: InventorySlot): {
  scrapParts: number;
  materials: Array<{ itemId: ItemId; count: number }>;
} {
  const preview = getSalvagePreview(slot);
  if (!preview.eligible) {
    return { scrapParts: 0, materials: [] };
  }
  const rolledMaterials: Array<{ itemId: ItemId; count: number }> = [];
  for (const mat of preview.materials) {
    const base = Math.floor(mat.expectedCount);
    const frac = mat.expectedCount - base;
    const count = base + (Math.random() < frac ? 1 : 0);
    if (count > 0) {
      rolledMaterials.push({ itemId: mat.itemId, count });
    }
  }
  return {
    scrapParts: preview.scrapParts,
    materials: rolledMaterials,
  };
}

export function getRepairEligibilityAndCost(
  itemId: ItemId,
  meta?: EquipItemMeta | InventorySlot | null,
  blacksmithRank = 0
): RepairCostInfo {
  const dur = getSlotDurabilityState(itemId, meta);
  if (!dur) {
    return {
      eligible: false,
      reason: '耐久値がないため修理不要です',
      scrapCost: 0,
      fullScrapCost: 0,
      discountPct: 0,
      currentDurability: 0,
      baseMaxDurability: 0,
    };
  }

  const { tier } = getItemTierAndLevel(itemId);
  const clampedRank = Math.max(0, Math.min(5, blacksmithRank));
  const discountPct = clampedRank * 5;
  const rawFullCost = TIER_FULL_REPAIR_SCRAP[tier] ?? 4;
  const fullScrapCost = Math.max(1, Math.round(rawFullCost * (1 - discountPct / 100)));

  if (dur.current >= dur.baseMax) {
    return {
      eligible: false,
      reason: dur.bonusActive
        ? '強化ボーナス中のため修理は不要です'
        : '耐久値はすでに最大です',
      scrapCost: 0,
      fullScrapCost,
      discountPct,
      currentDurability: dur.current,
      baseMaxDurability: dur.baseMax,
    };
  }

  const missingRatio = (dur.baseMax - dur.current) / dur.baseMax;
  const scrapCost = Math.max(1, Math.ceil(fullScrapCost * missingRatio));

  return {
    eligible: true,
    scrapCost,
    fullScrapCost,
    discountPct,
    currentDurability: dur.current,
    baseMaxDurability: dur.baseMax,
  };
}

export function getReinforceEligibilityAndCost(
  itemId: ItemId,
  meta?: EquipItemMeta | InventorySlot | null,
  blacksmithRank = 0
): ReinforceCostInfo {
  const def = ITEMS[itemId];
  if (!def) {
    return {
      eligible: false,
      reason: '不明なアイテムです',
      materials: [],
      repairScrapCost: 0,
      discountPct: 0,
      targetMaxDurability: 0,
    };
  }
  if (isItemLegendary(itemId)) {
    return {
      eligible: false,
      reason: '伝説の装備は強化できません',
      materials: [],
      repairScrapCost: 0,
      discountPct: 0,
      targetMaxDurability: 0,
    };
  }
  if (
    def.equipSlot === EquipSlotType.NECKLACE ||
    def.equipSlot === EquipSlotType.RING ||
    def.equipSlot === EquipSlotType.LANTERN ||
    def.equipSlot === EquipSlotType.BAG ||
    def.equipSlot === EquipSlotType.PET ||
    def.equipSlot === EquipSlotType.POUCH ||
    (def.equipSlot === EquipSlotType.OFFHAND && (itemId === 'swift_feather' || itemId === 'rift_lens'))
  ) {
    return {
      eligible: false,
      reason: 'アクセサリー・パッシブ左手装備・ランタン・バッグ等は強化できません',
      materials: [],
      repairScrapCost: 0,
      discountPct: 0,
      targetMaxDurability: 0,
    };
  }

  const dur = getSlotDurabilityState(itemId, meta);
  if (!dur) {
    return {
      eligible: false,
      reason: '耐久値を持たないアイテムは強化できません',
      materials: [],
      repairScrapCost: 0,
      discountPct: 0,
      targetMaxDurability: 0,
    };
  }

  const targetMaxDurability = dur.baseMax * 2;
  if (dur.current > dur.baseMax) {
    return {
      eligible: false,
      reason: 'すでに強化状態です（耐久値が元の最大値以下の時に再強化可能）',
      materials: [],
      repairScrapCost: 0,
      discountPct: 0,
      targetMaxDurability,
    };
  }

  const clampedRank = Math.max(0, Math.min(5, blacksmithRank));
  const discountPct = clampedRank * 5;
  const discountMult = 1 - discountPct / 100;

  const recipe = findPrimaryRecipe(itemId);
  const materials: Array<{ itemId: ItemId; count: number }> = [];

  if (recipe && recipe.ingredients.length > 0) {
    const nonHandle = recipe.ingredients.filter((ing) => !BASE_HANDLE_MATERIALS.has(ing.itemId));
    const chosen = nonHandle.length > 0 ? nonHandle : recipe.ingredients;
    const outCount = Math.max(1, recipe.resultCount);
    for (const ing of chosen) {
      const scaled = Math.max(1, Math.ceil((ing.count / outCount) * 0.5 * discountMult));
      materials.push({ itemId: ing.itemId, count: scaled });
    }
  } else {
    const { tier } = getItemTierAndLevel(itemId);
    const fb = TIER_FALLBACK_REINFORCE_MAT[tier] ?? TIER_FALLBACK_REINFORCE_MAT[1];
    materials.push({
      itemId: fb.itemId,
      count: Math.max(1, Math.ceil(fb.count * discountMult)),
    });
  }

  const repairInfo = getRepairEligibilityAndCost(itemId, meta, blacksmithRank);
  const repairScrapCost = repairInfo.eligible ? repairInfo.scrapCost : 0;

  return {
    eligible: true,
    materials,
    repairScrapCost,
    discountPct,
    targetMaxDurability,
  };
}
