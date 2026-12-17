import { createDeterministicChunkGenerator } from './chunkGenerator';
import { ChunkStreamingManager } from './chunkStreaming';
import {
  CHUNK_SIZE,
  CHUNK_TILE_COUNT,
  ChunkData,
  ChunkWorld,
  getChunkKey,
} from './chunkWorld';
import { cloneInventorySlot, parseRecipeKey } from './cooking';
import {
  SaveSummaryV2Record,
  SaveSummaryV3Record,
  StoredChunkRecordV3,
  V3ChunkStoreDriver,
  WorldManifestV3Record,
  getActiveV2StoreDriver,
  getActiveV3StoreDriver,
  getInMemoryV2Snapshot,
  hasNativeIndexedDB,
  shouldUseV3Persistence,
  writeInMemoryV2Fallback,
} from './indexedDbSaveStore';
import { ITEMS, WORKBENCH_TIERS } from './items';
import {
  LEGACY_CORE_X,
  LEGACY_CORE_Y,
  LegacyWorldAdapter,
  NEW_CORE_X,
  NEW_CORE_Y,
} from './legacyWorldAdapter';
import {
  CoordinateSpace,
  applyConvertedWorldMetadata,
  convertPlayerStateToNew,
  convertWorldMetadataToNew,
} from './legacyWorldMetadataAdapter';
import {
  canItemFitPouchCategory,
  createDefaultPetState,
  createDefaultSouls,
  normalizePetState,
  normalizeSouls,
} from './petAndSouls';
import { getSlotDurabilityState } from './salvage';
import { normalizeSkills } from './skills';
import {
  CookingPotData,
  CraftingStation,
  CropType,
  EquipItemMeta,
  EquipmentLoadout,
  EquipmentSlotKey,
  EquipSlotType,
  FurnaceData,
  FurnaceStation,
  InventorySlot,
  ItemId,
  LegacyWorldData,
  LoadoutSlotKey,
  MapPin,
  PlayerEquipment,
  PlayerState,
  SalvageStationData,
  TileType,
  WorldData,
} from './types';

export const SAVE_KEY = 'abyssal_core_save_v1';

const EMPTY_LOADOUT: EquipmentLoadout = {
  helm: null,
  breast: null,
  pants: null,
  necklace: null,
  ring1: null,
  ring2: null,
  offhand: null,
};

const LEGACY_ITEM_MAP: Record<string, ItemId | null> = {
  gem_charm: 'gem_necklace',
  core_charm: 'gem_necklace',
  core_necklace: 'gem_necklace',
  stone_pickaxe: 'copper_pickaxe',
  gold_pickaxe: 'iron_pickaxe',
  gold_sword: 'iron_sword',
  abyss_blade: 'iron_sword',
  crystal_bow: 'iron_bow',
  gold_helm: 'iron_helm',
  gold_armor: 'iron_armor',
  gold_pants: 'iron_pants',
  copper_ring: 'stone_ring',
  iron_ring: 'stone_ring',
  explorer_pouch: 'valuable_pouch',
  cave_berry: 'heart_berry',
  cave_wheat: 'heart_berry',
  glow_mushroom: 'mushroom',
  wheat_seed: 'heart_berry_seed',
  mushroom_seed: 'glow_tulip_seed',
  grilled_mushroom: 'mushroom_pudding',
  cave_bread: 'berry_pudding',
  glow_stew: 'glow_berry_pudding',
  dirt_wall_item: 'dirt',
  gold_floor: 'stone_floor',
  core_shard: 'gem',
  solarite_shovel: 'galaxite_shovel',
  octarine_hoe: 'scarlet_hoe',
  galaxite_hoe: 'scarlet_hoe',
  solarite_hoe: 'scarlet_hoe',
  ancient_relic_green: null,
  ancient_relic_blue: null,
};

function migrateLegacyItemId(id: string | null | undefined): ItemId | null {
  if (!id) return null;
  if (id in LEGACY_ITEM_MAP) {
    return LEGACY_ITEM_MAP[id];
  }
  return id in ITEMS ? (id as ItemId) : null;
}

function migrateSlot(slot: InventorySlot | null | undefined): InventorySlot | null {
  if (!slot || slot.debugItem) return null;
  const migrated = migrateLegacyItemId(slot.itemId);
  if (!migrated || !ITEMS[migrated]) return null;
  const rawCount = Number(slot.count);
  if (!Number.isFinite(rawCount) || rawCount <= 0) return null;
  const count = Math.min(Math.floor(rawCount), ITEMS[migrated].maxStack);
  const dishData =
    slot.dishData &&
    typeof slot.dishData.dishKey === 'string' &&
    typeof slot.dishData.recipeKey === 'string' &&
    typeof slot.dishData.name === 'string'
      ? {
          ...slot.dishData,
          ingredients: [...slot.dishData.ingredients] as [ItemId, ItemId],
        }
      : undefined;
  const dur = getSlotDurabilityState(migrated, slot);
  const next: InventorySlot = {
    ...slot,
    itemId: migrated,
    count,
    ...(dishData ? { dishData } : {}),
  };
  delete next.debugItem;
  if (dur) {
    next.durability = dur.current;
    next.maxDurability = dur.max;
    if (dur.reinforced) {
      next.reinforced = true;
    } else {
      delete next.reinforced;
    }
  } else {
    delete next.durability;
    delete next.maxDurability;
    delete next.reinforced;
  }
  return next;
}

export function normalizeDiscoveredRecipes(raw?: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  for (const entry of raw) {
    if (typeof entry !== 'string') continue;
    const parsed = parseRecipeKey(entry);
    if (parsed) {
      seen.add(`${parsed[0]}+${parsed[1]}`);
    }
  }
  return Array.from(seen);
}

function validateEquipItem(id: ItemId | null, expected: EquipSlotType): ItemId | null {
  if (!id) return null;
  const def = ITEMS[id];
  if (!def || def.equipSlot !== expected) return null;
  return id;
}

export function normalizeUnlockedWorkbenches(raw?: unknown): CraftingStation[] {
  const valid = new Set<CraftingStation>(['WORKBENCH']);
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (typeof item === 'string' && WORKBENCH_TIERS.includes(item as CraftingStation)) {
        valid.add(item as CraftingStation);
      }
    }
  }
  return WORKBENCH_TIERS.filter((tier) => valid.has(tier));
}

export function createEmptyEquipment(): PlayerEquipment {
  return {
    helm: null,
    breast: null,
    pants: null,
    necklace: null,
    ring1: null,
    ring2: null,
    offhand: null,
    lantern: null,
    bag: null,
    pet: null,
  };
}

export interface SaveSummary {
  version?: 1 | 2 | 3;
  savedAt: number;
  biomeName: string;
  defeatedBossCount: number;
  coordinateSpace?: CoordinateSpace;
  corruptedV2?: boolean;
  corruptedV3?: boolean;
  corruptReason?: string;
  hasV1Backup?: boolean;
  hasV2Backup?: boolean;
  persistedChunkCount?: number;
}

export interface SerializedWorldMetadataV2 {
  crops: WorldData['crops'];
  chests: WorldData['chests'];
  furnaces?: WorldData['furnaces'];
  cookingPots?: WorldData['cookingPots'];
  salvageStations?: WorldData['salvageStations'];
  defeatedBosses: string[];
  pins?: MapPin[];
  placedTileKeys?: string[];
  skylights?: string[];
  activatedStatues?: WorldData['activatedStatues'];
  coreAwakened?: boolean;
  greatWallOpened?: boolean;
  scannedBosses?: WorldData['scannedBosses'];
  cloakedMerchantUnlocked?: boolean;
  beardedMerchantPos?: WorldData['beardedMerchantPos'];
  cloakedMerchantPos?: WorldData['cloakedMerchantPos'];
  bossSigils?: WorldData['bossSigils'];
  ghormOrbitAngle?: number;
  floorFires?: Record<string, number>;
}

export interface SerializedChunkV2 {
  chunkKey: string;
  cx: number;
  cy: number;
  tilesB64: string;
  baseFloorsB64: string;
  exploredB64: string;
  generated: boolean;
}

export interface SerializedSaveV2 {
  version: 2;
  savedAt: number;
  biomeName: string;
  coordinateSpace: CoordinateSpace;
  legacyCoreX: number;
  legacyCoreY: number;
  worldSeed: number;
  worldWidth: number;
  worldHeight: number;
  chunkSize: number;
  player: PlayerState;
  worldMetadata: SerializedWorldMetadataV2;
  chunks: SerializedChunkV2[];
}

export type LoadGameResult =
  | {
      status:
        | 'OK_V2'
        | 'MIGRATED_V1_TO_V2'
        | 'OK_V3'
        | 'MIGRATED_V1_TO_V3'
        | 'MIGRATED_V2_TO_V3';
      player: PlayerState;
      world: WorldData;
      chunkWorld: ChunkWorld;
      coordinateSpace: CoordinateSpace;
      legacyCoreX: number;
      legacyCoreY: number;
      savedAt: number;
      biomeName: string;
      worldId?: string;
      saveGeneration?: number;
      persistedChunkKeys?: string[];
    }
  | {
      status: 'NOT_FOUND';
    }
  | {
      status: 'CORRUPTED_V2' | 'CORRUPTED_V3';
      error: string;
      hasV1Backup: boolean;
      hasV2Backup?: boolean;
    }
  | {
      status: 'MIGRATION_FAILED';
      error: string;
    };

interface SerializedSave {
  version: number;
  savedAt: number;
  biomeName: string;
  player: PlayerState;
  world: {
    width: number;
    height: number;
    seed: number;
    tilesB64: string;
    baseFloorsB64: string;
    exploredB64: string;
    crops: WorldData['crops'];
    chests: WorldData['chests'];
    furnaces?: WorldData['furnaces'];
    cookingPots?: WorldData['cookingPots'];
    salvageStations?: WorldData['salvageStations'];
    defeatedBosses: string[];
    pins?: MapPin[];
    placedTileKeys?: string[];
    skylights?: string[];
    activatedStatues?: WorldData['activatedStatues'];
    coreAwakened?: boolean;
    greatWallOpened?: boolean;
    scannedBosses?: WorldData['scannedBosses'];
    cloakedMerchantUnlocked?: boolean;
    beardedMerchantPos?: WorldData['beardedMerchantPos'];
    cloakedMerchantPos?: WorldData['cloakedMerchantPos'];
    bossSigils?: WorldData['bossSigils'];
    ghormOrbitAngle?: number;
    floorFires?: Record<string, number>;
  };
}

export function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

const STRICT_BASE64_REGEX = /^[A-Za-z0-9+/]*={0,2}$/;

