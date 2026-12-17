import {
  ItemCategory,
  ItemDef,
  ItemId,
  PetSkillId,
  PetState,
  PlayerSouls,
  PouchCategory,
  SoulId,
} from './types';

export const RESET_ANCIENT_COIN_COST = 200;

export const MAX_PET_LEVEL = 10;
export const PET_SKILL_MAX_RANK = 3;

export const PET_SKILL_IDS: PetSkillId[] = [
  'pet_attack',
  'pet_crit_chance',
  'pet_crit_damage',
  'pet_defense',
  'pet_hp',
  'pet_speed',
  'pet_mining',
  'pet_dodge',
  'pet_boss',
];

export interface PetSkillDef {
  id: PetSkillId;
  name: string;
  shortDesc: string;
  effectText: (rank: number) => string;
}

export const PET_SKILL_DEFS: Record<PetSkillId, PetSkillDef> = {
  pet_attack: {
    id: 'pet_attack',
    name: '闘争本能',
    shortDesc: '主人の近接・遠距離攻撃力を強化する',
    effectText: (r) => `与ダメージ +${r * 4}%`,
  },
  pet_crit_chance: {
    id: 'pet_crit_chance',
    name: '鋭い眼光',
    shortDesc: 'クリティカル発生確率を高める',
    effectText: (r) => `クリティカル率 +${r * 3}%`,
  },
  pet_crit_damage: {
    id: 'pet_crit_damage',
    name: '急所狙い',
    shortDesc: 'クリティカル時のダメージ倍率を上昇させる',
    effectText: (r) => `クリティカル倍率 +${r * 12}%`,
  },
  pet_defense: {
    id: 'pet_defense',
    name: '守護の殻',
    shortDesc: '主人の防御力を底上げする',
    effectText: (r) => `防御力 +${r * 3}`,
  },
  pet_hp: {
    id: 'pet_hp',
    name: '生命の絆',
    shortDesc: '主人の最大体力を引き上げる',
    effectText: (r) => `最大体力 +${r * 12}`,
  },
  pet_speed: {
    id: 'pet_speed',
    name: '軽やかな歩調',
    shortDesc: '探検時の移動速度を高める',
    effectText: (r) => `移動速度 +${r * 3}%`,
  },
  pet_mining: {
    id: 'pet_mining',
    name: '採掘サポート',
    shortDesc: '壁や鉱石の採掘速度を上げる',
    effectText: (r) => `採掘速度 +${r * 6}%`,
  },
  pet_dodge: {
    id: 'pet_dodge',
    name: '危険察知',
    shortDesc: '敵の攻撃を回避する確率を高める',
    effectText: (r) => `回避確率 +${r * 2}%`,
  },
  pet_boss: {
    id: 'pet_boss',
    name: '強敵への勇気',
    shortDesc: 'ボスエネミーへのダメージを増やす',
    effectText: (r) => `ボス与ダメージ +${r * 5}%`,
  },
};

export function getPetExpForNextLevel(level: number): number {
  if (level >= MAX_PET_LEVEL) return 0;
  return 40 + (level - 1) * 35;
}

export function getEarnedPetPointsForLevel(level: number): number {
  return Math.floor(Math.min(MAX_PET_LEVEL, Math.max(1, level)) / 2);
}

export function getSpentPetPoints(pet: PetState): number {
  let sum = 0;
  for (const id of PET_SKILL_IDS) {
    sum += pet.skills[id] ?? 0;
  }
  return sum;
}

export function createEmptyPetSkills(): Record<PetSkillId, number> {
  return {
    pet_attack: 0,
    pet_crit_chance: 0,
    pet_crit_damage: 0,
    pet_defense: 0,
    pet_hp: 0,
    pet_speed: 0,
    pet_mining: 0,
    pet_dodge: 0,
    pet_boss: 0,
  };
}

export function createDefaultPetState(
  name = 'ミニスライム',
  speciesName = 'スラライム（スライム系）'
): PetState {
  return {
    name,
    speciesName,
    level: 1,
    exp: 0,
    expToNext: getPetExpForNextLevel(1),
    points: 0,
    skills: createEmptyPetSkills(),
  };
}

