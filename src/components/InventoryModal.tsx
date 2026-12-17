import {
  Anvil,
  ArrowDownToLine,
  ArrowUpDown,
  Backpack,
  Bomb,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Coins,
  Crosshair,
  Edit3,
  Fish,
  Flame,
  Footprints,
  Ghost,
  Heart,
  Lock,
  Pickaxe,
  RotateCcw,
  Shield,
  Sprout,
  Star,
  Sword,
  Trash2,
  User,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  canSlotsStack,
  cloneInventorySlot,
  getDishRarityLabel,
  getIngredientCategory,
  isCookableIngredient,
  parseRecipeKey,
  resolveCookedDish,
} from '../game/cooking';
import {
  DEBUG_CHEST_CATEGORIES,
  DebugChestCategoryId,
} from '../game/debugChest';
import { isDevModeEnabled } from '../game/devMode';
import {
  FURNACE_STATION_SPECS,
  getFurnaceSmeltRule,
  isFurnaceStation,
  ITEMS,
  RECIPES,
  STATION_INFO,
  WORKBENCH_TIERS,
} from '../game/items';
import { formatKeyCode, KeyBindings } from '../game/keybindings';
import {
  canItemFitPouchCategory,
  getPetBonuses,
  MAX_PET_LEVEL,
  PET_SKILL_DEFS,
  PET_SKILL_IDS,
  PET_SKILL_MAX_RANK,
  POUCH_CATEGORY_LABELS,
  RESET_ANCIENT_COIN_COST,
  SOUL_IDS,
  TITAN_SOULS,
} from '../game/petAndSouls';
import {
  canSalvageItem,
  createSlotWithDurability,
  extractEquipMeta,
  getEffectiveItemStats,
  getItemTierAndLevel,
  getReinforceEligibilityAndCost,
  getRepairEligibilityAndCost,
  getSalvagePreview,
  getSlotDurabilityState,
  ItemDurabilityState,
  SalvageActionMode,
} from '../game/salvage';
import {
  canUnlockTalent,
  getSpentSkillPoints,
  getTalentRank,
  isTalentReqMet,
  MAX_SKILL_LEVEL,
  PREREQ_RANK_REQUIRED,
  SKILL_DEFINITIONS,
  SKILL_IDS,
  SKILL_TREES,
  SkillId,
  TalentNodeDef,
} from '../game/skills';
import {
  getCookedDishIconUrl,
  getItemIconUrl,
  getItemRarityBorder,
  getSlotIconUrl,
  getSlotRarityBorder,
} from '../game/sprites';
import {
  ChestData,
  CookedDishData,
  CraftRecipe,
  CraftingStation,
  DishRarity,
  EquipItemMeta,
  EquipmentSlotKey,
  EquipSlotType,
  FurnaceStation,
  HudSnapshot,
  InventorySlot,
  ItemCategory,
  ItemDef,
  ItemId,
  PetSkillId,
  PouchCategory,
  PouchIndex,
  SoulId,
  StationRequirement,
  WeaponStyle,
} from '../game/types';

function SlotDurabilityBar({ dur }: { dur: ItemDurabilityState | null }) {
  if (!dur) return null;
  if (!dur.bonusActive && !dur.isBroken && dur.current >= dur.baseMax) return null;
  const basePct = Math.max(0, Math.min(100, (dur.current / Math.max(1, dur.baseMax)) * 100));
  const overPct = dur.bonusActive
    ? Math.max(0, Math.min(100, ((dur.current - dur.baseMax) / Math.max(1, dur.baseMax)) * 100))
    : 0;
  const fillClass = dur.isBroken
    ? 'bg-rose-600'
    : basePct > 50
      ? 'bg-emerald-400'
      : basePct > 20
        ? 'bg-amber-400'
        : 'bg-rose-500';
  return (
    <span
      data-durability-bar="true"
      className="absolute bottom-[2px] left-[3px] right-[3px] h-[3px] bg-[#140d06]/95 border border-black/70 overflow-hidden pointer-events-none"
    >
      {dur.bonusActive ? (
        <>
          <span className="block h-full w-full bg-emerald-400" />
          <span
            className="block absolute inset-y-0 left-0 bg-fuchsia-400"
            style={{ width: `${overPct}%` }}
          />
        </>
      ) : (
        <span className={`block h-full ${fillClass}`} style={{ width: `${basePct}%` }} />
      )}
    </span>
  );
}

function BrokenSwordIcon({ className = 'w-6 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 14" className={`${className} pixelated pointer-events-none`}>
      {/* Broken sword left hilt + blade shard */}
      <rect x="2" y="9" width="3" height="3" fill="#451a03" />
      <rect x="4" y="6" width="2" height="5" fill="#1e293b" />
      <rect x="6" y="7" width="4" height="2" fill="#334155" />
      <rect x="9" y="5" width="3" height="2" fill="#475569" />
      {/* Gap / fracture */}
      <rect x="13" y="4" width="2" height="1" fill="#1f2937" />
      {/* Detached tip shard */}
      <rect x="15" y="4" width="4" height="2" fill="#334155" />
      <rect x="18" y="2" width="4" height="2" fill="#1e293b" />
    </svg>
  );
}

function PixelHammerIcon({
  headColor,
  highlightColor,
  className = 'w-6 h-6',
}: {
  headColor: string;
  highlightColor: string;
  className?: string;
}) {
  return (
    <svg viewBox="0 0 16 16" className={`${className} pixelated pointer-events-none`}>
      {/* Handle */}
      <rect x="3" y="11" width="2" height="2" fill="#78350f" />
      <rect x="5" y="9" width="2" height="2" fill="#92400e" />
      <rect x="7" y="7" width="2" height="2" fill="#92400e" />
      {/* Hammer head */}
      <rect x="6" y="2" width="6" height="4" fill={headColor} />
      <rect x="8" y="4" width="5" height="4" fill={headColor} />
      <rect x="7" y="2" width="4" height="1" fill={highlightColor} />
      <rect x="9" y="5" width="3" height="1" fill={highlightColor} />
    </svg>
  );
}

interface InventoryModalProps {
  hud: HudSnapshot;
  chestData: ChestData | null;
  isDebugChestOpen?: boolean;
  onGrantDebugItem?: (itemId: ItemId, count: number) => boolean;
  craftingStation?: CraftingStation | null;
  initialRightTab?: 'EQUIP' | 'SKILLS';
  keyBindings: KeyBindings;
  onClose: () => void;
  onSetSlot: (idx: number, slot: InventorySlot | null) => void;
  onShiftMove: (
    idx: number,
    chestKey: string | null,
    furnaceKey?: string | null,
    cookingPotKey?: string | null,
    salvageKey?: string | null
  ) => void;
  onSetFurnaceInputSlot: (key: string, slot: InventorySlot | null) => boolean;
  onSetFurnaceOutputSlot: (key: string, slot: InventorySlot | null) => boolean;
  onShiftCollectFurnaceOutput: (key: string) => boolean;
  onShiftCollectFurnaceInput: (key: string) => boolean;
  onSetCookingPotInputSlot: (key: string, slotIdx: 1 | 2, slot: InventorySlot | null) => boolean;
  onSetCookingPotOutputSlot: (key: string, slot: InventorySlot | null) => boolean;
  onShiftCollectCookingPotOutput: (key: string) => boolean;
  onShiftCollectCookingPotInput: (key: string, slotIdx: 1 | 2) => boolean;
  onInsertCookingRecipe: (key: string, recipeKey: string) => boolean;
  onSetSalvageSlot: (key: string, slotIdx: number, slot: InventorySlot | null) => boolean;
  onShiftCollectSalvageSlot: (key: string, slotIdx: number) => boolean;
  onExecuteSalvage: (key: string) => {
    success: boolean;
    gained: Array<{ itemId: ItemId; count: number }>;
  };
  onRepairItem: (
    target: { kind: 'inv'; idx: number } | { kind: 'equip'; slotKey: EquipmentSlotKey }
  ) => boolean;
  onReinforceItem: (
    target: { kind: 'inv'; idx: number } | { kind: 'equip'; slotKey: EquipmentSlotKey }
  ) => boolean;
  onToggleLock: (idx: number) => void;
  onDeleteSlot: (idx: number) => boolean;
  onSetTrashedItem: (slot: InventorySlot | null) => boolean;
  onSortInventory: () => void;
  onQuickStack: () => void;
  onUseSlot: (idx: number) => void;
  onUnequip: (slotKey: EquipmentSlotKey) => void;
  onSetEquipmentSlot: (
    slotKey: EquipmentSlotKey,
    itemId: ItemId | null,
    meta?: EquipItemMeta
  ) => void;
  onSetPouchSlot: (pouchIdx: PouchIndex, itemId: ItemId | null) => boolean;
  onUnequipPouchSlot: (pouchIdx: PouchIndex) => void;
  onSetPouchInventorySlot: (
    pouchIdx: PouchIndex,
    slotIdx: number,
    slot: InventorySlot | null
  ) => boolean;
  onShiftMoveToPouch: (invIdx: number, pouchIdx: PouchIndex) => boolean;
  onShiftMoveFromPouch: (pouchIdx: PouchIndex, slotIdx: number) => boolean;
  onSwitchLoadout: (idx: 0 | 1 | 2) => void;
  onCraft: (recipe: CraftRecipe) => void;
  onActivateBossStatue?: (
    station: 'GLURCH_STATUE' | 'GHORM_STATUE' | 'MALUGAZ_STATUE',
    source: 'inventory' | 'cursor',
    cursorItemId?: ItemId
  ) => boolean;
  onUnlockTalent: (skillId: SkillId, nodeId: string) => void;
  onResetSkill: (skillId: SkillId) => void;
  onUnlockPetSkill: (skillId: PetSkillId) => void;
  onResetPetSkills: () => void;
  onRenamePet: (name: string) => void;
  onToggleSoul: (soulId: SoulId) => void;
  onTransferFromChest: (chestKey: string, chestIdx: number) => void;
  onSortChest: (chestKey: string) => void;
  onQuickStackToChest: (chestKey: string) => void;
  onSetChestSlot: (chestKey: string, chestIdx: number, slot: InventorySlot | null) => void;
  onReturnCursorItem: (slot: InventorySlot) => void;
}

type RightPanelTab = 'EQUIP' | 'SKILLS' | 'SOULS';
type MobileSectionTab = 'INV' | 'EQUIP' | 'SKILLS' | 'SOULS';
type EquipDrawerKind = null | 'STATS' | 'POUCH' | 'PET';

type HoverInfo =
  | { kind: 'inv'; idx: number }
  | { kind: 'chest'; idx: number }
  | { kind: 'pouchEquip'; pouchIdx: PouchIndex }
  | { kind: 'pouchItem'; pouchIdx: PouchIndex; slotIdx: number }
  | { kind: 'equip'; slotKey: EquipmentSlotKey; label: string }
  | { kind: 'recipe'; recipe: CraftRecipe }
  | { kind: 'stationInfo'; station: CraftingStation }
  | { kind: 'furnacePreview'; station: FurnaceStation; itemId: ItemId }
  | { kind: 'furnaceInput' }
  | { kind: 'furnaceOutput' }
  | { kind: 'furnaceProgress' }
  | { kind: 'cookingInput'; slotIdx: 1 | 2 }
  | { kind: 'cookingOutput' }
  | { kind: 'cookingProgress' }
  | { kind: 'cookingBookToggle' }
  | { kind: 'cookingRecipe'; recipeKey: string }
  | { kind: 'salvageSlot'; slotIdx: number }
  | { kind: 'salvageAction' }
  | { kind: 'repairModeBtn' }
  | { kind: 'reinforceModeBtn' }
  | { kind: 'skill'; skillId: SkillId }
  | { kind: 'talent'; skillId: SkillId; node: TalentNodeDef }
  | { kind: 'petSkill'; skillId: PetSkillId }
  | { kind: 'soul'; soulId: SoulId }
  | { kind: 'debugItem'; itemId: ItemId; grantCount: number }
  | { kind: 'statueSocket'; station: BossStatueStation }
  | { kind: 'statueSealedSlot'; station: BossStatueStation; slotIdx: number }
  | { kind: 'statueUnimplementedSlot'; station: BossStatueStation; slotName: string };

type BossStatueStation = 'GLURCH_STATUE' | 'GHORM_STATUE' | 'MALUGAZ_STATUE';

const BOSS_STATUE_META: Record<
  BossStatueStation,
  {
    key: 'glurch' | 'ghorm' | 'malugaz';
    title: string;
    statueName: string;
    relic: ItemId;
    accentColor: string;
    unimplementedSlots: string[];
  }
> = {
  GLURCH_STATUE: {
    key: 'glurch',
    title: '奇怪生命体グラーチ',
    statueName: 'グラーチの像',
    relic: 'glurch_eye',
    accentColor: '#fb923c',
    unimplementedSlots: ['スライムの剣'],
  },
  GHORM_STATUE: {
    key: 'ghorm',
    title: '大喰らいのゴーム',
    statueName: 'ゴームの像',
    relic: 'ghorm_horn',
    accentColor: '#38bdf8',
    unimplementedSlots: ['幼虫のスパイククラブ', 'バズバズーカ', '帰還の偶像'],
  },
  MALUGAZ_STATUE: {
    key: 'malugaz',
    title: '頽廃の王マルガズ',
    statueName: 'マルガズの像',
    relic: 'stolen_crystal_heart',
    accentColor: '#c084fc',
    unimplementedSlots: ['儀式用ダガー', '青い革製の本', '古代のホログラムポッド'],
  },
};

function isBossStatueStation(st: CraftingStation | null | undefined): st is BossStatueStation {
  return st === 'GLURCH_STATUE' || st === 'GHORM_STATUE' || st === 'MALUGAZ_STATUE';
}

function BossStatueSocketHole({
  station,
  activated,
}: {
  station: BossStatueStation;
  activated: boolean;
}) {
  const fill = activated ? '#155e75' : '#153b38';
  const inner = activated ? '#0891b2' : '#0b2523';
  const rim = activated ? '#67e8f9' : '#4d607e';
  return (
    <svg viewBox="0 0 16 16" className="w-8 h-8 pixelated pointer-events-none">
      {station === 'GLURCH_STATUE' && (
        <>
          {/* 4-lobed clover/flower socket matching Glurch official UI */}
          <rect x="6" y="1" width="4" height="14" fill={rim} />
          <rect x="1" y="6" width="14" height="4" fill={rim} />
          <rect x="3" y="3" width="10" height="10" fill={rim} />
          <rect x="6" y="2" width="4" height="12" fill={fill} />
          <rect x="2" y="6" width="12" height="4" fill={fill} />
          <rect x="4" y="4" width="8" height="8" fill={fill} />
          <rect x="7" y="2" width="2" height="2" fill={inner} />
          <rect x="7" y="12" width="2" height="2" fill={inner} />
          <rect x="2" y="7" width="2" height="2" fill={inner} />
          <rect x="12" y="7" width="2" height="2" fill={inner} />
          <rect x="5" y="5" width="6" height="6" fill={inner} />
        </>
      )}
      {station === 'GHORM_STATUE' && (
        <>
          {/* Teardrop / horn socket matching Ghorm official UI */}
          <rect x="7" y="1" width="2" height="2" fill={rim} />
          <rect x="6" y="3" width="4" height="2" fill={rim} />
          <rect x="4" y="5" width="8" height="3" fill={rim} />
          <rect x="3" y="8" width="10" height="4" fill={rim} />
          <rect x="4" y="12" width="8" height="2" fill={rim} />
          <rect x="6" y="14" width="4" height="1" fill={rim} />
          <rect x="7" y="2" width="2" height="2" fill={fill} />
          <rect x="6" y="4" width="4" height="2" fill={fill} />
          <rect x="5" y="6" width="6" height="3" fill={fill} />
          <rect x="4" y="9" width="8" height="3" fill={fill} />
          <rect x="6" y="12" width="4" height="2" fill={fill} />
          <rect x="6" y="7" width="4" height="5" fill={inner} />
        </>
      )}
      {station === 'MALUGAZ_STATUE' && (
        <>
          {/* 8-pointed star / crystal socket matching Malugaz official UI */}
          <rect x="7" y="1" width="2" height="14" fill={rim} />
          <rect x="1" y="7" width="14" height="2" fill={rim} />
          <rect x="3" y="3" width="10" height="10" fill={rim} />
          <rect x="7" y="2" width="2" height="12" fill={fill} />
          <rect x="2" y="7" width="12" height="2" fill={fill} />
          <rect x="4" y="4" width="8" height="8" fill={fill} />
          <rect x="3" y="3" width="2" height="2" fill={fill} />
          <rect x="11" y="3" width="2" height="2" fill={fill} />
          <rect x="3" y="11" width="2" height="2" fill={fill} />
          <rect x="11" y="11" width="2" height="2" fill={fill} />
          <rect x="5" y="5" width="6" height="6" fill={inner} />
        </>
      )}
    </svg>
  );
}

function CrackedStoneSlotVisual() {
  return (
    <svg viewBox="0 0 24 24" className="w-full h-full pixelated pointer-events-none">
      {/* Stone base + bevel */}
      <rect x="0" y="0" width="24" height="24" fill="#2d3b52" />
      <rect x="1" y="1" width="22" height="22" fill="#7c8fad" />
      <rect x="1" y="1" width="22" height="2" fill="#9fb2cf" />
      <rect x="1" y="1" width="2" height="22" fill="#9fb2cf" />
      <rect x="21" y="3" width="2" height="20" fill="#5e708e" />
      <rect x="3" y="21" width="20" height="2" fill="#5e708e" />
      {/* Cracks */}
      <path
        d="M5 3 L8 8 L6 12 L10 15 L9 21 M16 2 L14 7 L17 11 L13 15 L15 20 M2 13 L6 12 M17 11 L22 10"
        stroke="#2a374d"
        strokeWidth="1.4"
        fill="none"
        strokeLinecap="square"
      />
    </svg>
  );
}

const SKILL_ICON_MAP: Record<SkillId, { icon: typeof Pickaxe; color: string }> = {
  mining: { icon: Pickaxe, color: 'text-amber-300' },
  running: { icon: Footprints, color: 'text-sky-300' },
  melee: { icon: Sword, color: 'text-orange-300' },
  vitality: { icon: Heart, color: 'text-rose-400' },
  crafting: { icon: Anvil, color: 'text-slate-200' },
  range: { icon: Crosshair, color: 'text-emerald-300' },
  gardening: { icon: Sprout, color: 'text-lime-300' },
  fishing: { icon: Fish, color: 'text-cyan-300' },
  cooking: { icon: UtensilsCrossed, color: 'text-amber-200' },
  magic: { icon: BookOpen, color: 'text-violet-300' },
  summoning: { icon: Ghost, color: 'text-fuchsia-300' },
  explosives: { icon: Bomb, color: 'text-red-300' },
};

const TIER_Y_PCT: Record<0 | 1 | 2 | 3, number> = {
  0: 14,
  1: 39,
  2: 64,
  3: 88,
};

const WORKBENCH_CRAFT_STATION_IDS = new Set<ItemId>(
  (Object.entries(STATION_INFO) as Array<[CraftingStation, (typeof STATION_INFO)[CraftingStation]]>)
    .filter(([st]) => !isBossStatueStation(st))
    .map(([, info]) => info.itemId)
);

const ARMOR_PREVIEW_COLORS: Record<string, string> = {
  wood_helm: '#92400e',
  wood_armor: '#78350f',
  wood_pants: '#612f0a',
  copper_helm: '#d97706',
  copper_armor: '#b45309',
  copper_pants: '#92400e',
  bronze_helm: '#ca8a04',
  bronze_armor: '#a16207',
  bronze_pants: '#854d0e',
  iron_helm: '#cbd5e1',
  iron_armor: '#94a3b8',
  iron_pants: '#64748b',
  scarlet_helm: '#dc2626',
  scarlet_armor: '#b91c1c',
  scarlet_pants: '#991b1b',
  octarine_helm: '#38bdf8',
  octarine_armor: '#0284c7',
  octarine_pants: '#0369a1',
  galaxite_helm: '#a855f7',
  galaxite_armor: '#7e22ce',
  galaxite_pants: '#6b21a8',
  solarite_helm: '#facc15',
  solarite_armor: '#eab308',
  solarite_pants: '#ca8a04',
  miner_helm: '#f59e0b',
  diving_helm: '#0ea5e9',
  rain_coat: '#ca8a04',
  rain_boots: '#a16207',
  farmer_hat: '#eab308',
};

const EQUIP_SLOT_EXPECTED_TYPE: Record<EquipmentSlotKey, EquipSlotType> = {
  helm: EquipSlotType.HEAD,
  breast: EquipSlotType.BODY,
  pants: EquipSlotType.PANTS,
  necklace: EquipSlotType.NECKLACE,
  ring1: EquipSlotType.RING,
  ring2: EquipSlotType.RING,
  offhand: EquipSlotType.OFFHAND,
  lantern: EquipSlotType.LANTERN,
  bag: EquipSlotType.BAG,
  pet: EquipSlotType.PET,
};

const EQUIP_SLOT_LABELS: Record<EquipmentSlotKey, string> = {
  helm: '兜',
  breast: '胸装備',
  pants: 'ズボン',
  necklace: 'ネックレス',
  ring1: '指輪1',
  ring2: '指輪2',
  offhand: '左手装備',
  lantern: 'ランタン',
  bag: 'かばん',
  pet: 'ペット',
};

function getRarityTitleClass(id: ItemId): string {
  const b = getItemRarityBorder(id);
  if (b === '#eab308') return 'text-amber-300';
  if (b === '#a855f7') return 'text-purple-300';
  if (b === '#38bdf8') return 'text-sky-300';
  if (b === '#22c55e') return 'text-emerald-300';
  return 'text-slate-100';
}

function getDishRarityTitleClass(rarity: DishRarity): string {
  if (rarity === 'EPIC') return 'text-purple-300';
  if (rarity === 'RARE') return 'text-sky-300';
  return 'text-emerald-300';
}

function getDishStatLines(dish: CookedDishData): string[] {
  const lines: string[] = [];
  if (dish.healAmount) lines.push(`体力回復: +${dish.healAmount}`);
  if (dish.foodRestore) lines.push(`満腹度: +${dish.foodRestore}`);
  if (dish.buffDuration) {
    const buffs: string[] = [];
    if (dish.buffAttack) buffs.push(`攻撃+${dish.buffAttack}`);
    if (dish.buffDefense) buffs.push(`防御+${dish.buffDefense}`);
    if (dish.buffMeleePct) buffs.push(`近接ダメージ+${Math.round(dish.buffMeleePct * 100)}%`);
    if (dish.buffRangePct) buffs.push(`遠距離ダメージ+${Math.round(dish.buffRangePct * 100)}%`);
    if (dish.buffSpeed) buffs.push(`移動+${Math.round(dish.buffSpeed * 100)}%`);
    if (buffs.length > 0) {
      lines.push(`${dish.buffDuration}秒間バフ (${buffs.join(' / ')})`);
    }
  }
  return lines;
}

function getItemTypeLabel(def: ItemDef): string {
  if (def.equipSlot) {
    switch (def.equipSlot) {
      case EquipSlotType.HEAD:
        return '防具 · 兜';
      case EquipSlotType.BODY:
        return '防具 · 胸装備';
      case EquipSlotType.PANTS:
        return '防具 · ズボン';
      case EquipSlotType.NECKLACE:
        return 'アクセサリー · ネックレス';
      case EquipSlotType.RING:
        return 'アクセサリー · 指輪';
      case EquipSlotType.OFFHAND:
        return '左手装備';
      case EquipSlotType.LANTERN:
        return '補助装備 · ランタン';
      case EquipSlotType.BAG:
        return '補助装備 · かばん';
      case EquipSlotType.PET:
        return 'ペット';
      case EquipSlotType.POUCH:
        return `ポーチ (${def.pouchCapacity ?? 10}枠 · ${POUCH_CATEGORY_LABELS[def.pouchCategory ?? 'ORE_BLOCK']})`;
    }
  }
  if (def.weaponStyle === WeaponStyle.MELEE) return '近接武器';
  if (def.weaponStyle === WeaponStyle.BOW) return '遠距離武器';
  switch (def.category) {
    case ItemCategory.TOOL:
      return 'ツール';
    case ItemCategory.FOOD:
      return '食べ物';
    case ItemCategory.POTION:
      return 'ポーション';
    case ItemCategory.PLACEABLE:
      return '設置物';
    case ItemCategory.SEED:
      return '種・胞子';
    case ItemCategory.ORE:
      return '鉱石';
    case ItemCategory.RARE:
      return '希少アイテム';
    default:
      return '素材';
  }
}

function getItemStatLines(
  def: ItemDef,
  eff?: ReturnType<typeof getEffectiveItemStats> | null
): string[] {
  const lines: string[] = [];
  const miningPower = eff ? eff.miningPower : def.miningPower;
  const attackDamage = eff ? eff.attackDamage : def.attackDamage;
  const defense = eff ? eff.defense : def.defense;
  const bonusMaxHp = eff ? eff.bonusMaxHp : def.bonusMaxHp;
  const bonusAttack = eff ? eff.bonusAttack : def.bonusAttack;
  const bonusMiningSpeed = eff ? eff.bonusMiningSpeed : def.bonusMiningSpeed;
  const bonusSpeed = eff ? eff.bonusSpeed : def.bonusSpeed;
  const bonusCritChancePct = eff ? eff.bonusCritChancePct : def.bonusCritChancePct;
  const bonusCritDamagePct = eff ? eff.bonusCritDamagePct : def.bonusCritDamagePct;
  const bonusDodgePct = eff ? eff.bonusDodgePct : def.bonusDodgePct;
  const slimeSlowResistPct = eff ? eff.slimeSlowResistPct : def.slimeSlowResistPct;
  const fishingPower = eff ? eff.fishingPower : def.fishingPower;

  if (miningPower) {
    lines.push(`採掘力: ${miningPower}${def.miningSpeed ? ` (速度 ×${def.miningSpeed})` : ''}`);
  }
  if (attackDamage) {
    const rate = def.attackCooldown ? (1 / def.attackCooldown).toFixed(1) : null;
    lines.push(
      `${def.weaponStyle === WeaponStyle.BOW ? '遠距離' : '近接'}ダメージ: ${attackDamage}${rate ? ` · ${rate}回/秒` : ''}`
    );
  }
  if (defense) lines.push(`防御力: +${defense}`);
  if (bonusMaxHp) lines.push(`最大体力: +${bonusMaxHp}`);
  if (bonusAttack) lines.push(`攻撃力: +${bonusAttack}`);
  if (bonusMiningSpeed) lines.push(`採掘速度: +${Math.round(bonusMiningSpeed * 100)}%`);
  if (bonusSpeed) lines.push(`移動速度: +${Math.round(bonusSpeed * 100)}%`);
  if (bonusCritChancePct) lines.push(`クリティカル率: +${bonusCritChancePct}%`);
  if (bonusCritDamagePct) lines.push(`クリティカル倍率: +${bonusCritDamagePct}%`);
  if (bonusDodgePct) lines.push(`回避確率: +${bonusDodgePct}%`);
  if (slimeSlowResistPct) lines.push(`スライム足止め軽減: -${slimeSlowResistPct}%`);
  if (fishingPower) lines.push(`釣り力: +${fishingPower}`);
  if (def.bagBonusSlots) lines.push(`バッグ収納枠: +${def.bagBonusSlots}`);
  if (def.waterRange && def.waterRange > 1) lines.push(`水やり範囲: ${def.waterRange}×${def.waterRange}`);
  if (def.bombDamage) lines.push(`爆発ダメージ: ${def.bombDamage} (採掘力${def.bombMiningPower ?? 2})`);
  if (def.lightRadius) lines.push(`光源範囲: +${def.lightRadius}マス`);
  if (def.dashPower) {
    lines.push(
      def.id === 'rift_lens'
        ? `左手スキル: リフト跳躍 (${def.dashPower}マス転移)`
        : `左手スキル: ダッシュ (${def.dashPower}マス)`
    );
  }
  if (def.projectileType && def.projectileType !== 'ARROW') {
    const pLabel =
      def.projectileType === 'FIREBALL'
        ? '火球弾 (炎上)'
        : def.projectileType === 'MORTAR'
          ? '爆発弾 (範囲採掘・爆発)'
          : def.projectileType === 'ARCANE'
            ? '魔導弾 (貫通光弾)'
            : '高速銃弾';
    lines.push(`弾種: ${pLabel}`);
  }
  if (def.healAmount) lines.push(`体力回復: +${def.healAmount}`);
  if (def.foodRestore) lines.push(`満腹度: +${def.foodRestore}`);
  if (def.permanentMaxHpBonus) {
    lines.push(`初回摂取時: 最大体力 +${def.permanentMaxHpBonus} (永久増加)`);
  }
  if (def.isBossScanner) {
    lines.push(
      def.isBossScanner === 'GHORM'
        ? 'ゴームの巡回軌道をマップに表示'
        : 'マルガズの玉座の間をマップに表示'
    );
  }
  if (def.isBossSummon) {
    const bossLabel =
      def.isBossSummon === 'GLURCH'
        ? 'グラーチ'
        : def.isBossSummon === 'GHORM'
          ? 'ゴーム'
          : 'マルガズ';
    lines.push(`対応する紋章付近で${bossLabel}を再召喚`);
  }
  if (def.isLure) lines.push('釣り時に所持で釣り力・希少魚率アップ');
  if (def.isInstrument) lines.push('楽器アイテム (右クリックで演奏)');
  if (def.paintColor) lines.push('ペイントブラシ (塗装可能な床・壁を塗装)');
  if (def.isKey) lines.push('対応する鍵付きチェストを開錠');
  if (def.isVehicle) lines.push('乗り物装備・移動アイテム');
  if (def.buffDuration) {
    const buffs: string[] = [];
    if (def.buffAttack) buffs.push(`攻撃+${def.buffAttack}`);
    if (def.buffDefense) buffs.push(`防御+${def.buffDefense}`);
    if (def.buffMeleePct) buffs.push(`近接ダメージ+${Math.round(def.buffMeleePct * 100)}%`);
    if (def.buffRangePct) buffs.push(`遠距離ダメージ+${Math.round(def.buffRangePct * 100)}%`);
    if (def.buffSpeed) buffs.push(`移動+${Math.round(def.buffSpeed * 100)}%`);
    lines.push(`${def.buffDuration}秒間バフ (${buffs.join(' / ')})`);
  }
  return lines;
}