export function base64ToUint8(b64: string): Uint8Array {
  if (
    typeof b64 !== 'string' ||
    b64.length === 0 ||
    b64.length % 4 !== 0 ||
    !STRICT_BASE64_REGEX.test(b64)
  ) {
    throw new Error('Invalid Base64 data');
  }
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function sanitizeSlotForSave(slot: InventorySlot | null | undefined): InventorySlot | null {
  if (!slot || slot.debugItem) return null;
  const cloned = cloneInventorySlot(slot);
  delete cloned.debugItem;
  return cloned;
}

function sanitizeMetaForSave(meta: EquipItemMeta | undefined): EquipItemMeta | undefined {
  if (!meta || meta.debugItem) return undefined;
  const cloned = { ...meta };
  delete cloned.debugItem;
  return cloned;
}

function sanitizePlayerForSave(player: PlayerState): PlayerState {
  const normalizedSkills = normalizeSkills(player.skills);
  const sanitizedEquipment: PlayerEquipment = { ...player.equipment };
  const sanitizedEquipMeta: Partial<Record<EquipmentSlotKey, EquipItemMeta>> = {};
  for (const sk of Object.keys(sanitizedEquipment) as EquipmentSlotKey[]) {
    const m = player.equipmentMeta?.[sk];
    if (m?.debugItem) {
      sanitizedEquipment[sk] = null;
    } else {
      const cleanM = sanitizeMetaForSave(m);
      if (cleanM) sanitizedEquipMeta[sk] = cleanM;
    }
  }
  const sanitizedLoadouts = player.loadouts
    ? ([0, 1, 2].map((li) => {
        const lo = { ...player.loadouts![li] };
        for (const lk of Object.keys(lo) as LoadoutSlotKey[]) {
          if (player.loadoutMeta?.[li]?.[lk]?.debugItem) {
            lo[lk] = null;
          }
        }
        return lo;
      }) as PlayerState['loadouts'])
    : undefined;
  const sanitizedLoadoutMeta = player.loadoutMeta
    ? ([0, 1, 2].map((li) =>
        Object.fromEntries(
          Object.entries(player.loadoutMeta![li] ?? {})
            .map(([k, v]) => [k, sanitizeMetaForSave(v)])
            .filter(([, v]) => v !== undefined)
        )
      ) as PlayerState['loadoutMeta'])
    : undefined;

  return {
    ...player,
    inventory: player.inventory.map((s) => sanitizeSlotForSave(s)),
    equipment: sanitizedEquipment,
    equipmentMeta: sanitizedEquipMeta,
    pouches: [...(player.pouches ?? [null, null, null, null])] as PlayerState['pouches'],
    pouchInventories: (
      player.pouchInventories ?? [[], [], [], []]
    ).map((arr) => arr.map((s) => sanitizeSlotForSave(s))) as PlayerState['pouchInventories'],
    trashedItem: sanitizeSlotForSave(player.trashedItem),
    petState: player.petState
      ? { ...player.petState, skills: { ...player.petState.skills } }
      : createDefaultPetState(),
    souls: normalizeSouls(player.souls),
    loadouts: sanitizedLoadouts,
    loadoutMeta: sanitizedLoadoutMeta,
    skills: normalizedSkills,
    unlockedWorkbenches: normalizeUnlockedWorkbenches(player.unlockedWorkbenches),
    discoveredRecipes: normalizeDiscoveredRecipes(player.discoveredRecipes),
    permanentHpBonus: player.permanentHpBonus ?? 0,
    consumedGoldenLarvaMeat: Boolean(player.consumedGoldenLarvaMeat),
  };
}

function sanitizeWorldMetadataForSave(world: WorldData): SerializedWorldMetadataV2 {
  return {
    crops: Object.fromEntries(
      Object.entries(world.crops || {}).map(([k, v]) => [k, { ...v }])
    ),
    chests: Object.fromEntries(
      Object.entries(world.chests || {}).map(([ckey, c]) => [
        ckey,
        {
          key: c.key,
          slots: (c.slots || []).map((s) => sanitizeSlotForSave(s)),
        },
      ])
    ),
    furnaces: Object.fromEntries(
      Object.entries(world.furnaces || {}).map(([fkey, f]) => [
        fkey,
        {
          key: f.key,
          station: f.station,
          input: sanitizeSlotForSave(f.input),
          output: sanitizeSlotForSave(f.output),
          progress: Math.max(0, Number(f.progress) || 0),
        },
      ])
    ),
    cookingPots: Object.fromEntries(
      Object.entries(world.cookingPots || {}).map(([pkey, p]) => [
        pkey,
        {
          key: p.key,
          slot1: sanitizeSlotForSave(p.slot1),
          slot2: sanitizeSlotForSave(p.slot2),
          output: sanitizeSlotForSave(p.output),
          progress: Math.max(0, Number(p.progress) || 0),
        },
      ])
    ),
    salvageStations: Object.fromEntries(
      Object.entries(world.salvageStations || {}).map(([skey, st]) => [
        skey,
        {
          key: st.key,
          slots: (st.slots || []).slice(0, 6).map((s) => sanitizeSlotForSave(s)),
        },
      ])
    ),
    defeatedBosses: [...(world.defeatedBosses ?? [])],
    pins: world.pins ? world.pins.map((p) => ({ ...p })) : [],
    placedTileKeys: world.placedTileKeys ? [...world.placedTileKeys] : [],
    skylights: world.skylights ? [...world.skylights] : [],
    activatedStatues: world.activatedStatues
      ? { ...world.activatedStatues }
      : { glurch: false, ghorm: false, malugaz: false },
    coreAwakened: Boolean(world.coreAwakened),
    greatWallOpened: Boolean(world.greatWallOpened),
    scannedBosses: world.scannedBosses
      ? { ...world.scannedBosses }
      : { ghorm: false, malugaz: false },
    cloakedMerchantUnlocked: Boolean(world.cloakedMerchantUnlocked),
    beardedMerchantPos: world.beardedMerchantPos ? { ...world.beardedMerchantPos } : undefined,
    cloakedMerchantPos: world.cloakedMerchantPos ? { ...world.cloakedMerchantPos } : undefined,
    bossSigils: world.bossSigils
      ? {
          glurch: { ...world.bossSigils.glurch },
          ghorm: { ...world.bossSigils.ghorm },
          malugaz: { ...world.bossSigils.malugaz },
        }
      : undefined,
    ghormOrbitAngle: Number.isFinite(world.ghormOrbitAngle) ? world.ghormOrbitAngle : undefined,
    floorFires: world.floorFires ? { ...world.floorFires } : {},
  };
}

export class ChunkEncodeCache {
  private readonly entries = new Map<
    string,
    { chunkRef: ChunkData; revision: number; serialized: SerializedChunkV2 }
  >();

  public clear(): void {
    this.entries.clear();
  }

  public invalidate(chunkKey: string): void {
    this.entries.delete(chunkKey);
  }

  public getCachedCount(): number {
    return this.entries.size;
  }

  private encodeSingleChunk(
    chunk: ChunkData,
    rev: number
  ): { serialized: SerializedChunkV2; reencoded: boolean } {
    const cached = this.entries.get(chunk.key);
    if (cached && cached.chunkRef === chunk && !chunk.dirty && cached.revision === rev) {
      return { serialized: cached.serialized, reencoded: false };
    }
    const serialized: SerializedChunkV2 = {
      chunkKey: chunk.key,
      cx: chunk.cx,
      cy: chunk.cy,
      tilesB64: uint8ToBase64(chunk.tiles),
      baseFloorsB64: uint8ToBase64(chunk.baseFloors),
      exploredB64: uint8ToBase64(chunk.explored),
      generated: true,
    };
    this.entries.set(chunk.key, {
      chunkRef: chunk,
      revision: rev,
      serialized,
    });
    return { serialized, reencoded: true };
  }

  public encodeAllGeneratedChunks(chunkWorld: ChunkWorld): {
    chunks: SerializedChunkV2[];
    capturedRevisions: Map<string, number>;
    reencodedKeys: string[];
  } {
    const chunks: SerializedChunkV2[] = [];
    const capturedRevisions = new Map<string, number>();
    const reencodedKeys: string[] = [];

    for (const chunk of chunkWorld.getAllChunks()) {
      if (!chunk.generated) continue;
      const rev = chunkWorld.getChunkRevision(chunk.cx, chunk.cy);
      capturedRevisions.set(chunk.key, rev);
      const { serialized, reencoded } = this.encodeSingleChunk(chunk, rev);
      if (reencoded) {
        reencodedKeys.push(chunk.key);
      }
      chunks.push(serialized);
    }

    return { chunks, capturedRevisions, reencodedKeys };
  }

  /**
   * Encodes ONLY chunks that need persistence (dirty chunks, or all generated chunks when
   * initializing baseline/migration). Clean chunks that do not need persistence are neither
   * re-encoded nor returned in `chunkRecords`.
   */
  public encodeChunksForV3(params: {
    chunkWorld: ChunkWorld;
    worldId: string;
    saveGeneration: number;
    snapshotId: string;
    updatedAt: number;
    persistedChunkKeys: ReadonlySet<string>;
    forceIncludeAllGenerated?: boolean;
    targetChunkKeys?: ReadonlySet<string>;
  }): {
    chunkRecords: StoredChunkRecordV3[];
    capturedRevisions: Map<string, number>;
    reencodedKeys: string[];
    persistedKeySetAfter: string[];
    chunkRevisionsAfter: Record<string, number>;
  } {
    const chunkRecords: StoredChunkRecordV3[] = [];
    const capturedRevisions = new Map<string, number>();
    const reencodedKeys: string[] = [];
    const nextPersistedKeys = new Set<string>(params.persistedChunkKeys);
    const chunkRevisionsAfter: Record<string, number> = {};

    for (const chunk of params.chunkWorld.getAllChunks()) {
      if (!chunk.generated) continue;
      if (params.targetChunkKeys && !params.targetChunkKeys.has(chunk.key)) {
        continue;
      }
      const rev = params.chunkWorld.getChunkRevision(chunk.cx, chunk.cy);
      const needsWrite = params.targetChunkKeys
        ? true
        : params.forceIncludeAllGenerated
          ? chunk.dirty || !params.persistedChunkKeys.has(chunk.key)
          : chunk.dirty;

      if (!needsWrite) {
        if (nextPersistedKeys.has(chunk.key)) {
          chunkRevisionsAfter[chunk.key] = rev;
        }
        continue;
      }

      capturedRevisions.set(chunk.key, rev);
      const { serialized, reencoded } = this.encodeSingleChunk(chunk, rev);
      if (reencoded) {
        reencodedKeys.push(chunk.key);
      }

      nextPersistedKeys.add(chunk.key);
      chunkRevisionsAfter[chunk.key] = rev;
      chunkRecords.push({
        version: 3,
        worldId: params.worldId,
        worldSeed: params.chunkWorld.seed,
        chunkKey: serialized.chunkKey,
        cx: serialized.cx,
        cy: serialized.cy,
        revision: rev,
        savedGeneration: params.saveGeneration,
        snapshotId: params.snapshotId,
        updatedAt: params.updatedAt,
        generated: true,
        tilesB64: serialized.tilesB64,
        baseFloorsB64: serialized.baseFloorsB64,
        exploredB64: serialized.exploredB64,
      });
    }

    return {
      chunkRecords,
      capturedRevisions,
      reencodedKeys,
      persistedKeySetAfter: Array.from(nextPersistedKeys),
      chunkRevisionsAfter,
    };
  }
}

export function buildSerializedSaveV2(params: {
  player: PlayerState;
  world: WorldData;
  chunkWorld: ChunkWorld;
  biomeName: string;
  coordinateSpace: CoordinateSpace;
  legacyCoreX: number;
  legacyCoreY: number;
  encodeCache?: ChunkEncodeCache;
}): {
  payload: SerializedSaveV2;
  summary: SaveSummaryV2Record;
  capturedRevisions: Map<string, number>;
  reencodedKeys: string[];
} {
  const {
    player,
    world,
    chunkWorld,
    biomeName,
    coordinateSpace,
    legacyCoreX,
    legacyCoreY,
    encodeCache,
  } = params;

  const { chunks, capturedRevisions, reencodedKeys } = encodeCache
    ? encodeCache.encodeAllGeneratedChunks(chunkWorld)
    : new ChunkEncodeCache().encodeAllGeneratedChunks(chunkWorld);

  const savedAt = Date.now();
  const sanitizedPlayer = sanitizePlayerForSave(player);
  const worldMetadata = sanitizeWorldMetadataForSave(world);

  const payload: SerializedSaveV2 = {
    version: 2,
    savedAt,
    biomeName,
    coordinateSpace,
    legacyCoreX,
    legacyCoreY,
    worldSeed: chunkWorld.seed,
    worldWidth: world.width,
    worldHeight: world.height,
    chunkSize: CHUNK_SIZE,
    player: sanitizedPlayer,
    worldMetadata,
    chunks,
  };

  const summary: SaveSummaryV2Record = {
    version: 2,
    savedAt,
    biomeName: biomeName || '古代コアの聖域',
    defeatedBossCount: worldMetadata.defeatedBosses.length,
    coordinateSpace,
  };

  return { payload, summary, capturedRevisions, reencodedKeys };
}

export function saveGameToStorage(
  player: PlayerState,
  world: LegacyWorldData,
  biomeName: string
): boolean {
  try {
    const sanitizedPlayer = sanitizePlayerForSave(player);
    const meta = sanitizeWorldMetadataForSave(world);
    const payload: SerializedSave = {
      version: 1,
      savedAt: Date.now(),
      biomeName,
      player: sanitizedPlayer,
      world: {
        width: world.width,
        height: world.height,
        seed: world.seed,
        tilesB64: uint8ToBase64(world.tiles),
        baseFloorsB64: uint8ToBase64(world.baseFloors),
        exploredB64: uint8ToBase64(world.explored),
        ...meta,
      },
    };
    localStorage.setItem(SAVE_KEY, JSON.stringify(payload));
    return true;
  } catch (err) {
    console.error('Save failed:', err);
    return false;
  }
}

function normalizeLoadedPlayer(rawPlayer: PlayerState): PlayerState {
  const loadedInv = rawPlayer.inventory || [];
  const normalizedInv: Array<InventorySlot | null> = Array(45).fill(null);
  for (let i = 0; i < Math.min(45, loadedInv.length); i++) {
    normalizedInv[i] = migrateSlot(loadedInv[i]);
  }

  const normalizedSkills = normalizeSkills(rawPlayer.skills);
  const rawEq = (rawPlayer.equipment ?? {}) as Record<string, string | null | undefined>;
  const equipment: PlayerEquipment = {
    helm: validateEquipItem(migrateLegacyItemId(rawEq.helm ?? rawEq.HEAD), EquipSlotType.HEAD),
    breast: validateEquipItem(migrateLegacyItemId(rawEq.breast ?? rawEq.BODY), EquipSlotType.BODY),
    pants: validateEquipItem(migrateLegacyItemId(rawEq.pants ?? rawEq.PANTS), EquipSlotType.PANTS),
    necklace: validateEquipItem(
      migrateLegacyItemId(rawEq.necklace ?? rawEq.NECKLACE ?? rawEq.CHARM),
      EquipSlotType.NECKLACE
    ),
    ring1: validateEquipItem(migrateLegacyItemId(rawEq.ring1), EquipSlotType.RING),
    ring2: validateEquipItem(migrateLegacyItemId(rawEq.ring2), EquipSlotType.RING),
    offhand: validateEquipItem(migrateLegacyItemId(rawEq.offhand ?? rawEq.OFFHAND), EquipSlotType.OFFHAND),
    lantern: validateEquipItem(migrateLegacyItemId(rawEq.lantern ?? rawEq.LANTERN), EquipSlotType.LANTERN),
    bag: validateEquipItem(migrateLegacyItemId(rawEq.bag ?? rawEq.BAG), EquipSlotType.BAG),
    pet: validateEquipItem(migrateLegacyItemId(rawEq.pet ?? rawEq.PET), EquipSlotType.PET),
  };

  const legacySinglePouch = validateEquipItem(
    migrateLegacyItemId(rawEq.pouch ?? rawEq.POUCH),
    EquipSlotType.POUCH
  );
  const rawPouches = rawPlayer.pouches;
  const pouches: PlayerState['pouches'] = [
    validateEquipItem(migrateLegacyItemId(rawPouches?.[0] ?? legacySinglePouch), EquipSlotType.POUCH),
    validateEquipItem(migrateLegacyItemId(rawPouches?.[1]), EquipSlotType.POUCH),
    validateEquipItem(migrateLegacyItemId(rawPouches?.[2]), EquipSlotType.POUCH),
    validateEquipItem(migrateLegacyItemId(rawPouches?.[3]), EquipSlotType.POUCH),
  ];

  const rawPouchInvs = rawPlayer.pouchInventories ?? [[], [], [], []];
  const invalidPouchOverflow: InventorySlot[] = [];
  const pouchInventories: PlayerState['pouchInventories'] = [0, 1, 2, 3].map((pi) => {
    const pId = pouches[pi];
    if (!pId) return [];
    const pDef = ITEMS[pId];
    const cap = pDef.pouchCapacity ?? 10;
    const cat = pDef.pouchCategory ?? 'ORE_BLOCK';
    const arr: Array<InventorySlot | null> = Array(cap).fill(null);
    const src = rawPouchInvs[pi] ?? [];
    for (let si = 0; si < src.length; si++) {
      const s = migrateSlot(src[si]);
      if (!s || !ITEMS[s.itemId]) continue;
      if (si < cap && canItemFitPouchCategory(cat, ITEMS[s.itemId], s.itemId)) {
        arr[si] = s;
      } else {
        invalidPouchOverflow.push(s);
      }
    }
    return arr;
  }) as PlayerState['pouchInventories'];

  for (const extra of invalidPouchOverflow) {
    const emptyIdx = normalizedInv.findIndex((x) => !x);
    if (emptyIdx >= 0) {
      normalizedInv[emptyIdx] = extra;
    }
  }

  const currentLoadoutFromEq: EquipmentLoadout = {
    helm: equipment.helm,
    breast: equipment.breast,
    pants: equipment.pants,
    necklace: equipment.necklace,
    ring1: equipment.ring1,
    ring2: equipment.ring2,
    offhand: equipment.offhand,
  };

  const rawLoadouts = rawPlayer.loadouts;
  const activeLoadout: 0 | 1 | 2 =
    rawPlayer.activeLoadout === 1 || rawPlayer.activeLoadout === 2
      ? rawPlayer.activeLoadout
      : 0;
  const normalizeLoadout = (lo?: Partial<EquipmentLoadout>): EquipmentLoadout => ({
    helm: validateEquipItem(migrateLegacyItemId(lo?.helm), EquipSlotType.HEAD),
    breast: validateEquipItem(migrateLegacyItemId(lo?.breast), EquipSlotType.BODY),
    pants: validateEquipItem(migrateLegacyItemId(lo?.pants), EquipSlotType.PANTS),
    necklace: validateEquipItem(migrateLegacyItemId(lo?.necklace), EquipSlotType.NECKLACE),
    ring1: validateEquipItem(migrateLegacyItemId(lo?.ring1), EquipSlotType.RING),
    ring2: validateEquipItem(migrateLegacyItemId(lo?.ring2), EquipSlotType.RING),
    offhand: validateEquipItem(migrateLegacyItemId(lo?.offhand), EquipSlotType.OFFHAND),
  });
  const loadouts: [EquipmentLoadout, EquipmentLoadout, EquipmentLoadout] = rawLoadouts
    ? [
        normalizeLoadout(rawLoadouts[0]),
        normalizeLoadout(rawLoadouts[1]),
        normalizeLoadout(rawLoadouts[2]),
      ]
    : [{ ...currentLoadoutFromEq }, { ...EMPTY_LOADOUT }, { ...EMPTY_LOADOUT }];
  loadouts[activeLoadout] = { ...currentLoadoutFromEq };

  const normalizeMetaForId = (
    itemId: ItemId | null,
    rawMeta?: EquipItemMeta | null
  ): EquipItemMeta | undefined => {
    if (!itemId) return undefined;
    const dur = getSlotDurabilityState(itemId, rawMeta);
    if (!dur && !rawMeta?.upgradeLevel) return undefined;
    return {
      ...(dur
        ? {
            durability: dur.current,
            maxDurability: dur.max,
            ...(dur.reinforced ? { reinforced: true } : {}),
          }
        : {}),
      ...(rawMeta?.upgradeLevel ? { upgradeLevel: rawMeta.upgradeLevel } : {}),
    };
  };

  const rawEqMeta = rawPlayer.equipmentMeta ?? {};
  const equipmentMeta: Partial<Record<EquipmentSlotKey, EquipItemMeta>> = {};
  for (const sk of Object.keys(equipment) as EquipmentSlotKey[]) {
    const m = normalizeMetaForId(equipment[sk], rawEqMeta[sk]);
    if (m) equipmentMeta[sk] = m;
  }

  const loadoutKeys: LoadoutSlotKey[] = [
    'helm',
    'breast',
    'pants',
    'necklace',
    'ring1',
    'ring2',
    'offhand',
  ];
  const rawLoadoutMeta = rawPlayer.loadoutMeta;
  const loadoutMeta: [
    Partial<Record<LoadoutSlotKey, EquipItemMeta>>,
    Partial<Record<LoadoutSlotKey, EquipItemMeta>>,
    Partial<Record<LoadoutSlotKey, EquipItemMeta>>,
  ] = [{}, {}, {}];
  for (let li = 0; li < 3; li++) {
    const src = rawLoadoutMeta?.[li] ?? {};
    for (const lk of loadoutKeys) {
      const m = normalizeMetaForId(loadouts[li][lk], src[lk]);
      if (m) loadoutMeta[li][lk] = m;
    }
  }
  const activeEqToLoadoutMeta: Partial<Record<LoadoutSlotKey, EquipItemMeta>> = {};
  for (const lk of loadoutKeys) {
    if (equipmentMeta[lk]) activeEqToLoadoutMeta[lk] = { ...equipmentMeta[lk] };
  }
  loadoutMeta[activeLoadout] = activeEqToLoadoutMeta;

  return {
    x: rawPlayer.x,
    y: rawPlayer.y,
    vx: rawPlayer.vx ?? 0,
    vy: rawPlayer.vy ?? 0,
    facingX: rawPlayer.facingX ?? 0,
    facingY: rawPlayer.facingY ?? 1,
    hp: rawPlayer.hp ?? 100,
    maxHp: rawPlayer.maxHp ?? 100,
    hunger: rawPlayer.hunger ?? 100,
    maxHunger: rawPlayer.maxHunger ?? 100,
    invulnTimer: 0,
    attackCooldown: 0,
    swingTimer: 0,
    swingAngle: 0,
    skills: normalizedSkills,
    inventory: normalizedInv,
    selectedHotbar: Math.min(9, Math.max(0, rawPlayer.selectedHotbar ?? 0)),
    equipment,
    equipmentMeta,
    pouches,
    pouchInventories,
    trashedItem: migrateSlot(rawPlayer.trashedItem),
    petState: normalizePetState(rawPlayer.petState),
    souls: normalizeSouls(rawPlayer.souls),
    activeLoadout,
    loadouts,
    loadoutMeta,
    buffTimer: rawPlayer.buffTimer ?? 0,
    buffAttack: rawPlayer.buffAttack ?? 0,
    buffSpeed: rawPlayer.buffSpeed ?? 0,
    buffDefense: rawPlayer.buffDefense ?? 0,
    buffMeleePct: rawPlayer.buffMeleePct ?? 0,
    buffRangePct: rawPlayer.buffRangePct ?? 0,
    spawnX: rawPlayer.spawnX,
    spawnY: rawPlayer.spawnY,
    offhandCooldown: 0,
    guardTimer: 0,
    unlockedWorkbenches: normalizeUnlockedWorkbenches(rawPlayer.unlockedWorkbenches),
    discoveredRecipes: normalizeDiscoveredRecipes(rawPlayer.discoveredRecipes),
    permanentHpBonus: Number.isFinite(rawPlayer.permanentHpBonus) ? rawPlayer.permanentHpBonus : 0,
    consumedGoldenLarvaMeat: Boolean(rawPlayer.consumedGoldenLarvaMeat),
  };
}

function normalizeLoadedWorldMetadata(
  rawMeta: SerializedWorldMetadataV2,
  cx: number,
  cy: number
): Omit<WorldData, 'width' | 'height' | 'seed'> {
  const migratedChests: WorldData['chests'] = {};
  for (const [ckey, cdata] of Object.entries(rawMeta.chests || {})) {
    if (!cdata) continue;
    migratedChests[ckey] = {
      key: cdata.key || ckey,
      slots: (cdata.slots || []).map((s) => migrateSlot(s)),
    };
  }

  const validFurnaceStations = new Set<FurnaceStation>([
    'FURNACE',
    'SMELTER',
    'FURY_FORGE',
    'GLASS_SMELTER',
  ]);
  const migratedFurnaces: Record<string, FurnaceData> = {};
  for (const [fkey, fdata] of Object.entries(rawMeta.furnaces || {})) {
    if (!fdata || !validFurnaceStations.has(fdata.station)) continue;
    const rawProg = Number(fdata.progress);
    migratedFurnaces[fkey] = {
      key: fdata.key || fkey,
      station: fdata.station,
      input: migrateSlot(fdata.input),
      output: migrateSlot(fdata.output),
      progress: Number.isFinite(rawProg) && rawProg > 0 ? rawProg : 0,
    };
  }

  const migratedCookingPots: Record<string, CookingPotData> = {};
  for (const [pkey, pdata] of Object.entries(rawMeta.cookingPots || {})) {
    if (!pdata) continue;
    const rawProg = Number(pdata.progress);
    migratedCookingPots[pkey] = {
      key: pdata.key || pkey,
      slot1: migrateSlot(pdata.slot1),
      slot2: migrateSlot(pdata.slot2),
      output: migrateSlot(pdata.output),
      progress: Number.isFinite(rawProg) && rawProg > 0 ? rawProg : 0,
    };
  }

  const migratedSalvageStations: Record<string, SalvageStationData> = {};
  for (const [skey, st] of Object.entries(rawMeta.salvageStations || {})) {
    if (!st) continue;
    const arr: Array<InventorySlot | null> = Array(6).fill(null);
    const srcSlots = Array.isArray(st.slots) ? st.slots : [];
    for (let i = 0; i < Math.min(6, srcSlots.length); i++) {
      arr[i] = migrateSlot(srcSlots[i]);
    }
    migratedSalvageStations[skey] = {
      key: st.key || skey,
      slots: arr,
    };
  }

  const validCrops = new Set<string>(Object.values(CropType));
  const migratedCrops: WorldData['crops'] = {};
  for (const [ckey, cval] of Object.entries(rawMeta.crops || {})) {
    if (!cval) continue;
    const rawType = String((cval as { type?: unknown }).type ?? '');
    const nextType =
      rawType === 'CAVE_WHEAT'
        ? CropType.HEART_BERRY
        : rawType === 'GLOW_MUSHROOM'
          ? CropType.GLOW_TULIP
          : validCrops.has(rawType)
            ? (rawType as CropType)
            : CropType.HEART_BERRY;
    migratedCrops[ckey] = { ...cval, type: nextType };
  }

  const defeatedFiltered = (rawMeta.defeatedBosses || []).filter(
    (b) => b !== 'boss_slime_king' && b !== 'boss_iron_titan'
  );

  const rawActivatedStatues = rawMeta.activatedStatues;
  const activatedStatues = {
    glurch: rawActivatedStatues?.glurch === true,
    ghorm: rawActivatedStatues?.ghorm === true,
    malugaz: rawActivatedStatues?.malugaz === true,
  };

  return {
    crops: migratedCrops,
    chests: migratedChests,
    furnaces: migratedFurnaces,
    cookingPots: migratedCookingPots,
    salvageStations: migratedSalvageStations,
    defeatedBosses: defeatedFiltered,
    pins: rawMeta.pins ? rawMeta.pins.map((p) => ({ ...p })) : [],
    placedTileKeys: rawMeta.placedTileKeys ? [...rawMeta.placedTileKeys] : [],
    skylights: rawMeta.skylights ? [...rawMeta.skylights] : [],
    activatedStatues,
    coreAwakened: Boolean(rawMeta.coreAwakened),
    greatWallOpened: Boolean(rawMeta.greatWallOpened),
    scannedBosses: rawMeta.scannedBosses
      ? { ...rawMeta.scannedBosses }
      : { ghorm: false, malugaz: false },
    cloakedMerchantUnlocked: Boolean(rawMeta.cloakedMerchantUnlocked),
    beardedMerchantPos: rawMeta.beardedMerchantPos
      ? { ...rawMeta.beardedMerchantPos }
      : { x: cx - 3.5, y: cy + 2.5 },
    cloakedMerchantPos: rawMeta.cloakedMerchantPos
      ? { ...rawMeta.cloakedMerchantPos }
      : { x: cx + 3.5, y: cy + 2.5 },
    bossSigils: rawMeta.bossSigils
      ? {
          glurch: { ...rawMeta.bossSigils.glurch },
          ghorm: { ...rawMeta.bossSigils.ghorm },
          malugaz: { ...rawMeta.bossSigils.malugaz },
        }
      : {
          glurch: { tx: cx + 46, ty: cy - 46 },
          ghorm: { tx: cx + 250, ty: cy },
          malugaz: { tx: cx - 160, ty: cy - 160 },
        },
    ghormOrbitAngle: Number.isFinite(rawMeta.ghormOrbitAngle)
      ? rawMeta.ghormOrbitAngle
      : -Math.PI * 0.25,
    floorFires: rawMeta.floorFires ? { ...rawMeta.floorFires } : {},
  };
}

function stripLegacyBuffers(world: LegacyWorldData): WorldData {
  const { tiles: _t, baseFloors: _f, explored: _e, ...runtimeWorld } = world;
  void _t;
  void _f;
  void _e;
  return runtimeWorld;
}

export function loadGameFromStorage(): {
  player: PlayerState;
  world: LegacyWorldData;
} | null {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SerializedSave;
    if (!parsed || parsed.version !== 1 || !parsed.world || !parsed.player) {
      return null;
    }

    const wWidth = parsed.world.width || 640;
    const wHeight = parsed.world.height || 640;
    const expectedLen = wWidth * wHeight;
    const tiles = base64ToUint8(parsed.world.tilesB64);
    const baseFloors = base64ToUint8(parsed.world.baseFloorsB64);
    const explored = base64ToUint8(parsed.world.exploredB64);
    if (tiles.length !== expectedLen || baseFloors.length !== expectedLen || explored.length !== expectedLen) {
      return null;
    }

    const player = normalizeLoadedPlayer(parsed.player);
    const cx = Math.floor(wWidth / 2);
    const cy = Math.floor(wHeight / 2);
    const wIdx = (x: number, y: number) => y * wWidth + x;

    if (cx >= 6 && cx < wWidth - 6 && cy >= 6 && cy < wHeight - 6) {
      for (let i = 0; i < tiles.length; i++) {
        const t = tiles[i] as TileType;
        if (
          t === TileType.GLURCH_STATUE ||
          t === TileType.GHORM_STATUE ||
          t === TileType.MALUGAZ_STATUE
        ) {
          tiles[i] = baseFloors[i] || TileType.RUIN_FLOOR;
        }
      }
      const canonicalStatues: Array<{ x: number; y: number; tile: TileType }> = [
        { x: cx, y: cy - 4, tile: TileType.GLURCH_STATUE },
        { x: cx - 4, y: cy, tile: TileType.GHORM_STATUE },
        { x: cx + 4, y: cy, tile: TileType.MALUGAZ_STATUE },
      ];
      for (const st of canonicalStatues) {
        const ti = wIdx(st.x, st.y);
        baseFloors[ti] = TileType.RUIN_FLOOR;
        tiles[ti] = st.tile;
        if (explored[wIdx(cx, cy)] === 1) {
          explored[ti] = 1;
        }
      }
    }

    const meta = normalizeLoadedWorldMetadata(parsed.world, cx, cy);
    const world: LegacyWorldData = {
      width: wWidth,
      height: wHeight,
      seed: parsed.world.seed,
      tiles,
      baseFloors,
      explored,
      ...meta,
    };
    return {
      player,
      world,
    };
  } catch (err) {
    console.error('Load failed:', err);
    return null;
  }
}