export function normalizePetState(raw?: Partial<PetState> | null): PetState {
  const base = createDefaultPetState();
  if (!raw) return base;
  const level = Math.min(MAX_PET_LEVEL, Math.max(1, Math.floor(raw.level ?? 1)));
  const skills = createEmptyPetSkills();
  for (const id of PET_SKILL_IDS) {
    const val = raw.skills?.[id] ?? 0;
    skills[id] = Math.min(PET_SKILL_MAX_RANK, Math.max(0, Math.floor(val)));
  }
  const earned = getEarnedPetPointsForLevel(level);
  let spent = 0;
  for (const id of PET_SKILL_IDS) spent += skills[id];
  if (spent > earned) {
    for (const id of PET_SKILL_IDS) skills[id] = 0;
    spent = 0;
  }
  return {
    name: (raw.name || base.name).slice(0, 16),
    speciesName: raw.speciesName || base.speciesName,
    level,
    exp: level >= MAX_PET_LEVEL ? 0 : Math.max(0, Math.floor(raw.exp ?? 0)),
    expToNext: getPetExpForNextLevel(level),
    points: Math.max(0, earned - spent),
    skills,
  };
}

export function getPetBonuses(pet: PetState) {
  return {
    damagePct: (pet.skills.pet_attack ?? 0) * 4,
    critChancePct: (pet.skills.pet_crit_chance ?? 0) * 3,
    critDamagePct: (pet.skills.pet_crit_damage ?? 0) * 12,
    defense: (pet.skills.pet_defense ?? 0) * 3,
    maxHp: (pet.skills.pet_hp ?? 0) * 12,
    speedPct: (pet.skills.pet_speed ?? 0) * 3,
    miningSpeedPct: (pet.skills.pet_mining ?? 0) * 6,
    dodgePct: (pet.skills.pet_dodge ?? 0) * 2,
    bossDamagePct: (pet.skills.pet_boss ?? 0) * 5,
  };
}

// =========================================================================
// Titan Souls (Core Keeper 6 Titan Souls arranged in circular Soul Wheel)
// =========================================================================
export const SOUL_IDS: SoulId[] = [
  'azeos',
  'omoros',
  'ra_akar',
  'druidra',
  'crydra',
  'pydra',
];

export interface TitanSoulDef {
  id: SoulId;
  name: string;
  bossName: string;
  effectShort: string;
  description: string;
  wheelAngleDeg: number; // Clock positions matching Core Keeper Soul wheel (-90 = 12 o'clock)
  color: string;
  accentColor: string;
  bossImplementedInGame: boolean;
  effectImplementedInGame: boolean;
}

export const TITAN_SOULS: Record<SoulId, TitanSoulDef> = {
  azeos: {
    id: 'azeos',
    name: 'アゼオスの魂',
    bossName: '天空の巨鳥アゼオス',
    effectShort: '近接クリティカル時10%で雷撃発動',
    description: '近接攻撃でクリティカルが発生した際、10%の確率で落雷を呼び出す。',
    wheelAngleDeg: -90, // 12時 (Top: Yellow Bird)
    color: '#facc15',
    accentColor: '#fef08a',
    bossImplementedInGame: false,
    effectImplementedInGame: false,
  },
  omoros: {
    id: 'omoros',
    name: 'オモロスの魂',
    bossName: '海洋の巨獣オモロス',
    effectShort: '遠距離命中時3%で竜巻召喚',
    description: '遠距離攻撃が敵に命中した際、3%の確率で敵を巻き込む竜巻を発生させる。',
    wheelAngleDeg: 150, // 8時 (Bottom-Left: Pink Kraken)
    color: '#ec4899',
    accentColor: '#fbcfe8',
    bossImplementedInGame: false,
    effectImplementedInGame: false,
  },
  ra_akar: {
    id: 'ra_akar',
    name: 'ラ・アカールの魂',
    bossName: '砂の巨虫ラ・アカール',
    effectShort: '攻撃命中時5%で追尾魔弾発射',
    description: '攻撃命中時に5%の確率で付近の敵を追尾するエネルギー弾を放つ。',
    wheelAngleDeg: 30, // 4時 (Bottom-Right: Green Scarab)
    color: '#22c55e',
    accentColor: '#bbf7d0',
    bossImplementedInGame: false,
    effectImplementedInGame: false,
  },
  druidra: {
    id: 'druidra',
    name: 'ドルイドラの魂',
    bossName: '野生の巨竜ドルイドラ',
    effectShort: '最大体力 +10%',
    description: '有効化している間、プレイヤーの最大体力が10%上昇する。',
    wheelAngleDeg: 210, // 10時 (Top-Left: Pale/White)
    color: '#e2e8f0',
    accentColor: '#ffffff',
    bossImplementedInGame: false,
    effectImplementedInGame: true,
  },
  crydra: {
    id: 'crydra',
    name: 'クライドラの魂',
    bossName: '氷の巨竜クライドラ',
    effectShort: '防御力 +10%',
    description: '有効化している間、プレイヤーの防御力が10%上昇する。',
    wheelAngleDeg: -30, // 2時 (Top-Right: Blue)
    color: '#38bdf8',
    accentColor: '#bae6fd',
    bossImplementedInGame: false,
    effectImplementedInGame: true,
  },
  pydra: {
    id: 'pydra',
    name: 'ファイドラの魂',
    bossName: '炎の巨竜ファイドラ',
    effectShort: '与えるダメージ +10%',
    description: '有効化している間、プレイヤーが与えるすべてのダメージが10%増加する。',
    wheelAngleDeg: 90, // 6時 (Bottom: Red)
    color: '#ef4444',
    accentColor: '#fecaca',
    bossImplementedInGame: false,
    effectImplementedInGame: true,
  },
};

