import { getTalentRank, SkillEntry } from './skills';
import { CookedDishData, DishRarity, InventorySlot, ItemId } from './types';

// Core Keeper Wiki / game data: 10 seconds per dish
export const COOKING_DURATION_SEC = 10;

export type IngredientCategory = 'PLANT' | 'FISH';

export interface CookableIngredientSpec {
  id: ItemId;
  category: IngredientCategory;
  shortName: string;
  dishNoun: string;
  prefixAdj: string;
  bowlColor: string;
  mainColor: string;
  accentColor: string;
  healAmount: number;
  foodRestore: number;
  buffDuration: number;
  buffAttack?: number;
  buffDefense?: number;
  buffSpeed?: number;
  buffMeleePct?: number;
  buffRangePct?: number;
  isRareCatalyst?: boolean;
}

export const COOKABLE_INGREDIENTS: Partial<Record<ItemId, CookableIngredientSpec>> = {
  // Plants & Crops (12)
  heart_berry: {
    id: 'heart_berry',
    category: 'PLANT',
    shortName: 'ベリー',
    dishNoun: 'ベリープリン',
    prefixAdj: '甘酸っぱい',
    bowlColor: '#94a3b8',
    mainColor: '#ef4444',
    accentColor: '#fda4af',
    healAmount: 15,
    foodRestore: 18,
    buffDuration: 25,
    buffAttack: 4,
  },
  glow_tulip: {
    id: 'glow_tulip',
    category: 'PLANT',
    shortName: 'チューリップ',
    dishNoun: '発光スープ',
    prefixAdj: '発光',
    bowlColor: '#64748b',
    mainColor: '#38bdf8',
    accentColor: '#bae6fd',
    healAmount: 8,
    foodRestore: 10,
    buffDuration: 30,
    buffSpeed: 0.08,
  },
  bomb_pepper: {
    id: 'bomb_pepper',
    category: 'PLANT',
    shortName: 'ピーマン',
    dishNoun: 'ピーマンラップ',
    prefixAdj: 'スパイシー',
    bowlColor: '#78350f',
    mainColor: '#ef4444',
    accentColor: '#facc15',
    healAmount: 10,
    foodRestore: 14,
    buffDuration: 30,
    buffSpeed: 0.14,
  },
  carrock: {
    id: 'carrock',
    category: 'PLANT',
    shortName: 'キャロック',
    dishNoun: 'クランチーサラダ',
    prefixAdj: '歯ごたえのある',
    bowlColor: '#94a3b8',
    mainColor: '#22c55e',
    accentColor: '#f97316',
    healAmount: 14,
    foodRestore: 16,
    buffDuration: 35,
    buffDefense: 5,
  },
  puffungi: {
    id: 'puffungi',
    category: 'PLANT',
    shortName: 'カビキノコ',
    dishNoun: '胞子スープ',
    prefixAdj: 'ふわふわ',
    bowlColor: '#cbd5e1',
    mainColor: '#a855f7',
    accentColor: '#e9d5ff',
    healAmount: 16,
    foodRestore: 16,
    buffDuration: 30,
    buffDefense: 4,
  },
  pewpaya: {
    id: 'pewpaya',
    category: 'PLANT',
    shortName: 'ピュパイヤ',
    dishNoun: 'トロピカルスムージー',
    prefixAdj: '南国風の',
    bowlColor: '#e2e8f0',
    mainColor: '#fb7185',
    accentColor: '#fef08a',
    healAmount: 20,
    foodRestore: 22,
    buffDuration: 35,
    buffRangePct: 0.14,
  },
  pinegrapple: {
    id: 'pinegrapple',
    category: 'PLANT',
    shortName: 'パイグラップル',
    dishNoun: 'パイングリル',
    prefixAdj: 'ジューシーな',
    bowlColor: '#78350f',
    mainColor: '#facc15',
    accentColor: '#fb923c',
    healAmount: 22,
    foodRestore: 22,
    buffDuration: 35,
    buffMeleePct: 0.14,
  },
  bloat_oat: {
    id: 'bloat_oat',
    category: 'PLANT',
    shortName: 'オーツ',
    dishNoun: 'オートミール',
    prefixAdj: '栄養満点の',
    bowlColor: '#78350f',
    mainColor: '#fde047',
    accentColor: '#f59e0b',
    healAmount: 18,
    foodRestore: 28,
    buffDuration: 40,
    buffDefense: 4,
  },
  grumpkin: {
    id: 'grumpkin',
    category: 'PLANT',
    shortName: 'カボチャ',
    dishNoun: 'グランプキンパイ',
    prefixAdj: '濃厚な',
    bowlColor: '#94a3b8',
    mainColor: '#ea580c',
    accentColor: '#fef08a',
    healAmount: 26,
    foodRestore: 26,
    buffDuration: 45,
    buffDefense: 8,
    buffMeleePct: 0.14,
  },
  sunrice: {
    id: 'sunrice',
    category: 'PLANT',
    shortName: 'サンライス',
    dishNoun: 'リゾット',
    prefixAdj: '黄金色の',
    bowlColor: '#cbd5e1',
    mainColor: '#eab308',
    accentColor: '#fef08a',
    healAmount: 28,
    foodRestore: 28,
    buffDuration: 45,
    buffAttack: 8,
  },
  lunacorn: {
    id: 'lunacorn',
    category: 'PLANT',
    shortName: 'ルナコーン',
    dishNoun: 'ルナコーンプリン',
    prefixAdj: '月光の',
    bowlColor: '#94a3b8',
    mainColor: '#6366f1',
    accentColor: '#e0e7ff',
    healAmount: 34,
    foodRestore: 30,
    buffDuration: 50,
    buffAttack: 10,
    buffSpeed: 0.16,
  },
  mushroom: {
    id: 'mushroom',
    category: 'PLANT',
    shortName: 'キノコ',
    dishNoun: 'キノコスープ',
    prefixAdj: 'キノコの',
    bowlColor: '#94a3b8',
    mainColor: '#a855f7',
    accentColor: '#fde68a',
    healAmount: 12,
    foodRestore: 15,
    buffDuration: 25,
    buffAttack: 3,
  },

  // Fish & Seafood (13)
  orange_cave_guppy: {
    id: 'orange_cave_guppy',
    category: 'FISH',
    shortName: '洞窟グッピー',
    dishNoun: '洞窟グッピーのスープ',
    prefixAdj: '旨味のある',
    bowlColor: '#94a3b8',
    mainColor: '#f97316',
    accentColor: '#fde047',
    healAmount: 14,
    foodRestore: 14,
    buffDuration: 30,
    buffAttack: 5,
  },
  blue_cave_guppy: {
    id: 'blue_cave_guppy',
    category: 'FISH',
    shortName: '青グッピー',
    dishNoun: 'ブルーグッピーシチュー',
    prefixAdj: '青い魚の',
    bowlColor: '#94a3b8',
    mainColor: '#0ea5e9',
    accentColor: '#bae6fd',
    healAmount: 14,
    foodRestore: 14,
    buffDuration: 35,
    buffDefense: 6,
  },
  rock_jaw: {
    id: 'rock_jaw',
    category: 'FISH',
    shortName: 'ロックジョー',
    dishNoun: 'ロックジョーグリル',
    prefixAdj: '香ばしい',
    bowlColor: '#64748b',
    mainColor: '#d97706',
    accentColor: '#fef08a',
    healAmount: 18,
    foodRestore: 16,
    buffDuration: 35,
    buffAttack: 6,
  },
  jewel_crab: {
    id: 'jewel_crab',
    category: 'FISH',
    shortName: 'ホウセキガニ',
    dishNoun: 'ホウセキガニ汁',
    prefixAdj: '濃厚カニ',
    bowlColor: '#334155',
    mainColor: '#06b6d4',
    accentColor: '#facc15',
    healAmount: 20,
    foodRestore: 18,
    buffDuration: 35,
    buffDefense: 7,
  },
  yellow_blister_head: {
    id: 'yellow_blister_head',
    category: 'FISH',
    shortName: '黄ブリスター',
    dishNoun: '黄金魚のソテー',
    prefixAdj: '照り焼き',
    bowlColor: '#78350f',
    mainColor: '#eab308',
    accentColor: '#fef08a',
    healAmount: 22,
    foodRestore: 20,
    buffDuration: 35,
    buffRangePct: 0.14,
  },
  green_blister_head: {
    id: 'green_blister_head',
    category: 'FISH',
    shortName: '緑ブリスター',
    dishNoun: '緑魚のマリネ',
    prefixAdj: 'さっぱり',
    bowlColor: '#94a3b8',
    mainColor: '#22c55e',
    accentColor: '#bbf7d0',
    healAmount: 22,
    foodRestore: 20,
    buffDuration: 35,
    buffSpeed: 0.14,
  },
  devil_worm: {
    id: 'devil_worm',
    category: 'FISH',
    shortName: 'デビルワーム',
    dishNoun: 'デビルロースト',
    prefixAdj: '辛口の',
    bowlColor: '#475569',
    mainColor: '#dc2626',
    accentColor: '#fca5a5',
    healAmount: 25,
    foodRestore: 22,
    buffDuration: 40,
    buffAttack: 9,
  },
  vampire_eel: {
    id: 'vampire_eel',
    category: 'FISH',
    shortName: '吸血ウナギ',
    dishNoun: 'ウナギのかば焼き',
    prefixAdj: '秘伝ダレの',
    bowlColor: '#334155',
    mainColor: '#991b1b',
    accentColor: '#fde047',
    healAmount: 30,
    foodRestore: 24,
    buffDuration: 40,
    buffMeleePct: 0.16,
  },
  mold_shark: {
    id: 'mold_shark',
    category: 'FISH',
    shortName: 'カビザメ',
    dishNoun: 'モールドシャークステーキ',
    prefixAdj: '豪快な',
    bowlColor: '#475569',
    mainColor: '#65a30d',
    accentColor: '#bef264',
    healAmount: 36,
    foodRestore: 28,
    buffDuration: 50,
    buffAttack: 10,
    buffMeleePct: 0.18,
  },
  starlight_nautilus: {
    id: 'starlight_nautilus',
    category: 'FISH',
    shortName: 'ノーチラス',
    dishNoun: '海の刺し身',
    prefixAdj: '星明かりの',
    bowlColor: '#334155',
    mainColor: '#0284c7',
    accentColor: '#fef08a',
    healAmount: 40,
    foodRestore: 30,
    buffDuration: 50,
    buffDefense: 10,
    buffRangePct: 0.16,
    isRareCatalyst: true,
  },
  elder_dragonfish: {
    id: 'elder_dragonfish',
    category: 'FISH',
    shortName: 'ドラゴンフィッシュ',
    dishNoun: 'ドラゴンフィレ',
    prefixAdj: '灼熱の',
    bowlColor: '#78350f',
    mainColor: '#dc2626',
    accentColor: '#facc15',
    healAmount: 48,
    foodRestore: 34,
    buffDuration: 55,
    buffAttack: 14,
    buffMeleePct: 0.22,
  },
  emerald_ribbon_eel: {
    id: 'emerald_ribbon_eel',
    category: 'FISH',
    shortName: 'リボンウナギ',
    dishNoun: 'エメラルドうな重',
    prefixAdj: '翡翠の',
    bowlColor: '#334155',
    mainColor: '#059669',
    accentColor: '#6ee7b7',
    healAmount: 52,
    foodRestore: 36,
    buffDuration: 55,
    buffSpeed: 0.2,
    buffRangePct: 0.18,
  },
  tornis_kingfish: {
    id: 'tornis_kingfish',
    category: 'FISH',
    shortName: 'キングフィッシュ',
    dishNoun: 'フィレ・フィレ',
    prefixAdj: '王者の',
    bowlColor: '#78350f',
    mainColor: '#eab308',
    accentColor: '#fef08a',
    healAmount: 65,
    foodRestore: 42,
    buffDuration: 60,
    buffAttack: 18,
    buffRangePct: 0.18,
  },
};