function getItemUsageHint(def: ItemDef, isEquipped = false): string {
  if (isEquipped) return '左クリック: 掴む · Shift+左/右クリック: 外す';
  if (def.equipSlot) return 'Shift+左クリック / ダブルクリックで装備';
  if (def.isBossScanner) return 'ホットバーで選択して右クリックでボス位置をスキャン';
  if (def.isBossSummon) return '対応するボスの紋章の上または近くで右クリックして召喚';
  if (def.bombDamage) return 'ホットバーで選択して右クリックで爆弾を設置';
  if (def.placesTile !== undefined) return 'ホットバーで選択して右クリックで設置';
  if (def.plantsCrop !== undefined) return '耕した土に向かって右クリックで植える';
  if (def.healAmount || def.foodRestore || def.buffDuration) return '右クリック / ダブルクリックで食べる・飲む';
  if (def.isShovel) return '左クリックで地面や設置床・橋を掘り起こす';
  if (def.isHoe) return '土の床に向かって右クリックで農地を耕す';
  if (def.isWateringCan) return '作物や炎に向かって右クリックで水やり・消火';
  if (def.isBugNet) return '発光植物や発光カブトムシに向かって右クリックで捕獲';
  if (def.isBucket === 'EMPTY') return '水辺に向かって右クリックで水を汲む';
  if (def.isBucket === 'WATER') return '地面に向かって右クリックで水を注ぐ';
  if (def.isFishingRod) return '水辺に向かって右クリックで釣りをする';
  if (def.isLure) return 'インベントリやポーチに入れて釣り竿を使うと効果発動';
  if (def.isInstrument) return 'ホットバーで選択して右クリックで演奏';
  if (def.paintColor) return '塗装可能な床・壁に向かって右クリックで塗装';
  if (def.isKey) return '対応する鍵付きの宝箱に向かって使用';
  if (def.miningPower) return '左クリックで壁や鉱石を採掘';
  if (def.attackDamage) return '左クリックで攻撃';
  return '左クリック: まとめて移動 · 右クリック: 1個取る';
}

function EmptySlotSilhouette({ slotKey }: { slotKey: EquipmentSlotKey | 'pouch' }) {
  const cls = 'w-5 h-5 text-[#cbb08a]/40 pointer-events-none';
  switch (slotKey) {
    case 'helm':
      return (
        <svg viewBox="0 0 16 16" className={cls} fill="currentColor">
          <path d="M4 5h8v5h-2V8H6v2H4V5zm1-2h6v2H5V3z" />
        </svg>
      );
    case 'breast':
      return (
        <svg viewBox="0 0 16 16" className={cls} fill="currentColor">
          <path d="M3 3h3l1 2h2l1-2h3v4h-2v6H5V7H3V3z" />
        </svg>
      );
    case 'pants':
      return (
        <svg viewBox="0 0 16 16" className={cls} fill="currentColor">
          <path d="M4 3h8v4h-1v6H8.5V8h-1v5H5V7H4V3z" />
        </svg>
      );
    case 'necklace':
      return (
        <svg viewBox="0 0 16 16" className={cls} fill="currentColor">
          <path d="M4 3h2v3H4V3zm6 0h2v3h-2V3zM5 6h6v2H5V6zm2 2h2v4H7V8z" />
        </svg>
      );
    case 'ring1':
    case 'ring2':
      return (
        <svg viewBox="0 0 16 16" className={cls} fill="currentColor">
          <path d="M6 3h4v2H6V3zm-2 3h2v5H4V6zm6 0h2v5h-2V6zm-4 5h4v2H6v-2z" />
        </svg>
      );
    case 'lantern':
      return (
        <svg viewBox="0 0 16 16" className={cls} fill="currentColor">
          <path d="M6 2h4v2H6V2zM4 4h8v2H4V4zm1 2h6v5H5V6zm-1 5h8v2H4v-2z" />
        </svg>
      );
    case 'offhand':
      return (
        <svg viewBox="0 0 16 16" className={cls} fill="currentColor">
          <path d="M3 3h10v6l-5 4-5-4V3z" />
        </svg>
      );
    case 'bag':
      return (
        <svg viewBox="0 0 16 16" className={cls} fill="currentColor">
          <path d="M6 2h4v2H6V2zM3 4h10v9H3V4zm4 4h2v2H7V8z" />
        </svg>
      );
    case 'pet':
      return (
        <svg viewBox="0 0 16 16" className={cls} fill="currentColor">
          <path d="M4 4h2v2H4V4zm6 0h2v2h-2V4zM2 7h2v2H2V7zm10 0h2v2h-2V7zM5 8h6v5H5V8z" />
        </svg>
      );
    case 'pouch':
      return (
        <svg viewBox="0 0 16 16" className={cls} fill="currentColor">
          <path d="M6 2h4v2H6V2zM5 4h6v1H5V4zM4 5h8v8H4V5zm2 2h4v2H6V7z" />
        </svg>
      );
  }
}

function getPouchSlotTheme(category: PouchCategory): {
  bg: string;
  border: string;
  shadow: string;
  silhouetteColor: string;
} {
  switch (category) {
    case 'SEED_CROP':
      return {
        bg: '#2b3e21',
        border: '#3e5930',
        shadow: 'inset 1px 1px 0 #1e2d17',
        silhouetteColor: '#1a2814',
      };
    case 'VALUABLE':
      return {
        bg: '#422845',
        border: '#5e3a62',
        shadow: 'inset 1px 1px 0 #2e1b30',
        silhouetteColor: '#271429',
      };
    case 'POTION':
      return {
        bg: '#432028',
        border: '#753342',
        shadow: 'inset 1px 1px 0 #2d141a',
        silhouetteColor: '#260f15',
      };
    case 'FISH':
      return {
        bg: '#1c3a47',
        border: '#2d5c70',
        shadow: 'inset 1px 1px 0 #132833',
        silhouetteColor: '#0e2029',
      };
    case 'CRITTER':
      return {
        bg: '#273d22',
        border: '#3e6136',
        shadow: 'inset 1px 1px 0 #1a2b17',
        silhouetteColor: '#142111',
      };
    case 'ORE_BLOCK':
    default:
      return {
        bg: '#412d1e',
        border: '#5d412c',
        shadow: 'inset 1px 1px 0 #2d1e13',
        silhouetteColor: '#26180f',
      };
  }
}

function PouchSlotSilhouette({
  category,
  color,
}: {
  category: PouchCategory;
  color: string;
}) {
  const style = { color };
  switch (category) {
    case 'SEED_CROP':
      return (
        <svg viewBox="0 0 16 16" style={style} className="w-5 h-5 pointer-events-none" fill="currentColor">
          <path d="M3 4h4v2h1v3H7V7H4V6H3V4zm6 0h4v2h-1v1H9v2H8V6h1V4zM7 8h2v5H7V8z" />
        </svg>
      );
    case 'VALUABLE':
      return (
        <svg viewBox="0 0 16 16" style={style} className="w-5 h-5 pointer-events-none" fill="currentColor">
          <path d="M4 4h8l2 3-6 6-6-6 2-3z" />
        </svg>
      );
    case 'POTION':
      return (
        <svg viewBox="0 0 16 16" style={style} className="w-5 h-5 pointer-events-none" fill="currentColor">
          <path d="M6 2h4v2H6V2zm1 2h2v2H7V4zM4 6h8v7H4V6z" />
        </svg>
      );
    case 'FISH':
      return (
        <svg viewBox="0 0 16 16" style={style} className="w-5 h-5 pointer-events-none" fill="currentColor">
          <path d="M3 6h2v1h5V6h2v4h-2V9H5v1H3V6zm8 1h2v2h-2V7z" />
        </svg>
      );
    case 'CRITTER':
      return (
        <svg viewBox="0 0 16 16" style={style} className="w-5 h-5 pointer-events-none" fill="currentColor">
          <path d="M5 4h2v2H5V4zm4 0h2v2H9V4zM4 7h8v5H4V7z" />
        </svg>
      );
    case 'ORE_BLOCK':
    default:
      return (
        <svg viewBox="0 0 16 16" style={style} className="w-5 h-5 pointer-events-none" fill="currentColor">
          <path d="M6 2h4v2H6V2zM5 4h6v1H5V4zM4 5h8v8H4V5z" />
        </svg>
      );
  }
}

function TitanSoulCrest({ soulId, unlocked }: { soulId: SoulId; unlocked: boolean }) {
  const def = TITAN_SOULS[soulId];
  const fill = unlocked ? def.color : '#2f3a4a';
  const hi = unlocked ? def.accentColor : '#475569';
  return (
    <svg viewBox="0 0 16 16" className="w-6 h-6 pixelated pointer-events-none">
      {soulId === 'azeos' && (
        <>
          <rect x="6" y="3" width="4" height="8" fill={fill} />
          <rect x="2" y="5" width="4" height="4" fill={fill} />
          <rect x="10" y="5" width="4" height="4" fill={fill} />
          <rect x="7" y="4" width="2" height="3" fill={hi} />
        </>
      )}
      {soulId === 'omoros' && (
        <>
          <rect x="5" y="3" width="6" height="6" fill={fill} />
          <rect x="3" y="9" width="2" height="4" fill={fill} />
          <rect x="7" y="9" width="2" height="4" fill={fill} />
          <rect x="11" y="9" width="2" height="4" fill={fill} />
          <rect x="6" y="5" width="4" height="2" fill={hi} />
        </>
      )}
      {soulId === 'ra_akar' && (
        <>
          <rect x="5" y="4" width="6" height="8" fill={fill} />
          <rect x="3" y="6" width="2" height="5" fill={fill} />
          <rect x="11" y="6" width="2" height="5" fill={fill} />
          <rect x="7" y="5" width="2" height="4" fill={hi} />
        </>
      )}
      {soulId === 'druidra' && (
        <>
          <rect x="4" y="4" width="8" height="4" fill={fill} />
          <rect x="5" y="8" width="6" height="5" fill={fill} />
          <rect x="6" y="5" width="4" height="2" fill={hi} />
        </>
      )}
      {soulId === 'crydra' && (
        <>
          <rect x="6" y="2" width="4" height="12" fill={fill} />
          <rect x="3" y="5" width="10" height="6" fill={fill} />
          <rect x="7" y="6" width="2" height="4" fill={hi} />
        </>
      )}
      {soulId === 'pydra' && (
        <>
          <rect x="7" y="2" width="2" height="11" fill={fill} />
          <rect x="4" y="6" width="8" height="6" fill={fill} />
          <rect x="6" y="7" width="4" height="3" fill={hi} />
        </>
      )}
    </svg>
  );
}