export function createDefaultSouls(): PlayerSouls {
  return {
    azeos: { unlocked: false, active: false },
    omoros: { unlocked: false, active: false },
    ra_akar: { unlocked: false, active: false },
    druidra: { unlocked: false, active: false },
    crydra: { unlocked: false, active: false },
    pydra: { unlocked: false, active: false },
  };
}

export function normalizeSouls(raw?: Partial<PlayerSouls> | null): PlayerSouls {
  const base = createDefaultSouls();
  if (!raw) return base;
  for (const id of SOUL_IDS) {
    const entry = raw[id];
    if (entry) {
      base[id] = {
        unlocked: Boolean(entry.unlocked),
        active: Boolean(entry.unlocked && entry.active),
      };
    }
  }
  return base;
}

// =========================================================================
// Pouch Categorization Helpers
// =========================================================================
export const POUCH_CATEGORY_LABELS: Record<PouchCategory, string> = {
  ORE_BLOCK: '鉱石・ブロック・素材',
  SEED_CROP: '種・作物',
  VALUABLE: '貴重品',
  POTION: 'ポーション・爆発物',
  FISH: '魚',
  CRITTER: '小動物・ムシ',
};

const ORE_BLOCK_PLACEABLE_IDS = new Set<ItemId>([
  'wood_wall',
  'stone_wall_item',
  'paintable_wall',
  'scarlet_wall',
  'coral_wall',
  'galaxite_wall',
  'gleam_wall',
  'glass_wall',
  'wood_floor',
  'wood_bridge',
  'stone_floor',
  'stone_bridge',
  'paintable_floor',
  'free_flooring',
  'scarlet_floor',
  'scarlet_bridge',
  'coral_floor',
  'coral_bridge',
  'galaxite_floor',
  'galaxite_bridge',
  'gleam_floor',
  'gleam_bridge',
  'glass_bridge',
  'wood_door',
  'stone_door',
  'scarlet_door',
  'coral_door',
  'galaxite_door',
  'gleam_door',
  'electrical_door',
  'wood_fence',
  'wood_fence_gate',
  'stone_fence',
  'stone_fence_gate',
  'wood_spike_trap',
  'tin_spike_trap',
  'galaxite_trap',
  'galaxite_turret',
  'crude_drill',
  'item_collector',
  'pressure_plate',
  'lamp',
  'planter_box',
  'stone_stool',
  'stone_table',
  'electrical_wire',
  'rail',
]);

const SEED_CROP_ITEM_IDS = new Set<ItemId>([
  'heart_berry',
  'glow_tulip',
  'bomb_pepper',
  'carrock',
  'puffungi',
  'pewpaya',
  'pinegrapple',
  'bloat_oat',
  'grumpkin',
  'sunrice',
  'lunacorn',
  'mushroom',
]);

const VALUABLE_EXTRA_IDS = new Set<ItemId>([
  'ancient_coin',
  'mechanical_part',
  'scrap_part',
  'strolly_poly_plate',
  'love_letter',
  'brown_easter_egg',
  'rose_easter_egg',
  'gray_easter_egg',
  'green_easter_egg',
  'cookies_and_milk',
  'pumpkin_coin',
]);

export function canItemFitPouchCategory(
  category: PouchCategory,
  itemDef: ItemDef,
  itemId: ItemId
): boolean {
  if (itemDef.equipSlot) return false;
  if (category === 'FISH') {
    return Boolean(itemDef.isFish);
  }
  if (category === 'CRITTER') {
    return Boolean(itemDef.isCritter);
  }
  if (category === 'ORE_BLOCK') {
    return (
      itemDef.category === ItemCategory.ORE ||
      itemDef.category === ItemCategory.MATERIAL ||
      ORE_BLOCK_PLACEABLE_IDS.has(itemId)
    );
  }
  if (category === 'SEED_CROP') {
    return itemDef.category === ItemCategory.SEED || SEED_CROP_ITEM_IDS.has(itemId);
  }
  if (category === 'VALUABLE') {
    return (
      itemDef.category === ItemCategory.RARE ||
      Boolean(itemDef.isKey) ||
      VALUABLE_EXTRA_IDS.has(itemId)
    );
  }
  if (category === 'POTION') {
    return itemDef.category === ItemCategory.POTION;
  }
  return false;
}