export const ALL_COOKABLE_INGREDIENT_IDS = Object.keys(COOKABLE_INGREDIENTS) as ItemId[];

interface SignatureDishOverride {
  itemId: ItemId;
  name: string;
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

const SIGNATURE_DISH_OVERRIDES: Record<string, SignatureDishOverride> = {
  'heart_berry+heart_berry': {
    itemId: 'berry_pudding',
    name: '栄養満点のベリープリン',
    bowlColor: '#94a3b8',
    mainColor: '#ef4444',
    accentColor: '#fda4af',
    healAmount: 40,
    foodRestore: 42,
    buffDuration: 25,
    buffAttack: 4,
  },
  'heart_berry+mushroom': {
    itemId: 'mushroom_pudding',
    name: 'キノコのベリープリン',
    bowlColor: '#94a3b8',
    mainColor: '#a855f7',
    accentColor: '#ef4444',
    healAmount: 52,
    foodRestore: 50,
    buffDuration: 30,
    buffAttack: 6,
  },
  'glow_tulip+heart_berry': {
    itemId: 'glow_berry_pudding',
    name: '発光するベリープリン',
    bowlColor: '#64748b',
    mainColor: '#38bdf8',
    accentColor: '#ef4444',
    healAmount: 65,
    foodRestore: 58,
    buffDuration: 35,
    buffAttack: 7,
    buffSpeed: 0.14,
  },
  'bomb_pepper+heart_berry': {
    itemId: 'pepper_wrap',
    name: '栄養満点のピーマンラップ',
    bowlColor: '#78350f',
    mainColor: '#ef4444',
    accentColor: '#facc15',
    healAmount: 60,
    foodRestore: 62,
    buffDuration: 35,
    buffSpeed: 0.24,
  },
  'carrock+heart_berry': {
    itemId: 'crunchy_salad',
    name: 'クランチーサラダ',
    bowlColor: '#94a3b8',
    mainColor: '#22c55e',
    accentColor: '#f97316',
    healAmount: 55,
    foodRestore: 56,
    buffDuration: 40,
    buffDefense: 8,
  },
  'pewpaya+pinegrapple': {
    itemId: 'tropical_smoothie',
    name: 'トロピカルスムージー',
    bowlColor: '#e2e8f0',
    mainColor: '#fb7185',
    accentColor: '#fef08a',
    healAmount: 70,
    foodRestore: 60,
    buffDuration: 45,
    buffRangePct: 0.2,
    buffSpeed: 0.15,
  },
  'bloat_oat+heart_berry': {
    itemId: 'hearty_oatmeal',
    name: 'ハーティーオートミール',
    bowlColor: '#78350f',
    mainColor: '#fde047',
    accentColor: '#ef4444',
    healAmount: 75,
    foodRestore: 85,
    buffDuration: 45,
    buffDefense: 6,
    buffAttack: 6,
  },
  'puffungi+sunrice': {
    itemId: 'puffy_risotto',
    name: 'ふわふわリゾット',
    bowlColor: '#cbd5e1',
    mainColor: '#fef9c3',
    accentColor: '#a855f7',
    healAmount: 88,
    foodRestore: 80,
    buffDuration: 50,
    buffAttack: 12,
    buffSpeed: 0.12,
  },
  'bloat_oat+grumpkin': {
    itemId: 'grumpkin_pie',
    name: 'グランプキンパイ',
    bowlColor: '#94a3b8',
    mainColor: '#ea580c',
    accentColor: '#fef08a',
    healAmount: 95,
    foodRestore: 82,
    buffDuration: 55,
    buffDefense: 14,
    buffMeleePct: 0.18,
  },
  'heart_berry+lunacorn': {
    itemId: 'lunacorn_pudding',
    name: 'ルナコーンプリン',
    bowlColor: '#94a3b8',
    mainColor: '#6366f1',
    accentColor: '#e0e7ff',
    healAmount: 125,
    foodRestore: 90,
    buffDuration: 60,
    buffAttack: 16,
    buffSpeed: 0.2,
  },
  'starlight_nautilus+sunrice': {
    itemId: 'sea_sashimi',
    name: '海の刺し身',
    bowlColor: '#334155',
    mainColor: '#fb7185',
    accentColor: '#38bdf8',
    healAmount: 78,
    foodRestore: 68,
    buffDuration: 45,
    buffMeleePct: 0.18,
    buffDefense: 8,
  },
  'elder_dragonfish+tornis_kingfish': {
    itemId: 'fillet_fillet',
    name: 'フィレ・フィレ',
    bowlColor: '#78350f',
    mainColor: '#f97316',
    accentColor: '#fde047',
    healAmount: 110,
    foodRestore: 88,
    buffDuration: 60,
    buffAttack: 18,
    buffRangePct: 0.18,
  },
  'heart_berry+orange_cave_guppy': {
    itemId: 'cave_guppy_soup',
    name: '洞窟グッピーのスープ',
    bowlColor: '#94a3b8',
    mainColor: '#f97316',
    accentColor: '#fde047',
    healAmount: 42,
    foodRestore: 45,
    buffDuration: 35,
    buffAttack: 5,
  },
  'blue_cave_guppy+carrock': {
    itemId: 'blue_guppy_stew',
    name: 'ブルーグッピーのシチュー',
    bowlColor: '#94a3b8',
    mainColor: '#0ea5e9',
    accentColor: '#bae6fd',
    healAmount: 48,
    foodRestore: 52,
    buffDuration: 40,
    buffDefense: 7,
  },
  'bomb_pepper+mold_shark': {
    itemId: 'mold_shark_steak',
    name: 'モールドシャークのステーキ',
    bowlColor: '#475569',
    mainColor: '#65a30d',
    accentColor: '#bef264',
    healAmount: 92,
    foodRestore: 78,
    buffDuration: 55,
    buffMeleePct: 0.22,
    buffAttack: 10,
  },
  'bloat_oat+sunrice': {
    itemId: 'golden_oat_bread',
    name: '黄金オーツのパン',
    bowlColor: '#78350f',
    mainColor: '#eab308',
    accentColor: '#fef08a',
    healAmount: 85,
    foodRestore: 95,
    buffDuration: 60,
    buffDefense: 10,
    buffSpeed: 0.12,
  },
};

export function isCookableIngredient(itemId: ItemId | null | undefined): boolean {
  if (!itemId) return false;
  return Boolean(COOKABLE_INGREDIENTS[itemId]);
}

export function getIngredientCategory(itemId: ItemId): IngredientCategory | null {
  return COOKABLE_INGREDIENTS[itemId]?.category ?? null;
}

export function normalizeRecipeKey(idA: ItemId, idB: ItemId): string {
  return idA <= idB ? `${idA}+${idB}` : `${idB}+${idA}`;
}

export function parseRecipeKey(recipeKey: string): [ItemId, ItemId] | null {
  const parts = recipeKey.split('+');
  if (parts.length !== 2) return null;
  const a = parts[0] as ItemId;
  const b = parts[1] as ItemId;
  if (!COOKABLE_INGREDIENTS[a] || !COOKABLE_INGREDIENTS[b]) return null;
  return a <= b ? [a, b] : [b, a];
}

export function buildDishDescription(dish: {
  healAmount: number;
  foodRestore: number;
  buffDuration?: number;
  buffAttack?: number;
  buffDefense?: number;
  buffSpeed?: number;
  buffMeleePct?: number;
  buffRangePct?: number;
}): string {
  const parts: string[] = [];
  if (dish.healAmount > 0) parts.push(`HP+${dish.healAmount}`);
  if (dish.foodRestore > 0) parts.push(`満腹度+${dish.foodRestore}`);
  const buffs: string[] = [];
  if (dish.buffAttack) buffs.push(`攻撃力+${dish.buffAttack}`);
  if (dish.buffDefense) buffs.push(`防御力+${dish.buffDefense}`);
  if (dish.buffMeleePct) buffs.push(`近接ダメージ+${Math.round(dish.buffMeleePct * 100)}%`);
  if (dish.buffRangePct) buffs.push(`遠距離ダメージ+${Math.round(dish.buffRangePct * 100)}%`);
  if (dish.buffSpeed) buffs.push(`移動速度+${Math.round(dish.buffSpeed * 100)}%`);
  if (dish.buffDuration && buffs.length > 0) {
    parts.push(`${dish.buffDuration}秒間 ${buffs.join('・')}`);
  }
  return parts.join(' / ');
}

export function resolveCookedDish(
  id1: ItemId,
  id2: ItemId,
  options?: { cookingSkill?: SkillEntry }
): { itemId: ItemId; dishData: CookedDishData } | null {
  const spec1 = COOKABLE_INGREDIENTS[id1];
  const spec2 = COOKABLE_INGREDIENTS[id2];
  if (!spec1 || !spec2) return null;

  const [aId, bId]: [ItemId, ItemId] = id1 <= id2 ? [id1, id2] : [id2, id1];
  const specA = COOKABLE_INGREDIENTS[aId]!;
  const specB = COOKABLE_INGREDIENTS[bId]!;
  const recipeKey = `${aId}+${bId}`;

  // Rarity rules (per Core Keeper Wiki):
  // - Starlight Nautilus (rare catalyst) -> RARE (1.25x)
  // - Rare catalyst + skilled cook (cook_3l >= 1 or cook_1r >= 3) -> EPIC (1.5x)
  // - Both ingredients rare catalyst -> +15% hidden bonus (1.15x)
  const catalystCount = (specA.isRareCatalyst ? 1 : 0) + (specB.isRareCatalyst ? 1 : 0);
  const skillsMap = options?.cookingSkill ? { cooking: options.cookingSkill } : null;
  const cook1r = skillsMap ? getTalentRank(skillsMap as never, 'cooking', 'cook_1r') : 0;
  const cook3l = skillsMap ? getTalentRank(skillsMap as never, 'cooking', 'cook_3l') : 0;

  let rarity: DishRarity = 'COMMON';
  if (catalystCount >= 1) {
    rarity = cook3l >= 1 || cook1r >= 3 ? 'EPIC' : 'RARE';
  }
  const rarityMult = rarity === 'EPIC' ? 1.5 : rarity === 'RARE' ? 1.25 : 1.0;
  const doubleCatalystBonus = catalystCount === 2 ? 1.15 : 1.0;
  const totalMult = rarityMult * doubleCatalystBonus;
  const durationMult = rarity === 'EPIC' ? 1.3 : rarity === 'RARE' ? 1.15 : 1.0;

  const sig = SIGNATURE_DISH_OVERRIDES[recipeKey];

  let baseHeal = Math.round((specA.healAmount + specB.healAmount) * 1.18);
  let baseFood = Math.round((specA.foodRestore + specB.foodRestore) * 1.18);
  // Same-buff non-stacking rule: keep MAX value only (never sum duplicate buffs!)
  let baseAtk = Math.max(specA.buffAttack ?? 0, specB.buffAttack ?? 0);
  let baseDef = Math.max(specA.buffDefense ?? 0, specB.buffDefense ?? 0);
  let baseSpd = Math.max(specA.buffSpeed ?? 0, specB.buffSpeed ?? 0);
  let baseMelee = Math.max(specA.buffMeleePct ?? 0, specB.buffMeleePct ?? 0);
  let baseRange = Math.max(specA.buffRangePct ?? 0, specB.buffRangePct ?? 0);
  let baseDur = Math.max(specA.buffDuration, specB.buffDuration);

  if (sig) {
    baseHeal = Math.max(baseHeal, sig.healAmount);
    baseFood = Math.max(baseFood, sig.foodRestore);
    baseAtk = Math.max(baseAtk, sig.buffAttack ?? 0);
    baseDef = Math.max(baseDef, sig.buffDefense ?? 0);
    baseSpd = Math.max(baseSpd, sig.buffSpeed ?? 0);
    baseMelee = Math.max(baseMelee, sig.buffMeleePct ?? 0);
    baseRange = Math.max(baseRange, sig.buffRangePct ?? 0);
    baseDur = Math.max(baseDur, sig.buffDuration ?? 0);
  }

  const healAmount = Math.round(baseHeal * totalMult);
  const foodRestore = Math.round(baseFood * totalMult);
  const buffAttack = baseAtk > 0 ? Math.round(baseAtk * totalMult) : undefined;
  const buffDefense = baseDef > 0 ? Math.round(baseDef * totalMult) : undefined;
  const buffSpeed = baseSpd > 0 ? Number((baseSpd * totalMult).toFixed(2)) : undefined;
  const buffMeleePct = baseMelee > 0 ? Number((baseMelee * totalMult).toFixed(2)) : undefined;
  const buffRangePct = baseRange > 0 ? Number((baseRange * totalMult).toFixed(2)) : undefined;
  const hasAnyBuff = Boolean(
    buffAttack || buffDefense || buffSpeed || buffMeleePct || buffRangePct
  );
  const buffDuration = hasAnyBuff ? Math.round(baseDur * durationMult) : undefined;

  let baseName: string;
  let bowlColor: string;
  let mainColor: string;
  let accentColor: string;

  if (sig) {
    baseName = sig.name;
    bowlColor = sig.bowlColor;
    mainColor = sig.mainColor;
    accentColor = sig.accentColor;
  } else if (aId === bId) {
    baseName = `濃厚${specA.dishNoun}`;
    bowlColor = specA.bowlColor;
    mainColor = specA.mainColor;
    accentColor = specA.accentColor;
  } else {
    // Pair fish/higher-tier noun as base dish with secondary ingredient prefix
    const primary =
      specB.category === 'FISH' && specA.category === 'PLANT'
        ? specB
        : specA.category === 'FISH' && specB.category === 'PLANT'
          ? specA
          : specB.foodRestore + specB.healAmount >= specA.foodRestore + specA.healAmount
            ? specB
            : specA;
    const secondary = primary === specA ? specB : specA;
    baseName = `${secondary.prefixAdj}${primary.dishNoun}`;
    bowlColor = primary.bowlColor;
    mainColor = primary.mainColor;
    accentColor = secondary.mainColor;
  }

  const rarityPrefix = rarity === 'EPIC' ? '極上・' : rarity === 'RARE' ? '上質・' : '';
  const name = `${rarityPrefix}${baseName}`;
  const dishKey = `${recipeKey}:${rarity}`;
  const itemId: ItemId = sig ? sig.itemId : 'cooked_dish';

  const dishData: CookedDishData = {
    dishKey,
    recipeKey,
    name,
    description: buildDishDescription({
      healAmount,
      foodRestore,
      buffDuration,
      buffAttack,
      buffDefense,
      buffSpeed,
      buffMeleePct,
      buffRangePct,
    }),
    rarity,
    ingredients: [aId, bId],
    bowlColor,
    mainColor,
    accentColor,
    healAmount,
    foodRestore,
    ...(buffDuration ? { buffDuration } : {}),
    ...(buffAttack ? { buffAttack } : {}),
    ...(buffDefense ? { buffDefense } : {}),
    ...(buffSpeed ? { buffSpeed } : {}),
    ...(buffMeleePct ? { buffMeleePct } : {}),
    ...(buffRangePct ? { buffRangePct } : {}),
  };

  return { itemId, dishData };
}

export function getDishRarityBorderColor(rarity: DishRarity): string {
  if (rarity === 'EPIC') return '#a855f7';
  if (rarity === 'RARE') return '#38bdf8';
  return '#22c55e';
}

export function getDishRarityLabel(rarity: DishRarity): string {
  if (rarity === 'EPIC') return 'エピック料理';
  if (rarity === 'RARE') return 'レア料理';
  return '料理';
}

export function canSlotsStack(
  a: InventorySlot | null | undefined,
  b: InventorySlot | null | undefined
): boolean {
  if (!a || !b) return false;
  if (a.itemId !== b.itemId) return false;
  if (Boolean(a.debugItem) !== Boolean(b.debugItem)) {
    return false;
  }
  if (
    a.durability !== undefined ||
    b.durability !== undefined ||
    a.maxDurability !== undefined ||
    b.maxDurability !== undefined ||
    a.reinforced ||
    b.reinforced
  ) {
    return false;
  }
  return (a.dishData?.dishKey ?? '') === (b.dishData?.dishKey ?? '');
}

export function cloneDishData(dish: CookedDishData): CookedDishData {
  return {
    ...dish,
    ingredients: [...dish.ingredients] as [ItemId, ItemId],
  };
}

export function cloneInventorySlot(
  slot: InventorySlot,
  countOverride?: number
): InventorySlot {
  return {
    ...slot,
    count: countOverride ?? slot.count,
    ...(slot.dishData ? { dishData: cloneDishData(slot.dishData) } : {}),
  };
}