export function parseAndRestoreSaveV2(
  raw: unknown,
  options?: {
    expectedCoordinateSpace?: CoordinateSpace;
    allowLegacyUpgrade?: boolean;
  }
): {
  version: 2;
  savedAt: number;
  biomeName: string;
  coordinateSpace: CoordinateSpace;
  sourceCoordinateSpace: CoordinateSpace;
  migratedCoordinateSpace: boolean;
  legacyCoreX: number;
  legacyCoreY: number;
  player: PlayerState;
  world: WorldData;
  chunkWorld: ChunkWorld;
} {
  if (!raw || typeof raw !== 'object') {
    throw new Error('v2 save payload is missing or not an object.');
  }
  const obj = raw as Partial<SerializedSaveV2>;
  if (obj.version !== 2) {
    throw new Error(`Invalid v2 save version: ${String(obj.version)}`);
  }
  if (obj.coordinateSpace !== 'LEGACY_640' && obj.coordinateSpace !== 'CORE_CENTERED') {
    throw new Error(`Invalid coordinateSpace in v2 save: ${String(obj.coordinateSpace)}`);
  }
  const sourceCoordinateSpace: CoordinateSpace = obj.coordinateSpace;
  const expectedSpace = options?.expectedCoordinateSpace;
  const allowLegacyUpgrade = options?.allowLegacyUpgrade ?? true;
  if (expectedSpace && sourceCoordinateSpace !== expectedSpace) {
    const isAllowedUpgrade =
      allowLegacyUpgrade &&
      sourceCoordinateSpace === 'LEGACY_640' &&
      expectedSpace === 'CORE_CENTERED';
    if (!isAllowedUpgrade) {
      throw new Error(
        `Coordinate space mismatch: save is "${sourceCoordinateSpace}", expected "${expectedSpace}"`
      );
    }
  }
  if (!Number.isFinite(obj.legacyCoreX) || !Number.isFinite(obj.legacyCoreY)) {
    throw new Error('Invalid legacyCoreX / legacyCoreY in v2 save.');
  }
  if (!Number.isFinite(obj.worldSeed)) {
    throw new Error('Invalid worldSeed in v2 save.');
  }
  if (
    !Number.isSafeInteger(obj.worldWidth) ||
    !Number.isSafeInteger(obj.worldHeight) ||
    (obj.worldWidth as number) <= 0 ||
    (obj.worldHeight as number) <= 0
  ) {
    throw new Error(`Invalid world dimensions in v2 save: ${obj.worldWidth}x${obj.worldHeight}`);
  }
  if (obj.chunkSize !== CHUNK_SIZE) {
    throw new Error(`Unsupported chunkSize in v2 save: ${String(obj.chunkSize)}`);
  }
  if (
    !obj.player ||
    typeof obj.player !== 'object' ||
    !Number.isFinite(obj.player.x) ||
    !Number.isFinite(obj.player.y)
  ) {
    throw new Error('Invalid player data in v2 save.');
  }
  if (!obj.worldMetadata || typeof obj.worldMetadata !== 'object') {
    throw new Error('Missing worldMetadata in v2 save.');
  }
  if (!Array.isArray(obj.chunks) || obj.chunks.length === 0) {
    throw new Error('Missing or empty chunks array in v2 save.');
  }

  const chunkWorld = new ChunkWorld(obj.worldSeed as number);
  const seenKeys = new Set<string>();

  for (let i = 0; i < obj.chunks.length; i++) {
    const rawChunk = obj.chunks[i];
    if (!rawChunk || typeof rawChunk !== 'object') {
      throw new Error(`Invalid chunk entry at index ${i}`);
    }
    if (!Number.isSafeInteger(rawChunk.cx) || !Number.isSafeInteger(rawChunk.cy)) {
      throw new Error(`Invalid chunk coordinates at index ${i}: (${rawChunk.cx}, ${rawChunk.cy})`);
    }
    const expectedKey = getChunkKey(rawChunk.cx, rawChunk.cy);
    if (typeof rawChunk.chunkKey !== 'string' || rawChunk.chunkKey !== expectedKey) {
      throw new Error(
        `Chunk key mismatch at index ${i}: expected "${expectedKey}", got "${String(rawChunk.chunkKey)}"`
      );
    }
    if (seenKeys.has(expectedKey)) {
      throw new Error(`Duplicate chunkKey "${expectedKey}" in v2 save.`);
    }
    seenKeys.add(expectedKey);

    if (rawChunk.generated !== true) {
      throw new Error(`Chunk "${expectedKey}" has invalid generated flag: ${String(rawChunk.generated)}`);
    }

    const tiles = base64ToUint8(rawChunk.tilesB64);
    const baseFloors = base64ToUint8(rawChunk.baseFloorsB64);
    const explored = base64ToUint8(rawChunk.exploredB64);

    if (
      tiles.length !== CHUNK_TILE_COUNT ||
      baseFloors.length !== CHUNK_TILE_COUNT ||
      explored.length !== CHUNK_TILE_COUNT
    ) {
      throw new Error(
        `Chunk "${expectedKey}" decoded byte length mismatch (tiles=${tiles.length}, floors=${baseFloors.length}, explored=${explored.length})`
      );
    }

    chunkWorld.restoreChunk({
      cx: rawChunk.cx,
      cy: rawChunk.cy,
      chunkKey: rawChunk.chunkKey,
      tiles,
      baseFloors,
      explored,
      generated: true,
    });
  }
  chunkWorld.setGenerator(createDeterministicChunkGenerator());

  const legacyCoreX = obj.legacyCoreX as number;
  const legacyCoreY = obj.legacyCoreY as number;
  const worldWidth = obj.worldWidth as number;
  const worldHeight = obj.worldHeight as number;
  const normalizedPlayer = normalizeLoadedPlayer(obj.player);
  const metaCx = sourceCoordinateSpace === 'CORE_CENTERED' ? NEW_CORE_X : legacyCoreX;
  const metaCy = sourceCoordinateSpace === 'CORE_CENTERED' ? NEW_CORE_Y : legacyCoreY;
  const normalizedMeta = normalizeLoadedWorldMetadata(obj.worldMetadata, metaCx, metaCy);

  const baseWorld: WorldData = {
    width: worldWidth,
    height: worldHeight,
    seed: obj.worldSeed as number,
    ...normalizedMeta,
  };

  const needsUpgradeToCoreCentered =
    sourceCoordinateSpace === 'LEGACY_640' && expectedSpace === 'CORE_CENTERED';

  let finalPlayer = normalizedPlayer;
  let finalWorld = baseWorld;
  let finalCoordinateSpace: CoordinateSpace = sourceCoordinateSpace;

  if (needsUpgradeToCoreCentered) {
    finalPlayer = convertPlayerStateToNew(normalizedPlayer, legacyCoreX, legacyCoreY)!;
    const convertedMeta = convertWorldMetadataToNew(baseWorld, {
      coreX: legacyCoreX,
      coreY: legacyCoreY,
    });
    finalWorld = applyConvertedWorldMetadata(baseWorld, convertedMeta);
    finalCoordinateSpace = 'CORE_CENTERED';
  }

  return {
    version: 2,
    savedAt: Number.isFinite(obj.savedAt) ? (obj.savedAt as number) : Date.now(),
    biomeName: typeof obj.biomeName === 'string' && obj.biomeName ? obj.biomeName : '古代コアの聖域',
    coordinateSpace: finalCoordinateSpace,
    sourceCoordinateSpace,
    migratedCoordinateSpace: needsUpgradeToCoreCentered,
    legacyCoreX,
    legacyCoreY,
    player: finalPlayer,
    world: finalWorld,
    chunkWorld,
  };
}