export function InventoryModal({
  hud,
  chestData,
  isDebugChestOpen = false,
  onGrantDebugItem,
  craftingStation = null,
  initialRightTab = 'EQUIP',
  keyBindings,
  onClose,
  onSetSlot,
  onShiftMove,
  onSetFurnaceInputSlot,
  onSetFurnaceOutputSlot,
  onShiftCollectFurnaceOutput,
  onShiftCollectFurnaceInput,
  onSetCookingPotInputSlot,
  onSetCookingPotOutputSlot,
  onShiftCollectCookingPotOutput,
  onShiftCollectCookingPotInput,
  onInsertCookingRecipe,
  onSetSalvageSlot,
  onShiftCollectSalvageSlot,
  onExecuteSalvage,
  onRepairItem,
  onReinforceItem,
  onToggleLock,
  onDeleteSlot,
  onSetTrashedItem,
  onSortInventory,
  onQuickStack,
  onUseSlot,
  onUnequip,
  onSetEquipmentSlot,
  onSetPouchSlot,
  onUnequipPouchSlot,
  onSetPouchInventorySlot,
  onShiftMoveFromPouch,
  onSwitchLoadout,
  onCraft,
  onActivateBossStatue,
  onUnlockTalent,
  onResetSkill,
  onUnlockPetSkill,
  onResetPetSkills,
  onRenamePet,
  onToggleSoul,
  onTransferFromChest,
  onSortChest,
  onQuickStackToChest,
  onSetChestSlot,
  onReturnCursorItem,
}: InventoryModalProps) {
  const [cursorItem, setCursorItem] = useState<InventorySlot | null>(null);
  const dragOriginRef = useRef<string | null>(null);
  const [hoverInfo, setHoverInfo] = useState<HoverInfo | null>(null);
  const [mousePos, setMousePos] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [stationView, setStationView] = useState<CraftingStation | null>(craftingStation);
  const [salvageMode, setSalvageMode] = useState<SalvageActionMode>('NONE');
  const [debugCategory, setDebugCategory] = useState<DebugChestCategoryId>('ores');
  const [rightTab, setRightTab] = useState<RightPanelTab>(initialRightTab);
  const [mobileSection, setMobileSection] = useState<MobileSectionTab>(
    initialRightTab === 'SKILLS' ? 'SKILLS' : 'INV'
  );
  // Strict Initial State on Every Open: ALL drawers ALWAYS start closed!
  const [openDrawer, setOpenDrawer] = useState<EquipDrawerKind>(null);
  const [cookingBookOpen, setCookingBookOpen] = useState<boolean>(false);
  const [recipeCategoryFilter, setRecipeCategoryFilter] = useState<'ALL' | 'PLANT' | 'FISH'>('ALL');
  const [lockMode, setLockMode] = useState<boolean>(false);
  const [deleteMode, setDeleteMode] = useState<boolean>(false);
  const [selectedSkill, setSelectedSkill] = useState<SkillId | null>(null);
  const [inspectedTalentId, setInspectedTalentId] = useState<string | null>(null);

  // Pet rename inline state
  const [renamingPet, setRenamingPet] = useState<boolean>(false);
  const [petNameDraft, setPetNameDraft] = useState<string>(hud.petState.name);

  // Confirmation modal state for 200-coin resets
  const [confirmReset, setConfirmReset] = useState<
    | null
    | { kind: 'SKILL'; skillId: SkillId }
    | { kind: 'PET' }
  >(null);

  useEffect(() => {
    const clearDragOrigin = () => {
      dragOriginRef.current = null;
    };
    window.addEventListener('mouseup', clearDragOrigin);
    return () => window.removeEventListener('mouseup', clearDragOrigin);
  }, []);

  const openedWorkbenchIdx = craftingStation ? WORKBENCH_TIERS.indexOf(craftingStation) : -1;
  const accessibleWorkbenchTiers: CraftingStation[] = useMemo(() => {
    if (openedWorkbenchIdx < 0 || !craftingStation) return [];
    const unlockedSet = new Set<CraftingStation>(hud.unlockedWorkbenches ?? ['WORKBENCH']);
    const nearbySet = new Set<CraftingStation>(hud.nearbyStations ?? []);
    const list = WORKBENCH_TIERS.slice(0, openedWorkbenchIdx + 1).filter(
      (tier) => unlockedSet.has(tier) && nearbySet.has(tier)
    );
    return list.length > 0 ? list : [craftingStation];
  }, [craftingStation, openedWorkbenchIdx, hud.unlockedWorkbenches, hud.nearbyStations]);

  useEffect(() => {
    setStationView(craftingStation);
    setSalvageMode('NONE');
    setCookingBookOpen(false);
    setRecipeCategoryFilter('ALL');
  }, [craftingStation]);

  useEffect(() => {
    if (!stationView || !WORKBENCH_TIERS.includes(stationView)) return;
    if (accessibleWorkbenchTiers.length === 0) return;
    if (!accessibleWorkbenchTiers.includes(stationView)) {
      setStationView(accessibleWorkbenchTiers[accessibleWorkbenchTiers.length - 1]);
    }
  }, [stationView, accessibleWorkbenchTiers]);

  useEffect(() => {
    setRightTab(initialRightTab);
    setSelectedSkill(null);
    setInspectedTalentId(null);
    setHoverInfo(null);
    if (initialRightTab === 'SKILLS') {
      setMobileSection('SKILLS');
    }
  }, [initialRightTab]);

  useEffect(() => {
    if (!hud.equipment.pet && openDrawer === 'PET') {
      setOpenDrawer(null);
      setRenamingPet(false);
    }
  }, [hud.equipment.pet, openDrawer]);

  useEffect(() => {
    if (!renamingPet) {
      setPetNameDraft(hud.petState.name);
    }
  }, [hud.petState.name, renamingPet]);

  const handleClose = useCallback(() => {
    if (cursorItem) {
      onReturnCursorItem(cursorItem);
      setCursorItem(null);
    }
    onClose();
  }, [cursorItem, onClose, onReturnCursorItem]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const activeEl = document.activeElement as HTMLElement | null;
      const activeTag = activeEl?.tagName;
      if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeEl?.isContentEditable) {
        if (e.code === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          setRenamingPet(false);
          activeEl?.blur();
        }
        return;
      }

      if (e.code === keyBindings.menu || e.code === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (confirmReset) {
          setConfirmReset(null);
          return;
        }
        handleClose();
        return;
      }

      if (
        e.code === keyBindings.inventory ||
        (!e.repeat && (e.code === keyBindings.interact || e.code === 'KeyE'))
      ) {
        e.preventDefault();
        e.stopPropagation();
        if (confirmReset) {
          setConfirmReset(null);
          return;
        }
        handleClose();
        return;
      }

      if (confirmReset) return;

      if (e.code === keyBindings.sortInventory) {
        e.preventDefault();
        onSortInventory();
        return;
      }

      if (e.code === keyBindings.quickStack) {
        e.preventDefault();
        if (chestData) {
          onQuickStackToChest(chestData.key);
        } else {
          onQuickStack();
        }
        return;
      }

      if (e.code === keyBindings.lockItem && hoverInfo?.kind === 'inv') {
        e.preventDefault();
        onToggleLock(hoverInfo.idx);
        return;
      }

      if (e.code === keyBindings.deleteItem) {
        e.preventDefault();
        if (cursorItem) {
          if (onSetTrashedItem(cloneInventorySlot(cursorItem))) {
            setCursorItem(null);
          }
        } else if (hoverInfo?.kind === 'inv') {
          onDeleteSlot(hoverInfo.idx);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [
    keyBindings,
    chestData,
    cursorItem,
    hoverInfo,
    confirmReset,
    handleClose,
    onSortInventory,
    onQuickStack,
    onQuickStackToChest,
    onToggleLock,
    onDeleteSlot,
    onSetTrashedItem,
  ]);

  const countOwned = (itemId: ItemId, station?: StationRequirement): number => {
    let total = 0;
    for (const s of hud.inventory) {
      if (s && s.itemId === itemId) total += s.count;
    }
    for (const pInv of hud.pouchInventories ?? []) {
      for (const ps of pInv) {
        if (ps && ps.itemId === itemId) total += ps.count;
      }
    }
    if (cursorItem && cursorItem.itemId === itemId) total += cursorItem.count;
    if (station && station !== 'NONE') {
      total += hud.nearbyChestItemCounts?.[itemId] ?? 0;
    }
    return total;
  };

  const countFurnaceRawMaterial = (
    itemId: ItemId,
    furnaceInput: InventorySlot | null | undefined
  ): number => {
    let total = 0;
    for (const s of hud.inventory) {
      if (s && s.itemId === itemId) total += s.count;
    }
    for (const pInv of hud.pouchInventories ?? []) {
      for (const ps of pInv) {
        if (ps && ps.itemId === itemId) total += ps.count;
      }
    }
    if (cursorItem && cursorItem.itemId === itemId) {
      total += cursorItem.count;
    }
    if (furnaceInput && furnaceInput.itemId === itemId) {
      total += furnaceInput.count;
    }
    return total;
  };

  const countCookingIngredientInPotAndOwned = (itemId: ItemId): number => {
    let total = 0;
    for (const s of hud.inventory) {
      if (s && s.itemId === itemId) total += s.count;
    }
    for (const pInv of hud.pouchInventories ?? []) {
      for (const ps of pInv) {
        if (ps && ps.itemId === itemId) total += ps.count;
      }
    }
    const pot = hud.activeCookingPot;
    if (pot?.slot1?.itemId === itemId) total += pot.slot1.count;
    if (pot?.slot2?.itemId === itemId) total += pot.slot2.count;
    return total;
  };

  const interactSlotMouse = (
    slot: InventorySlot | null,
    setTargetSlot: (next: InventorySlot | null) => boolean | void,
    e: React.MouseEvent,
    invIdx: number | null,
    chestIdx: number | null,
    pouchSlotInfo?: { pouchIdx: PouchIndex; slotIdx: number }
  ) => {
    e.preventDefault();

    if (
      stationView === 'SALVAGE_STATION' &&
      salvageMode !== 'NONE' &&
      !cursorItem
    ) {
      if (e.button === 2) {
        setSalvageMode('NONE');
        return;
      }
      if (invIdx !== null && e.button === 0 && !e.shiftKey) {
        if (slot) {
          if (salvageMode === 'REPAIR') {
            onRepairItem({ kind: 'inv', idx: invIdx });
          } else {
            onReinforceItem({ kind: 'inv', idx: invIdx });
          }
        }
        return;
      }
    }

    if (invIdx !== null && e.button === 0 && !cursorItem) {
      if (lockMode && slot) {
        onToggleLock(invIdx);
        return;
      }
      if (deleteMode && slot) {
        onDeleteSlot(invIdx);
        return;
      }
    }

    // Strict client-side Pouch category guard before modifying cursor or slot state
    if (pouchSlotInfo && cursorItem) {
      const pId = hud.pouches[pouchSlotInfo.pouchIdx];
      const pDef = pId ? ITEMS[pId] : null;
      const cDef = ITEMS[cursorItem.itemId];
      if (!pDef || !cDef || !canItemFitPouchCategory(pDef.pouchCategory ?? 'ORE_BLOCK', cDef, cursorItem.itemId)) {
        return;
      }
    }

    // Left Click
    if (e.button === 0) {
      if (e.shiftKey) {
        if (cursorItem) return;
        if (
          invIdx !== null &&
          isBossStatueStation(stationView) &&
          !hud.activatedStatues?.[BOSS_STATUE_META[stationView].key] &&
          slot?.itemId === BOSS_STATUE_META[stationView].relic
        ) {
          onActivateBossStatue?.(stationView, 'inventory');
          return;
        }
        if (pouchSlotInfo) {
          onShiftMoveFromPouch(pouchSlotInfo.pouchIdx, pouchSlotInfo.slotIdx);
          return;
        }
        if (invIdx !== null) {
          onShiftMove(
            invIdx,
            chestData ? chestData.key : null,
            hud.activeFurnace ? hud.activeFurnace.key : null,
            hud.activeCookingPot ? hud.activeCookingPot.key : null,
            hud.activeSalvageStation ? hud.activeSalvageStation.key : null
          );
        } else if (chestIdx !== null && chestData) {
          onTransferFromChest(chestData.key, chestIdx);
        }
        return;
      }

      if (!cursorItem) {
        if (slot) {
          const picked = cloneInventorySlot(slot);
          const ok = setTargetSlot(null);
          if (ok !== false) {
            setCursorItem(picked);
          }
        }
      } else {
        if (!slot) {
          const ok = setTargetSlot(cloneInventorySlot(cursorItem));
          if (ok !== false) {
            setCursorItem(null);
          }
        } else if (canSlotsStack(slot, cursorItem)) {
          const maxStack = ITEMS[slot.itemId].maxStack;
          const space = maxStack - slot.count;
          if (space > 0) {
            const move = Math.min(space, cursorItem.count);
            const ok = setTargetSlot(cloneInventorySlot(slot, slot.count + move));
            if (ok !== false) {
              const rem = cursorItem.count - move;
              setCursorItem(rem > 0 ? cloneInventorySlot(cursorItem, rem) : null);
            }
          } else {
            const prev = cloneInventorySlot(slot);
            const ok = setTargetSlot(cloneInventorySlot(cursorItem));
            if (ok !== false) {
              setCursorItem(prev);
            }
          }
        } else {
          const prev = cloneInventorySlot(slot);
          const ok = setTargetSlot(cloneInventorySlot(cursorItem));
          if (ok !== false) {
            setCursorItem(prev);
          }
        }
      }
      return;
    }

    // Right Click
    if (e.button === 2) {
      if (!cursorItem) {
        if (!slot) return;
        if (e.shiftKey) {
          const take = Math.ceil(slot.count / 2);
          const rem = slot.count - take;
          const ok = setTargetSlot(rem > 0 ? cloneInventorySlot(slot, rem) : null);
          if (ok !== false) {
            const picked = cloneInventorySlot(slot, take);
            delete picked.locked;
            setCursorItem(picked);
          }
          return;
        }
        if (e.ctrlKey || e.metaKey) {
          const take = Math.min(10, slot.count);
          const rem = slot.count - take;
          const ok = setTargetSlot(rem > 0 ? cloneInventorySlot(slot, rem) : null);
          if (ok !== false) {
            const picked = cloneInventorySlot(slot, take);
            delete picked.locked;
            setCursorItem(picked);
          }
          return;
        }
        const rem = slot.count - 1;
        const ok = setTargetSlot(rem > 0 ? cloneInventorySlot(slot, rem) : null);
        if (ok !== false) {
          const picked = cloneInventorySlot(slot, 1);
          delete picked.locked;
          setCursorItem(picked);
        }
      } else {
        if (!slot) {
          const single = cloneInventorySlot(cursorItem, 1);
          delete single.locked;
          const ok = setTargetSlot(single);
          if (ok !== false) {
            const rem = cursorItem.count - 1;
            setCursorItem(rem > 0 ? cloneInventorySlot(cursorItem, rem) : null);
          }
        } else if (canSlotsStack(slot, cursorItem)) {
          const maxStack = ITEMS[slot.itemId].maxStack;
          if (slot.count < maxStack) {
            const ok = setTargetSlot(cloneInventorySlot(slot, slot.count + 1));
            if (ok !== false) {
              const rem = cursorItem.count - 1;
              setCursorItem(rem > 0 ? cloneInventorySlot(cursorItem, rem) : null);
            }
          }
        }
      }
    }
  };

  const interactEquipSlotMouse = (slotKey: EquipmentSlotKey, e: React.MouseEvent) => {
    e.preventDefault();
    const currentId = hud.equipment[slotKey];
    const currentMeta = hud.equipmentMeta?.[slotKey];
    const expectedType = EQUIP_SLOT_EXPECTED_TYPE[slotKey];

    if (
      stationView === 'SALVAGE_STATION' &&
      salvageMode !== 'NONE' &&
      !cursorItem
    ) {
      if (e.button === 2) {
        setSalvageMode('NONE');
        return;
      }
      if (e.button === 0 && !e.shiftKey) {
        if (currentId) {
          if (salvageMode === 'REPAIR') {
            onRepairItem({ kind: 'equip', slotKey });
          } else {
            onReinforceItem({ kind: 'equip', slotKey });
          }
        }
        return;
      }
    }

    if (e.button === 2 || (e.button === 0 && e.shiftKey && !cursorItem)) {
      if (currentId) {
        onUnequip(slotKey);
      }
      return;
    }

    if (e.button === 0) {
      if (!cursorItem) {
        if (currentId) {
          setCursorItem(createSlotWithDurability(currentId, 1, currentMeta));
          onSetEquipmentSlot(slotKey, null);
        }
      } else {
        const cursorDef = ITEMS[cursorItem.itemId];
        if (cursorDef.equipSlot === expectedType && cursorItem.count === 1) {
          const nextMeta = extractEquipMeta(cursorItem);
          onSetEquipmentSlot(slotKey, cursorItem.itemId, nextMeta);
          setCursorItem(currentId ? createSlotWithDurability(currentId, 1, currentMeta) : null);
        }
      }
    }
  };

  const interactPouchEquipMouse = (pouchIdx: PouchIndex, e: React.MouseEvent) => {
    e.preventDefault();
    const currentId = hud.pouches[pouchIdx];

    if (e.button === 2 || (e.button === 0 && e.shiftKey && !cursorItem)) {
      if (currentId) {
        onUnequipPouchSlot(pouchIdx);
      }
      return;
    }

    if (e.button === 0) {
      if (!cursorItem) {
        if (currentId) {
          onSetPouchSlot(pouchIdx, null);
          setCursorItem({ itemId: currentId, count: 1 });
        }
      } else {
        const cursorDef = ITEMS[cursorItem.itemId];
        if (cursorDef.equipSlot === EquipSlotType.POUCH && cursorItem.count === 1) {
          const ok = onSetPouchSlot(pouchIdx, cursorItem.itemId);
          if (ok) {
            setCursorItem(currentId ? { itemId: currentId, count: 1 } : null);
          }
        }
      }
    }
  };

  const interactFurnaceInputMouse = (e: React.MouseEvent) => {
    const furnace = hud.activeFurnace;
    if (!furnace) return;
    if (e.button === 0 && e.shiftKey && !cursorItem) {
      e.preventDefault();
      if (furnace.input) {
        onShiftCollectFurnaceInput(furnace.key);
      }
      return;
    }
    interactSlotMouse(
      furnace.input,
      (next) => onSetFurnaceInputSlot(furnace.key, next),
      e,
      null,
      null
    );
  };

  const interactFurnaceOutputMouse = (e: React.MouseEvent) => {
    e.preventDefault();
    const furnace = hud.activeFurnace;
    if (!furnace) return;
    const out = furnace.output;

    if (e.button === 0) {
      if (e.shiftKey) {
        if (!cursorItem && out) {
          onShiftCollectFurnaceOutput(furnace.key);
        }
        return;
      }
      if (!out) return;
      if (!cursorItem) {
        const picked = cloneInventorySlot(out);
        const ok = onSetFurnaceOutputSlot(furnace.key, null);
        if (ok !== false) {
          setCursorItem(picked);
        }
        return;
      }
      if (canSlotsStack(cursorItem, out)) {
        const maxStack = ITEMS[out.itemId].maxStack;
        const space = maxStack - cursorItem.count;
        if (space > 0) {
          const take = Math.min(space, out.count);
          const rem = out.count - take;
          const ok = onSetFurnaceOutputSlot(
            furnace.key,
            rem > 0 ? cloneInventorySlot(out, rem) : null
          );
          if (ok !== false) {
            setCursorItem(cloneInventorySlot(cursorItem, cursorItem.count + take));
          }
        }
      }
      return;
    }

    if (e.button === 2 && out) {
      if (!cursorItem) {
        let take = 1;
        if (e.shiftKey) {
          take = Math.ceil(out.count / 2);
        } else if (e.ctrlKey || e.metaKey) {
          take = Math.min(10, out.count);
        }
        const rem = out.count - take;
        const picked = cloneInventorySlot(out, take);
        const ok = onSetFurnaceOutputSlot(
          furnace.key,
          rem > 0 ? cloneInventorySlot(out, rem) : null
        );
        if (ok !== false) {
          setCursorItem(picked);
        }
      } else if (canSlotsStack(cursorItem, out)) {
        const maxStack = ITEMS[out.itemId].maxStack;
        if (cursorItem.count < maxStack) {
          const rem = out.count - 1;
          const ok = onSetFurnaceOutputSlot(
            furnace.key,
            rem > 0 ? cloneInventorySlot(out, rem) : null
          );
          if (ok !== false) {
            setCursorItem(cloneInventorySlot(cursorItem, cursorItem.count + 1));
          }
        }
      }
    }
  };

  const interactCookingPotInputMouse = (slotIdx: 1 | 2, e: React.MouseEvent) => {
    const pot = hud.activeCookingPot;
    if (!pot) return;
    const currentSlot = slotIdx === 1 ? pot.slot1 : pot.slot2;
    if (e.button === 0 && e.shiftKey && !cursorItem) {
      e.preventDefault();
      if (currentSlot) {
        onShiftCollectCookingPotInput(pot.key, slotIdx);
      }
      return;
    }
    interactSlotMouse(
      currentSlot,
      (next) => onSetCookingPotInputSlot(pot.key, slotIdx, next),
      e,
      null,
      null
    );
  };

  const interactCookingPotOutputMouse = (e: React.MouseEvent) => {
    e.preventDefault();
    const pot = hud.activeCookingPot;
    if (!pot) return;
    const out = pot.output;

    if (e.button === 0) {
      if (e.shiftKey) {
        if (!cursorItem && out) {
          onShiftCollectCookingPotOutput(pot.key);
        }
        return;
      }
      if (!out) return;
      if (!cursorItem) {
        const picked = cloneInventorySlot(out);
        const ok = onSetCookingPotOutputSlot(pot.key, null);
        if (ok !== false) {
          setCursorItem(picked);
        }
        return;
      }
      if (canSlotsStack(cursorItem, out)) {
        const maxStack = ITEMS[out.itemId].maxStack;
        const space = maxStack - cursorItem.count;
        if (space > 0) {
          const take = Math.min(space, out.count);
          const rem = out.count - take;
          const ok = onSetCookingPotOutputSlot(
            pot.key,
            rem > 0 ? cloneInventorySlot(out, rem) : null
          );
          if (ok !== false) {
            setCursorItem(cloneInventorySlot(cursorItem, cursorItem.count + take));
          }
        }
      }
      return;
    }

    if (e.button === 2 && out) {
      if (!cursorItem) {
        let take = 1;
        if (e.shiftKey) {
          take = Math.ceil(out.count / 2);
        } else if (e.ctrlKey || e.metaKey) {
          take = Math.min(10, out.count);
        }
        const rem = out.count - take;
        const picked = cloneInventorySlot(out, take);
        const ok = onSetCookingPotOutputSlot(
          pot.key,
          rem > 0 ? cloneInventorySlot(out, rem) : null
        );
        if (ok !== false) {
          setCursorItem(picked);
        }
      } else if (canSlotsStack(cursorItem, out)) {
        const maxStack = ITEMS[out.itemId].maxStack;
        if (cursorItem.count < maxStack) {
          const rem = out.count - 1;
          const ok = onSetCookingPotOutputSlot(
            pot.key,
            rem > 0 ? cloneInventorySlot(out, rem) : null
          );
          if (ok !== false) {
            setCursorItem(cloneInventorySlot(cursorItem, cursorItem.count + 1));
          }
        }
      }
    }
  };

  const handcraftRecipes = RECIPES.filter((r) => r.station === 'NONE');

  const canCraftRecipe = (r: CraftRecipe): boolean => {
    if (r.station !== 'NONE' && !hud.nearbyStations.includes(r.station)) return false;
    if (r.station === 'TABLE_SAW' && !hud.tableSawPowered) return false;
    return r.ingredients.every((ing) => countOwned(ing.itemId, r.station) >= ing.count);
  };

  const stationRecipes = stationView
    ? RECIPES.filter((r) => r.station === stationView)
    : [];

  const isWorkbenchStation = Boolean(stationView && WORKBENCH_TIERS.includes(stationView));
  const activeWorkbenchView: CraftingStation | null = isWorkbenchStation
    ? stationView && accessibleWorkbenchTiers.includes(stationView)
      ? stationView
      : accessibleWorkbenchTiers[accessibleWorkbenchTiers.length - 1] ?? stationView
    : stationView;

  const activeStationRecipes = activeWorkbenchView
    ? RECIPES.filter((r) => r.station === activeWorkbenchView)
    : [];

  const getWorkbenchPanel = (r: CraftRecipe): 'TOOLS' | 'CRAFTING' | 'BASE' => {
    if (r.workbenchPanel) return r.workbenchPanel;
    if (r.tab === 'GEAR') return 'TOOLS';
    return WORKBENCH_CRAFT_STATION_IDS.has(r.resultId) ? 'CRAFTING' : 'BASE';
  };

  const sortByWorkbenchOrder = (list: CraftRecipe[]) =>
    [...list].sort(
      (a, b) =>
        (a.workbenchOrder ?? Number.MAX_SAFE_INTEGER) -
        (b.workbenchOrder ?? Number.MAX_SAFE_INTEGER)
    );

  const workbenchGroups = isWorkbenchStation
    ? [
        {
          key: 'tools',
          title: '道具',
          recipes: sortByWorkbenchOrder(
            activeStationRecipes.filter((r) => getWorkbenchPanel(r) === 'TOOLS')
          ),
        },
        {
          key: 'crafting',
          title: '製作',
          recipes: sortByWorkbenchOrder(
            activeStationRecipes.filter((r) => getWorkbenchPanel(r) === 'CRAFTING')
          ),
        },
        {
          key: 'base',
          title: '基地',
          recipes: sortByWorkbenchOrder(
            activeStationRecipes.filter((r) => getWorkbenchPanel(r) === 'BASE')
          ),
        },
      ].filter((g) => g.recipes.length > 0)
    : [];

  const activeSkillDef = selectedSkill ? SKILL_DEFINITIONS[selectedSkill] : null;
  const activeSkillEntry = selectedSkill ? hud.skills[selectedSkill] : null;
  const activeTreeNodes = selectedSkill ? SKILL_TREES[selectedSkill] : null;
  const activeSkillMeta = selectedSkill ? SKILL_ICON_MAP[selectedSkill] : null;
  const ActiveSkillIcon = activeSkillMeta ? activeSkillMeta.icon : null;
  const activeSpentPoints = activeSkillEntry ? getSpentSkillPoints(activeSkillEntry) : 0;
  const inspectedTalent: TalentNodeDef | null = activeTreeNodes
    ? activeTreeNodes.find((n) => n.id === inspectedTalentId) || activeTreeNodes[0]
    : null;

  const canAffordReset = hud.ancientCoins >= RESET_ANCIENT_COIN_COST;

  const renderInvSlot = (idx: number, isHotbar = false) => {
    const slot = hud.inventory[idx];
    const def = slot ? ITEMS[slot.itemId] : null;
    const isHovered = hoverInfo?.kind === 'inv' && hoverInfo.idx === idx;
    const keyLabel = isHotbar ? (idx === 9 ? '0' : String(idx + 1)) : null;
    const rarityBorder = slot ? getSlotRarityBorder(slot) : '#3b2613';
    const slotDur = slot ? getSlotDurabilityState(slot.itemId, slot) : null;
    const inActionMode = stationView === 'SALVAGE_STATION' && salvageMode !== 'NONE' && !cursorItem;
    const modeEligible =
      inActionMode && slot
        ? salvageMode === 'REPAIR'
          ? getRepairEligibilityAndCost(slot.itemId, slot).eligible
          : getReinforceEligibilityAndCost(slot.itemId, slot).eligible
        : false;

    return (
      <button
        key={idx}
        data-inv-slot={idx}
        onMouseEnter={() => setHoverInfo({ kind: 'inv', idx })}
        onMouseLeave={() =>
          setHoverInfo((cur) => (cur?.kind === 'inv' && cur.idx === idx ? null : cur))
        }
        onMouseDown={(e) => {
          if (
            e.button === 0 &&
            !cursorItem &&
            slot &&
            !lockMode &&
            !deleteMode &&
            !inActionMode &&
            !e.shiftKey
          ) {
            dragOriginRef.current = `inv:${idx}`;
          }
          interactSlotMouse(slot, (next) => onSetSlot(idx, next), e, idx, null);
        }}
        onMouseUp={(e) => {
          if (
            e.button === 0 &&
            cursorItem &&
            dragOriginRef.current &&
            dragOriginRef.current !== `inv:${idx}`
          ) {
            dragOriginRef.current = null;
            interactSlotMouse(slot, (next) => onSetSlot(idx, next), e, idx, null);
          }
        }}
        onDoubleClick={() => {
          if (!cursorItem && !lockMode && !deleteMode && !inActionMode && slot) onUseSlot(idx);
        }}
        onContextMenu={(e) => e.preventDefault()}
        style={{
          borderColor: isHovered
            ? '#fef08a'
            : slotDur?.isBroken
              ? '#ef4444'
              : modeEligible
                ? salvageMode === 'REPAIR'
                  ? '#38bdf8'
                  : '#facc15'
                : rarityBorder,
        }}
        className={`relative aspect-square w-[clamp(26px,7.2vw,34px)] sm:w-[44px] md:w-[50px] xl:w-[52px] ck-slot flex items-center justify-center transition-all cursor-pointer ${
          isHotbar ? 'bg-[#6d4c2c]' : ''
        } ${isHovered ? 'ring-1 ring-white brightness-115' : 'hover:brightness-110'} ${
          inActionMode && slot && !modeEligible ? 'opacity-65' : ''
        }`}
      >
        {keyLabel && (
          <span className="absolute top-0.5 left-1 text-[8px] sm:text-[9px] md:text-[10px] font-mono-num font-bold text-[#fde68a]/90 drop-shadow-[0_1px_0_#2b180a]">
            {keyLabel}
          </span>
        )}
        {slot?.locked && (
          <Lock className="absolute top-0.5 right-0.5 w-2.5 h-2.5 sm:w-3 sm:h-3 text-amber-300 pointer-events-none" />
        )}
        {slot && (
          <>
            <img
              src={getSlotIconUrl(slot)}
              alt={slot.dishData?.name ?? def?.name ?? ''}
              className={`w-[74%] h-[74%] pixelated pointer-events-none ${
                slotDur?.isBroken ? 'opacity-50 grayscale' : ''
              }`}
            />
            {slot.count > 1 && (
              <span className="absolute bottom-0 right-1 text-[9px] sm:text-[10px] md:text-[11px] font-mono-num font-bold text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.95)]">
                {slot.count}
              </span>
            )}
            <SlotDurabilityBar dur={slotDur} />
          </>
        )}
      </button>
    );
  };

  const renderEquipButton = (
    slotKey: EquipmentSlotKey,
    sizeClass = 'w-[44px] h-[44px]'
  ) => {
    const eqId = hud.equipment[slotKey];
    const eqDef = eqId ? ITEMS[eqId] : null;
    const eqMeta = hud.equipmentMeta?.[slotKey];
    const eqDur = eqId ? getSlotDurabilityState(eqId, eqMeta) : null;
    const label = EQUIP_SLOT_LABELS[slotKey];
    const isHov = hoverInfo?.kind === 'equip' && hoverInfo.slotKey === slotKey;
    const canDropCursor =
      Boolean(cursorItem) &&
      cursorItem!.count === 1 &&
      ITEMS[cursorItem!.itemId].equipSlot === EQUIP_SLOT_EXPECTED_TYPE[slotKey];
    const inActionMode = stationView === 'SALVAGE_STATION' && salvageMode !== 'NONE' && !cursorItem;
    const modeEligible =
      inActionMode && eqId
        ? salvageMode === 'REPAIR'
          ? getRepairEligibilityAndCost(eqId, eqMeta).eligible
          : getReinforceEligibilityAndCost(eqId, eqMeta).eligible
        : false;
    const border = eqId
      ? eqDur?.isBroken
        ? '#ef4444'
        : modeEligible
          ? salvageMode === 'REPAIR'
            ? '#38bdf8'
            : '#facc15'
          : getItemRarityBorder(eqId)
      : canDropCursor
        ? '#fde047'
        : '#3b2613';

    return (
      <button
        key={slotKey}
        data-equip-slot={slotKey}
        onMouseEnter={() => setHoverInfo({ kind: 'equip', slotKey, label })}
        onMouseLeave={() =>
          setHoverInfo((cur) => (cur?.kind === 'equip' && cur.slotKey === slotKey ? null : cur))
        }
        onMouseDown={(e) => {
          if (e.button === 0 && !cursorItem && eqId && !inActionMode && !e.shiftKey) {
            dragOriginRef.current = `equip:${slotKey}`;
          }
          interactEquipSlotMouse(slotKey, e);
        }}
        onMouseUp={(e) => {
          if (
            e.button === 0 &&
            cursorItem &&
            dragOriginRef.current &&
            dragOriginRef.current !== `equip:${slotKey}`
          ) {
            dragOriginRef.current = null;
            interactEquipSlotMouse(slotKey, e);
          }
        }}
        onContextMenu={(e) => e.preventDefault()}
        style={{ borderColor: isHov ? '#fef08a' : border }}
        className={`relative ${sizeClass} ck-slot hover:brightness-110 flex items-center justify-center p-1 cursor-pointer transition-all ${
          canDropCursor ? 'ring-1 ring-amber-300 bg-[#7a5834]' : ''
        } ${isHov ? 'ring-1 ring-white brightness-115' : ''} ${
          inActionMode && eqId && !modeEligible ? 'opacity-65' : ''
        }`}
      >
        {eqId ? (
          <>
            <img
              src={getItemIconUrl(eqId)}
              alt={eqDef?.name || ''}
              className={`w-7 h-7 pixelated pointer-events-none ${
                eqDur?.isBroken ? 'opacity-50 grayscale' : ''
              }`}
            />
            <SlotDurabilityBar dur={eqDur} />
          </>
        ) : (
          <EmptySlotSilhouette slotKey={slotKey} />
        )}
      </button>
    );
  };

  const headColor = hud.equipment.helm
    ? ARMOR_PREVIEW_COLORS[hud.equipment.helm] || '#60a5fa'
    : '#475569';
  const bodyColor = hud.equipment.breast
    ? ARMOR_PREVIEW_COLORS[hud.equipment.breast] || '#3b82f6'
    : '#2563eb';
  const pantsColor = hud.equipment.pants
    ? ARMOR_PREVIEW_COLORS[hud.equipment.pants] || '#1e293b'
    : '#1e293b';

  const detailedStatsRows: Array<{ label: string; value: string }> = [
    { label: '最大体力', value: `${hud.maxHp}` },
    { label: '近接ダメージ', value: `${hud.computedStats.meleeDamage}` },
    { label: '近接攻撃速度', value: `${hud.computedStats.meleeSpeedPct}%` },
    { label: '遠距離ダメージ', value: `${hud.computedStats.rangeDamage}` },
    { label: '遠距離攻撃速度', value: `${hud.computedStats.rangeSpeedPct}%` },
    { label: 'クリティカル率', value: `${hud.computedStats.critChancePct}%` },
    { label: 'クリティカル倍率', value: `+${hud.computedStats.critDamagePct}%` },
    { label: '防御力', value: `${hud.computedStats.defense}` },
    { label: '回避確率', value: `${hud.computedStats.dodgeChancePct}%` },
    {
      label: '採掘力 / ダメージ',
      value: `${hud.computedStats.miningPower} (${hud.computedStats.miningDamage})`,
    },
    { label: '採掘速度', value: `${hud.computedStats.miningSpeedPct}%` },
    { label: '移動速度', value: `${hud.computedStats.moveSpeedPct}%` },
    { label: '自動回復 / 秒', value: `${hud.computedStats.lifeRegenPerSec.toFixed(1)}` },
    { label: 'ボス与ダメージ', value: `+${hud.computedStats.bossDamagePct}%` },
    { label: '反射ダメージ', value: `${hud.computedStats.thornsDamage}` },
  ];

  const activeRightTabEffective: RightPanelTab =
    mobileSection === 'SKILLS'
      ? 'SKILLS'
      : mobileSection === 'SOULS'
        ? 'SOULS'
        : mobileSection === 'EQUIP'
          ? 'EQUIP'
          : rightTab;

  const renderDetailsContent = (info: HoverInfo | null) => {
    if (!info) return null;

    if (
      info.kind === 'inv' ||
      info.kind === 'chest' ||
      info.kind === 'equip' ||
      info.kind === 'pouchEquip' ||
      info.kind === 'pouchItem' ||
      info.kind === 'salvageSlot' ||
      info.kind === 'debugItem'
    ) {
      const itemId: ItemId | null =
        info.kind === 'inv'
          ? hud.inventory[info.idx]?.itemId ?? null
          : info.kind === 'chest'
            ? (chestData?.slots[info.idx]?.itemId ?? null)
            : info.kind === 'equip'
              ? hud.equipment[info.slotKey]
              : info.kind === 'pouchEquip'
                ? hud.pouches[info.pouchIdx]
                : info.kind === 'salvageSlot'
                  ? (hud.activeSalvageStation?.slots[info.slotIdx]?.itemId ?? null)
                  : info.kind === 'debugItem'
                    ? info.itemId
                    : hud.pouchInventories[info.pouchIdx]?.[info.slotIdx]?.itemId ?? null;

      if (!itemId) {
        if (info.kind === 'salvageSlot') {
          return (
            <div className="space-y-1">
              <div className="text-xs font-bold text-sky-300">
                分解スロット {info.slotIdx + 1}
              </div>
              <div className="text-[11px] text-slate-200 leading-snug">
                不要な武器・防具・ツール・設備を入れると素材とガラクタ部品に分解できます。
              </div>
            </div>
          );
        }
        if (info.kind === 'equip') {
          return (
            <div className="space-y-1.5">
              <div className="text-xs font-bold text-amber-200">{info.label}スロット</div>
              <div className="text-[11px] text-slate-300 leading-snug">
                対応する{info.label}アイテムをShift+左クリック、または掴んでクリックすると装備できます。
              </div>
            </div>
          );
        }
        if (info.kind === 'pouchEquip') {
          return (
            <div className="space-y-1.5">
              <div className="text-xs font-bold text-amber-200">
                ポーチ枠 {info.pouchIdx + 1} / 4
              </div>
              <div className="text-[11px] text-slate-300 leading-snug">
                各種ポーチを最大4つまで装備できます。装備すると所持アイテム欄に専用収納枠が追加されます。
              </div>
            </div>
          );
        }
        if (info.kind === 'pouchItem') {
          const pId = hud.pouches[info.pouchIdx];
          const pDef = pId ? ITEMS[pId] : null;
          const catLabel = POUCH_CATEGORY_LABELS[pDef?.pouchCategory ?? 'ORE_BLOCK'];
          return (
            <div className="space-y-1">
              <div className="text-xs font-bold text-amber-200">
                {pDef?.name ?? 'ポーチ'}
              </div>
              <div className="text-[11px] text-slate-300">
                収納可能: {catLabel}
              </div>
            </div>
          );
        }
        return (
          <div className="text-[11px] text-slate-400">空きスロットです。</div>
        );
      }

      const targetSlot: InventorySlot | null =
        info.kind === 'inv'
          ? hud.inventory[info.idx]
          : info.kind === 'chest'
            ? (chestData?.slots[info.idx] ?? null)
            : info.kind === 'pouchItem'
              ? (hud.pouchInventories[info.pouchIdx]?.[info.slotIdx] ?? null)
              : info.kind === 'salvageSlot'
                ? (hud.activeSalvageStation?.slots[info.slotIdx] ?? null)
                : null;

      if (targetSlot?.dishData) {
        const dish = targetSlot.dishData;
        const dishStats = getDishStatLines(dish);
        return (
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className={`text-xs font-bold ${getDishRarityTitleClass(dish.rarity)}`}>
                {dish.name}
              </span>
              {targetSlot.locked && (
                <span className="text-[10px] text-amber-300 font-bold shrink-0">ロック中</span>
              )}
            </div>
            <div className="text-[10px] text-sky-300">{getDishRarityLabel(dish.rarity)}</div>
            {dishStats.length > 0 && (
              <div className="border-t border-sky-900/70 pt-1 space-y-0.5 text-[11px] font-mono-num text-emerald-300">
                {dishStats.map((s) => (
                  <div key={s}>{s}</div>
                ))}
              </div>
            )}
            <div className="text-[10px] text-amber-200">
              素材: {ITEMS[dish.ingredients[0]].name} + {ITEMS[dish.ingredients[1]].name}
            </div>
            <div className="text-[11px] text-slate-200 leading-snug">{dish.description}</div>
            <div className="border-t border-sky-900/70 pt-1 text-[10px] text-slate-400">
              右クリック / ダブルクリックで食べる
            </div>
          </div>
        );
      }

      const def = ITEMS[itemId];
      const itemMeta =
        info.kind === 'equip' ? (hud.equipmentMeta?.[info.slotKey] ?? null) : targetSlot;
      const dur = getSlotDurabilityState(itemId, itemMeta);
      const eff = dur ? getEffectiveItemStats(itemId, itemMeta) : null;
      const stats = getItemStatLines(def, eff);
      const { itemLevel } = getItemTierAndLevel(itemId);
      const blacksmithRank = getTalentRank(hud.skills, 'crafting', 'craft_3l');
      const repairInfo = getRepairEligibilityAndCost(itemId, itemMeta, blacksmithRank);
      const reinforceInfo = getReinforceEligibilityAndCost(itemId, itemMeta, blacksmithRank);
      const salvagePreview =
        info.kind === 'salvageSlot' && targetSlot ? getSalvagePreview(targetSlot) : null;
      const ownedScrap = countOwned('scrap_part', 'SALVAGE_STATION');
      const invSlot = info.kind === 'inv' ? hud.inventory[info.idx] : null;

      return (
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className={`text-xs font-bold ${getRarityTitleClass(itemId)}`}>{def.name}</span>
            {invSlot?.locked && (
              <span className="text-[10px] text-amber-300 font-bold shrink-0">ロック中</span>
            )}
          </div>
          <div className="flex items-center justify-between gap-2 text-[10px]">
            <span className="text-sky-300">{getItemTypeLabel(def)}</span>
            <span className="text-slate-300 font-mono-num">アイテムレベル{itemLevel}</span>
          </div>
          {dur?.bonusActive && (
            <div className="text-[10px] font-bold text-fuchsia-300">
              ★ 強化済み (+15% 性能発動中)
            </div>
          )}
          {dur?.isBroken && (
            <div className="text-[10px] font-bold text-rose-400">
              ※ 破損中 (修理するまで性能無効)
            </div>
          )}
          {stats.length > 0 && (
            <div
              className={`border-t border-sky-900/70 pt-1 space-y-0.5 text-[11px] font-mono-num ${
                dur?.isBroken
                  ? 'text-slate-400 line-through'
                  : dur?.bonusActive
                    ? 'text-fuchsia-300'
                    : 'text-emerald-300'
              }`}
            >
              {stats.map((s) => (
                <div key={s}>{s}</div>
              ))}
            </div>
          )}
          {dur && (
            <div className="text-[10px] font-mono-num flex items-center justify-between gap-2 text-slate-200">
              <span>耐久値</span>
              <span
                className={
                  dur.isBroken
                    ? 'text-rose-400 font-bold'
                    : dur.bonusActive
                      ? 'text-fuchsia-300 font-bold'
                      : dur.current < dur.baseMax
                        ? 'text-amber-300'
                        : 'text-emerald-300'
                }
              >
                {dur.current}/{dur.max}
                {dur.bonusActive ? ` (通常${dur.baseMax})` : ''}
              </span>
            </div>
          )}
          <div className="text-[11px] text-slate-200 leading-snug">{def.description}</div>

          {dur && repairInfo.eligible && (
            <div className="border-t border-sky-900/70 pt-1 space-y-0.5">
              <div className="text-[10px] text-slate-300">修理費:</div>
              <div className="flex items-center justify-between gap-2 text-[11px] font-mono-num">
                <span className="flex items-center gap-1 text-slate-100">
                  <img
                    src={getItemIconUrl('scrap_part')}
                    alt="ガラクタ部品"
                    className="w-3.5 h-3.5 pixelated"
                  />
                  <span>{repairInfo.scrapCost} ガラクタ部品</span>
                </span>
                <span
                  className={
                    ownedScrap >= repairInfo.scrapCost ? 'text-emerald-300' : 'text-rose-300'
                  }
                >
                  (所持: {ownedScrap})
                </span>
              </div>
            </div>
          )}

          {stationView === 'SALVAGE_STATION' && dur && !repairInfo.eligible && (
            <div className="border-t border-sky-900/70 pt-1 text-[10px] text-sky-300">
              {repairInfo.reason}
            </div>
          )}

          {stationView === 'SALVAGE_STATION' &&
            (salvageMode === 'REINFORCE' || (dur && reinforceInfo.eligible)) && (
              <div className="border-t border-sky-900/70 pt-1 space-y-0.5">
                <div className="text-[10px] text-amber-200 font-bold">
                  強化費用 (最大耐久×2 · 性能+15%):
                </div>
                {reinforceInfo.eligible ? (
                  <>
                    {reinforceInfo.materials.map((m) => {
                      const have = countOwned(m.itemId, 'SALVAGE_STATION');
                      return (
                        <div
                          key={m.itemId}
                          className={`text-[10px] font-mono-num flex justify-between gap-2 ${
                            have >= m.count ? 'text-emerald-300' : 'text-rose-300'
                          }`}
                        >
                          <span>
                            {ITEMS[m.itemId].name} ×{m.count}
                          </span>
                          <span>(所持: {have})</span>
                        </div>
                      );
                    })}
                    {reinforceInfo.repairScrapCost > 0 && (
                      <div
                        className={`text-[10px] font-mono-num flex justify-between gap-2 ${
                          ownedScrap >= reinforceInfo.repairScrapCost
                            ? 'text-emerald-300'
                            : 'text-rose-300'
                        }`}
                      >
                        <span>+ ガラクタ部品 ×{reinforceInfo.repairScrapCost}</span>
                        <span>(所持: {ownedScrap})</span>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="text-[10px] text-amber-300">{reinforceInfo.reason}</div>
                )}
              </div>
            )}

          {salvagePreview?.eligible && (
            <div className="border-t border-sky-900/70 pt-1 space-y-0.5 text-[10px] font-mono-num">
              <div className="text-sky-300 font-bold">
                分解還元予定 (還元率 {Math.round(salvagePreview.durabilityRate * 100)}%)
              </div>
              {salvagePreview.materials.map((mat) => (
                <div key={mat.itemId} className="text-emerald-300">
                  · {ITEMS[mat.itemId].name}{' '}
                  {mat.minCount === mat.maxCount
                    ? `×${mat.minCount}`
                    : `×${mat.minCount}〜${mat.maxCount}`}
                </div>
              ))}
              {salvagePreview.scrapParts > 0 && (
                <div className="text-sky-200">
                  · ガラクタ部品 ×{salvagePreview.scrapParts} (固定)
                </div>
              )}
            </div>
          )}

          <div className="border-t border-sky-900/70 pt-1 text-[10px] text-slate-400">
            {info.kind === 'debugItem'
              ? `左クリックで ×${info.grantCount} を取得 · 右クリックで ×1 を取得`
              : info.kind === 'salvageSlot'
                ? 'クリックで取得 · Shift+左クリックで持ち物へ回収'
                : stationView === 'SALVAGE_STATION' && salvageMode === 'REPAIR'
                  ? repairInfo.eligible
                    ? 'クリックで修理実行'
                    : '修理対象外（右クリックで解除）'
                  : stationView === 'SALVAGE_STATION' && salvageMode === 'REINFORCE'
                    ? reinforceInfo.eligible
                      ? 'クリックで強化実行'
                      : '強化対象外（右クリックで解除）'
                    : getItemUsageHint(
                        def,
                        info.kind === 'equip' || info.kind === 'pouchEquip'
                      )}
          </div>
        </div>
      );
    }

    if (info.kind === 'recipe') {
      const def = ITEMS[info.recipe.resultId];
      const stats = getItemStatLines(def);
      const craftable = canCraftRecipe(info.recipe);
      return (
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className={`text-xs font-bold ${getRarityTitleClass(def.id)}`}>
              {def.name}
              {info.recipe.resultCount > 1 ? ` ×${info.recipe.resultCount}` : ''}
            </span>
          </div>
          <div className="text-[10px] text-sky-300">{getItemTypeLabel(def)}</div>
          {stats.length > 0 && (
            <div className="border-t border-sky-900/70 pt-1 space-y-0.5 text-[11px] font-mono-num text-emerald-300">
              {stats.map((s) => (
                <div key={s}>{s}</div>
              ))}
            </div>
          )}
          <div className="text-[11px] text-slate-200 leading-snug">{def.description}</div>
          <div className="border-t border-sky-900/70 pt-1 space-y-0.5">
            <div className="text-[10px] text-slate-400">必要素材</div>
            {info.recipe.ingredients.map((ing) => {
              const have = countOwned(ing.itemId, info.recipe.station);
              const chestHave =
                info.recipe.station !== 'NONE'
                  ? (hud.nearbyChestItemCounts?.[ing.itemId] ?? 0)
                  : 0;
              const ok = have >= ing.count;
              return (
                <div
                  key={ing.itemId}
                  className={`text-[11px] font-mono-num flex justify-between gap-2 ${
                    ok ? 'text-emerald-300' : 'text-rose-300'
                  }`}
                >
                  <span>{ITEMS[ing.itemId].name}</span>
                  <span>
                    {have}/{ing.count}
                    {chestHave > 0 && (
                      <span className="text-[10px] text-sky-300 ml-1">
                        (チェスト:{chestHave})
                      </span>
                    )}
                  </span>
                </div>
              );
            })}
          </div>
          <div className="text-[10px] text-amber-200">
            {craftable
              ? 'クリックで製作'
              : info.recipe.station === 'TABLE_SAW' && !hud.tableSawPowered
                ? '※ テーブルソーに電力（発電機＋電線）が必要です'
                : '素材または作業台が不足しています'}
          </div>
        </div>
      );
    }

    if (info.kind === 'stationInfo') {
      const sInfo = STATION_INFO[info.station];
      const hasStationNearby = hud.nearbyStations.includes(info.station);
      const canSwitch = accessibleWorkbenchTiers.length > 1;
      const nearbyChests = hud.nearbyChestCount ?? 0;
      return (
        <div className="space-y-1">
          <div className="text-xs font-bold text-amber-200">{sInfo.name}</div>
          <div className="text-[11px] text-slate-200 leading-snug">
            {canSwitch
              ? '上下の矢印ボタンで設置済みの作業台（基本〜現在まで）を切り替えできます。'
              : '上位の作業台を作成・設置して開くと、下位〜同位の作業台を切り替えられます。'}
            {nearbyChests > 0 && (
              <span className="block text-sky-300 mt-0.5">
                周辺のチェスト{nearbyChests}個の素材もクラフトに使用できます。
              </span>
            )}
            {!hasStationNearby && (
              <span className="block text-rose-300 mt-0.5">
                ※ 製作するにはこの作業台が近くに必要です
              </span>
            )}
          </div>
        </div>
      );
    }

    if (info.kind === 'furnacePreview') {
      const spec = FURNACE_STATION_SPECS[info.station];
      const rule = spec.rules.find((r) => r.outputId === info.itemId);
      const outDef = ITEMS[info.itemId];
      const stats = getItemStatLines(outDef);
      const ownedRawCount = rule
        ? countFurnaceRawMaterial(rule.inputId, hud.activeFurnace?.input)
        : 0;
      return (
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className={`text-xs font-bold ${getRarityTitleClass(info.itemId)}`}>
              {outDef.name}
            </span>
          </div>
          <div className="text-[10px] text-sky-300">{getItemTypeLabel(outDef)}</div>
          {stats.length > 0 && (
            <div className="border-t border-sky-900/70 pt-1 space-y-0.5 text-[11px] font-mono-num text-emerald-300">
              {stats.map((s) => (
                <div key={s}>{s}</div>
              ))}
            </div>
          )}
          <div className="text-[11px] text-slate-200 leading-snug">{outDef.description}</div>
          {rule && (
            <div className="border-t border-sky-900/70 pt-1 space-y-0.5 text-[11px] font-mono-num">
              <div className="text-amber-200">
                精錬素材: {ITEMS[rule.inputId].name} ×{rule.inputCount} → {outDef.name} ×
                {rule.outputCount}
              </div>
              <div className={ownedRawCount > 0 ? 'text-emerald-300' : 'text-slate-400'}>
                所持中の素材: {ownedRawCount}個
              </div>
              <div className="text-sky-300">精錬時間: {rule.durationSec}秒 / 個 (燃料不要)</div>
            </div>
          )}
        </div>
      );
    }

    if (info.kind === 'furnaceInput') {
      const furnace = hud.activeFurnace;
      const slot = furnace?.input;
      if (slot) {
        const def = ITEMS[slot.itemId];
        const rule = furnace ? getFurnaceSmeltRule(furnace.station, slot.itemId) : null;
        return (
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className={`text-xs font-bold ${getRarityTitleClass(slot.itemId)}`}>
                {def.name} ×{slot.count}
              </span>
            </div>
            <div className="text-[10px] text-sky-300">精錬入力スロット</div>
            <div className="text-[11px] text-slate-200 leading-snug">{def.description}</div>
            {rule && (
              <div className="border-t border-sky-900/70 pt-1 text-[11px] font-mono-num text-amber-200">
                出力: {ITEMS[rule.outputId].name} ×{rule.outputCount} ({rule.durationSec}秒/個)
              </div>
            )}
            <div className="border-t border-sky-900/70 pt-1 text-[10px] text-slate-400">
              クリックで取得 · Shift+左クリックで持ち物へ回収
            </div>
          </div>
        );
      }
      const spec = furnace ? FURNACE_STATION_SPECS[furnace.station] : null;
      return (
        <div className="space-y-1">
          <div className="text-xs font-bold text-amber-200">精錬入力スロット</div>
          <div className="text-[11px] text-slate-200 leading-snug">
            精錬したい鉱石や砂を入れると自動で精錬が始まります（燃料不要）。
          </div>
          {spec && (
            <div className="border-t border-sky-900/70 pt-1 space-y-0.5 text-[10px] text-sky-300">
              <div>対応素材:</div>
              {spec.rules.map((r) => (
                <div key={r.inputId} className="font-mono-num text-slate-200">
                  · {ITEMS[r.inputId].name} → {ITEMS[r.outputId].name} ({r.durationSec}秒)
                </div>
              ))}
            </div>
          )}
        </div>
      );
    }

    if (info.kind === 'furnaceOutput') {
      const furnace = hud.activeFurnace;
      const out = furnace?.output;
      if (out) {
        const def = ITEMS[out.itemId];
        return (
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className={`text-xs font-bold ${getRarityTitleClass(out.itemId)}`}>
                {def.name} ×{out.count}
              </span>
            </div>
            <div className="text-[10px] text-sky-300">
              精錬出力スロット (最大 {def.maxStack})
            </div>
            <div className="text-[11px] text-slate-200 leading-snug">{def.description}</div>
            <div className="border-t border-sky-900/70 pt-1 text-[10px] text-slate-400">
              左クリック/Shift+左クリックで回収 · 右クリックで1個取得
            </div>
          </div>
        );
      }
      return (
        <div className="space-y-1">
          <div className="text-xs font-bold text-amber-200">精錬出力スロット</div>
          <div className="text-[11px] text-slate-300 leading-snug">
            精錬されたインゴット・ガラスが自動で出力されます（最大9999個までスタック）。
          </div>
        </div>
      );
    }

    if (info.kind === 'furnaceProgress') {
      const furnace = hud.activeFurnace;
      if (!furnace) return null;
      const pct =
        furnace.smeltDuration > 0
          ? Math.min(100, Math.round((furnace.progress / furnace.smeltDuration) * 100))
          : 0;
      const remSec =
        furnace.smeltDuration > 0
          ? Math.max(0, furnace.smeltDuration - furnace.progress).toFixed(1)
          : null;
      const blockedByOutput = Boolean(
        furnace.input &&
          furnace.expectedOutputId &&
          furnace.smeltDuration <= 0 &&
          furnace.output &&
          (furnace.output.itemId !== furnace.expectedOutputId ||
            furnace.output.count >= ITEMS[furnace.expectedOutputId].maxStack)
      );
      return (
        <div className="space-y-1">
          <div className="text-xs font-bold text-amber-200">
            {STATION_INFO[furnace.station].name} · 精錬状況
          </div>
          {furnace.smeltDuration > 0 ? (
            <div className="text-[11px] font-mono-num text-emerald-300">
              精錬中: {pct}% (残り {remSec}秒)
            </div>
          ) : blockedByOutput ? (
            <div className="text-[11px] text-rose-300">
              出力スロットに別アイテムがあるか満杯のため停止中です
            </div>
          ) : (
            <div className="text-[11px] text-slate-300">
              入力スロットに鉱石を入れると自動で精錬を開始します
            </div>
          )}
        </div>
      );
    }

    if (info.kind === 'cookingInput') {
      const pot = hud.activeCookingPot;
      const slot = info.slotIdx === 1 ? pot?.slot1 : pot?.slot2;
      if (slot) {
        const def = ITEMS[slot.itemId];
        return (
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className={`text-xs font-bold ${getRarityTitleClass(slot.itemId)}`}>
                {def.name} ×{slot.count}
              </span>
            </div>
            <div className="text-[10px] text-sky-300">調理食材スロット {info.slotIdx}</div>
            <div className="text-[11px] text-slate-200 leading-snug">{def.description}</div>
            <div className="border-t border-sky-900/70 pt-1 text-[10px] text-slate-400">
              クリックで取得 · Shift+左クリックで持ち物へ回収
            </div>
          </div>
        );
      }
      return (
        <div className="space-y-1">
          <div className="text-xs font-bold text-amber-200">
            調理食材スロット {info.slotIdx}
          </div>
          <div className="text-[11px] text-slate-200 leading-snug">
            農作物や魚などの食材を上下2つのスロットに入れると、10秒で料理が完成します。
          </div>
        </div>
      );
    }

    if (info.kind === 'cookingOutput') {
      const pot = hud.activeCookingPot;
      const out = pot?.output;
      if (out?.dishData) {
        const dish = out.dishData;
        const dishStats = getDishStatLines(dish);
        return (
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className={`text-xs font-bold ${getDishRarityTitleClass(dish.rarity)}`}>
                {dish.name}
                {out.count > 1 ? ` ×${out.count}` : ''}
              </span>
            </div>
            <div className="text-[10px] text-sky-300">{getDishRarityLabel(dish.rarity)}</div>
            {dishStats.length > 0 && (
              <div className="border-t border-sky-900/70 pt-1 space-y-0.5 text-[11px] font-mono-num text-emerald-300">
                {dishStats.map((s) => (
                  <div key={s}>{s}</div>
                ))}
              </div>
            )}
            <div className="text-[10px] text-amber-200">
              素材: {ITEMS[dish.ingredients[0]].name} + {ITEMS[dish.ingredients[1]].name}
            </div>
            <div className="border-t border-sky-900/70 pt-1 text-[10px] text-slate-400">
              左クリック/Shift+左クリックで回収 · 右クリックで1個取得
            </div>
          </div>
        );
      }
      if (out) {
        const def = ITEMS[out.itemId];
        return (
          <div className="space-y-1">
            <div className="text-xs font-bold text-emerald-300">
              {def.name} ×{out.count}
            </div>
            <div className="text-[11px] text-slate-200">{def.description}</div>
          </div>
        );
      }
      return (
        <div className="space-y-1">
          <div className="text-xs font-bold text-amber-200">料理完成スロット</div>
          <div className="text-[11px] text-slate-300 leading-snug">
            完成した料理が出力されます。同じ料理は最大999個までスタックします。
          </div>
        </div>
      );
    }

    if (info.kind === 'cookingProgress') {
      const pot = hud.activeCookingPot;
      if (!pot) return null;
      const pct =
        pot.cookDuration > 0
          ? Math.min(100, Math.round((pot.progress / pot.cookDuration) * 100))
          : 0;
      const remSec =
        pot.cookDuration > 0
          ? Math.max(0, pot.cookDuration - pot.progress).toFixed(1)
          : null;
      return (
        <div className="space-y-1">
          <div className="text-xs font-bold text-amber-200">調理なべ · 調理状況</div>
          {pot.cookDuration > 0 ? (
            <div className="text-[11px] font-mono-num text-emerald-300">
              調理中: {pct}% (残り {remSec}秒)
            </div>
          ) : pot.slot1 && pot.slot2 && pot.output ? (
            <div className="text-[11px] text-rose-300">
              出力スロットが別の料理または満杯のため停止中です
            </div>
          ) : (
            <div className="text-[11px] text-slate-300">
              上下2つのスロットに食材を入れると自動で調理が始まります（10秒/品）
            </div>
          )}
        </div>
      );
    }

    if (info.kind === 'cookingBookToggle') {
      return (
        <div className="space-y-1">
          <div className="text-xs font-bold text-emerald-300">レシピブック</div>
          <div className="text-[11px] text-slate-200 leading-snug">
            発見済みの料理レシピ一覧を開閉します。一覧の料理をクリックすると手持ち食材を自動投入します。
          </div>
        </div>
      );
    }

    if (info.kind === 'cookingRecipe') {
      const pair = parseRecipeKey(info.recipeKey);
      if (!pair) return null;
      const resolved = resolveCookedDish(pair[0], pair[1], {
        cookingSkill: hud.skills.cooking,
      });
      if (!resolved) return null;
      const dish = resolved.dishData;
      const dishStats = getDishStatLines(dish);
      const countA = countCookingIngredientInPotAndOwned(pair[0]);
      const countB = countCookingIngredientInPotAndOwned(pair[1]);
      const craftable = pair[0] === pair[1] ? countA >= 2 : countA >= 1 && countB >= 1;
      return (
        <div className="space-y-1">
          <div className={`text-xs font-bold ${getDishRarityTitleClass(dish.rarity)}`}>
            {dish.name}
          </div>
          <div className="text-[10px] text-sky-300">{getDishRarityLabel(dish.rarity)}</div>
          {dishStats.length > 0 && (
            <div className="border-t border-sky-900/70 pt-1 space-y-0.5 text-[11px] font-mono-num text-emerald-300">
              {dishStats.map((s) => (
                <div key={s}>{s}</div>
              ))}
            </div>
          )}
          <div className="border-t border-sky-900/70 pt-1 space-y-0.5 text-[11px] font-mono-num">
            <div className="text-[10px] text-slate-400">必要食材</div>
            {pair[0] === pair[1] ? (
              <div className={countA >= 2 ? 'text-emerald-300' : 'text-rose-300'}>
                {ITEMS[pair[0]].name} ×2 (所持: {countA})
              </div>
            ) : (
              <>
                <div className={countA >= 1 ? 'text-emerald-300' : 'text-rose-300'}>
                  {ITEMS[pair[0]].name} ×1 (所持: {countA})
                </div>
                <div className={countB >= 1 ? 'text-emerald-300' : 'text-rose-300'}>
                  {ITEMS[pair[1]].name} ×1 (所持: {countB})
                </div>
              </>
            )}
          </div>
          <div className="text-[10px] text-amber-200">
            {craftable ? 'クリックで食材をセット' : '食材が不足しています'}
          </div>
        </div>
      );
    }

    if (info.kind === 'skill') {
      const sDef = SKILL_DEFINITIONS[info.skillId];
      const entry = hud.skills[info.skillId];
      return (
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#fef3c7]">{sDef.name}</span>
            <span
              className={`text-[11px] font-mono-num font-bold ${
                entry.level >= MAX_SKILL_LEVEL ? 'text-[#fde047]' : 'text-white'
              }`}
            >
              Lv.{entry.level}/{MAX_SKILL_LEVEL}
            </span>
          </div>
          <div className="text-[10px] font-mono-num text-[#e7cba3]">
            ポイント:{' '}
            <span className={entry.points > 0 ? 'font-bold text-[#fde047]' : 'text-white'}>
              {entry.points}
            </span>
          </div>
          <div className="text-[11px] text-emerald-300 font-bold">
            {sDef.baseEffectText(entry.level)}
          </div>
          <div className="text-[11px] text-slate-200 leading-snug">{sDef.actionHint}</div>
          {!sDef.implementedInGame && (
            <div className="text-[10px] text-amber-300">
              ※ 該当アクション未実装のため経験値非獲得
            </div>
          )}
        </div>
      );
    }

    if (info.kind === 'talent') {
      const node = info.node;
      const rank = getTalentRank(hud.skills, info.skillId, node.id);
      const reqMet = isTalentReqMet(hud.skills, info.skillId, node);
      const canUnlock = canUnlockTalent(hud.skills, info.skillId, node);
      const tree = SKILL_TREES[info.skillId];
      const reqDetails = (node.requires || [])
        .map((reqId) => {
          const p = tree.find((x) => x.id === reqId);
          return p
            ? `${p.name} ${getTalentRank(hud.skills, info.skillId, reqId)}/${PREREQ_RANK_REQUIRED}`
            : null;
        })
        .filter(Boolean) as string[];

      return (
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-sky-300">{node.name}</span>
            <span className="text-[11px] font-mono-num text-amber-200">
              {rank}/{node.maxRank}
            </span>
          </div>
          <div className="text-[11px] text-slate-100 leading-snug">
            {rank > 0
              ? node.effectSummary(rank, node.maxRank)
              : `解放時: ${node.effectSummary(1, node.maxRank)}`}
          </div>
          {rank > 0 && rank < node.maxRank && (
            <div className="text-[10px] text-emerald-300">
              次ランク: {node.effectSummary(rank + 1, node.maxRank)}
            </div>
          )}
          <div className="border-t border-sky-900/70 pt-1 text-[10px] space-y-0.5">
            <div className={reqMet ? 'text-emerald-300' : 'text-rose-300'}>
              {reqDetails.length > 0 ? `前提: ${reqDetails.join(' / ')}` : '前提: なし'}
            </div>
            <div className="text-slate-400">
              {canUnlock
                ? 'クリックでポイント振分 (+1)'
                : rank >= node.maxRank
                  ? '最大ランク到達'
                  : !reqMet
                    ? `親スキルRank${PREREQ_RANK_REQUIRED}で解放`
                    : 'レベル5毎に1ポイント獲得'}
            </div>
          </div>
        </div>
      );
    }

    if (info.kind === 'petSkill') {
      const def = PET_SKILL_DEFS[info.skillId];
      const rank = hud.petState.skills[info.skillId] ?? 0;
      return (
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-emerald-300">{def.name}</span>
            <span className="text-[11px] font-mono-num text-amber-200">
              {rank}/{PET_SKILL_MAX_RANK}
            </span>
          </div>
          <div className="text-[11px] text-slate-200 leading-snug">{def.shortDesc}</div>
          <div className="text-[11px] text-emerald-300 font-bold">
            現在効果: {rank > 0 ? def.effectText(rank) : '未習得'}
          </div>
          {rank < PET_SKILL_MAX_RANK && (
            <div className="text-[10px] text-sky-300">
              次ランク: {def.effectText(rank + 1)}
            </div>
          )}
        </div>
      );
    }

    if (info.kind === 'soul') {
      const sDef = TITAN_SOULS[info.soulId];
      const sEntry = hud.souls[info.soulId];
      return (
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-sky-300">{sDef.name}</span>
            <span
              className={`text-[10px] font-bold ${
                sEntry.unlocked
                  ? sEntry.active
                    ? 'text-emerald-300'
                    : 'text-amber-300'
                  : 'text-slate-400'
              }`}
            >
              {sEntry.unlocked ? (sEntry.active ? '有効' : '無効') : '未取得'}
            </span>
          </div>
          <div className="text-[10px] text-amber-200">対応ボス: {sDef.bossName}</div>
          <div className="text-[11px] text-emerald-300 font-bold">{sDef.effectShort}</div>
          <div className="text-[11px] text-slate-200 leading-snug">{sDef.description}</div>
          <div className="text-[10px] text-amber-300/90">
            {!sDef.bossImplementedInGame ? '※ 対応タイタンボス未実装のため未取得' : ''}
            {!sDef.effectImplementedInGame ? '（特殊効果未実装）' : ''}
          </div>
        </div>
      );
    }

    if (info.kind === 'salvageAction') {
      const st = hud.activeSalvageStation;
      const slots = st?.slots ?? [];
      const matTotals = new Map<ItemId, { min: number; max: number }>();
      let scrapTotal = 0;
      let count = 0;
      for (const sl of slots) {
        if (!sl || sl.count <= 0) continue;
        const prev = getSalvagePreview(sl);
        if (!prev.eligible) continue;
        count += sl.count;
        scrapTotal += prev.scrapParts;
        for (const m of prev.materials) {
          const cur = matTotals.get(m.itemId) ?? { min: 0, max: 0 };
          cur.min += m.minCount;
          cur.max += m.maxCount;
          matTotals.set(m.itemId, cur);
        }
      }
      return (
        <div className="space-y-1">
          <div className="text-xs font-bold text-sky-300">分解を実行</div>
          {count === 0 ? (
            <div className="text-[11px] text-slate-300">
              上の6スロットに分解したい装備や設備を入れてください。
            </div>
          ) : (
            <div className="space-y-0.5 text-[10px] font-mono-num">
              <div className="text-slate-300">予測獲得素材 ({count}個分解):</div>
              {Array.from(matTotals.entries()).map(([mId, range]) => (
                <div key={mId} className="text-emerald-300">
                  · {ITEMS[mId].name}{' '}
                  {range.min === range.max ? `×${range.min}` : `×${range.min}〜${range.max}`}
                </div>
              ))}
              {scrapTotal > 0 && (
                <div className="text-sky-200">· ガラクタ部品 ×{scrapTotal}</div>
              )}
            </div>
          )}
        </div>
      );
    }

    if (info.kind === 'repairModeBtn') {
      return (
        <div className="space-y-1">
          <div className="text-xs font-bold text-sky-300">修理モード</div>
          <div className="text-[11px] text-slate-200 leading-snug">
            オンにして所持品や装備中の破損アイテムをクリックすると、ガラクタ部品を消費して耐久値を元の最大値まで修理します。再クリックで解除します。
          </div>
        </div>
      );
    }

    if (info.kind === 'reinforceModeBtn') {
      return (
        <div className="space-y-1">
          <div className="text-xs font-bold text-amber-300">強化モード</div>
          <div className="text-[11px] text-slate-200 leading-snug">
            対応する武器・防具・盾・ツールを強化し、最大耐久値を2倍にします。耐久値が元の最大値を超えている間、装備性能が+15%上昇します。
          </div>
        </div>
      );
    }

    if (info.kind === 'statueSocket') {
      const meta = BOSS_STATUE_META[info.station];
      const relicDef = ITEMS[meta.relic];
      const activated = Boolean(hud.activatedStatues?.[meta.key]);
      const owned = countOwned(meta.relic, 'NONE');
      return (
        <div className="space-y-1">
          <div className="text-xs font-bold text-sky-300">
            {meta.statueName} · 起動スロット
          </div>
          {activated ? (
            <>
              <div className="text-[11px] text-emerald-300 font-bold">
                起動済み（{relicDef.name}をはめ込み済み）
              </div>
              <div className="text-[11px] text-slate-200 leading-snug">
                古代の力が祭壇に行き渡り、下の製作スロットが解放されています。
              </div>
            </>
          ) : (
            <>
              <div className="text-[11px] text-amber-200">
                必要アイテム: {relicDef.name}{' '}
                <span className={owned > 0 ? 'text-emerald-300' : 'text-rose-300'}>
                  (所持: {owned})
                </span>
              </div>
              <div className="text-[11px] text-slate-200 leading-snug">
                {owned > 0
                  ? `${relicDef.name}を掴んでここをクリック（または直接クリック / Shift+左クリック）ではめ込み、像を起動します。`
                  : `${relicDef.name}を入手してここではめ込むと、像が起動して古代の装備を製作できるようになります。`}
              </div>
            </>
          )}
        </div>
      );
    }

    if (info.kind === 'statueSealedSlot') {
      const meta = BOSS_STATUE_META[info.station];
      const relicDef = ITEMS[meta.relic];
      return (
        <div className="space-y-1">
          <div className="text-xs font-bold text-slate-300">封印された祭壇スロット</div>
          <div className="text-[11px] text-slate-300 leading-snug">
            上部のスロットに「{relicDef.name}」をはめ込んで{meta.statueName}を起動すると解放されます。
          </div>
        </div>
      );
    }

    if (info.kind === 'statueUnimplementedSlot') {
      return (
        <div className="space-y-1">
          <div className="text-xs font-bold text-slate-300">{info.slotName}</div>
          <div className="text-[11px] text-amber-200">未実装レシピ</div>
          <div className="text-[11px] text-slate-300 leading-snug">
            本家Core Keeperの祭壇クラフト項目ですが、現在のバージョンでは未実装です。
          </div>
        </div>
      );
    }

    return null;
  };

  const equippedPouches = ([0, 1, 2, 3] as PouchIndex[])
    .map((pIdx) => {
      const pId = hud.pouches[pIdx];
      if (!pId) return null;
      const pDef = ITEMS[pId];
      return {
        pIdx,
        pId,
        pDef,
        category: pDef.pouchCategory ?? 'ORE_BLOCK',
        slots: hud.pouchInventories[pIdx] ?? [],
      };
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x));

  const petEquippedId = hud.equipment.pet;
  const petEquippedDef = petEquippedId ? ITEMS[petEquippedId] : null;
  const petExpPct =
    hud.petState.level >= MAX_PET_LEVEL
      ? 100
      : Math.min(
          100,
          Math.round((hud.petState.exp / Math.max(1, hud.petState.expToNext)) * 100)
        );
  const petBonuses = getPetBonuses(hud.petState);

  const activeHoverDetails = cursorItem ? null : renderDetailsContent(hoverInfo);

  return (
    <div
      className="fixed inset-0 z-40 bg-black/35 flex items-center justify-center p-2 sm:p-4 overflow-y-auto"
      onMouseMove={(e) => setMousePos({ x: e.clientX, y: e.clientY })}
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* Centered Core Keeper Panel Group */}
      <div
        className={`relative w-full ${
          stationView === 'COOKING_POT' || stationView === 'SALVAGE_STATION'
            ? 'max-w-[96vw]'
            : 'max-w-[min(96vw,660px)]'
        } flex flex-col items-center gap-2 sm:gap-2.5 my-auto`}
      >
        {(lockMode || deleteMode || (stationView === 'SALVAGE_STATION' && salvageMode !== 'NONE')) && (
          <div className="ck-tooltip px-2.5 py-1 text-[11px] font-bold text-amber-200 flex items-center gap-2">
            <span>
              {lockMode
                ? 'ロック切替モード: スロットをクリック'
                : deleteMode
                  ? '削除モード: 破棄したいスロットをクリック'
                  : salvageMode === 'REPAIR'
                    ? '修理モード: 修理するアイテムまたは装備をクリック'
                    : '強化モード: 強化するアイテムまたは装備をクリック'}
            </span>
            <button
              onClick={() => {
                setLockMode(false);
                setDeleteMode(false);
                setSalvageMode('NONE');
              }}
              className="text-sky-300 hover:text-white cursor-pointer"
            >
              解除
            </button>
          </div>
        )}

        {/* Mobile / Narrow (< md) Compact Section Tabs (hidden when Chest, Debug Chest, or Station is open!) */}
        {!isDebugChestOpen && !chestData && !stationView && (
          <div className="w-full md:hidden grid grid-cols-4 gap-1 ck-panel-dark p-1">
            <button
              onClick={() => {
                setMobileSection('INV');
                setHoverInfo(null);
              }}
              className={`py-1.5 px-1 text-[11px] font-bold flex items-center justify-center gap-1 border cursor-pointer ${
                mobileSection === 'INV'
                  ? 'bg-[#8c643b] border-white text-[#fef3c7]'
                  : 'bg-[#3d2916] border-[#352010] text-[#d6b992]'
              }`}
            >
              <Backpack className="w-3.5 h-3.5 shrink-0" />
              <span>所持品</span>
            </button>
            <button
              aria-label="装備"
              onClick={() => {
                setMobileSection('EQUIP');
                setRightTab('EQUIP');
                setSelectedSkill(null);
                setInspectedTalentId(null);
                setHoverInfo(null);
              }}
              className={`py-1.5 px-1 flex items-center justify-center border cursor-pointer ${
                mobileSection === 'EQUIP'
                  ? 'bg-[#8c643b] border-white text-[#fef3c7]'
                  : 'bg-[#3d2916] border-[#352010] text-[#d6b992]'
              }`}
            >
              <User className="w-4 h-4 shrink-0" />
            </button>
            <button
              aria-label="スキル"
              onClick={() => {
                setMobileSection('SKILLS');
                setRightTab('SKILLS');
                setSelectedSkill(null);
                setInspectedTalentId(null);
                setHoverInfo(null);
              }}
              className={`py-1.5 px-1 flex items-center justify-center border cursor-pointer ${
                mobileSection === 'SKILLS'
                  ? 'bg-[#8c643b] border-white text-[#fef3c7]'
                  : 'bg-[#3d2916] border-[#352010] text-[#d6b992]'
              }`}
            >
              <Star className="w-4 h-4 text-amber-300 shrink-0" />
            </button>
            <button
              aria-label="魂"
              onClick={() => {
                setMobileSection('SOULS');
                setRightTab('SOULS');
                setSelectedSkill(null);
                setInspectedTalentId(null);
                setHoverInfo(null);
              }}
              className={`py-1.5 px-1 flex items-center justify-center border cursor-pointer ${
                mobileSection === 'SOULS'
                  ? 'bg-[#8c643b] border-white text-[#fef3c7]'
                  : 'bg-[#3d2916] border-[#352010] text-[#d6b992]'
              }`}
            >
              <Flame className="w-4 h-4 text-sky-300 shrink-0" />
            </button>
          </div>
        )}

        {/* UPPER BAND */}
        {isDebugChestOpen && isDevModeEnabled() ? (
          /* DEV-ONLY DEBUG CHEST MODE (6 Categories, Core Keeper panel style) */
          <div className="w-full flex justify-center" data-debug-chest-modal="true">
            {(() => {
              const activeCat =
                DEBUG_CHEST_CATEGORIES.find((c) => c.id === debugCategory) ??
                DEBUG_CHEST_CATEGORIES[0];
              return (
                <div className="w-full max-w-[680px] flex flex-col">
                  {/* Top Title + 6 Category Folder Tabs */}
                  <div className="flex flex-wrap items-end justify-between gap-1.5 px-1">
                    <div className="flex flex-wrap items-end gap-1">
                      {DEBUG_CHEST_CATEGORIES.map((cat) => {
                        const isActive = cat.id === activeCat.id;
                        return (
                          <button
                            key={cat.id}
                            type="button"
                            data-debug-category={cat.id}
                            onClick={() => {
                              setDebugCategory(cat.id);
                              setHoverInfo(null);
                            }}
                            className={`px-2.5 py-1 text-[11px] sm:text-xs font-bold border-2 border-b-0 cursor-pointer whitespace-nowrap transition-colors ${
                              isActive
                                ? 'bg-[#936f47] border-[#352010] text-[#fef3c7] translate-y-[2px] z-10'
                                : 'bg-[#5c4024] border-[#352010] text-[#d6b992] hover:brightness-110'
                            }`}
                          >
                            {cat.label}
                          </button>
                        );
                      })}
                    </div>
                    <div className="inline-flex items-center gap-1.5 px-2 py-0.5 mb-0.5 bg-[#0f293a] border border-sky-500/60 text-[10px] font-bold text-sky-200">
                      <span>デバッグチェスト</span>
                      <span className="text-sky-400">· 開発モード専用</span>
                    </div>
                  </div>

                  {/* Main Chest Panel */}
                  <div className="ck-panel p-2.5 flex flex-col gap-2">
                    <div className="flex items-center justify-between gap-2 text-[11px] border-b border-[#4a3119] pb-1.5">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-[#fef3c7]">{activeCat.label}</span>
                        <span className="text-[#fde68a]/85">({activeCat.purpose})</span>
                      </div>
                      <span className="font-mono-num text-[10px] text-[#fde68a]">
                        {activeCat.items.length}種 · 左クリックで取得 / 右クリックで1個取得
                      </span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-1.5 max-h-[218px] overflow-y-auto pr-1">
                      {activeCat.items.map((entry) => {
                        const def = ITEMS[entry.itemId];
                        if (!def) return null;
                        const isHov =
                          hoverInfo?.kind === 'debugItem' && hoverInfo.itemId === entry.itemId;
                        const rarityBorder = getItemRarityBorder(entry.itemId);
                        return (
                          <button
                            key={entry.itemId}
                            type="button"
                            data-debug-item={entry.itemId}
                            onMouseEnter={() =>
                              setHoverInfo({
                                kind: 'debugItem',
                                itemId: entry.itemId,
                                grantCount: entry.count,
                              })
                            }
                            onMouseLeave={() =>
                              setHoverInfo((cur) =>
                                cur?.kind === 'debugItem' && cur.itemId === entry.itemId
                                  ? null
                                  : cur
                              )
                            }
                            onMouseDown={(e) => {
                              e.preventDefault();
                              if (e.button === 0) {
                                onGrantDebugItem?.(entry.itemId, entry.count);
                              } else if (e.button === 2) {
                                onGrantDebugItem?.(entry.itemId, 1);
                              }
                            }}
                            onContextMenu={(e) => e.preventDefault()}
                            className={`ck-panel-dark flex items-center gap-2 p-1.5 text-left cursor-pointer transition-all ${
                              isHov ? 'ring-1 ring-[#fef08a] brightness-115' : 'hover:brightness-110'
                            }`}
                          >
                            <div
                              style={{ borderColor: isHov ? '#fef08a' : rarityBorder }}
                              className="relative w-8 h-8 ck-slot flex items-center justify-center shrink-0"
                            >
                              <img
                                src={getItemIconUrl(entry.itemId)}
                                alt={def.name}
                                className="w-[72%] h-[72%] pixelated pointer-events-none"
                              />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="text-[11px] font-bold text-[#fef3c7] truncate leading-tight">
                                {def.name}
                              </div>
                              <div className="text-[10px] font-mono-num text-amber-300 leading-tight mt-0.5">
                                ×{entry.count}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              );
            })()}
          </div>
        ) : chestData ? (
          /* CHEST MODE (Matches Core Keeper Screenshot image_9e3ca7e1.png: Chest ONLY, NO title tab, NO Equip/Character/Crafting!) */
          <div className="w-full flex justify-center">
            <div className="inline-flex items-start gap-1.5">
              <div className="ck-panel p-2">
                  <div className="grid grid-cols-6 gap-1">
                    {chestData.slots.map((cs, ci) => {
                      const def = cs ? ITEMS[cs.itemId] : null;
                      const isHov = hoverInfo?.kind === 'chest' && hoverInfo.idx === ci;
                      const rarityBorder = cs ? getSlotRarityBorder(cs) : '#3b2613';
                      return (
                        <button
                          key={ci}
                          onMouseEnter={() => setHoverInfo({ kind: 'chest', idx: ci })}
                          onMouseLeave={() =>
                            setHoverInfo((cur) =>
                              cur?.kind === 'chest' && cur.idx === ci ? null : cur
                            )
                          }
                          onMouseDown={(e) => {
                            if (e.button === 0 && !cursorItem && cs && !e.shiftKey) {
                              dragOriginRef.current = `chest:${ci}`;
                            }
                            interactSlotMouse(
                              cs,
                              (next) => onSetChestSlot(chestData.key, ci, next),
                              e,
                              null,
                              ci
                            );
                          }}
                          onMouseUp={(e) => {
                            if (
                              e.button === 0 &&
                              cursorItem &&
                              dragOriginRef.current &&
                              dragOriginRef.current !== `chest:${ci}`
                            ) {
                              dragOriginRef.current = null;
                              interactSlotMouse(
                                cs,
                                (next) => onSetChestSlot(chestData.key, ci, next),
                                e,
                                null,
                                ci
                              );
                            }
                          }}
                          onContextMenu={(e) => e.preventDefault()}
                          style={{ borderColor: isHov ? '#fef08a' : rarityBorder }}
                          className={`relative w-9 h-9 sm:w-10 sm:h-10 md:w-[42px] md:h-[42px] ck-slot flex items-center justify-center cursor-pointer transition-all ${
                            isHov ? 'ring-1 ring-white brightness-115' : 'hover:brightness-110'
                          }`}
                        >
                          {cs && (
                            <>
                              <img
                                src={getSlotIconUrl(cs)}
                                alt={cs.dishData?.name ?? def?.name ?? ''}
                                className="w-[70%] h-[70%] pixelated pointer-events-none"
                              />
                              {cs.count > 1 && (
                                <span className="absolute bottom-0 right-1 text-[10px] font-mono-num font-bold text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.95)]">
                                  {cs.count}
                                </span>
                              )}
                              <SlotDurabilityBar dur={getSlotDurabilityState(cs.itemId, cs)} />
                            </>
                          )}
                        </button>
                      );
                    })}
                  </div>
              </div>

              {/* Right-Side Chest Utility Buttons matching image_9e3ca7e1.png */}
              <div className="flex flex-col gap-1 mt-0.5">
                <button
                  onClick={() => onSortChest(chestData.key)}
                  title="宝箱の中身を整理"
                  className="w-8 h-8 sm:w-9 sm:h-9 ck-panel-dark hover:brightness-110 flex items-center justify-center text-sky-300 cursor-pointer"
                >
                  <ArrowUpDown className="w-4 h-4" />
                </button>
                <button
                  onClick={() => onQuickStackToChest(chestData.key)}
                  title="手持ちの一致アイテムをこの宝箱へ収納"
                  className="w-8 h-8 sm:w-9 sm:h-9 ck-panel-dark hover:brightness-110 flex items-center justify-center text-amber-300 cursor-pointer"
                >
                  <ArrowDownToLine className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        ) : stationView && stationView !== 'SALVAGE_STATION' ? (
          /* CRAFTING STATION MODE: Centered Crafting UI ONLY (Character / Equipment / Skills / Souls hidden, no category switcher tabs) */
          <div className="w-full flex justify-center">
            {(() => {
              const renderCraftSlot = (r: CraftRecipe) => {
                const resDef = ITEMS[r.resultId];
                const craftable = canCraftRecipe(r);
                const isHov = hoverInfo?.kind === 'recipe' && hoverInfo.recipe.id === r.id;
                return (
                  <button
                    key={r.id}
                    onMouseEnter={() => setHoverInfo({ kind: 'recipe', recipe: r })}
                    onMouseLeave={() =>
                      setHoverInfo((cur) =>
                        cur?.kind === 'recipe' && cur.recipe.id === r.id ? null : cur
                      )
                    }
                    onClick={() => {
                      if (craftable) onCraft(r);
                    }}
                    className={`relative w-10 h-10 sm:w-11 sm:h-11 border-2 flex items-center justify-center transition-all ${
                      craftable
                        ? 'bg-[#785633] border-[#3b2613] shadow-[inset_1px_1px_0_#9b7247,inset_-1px_-1px_0_#593d21] hover:brightness-115 cursor-pointer'
                        : 'bg-[#533920] border-[#352010] shadow-[inset_1px_1px_0_#3f2a16] cursor-not-allowed'
                    } ${isHov ? '!border-[#fef08a] ring-1 ring-white brightness-110' : ''}`}
                  >
                    <img
                      src={getItemIconUrl(r.resultId)}
                      alt={resDef.name}
                      className={`w-7 h-7 pixelated pointer-events-none ${
                        craftable ? '' : 'opacity-45'
                      }`}
                    />
                    {r.resultCount > 1 && (
                      <span className="absolute bottom-0 right-1 text-[10px] font-mono-num font-bold text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.95)]">
                        {r.resultCount}
                      </span>
                    )}
                  </button>
                );
              };

              if (isWorkbenchStation && activeWorkbenchView) {
                const canSwitchTiers = accessibleWorkbenchTiers.length > 1;
                const currentTierIdx = accessibleWorkbenchTiers.indexOf(activeWorkbenchView);
                const safeIdx =
                  currentTierIdx >= 0 ? currentTierIdx : accessibleWorkbenchTiers.length - 1;
                const nextTier =
                  accessibleWorkbenchTiers[(safeIdx + 1) % accessibleWorkbenchTiers.length];
                const prevTier =
                  accessibleWorkbenchTiers[
                    (safeIdx - 1 + accessibleWorkbenchTiers.length) % accessibleWorkbenchTiers.length
                  ];

                const stepWorkbenchTier = (delta: 1 | -1) => {
                  if (!canSwitchTiers) return;
                  setStationView((cur) => {
                    const curIdx = cur ? accessibleWorkbenchTiers.indexOf(cur) : -1;
                    const baseIdx = curIdx >= 0 ? curIdx : accessibleWorkbenchTiers.length - 1;
                    const targetIdx =
                      (baseIdx + delta + accessibleWorkbenchTiers.length) %
                      accessibleWorkbenchTiers.length;
                    return accessibleWorkbenchTiers[targetIdx];
                  });
                  setHoverInfo(null);
                };

                return (
                  <div className="flex flex-wrap items-end justify-center gap-1.5 sm:gap-2">
                    {/* Left Vertical Workbench Tier Switcher (▲ / Icon / ▼) */}
                    <div className="inline-flex flex-col items-center shrink-0">
                      <div className="ck-panel p-1 flex flex-col items-center justify-between gap-1 shrink-0 min-h-[100px] sm:min-h-[108px] w-full">
                        <button
                          type="button"
                          disabled={!canSwitchTiers}
                          onClick={() => stepWorkbenchTier(1)}
                          title={
                            canSwitchTiers
                              ? `${STATION_INFO[nextTier].name}へ`
                              : '上位の作業台を設置すると切り替えできます'
                          }
                          aria-label="次の作業台へ"
                          className={`w-6 h-4 flex items-center justify-center transition-all ${
                            canSwitchTiers
                              ? 'text-emerald-400 hover:brightness-125 cursor-pointer'
                              : 'text-slate-500 opacity-35 cursor-not-allowed'
                          }`}
                        >
                          <svg viewBox="0 0 12 10" className="w-3.5 h-3" fill="currentColor">
                            <path d="M6 1L11 7H8V9H4V7H1L6 1Z" />
                          </svg>
                        </button>

                        <div
                          onMouseEnter={() =>
                            setHoverInfo({ kind: 'stationInfo', station: activeWorkbenchView })
                          }
                          onMouseLeave={() =>
                            setHoverInfo((cur) =>
                              cur?.kind === 'stationInfo' ? null : cur
                            )
                          }
                          title={STATION_INFO[activeWorkbenchView].name}
                          className="w-7 h-7 sm:w-8 sm:h-8 ck-slot flex items-center justify-center shrink-0"
                        >
                          <img
                            src={getItemIconUrl(STATION_INFO[activeWorkbenchView].itemId)}
                            alt={STATION_INFO[activeWorkbenchView].name}
                            className="w-5 h-5 sm:w-6 sm:h-6 pixelated pointer-events-none"
                          />
                        </div>

                        <button
                          type="button"
                          disabled={!canSwitchTiers}
                          onClick={() => stepWorkbenchTier(-1)}
                          title={
                            canSwitchTiers
                              ? `${STATION_INFO[prevTier].name}へ`
                              : '上位の作業台を設置すると切り替えできます'
                          }
                          aria-label="前の作業台へ"
                          className={`w-6 h-4 flex items-center justify-center transition-all ${
                            canSwitchTiers
                              ? 'text-emerald-400 hover:brightness-125 cursor-pointer'
                              : 'text-slate-500 opacity-35 cursor-not-allowed'
                          }`}
                        >
                          <svg viewBox="0 0 12 10" className="w-3.5 h-3" fill="currentColor">
                            <path d="M4 1H8V3H11L6 9L1 3H4V1Z" />
                          </svg>
                        </button>
                      </div>
                    </div>

                    {/* Side-by-Side Workbench Panels (道具 / 製作 / 基地) matching Core Keeper */}
                    {workbenchGroups.map((grp) => (
                      <div key={grp.key} className="inline-flex flex-col">
                        <div className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-[#936f47] border-2 border-b-0 border-[#352010] self-center">
                          <span className="text-[11px] font-bold text-[#fef3c7] drop-shadow-[0_1px_0_#2b180a]">
                            {grp.title}
                          </span>
                        </div>
                        <div className="ck-panel p-1.5 grid grid-cols-3 gap-1 content-start min-h-[100px] sm:min-h-[108px] max-h-[172px] overflow-y-auto pr-0.5">
                          {grp.recipes.map(renderCraftSlot)}
                        </div>
                      </div>
                    ))}
                  </div>
                );
              }

              if (isFurnaceStation(stationView) && hud.activeFurnace) {
                const furnace = hud.activeFurnace;
                const spec = FURNACE_STATION_SPECS[furnace.station];
                const progressPct =
                  furnace.smeltDuration > 0
                    ? Math.min(1, Math.max(0, furnace.progress / furnace.smeltDuration))
                    : 0;
                const isSmelting =
                  furnace.smeltDuration > 0 && Boolean(furnace.expectedOutputId);
                const remainingSec = isSmelting
                  ? Math.max(0, furnace.smeltDuration - furnace.progress)
                  : 0;
                const blockedByOutput = Boolean(
                  furnace.input &&
                    furnace.expectedOutputId &&
                    furnace.smeltDuration <= 0 &&
                    furnace.output &&
                    (furnace.output.itemId !== furnace.expectedOutputId ||
                      furnace.output.count >= ITEMS[furnace.expectedOutputId].maxStack)
                );
                const cursorValidInput = Boolean(
                  cursorItem && getFurnaceSmeltRule(furnace.station, cursorItem.itemId)
                );
                const cursorInvalidInput = Boolean(cursorItem && !cursorValidInput);
                const inHov = hoverInfo?.kind === 'furnaceInput';
                const outHov = hoverInfo?.kind === 'furnaceOutput';
                const inBorder = inHov
                  ? '#fef08a'
                  : cursorValidInput
                    ? '#fde047'
                    : '#232c38';
                const outBorder = outHov ? '#fef08a' : '#232c38';
                const clipId = `furnace-arrow-clip-${furnace.station}`;

                return (
                  <div className="inline-flex flex-col items-center">
                    {/* Attached top steel tab labeled strictly "精錬" matching Core Keeper */}
                    <div className="relative z-10 -mb-[2px] inline-flex items-center justify-center px-3 py-[2px] bg-[#7d8ea6] border-2 border-b-0 border-[#1e2631] shadow-[inset_2px_2px_0_#a9b8cc,inset_-2px_0_0_#5b697d] self-center">
                      <span className="text-[11px] font-pixel font-bold text-[#eef2f7] drop-shadow-[0_1px_0_#1e2631] tracking-wider whitespace-nowrap">
                        精錬
                      </span>
                    </div>

                    {/* Compact Core Keeper Steel-Slate Furnace Panel */}
                    <div
                      className="px-4 py-3 border-2 border-[#1e2631] flex flex-col items-center gap-2.5 min-w-[172px]"
                      style={{
                        backgroundColor: '#7d8ea6',
                        boxShadow:
                          'inset 2px 2px 0 #a9b8cc, inset -2px -2px 0 #5b697d, 0 8px 22px rgba(0, 0, 0, 0.62)',
                      }}
                    >
                      {/* Top Preview Row of Smeltable Outputs (lit ONLY when player owns matching raw ore/material) */}
                      <div className="flex items-center justify-center gap-3 px-0.5">
                        {spec.previewOutputs.map((outId) => {
                          const matchingRules = spec.rules.filter(
                            (rule) =>
                              rule.outputId === outId &&
                              Boolean(getFurnaceSmeltRule(furnace.station, rule.inputId))
                          );
                          const ownedRawCount = matchingRules.reduce(
                            (sum, rule) =>
                              sum + countFurnaceRawMaterial(rule.inputId, furnace.input),
                            0
                          );
                          const hasOwnedOre = ownedRawCount > 0;
                          const isPreviewHov =
                            hoverInfo?.kind === 'furnacePreview' &&
                            hoverInfo.itemId === outId;
                          return (
                            <div
                              key={outId}
                              data-furnace-preview={outId}
                              data-owned-ore={hasOwnedOre ? 'true' : 'false'}
                              data-owned-ore-count={ownedRawCount}
                              onMouseEnter={() =>
                                setHoverInfo({
                                  kind: 'furnacePreview',
                                  station: furnace.station,
                                  itemId: outId,
                                })
                              }
                              onMouseLeave={() =>
                                setHoverInfo((cur) =>
                                  cur?.kind === 'furnacePreview' && cur.itemId === outId
                                    ? null
                                    : cur
                                )
                              }
                              className={`w-7 h-7 sm:w-8 sm:h-8 flex items-center justify-center transition-all ${
                                isPreviewHov ? 'scale-110 brightness-115' : ''
                              }`}
                            >
                              <img
                                src={getItemIconUrl(outId)}
                                alt={ITEMS[outId].name}
                                className={`w-7 h-7 sm:w-8 sm:h-8 pixelated pointer-events-none transition-all ${
                                  hasOwnedOre
                                    ? 'opacity-100 brightness-105'
                                    : 'opacity-35 saturate-50 brightness-90'
                                }`}
                              />
                            </div>
                          );
                        })}
                      </div>

                      {/* Slot Row: [Input Slot] ▶ [Output Slot (with integrated remaining time)] */}
                      <div className="flex items-center justify-center gap-2.5">
                        {/* Left: Input Slot */}
                        <button
                          type="button"
                          aria-label="精錬入力スロット"
                          onMouseEnter={() => setHoverInfo({ kind: 'furnaceInput' })}
                          onMouseLeave={() =>
                            setHoverInfo((cur) => (cur?.kind === 'furnaceInput' ? null : cur))
                          }
                          onMouseDown={(e) => {
                            if (
                              e.button === 0 &&
                              !cursorItem &&
                              furnace.input &&
                              !e.shiftKey
                            ) {
                              dragOriginRef.current = 'furnaceInput';
                            }
                            interactFurnaceInputMouse(e);
                          }}
                          onMouseUp={(e) => {
                            if (
                              e.button === 0 &&
                              cursorItem &&
                              dragOriginRef.current &&
                              dragOriginRef.current !== 'furnaceInput'
                            ) {
                              dragOriginRef.current = null;
                              interactFurnaceInputMouse(e);
                            }
                          }}
                          onContextMenu={(e) => e.preventDefault()}
                          style={{
                            backgroundColor: '#4e5d70',
                            borderColor: inBorder,
                            boxShadow: 'inset 2px 2px 0 #394454, inset -1px -1px 0 #66778d',
                          }}
                          className={`relative w-11 h-11 sm:w-12 sm:h-12 border-2 flex items-center justify-center cursor-pointer transition-all ${
                            cursorValidInput ? 'ring-1 ring-amber-300' : ''
                          } ${inHov && cursorInvalidInput ? 'ring-1 ring-rose-400' : ''} ${
                            inHov && !cursorInvalidInput ? 'brightness-110' : 'hover:brightness-105'
                          }`}
                        >
                          {furnace.input && (
                            <>
                              <img
                                src={getItemIconUrl(furnace.input.itemId)}
                                alt={ITEMS[furnace.input.itemId].name}
                                className="w-[72%] h-[72%] pixelated pointer-events-none"
                              />
                              {furnace.input.count > 1 && (
                                <span className="absolute bottom-0.5 right-1 text-[11px] leading-none font-mono-num font-bold text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.95)]">
                                  {furnace.input.count}
                                </span>
                              )}
                            </>
                          )}
                        </button>

                        {/* Center Progress Arrow (▶) - strictly simple pixel arrow matching Core Keeper */}
                        <div
                          onMouseEnter={() => setHoverInfo({ kind: 'furnaceProgress' })}
                          onMouseLeave={() =>
                            setHoverInfo((cur) =>
                              cur?.kind === 'furnaceProgress' ? null : cur
                            )
                          }
                          data-furnace-arrow="true"
                          className="w-3.5 h-4 flex items-center justify-center shrink-0"
                        >
                          <svg viewBox="0 0 12 14" className="w-3 h-3.5 pixelated">
                            <defs>
                              <clipPath id={clipId}>
                                <rect
                                  x="0"
                                  y="0"
                                  width={12 * progressPct}
                                  height="14"
                                />
                              </clipPath>
                            </defs>
                            <path
                              d="M2 1 L10 7 L2 13 Z"
                              fill="#3b4758"
                              stroke="#232c38"
                              strokeWidth="1.5"
                              strokeLinejoin="miter"
                            />
                            {progressPct > 0 && (
                              <path
                                d="M2 1 L10 7 L2 13 Z"
                                fill="#f59e0b"
                                stroke="#fde047"
                                strokeWidth="0.75"
                                clipPath={`url(#${clipId})`}
                              />
                            )}
                          </svg>
                        </div>

                        {/* Right: Output Slot (take-only; integrates muted expected ingot + remaining time during smelting) */}
                        <button
                          type="button"
                          aria-label="精錬出力スロット"
                          onMouseEnter={() => setHoverInfo({ kind: 'furnaceOutput' })}
                          onMouseLeave={() =>
                            setHoverInfo((cur) => (cur?.kind === 'furnaceOutput' ? null : cur))
                          }
                          onMouseDown={(e) => {
                            if (
                              e.button === 0 &&
                              !cursorItem &&
                              furnace.output &&
                              !e.shiftKey
                            ) {
                              dragOriginRef.current = 'furnaceOutput';
                            }
                            interactFurnaceOutputMouse(e);
                          }}
                          onContextMenu={(e) => e.preventDefault()}
                          style={{
                            backgroundColor: '#6c7d94',
                            borderColor: outBorder,
                            boxShadow: 'inset 2px 2px 0 #556376, inset -1px -1px 0 #8294ad',
                          }}
                          className={`relative w-11 h-11 sm:w-12 sm:h-12 border-2 flex items-center justify-center transition-all ${
                            furnace.output ? 'cursor-pointer' : 'cursor-default'
                          } ${outHov && furnace.output ? 'brightness-110' : ''}`}
                        >
                          {furnace.output ? (
                            <>
                              <img
                                src={getItemIconUrl(furnace.output.itemId)}
                                alt={ITEMS[furnace.output.itemId].name}
                                className="w-[72%] h-[72%] pixelated pointer-events-none"
                              />
                              {furnace.output.count > 1 && (
                                <span className="absolute bottom-0.5 right-1 text-[11px] leading-none font-mono-num font-bold text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.95)]">
                                  {furnace.output.count}
                                </span>
                              )}
                            </>
                          ) : (
                            isSmelting &&
                            furnace.expectedOutputId && (
                              <img
                                src={getItemIconUrl(furnace.expectedOutputId)}
                                alt={ITEMS[furnace.expectedOutputId].name}
                                data-furnace-ghost-preview={furnace.expectedOutputId}
                                className="w-[72%] h-[72%] pixelated pointer-events-none opacity-45 saturate-75"
                              />
                            )
                          )}

                          {/* Integrated Remaining Time / Stopped Indicator on Output Side (no separate timer box) */}
                          {isSmelting ? (
                            <>
                              <span
                                data-furnace-remaining-time="true"
                                aria-label="残り精錬時間"
                                className="absolute top-0.5 right-1 text-[9px] leading-none font-mono-num font-bold text-[#fde68a] drop-shadow-[0_1px_1px_rgba(0,0,0,0.95)] pointer-events-none whitespace-nowrap"
                              >
                                {remainingSec.toFixed(1)}s
                              </span>
                              <span
                                aria-hidden="true"
                                className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#232c38]/45 pointer-events-none"
                              >
                                <span
                                  className="block h-full bg-amber-300/90 transition-[width] duration-75"
                                  style={{ width: `${Math.round(progressPct * 100)}%` }}
                                />
                              </span>
                            </>
                          ) : blockedByOutput ? (
                            <span
                              data-furnace-stopped="true"
                              aria-label="精錬停止"
                              className="absolute top-0.5 left-1 text-[9px] leading-none font-bold text-rose-200 drop-shadow-[0_1px_1px_rgba(0,0,0,0.95)] pointer-events-none whitespace-nowrap"
                            >
                              停止
                            </span>
                          ) : null}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              }

              if (stationView === 'COOKING_POT' && hud.activeCookingPot) {
                const pot = hud.activeCookingPot;
                const progressPct =
                  pot.cookDuration > 0
                    ? Math.min(1, Math.max(0, pot.progress / pot.cookDuration))
                    : 0;
                const isCooking = pot.cookDuration > 0 && Boolean(pot.expectedDish);
                const remainingSec = isCooking
                  ? Math.max(0, pot.cookDuration - pot.progress)
                  : 0;
                const blockedByOutput = pot.blockedByOutput;
                const cursorValidCookable = Boolean(
                  cursorItem && isCookableIngredient(cursorItem.itemId)
                );
                const cursorInvalidCookable = Boolean(cursorItem && !cursorValidCookable);

                const s1Hov = hoverInfo?.kind === 'cookingInput' && hoverInfo.slotIdx === 1;
                const s2Hov = hoverInfo?.kind === 'cookingInput' && hoverInfo.slotIdx === 2;
                const outHov = hoverInfo?.kind === 'cookingOutput';

                const s1Border = s1Hov
                  ? '#fef08a'
                  : cursorValidCookable
                    ? '#fde047'
                    : pot.slot1
                      ? getSlotRarityBorder(pot.slot1)
                      : '#3b2613';
                const s2Border = s2Hov
                  ? '#fef08a'
                  : cursorValidCookable
                    ? '#fde047'
                    : pot.slot2
                      ? getSlotRarityBorder(pot.slot2)
                      : '#3b2613';
                const outBorder = outHov
                  ? '#fef08a'
                  : pot.output
                    ? getSlotRarityBorder(pot.output)
                    : '#3b2613';

                const discoveredList = (hud.discoveredRecipes ?? []).filter((rk) =>
                  Boolean(parseRecipeKey(rk))
                );
                const filteredRecipes = discoveredList.filter((rk) => {
                  if (recipeCategoryFilter === 'ALL') return true;
                  const pair = parseRecipeKey(rk);
                  if (!pair) return false;
                  return (
                    getIngredientCategory(pair[0]) === recipeCategoryFilter ||
                    getIngredientCategory(pair[1]) === recipeCategoryFilter
                  );
                });

                const renderPotIngredientSlot = (
                  slotIdx: 1 | 2,
                  slot: InventorySlot | null,
                  isHov: boolean,
                  borderCol: string
                ) => (
                  <button
                    type="button"
                    aria-label={`調理食材スロット${slotIdx}`}
                    data-cooking-slot={slotIdx}
                    onMouseEnter={() => setHoverInfo({ kind: 'cookingInput', slotIdx })}
                    onMouseLeave={() =>
                      setHoverInfo((cur) =>
                        cur?.kind === 'cookingInput' && cur.slotIdx === slotIdx ? null : cur
                      )
                    }
                    onMouseDown={(e) => {
                      if (e.button === 0 && !cursorItem && slot && !e.shiftKey) {
                        dragOriginRef.current = `cookingInput:${slotIdx}`;
                      }
                      interactCookingPotInputMouse(slotIdx, e);
                    }}
                    onMouseUp={(e) => {
                      if (
                        e.button === 0 &&
                        cursorItem &&
                        dragOriginRef.current &&
                        dragOriginRef.current !== `cookingInput:${slotIdx}`
                      ) {
                        dragOriginRef.current = null;
                        interactCookingPotInputMouse(slotIdx, e);
                      }
                    }}
                    onContextMenu={(e) => e.preventDefault()}
                    style={{ borderColor: borderCol }}
                    className={`relative w-12 h-12 sm:w-[54px] sm:h-[54px] ck-slot flex items-center justify-center cursor-pointer transition-all ${
                      cursorValidCookable ? 'ring-1 ring-amber-300' : ''
                    } ${isHov && cursorInvalidCookable ? 'ring-1 ring-rose-400' : ''} ${
                      isHov && !cursorInvalidCookable ? 'brightness-110' : 'hover:brightness-105'
                    }`}
                  >
                    {slot && (
                      <>
                        <img
                          src={getSlotIconUrl(slot)}
                          alt={ITEMS[slot.itemId].name}
                          className="w-[74%] h-[74%] pixelated pointer-events-none"
                        />
                        {slot.count > 1 && (
                          <span className="absolute bottom-0.5 right-1 text-[11px] leading-none font-mono-num font-bold text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.95)]">
                            {slot.count}
                          </span>
                        )}
                      </>
                    )}
                  </button>
                );

                return (
                  <div
                    className={`relative flex flex-col lg:flex lg:flex-col lg:items-center lg:justify-end items-center justify-center gap-3 ${
                      cookingBookOpen ? 'lg:min-h-[256px] xl:min-h-[272px]' : ''
                    }`}
                  >
                    {/* Center: Core Keeper Warm Wood Cooking Pot Panel (stays centered above Hotbar even when Recipe Book opens on desktop) */}
                    <div className="inline-flex flex-col items-center shrink-0">
                      {/* Attached top wood tab labeled "調理" */}
                      <div className="relative z-10 -mb-[2px] inline-flex items-center justify-center px-4 py-[3px] bg-[#936f47] border-2 border-b-0 border-[#352010] shadow-[inset_2px_2px_0_#b88c5c,inset_-2px_0_0_#725232] self-center">
                        <span className="text-xs sm:text-[13px] font-pixel font-bold text-[#fef3c7] drop-shadow-[0_1px_0_#2b180a] tracking-wider whitespace-nowrap">
                          調理
                        </span>
                      </div>

                      <div className="ck-panel px-6 py-4 flex items-end gap-4">
                        {/* Left Column: Slot 1 + vertical/midpoint connector + Slot 2 */}
                        <div className="flex flex-col items-center">
                          {renderPotIngredientSlot(1, pot.slot1, s1Hov, s1Border)}

                          {/* Vertical connector line with midpoint branch pointing right to progress triangle */}
                          <div className="relative w-full h-5 flex items-center justify-center pointer-events-none">
                            <div className="w-[2px] h-full bg-[#352010]" />
                            <div className="absolute left-1/2 top-1/2 -translate-y-1/2 w-[calc(50%+16px)] h-[2px] bg-[#352010]" />
                          </div>

                          {renderPotIngredientSlot(2, pot.slot2, s2Hov, s2Border)}
                        </div>

                        {/* Center Progress Triangle (▶) aligned at vertical midpoint */}
                        <div
                          onMouseEnter={() => setHoverInfo({ kind: 'cookingProgress' })}
                          onMouseLeave={() =>
                            setHoverInfo((cur) =>
                              cur?.kind === 'cookingProgress' ? null : cur
                            )
                          }
                          data-cooking-arrow="true"
                          className="self-center w-4 h-5 flex items-center justify-center shrink-0"
                        >
                          <svg viewBox="0 0 12 14" className="w-3.5 h-4 pixelated">
                            <defs>
                              <clipPath id="cooking-arrow-clip">
                                <rect x="0" y="0" width={12 * progressPct} height="14" />
                              </clipPath>
                            </defs>
                            <path
                              d="M2 1 L10 7 L2 13 Z"
                              fill="#4e341b"
                              stroke="#2b180a"
                              strokeWidth="1.5"
                              strokeLinejoin="miter"
                            />
                            {progressPct > 0 && (
                              <path
                                d="M2 1 L10 7 L2 13 Z"
                                fill="#f59e0b"
                                stroke="#fde047"
                                strokeWidth="0.75"
                                clipPath="url(#cooking-arrow-clip)"
                              />
                            )}
                          </svg>
                        </div>

                        {/* Right Column: Green Recipe Book button directly above Output Slot */}
                        <div className="flex flex-col items-center gap-3.5">
                          <button
                            type="button"
                            aria-label="レシピブック"
                            data-cooking-book-toggle="true"
                            onMouseEnter={() => setHoverInfo({ kind: 'cookingBookToggle' })}
                            onMouseLeave={() =>
                              setHoverInfo((cur) =>
                                cur?.kind === 'cookingBookToggle' ? null : cur
                              )
                            }
                            onClick={() => setCookingBookOpen((v) => !v)}
                            className={`w-8 h-8 border-2 flex items-center justify-center cursor-pointer transition-all ${
                              cookingBookOpen
                                ? 'bg-[#16a34a] border-[#fef08a] text-white ring-1 ring-white'
                                : 'bg-[#1f6b3a] border-[#143d22] text-[#d1fae5] hover:brightness-115'
                            }`}
                            style={{
                              boxShadow: cookingBookOpen
                                ? 'inset 1px 1px 0 #4ade80'
                                : 'inset 1px 1px 0 #2e8c4f, inset -1px -1px 0 #144827',
                            }}
                          >
                            <BookOpen className="w-4 h-4 pointer-events-none" />
                          </button>

                          <button
                            type="button"
                            aria-label="調理出力スロット"
                            data-cooking-output="true"
                            onMouseEnter={() => setHoverInfo({ kind: 'cookingOutput' })}
                            onMouseLeave={() =>
                              setHoverInfo((cur) =>
                                cur?.kind === 'cookingOutput' ? null : cur
                              )
                            }
                            onMouseDown={(e) => {
                              if (e.button === 0 && !cursorItem && pot.output && !e.shiftKey) {
                                dragOriginRef.current = 'cookingOutput';
                              }
                              interactCookingPotOutputMouse(e);
                            }}
                            onContextMenu={(e) => e.preventDefault()}
                            style={{ borderColor: outBorder }}
                            className={`relative w-12 h-12 sm:w-[54px] sm:h-[54px] ck-slot flex items-center justify-center transition-all ${
                              pot.output ? 'cursor-pointer' : 'cursor-default'
                            } ${outHov && pot.output ? 'brightness-110' : ''}`}
                          >
                            {pot.output ? (
                              <>
                                <img
                                  src={getSlotIconUrl(pot.output)}
                                  alt={pot.output.dishData?.name ?? ITEMS[pot.output.itemId].name}
                                  className="w-[74%] h-[74%] pixelated pointer-events-none"
                                />
                                {pot.output.count > 1 && (
                                  <span className="absolute bottom-0.5 right-1 text-[11px] leading-none font-mono-num font-bold text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.95)]">
                                    {pot.output.count}
                                  </span>
                                )}
                              </>
                            ) : (
                              isCooking &&
                              pot.expectedDish && (
                                <img
                                  src={getCookedDishIconUrl(pot.expectedDish)}
                                  alt={pot.expectedDish.name}
                                  data-cooking-ghost-preview={pot.expectedDish.dishKey}
                                  className="w-[74%] h-[74%] pixelated pointer-events-none opacity-45 saturate-75"
                                />
                              )
                            )}

                            {isCooking ? (
                              <>
                                <span
                                  data-cooking-remaining-time="true"
                                  aria-label="残り調理時間"
                                  className="absolute top-0.5 right-1 text-[9px] leading-none font-mono-num font-bold text-[#fde68a] drop-shadow-[0_1px_1px_rgba(0,0,0,0.95)] pointer-events-none whitespace-nowrap"
                                >
                                  {remainingSec.toFixed(1)}s
                                </span>
                                <span
                                  aria-hidden="true"
                                  className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#352010]/60 pointer-events-none"
                                >
                                  <span
                                    className="block h-full bg-amber-300/90 transition-[width] duration-75"
                                    style={{ width: `${Math.round(progressPct * 100)}%` }}
                                  />
                                </span>
                              </>
                            ) : blockedByOutput ? (
                              <span
                                data-cooking-stopped="true"
                                aria-label="調理停止"
                                className="absolute top-0.5 left-1 text-[9px] leading-none font-bold text-rose-200 drop-shadow-[0_1px_1px_rgba(0,0,0,0.95)] pointer-events-none whitespace-nowrap"
                              >
                                停止
                              </span>
                            ) : null}
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Right: Toggleable Recipe Book Drawer ("レシピ(N)") anchored cleanly to the right of Cooking Pot on desktop */}
                    {cookingBookOpen && (
                      <div
                        data-cooking-recipe-book="true"
                        className="flex items-stretch shrink-0 lg:absolute lg:left-full lg:bottom-0 lg:ml-2.5 xl:ml-4"
                      >
                        {/* Integrated Full-Height Left Category Rail (すべて / 作物 / 魚) */}
                        <div className="self-stretch bg-[#5c4024] border-2 border-r-0 border-[#352010] p-1.5 flex flex-col justify-start gap-1.5 shadow-[inset_1px_1px_0_#7d5935,inset_-1px_-1px_0_#3d2916] -mr-[2px] z-10">
                          <button
                            type="button"
                            aria-label="すべて"
                            data-recipe-filter="ALL"
                            onClick={() => setRecipeCategoryFilter('ALL')}
                            title="すべて"
                            className={`w-10 h-10 xl:w-11 xl:h-11 border-2 flex items-center justify-center cursor-pointer transition-all ${
                              recipeCategoryFilter === 'ALL'
                                ? 'bg-[#936f47] border-[#fef08a] text-[#fef3c7] shadow-[inset_2px_2px_0_#b88c5c,inset_-1px_-1px_0_#725232]'
                                : 'bg-[#4e341b] border-[#352010] text-[#d6b992] opacity-85 hover:opacity-100 hover:brightness-110 shadow-[inset_1px_1px_0_#382310]'
                            }`}
                          >
                            <UtensilsCrossed className="w-5 h-5 xl:w-6 xl:h-6 pointer-events-none" />
                          </button>
                          <button
                            type="button"
                            aria-label="作物"
                            data-recipe-filter="PLANT"
                            onClick={() => setRecipeCategoryFilter('PLANT')}
                            title="作物"
                            className={`w-10 h-10 xl:w-11 xl:h-11 border-2 flex items-center justify-center cursor-pointer transition-all ${
                              recipeCategoryFilter === 'PLANT'
                                ? 'bg-[#936f47] border-[#fef08a] text-[#fef3c7] shadow-[inset_2px_2px_0_#b88c5c,inset_-1px_-1px_0_#725232]'
                                : 'bg-[#4e341b] border-[#352010] text-[#d6b992] opacity-85 hover:opacity-100 hover:brightness-110 shadow-[inset_1px_1px_0_#382310]'
                            }`}
                          >
                            <img
                              src={getItemIconUrl('heart_berry')}
                              alt="作物"
                              className="w-6 h-6 xl:w-7 xl:h-7 pixelated pointer-events-none"
                            />
                          </button>
                          <button
                            type="button"
                            aria-label="魚"
                            data-recipe-filter="FISH"
                            onClick={() => setRecipeCategoryFilter('FISH')}
                            title="魚"
                            className={`w-10 h-10 xl:w-11 xl:h-11 border-2 flex items-center justify-center cursor-pointer transition-all ${
                              recipeCategoryFilter === 'FISH'
                                ? 'bg-[#936f47] border-[#fef08a] text-[#fef3c7] shadow-[inset_2px_2px_0_#b88c5c,inset_-1px_-1px_0_#725232]'
                                : 'bg-[#4e341b] border-[#352010] text-[#d6b992] opacity-85 hover:opacity-100 hover:brightness-110 shadow-[inset_1px_1px_0_#382310]'
                            }`}
                          >
                            <img
                              src={getItemIconUrl('orange_cave_guppy')}
                              alt="魚"
                              className="w-6 h-6 xl:w-7 xl:h-7 pixelated pointer-events-none"
                            />
                          </button>
                        </div>

                        {/* Recipe Book Drawer Body */}
                        <div className="ck-panel p-2 xl:p-2.5 w-[258px] sm:w-[294px] xl:w-[324px]">
                          <div className="text-center text-xs sm:text-sm font-bold text-[#fef3c7] drop-shadow-[0_1px_0_#2b180a] pb-1 mb-1.5">
                            レシピ({filteredRecipes.length}
                            {recipeCategoryFilter !== 'ALL' ? `/${discoveredList.length}` : ''})
                          </div>

                          <div className="bg-[#765330]/55 border-2 border-[#3b2613] p-1.5 xl:p-2 shadow-[inset_1px_1px_0_#4a311a]">
                            {filteredRecipes.length === 0 ? (
                              <div className="h-[172px] sm:h-[194px] xl:h-[210px] max-h-[34vh] px-3 flex items-center justify-center text-center text-xs text-[#e7cba3] leading-relaxed">
                                {discoveredList.length === 0
                                  ? '食材を調理するとレシピが記録されます'
                                  : '該当カテゴリのレシピはまだありません'}
                              </div>
                            ) : (
                              <div className="grid grid-cols-5 gap-1 sm:gap-1.5 content-start h-[172px] sm:h-[194px] xl:h-[210px] max-h-[34vh] overflow-y-auto pr-0.5">
                                {filteredRecipes.map((recipeKey) => {
                                  const pair = parseRecipeKey(recipeKey);
                                  if (!pair) return null;
                                  const resolved = resolveCookedDish(pair[0], pair[1], {
                                    cookingSkill: hud.skills.cooking,
                                  });
                                  if (!resolved) return null;
                                  const countA = countCookingIngredientInPotAndOwned(pair[0]);
                                  const countB = countCookingIngredientInPotAndOwned(pair[1]);
                                  const craftable =
                                    pair[0] === pair[1] ? countA >= 2 : countA >= 1 && countB >= 1;
                                  const isHov =
                                    hoverInfo?.kind === 'cookingRecipe' &&
                                    hoverInfo.recipeKey === recipeKey;
                                  const dishBorder = isHov
                                    ? '#fef08a'
                                    : craftable
                                      ? '#22c55e'
                                      : '#352010';
                                  return (
                                    <button
                                      key={recipeKey}
                                      type="button"
                                      data-cooking-recipe-key={recipeKey}
                                      data-recipe-craftable={craftable ? 'true' : 'false'}
                                      onMouseEnter={() =>
                                        setHoverInfo({ kind: 'cookingRecipe', recipeKey })
                                      }
                                      onMouseLeave={() =>
                                        setHoverInfo((cur) =>
                                          cur?.kind === 'cookingRecipe' &&
                                          cur.recipeKey === recipeKey
                                            ? null
                                            : cur
                                        )
                                      }
                                      onClick={() => onInsertCookingRecipe(pot.key, recipeKey)}
                                      style={{ borderColor: dishBorder }}
                                      className={`relative w-10 h-10 sm:w-11 sm:h-11 xl:w-12 xl:h-12 border-2 flex items-center justify-center transition-all cursor-pointer ${
                                        craftable
                                          ? 'bg-[#785633] shadow-[inset_1px_1px_0_#9b7247,inset_-1px_-1px_0_#593d21] hover:brightness-115'
                                          : 'bg-[#533920] shadow-[inset_1px_1px_0_#3f2a16] hover:brightness-110'
                                      } ${isHov ? 'ring-1 ring-white brightness-110' : ''}`}
                                    >
                                      <img
                                        src={getCookedDishIconUrl(resolved.dishData)}
                                        alt={resolved.dishData.name}
                                        className={`w-7 h-7 sm:w-8 sm:h-8 pixelated pointer-events-none ${
                                          craftable ? '' : 'opacity-45'
                                        }`}
                                      />
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              }

              if (isBossStatueStation(stationView)) {
                const meta = BOSS_STATUE_META[stationView];
                const activated = Boolean(hud.activatedStatues?.[meta.key]);
                const ownsMatchingRelic = countOwned(meta.relic, 'NONE') > 0;
                const cursorMatchesRelic = cursorItem?.itemId === meta.relic;
                const cursorWrongRelic = Boolean(cursorItem && cursorItem.itemId !== meta.relic);
                const isSocketHov =
                  hoverInfo?.kind === 'statueSocket' && hoverInfo.station === stationView;
                const lineColor = activated ? '#38bdf8' : '#536582';
                const lineHighlight = activated ? '#bae6fd' : '#96abc9';

                const handleSocketInteract = (e: React.MouseEvent) => {
                  e.preventDefault();
                  if (e.button !== 0 || activated) return;
                  if (cursorItem) {
                    if (cursorItem.itemId !== meta.relic) {
                      // Reject wrong item without modifying cursorItem
                      onActivateBossStatue?.(stationView, 'cursor', cursorItem.itemId);
                      return;
                    }
                    const ok = onActivateBossStatue?.(stationView, 'cursor', cursorItem.itemId);
                    if (ok) {
                      const rem = cursorItem.count - 1;
                      setCursorItem(rem > 0 ? cloneInventorySlot(cursorItem, rem) : null);
                    }
                    return;
                  }
                  onActivateBossStatue?.(stationView, 'inventory');
                };

                const slotCoords: Array<{ left: number; top: number }> = [
                  { left: 10, top: 28 },
                  { left: 84, top: 56 },
                  { left: 158, top: 28 },
                ];

                return (
                  <div
                    data-boss-statue-modal={stationView}
                    data-statue-activated={activated ? 'true' : 'false'}
                    className="inline-flex flex-col items-center select-none"
                  >
                    {/* Protruding top steel-blue title tab matching official screenshots */}
                    <div className="relative z-10 -mb-[2px] inline-flex items-center justify-center px-3.5 py-[3px] bg-[#7890b5] border-2 border-b-0 border-[#243044] shadow-[inset_2px_2px_0_#a9c0e3,inset_-2px_0_0_#4a5e7d] self-center">
                      <span className="text-[12px] sm:text-[13px] font-pixel font-bold text-[#2b394f] drop-shadow-[0_1px_0_#b9cde8] tracking-wider whitespace-nowrap">
                        {meta.title}
                      </span>
                    </div>

                    {/* Main steel-blue altar panel */}
                    <div className="ck-panel-blue w-[248px] sm:w-[264px] pt-3 pb-3.5 px-3 flex flex-col items-center">
                      {/* Top-center Relic Socket */}
                      <button
                        type="button"
                        data-statue-socket={stationView}
                        aria-label={`${meta.statueName}の起動スロット`}
                        onMouseEnter={() =>
                          setHoverInfo({ kind: 'statueSocket', station: stationView })
                        }
                        onMouseLeave={() =>
                          setHoverInfo((cur) =>
                            cur?.kind === 'statueSocket' && cur.station === stationView
                              ? null
                              : cur
                          )
                        }
                        onMouseDown={handleSocketInteract}
                        onMouseUp={(e) => {
                          if (
                            e.button === 0 &&
                            cursorItem &&
                            dragOriginRef.current &&
                            dragOriginRef.current !== 'statueSocket'
                          ) {
                            dragOriginRef.current = null;
                            handleSocketInteract(e);
                          }
                        }}
                        onClick={(e) => {
                          if (e.detail === 0) {
                            handleSocketInteract(e);
                          }
                        }}
                        onContextMenu={(e) => e.preventDefault()}
                        className={`relative w-10 h-10 flex items-center justify-center transition-all ${
                          activated
                            ? 'cursor-default drop-shadow-[0_0_8px_rgba(56,189,248,0.85)]'
                            : cursorMatchesRelic
                              ? 'cursor-pointer ring-2 ring-[#fef08a] bg-[#38bdf8]/20'
                              : cursorWrongRelic
                                ? 'cursor-not-allowed opacity-90'
                                : ownsMatchingRelic
                                  ? 'cursor-pointer hover:brightness-115'
                                  : 'cursor-pointer hover:brightness-110'
                        } ${isSocketHov && !activated ? 'brightness-115 scale-[1.03]' : ''}`}
                      >
                        <BossStatueSocketHole station={stationView} activated={activated} />
                        {activated && (
                          <img
                            src={getItemIconUrl(meta.relic)}
                            alt={ITEMS[meta.relic].name}
                            className="absolute w-7 h-7 pixelated pointer-events-none drop-shadow-[0_0_4px_rgba(125,211,252,0.9)]"
                          />
                        )}
                      </button>

                      {/* 3-branch circuit lines + 3 staggered V-shape altar slots */}
                      <div className="relative w-[216px] h-[112px] -mt-0.5">
                        <svg
                          viewBox="0 0 216 112"
                          className="absolute inset-0 w-full h-full pointer-events-none"
                        >
                          {/* Subtle bevel shadow line underneath */}
                          <path
                            d="M108 0 L108 56 M92 5 L64 5 L34 28 M124 5 L152 5 L182 28"
                            stroke={lineHighlight}
                            strokeWidth="2.5"
                            fill="none"
                            opacity="0.45"
                            transform="translate(0, 1)"
                          />
                          {/* Primary circuit path */}
                          <path
                            d="M108 0 L108 56 M92 4 L64 4 L34 28 M124 4 L152 4 L182 28"
                            stroke={lineColor}
                            strokeWidth="2.5"
                            fill="none"
                          />
                        </svg>

                        {[0, 1, 2].map((slotIdx) => {
                          const pos = slotCoords[slotIdx];
                          if (!activated) {
                            const isSealedHov =
                              hoverInfo?.kind === 'statueSealedSlot' &&
                              hoverInfo.station === stationView &&
                              hoverInfo.slotIdx === slotIdx;
                            return (
                              <button
                                key={slotIdx}
                                type="button"
                                data-statue-sealed={slotIdx}
                                aria-label={`封印された祭壇スロット ${slotIdx + 1}`}
                                onMouseEnter={() =>
                                  setHoverInfo({
                                    kind: 'statueSealedSlot',
                                    station: stationView,
                                    slotIdx,
                                  })
                                }
                                onMouseLeave={() =>
                                  setHoverInfo((cur) =>
                                    cur?.kind === 'statueSealedSlot' &&
                                    cur.station === stationView &&
                                    cur.slotIdx === slotIdx
                                      ? null
                                      : cur
                                  )
                                }
                                style={{ left: pos.left, top: pos.top }}
                                className={`absolute w-12 h-12 p-0 cursor-default transition-all ${
                                  isSealedHov ? 'brightness-110' : ''
                                }`}
                              >
                                <CrackedStoneSlotVisual />
                              </button>
                            );
                          }

                          const recipe = stationRecipes[slotIdx];
                          if (recipe) {
                            const resDef = ITEMS[recipe.resultId];
                            const craftable = canCraftRecipe(recipe);
                            const isHov =
                              hoverInfo?.kind === 'recipe' && hoverInfo.recipe.id === recipe.id;
                            return (
                              <button
                                key={recipe.id}
                                type="button"
                                data-statue-craft-slot={slotIdx}
                                data-statue-recipe-id={recipe.id}
                                aria-label={resDef.name}
                                onMouseEnter={() =>
                                  setHoverInfo({ kind: 'recipe', recipe })
                                }
                                onMouseLeave={() =>
                                  setHoverInfo((cur) =>
                                    cur?.kind === 'recipe' && cur.recipe.id === recipe.id
                                      ? null
                                      : cur
                                  )
                                }
                                onClick={() => {
                                  if (craftable) onCraft(recipe);
                                }}
                                style={{ left: pos.left, top: pos.top }}
                                className={`absolute w-12 h-12 ck-slot-blue flex items-center justify-center transition-all ${
                                  craftable
                                    ? 'hover:brightness-115 cursor-pointer'
                                    : 'cursor-not-allowed'
                                } ${
                                  isHov
                                    ? '!border-[#fef08a] ring-1 ring-white brightness-110'
                                    : ''
                                }`}
                              >
                                <img
                                  src={getItemIconUrl(recipe.resultId)}
                                  alt={resDef.name}
                                  className={`w-8 h-8 pixelated pointer-events-none ${
                                    craftable ? '' : 'opacity-45'
                                  }`}
                                />
                                {recipe.resultCount > 1 && (
                                  <span className="absolute bottom-0.5 right-1 text-[10px] font-mono-num font-bold text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.95)]">
                                    {recipe.resultCount}
                                  </span>
                                )}
                              </button>
                            );
                          }

                          const unimplIdx = slotIdx - stationRecipes.length;
                          const unimplName =
                            meta.unimplementedSlots[unimplIdx] ?? `祭壇レシピ ${slotIdx + 1}`;
                          const isUnimplHov =
                            hoverInfo?.kind === 'statueUnimplementedSlot' &&
                            hoverInfo.station === stationView &&
                            hoverInfo.slotName === unimplName;
                          return (
                            <button
                              key={`unimpl-${slotIdx}`}
                              type="button"
                              data-statue-unimplemented-slot={slotIdx}
                              aria-label={`${unimplName}（未実装）`}
                              onMouseEnter={() =>
                                setHoverInfo({
                                  kind: 'statueUnimplementedSlot',
                                  station: stationView,
                                  slotName: unimplName,
                                })
                              }
                              onMouseLeave={() =>
                                setHoverInfo((cur) =>
                                  cur?.kind === 'statueUnimplementedSlot' &&
                                  cur.station === stationView &&
                                  cur.slotName === unimplName
                                    ? null
                                    : cur
                                )
                              }
                              style={{ left: pos.left, top: pos.top }}
                              className={`absolute w-12 h-12 ck-slot-blue flex items-center justify-center opacity-70 cursor-not-allowed transition-all ${
                                isUnimplHov ? '!border-sky-300 brightness-110' : ''
                              }`}
                            >
                              <Lock className="w-4 h-4 text-[#8ea4c7]/70 pointer-events-none" />
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                );
              }

              const colClass =
                stationRecipes.length <= 1
                  ? 'grid-cols-1'
                  : stationRecipes.length === 2
                    ? 'grid-cols-2'
                    : 'grid-cols-3';

              return (
                <div className="inline-flex flex-col">
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 bg-[#936f47] border-2 border-b-0 border-[#352010] self-center">
                    <img
                      src={getItemIconUrl(STATION_INFO[stationView].itemId)}
                      alt={STATION_INFO[stationView].name}
                      className="w-3.5 h-3.5 pixelated shrink-0"
                    />
                    <span className="text-[11px] font-bold text-[#fef3c7] drop-shadow-[0_1px_0_#2b180a] whitespace-nowrap">
                      {STATION_INFO[stationView].name}
                    </span>
                  </div>
                  <div className="ck-panel p-1.5 flex flex-col items-center gap-1">
                    <div className={`grid ${colClass} gap-1 max-h-[172px] overflow-y-auto pr-0.5`}>
                      {stationRecipes.map(renderCraftSlot)}
                    </div>
                    {stationView === 'TABLE_SAW' && (
                      <div
                        className={`text-[10px] font-bold ${
                          hud.tableSawPowered ? 'text-emerald-300' : 'text-rose-300'
                        }`}
                      >
                        {hud.tableSawPowered
                          ? '電力: 供給中'
                          : '電力未接続（発電機を隣接または電線で接続）'}
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}
          </div>
        ) : (
          /* NORMAL INVENTORY MODE OR SALVAGE_STATION: [Left Handcraft OR Salvage+Repair Panels] + [Anchored Equip / Skills / Souls Right] */
          <div
            className={`w-full ${
              stationView === 'SALVAGE_STATION'
                ? 'md:w-auto justify-center gap-2.5 md:min-h-[268px]'
                : 'md:w-[518px] justify-between gap-3 md:gap-2 md:h-[268px]'
            } flex flex-col md:flex-row items-center md:items-end`}
          >
            {stationView === 'SALVAGE_STATION' && hud.activeSalvageStation ? (
              (() => {
                const st = hud.activeSalvageStation;
                const hasSalvageable = st.slots.some(
                  (sl) => sl && sl.count > 0 && canSalvageItem(sl.itemId).ok
                );
                const cursorValidSalvage = Boolean(
                  cursorItem && canSalvageItem(cursorItem.itemId).ok
                );
                const cursorInvalidSalvage = Boolean(cursorItem && !cursorValidSalvage);
                return (
                  <div
                    data-salvage-station-panels="true"
                    className="flex flex-wrap sm:flex-nowrap items-end justify-center gap-2.5 shrink-0"
                  >
                    {/* LEFT STEEL-BLUE PANEL: 分解 (3x2 slots + wide grey Salvage button) */}
                    <div className="inline-flex flex-col items-center">
                      <div className="relative z-10 -mb-[2px] inline-flex items-center justify-center px-3 py-[2px] bg-[#7890b5] border-2 border-b-0 border-[#243044] shadow-[inset_2px_2px_0_#a9c0e3,inset_-2px_0_0_#4a5e7d] self-center">
                        <span className="text-[11px] font-pixel font-bold text-[#eef2f7] drop-shadow-[0_1px_0_#1e2631] tracking-wider whitespace-nowrap">
                          分解
                        </span>
                      </div>

                      <div className="ck-panel-blue p-2.5 flex flex-col items-center gap-2">
                        <div className="grid grid-cols-3 gap-1">
                          {st.slots.map((sl, sIdx) => {
                            const isHov =
                              hoverInfo?.kind === 'salvageSlot' && hoverInfo.slotIdx === sIdx;
                            const dur = sl ? getSlotDurabilityState(sl.itemId, sl) : null;
                            const border = isHov
                              ? '#fef08a'
                              : cursorValidSalvage
                                ? '#7dd3fc'
                                : sl
                                  ? getSlotRarityBorder(sl)
                                  : '#2a374d';
                            return (
                              <button
                                key={sIdx}
                                type="button"
                                data-salvage-slot={sIdx}
                                aria-label={`分解スロット${sIdx + 1}`}
                                onMouseEnter={() =>
                                  setHoverInfo({ kind: 'salvageSlot', slotIdx: sIdx })
                                }
                                onMouseLeave={() =>
                                  setHoverInfo((cur) =>
                                    cur?.kind === 'salvageSlot' && cur.slotIdx === sIdx
                                      ? null
                                      : cur
                                  )
                                }
                                onMouseDown={(e) => {
                                  if (e.button === 0 && e.shiftKey && !cursorItem) {
                                    e.preventDefault();
                                    if (sl) onShiftCollectSalvageSlot(st.key, sIdx);
                                    return;
                                  }
                                  if (e.button === 0 && !cursorItem && sl && !e.shiftKey) {
                                    dragOriginRef.current = `salvage:${sIdx}`;
                                  }
                                  interactSlotMouse(
                                    sl,
                                    (next) => onSetSalvageSlot(st.key, sIdx, next),
                                    e,
                                    null,
                                    null
                                  );
                                }}
                                onMouseUp={(e) => {
                                  if (
                                    e.button === 0 &&
                                    cursorItem &&
                                    dragOriginRef.current &&
                                    dragOriginRef.current !== `salvage:${sIdx}`
                                  ) {
                                    dragOriginRef.current = null;
                                    interactSlotMouse(
                                      sl,
                                      (next) => onSetSalvageSlot(st.key, sIdx, next),
                                      e,
                                      null,
                                      null
                                    );
                                  }
                                }}
                                onContextMenu={(e) => e.preventDefault()}
                                style={{ borderColor: border }}
                                className={`relative w-11 h-11 sm:w-12 sm:h-12 ck-slot-blue flex items-center justify-center cursor-pointer transition-all ${
                                  isHov && cursorInvalidSalvage ? 'ring-1 ring-rose-400' : ''
                                } ${isHov && !cursorInvalidSalvage ? 'brightness-115' : 'hover:brightness-110'}`}
                              >
                                {sl && (
                                  <>
                                    <img
                                      src={getSlotIconUrl(sl)}
                                      alt={ITEMS[sl.itemId].name}
                                      className={`w-[72%] h-[72%] pixelated pointer-events-none ${
                                        dur?.isBroken ? 'opacity-50 grayscale' : ''
                                      }`}
                                    />
                                    {sl.count > 1 && (
                                      <span className="absolute bottom-0.5 right-1 text-[10px] leading-none font-mono-num font-bold text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.95)]">
                                        {sl.count}
                                      </span>
                                    )}
                                    <SlotDurabilityBar dur={dur} />
                                  </>
                                )}
                              </button>
                            );
                          })}
                        </div>

                        {/* Wide Grey Salvage Button matching Core Keeper 修理台.webp */}
                        <button
                          type="button"
                          data-salvage-execute="true"
                          aria-label="分解を実行"
                          disabled={!hasSalvageable}
                          onMouseEnter={() => setHoverInfo({ kind: 'salvageAction' })}
                          onMouseLeave={() =>
                            setHoverInfo((cur) =>
                              cur?.kind === 'salvageAction' ? null : cur
                            )
                          }
                          onClick={() => onExecuteSalvage(st.key)}
                          className={`w-full h-9 border-2 flex items-center justify-center gap-1.5 transition-all ${
                            hasSalvageable
                              ? 'bg-[#8f9aa9] border-[#243044] shadow-[inset_2px_2px_0_#c6d0dc,inset_-2px_-2px_0_#5d6775] hover:brightness-110 active:translate-y-[1px] cursor-pointer'
                              : 'bg-[#697587] border-[#243044] shadow-[inset_1px_1px_0_#808c9e] opacity-70 cursor-not-allowed'
                          }`}
                        >
                          <BrokenSwordIcon className="w-7 h-4" />
                        </button>
                      </div>
                    </div>

                    {/* MIDDLE STEEL-BLUE PANEL: 修理 (Blue Hammer Repair + Yellow Hammer Reinforce) */}
                    <div className="inline-flex flex-col items-center">
                      <div className="relative z-10 -mb-[2px] inline-flex items-center justify-center px-3 py-[2px] bg-[#7890b5] border-2 border-b-0 border-[#243044] shadow-[inset_2px_2px_0_#a9c0e3,inset_-2px_0_0_#4a5e7d] self-center">
                        <span className="text-[11px] font-pixel font-bold text-[#eef2f7] drop-shadow-[0_1px_0_#1e2631] tracking-wider whitespace-nowrap">
                          修理
                        </span>
                      </div>

                      <div className="ck-panel-blue p-2.5 flex items-center gap-1.5">
                        <button
                          type="button"
                          data-salvage-mode="REPAIR"
                          aria-label="修理"
                          onMouseEnter={() => setHoverInfo({ kind: 'repairModeBtn' })}
                          onMouseLeave={() =>
                            setHoverInfo((cur) =>
                              cur?.kind === 'repairModeBtn' ? null : cur
                            )
                          }
                          onClick={() =>
                            setSalvageMode((cur) => (cur === 'REPAIR' ? 'NONE' : 'REPAIR'))
                          }
                          className={`w-11 h-11 sm:w-12 sm:h-12 ck-slot-blue flex items-center justify-center cursor-pointer transition-all ${
                            salvageMode === 'REPAIR'
                              ? 'ring-2 ring-sky-300 bg-[#3a5980] brightness-115'
                              : 'hover:brightness-115'
                          }`}
                        >
                          <PixelHammerIcon headColor="#38bdf8" highlightColor="#bae6fd" />
                        </button>

                        <button
                          type="button"
                          data-salvage-mode="REINFORCE"
                          aria-label="強化"
                          onMouseEnter={() => setHoverInfo({ kind: 'reinforceModeBtn' })}
                          onMouseLeave={() =>
                            setHoverInfo((cur) =>
                              cur?.kind === 'reinforceModeBtn' ? null : cur
                            )
                          }
                          onClick={() =>
                            setSalvageMode((cur) => (cur === 'REINFORCE' ? 'NONE' : 'REINFORCE'))
                          }
                          className={`w-11 h-11 sm:w-12 sm:h-12 ck-slot-blue flex items-center justify-center cursor-pointer transition-all ${
                            salvageMode === 'REINFORCE'
                              ? 'ring-2 ring-amber-300 bg-[#665b33] brightness-115'
                              : 'hover:brightness-115'
                          }`}
                        >
                          <PixelHammerIcon headColor="#facc15" highlightColor="#fef08a" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })()
            ) : (
              /* UPPER-LEFT: Exact Core Keeper 3x2 Compact Handcrafting Panel (6 items) */
              <div
                className={`w-full md:w-[254px] md:h-[268px] shrink-0 justify-end ${
                  mobileSection === 'INV'
                    ? 'flex flex-col items-center md:items-start'
                    : 'hidden md:flex md:flex-col md:items-start'
                }`}
              >
                <div className="flex flex-col items-start gap-1.5 md:ml-[50px]">
                  <div className="inline-flex flex-col">
                    <div className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-[#936f47] border-2 border-b-0 border-[#352010] self-center">
                      <span className="text-[11px] font-bold text-[#fef3c7] drop-shadow-[0_1px_0_#2b180a]">
                        製作
                      </span>
                    </div>
                    <div className="ck-panel p-1.5 grid grid-cols-3 gap-1">
                      {handcraftRecipes.map((r) => {
                        const resDef = ITEMS[r.resultId];
                        const craftable = canCraftRecipe(r);
                        const isHov = hoverInfo?.kind === 'recipe' && hoverInfo.recipe.id === r.id;
                        return (
                          <button
                            key={r.id}
                            onMouseEnter={() => setHoverInfo({ kind: 'recipe', recipe: r })}
                            onMouseLeave={() =>
                              setHoverInfo((cur) =>
                                cur?.kind === 'recipe' && cur.recipe.id === r.id ? null : cur
                              )
                            }
                            onClick={() => {
                              if (craftable) onCraft(r);
                            }}
                            className={`relative w-10 h-10 sm:w-11 sm:h-11 border-2 flex items-center justify-center transition-all ${
                              craftable
                                ? 'bg-[#785633] border-[#3b2613] shadow-[inset_1px_1px_0_#9b7247,inset_-1px_-1px_0_#593d21] hover:brightness-115 cursor-pointer'
                                : 'bg-[#533920] border-[#352010] shadow-[inset_1px_1px_0_#3f2a16] cursor-not-allowed'
                            } ${isHov ? '!border-[#fef08a] ring-1 ring-white brightness-110' : ''}`}
                          >
                            <img
                              src={getItemIconUrl(r.resultId)}
                              alt={resDef.name}
                              className={`w-7 h-7 pixelated pointer-events-none ${
                                craftable ? '' : 'opacity-45'
                              }`}
                            />
                            {r.resultCount > 1 && (
                              <span className="absolute bottom-0 right-1 text-[10px] font-mono-num font-bold text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.95)]">
                                {r.resultCount}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* UPPER-RIGHT: FIXED ANCHOR Icon-Only Folder Tabs [User | ★ | Soul] */}
            <div
              className={`w-full md:w-[254px] md:h-[242px] flex-col items-start justify-start shrink-0 overflow-visible ${
                stationView === 'SALVAGE_STATION' || mobileSection !== 'INV'
                  ? 'flex'
                  : 'hidden md:flex'
              }`}
            >
              {/* Fixed 3 Icon-Only Folder Tabs (Uniform size, height, padding, and alignment) */}
              <div className="hidden md:flex items-end gap-1 ml-6 h-[28px] shrink-0">
                <button
                  aria-label="装備"
                  onClick={() => {
                    setRightTab('EQUIP');
                    setSelectedSkill(null);
                    setInspectedTalentId(null);
                    setHoverInfo(null);
                  }}
                  className={`relative w-[36px] h-[28px] flex items-center justify-center border-2 border-b-0 cursor-pointer transition-colors ${
                    rightTab === 'EQUIP'
                      ? 'bg-[#936f47] border-[#352010] text-[#fef3c7] translate-y-[2px] z-10'
                      : 'bg-[#5c4024] border-[#352010] text-[#d6b992] hover:brightness-110'
                  }`}
                >
                  <User className="w-4 h-4 text-amber-200 shrink-0" />
                </button>

                <button
                  aria-label="スキル"
                  onClick={() => {
                    setRightTab('SKILLS');
                    setOpenDrawer(null);
                    setSelectedSkill(null);
                    setInspectedTalentId(null);
                    setHoverInfo(null);
                  }}
                  className={`relative w-[36px] h-[28px] flex items-center justify-center border-2 border-b-0 cursor-pointer transition-colors ${
                    rightTab === 'SKILLS'
                      ? 'bg-[#936f47] border-[#352010] text-[#fef3c7] translate-y-[2px] z-10'
                      : 'bg-[#5c4024] border-[#352010] text-[#d6b992] hover:brightness-110'
                  }`}
                >
                  <Star className="w-4 h-4 text-amber-300 shrink-0" />
                </button>

                <button
                  aria-label="魂"
                  onClick={() => {
                    setRightTab('SOULS');
                    setOpenDrawer(null);
                    setSelectedSkill(null);
                    setInspectedTalentId(null);
                    setHoverInfo(null);
                  }}
                  className={`relative w-[36px] h-[28px] flex items-center justify-center border-2 border-b-0 cursor-pointer transition-colors ${
                    rightTab === 'SOULS'
                      ? 'bg-[#7488a8] border-[#2a3547] text-white translate-y-[2px] z-10'
                      : 'bg-[#5c4024] border-[#352010] text-[#d6b992] hover:brightness-110'
                  }`}
                >
                  <Flame className="w-4 h-4 text-sky-300 shrink-0" />
                </button>
              </div>

              {/* Anchored Content Body (Fixed height across EQUIP / SKILLS / SOULS) */}
              <div className="relative w-full md:w-[254px] md:h-[214px]">
                {/* TAB 1: EQUIPMENT */}
                {activeRightTabEffective === 'EQUIP' && (
                  <div className="relative flex flex-col sm:flex-row items-start h-full">
                    {/* Left-Edge Loadout Tabs I / II / III */}
                    <div className="flex sm:flex-col gap-0.5 sm:mt-3 ml-2 sm:ml-0 z-10 w-6 shrink-0">
                      {([0, 1, 2] as const).map((idx) => {
                        const roman = idx === 0 ? 'I' : idx === 1 ? 'II' : 'III';
                        const isActive = hud.activeLoadout === idx;
                        return (
                          <button
                            key={idx}
                            onClick={() => onSwitchLoadout(idx)}
                            title={`装備ロードアウト ${roman}`}
                            className={`w-7 h-7 sm:w-6 sm:h-8 border-2 sm:border-r-0 text-[11px] font-pixel font-bold flex items-center justify-center cursor-pointer transition-colors ${
                              isActive
                                ? 'bg-[#936f47] border-[#352010] text-emerald-300 sm:-mr-0.5'
                                : 'bg-[#5c4024] border-[#352010] text-[#d6b992] hover:brightness-110'
                            }`}
                          >
                            {roman}
                          </button>
                        );
                      })}
                    </div>

                    {/* Main Core Keeper 3-Column Equipment Frame with Right-Edge Flaps */}
                    <div className="ck-panel p-2 md:h-[214px] flex items-center">
                      <div className="grid grid-cols-[44px_62px_60px] gap-1 items-center">
                        {/* Row 1: Helm / Necklace / Ring 1 + Stats Flap (Row 1-2!) */}
                        {renderEquipButton('helm')}
                        <div className="flex justify-center">{renderEquipButton('necklace')}</div>
                        <div className="row-span-2 flex items-center gap-0">
                          <div className="flex flex-col gap-1">
                            {renderEquipButton('ring1')}
                            {renderEquipButton('ring2')}
                          </div>
                          {/* Stats ▶ flap positioned directly beside Ring 1 & Ring 2 */}
                          <button
                            onClick={() =>
                              setOpenDrawer((d) => (d === 'STATS' ? null : 'STATS'))
                            }
                            title={
                              openDrawer === 'STATS'
                                ? 'プレイヤー情報を閉じる'
                                : 'プレイヤー情報を開く'
                            }
                            className={`w-4 h-[92px] border-2 border-l-0 border-[#352010] flex items-center justify-center cursor-pointer transition-colors ${
                              openDrawer === 'STATS'
                                ? 'bg-[#936f47] text-sky-200'
                                : 'bg-[#70502f] hover:brightness-110 text-[#fde68a]'
                            }`}
                          >
                            {openDrawer === 'STATS' ? (
                              <ChevronLeft className="w-3 h-3" />
                            ) : (
                              <ChevronRight className="w-3 h-3" />
                            )}
                          </button>
                        </div>

                        {/* Row 2 & 3 Center: Enlarged Character Sprite spanning 2 rows */}
                        {renderEquipButton('breast')}
                        <div className="row-span-2 w-[62px] h-[94px] bg-[#2a1a0d] border-2 border-[#352010] flex items-center justify-center shadow-inner">
                          <svg viewBox="0 0 24 32" className="w-[54px] h-[84px] pixelated">
                            {/* Helmet / Hood */}
                            <rect x="6" y="2" width="12" height="6" fill={headColor} />
                            <rect x="8" y="3" width="8" height="2" fill="#fef08a" opacity="0.45" />
                            {/* Face */}
                            <rect x="7" y="8" width="10" height="6" fill="#f5cba7" />
                            <rect x="9" y="10" width="2" height="2" fill="#1e293b" />
                            <rect x="13" y="10" width="2" height="2" fill="#1e293b" />
                            {/* Chest Armor & Arms */}
                            <rect x="5" y="14" width="14" height="9" fill={bodyColor} />
                            <rect x="3" y="14" width="2" height="8" fill="#f5cba7" />
                            <rect x="19" y="14" width="2" height="8" fill="#f5cba7" />
                            {/* Belt */}
                            <rect x="5" y="21" width="14" height="2" fill="#78350f" />
                            <rect x="11" y="21" width="2" height="2" fill="#facc15" />
                            {/* Pants & Boots */}
                            <rect x="6" y="23" width="5" height="6" fill={pantsColor} />
                            <rect x="13" y="23" width="5" height="6" fill={pantsColor} />
                            <rect x="6" y="28" width="5" height="2" fill="#451a03" />
                            <rect x="13" y="28" width="5" height="2" fill="#451a03" />
                          </svg>
                        </div>

                        {/* Row 3: Pants / (Character lower half) / Bag + Pouch ▶ flap */}
                        {renderEquipButton('pants')}
                        <div className="flex items-center">
                          {renderEquipButton('bag')}
                          <button
                            onClick={() =>
                              setOpenDrawer((d) => (d === 'POUCH' ? null : 'POUCH'))
                            }
                            title={openDrawer === 'POUCH' ? 'ポーチを閉じる' : 'ポーチを開く'}
                            className={`w-4 h-[44px] border-2 border-l-0 border-[#352010] flex items-center justify-center cursor-pointer transition-colors ${
                              openDrawer === 'POUCH'
                                ? 'bg-[#936f47] text-amber-200'
                                : 'bg-[#70502f] hover:brightness-110 text-[#fef3c7]'
                            }`}
                          >
                            {openDrawer === 'POUCH' ? (
                              <ChevronLeft className="w-3 h-3" />
                            ) : (
                              <ChevronRight className="w-3 h-3" />
                            )}
                          </button>
                        </div>

                        {/* Row 4: Lantern (Left) / Offhand (Center - ONLY offhand slot!) / Pet + ▶ (Right) */}
                        {renderEquipButton('lantern')}
                        <div className="flex justify-center">{renderEquipButton('offhand')}</div>
                        <div className="flex items-center">
                          {renderEquipButton('pet')}
                          <button
                            disabled={!petEquippedDef}
                            onClick={() => {
                              if (!petEquippedDef) return;
                              setOpenDrawer((d) => (d === 'PET' ? null : 'PET'));
                            }}
                            title={
                              petEquippedDef
                                ? openDrawer === 'PET'
                                  ? 'ペット詳細を閉じる'
                                  : 'ペット詳細を開く'
                                : undefined
                            }
                            className={`w-4 h-[44px] border-2 border-l-0 border-[#352010] flex items-center justify-center transition-colors ${
                              !petEquippedDef
                                ? 'bg-[#70502f] text-[#fef3c7]/75 cursor-default'
                                : openDrawer === 'PET'
                                  ? 'bg-[#936f47] text-emerald-300 cursor-pointer'
                                  : 'bg-[#70502f] hover:brightness-110 text-[#fef3c7] cursor-pointer'
                            }`}
                          >
                            {openDrawer === 'PET' && petEquippedDef ? (
                              <ChevronLeft className="w-3 h-3" />
                            ) : (
                              <ChevronRight className="w-3 h-3" />
                            )}
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* ANCHORED OVERLAY DRAWER 1: STATS (Opens directly beside Ring 1 & Ring 2!) */}
                    {openDrawer === 'STATS' && (
                      <div className="md:absolute md:left-[226px] md:top-0 z-20 ck-panel p-2 w-full sm:w-[228px] md:h-[214px] mt-1 sm:mt-0 flex flex-col">
                        <div className="flex items-center justify-between border-b border-[#352010] pb-1 mb-1">
                          <div className="flex items-center gap-1.5 text-xs font-bold text-[#fde68a]">
                            <Shield className="w-3.5 h-3.5 text-sky-300" />
                            <span>プレイヤー情報</span>
                          </div>
                          <button
                            onClick={() => setOpenDrawer(null)}
                            className="text-[#e7cba3] hover:text-white cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <div className="space-y-0.5 text-[10px] font-mono-num text-[#fef3c7] flex-1 overflow-y-auto pr-0.5">
                          {detailedStatsRows.map((row) => (
                            <div
                              key={row.label}
                              className="flex items-center justify-between gap-2 border-b border-[#352010]/40 pb-0.5"
                            >
                              <span className="text-[#e7cba3]">{row.label}</span>
                              <span className="font-bold text-white">{row.value}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* ANCHORED OVERLAY DRAWER 2: 4-SLOT POUCH EQUIPMENT ONLY */}
                    {openDrawer === 'POUCH' && (
                      <div className="md:absolute md:left-[226px] md:top-0 z-20 ck-panel p-2 w-full sm:w-[204px] mt-1 sm:mt-0 flex flex-col gap-1.5">
                        <div className="flex items-center justify-between border-b border-[#352010] pb-1">
                          <span className="text-xs font-bold text-[#fde68a]">ポーチ</span>
                          <button
                            onClick={() => setOpenDrawer(null)}
                            className="text-[#e7cba3] hover:text-white cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="grid grid-cols-4 gap-1.5">
                          {([0, 1, 2, 3] as PouchIndex[]).map((pIdx) => {
                            const pId = hud.pouches[pIdx];
                            const pDef = pId ? ITEMS[pId] : null;
                            const isHov =
                              hoverInfo?.kind === 'pouchEquip' && hoverInfo.pouchIdx === pIdx;
                            const canDropPouch =
                              Boolean(cursorItem) &&
                              cursorItem!.count === 1 &&
                              ITEMS[cursorItem!.itemId].equipSlot === EquipSlotType.POUCH;
                            const border = pId
                              ? getItemRarityBorder(pId)
                              : canDropPouch
                                ? '#fde047'
                                : '#3b2613';

                            return (
                              <button
                                key={pIdx}
                                onMouseEnter={() =>
                                  setHoverInfo({ kind: 'pouchEquip', pouchIdx: pIdx })
                                }
                                onMouseLeave={() =>
                                  setHoverInfo((cur) =>
                                    cur?.kind === 'pouchEquip' && cur.pouchIdx === pIdx ? null : cur
                                  )
                                }
                                onMouseDown={(e) => {
                                  if (e.button === 0 && !cursorItem && pId && !e.shiftKey) {
                                    dragOriginRef.current = `pouchEquip:${pIdx}`;
                                  }
                                  interactPouchEquipMouse(pIdx, e);
                                }}
                                onMouseUp={(e) => {
                                  if (
                                    e.button === 0 &&
                                    cursorItem &&
                                    dragOriginRef.current &&
                                    dragOriginRef.current !== `pouchEquip:${pIdx}`
                                  ) {
                                    dragOriginRef.current = null;
                                    interactPouchEquipMouse(pIdx, e);
                                  }
                                }}
                                onContextMenu={(e) => e.preventDefault()}
                                style={{ borderColor: isHov ? '#fef08a' : border }}
                                className={`relative h-10 ck-slot flex items-center justify-center cursor-pointer transition-all hover:brightness-110 ${
                                  canDropPouch ? 'ring-1 ring-amber-300 bg-[#7a5834]' : ''
                                }`}
                              >
                                <span className="absolute top-0.5 left-1 text-[8px] font-mono-num text-[#d6b992]/80">
                                  {pIdx + 1}
                                </span>
                                {pId ? (
                                  <img
                                    src={getItemIconUrl(pId)}
                                    alt={pDef?.name || ''}
                                    className="w-6 h-6 pixelated pointer-events-none"
                                  />
                                ) : (
                                  <EmptySlotSilhouette slotKey="pouch" />
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* ANCHORED OVERLAY DRAWER 3: PET DETAIL SCREEN (ONLY when Pet is equipped!) */}
                    {openDrawer === 'PET' && petEquippedDef && (
                      <div className="md:absolute md:left-[226px] md:top-0 z-20 ck-panel p-2 w-full sm:w-[258px] md:h-[214px] mt-1 sm:mt-0 flex flex-col gap-1.5">
                        <div className="flex items-center justify-between border-b border-[#352010] pb-1">
                          <span className="text-xs font-bold text-emerald-300">ペット詳細</span>
                          <button
                            onClick={() => {
                              setRenamingPet(false);
                              setOpenDrawer(null);
                            }}
                            className="text-[#e7cba3] hover:text-white cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="flex-1 flex flex-col justify-between gap-1 min-h-0 overflow-y-auto">
                            <div className="bg-[#5c4024] border border-[#352010] p-1.5 flex items-center gap-2">
                              <div className="w-9 h-9 ck-slot flex items-center justify-center shrink-0">
                                <img
                                  src={getItemIconUrl(petEquippedDef.id)}
                                  alt={hud.petState.name}
                                  className="w-6 h-6 pixelated"
                                />
                              </div>
                              <div className="flex-1 min-w-0">
                                {renamingPet ? (
                                  <div className="flex items-center gap-1">
                                    <input
                                      type="text"
                                      value={petNameDraft}
                                      maxLength={16}
                                      autoFocus
                                      onChange={(e) => setPetNameDraft(e.target.value)}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                          e.preventDefault();
                                          onRenamePet(petNameDraft);
                                          setRenamingPet(false);
                                        }
                                      }}
                                      className="w-full px-1 py-0.5 bg-[#2b180a] border border-amber-300 text-[11px] text-white outline-none"
                                    />
                                    <button
                                      onClick={() => {
                                        onRenamePet(petNameDraft);
                                        setRenamingPet(false);
                                      }}
                                      className="p-0.5 bg-emerald-700 border border-[#14532d] text-white cursor-pointer"
                                      title="決定"
                                    >
                                      <Check className="w-3 h-3" />
                                    </button>
                                  </div>
                                ) : (
                                  <div className="flex items-center justify-between gap-1">
                                    <span className="text-xs font-bold text-[#fef3c7] truncate">
                                      {hud.petState.name}
                                    </span>
                                    <button
                                      onClick={() => {
                                        setPetNameDraft(hud.petState.name);
                                        setRenamingPet(true);
                                      }}
                                      title="名前を変更"
                                      className="text-[#fde68a] hover:text-white cursor-pointer shrink-0"
                                    >
                                      <Edit3 className="w-3 h-3" />
                                    </button>
                                  </div>
                                )}
                                <div className="text-[9px] text-[#d6b992] truncate">
                                  {hud.petState.speciesName}
                                </div>
                                <div className="flex items-center justify-between text-[10px] font-mono-num text-emerald-300 mt-0.5">
                                  <span>
                                    Lv.{hud.petState.level}/{MAX_PET_LEVEL}
                                  </span>
                                  <span>
                                    {hud.petState.level >= MAX_PET_LEVEL
                                      ? 'EXP MAX'
                                      : `${hud.petState.exp}/${hud.petState.expToNext}`}
                                  </span>
                                </div>
                                <div className="w-full h-1 bg-[#2b180a] mt-0.5">
                                  <div
                                    className="h-full bg-emerald-400"
                                    style={{ width: `${petExpPct}%` }}
                                  />
                                </div>
                              </div>
                            </div>

                            <div className="text-[9px] font-mono-num text-amber-200 bg-[#4a3119] border border-[#352010] px-1.5 py-0.5 truncate">
                              基本: HP+{petEquippedDef.bonusMaxHp ?? 0} 移動+
                              {Math.round((petEquippedDef.bonusSpeed ?? 0) * 100)}%
                              {petBonuses.damagePct > 0 ? ` 攻+${petBonuses.damagePct}%` : ''}
                              {petBonuses.defense > 0 ? ` 防+${petBonuses.defense}` : ''}
                            </div>

                            <div className="flex items-center justify-between text-[10px]">
                              <span className="font-bold text-[#fef3c7]">ペットスキル (9種)</span>
                              <span
                                className={`font-mono-num font-bold ${
                                  hud.petState.points > 0 ? 'text-amber-300' : 'text-[#e7cba3]'
                                }`}
                              >
                                ポイント: {hud.petState.points}
                              </span>
                            </div>
                            <div className="grid grid-cols-3 gap-1">
                              {PET_SKILL_IDS.map((psId) => {
                                const def = PET_SKILL_DEFS[psId];
                                const rank = hud.petState.skills[psId] ?? 0;
                                const canAdd =
                                  hud.petState.points > 0 && rank < PET_SKILL_MAX_RANK;
                                return (
                                  <button
                                    key={psId}
                                    onMouseEnter={() =>
                                      setHoverInfo({ kind: 'petSkill', skillId: psId })
                                    }
                                    onMouseLeave={() =>
                                      setHoverInfo((cur) =>
                                        cur?.kind === 'petSkill' && cur.skillId === psId ? null : cur
                                      )
                                    }
                                    onClick={() => {
                                      if (canAdd) onUnlockPetSkill(psId);
                                    }}
                                    className={`p-1 border text-left transition-all ${
                                      rank >= PET_SKILL_MAX_RANK
                                        ? 'bg-[#6b5020] border-amber-300'
                                        : rank > 0
                                          ? 'bg-[#2c4f63] border-sky-400'
                                          : 'bg-[#5c4024] border-[#352010]'
                                    } ${canAdd ? 'ring-1 ring-amber-300 hover:brightness-115 cursor-pointer' : ''}`}
                                  >
                                    <div className="flex items-center justify-between gap-0.5">
                                      <span className="text-[9px] font-bold text-[#fef3c7] truncate">
                                        {def.name}
                                      </span>
                                      <span className="text-[9px] font-mono-num font-bold text-amber-200 shrink-0">
                                        {rank}/{PET_SKILL_MAX_RANK}
                                      </span>
                                    </div>
                                  </button>
                                );
                              })}
                            </div>

                            <div className="flex items-center justify-between gap-2 pt-0.5">
                              <span className="text-[9px] text-[#cbb08a] font-mono-num">
                                所持コイン: {hud.ancientCoins}
                              </span>
                              <button
                                onClick={() => setConfirmReset({ kind: 'PET' })}
                                disabled={
                                  !canAffordReset ||
                                  Object.values(hud.petState.skills).every((v) => v <= 0)
                                }
                                className={`px-2 py-0.5 border text-[10px] font-bold flex items-center gap-1 whitespace-nowrap ${
                                  canAffordReset &&
                                  Object.values(hud.petState.skills).some((v) => v > 0)
                                    ? 'bg-[#70502f] hover:brightness-115 border-[#352010] text-[#fef3c7] cursor-pointer'
                                    : 'bg-[#543a20] border-[#352010] text-[#b0936f]/60 cursor-not-allowed'
                                }`}
                              >
                                <Coins className="w-3 h-3 text-amber-300" />
                                <span>リセット: {RESET_ANCIENT_COIN_COST}</span>
                              </button>
                            </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* TAB 2: SKILLS (Tight 3x4 Skill Grid; Right Tree opens ONLY when a skill is clicked!) */}
                {activeRightTabEffective === 'SKILLS' && (
                  <div className="relative flex flex-col sm:flex-row items-start gap-1.5 md:ml-6">
                    {/* Left Frame: Tight 3x4 12-Skill Grid */}
                    <div className="ck-panel p-1.5 w-full sm:w-[214px] md:h-[214px] flex flex-col justify-center shrink-0">
                      <div className="grid grid-cols-3 gap-1">
                        {SKILL_IDS.map((skillId) => {
                          const def = SKILL_DEFINITIONS[skillId];
                          const entry = hud.skills[skillId];
                          const { icon: Icon, color } = SKILL_ICON_MAP[skillId];
                          const isSel = selectedSkill === skillId;
                          const isMax = entry.level >= MAX_SKILL_LEVEL;
                          const canLevelUp =
                            entry.points > 0 &&
                            SKILL_TREES[skillId].some((node) =>
                              canUnlockTalent(hud.skills, skillId, node)
                            );
                          const expPct = isMax
                            ? 100
                            : Math.min(
                                100,
                                Math.round((entry.exp / Math.max(1, entry.expToNext)) * 100)
                              );

                          return (
                            <button
                              key={skillId}
                              onMouseEnter={() => setHoverInfo({ kind: 'skill', skillId })}
                              onMouseLeave={() =>
                                setHoverInfo((cur) =>
                                  cur?.kind === 'skill' && cur.skillId === skillId ? null : cur
                                )
                              }
                              onClick={() => {
                                setSelectedSkill((cur) => {
                                  const next = cur === skillId ? null : skillId;
                                  setInspectedTalentId(next ? SKILL_TREES[next][0].id : null);
                                  return next;
                                });
                              }}
                              className={`relative p-1.5 text-left transition-all cursor-pointer border-2 ${
                                isSel
                                  ? isMax
                                    ? 'bg-[#8a651e] border-white'
                                    : 'bg-[#8c643b] border-white'
                                  : isMax
                                    ? 'bg-[#8a651e] border-[#fde047] hover:brightness-110'
                                    : 'bg-[#5c4024] border-[#3b2613] hover:brightness-110'
                              } ${!def.implementedInGame ? 'opacity-80' : ''}`}
                            >
                              <div className="flex items-center justify-between gap-1 mb-1">
                                <Icon className={`w-4 h-4 shrink-0 ${color}`} />
                                {isMax ? (
                                  <Star className="w-3.5 h-3.5 text-[#fde047] fill-[#fde047] shrink-0" />
                                ) : (
                                  <span
                                    className={`font-mono-num text-[11px] font-bold leading-none drop-shadow-[0_1px_0_#2b180a] ${
                                      canLevelUp ? 'text-[#fde047]' : 'text-white'
                                    }`}
                                  >
                                    {entry.level}
                                  </span>
                                )}
                              </div>
                              <div className="w-full h-1 bg-[#2b180a] overflow-hidden">
                                <div
                                  className={isMax ? 'h-full bg-amber-300' : 'h-full bg-emerald-400'}
                                  style={{ width: `${expPct}%` }}
                                />
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Right Adjacent Frame: Compact Diamond Tree + Points + Centered 200-Coin Reset */}
                    {selectedSkill &&
                      activeSkillDef &&
                      activeSkillEntry &&
                      activeTreeNodes &&
                      activeSkillMeta &&
                      ActiveSkillIcon &&
                      inspectedTalent && (
                        <div className="md:absolute md:left-[218px] md:top-0 z-20 ck-panel p-2 w-full sm:w-[178px] md:h-[214px] shrink-0 flex flex-col justify-between gap-1 overflow-hidden">
                          <div className="flex flex-col items-center leading-tight">
                            <span className="font-pixel text-[12px] text-[#fef3c7] drop-shadow-[0_1px_0_#2b180a] truncate max-w-full">
                              {activeSkillDef.name}
                            </span>
                            <span className="font-mono-num text-[10px] font-bold text-[#e7cba3]">
                              ポイント:{' '}
                              <span
                                className={
                                  activeSkillEntry.points > 0 ? 'text-[#fde047]' : 'text-white'
                                }
                              >
                                {activeSkillEntry.points}
                              </span>
                            </span>
                          </div>

                          <div className="relative w-full h-[126px] bg-[#664729] border-2 border-[#352010] overflow-hidden shrink-0">
                            <svg
                              viewBox="0 0 100 100"
                              preserveAspectRatio="none"
                              className="absolute inset-0 w-full h-full pointer-events-none"
                            >
                              {activeTreeNodes.flatMap((node) => {
                                const x2 = node.xPct;
                                const y2 = TIER_Y_PCT[node.tier];
                                return (node.requires || []).map((reqId) => {
                                  const parent = activeTreeNodes.find((p) => p.id === reqId);
                                  if (!parent) return null;
                                  const x1 = parent.xPct;
                                  const y1 = TIER_Y_PCT[parent.tier];
                                  const reqSatisfied =
                                    getTalentRank(hud.skills, selectedSkill, reqId) >=
                                    PREREQ_RANK_REQUIRED;
                                  return (
                                    <line
                                      key={`${reqId}->${node.id}`}
                                      x1={x1}
                                      y1={y1}
                                      x2={x2}
                                      y2={y2}
                                      stroke={reqSatisfied ? '#facc15' : '#352010'}
                                      strokeWidth={reqSatisfied ? 1.8 : 1.4}
                                      strokeLinecap="round"
                                    />
                                  );
                                });
                              })}
                            </svg>

                            {activeTreeNodes.map((node) => {
                              const rank = getTalentRank(hud.skills, selectedSkill, node.id);
                              const reqMet = isTalentReqMet(hud.skills, selectedSkill, node);
                              const canUnlock = canUnlockTalent(hud.skills, selectedSkill, node);
                              const isInspected = inspectedTalent.id === node.id;
                              const xPct = node.xPct;
                              const yPct = TIER_Y_PCT[node.tier];
                              const unlocked = rank > 0;
                              const maxed = rank >= node.maxRank;

                              return (
                                <button
                                  key={node.id}
                                  style={{ left: `${xPct}%`, top: `${yPct}%` }}
                                  onMouseEnter={() => {
                                    setInspectedTalentId(node.id);
                                    setHoverInfo({ kind: 'talent', skillId: selectedSkill, node });
                                  }}
                                  onMouseLeave={() =>
                                    setHoverInfo((cur) =>
                                      cur?.kind === 'talent' && cur.node.id === node.id ? null : cur
                                    )
                                  }
                                  onFocus={() => setInspectedTalentId(node.id)}
                                  onClick={() => {
                                    setInspectedTalentId(node.id);
                                    if (canUnlock) {
                                      onUnlockTalent(selectedSkill, node.id);
                                    }
                                  }}
                                  className={`absolute -translate-x-1/2 -translate-y-1/2 w-6 h-6 flex items-center justify-center border-2 transition-all cursor-pointer ${
                                    maxed
                                      ? 'bg-[#6b5020] border-amber-300 shadow-[0_0_6px_rgba(250,204,21,0.4)]'
                                      : unlocked
                                        ? 'bg-[#6e4f28] border-[#eab308]'
                                        : reqMet
                                          ? 'bg-[#5c4024] border-[#a67c50]'
                                          : 'bg-[#362312] border-[#261609] opacity-55'
                                  } ${
                                    canUnlock
                                      ? 'ring-1 ring-amber-300 hover:brightness-120'
                                      : 'hover:brightness-110'
                                  } ${isInspected ? 'outline-1 outline-white' : ''}`}
                                >
                                  {!reqMet ? (
                                    <Lock className="w-2.5 h-2.5 text-[#b0936f]" />
                                  ) : (
                                    <ActiveSkillIcon className={`w-3 h-3 ${activeSkillMeta.color}`} />
                                  )}
                                  <span
                                    className={`absolute -bottom-1 -right-1 px-0.5 border text-[8px] font-mono-num font-bold leading-tight ${
                                      maxed
                                        ? 'bg-amber-400 border-[#2b180a] text-[#2b180a]'
                                        : unlocked
                                          ? 'bg-[#3d2814] border-[#eab308] text-[#fef3c7]'
                                          : 'bg-[#1c1108] border-[#4a3119] text-[#d6b992]'
                                    }`}
                                  >
                                    {rank}
                                  </span>
                                </button>
                              );
                            })}
                          </div>

                          <div className="w-full flex justify-center">
                            <button
                              onClick={() => setConfirmReset({ kind: 'SKILL', skillId: selectedSkill })}
                              disabled={activeSpentPoints <= 0 || !canAffordReset}
                              title={
                                canAffordReset
                                  ? `古代のコイン ${RESET_ANCIENT_COIN_COST} 枚でリセット`
                                  : `古代のコインが ${RESET_ANCIENT_COIN_COST} 枚必要です (所持: ${hud.ancientCoins})`
                              }
                              className={`w-full justify-center px-2 py-0.5 border-2 text-[10px] font-bold flex items-center gap-1 transition-colors whitespace-nowrap ${
                                activeSpentPoints > 0 && canAffordReset
                                  ? 'bg-[#70502f] hover:brightness-115 border-[#352010] text-[#fef3c7] cursor-pointer'
                                  : 'bg-[#543a20] border-[#352010] text-[#b0936f]/70 cursor-not-allowed'
                              }`}
                            >
                              <RotateCcw className="w-3 h-3 shrink-0" />
                              <span>リセット:</span>
                              <Coins
                                className={`w-3 h-3 shrink-0 ${canAffordReset ? 'text-amber-300' : 'text-rose-300'}`}
                              />
                              <span
                                className={`font-mono-num ${canAffordReset ? 'text-amber-200' : 'text-rose-300'}`}
                              >
                                {RESET_ANCIENT_COIN_COST}
                              </span>
                            </button>
                          </div>
                        </div>
                      )}
                  </div>
                )}

                {/* TAB 3: CORE KEEPER TITAN SOULS SINGLE SLATE PANEL (Matches Screenshot image_15ecd1d6.png!) */}
                {activeRightTabEffective === 'SOULS' && (
                  <div className="md:ml-6 w-full sm:w-[214px] h-[214px] bg-[#7488a8] border-2 border-[#2a3547] shadow-[inset_2px_2px_0_#9bb0d0,inset_-2px_-2px_0_#4f627d] p-2 flex flex-col items-center justify-center relative">
                    <div className="relative w-[176px] h-[176px] rounded-full bg-[#596d88] border-4 border-[#364457] shadow-[inset_0_0_0_2px_#7e93b3] flex items-center justify-center">
                      <svg
                        viewBox="0 0 100 100"
                        className="absolute inset-0 w-full h-full pointer-events-none opacity-65"
                      >
                        <circle
                          cx="50"
                          cy="50"
                          r="22"
                          fill="#4a5b73"
                          stroke="#2e3b4e"
                          strokeWidth="2"
                        />
                        <line x1="50" y1="4" x2="50" y2="28" stroke="#2e3b4e" strokeWidth="1.5" />
                        <line x1="50" y1="72" x2="50" y2="96" stroke="#2e3b4e" strokeWidth="1.5" />
                        <line x1="10" y1="27" x2="31" y2="39" stroke="#2e3b4e" strokeWidth="1.5" />
                        <line x1="69" y1="61" x2="90" y2="73" stroke="#2e3b4e" strokeWidth="1.5" />
                        <line x1="90" y1="27" x2="69" y2="39" stroke="#2e3b4e" strokeWidth="1.5" />
                        <line x1="31" y1="61" x2="10" y2="73" stroke="#2e3b4e" strokeWidth="1.5" />
                      </svg>

                      {SOUL_IDS.map((sId) => {
                        const sDef = TITAN_SOULS[sId];
                        const sEntry = hud.souls[sId];
                        const rad = (sDef.wheelAngleDeg * Math.PI) / 180;
                        const radiusPct = 35;
                        const leftPct = 50 + Math.cos(rad) * radiusPct;
                        const topPct = 50 + Math.sin(rad) * radiusPct;

                        return (
                          <button
                            key={sId}
                            style={{ left: `${leftPct}%`, top: `${topPct}%` }}
                            onMouseEnter={() => setHoverInfo({ kind: 'soul', soulId: sId })}
                            onMouseLeave={() =>
                              setHoverInfo((cur) =>
                                cur?.kind === 'soul' && cur.soulId === sId ? null : cur
                              )
                            }
                            onClick={() => {
                              if (sEntry.unlocked) {
                                onToggleSoul(sId);
                              }
                            }}
                            className={`absolute -translate-x-1/2 -translate-y-1/2 w-9 h-9 rounded-full border-2 flex items-center justify-center transition-all ${
                              sEntry.unlocked
                                ? sEntry.active
                                  ? 'bg-[#1c2a42] border-sky-300 shadow-[0_0_10px_rgba(56,189,248,0.65)] cursor-pointer'
                                  : 'bg-[#2c384b] border-slate-400 opacity-85 cursor-pointer'
                                : 'bg-[#2a3444] border-[#1c2330] opacity-75 hover:opacity-100 cursor-default'
                            }`}
                          >
                            <TitanSoulCrest soulId={sId} unlocked={sEntry.unlocked} />
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* LOWER BAND: Centered [Left Trash + Utility Rail + Hotbar + Backpack] (Slightly enlarged cleanly!) */}
        <div className="w-full flex justify-center">
          <div
            className={`items-start gap-1.5 sm:gap-2.5 ${
              isDebugChestOpen || chestData || stationView || mobileSection === 'INV'
                ? 'flex'
                : 'hidden md:flex'
            }`}
          >
            {/* Left Utility Column: Trash Slot + Trash Button + 4 Core Keeper Action Buttons (NO duplicate offhand!) */}
            <div className="flex flex-col gap-1.5 sm:gap-2 shrink-0">
              {/* Top Small Wood Box: Core Keeper 1-Slot Trash Buffer + Trash Can Button */}
              <div className="ck-panel p-1 flex flex-col gap-1 items-center">
                {(() => {
                  const handleTrashSlotAction = (e: React.MouseEvent) => {
                    e.preventDefault();
                    if (e.button === 0) {
                      if (cursorItem) {
                        if (cursorItem.locked) {
                          onSetTrashedItem(cloneInventorySlot(cursorItem));
                          return;
                        }
                        if (!hud.trashedItem) {
                          if (onSetTrashedItem(cloneInventorySlot(cursorItem))) {
                            setCursorItem(null);
                          }
                        } else if (canSlotsStack(hud.trashedItem, cursorItem)) {
                          const maxStack = ITEMS[cursorItem.itemId].maxStack;
                          const space = maxStack - hud.trashedItem.count;
                          if (space > 0) {
                            const move = Math.min(space, cursorItem.count);
                            if (
                              onSetTrashedItem(
                                cloneInventorySlot(hud.trashedItem, hud.trashedItem.count + move)
                              )
                            ) {
                              const rem = cursorItem.count - move;
                              setCursorItem(rem > 0 ? cloneInventorySlot(cursorItem, rem) : null);
                            }
                          } else {
                            const prev = cloneInventorySlot(hud.trashedItem);
                            if (onSetTrashedItem(cloneInventorySlot(cursorItem))) {
                              setCursorItem(prev);
                            }
                          }
                        } else {
                          const prev = cloneInventorySlot(hud.trashedItem);
                          if (onSetTrashedItem(cloneInventorySlot(cursorItem))) {
                            setCursorItem(prev);
                          }
                        }
                      } else if (hud.trashedItem) {
                        dragOriginRef.current = 'trash';
                        const recovered = cloneInventorySlot(hud.trashedItem);
                        if (onSetTrashedItem(null)) {
                          setCursorItem(recovered);
                        }
                      }
                    } else if (e.button === 2) {
                      if (cursorItem) {
                        if (cursorItem.locked) {
                          onSetTrashedItem(cloneInventorySlot(cursorItem));
                          return;
                        }
                        if (!hud.trashedItem) {
                          const one = cloneInventorySlot(cursorItem, 1);
                          delete one.locked;
                          if (onSetTrashedItem(one)) {
                            const rem = cursorItem.count - 1;
                            setCursorItem(rem > 0 ? cloneInventorySlot(cursorItem, rem) : null);
                          }
                        } else if (
                          canSlotsStack(hud.trashedItem, cursorItem) &&
                          hud.trashedItem.count < ITEMS[cursorItem.itemId].maxStack
                        ) {
                          if (
                            onSetTrashedItem(
                              cloneInventorySlot(hud.trashedItem, hud.trashedItem.count + 1)
                            )
                          ) {
                            const rem = cursorItem.count - 1;
                            setCursorItem(rem > 0 ? cloneInventorySlot(cursorItem, rem) : null);
                          }
                        }
                      } else if (hud.trashedItem) {
                        const rem = hud.trashedItem.count - 1;
                        const recoveredOne = cloneInventorySlot(hud.trashedItem, 1);
                        delete recoveredOne.locked;
                        if (
                          onSetTrashedItem(
                            rem > 0 ? cloneInventorySlot(hud.trashedItem, rem) : null
                          )
                        ) {
                          setCursorItem(recoveredOne);
                        }
                      }
                    }
                  };

                  const handleTrashBtnAction = (e: React.MouseEvent) => {
                    e.preventDefault();
                    if (e.button !== 0 && e.button !== 2) return;
                    if (cursorItem) {
                      if (onSetTrashedItem(cloneInventorySlot(cursorItem))) {
                        setCursorItem(null);
                      }
                    } else if (hud.trashedItem) {
                      onSetTrashedItem(null);
                    }
                  };

                  return (
                    <>
                      <button
                        onMouseDown={handleTrashSlotAction}
                        onMouseUp={(e) => {
                          if (
                            e.button === 0 &&
                            cursorItem &&
                            dragOriginRef.current &&
                            dragOriginRef.current !== 'trash'
                          ) {
                            dragOriginRef.current = null;
                            handleTrashSlotAction(e);
                          }
                        }}
                        onContextMenu={(e) => e.preventDefault()}
                        style={{
                          backgroundColor: '#293935',
                          borderColor: hud.trashedItem
                            ? getSlotRarityBorder(hud.trashedItem)
                            : '#352010',
                          boxShadow: 'inset 1px 1px 0 #1c2825',
                        }}
                        className="relative w-7 h-7 sm:w-10 sm:h-10 border-2 flex items-center justify-center cursor-pointer hover:brightness-110"
                      >
                        {hud.trashedItem && (
                          <>
                            <img
                              src={getSlotIconUrl(hud.trashedItem)}
                              alt={
                                hud.trashedItem.dishData?.name ??
                                ITEMS[hud.trashedItem.itemId].name
                              }
                              className="w-5 h-5 sm:w-7 sm:h-7 pixelated pointer-events-none"
                            />
                            {hud.trashedItem.count > 1 && (
                              <span className="absolute bottom-0 right-0.5 text-[9px] font-mono-num font-bold text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.95)]">
                                {hud.trashedItem.count}
                              </span>
                            )}
                          </>
                        )}
                      </button>

                      <button
                        onMouseDown={handleTrashBtnAction}
                        onMouseUp={(e) => {
                          if (
                            e.button === 0 &&
                            cursorItem &&
                            dragOriginRef.current &&
                            dragOriginRef.current !== 'trashBtn'
                          ) {
                            dragOriginRef.current = null;
                            handleTrashBtnAction(e);
                          }
                        }}
                        onContextMenu={(e) => e.preventDefault()}
                        className="w-7 h-7 sm:w-10 sm:h-10 ck-slot flex items-center justify-center text-[#a8b8c8] hover:brightness-110 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
                      </button>
                    </>
                  );
                })()}
              </div>

              {/* 4 Vertical Core Keeper Action Buttons */}
              <div className="flex flex-col gap-1 sm:gap-1.5 items-center">
                <button
                  onClick={onSortInventory}
                  title={`整理 (${formatKeyCode(keyBindings.sortInventory)})`}
                  className="w-7 h-7 sm:w-10 sm:h-10 ck-panel-dark hover:brightness-110 flex items-center justify-center text-sky-300 cursor-pointer"
                >
                  <ArrowUpDown className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
                </button>

                <button
                  onClick={() =>
                    chestData ? onQuickStackToChest(chestData.key) : onQuickStack()
                  }
                  title={`付近の宝箱へ自動収納 (${formatKeyCode(keyBindings.quickStack)})`}
                  className="w-7 h-7 sm:w-10 sm:h-10 ck-panel-dark hover:brightness-110 flex items-center justify-center text-amber-300 cursor-pointer"
                >
                  <ArrowDownToLine className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
                </button>

                <button
                  onClick={() => {
                    setLockMode((v) => !v);
                    setDeleteMode(false);
                  }}
                  title={`ロック切替 (${formatKeyCode(keyBindings.lockItem)})`}
                  className={`w-7 h-7 sm:w-10 sm:h-10 border-2 flex items-center justify-center cursor-pointer ${
                    lockMode
                      ? 'bg-amber-700 border-amber-300 text-white'
                      : 'ck-panel-dark text-amber-200 hover:brightness-110'
                  }`}
                >
                  <Lock className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                </button>

                <button
                  onClick={() => {
                    if (cursorItem) {
                      if (onSetTrashedItem(cloneInventorySlot(cursorItem))) {
                        setCursorItem(null);
                      }
                    } else {
                      setDeleteMode((v) => !v);
                      setLockMode(false);
                    }
                  }}
                  title={`選択破棄 (${formatKeyCode(keyBindings.deleteItem)})`}
                  className={`w-7 h-7 sm:w-10 sm:h-10 border-2 flex items-center justify-center cursor-pointer ${
                    deleteMode
                      ? 'bg-rose-800 border-rose-300 text-white'
                      : 'ck-panel-dark text-rose-400 hover:brightness-110'
                  }`}
                >
                  <X className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
                </button>
              </div>
            </div>

            {/* Right Main Inventory Grids: 10-slot Hotbar + Backpack (normal Backpack first, equipped Pouch rows at bottom!) */}
            <div className="flex flex-col gap-2">
              <div className="ck-panel p-1.5 sm:p-2 grid grid-cols-10 gap-[3px] sm:gap-1.5">
                {Array.from({ length: 10 }, (_, i) => renderInvSlot(i, true))}
              </div>
              <div className="ck-panel p-1.5 sm:p-2">
                <div
                  className={`flex flex-col gap-[3px] sm:gap-1.5 ${
                    equippedPouches.length > 0
                      ? 'max-h-[168px] sm:max-h-[212px] md:max-h-[clamp(184px,28vh,244px)] overflow-y-auto pr-0.5'
                      : ''
                  }`}
                >
                  <div className="grid grid-cols-10 gap-[3px] sm:gap-1.5">
                    {Array.from(
                      {
                        length: hud.equipment.bag
                          ? 20 + (ITEMS[hud.equipment.bag]?.bagBonusSlots ?? 10)
                          : 20,
                      },
                      (_, k) => renderInvSlot(10 + k, false)
                    )}
                  </div>

                  {equippedPouches.length > 0 && (
                    <div className="border-t border-[#352010]/70 pt-[3px] sm:pt-1.5 flex flex-col gap-[3px] sm:gap-1.5">
                      {equippedPouches.map((pouch) => {
                        const theme = getPouchSlotTheme(pouch.category);
                        return (
                          <div
                            key={pouch.pIdx}
                            className="grid grid-cols-10 gap-[3px] sm:gap-1.5"
                          >
                            {pouch.slots.map((ps, sIdx) => {
                              const isHov =
                                hoverInfo?.kind === 'pouchItem' &&
                                hoverInfo.pouchIdx === pouch.pIdx &&
                                hoverInfo.slotIdx === sIdx;
                              const cursorFits =
                                Boolean(cursorItem) &&
                                canItemFitPouchCategory(
                                  pouch.category,
                                  ITEMS[cursorItem!.itemId],
                                  cursorItem!.itemId
                                );
                              const border = ps
                                ? getSlotRarityBorder(ps)
                                : cursorFits
                                  ? '#38bdf8'
                                  : theme.border;
                              const slotKey = `pouch:${pouch.pIdx}:${sIdx}`;

                              return (
                                <button
                                  key={`${pouch.pIdx}-${sIdx}`}
                                  onMouseEnter={() =>
                                    setHoverInfo({
                                      kind: 'pouchItem',
                                      pouchIdx: pouch.pIdx,
                                      slotIdx: sIdx,
                                    })
                                  }
                                  onMouseLeave={() =>
                                    setHoverInfo((cur) =>
                                      cur?.kind === 'pouchItem' &&
                                      cur.pouchIdx === pouch.pIdx &&
                                      cur.slotIdx === sIdx
                                        ? null
                                        : cur
                                    )
                                  }
                                  onMouseDown={(e) => {
                                    if (e.button === 0 && !cursorItem && ps && !e.shiftKey) {
                                      dragOriginRef.current = slotKey;
                                    }
                                    interactSlotMouse(
                                      ps,
                                      (next) =>
                                        onSetPouchInventorySlot(pouch.pIdx, sIdx, next),
                                      e,
                                      null,
                                      null,
                                      { pouchIdx: pouch.pIdx, slotIdx: sIdx }
                                    );
                                  }}
                                  onMouseUp={(e) => {
                                    if (
                                      e.button === 0 &&
                                      cursorItem &&
                                      dragOriginRef.current &&
                                      dragOriginRef.current !== slotKey
                                    ) {
                                      dragOriginRef.current = null;
                                      interactSlotMouse(
                                        ps,
                                        (next) =>
                                          onSetPouchInventorySlot(pouch.pIdx, sIdx, next),
                                        e,
                                        null,
                                        null,
                                        { pouchIdx: pouch.pIdx, slotIdx: sIdx }
                                      );
                                    }
                                  }}
                                  onContextMenu={(e) => e.preventDefault()}
                                  style={{
                                    backgroundColor: theme.bg,
                                    borderColor: isHov ? '#fef08a' : border,
                                    boxShadow: theme.shadow,
                                  }}
                                  className={`relative aspect-square w-[clamp(26px,7.2vw,34px)] sm:w-[44px] md:w-[50px] xl:w-[52px] border-2 flex items-center justify-center transition-all cursor-pointer ${
                                    isHov ? 'ring-1 ring-white brightness-115' : 'hover:brightness-110'
                                  }`}
                                >
                                  {ps ? (
                                    <>
                                      <img
                                        src={getSlotIconUrl(ps)}
                                        alt={ps.dishData?.name ?? ITEMS[ps.itemId].name}
                                        className="w-[74%] h-[74%] pixelated pointer-events-none"
                                      />
                                      {ps.count > 1 && (
                                        <span className="absolute bottom-0 right-1 text-[9px] sm:text-[10px] md:text-[11px] font-mono-num font-bold text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.95)]">
                                          {ps.count}
                                        </span>
                                      )}
                                    </>
                                  ) : (
                                    <PouchSlotSilhouette
                                      category={pouch.category}
                                      color={theme.silhouetteColor}
                                    />
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* FIXED BOTTOM-RIGHT DETAILS PANEL (Hidden when nothing hovered!) */}
      {activeHoverDetails && (
        <div className="pointer-events-none fixed right-3 bottom-3 sm:right-5 sm:bottom-5 z-50 w-[264px] max-w-[calc(100vw-24px)] ck-tooltip px-3 py-2 text-left shadow-xl">
          {activeHoverDetails}
        </div>
      )}

      {/* Confirmation Dialog for 200 Ancient Coin Skill / Pet Skill Reset */}
      {confirmReset && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <div className="ck-panel p-4 max-w-[320px] w-full space-y-3">
            <div className="text-sm font-bold text-[#fef3c7] border-b border-[#352010] pb-1">
              {confirmReset.kind === 'PET' ? 'ペットスキルリセット確認' : 'スキルリセット確認'}
            </div>
            <div className="text-xs text-[#fde68a] leading-relaxed">
              {confirmReset.kind === 'PET'
                ? `古代のコイン ${RESET_ANCIENT_COIN_COST} 枚を消費して、ペットスキルをすべてリセットしますか？`
                : `古代のコイン ${RESET_ANCIENT_COIN_COST} 枚を消費して、「${SKILL_DEFINITIONS[confirmReset.skillId].name}」のスキルポイントをリセットしますか？`}
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                onClick={() => setConfirmReset(null)}
                className="px-3 py-1 ck-panel-dark hover:brightness-110 text-xs font-bold text-[#e7cba3] cursor-pointer"
              >
                キャンセル
              </button>
              <button
                onClick={() => {
                  if (confirmReset.kind === 'PET') {
                    onResetPetSkills();
                  } else {
                    onResetSkill(confirmReset.skillId);
                  }
                  setConfirmReset(null);
                }}
                className="px-3 py-1 bg-amber-600 hover:bg-amber-500 border-2 border-[#352010] text-xs font-bold text-white cursor-pointer flex items-center gap-1"
              >
                <Coins className="w-3.5 h-3.5" />
                <span>{RESET_ANCIENT_COIN_COST} 枚でリセット</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Floating Cursor-Held Item */}
      {cursorItem && (
        <div
          className="pointer-events-none fixed z-50 flex items-center justify-center"
          style={{
            left: mousePos.x + 10,
            top: mousePos.y + 10,
          }}
        >
          <div
            style={{ borderColor: getSlotRarityBorder(cursorItem) }}
            className="relative w-10 h-10 ck-slot flex items-center justify-center shadow-lg"
          >
            <img
              src={getSlotIconUrl(cursorItem)}
              alt=""
              className="w-7 h-7 pixelated"
            />
            {cursorItem.count > 1 && (
              <span className="absolute bottom-0.5 right-1 text-[10px] font-mono-num font-bold text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.95)]">
                {cursorItem.count}
              </span>
            )}
            <SlotDurabilityBar dur={getSlotDurabilityState(cursorItem.itemId, cursorItem)} />
          </div>
        </div>
      )}
    </div>
  );
}