function assertByteEqual(a: Uint8Array, b: Uint8Array, label: string): void {
  if (a.length !== b.length) {
    throw new Error(`${label} length mismatch: expected ${a.length}, got ${b.length}`);
  }
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) {
      throw new Error(`${label} byte mismatch at index ${i}: expected ${a[i]}, got ${b[i]}`);
    }
  }
}

function sameOptionalNumber(a: number | undefined, b: number | undefined): boolean {
  if (a === undefined && b === undefined) return true;
  if (a === undefined || b === undefined) return false;
  return Number.isFinite(a) && Number.isFinite(b) && a === b;
}

export function verifyV2MigrationRoundtrip(
  expectedPayload: SerializedSaveV2,
  expectedChunkWorld: ChunkWorld,
  reReadRaw: unknown
): ReturnType<typeof parseAndRestoreSaveV2> {
  const restored = parseAndRestoreSaveV2(reReadRaw, {
    expectedCoordinateSpace: expectedPayload.coordinateSpace,
    allowLegacyUpgrade: false,
  });
  const expectedChunks = expectedChunkWorld.getAllChunks().filter((c) => c.generated);
  if (restored.chunkWorld.getLoadedChunkCount() !== expectedChunks.length) {
    throw new Error(
      `Migrated chunk count mismatch: expected ${expectedChunks.length}, got ${restored.chunkWorld.getLoadedChunkCount()}`
    );
  }
  for (const expChunk of expectedChunks) {
    const actChunk = restored.chunkWorld.getChunk(expChunk.cx, expChunk.cy);
    if (!actChunk || !actChunk.generated) {
      throw new Error(`Missing migrated chunk ${expChunk.key} after v2 reload`);
    }
    assertByteEqual(expChunk.tiles, actChunk.tiles, `chunk(${expChunk.key}).tiles`);
    assertByteEqual(expChunk.baseFloors, actChunk.baseFloors, `chunk(${expChunk.key}).baseFloors`);
    assertByteEqual(expChunk.explored, actChunk.explored, `chunk(${expChunk.key}).explored`);
  }
  if (restored.player.x !== expectedPayload.player.x || restored.player.y !== expectedPayload.player.y) {
    throw new Error('Migrated player position mismatch after v2 reload');
  }
  if (
    !sameOptionalNumber(restored.player.spawnX, expectedPayload.player.spawnX) ||
    !sameOptionalNumber(restored.player.spawnY, expectedPayload.player.spawnY)
  ) {
    throw new Error('Migrated player spawn position mismatch after v2 reload');
  }
  if (restored.world.seed !== expectedPayload.worldSeed) {
    throw new Error('Migrated worldSeed mismatch after v2 reload');
  }
  if (Boolean(restored.world.greatWallOpened) !== Boolean(expectedPayload.worldMetadata.greatWallOpened)) {
    throw new Error('Migrated greatWallOpened mismatch after v2 reload');
  }
  if (expectedPayload.worldMetadata.bossSigils) {
    const es = expectedPayload.worldMetadata.bossSigils;
    const rs = restored.world.bossSigils;
    if (
      !rs ||
      rs.glurch.tx !== es.glurch.tx ||
      rs.glurch.ty !== es.glurch.ty ||
      rs.ghorm.tx !== es.ghorm.tx ||
      rs.ghorm.ty !== es.ghorm.ty ||
      rs.malugaz.tx !== es.malugaz.tx ||
      rs.malugaz.ty !== es.malugaz.ty
    ) {
      throw new Error('Migrated bossSigils mismatch after v2 reload');
    }
  }
  if (expectedPayload.worldMetadata.beardedMerchantPos) {
    const eb = expectedPayload.worldMetadata.beardedMerchantPos;
    const rb = restored.world.beardedMerchantPos;
    if (!rb || rb.x !== eb.x || rb.y !== eb.y) {
      throw new Error('Migrated beardedMerchantPos mismatch after v2 reload');
    }
  }
  if (expectedPayload.worldMetadata.cloakedMerchantPos) {
    const ec = expectedPayload.worldMetadata.cloakedMerchantPos;
    const rc = restored.world.cloakedMerchantPos;
    if (!rc || rc.x !== ec.x || rc.y !== ec.y) {
      throw new Error('Migrated cloakedMerchantPos mismatch after v2 reload');
    }
  }
  if (
    Object.keys(restored.world.chests).length !==
    Object.keys(expectedPayload.worldMetadata.chests || {}).length
  ) {
    throw new Error('Migrated chests count mismatch after v2 reload');
  }
  if (
    Object.keys(restored.world.crops).length !==
    Object.keys(expectedPayload.worldMetadata.crops || {}).length
  ) {
    throw new Error('Migrated crops count mismatch after v2 reload');
  }
  if (
    (restored.world.pins?.length ?? 0) !== (expectedPayload.worldMetadata.pins?.length ?? 0)
  ) {
    throw new Error('Migrated pins count mismatch after v2 reload');
  }
  return restored;
}

export async function saveGameV2ToStorageAsync(params: {
  player: PlayerState;
  world: WorldData;
  chunkWorld: ChunkWorld;
  biomeName: string;
  coordinateSpace: CoordinateSpace;
  legacyCoreX: number;
  legacyCoreY: number;
  encodeCache?: ChunkEncodeCache;
}): Promise<{ ok: boolean; capturedRevisions: Map<string, number>; reencodedKeys: string[]; error?: string }> {
  let built: ReturnType<typeof buildSerializedSaveV2>;
  try {
    built = buildSerializedSaveV2(params);
  } catch (err) {
    console.error('Failed to serialize v2 save:', err);
    return {
      ok: false,
      capturedRevisions: new Map(),
      reencodedKeys: [],
      error: err instanceof Error ? err.message : String(err),
    };
  }

  try {
    const driver = getActiveV2StoreDriver();
    await driver.writeSaveAndSummary(built.payload, built.summary);
    return { ok: true, capturedRevisions: built.capturedRevisions, reencodedKeys: built.reencodedKeys };
  } catch (err) {
    console.error('Failed to write v2 save to IndexedDB:', err);
    return {
      ok: false,
      capturedRevisions: built.capturedRevisions,
      reencodedKeys: built.reencodedKeys,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export function saveGameV2SyncMemoryFallback(params: {
  player: PlayerState;
  world: WorldData;
  chunkWorld: ChunkWorld;
  biomeName: string;
  coordinateSpace: CoordinateSpace;
  legacyCoreX: number;
  legacyCoreY: number;
  encodeCache?: ChunkEncodeCache;
}): { ok: boolean; capturedRevisions: Map<string, number> } {
  const built = buildSerializedSaveV2(params);
  writeInMemoryV2Fallback(built.payload, built.summary);
  return { ok: true, capturedRevisions: built.capturedRevisions };
}

function getLegacyV1RawMeta(): { savedAt: number; biomeName: string; defeatedBossCount: number } | null {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SerializedSave;
    if (!parsed || parsed.version !== 1 || !parsed.world || !parsed.player) return null;
    return {
      savedAt: parsed.savedAt,
      biomeName: parsed.biomeName || '古代コアの聖域',
      defeatedBossCount: parsed.world?.defeatedBosses?.length ?? 0,
    };
  } catch {
    return null;
  }
}

export async function migrateV1SaveToV2Async(options?: {
  expectedCoordinateSpace?: CoordinateSpace;
}): Promise<LoadGameResult> {
  const v1 = loadGameFromStorage();
  if (!v1) {
    return { status: 'NOT_FOUND' };
  }
  const v1RawMeta = getLegacyV1RawMeta();
  const driver = getActiveV2StoreDriver();
  const targetCoordinateSpace: CoordinateSpace =
    options?.expectedCoordinateSpace ?? 'CORE_CENTERED';

  try {
    const chunkWorld = new ChunkWorld(v1.world.seed);
    const adapter = new LegacyWorldAdapter(v1.world, chunkWorld, {
      coreX: LEGACY_CORE_X,
      coreY: LEGACY_CORE_Y,
    });
    const summary = adapter.migrateAll();
    const verification = adapter.verifyMigration();
    if (!verification.ok || summary.migratedTiles !== v1.world.width * v1.world.height) {
      throw new Error(
        `Legacy v1->v2 chunk migration verification failed (checked=${verification.checkedTiles}/${verification.expectedTiles})`
      );
    }

    const migratedPlayer =
      targetCoordinateSpace === 'CORE_CENTERED'
        ? convertPlayerStateToNew(v1.player, LEGACY_CORE_X, LEGACY_CORE_Y)!
        : v1.player;
    const migratedWorld: WorldData =
      targetCoordinateSpace === 'CORE_CENTERED'
        ? applyConvertedWorldMetadata(
            v1.world,
            convertWorldMetadataToNew(v1.world, {
              coreX: LEGACY_CORE_X,
              coreY: LEGACY_CORE_Y,
            })
          )
        : stripLegacyBuffers(v1.world);

    const biomeName = v1RawMeta?.biomeName || '古代コアの聖域';
    const built = buildSerializedSaveV2({
      player: migratedPlayer,
      world: migratedWorld,
      chunkWorld,
      biomeName,
      coordinateSpace: targetCoordinateSpace,
      legacyCoreX: LEGACY_CORE_X,
      legacyCoreY: LEGACY_CORE_Y,
    });

    verifyV2MigrationRoundtrip(built.payload, chunkWorld, built.payload);
    await driver.writeSaveAndSummary(built.payload, built.summary);

    let reReadRaw: unknown;
    try {
      reReadRaw = await driver.readRawSave();
      const restored = verifyV2MigrationRoundtrip(built.payload, chunkWorld, reReadRaw);
      if (
        options?.expectedCoordinateSpace &&
        restored.coordinateSpace !== options.expectedCoordinateSpace
      ) {
        throw new Error(
          `Coordinate space mismatch: migrated "${restored.coordinateSpace}", expected "${options.expectedCoordinateSpace}"`
        );
      }
      return {
        status: 'MIGRATED_V1_TO_V2',
        player: restored.player,
        world: restored.world,
        chunkWorld: restored.chunkWorld,
        coordinateSpace: restored.coordinateSpace,
        legacyCoreX: restored.legacyCoreX,
        legacyCoreY: restored.legacyCoreY,
        savedAt: restored.savedAt,
        biomeName: restored.biomeName,
      };
    } catch (verifyErr) {
      // Remove only the newly written unverified v2 record; never touch v1 in LocalStorage
      await driver.clearV2().catch(() => {});
      throw verifyErr;
    }
  } catch (err) {
    return {
      status: 'MIGRATION_FAILED',
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export class ChunkPersistenceCorruptionError extends Error {
  public readonly code: 'CORRUPTED_MANIFEST' | 'CORRUPTED_CHUNK' | 'MISSING_PERSISTED_CHUNK';

  constructor(
    code: 'CORRUPTED_MANIFEST' | 'CORRUPTED_CHUNK' | 'MISSING_PERSISTED_CHUNK',
    message: string
  ) {
    super(message);
    this.name = 'ChunkPersistenceCorruptionError';
    this.code = code;
  }
}

export function generateWorldId(): string {
  return `world_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function makeSnapshotId(worldId: string, saveGeneration: number, savedAt: number): string {
  return `${worldId}:gen_${saveGeneration}:${savedAt}`;
}

export function decodeAndValidateStoredChunkV3(
  raw: unknown,
  expected: {
    worldId: string;
    worldSeed: number;
    expectedChunkKey?: string;
  }
): {
  cx: number;
  cy: number;
  chunkKey: string;
  revision: number;
  savedGeneration: number;
  tiles: Uint8Array;
  baseFloors: Uint8Array;
  explored: Uint8Array;
} {
  if (!raw || typeof raw !== 'object') {
    throw new ChunkPersistenceCorruptionError(
      'CORRUPTED_CHUNK',
      `Chunk record${expected.expectedChunkKey ? ` "${expected.expectedChunkKey}"` : ''} is missing or invalid.`
    );
  }
  const rec = raw as Partial<StoredChunkRecordV3>;
  if (rec.version !== 3) {
    throw new ChunkPersistenceCorruptionError(
      'CORRUPTED_CHUNK',
      `Invalid v3 chunk version: ${String(rec.version)}`
    );
  }
  if (rec.worldId !== expected.worldId) {
    throw new ChunkPersistenceCorruptionError(
      'CORRUPTED_CHUNK',
      `Chunk worldId mismatch: expected "${expected.worldId}", got "${String(rec.worldId)}"`
    );
  }
  if (!Number.isFinite(rec.worldSeed) || rec.worldSeed !== expected.worldSeed) {
    throw new ChunkPersistenceCorruptionError(
      'CORRUPTED_CHUNK',
      `Chunk worldSeed mismatch: expected ${expected.worldSeed}, got ${String(rec.worldSeed)}`
    );
  }
  if (!Number.isSafeInteger(rec.cx) || !Number.isSafeInteger(rec.cy)) {
    throw new ChunkPersistenceCorruptionError(
      'CORRUPTED_CHUNK',
      `Invalid chunk coordinates in stored v3 chunk: (${String(rec.cx)}, ${String(rec.cy)})`
    );
  }
  const canonicalKey = getChunkKey(rec.cx as number, rec.cy as number);
  if (typeof rec.chunkKey !== 'string' || rec.chunkKey !== canonicalKey) {
    throw new ChunkPersistenceCorruptionError(
      'CORRUPTED_CHUNK',
      `Chunk key mismatch: expected "${canonicalKey}", got "${String(rec.chunkKey)}"`
    );
  }
  if (expected.expectedChunkKey && rec.chunkKey !== expected.expectedChunkKey) {
    throw new ChunkPersistenceCorruptionError(
      'CORRUPTED_CHUNK',
      `Unexpected chunkKey "${rec.chunkKey}" when loading "${expected.expectedChunkKey}"`
    );
  }
  if (rec.generated !== true) {
    throw new ChunkPersistenceCorruptionError(
      'CORRUPTED_CHUNK',
      `Stored v3 chunk "${canonicalKey}" has invalid generated flag.`
    );
  }

  let tiles: Uint8Array;
  let baseFloors: Uint8Array;
  let explored: Uint8Array;
  try {
    tiles = base64ToUint8(rec.tilesB64 as string);
    baseFloors = base64ToUint8(rec.baseFloorsB64 as string);
    explored = base64ToUint8(rec.exploredB64 as string);
  } catch (err) {
    throw new ChunkPersistenceCorruptionError(
      'CORRUPTED_CHUNK',
      `Failed to decode chunk "${canonicalKey}" buffers: ${err instanceof Error ? err.message : String(err)}`
    );
  }

  if (
    tiles.length !== CHUNK_TILE_COUNT ||
    baseFloors.length !== CHUNK_TILE_COUNT ||
    explored.length !== CHUNK_TILE_COUNT
  ) {
    throw new ChunkPersistenceCorruptionError(
      'CORRUPTED_CHUNK',
      `Decoded byte length mismatch for chunk "${canonicalKey}"`
    );
  }

  return {
    cx: rec.cx as number,
    cy: rec.cy as number,
    chunkKey: canonicalKey,
    revision: typeof rec.revision === 'number' && Number.isFinite(rec.revision) ? Math.max(0, Math.floor(rec.revision)) : 0,
    savedGeneration:
      typeof rec.savedGeneration === 'number' && Number.isFinite(rec.savedGeneration)
        ? Math.max(0, Math.floor(rec.savedGeneration))
        : 0,
    tiles,
    baseFloors,
    explored,
  };
}

export function validateWorldManifestV3(raw: unknown): WorldManifestV3Record {
  if (!raw || typeof raw !== 'object') {
    throw new ChunkPersistenceCorruptionError('CORRUPTED_MANIFEST', 'v3 manifest is missing or not an object.');
  }
  const m = raw as Partial<WorldManifestV3Record>;
  if (m.version !== 3) {
    throw new ChunkPersistenceCorruptionError('CORRUPTED_MANIFEST', `Invalid v3 manifest version: ${String(m.version)}`);
  }
  if (typeof m.worldId !== 'string' || m.worldId.length === 0) {
    throw new ChunkPersistenceCorruptionError('CORRUPTED_MANIFEST', 'Invalid worldId in v3 manifest.');
  }
  if (m.coordinateSpace !== 'CORE_CENTERED' && m.coordinateSpace !== 'LEGACY_640') {
    throw new ChunkPersistenceCorruptionError(
      'CORRUPTED_MANIFEST',
      `Invalid coordinateSpace in v3 manifest: ${String(m.coordinateSpace)}`
    );
  }
  if (!Number.isFinite(m.legacyCoreX) || !Number.isFinite(m.legacyCoreY)) {
    throw new ChunkPersistenceCorruptionError('CORRUPTED_MANIFEST', 'Invalid legacyCore coordinates in v3 manifest.');
  }
  if (!Number.isFinite(m.worldSeed)) {
    throw new ChunkPersistenceCorruptionError('CORRUPTED_MANIFEST', 'Invalid worldSeed in v3 manifest.');
  }
  if (
    !Number.isSafeInteger(m.worldWidth) ||
    !Number.isSafeInteger(m.worldHeight) ||
    (m.worldWidth as number) <= 0 ||
    (m.worldHeight as number) <= 0
  ) {
    throw new ChunkPersistenceCorruptionError('CORRUPTED_MANIFEST', 'Invalid world dimensions in v3 manifest.');
  }
  if (m.chunkSize !== CHUNK_SIZE) {
    throw new ChunkPersistenceCorruptionError('CORRUPTED_MANIFEST', `Unsupported chunkSize in v3 manifest: ${String(m.chunkSize)}`);
  }
  const p = m.player as Partial<PlayerState> | undefined;
  if (!p || typeof p !== 'object' || !Number.isFinite(p.x) || !Number.isFinite(p.y)) {
    throw new ChunkPersistenceCorruptionError('CORRUPTED_MANIFEST', 'Invalid player data in v3 manifest.');
  }
  if (!m.worldMetadata || typeof m.worldMetadata !== 'object') {
    throw new ChunkPersistenceCorruptionError('CORRUPTED_MANIFEST', 'Missing worldMetadata in v3 manifest.');
  }
  if (!Array.isArray(m.persistedChunkKeys) || m.persistedChunkKeys.length === 0) {
    throw new ChunkPersistenceCorruptionError('CORRUPTED_MANIFEST', 'Missing or empty persistedChunkKeys in v3 manifest.');
  }
  const seen = new Set<string>();
  for (const key of m.persistedChunkKeys) {
    if (typeof key !== 'string' || key.length === 0 || seen.has(key)) {
      throw new ChunkPersistenceCorruptionError('CORRUPTED_MANIFEST', `Invalid or duplicate persistedChunkKey "${String(key)}" in v3 manifest.`);
    }
    seen.add(key);
  }
  return m as WorldManifestV3Record;
}

export function buildV3ManifestAndDirtyChunks(params: {
  worldId: string;
  saveGeneration: number;
  player: PlayerState;
  world: WorldData;
  chunkWorld: ChunkWorld;
  biomeName: string;
  coordinateSpace: CoordinateSpace;
  legacyCoreX: number;
  legacyCoreY: number;
  persistedChunkKeys: ReadonlySet<string>;
  existingChunkRevisions?: Record<string, number>;
  forceIncludeAllGenerated?: boolean;
  encodeCache?: ChunkEncodeCache;
}): {
  manifest: WorldManifestV3Record;
  summary: SaveSummaryV3Record;
  chunkRecords: StoredChunkRecordV3[];
  capturedRevisions: Map<string, number>;
  reencodedKeys: string[];
} {
  const savedAt = Date.now();
  const nextGen = Math.max(1, Math.floor(params.saveGeneration));
  const snapshotId = makeSnapshotId(params.worldId, nextGen, savedAt);
  const cache = params.encodeCache ?? new ChunkEncodeCache();

  const encoded = cache.encodeChunksForV3({
    chunkWorld: params.chunkWorld,
    worldId: params.worldId,
    saveGeneration: nextGen,
    snapshotId,
    updatedAt: savedAt,
    persistedChunkKeys: params.persistedChunkKeys,
    forceIncludeAllGenerated: params.forceIncludeAllGenerated,
  });

  const mergedRevisions: Record<string, number> = {
    ...(params.existingChunkRevisions ?? {}),
    ...encoded.chunkRevisionsAfter,
  };
  const persistedSet = new Set<string>(encoded.persistedKeySetAfter);
  for (const c of encoded.chunkRecords) {
    persistedSet.add(c.chunkKey);
  }

  const sanitizedPlayer = sanitizePlayerForSave(params.player);
  const worldMetadata = sanitizeWorldMetadataForSave(params.world);
  const persistedChunkKeys = Array.from(persistedSet);

  const manifest: WorldManifestV3Record = {
    version: 3,
    worldId: params.worldId,
    snapshotId,
    saveGeneration: nextGen,
    savedAt,
    biomeName: params.biomeName || '古代コアの聖域',
    coordinateSpace: params.coordinateSpace,
    legacyCoreX: params.legacyCoreX,
    legacyCoreY: params.legacyCoreY,
    worldSeed: params.chunkWorld.seed,
    worldWidth: params.world.width,
    worldHeight: params.world.height,
    chunkSize: CHUNK_SIZE,
    player: sanitizedPlayer,
    worldMetadata,
    persistedChunkKeys,
    chunkRevisions: mergedRevisions,
  };

  const summary: SaveSummaryV3Record = {
    version: 3,
    worldId: params.worldId,
    saveGeneration: nextGen,
    savedAt,
    biomeName: manifest.biomeName,
    defeatedBossCount: worldMetadata.defeatedBosses.length,
    coordinateSpace: params.coordinateSpace,
    persistedChunkCount: persistedChunkKeys.length,
  };

  return {
    manifest,
    summary,
    chunkRecords: encoded.chunkRecords,
    capturedRevisions: encoded.capturedRevisions,
    reencodedKeys: encoded.reencodedKeys,
  };
}

export async function saveGameV3ToStorageAsync(params: {
  worldId: string;
  saveGeneration: number;
  player: PlayerState;
  world: WorldData;
  chunkWorld: ChunkWorld;
  biomeName: string;
  coordinateSpace: CoordinateSpace;
  legacyCoreX: number;
  legacyCoreY: number;
  persistedChunkKeys: ReadonlySet<string>;
  existingChunkRevisions?: Record<string, number>;
  forceIncludeAllGenerated?: boolean;
  encodeCache?: ChunkEncodeCache;
  driver?: V3ChunkStoreDriver;
}): Promise<{
  ok: boolean;
  saveGeneration: number;
  persistedChunkKeys: string[];
  writtenChunkKeys: string[];
  capturedRevisions: Map<string, number>;
  reencodedKeys: string[];
  error?: string;
}> {
  const driver = params.driver ?? getActiveV3StoreDriver();
  if (!driver) {
    return {
      ok: false,
      saveGeneration: params.saveGeneration,
      persistedChunkKeys: Array.from(params.persistedChunkKeys),
      writtenChunkKeys: [],
      capturedRevisions: new Map(),
      reencodedKeys: [],
      error: 'No v3 chunk store driver available.',
    };
  }

  let built: ReturnType<typeof buildV3ManifestAndDirtyChunks>;
  try {
    built = buildV3ManifestAndDirtyChunks({
      worldId: params.worldId,
      saveGeneration: params.saveGeneration,
      player: params.player,
      world: params.world,
      chunkWorld: params.chunkWorld,
      biomeName: params.biomeName,
      coordinateSpace: params.coordinateSpace,
      legacyCoreX: params.legacyCoreX,
      legacyCoreY: params.legacyCoreY,
      persistedChunkKeys: params.persistedChunkKeys,
      existingChunkRevisions: params.existingChunkRevisions,
      forceIncludeAllGenerated: params.forceIncludeAllGenerated,
      encodeCache: params.encodeCache,
    });
  } catch (err) {
    return {
      ok: false,
      saveGeneration: params.saveGeneration,
      persistedChunkKeys: Array.from(params.persistedChunkKeys),
      writtenChunkKeys: [],
      capturedRevisions: new Map(),
      reencodedKeys: [],
      error: err instanceof Error ? err.message : String(err),
    };
  }

  try {
    await driver.writeManifestAndChunks({
      manifest: built.manifest,
      summary: built.summary,
      chunks: built.chunkRecords,
    });
    return {
      ok: true,
      saveGeneration: built.manifest.saveGeneration,
      persistedChunkKeys: built.manifest.persistedChunkKeys,
      writtenChunkKeys: built.chunkRecords.map((c) => c.chunkKey),
      capturedRevisions: built.capturedRevisions,
      reencodedKeys: built.reencodedKeys,
    };
  } catch (err) {
    console.error('Failed to write v3 save to IndexedDB:', err);
    return {
      ok: false,
      saveGeneration: params.saveGeneration,
      persistedChunkKeys: Array.from(params.persistedChunkKeys),
      writtenChunkKeys: [],
      capturedRevisions: built.capturedRevisions,
      reencodedKeys: built.reencodedKeys,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function saveSingleChunkV3Async(params: {
  worldId: string;
  saveGeneration: number;
  chunkWorld: ChunkWorld;
  cx: number;
  cy: number;
  encodeCache?: ChunkEncodeCache;
  driver?: V3ChunkStoreDriver;
}): Promise<{
  ok: boolean;
  chunkKey: string;
  capturedRevision: number | null;
  error?: string;
}> {
  const chunkKey = getChunkKey(params.cx, params.cy);
  const chunk = params.chunkWorld.getChunk(params.cx, params.cy);
  if (!chunk || !chunk.generated) {
    return { ok: false, chunkKey, capturedRevision: null, error: 'Chunk is not generated in memory.' };
  }
  const driver = params.driver ?? getActiveV3StoreDriver();
  if (!driver) {
    return { ok: false, chunkKey, capturedRevision: null, error: 'No v3 chunk store driver available.' };
  }

  const cache = params.encodeCache ?? new ChunkEncodeCache();
  const updatedAt = Date.now();
  const snapshotId = makeSnapshotId(params.worldId, params.saveGeneration, updatedAt);
  const encoded = cache.encodeChunksForV3({
    chunkWorld: params.chunkWorld,
    worldId: params.worldId,
    saveGeneration: params.saveGeneration,
    snapshotId,
    updatedAt,
    persistedChunkKeys: new Set(),
    targetChunkKeys: new Set([chunkKey]),
  });
  const record = encoded.chunkRecords[0];
  const capturedRev = encoded.capturedRevisions.get(chunkKey) ?? null;
  if (!record || capturedRev === null) {
    return { ok: false, chunkKey, capturedRevision: null, error: 'Failed to encode chunk.' };
  }

  try {
    await driver.writeSingleChunk(record);
    return { ok: true, chunkKey, capturedRevision: capturedRev };
  } catch (err) {
    for (const k of encoded.reencodedKeys) {
      cache.invalidate(k);
    }
    return {
      ok: false,
      chunkKey,
      capturedRevision: capturedRev,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

/**
 * 3-tier chunk resolution priority:
 * 1. In-memory ChunkWorld
 * 2. Persisted IndexedDB v3 chunk record (validated; corruption throws explicitly without regeneration)
 * 3. Deterministic ChunkGenerator fallback when no saved chunk exists
 */
export async function resolveChunkV3Async(params: {
  chunkWorld: ChunkWorld;
  worldId: string;
  cx: number;
  cy: number;
  persistedChunkKeys?: ReadonlySet<string>;
  streamingManager?: ChunkStreamingManager;
  driver?: V3ChunkStoreDriver | null;
}): Promise<{
  source: 'MEMORY' | 'INDEXED_DB' | 'GENERATOR';
  chunk: ChunkData;
}> {
  const ncx = Math.floor(params.cx);
  const ncy = Math.floor(params.cy);
  const chunkKey = getChunkKey(ncx, ncy);

  const inMemory = params.chunkWorld.getChunk(ncx, ncy);
  if (inMemory && inMemory.generated) {
    return { source: 'MEMORY', chunk: inMemory };
  }

  const driver = params.driver === undefined ? getActiveV3StoreDriver() : params.driver;
  if (driver) {
    const raw = await driver.readChunk(params.worldId, chunkKey);
    if (raw !== null) {
      const decoded = decodeAndValidateStoredChunkV3(raw, {
        worldId: params.worldId,
        worldSeed: params.chunkWorld.seed,
        expectedChunkKey: chunkKey,
      });
      const restored = params.chunkWorld.restoreChunk({
        cx: decoded.cx,
        cy: decoded.cy,
        chunkKey: decoded.chunkKey,
        tiles: decoded.tiles,
        baseFloors: decoded.baseFloors,
        explored: decoded.explored,
        generated: true,
        revision: decoded.revision,
      });
      return { source: 'INDEXED_DB', chunk: restored };
    }
    if (params.persistedChunkKeys?.has(chunkKey)) {
      throw new ChunkPersistenceCorruptionError(
        'MISSING_PERSISTED_CHUNK',
        `Persisted chunk "${chunkKey}" listed in v3 manifest is missing from IndexedDB.`
      );
    }
  }

  if (params.streamingManager) {
    const outcome = params.streamingManager.generateChunkNow(ncx, ncy, {
      fromRestoreFallback: true,
    });
    if (outcome.status === 'FAILED' || !outcome.chunk) {
      throw new Error(outcome.error ?? `Failed to generate chunk "${chunkKey}".`);
    }
    return { source: 'GENERATOR', chunk: outcome.chunk };
  }

  const created = params.chunkWorld.generateChunkIfMissing(ncx, ncy);
  return { source: 'GENERATOR', chunk: created.chunk };
}

export async function parseAndRestoreWorldFromV3Async(params: {
  rawManifest: unknown;
  driver: V3ChunkStoreDriver;
  expectedCoordinateSpace?: CoordinateSpace;
}): Promise<{
  version: 3;
  worldId: string;
  saveGeneration: number;
  savedAt: number;
  biomeName: string;
  coordinateSpace: CoordinateSpace;
  sourceCoordinateSpace: CoordinateSpace;
  migratedCoordinateSpace: boolean;
  legacyCoreX: number;
  legacyCoreY: number;
  persistedChunkKeys: string[];
  player: PlayerState;
  world: WorldData;
  chunkWorld: ChunkWorld;
}> {
  const manifest = validateWorldManifestV3(params.rawManifest);
  const sourceCoordinateSpace = manifest.coordinateSpace as CoordinateSpace;
  const expectedSpace = params.expectedCoordinateSpace;
  if (expectedSpace && sourceCoordinateSpace !== expectedSpace) {
    if (!(sourceCoordinateSpace === 'LEGACY_640' && expectedSpace === 'CORE_CENTERED')) {
      throw new ChunkPersistenceCorruptionError(
        'CORRUPTED_MANIFEST',
        `Coordinate space mismatch in v3 manifest: "${sourceCoordinateSpace}", expected "${expectedSpace}"`
      );
    }
  }

  const chunkWorld = new ChunkWorld(manifest.worldSeed);
  const keysToRead = new Set<string>(manifest.persistedChunkKeys);
  const extraWorldKeys = await params.driver.listWorldChunkKeys(manifest.worldId);
  for (const extraKey of extraWorldKeys) {
    keysToRead.add(extraKey);
  }
  const orderedKeys = Array.from(keysToRead);
  const chunkEntries = await params.driver.readChunksForWorld(manifest.worldId, orderedKeys);

  for (const entry of chunkEntries) {
    if (entry.record === null) {
      throw new ChunkPersistenceCorruptionError(
        'MISSING_PERSISTED_CHUNK',
        `Persisted chunk "${entry.chunkKey}" listed in v3 manifest is missing from IndexedDB.`
      );
    }
    const decoded = decodeAndValidateStoredChunkV3(entry.record, {
      worldId: manifest.worldId,
      worldSeed: manifest.worldSeed,
      expectedChunkKey: entry.chunkKey,
    });
    chunkWorld.restoreChunk({
      cx: decoded.cx,
      cy: decoded.cy,
      chunkKey: decoded.chunkKey,
      tiles: decoded.tiles,
      baseFloors: decoded.baseFloors,
      explored: decoded.explored,
      generated: true,
      revision: decoded.revision,
    });
  }
  chunkWorld.setGenerator(createDeterministicChunkGenerator());

  const legacyCoreX = manifest.legacyCoreX;
  const legacyCoreY = manifest.legacyCoreY;
  const normalizedPlayer = normalizeLoadedPlayer(manifest.player as PlayerState);
  const metaCx = sourceCoordinateSpace === 'CORE_CENTERED' ? NEW_CORE_X : legacyCoreX;
  const metaCy = sourceCoordinateSpace === 'CORE_CENTERED' ? NEW_CORE_Y : legacyCoreY;
  const normalizedMeta = normalizeLoadedWorldMetadata(
    manifest.worldMetadata as SerializedWorldMetadataV2,
    metaCx,
    metaCy
  );

  const baseWorld: WorldData = {
    width: manifest.worldWidth,
    height: manifest.worldHeight,
    seed: manifest.worldSeed,
    ...normalizedMeta,
  };

  let finalPlayer = normalizedPlayer;
  let finalWorld = baseWorld;
  let finalCoordinateSpace: CoordinateSpace = sourceCoordinateSpace;
  const needsUpgrade = sourceCoordinateSpace === 'LEGACY_640' && expectedSpace === 'CORE_CENTERED';
  if (needsUpgrade) {
    finalPlayer = convertPlayerStateToNew(normalizedPlayer, legacyCoreX, legacyCoreY)!;
    const convertedMeta = convertWorldMetadataToNew(baseWorld, {
      coreX: legacyCoreX,
      coreY: legacyCoreY,
    });
    finalWorld = applyConvertedWorldMetadata(baseWorld, convertedMeta);
    finalCoordinateSpace = 'CORE_CENTERED';
  }

  return {
    version: 3,
    worldId: manifest.worldId,
    saveGeneration: manifest.saveGeneration,
    savedAt: Number.isFinite(manifest.savedAt) ? manifest.savedAt : Date.now(),
    biomeName: manifest.biomeName || '古代コアの聖域',
    coordinateSpace: finalCoordinateSpace,
    sourceCoordinateSpace,
    migratedCoordinateSpace: needsUpgrade,
    legacyCoreX,
    legacyCoreY,
    persistedChunkKeys: orderedKeys,
    player: finalPlayer,
    world: finalWorld,
    chunkWorld,
  };
}

export async function verifyV3MigrationRoundtripAsync(params: {
  expectedManifest: WorldManifestV3Record;
  expectedChunkWorld: ChunkWorld;
  driver: V3ChunkStoreDriver;
}): Promise<Awaited<ReturnType<typeof parseAndRestoreWorldFromV3Async>>> {
  const reReadManifest = await params.driver.readManifest();
  const restored = await parseAndRestoreWorldFromV3Async({
    rawManifest: reReadManifest,
    driver: params.driver,
    expectedCoordinateSpace: params.expectedManifest.coordinateSpace as CoordinateSpace,
  });

  const expectedChunks = params.expectedChunkWorld.getAllChunks().filter((c) => c.generated);
  if (restored.chunkWorld.getLoadedChunkCount() !== expectedChunks.length) {
    throw new Error(
      `Migrated v3 chunk count mismatch: expected ${expectedChunks.length}, got ${restored.chunkWorld.getLoadedChunkCount()}`
    );
  }
  for (const expChunk of expectedChunks) {
    const actChunk = restored.chunkWorld.getChunk(expChunk.cx, expChunk.cy);
    if (!actChunk || !actChunk.generated) {
      throw new Error(`Missing migrated v3 chunk ${expChunk.key} after reload`);
    }
    assertByteEqual(expChunk.tiles, actChunk.tiles, `v3 chunk(${expChunk.key}).tiles`);
    assertByteEqual(expChunk.baseFloors, actChunk.baseFloors, `v3 chunk(${expChunk.key}).baseFloors`);
    assertByteEqual(expChunk.explored, actChunk.explored, `v3 chunk(${expChunk.key}).explored`);
  }

  const expPlayer = params.expectedManifest.player as PlayerState;
  if (restored.player.x !== expPlayer.x || restored.player.y !== expPlayer.y) {
    throw new Error('Migrated v3 player position mismatch after reload');
  }
  if (
    !sameOptionalNumber(restored.player.spawnX, expPlayer.spawnX) ||
    !sameOptionalNumber(restored.player.spawnY, expPlayer.spawnY)
  ) {
    throw new Error('Migrated v3 player spawn position mismatch after reload');
  }
  if (restored.world.seed !== params.expectedManifest.worldSeed) {
    throw new Error('Migrated v3 worldSeed mismatch after reload');
  }
  return restored;
}

export async function migrateV1SaveToV3Async(options?: {
  expectedCoordinateSpace?: CoordinateSpace;
  driver?: V3ChunkStoreDriver;
}): Promise<LoadGameResult> {
  const v1 = loadGameFromStorage();
  if (!v1) {
    return { status: 'NOT_FOUND' };
  }
  const v1RawMeta = getLegacyV1RawMeta();
  const driver = options?.driver ?? getActiveV3StoreDriver();
  if (!driver) {
    return { status: 'MIGRATION_FAILED', error: 'No v3 chunk store driver available.' };
  }
  const targetCoordinateSpace: CoordinateSpace = options?.expectedCoordinateSpace ?? 'CORE_CENTERED';

  try {
    const chunkWorld = new ChunkWorld(v1.world.seed);
    const adapter = new LegacyWorldAdapter(v1.world, chunkWorld, {
      coreX: LEGACY_CORE_X,
      coreY: LEGACY_CORE_Y,
    });
    const summary = adapter.migrateAll();
    const verification = adapter.verifyMigration();
    if (!verification.ok || summary.migratedTiles !== v1.world.width * v1.world.height) {
      throw new Error(
        `Legacy v1->v3 chunk migration verification failed (checked=${verification.checkedTiles}/${verification.expectedTiles})`
      );
    }
    chunkWorld.setGenerator(createDeterministicChunkGenerator());

    const migratedPlayer =
      targetCoordinateSpace === 'CORE_CENTERED'
        ? convertPlayerStateToNew(v1.player, LEGACY_CORE_X, LEGACY_CORE_Y)!
        : v1.player;
    const migratedWorld: WorldData =
      targetCoordinateSpace === 'CORE_CENTERED'
        ? applyConvertedWorldMetadata(
            v1.world,
            convertWorldMetadataToNew(v1.world, {
              coreX: LEGACY_CORE_X,
              coreY: LEGACY_CORE_Y,
            })
          )
        : stripLegacyBuffers(v1.world);

    const worldId = generateWorldId();
    const built = buildV3ManifestAndDirtyChunks({
      worldId,
      saveGeneration: 1,
      player: migratedPlayer,
      world: migratedWorld,
      chunkWorld,
      biomeName: v1RawMeta?.biomeName || '古代コアの聖域',
      coordinateSpace: targetCoordinateSpace,
      legacyCoreX: LEGACY_CORE_X,
      legacyCoreY: LEGACY_CORE_Y,
      persistedChunkKeys: new Set(),
      forceIncludeAllGenerated: true,
    });

    await driver.writeManifestAndChunks({
      manifest: built.manifest,
      summary: built.summary,
      chunks: built.chunkRecords,
    });

    try {
      const restored = await verifyV3MigrationRoundtripAsync({
        expectedManifest: built.manifest,
        expectedChunkWorld: chunkWorld,
        driver,
      });
      return {
        status: 'MIGRATED_V1_TO_V3',
        player: restored.player,
        world: restored.world,
        chunkWorld: restored.chunkWorld,
        coordinateSpace: restored.coordinateSpace,
        legacyCoreX: restored.legacyCoreX,
        legacyCoreY: restored.legacyCoreY,
        savedAt: restored.savedAt,
        biomeName: restored.biomeName,
        worldId: restored.worldId,
        saveGeneration: restored.saveGeneration,
        persistedChunkKeys: restored.persistedChunkKeys,
      };
    } catch (verifyErr) {
      await driver.clearV3().catch(() => {});
      throw verifyErr;
    }
  } catch (err) {
    return {
      status: 'MIGRATION_FAILED',
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function migrateV2SaveToV3Async(params: {
  rawV2: unknown;
  expectedCoordinateSpace?: CoordinateSpace;
  driver: V3ChunkStoreDriver;
}): Promise<LoadGameResult> {
  const hasV1 = Boolean(getLegacyV1RawMeta());
  let parsedV2: ReturnType<typeof parseAndRestoreSaveV2>;
  try {
    parsedV2 = parseAndRestoreSaveV2(params.rawV2, {
      expectedCoordinateSpace: params.expectedCoordinateSpace ?? 'CORE_CENTERED',
      allowLegacyUpgrade: true,
    });
  } catch (err) {
    return {
      status: 'CORRUPTED_V2',
      error: err instanceof Error ? err.message : String(err),
      hasV1Backup: hasV1,
    };
  }

  try {
    const worldId = generateWorldId();
    const built = buildV3ManifestAndDirtyChunks({
      worldId,
      saveGeneration: 1,
      player: parsedV2.player,
      world: parsedV2.world,
      chunkWorld: parsedV2.chunkWorld,
      biomeName: parsedV2.biomeName,
      coordinateSpace: parsedV2.coordinateSpace,
      legacyCoreX: parsedV2.legacyCoreX,
      legacyCoreY: parsedV2.legacyCoreY,
      persistedChunkKeys: new Set(),
      forceIncludeAllGenerated: true,
    });

    await params.driver.writeManifestAndChunks({
      manifest: built.manifest,
      summary: built.summary,
      chunks: built.chunkRecords,
    });

    try {
      const restored = await verifyV3MigrationRoundtripAsync({
        expectedManifest: built.manifest,
        expectedChunkWorld: parsedV2.chunkWorld,
        driver: params.driver,
      });
      return {
        status: 'MIGRATED_V2_TO_V3',
        player: restored.player,
        world: restored.world,
        chunkWorld: restored.chunkWorld,
        coordinateSpace: restored.coordinateSpace,
        legacyCoreX: restored.legacyCoreX,
        legacyCoreY: restored.legacyCoreY,
        savedAt: restored.savedAt,
        biomeName: restored.biomeName,
        worldId: restored.worldId,
        saveGeneration: restored.saveGeneration,
        persistedChunkKeys: restored.persistedChunkKeys,
      };
    } catch (verifyErr) {
      // Never delete v2 or v1 backups; clear only partial unverified v3 records
      await params.driver.clearV3().catch(() => {});
      throw verifyErr;
    }
  } catch (err) {
    return {
      status: 'MIGRATION_FAILED',
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function recoverV3FromBackupAsync(options?: {
  expectedCoordinateSpace?: CoordinateSpace;
}): Promise<LoadGameResult> {
  const v3Driver = getActiveV3StoreDriver();
  if (!v3Driver) {
    return recoverV2FromV1BackupAsync(options);
  }
  const hasV1 = Boolean(getLegacyV1RawMeta());
  let rawV2: unknown | null = null;
  if (v3Driver.readRawV2Save) {
    try {
      rawV2 = await v3Driver.readRawV2Save();
    } catch {
      rawV2 = null;
    }
  }
  if (rawV2 !== null) {
    try {
      parseAndRestoreSaveV2(rawV2, {
        expectedCoordinateSpace: options?.expectedCoordinateSpace ?? 'CORE_CENTERED',
        allowLegacyUpgrade: true,
      });
      await v3Driver.clearV3();
      return migrateV2SaveToV3Async({
        rawV2,
        expectedCoordinateSpace: options?.expectedCoordinateSpace ?? 'CORE_CENTERED',
        driver: v3Driver,
      });
    } catch {
      // Fall through to v1 backup only if v1 exists
    }
  }
  if (!hasV1) {
    return { status: 'NOT_FOUND' };
  }
  await v3Driver.clearV3();
  return migrateV1SaveToV3Async({
    expectedCoordinateSpace: options?.expectedCoordinateSpace ?? 'CORE_CENTERED',
    driver: v3Driver,
  });
}

export async function discardCorruptedV3SaveAsync(): Promise<void> {
  const v3Driver = getActiveV3StoreDriver();
  if (v3Driver) {
    await v3Driver.clearV3();
  }
}

export async function loadGameFromStorageAsync(options?: {
  expectedCoordinateSpace?: CoordinateSpace;
}): Promise<LoadGameResult> {
  if (shouldUseV3Persistence()) {
    const v3Driver = getActiveV3StoreDriver()!;
    const hasV1 = Boolean(getLegacyV1RawMeta());
    let hasV2 = false;
    let rawV2ForMigration: unknown | null = null;
    if (v3Driver.readRawV2Save) {
      try {
        rawV2ForMigration = await v3Driver.readRawV2Save();
        hasV2 = rawV2ForMigration !== null;
      } catch {
        hasV2 = false;
      }
    }

    let rawManifest: unknown | null = null;
    try {
      rawManifest = await v3Driver.readManifest();
    } catch (err) {
      return {
        status: 'CORRUPTED_V3',
        error: err instanceof Error ? err.message : String(err),
        hasV1Backup: hasV1,
        hasV2Backup: hasV2,
      };
    }

    if (rawManifest !== null) {
      try {
        const restored = await parseAndRestoreWorldFromV3Async({
          rawManifest,
          driver: v3Driver,
          expectedCoordinateSpace: options?.expectedCoordinateSpace,
        });
        return {
          status: 'OK_V3',
          player: restored.player,
          world: restored.world,
          chunkWorld: restored.chunkWorld,
          coordinateSpace: restored.coordinateSpace,
          legacyCoreX: restored.legacyCoreX,
          legacyCoreY: restored.legacyCoreY,
          savedAt: restored.savedAt,
          biomeName: restored.biomeName,
          worldId: restored.worldId,
          saveGeneration: restored.saveGeneration,
          persistedChunkKeys: restored.persistedChunkKeys,
        };
      } catch (err) {
        return {
          status: 'CORRUPTED_V3',
          error: err instanceof Error ? err.message : String(err),
          hasV1Backup: hasV1,
          hasV2Backup: hasV2,
        };
      }
    }

    if (rawV2ForMigration !== null) {
      return migrateV2SaveToV3Async({
        rawV2: rawV2ForMigration,
        expectedCoordinateSpace: options?.expectedCoordinateSpace ?? 'CORE_CENTERED',
        driver: v3Driver,
      });
    }

    return migrateV1SaveToV3Async({
      expectedCoordinateSpace: options?.expectedCoordinateSpace ?? 'CORE_CENTERED',
      driver: v3Driver,
    });
  }

  const driver = getActiveV2StoreDriver();
  let rawV2: unknown | null = null;
  try {
    rawV2 = await driver.readRawSave();
  } catch (err) {
    // IndexedDB read failure when v2 store fails cannot silently fall back to v1
    return {
      status: 'CORRUPTED_V2',
      error: err instanceof Error ? err.message : String(err),
      hasV1Backup: Boolean(getLegacyV1RawMeta()),
    };
  }

  if (rawV2 !== null) {
    let restored: ReturnType<typeof parseAndRestoreSaveV2>;
    try {
      restored = parseAndRestoreSaveV2(rawV2, options);
    } catch (err) {
      return {
        status: 'CORRUPTED_V2',
        error: err instanceof Error ? err.message : String(err),
        hasV1Backup: Boolean(getLegacyV1RawMeta()),
      };
    }

    if (restored.migratedCoordinateSpace) {
      try {
        const built = buildSerializedSaveV2({
          player: restored.player,
          world: restored.world,
          chunkWorld: restored.chunkWorld,
          biomeName: restored.biomeName,
          coordinateSpace: restored.coordinateSpace,
          legacyCoreX: restored.legacyCoreX,
          legacyCoreY: restored.legacyCoreY,
        });
        verifyV2MigrationRoundtrip(built.payload, restored.chunkWorld, built.payload);
        await driver.writeSaveAndSummary(built.payload, built.summary);
        const reReadRaw = await driver.readRawSave();
        const verified = verifyV2MigrationRoundtrip(
          built.payload,
          restored.chunkWorld,
          reReadRaw
        );
        return {
          status: 'OK_V2',
          player: verified.player,
          world: verified.world,
          chunkWorld: verified.chunkWorld,
          coordinateSpace: verified.coordinateSpace,
          legacyCoreX: verified.legacyCoreX,
          legacyCoreY: verified.legacyCoreY,
          savedAt: verified.savedAt,
          biomeName: verified.biomeName,
        };
      } catch (migrationErr) {
        // Never clear existing valid LEGACY_640 v2 or LocalStorage v1 when upgrade fails
        return {
          status: 'MIGRATION_FAILED',
          error:
            migrationErr instanceof Error ? migrationErr.message : String(migrationErr),
        };
      }
    }

    return {
      status: 'OK_V2',
      player: restored.player,
      world: restored.world,
      chunkWorld: restored.chunkWorld,
      coordinateSpace: restored.coordinateSpace,
      legacyCoreX: restored.legacyCoreX,
      legacyCoreY: restored.legacyCoreY,
      savedAt: restored.savedAt,
      biomeName: restored.biomeName,
    };
  }

  // No v2 exists yet: attempt safe non-destructive v1 -> v2 migration
  return migrateV1SaveToV2Async(options);
}

export function loadGameFromStorageSyncFallback(options?: {
  expectedCoordinateSpace?: CoordinateSpace;
}): LoadGameResult {
  const { save: rawV2 } = getInMemoryV2Snapshot();
  if (rawV2 !== null) {
    let restored: ReturnType<typeof parseAndRestoreSaveV2>;
    try {
      restored = parseAndRestoreSaveV2(rawV2, options);
    } catch (err) {
      return {
        status: 'CORRUPTED_V2',
        error: err instanceof Error ? err.message : String(err),
        hasV1Backup: Boolean(getLegacyV1RawMeta()),
      };
    }

    if (restored.migratedCoordinateSpace) {
      try {
        const built = buildSerializedSaveV2({
          player: restored.player,
          world: restored.world,
          chunkWorld: restored.chunkWorld,
          biomeName: restored.biomeName,
          coordinateSpace: restored.coordinateSpace,
          legacyCoreX: restored.legacyCoreX,
          legacyCoreY: restored.legacyCoreY,
        });
        verifyV2MigrationRoundtrip(built.payload, restored.chunkWorld, built.payload);
        writeInMemoryV2Fallback(built.payload, built.summary);
        return {
          status: 'OK_V2',
          player: restored.player,
          world: restored.world,
          chunkWorld: restored.chunkWorld,
          coordinateSpace: restored.coordinateSpace,
          legacyCoreX: restored.legacyCoreX,
          legacyCoreY: restored.legacyCoreY,
          savedAt: built.summary.savedAt,
          biomeName: restored.biomeName,
        };
      } catch (migrationErr) {
        return {
          status: 'MIGRATION_FAILED',
          error:
            migrationErr instanceof Error ? migrationErr.message : String(migrationErr),
        };
      }
    }

    return {
      status: 'OK_V2',
      player: restored.player,
      world: restored.world,
      chunkWorld: restored.chunkWorld,
      coordinateSpace: restored.coordinateSpace,
      legacyCoreX: restored.legacyCoreX,
      legacyCoreY: restored.legacyCoreY,
      savedAt: restored.savedAt,
      biomeName: restored.biomeName,
    };
  }

  const v1 = loadGameFromStorage();
  if (!v1) {
    return { status: 'NOT_FOUND' };
  }
  const targetCoordinateSpace: CoordinateSpace =
    options?.expectedCoordinateSpace ?? 'CORE_CENTERED';
  const v1Meta = getLegacyV1RawMeta();
  const chunkWorld = new ChunkWorld(v1.world.seed);
  const adapter = new LegacyWorldAdapter(v1.world, chunkWorld, {
    coreX: LEGACY_CORE_X,
    coreY: LEGACY_CORE_Y,
  });
  const summary = adapter.migrateAll();
  const verification = adapter.verifyMigration();
  if (!verification.ok || summary.migratedTiles !== v1.world.width * v1.world.height) {
    return {
      status: 'MIGRATION_FAILED',
      error: 'Legacy v1->v2 sync chunk migration failed verification.',
    };
  }
  const migratedPlayer =
    targetCoordinateSpace === 'CORE_CENTERED'
      ? convertPlayerStateToNew(v1.player, LEGACY_CORE_X, LEGACY_CORE_Y)!
      : v1.player;
  const migratedWorld: WorldData =
    targetCoordinateSpace === 'CORE_CENTERED'
      ? applyConvertedWorldMetadata(
          v1.world,
          convertWorldMetadataToNew(v1.world, {
            coreX: LEGACY_CORE_X,
            coreY: LEGACY_CORE_Y,
          })
        )
      : stripLegacyBuffers(v1.world);
  const built = buildSerializedSaveV2({
    player: migratedPlayer,
    world: migratedWorld,
    chunkWorld,
    biomeName: v1Meta?.biomeName || '古代コアの聖域',
    coordinateSpace: targetCoordinateSpace,
    legacyCoreX: LEGACY_CORE_X,
    legacyCoreY: LEGACY_CORE_Y,
  });
  writeInMemoryV2Fallback(built.payload, built.summary);
  return {
    status: 'MIGRATED_V1_TO_V2',
    player: migratedPlayer,
    world: migratedWorld,
    chunkWorld,
    coordinateSpace: targetCoordinateSpace,
    legacyCoreX: LEGACY_CORE_X,
    legacyCoreY: LEGACY_CORE_Y,
    savedAt: built.summary.savedAt,
    biomeName: built.summary.biomeName,
  };
}

export async function recoverV2FromV1BackupAsync(options?: {
  expectedCoordinateSpace?: CoordinateSpace;
}): Promise<LoadGameResult> {
  const v1 = loadGameFromStorage();
  if (!v1) {
    return { status: 'NOT_FOUND' };
  }
  const driver = getActiveV2StoreDriver();
  await driver.clearV2();
  return migrateV1SaveToV2Async(options);
}

export async function discardCorruptedV2SaveAsync(): Promise<void> {
  const driver = getActiveV2StoreDriver();
  await driver.clearV2();
}

export async function getSaveSummaryAsync(): Promise<SaveSummary | null> {
  const hasV1 = Boolean(getLegacyV1RawMeta());

  if (shouldUseV3Persistence()) {
    const v3Driver = getActiveV3StoreDriver()!;
    let hasV2 = false;
    let rawV2: unknown | null = null;
    if (v3Driver.readRawV2Save) {
      try {
        rawV2 = await v3Driver.readRawV2Save();
        hasV2 = rawV2 !== null;
      } catch {
        hasV2 = false;
      }
    }

    try {
      const rawManifest = await v3Driver.readManifest();
      if (rawManifest !== null) {
        try {
          const m = validateWorldManifestV3(rawManifest);
          const meta = m.worldMetadata as Partial<SerializedWorldMetadataV2>;
          return {
            version: 3,
            savedAt: Number.isFinite(m.savedAt) ? m.savedAt : Date.now(),
            biomeName: m.biomeName || '古代コアの聖域',
            defeatedBossCount: Array.isArray(meta.defeatedBosses) ? meta.defeatedBosses.length : 0,
            coordinateSpace: m.coordinateSpace as CoordinateSpace,
            hasV1Backup: hasV1,
            hasV2Backup: hasV2,
            persistedChunkCount: m.persistedChunkKeys.length,
          };
        } catch (err) {
          return {
            version: 3,
            savedAt: 0,
            biomeName: '破損データ (v3)',
            defeatedBossCount: 0,
            corruptedV3: true,
            corruptReason: err instanceof Error ? err.message : String(err),
            hasV1Backup: hasV1,
            hasV2Backup: hasV2,
          };
        }
      }
    } catch (err) {
      return {
        version: 3,
        savedAt: 0,
        biomeName: '破損データ (v3)',
        defeatedBossCount: 0,
        corruptedV3: true,
        corruptReason: err instanceof Error ? err.message : String(err),
        hasV1Backup: hasV1,
        hasV2Backup: hasV2,
      };
    }

    if (rawV2 !== null) {
      try {
        const restored = parseAndRestoreSaveV2(rawV2);
        return {
          version: 2,
          savedAt: restored.savedAt,
          biomeName: restored.biomeName,
          defeatedBossCount: restored.world.defeatedBosses.length,
          coordinateSpace: restored.coordinateSpace,
          hasV1Backup: hasV1,
          hasV2Backup: true,
        };
      } catch (err) {
        return {
          version: 2,
          savedAt: 0,
          biomeName: '破損データ (v2)',
          defeatedBossCount: 0,
          corruptedV2: true,
          corruptReason: err instanceof Error ? err.message : String(err),
          hasV1Backup: hasV1,
          hasV2Backup: true,
        };
      }
    }

    const v1Meta = getLegacyV1RawMeta();
    if (!v1Meta) return null;
    return {
      version: 1,
      savedAt: v1Meta.savedAt,
      biomeName: v1Meta.biomeName,
      defeatedBossCount: v1Meta.defeatedBossCount,
      coordinateSpace: 'LEGACY_640',
      hasV1Backup: true,
    };
  }

  const driver = getActiveV2StoreDriver();

  try {
    const rawV2 = await driver.readRawSave();
    if (rawV2 !== null) {
      try {
        const restored = parseAndRestoreSaveV2(rawV2);
        return {
          version: 2,
          savedAt: restored.savedAt,
          biomeName: restored.biomeName,
          defeatedBossCount: restored.world.defeatedBosses.length,
          coordinateSpace: restored.coordinateSpace,
          hasV1Backup: hasV1,
        };
      } catch (err) {
        return {
          version: 2,
          savedAt: 0,
          biomeName: '破損データ (v2)',
          defeatedBossCount: 0,
          corruptedV2: true,
          corruptReason: err instanceof Error ? err.message : String(err),
          hasV1Backup: hasV1,
        };
      }
    }
  } catch (err) {
    return {
      version: 2,
      savedAt: 0,
      biomeName: '破損データ (v2)',
      defeatedBossCount: 0,
      corruptedV2: true,
      corruptReason: err instanceof Error ? err.message : String(err),
      hasV1Backup: hasV1,
    };
  }

  const v1Meta = getLegacyV1RawMeta();
  if (!v1Meta) return null;
  return {
    version: 1,
    savedAt: v1Meta.savedAt,
    biomeName: v1Meta.biomeName,
    defeatedBossCount: v1Meta.defeatedBossCount,
    coordinateSpace: 'LEGACY_640',
    hasV1Backup: true,
  };
}

export function getSaveSummary(): SaveSummary | null {
  const hasV1 = Boolean(getLegacyV1RawMeta());
  if (!hasNativeIndexedDB()) {
    const { save: rawV2 } = getInMemoryV2Snapshot();
    if (rawV2 !== null) {
      try {
        const restored = parseAndRestoreSaveV2(rawV2);
        return {
          version: 2,
          savedAt: restored.savedAt,
          biomeName: restored.biomeName,
          defeatedBossCount: restored.world.defeatedBosses.length,
          coordinateSpace: restored.coordinateSpace,
          hasV1Backup: hasV1,
        };
      } catch (err) {
        return {
          version: 2,
          savedAt: 0,
          biomeName: '破損データ (v2)',
          defeatedBossCount: 0,
          corruptedV2: true,
          corruptReason: err instanceof Error ? err.message : String(err),
          hasV1Backup: hasV1,
        };
      }
    }
  }

  const v1Meta = getLegacyV1RawMeta();
  if (!v1Meta) return null;
  return {
    version: 1,
    savedAt: v1Meta.savedAt,
    biomeName: v1Meta.biomeName,
    defeatedBossCount: v1Meta.defeatedBossCount,
    coordinateSpace: 'LEGACY_640',
    hasV1Backup: true,
  };
}

export function clearSaveStorage() {
  // Never delete abyssal_core_save_v1 automatically; clear only v2/v3 IDB or in-memory save if needed
  const v3Driver = getActiveV3StoreDriver();
  if (v3Driver) {
    void v3Driver.clearV3().catch(() => {});
  }
  const driver = getActiveV2StoreDriver();
  void driver.clearV2().catch(() => {});
}
