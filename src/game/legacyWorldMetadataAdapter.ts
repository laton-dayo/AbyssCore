import {
  LEGACY_CORE_X,
  LEGACY_CORE_Y,
  LegacyAdapterOptions,
  Point2D,
  TileCoord2D,
  legacyTileToNewTile,
  legacyToNewCoord,
  newTileToLegacyTile,
  newToLegacyCoord,
} from './legacyWorldAdapter';
import {
  ChestData,
  CookingPotData,
  CropInstance,
  DroppedItem,
  EnemyEntity,
  FurnaceData,
  InventorySlot,
  MapPin,
  PlacedBomb,
  PlayerState,
  ProjectileEntity,
  SalvageStationData,
  TileDamage,
  WorldData,
} from './types';

export type CoordinateSpace = 'LEGACY_640' | 'CORE_CENTERED';

export interface SkippedMetadataKey {
  source: string;
  key: string;
  reason: string;
}

export interface ConvertedWorldMetadata {
  coordinateSpace: 'CORE_CENTERED';
  sourceCoordinateSpace: 'LEGACY_640';
  originCoreX: number;
  originCoreY: number;
  chests: Record<string, ChestData>;
  furnaces: Record<string, FurnaceData> | undefined;
  cookingPots: Record<string, CookingPotData> | undefined;
  salvageStations: Record<string, SalvageStationData> | undefined;
  crops: Record<string, CropInstance>;
  pins: MapPin[] | undefined;
  placedTileKeys: string[] | undefined;
  skylights: string[] | undefined;
  floorFires: Record<string, number> | undefined;
  beardedMerchantPos: Point2D | undefined;
  cloakedMerchantPos: Point2D | undefined;
  bossSigils: WorldData['bossSigils'] | undefined;
  // Non-coordinate world metadata preserved verbatim (cloned)
  defeatedBosses: string[];
  activatedStatues: WorldData['activatedStatues'] | undefined;
  coreAwakened: boolean | undefined;
  greatWallOpened: boolean | undefined;
  scannedBosses: WorldData['scannedBosses'] | undefined;
  cloakedMerchantUnlocked: boolean | undefined;
  ghormOrbitAngle: number | undefined;
  skippedKeys: SkippedMetadataKey[];
}

export interface ConvertedMetadataBundle {
  coordinateSpace: 'CORE_CENTERED';
  sourceCoordinateSpace: 'LEGACY_640';
  originCoreX: number;
  originCoreY: number;
  worldMetadata: ConvertedWorldMetadata;
  player: PlayerState | undefined;
  enemies: EnemyEntity[] | undefined;
  droppedItems: DroppedItem[] | undefined;
  placedBombs: PlacedBomb[] | undefined;
  projectiles: ProjectileEntity[] | undefined;
  tileDamages: TileDamage[] | undefined;
}

export interface MetadataVerificationMismatch {
  category: string;
  keyOrIndex: string;
  field: string;
  expected: string;
  actual: string;
}

export interface MetadataVerificationResult {
  ok: boolean;
  checkedItems: number;
  mismatches: MetadataVerificationMismatch[];
}

const TILE_KEY_REGEX = /^(-?\d+),(-?\d+)$/;

function normalizeZero(n: number): number {
  return n === 0 ? 0 : n;
}

export function parseTileKey(key: string): TileCoord2D | null {
  if (typeof key !== 'string') return null;
  const match = TILE_KEY_REGEX.exec(key);
  if (!match) return null;
  const tx = Number(match[1]);
  const ty = Number(match[2]);
  if (!Number.isSafeInteger(tx) || !Number.isSafeInteger(ty)) {
    return null;
  }
  return {
    tx: normalizeZero(tx),
    ty: normalizeZero(ty),
  };
}

export function formatTileKey(tx: number, ty: number): string {
  return `${normalizeZero(Math.floor(tx))},${normalizeZero(Math.floor(ty))}`;
}

export function convertTileKeyToNew(
  key: string,
  coreX: number = LEGACY_CORE_X,
  coreY: number = LEGACY_CORE_Y
): string | null {
  const parsed = parseTileKey(key);
  if (!parsed) return null;
  const next = legacyTileToNewTile(parsed.tx, parsed.ty, coreX, coreY);
  return formatTileKey(next.tx, next.ty);
}

export function convertTileKeyToLegacy(
  key: string,
  coreX: number = LEGACY_CORE_X,
  coreY: number = LEGACY_CORE_Y
): string | null {
  const parsed = parseTileKey(key);
  if (!parsed) return null;
  const prev = newTileToLegacyTile(parsed.tx, parsed.ty, coreX, coreY);
  return formatTileKey(prev.tx, prev.ty);
}

export function getMetadataCoordinateSpace(
  data: { coordinateSpace?: CoordinateSpace } | null | undefined
): CoordinateSpace {
  if (data && data.coordinateSpace === 'CORE_CENTERED') {
    return 'CORE_CENTERED';
  }
  return 'LEGACY_640';
}

export function isConvertedWorldMetadata(data: unknown): data is ConvertedWorldMetadata {
  return (
    typeof data === 'object' &&
    data !== null &&
    (data as { coordinateSpace?: unknown }).coordinateSpace === 'CORE_CENTERED' &&
    (data as { sourceCoordinateSpace?: unknown }).sourceCoordinateSpace === 'LEGACY_640'
  );
}

function cloneInventorySlot(slot: InventorySlot | null | undefined): InventorySlot | null {
  if (slot == null) return null;
  return {
    ...slot,
    ...(slot.dishData
      ? {
          dishData: {
            ...slot.dishData,
            ingredients: [...slot.dishData.ingredients] as [
              InventorySlot['itemId'],
              InventorySlot['itemId'],
            ],
          },
        }
      : {}),
  };
}

export function convertPointToNew(
  pos: Point2D | undefined,
  coreX: number = LEGACY_CORE_X,
  coreY: number = LEGACY_CORE_Y
): Point2D | undefined {
  if (pos === undefined || pos === null) return pos;
  return legacyToNewCoord(pos.x, pos.y, coreX, coreY);
}

export function convertPointToLegacy(
  pos: Point2D | undefined,
  coreX: number = LEGACY_CORE_X,
  coreY: number = LEGACY_CORE_Y
): Point2D | undefined {
  if (pos === undefined || pos === null) return pos;
  return newToLegacyCoord(pos.x, pos.y, coreX, coreY);
}

export function convertChestsToNew(
  chests: Record<string, ChestData> | undefined,
  coreX: number = LEGACY_CORE_X,
  coreY: number = LEGACY_CORE_Y,
  skippedKeys?: SkippedMetadataKey[]
): Record<string, ChestData> | undefined {
  if (chests === undefined || chests === null) return chests;
  const result: Record<string, ChestData> = {};
  for (const [recordKey, chest] of Object.entries(chests)) {
    if (!chest) continue;
    const rawKey = parseTileKey(recordKey) ? recordKey : chest.key;
    const newKey = convertTileKeyToNew(rawKey, coreX, coreY);
    if (!newKey) {
      skippedKeys?.push({
        source: 'chests',
        key: recordKey,
        reason: 'Invalid tile key format',
      });
      continue;
    }
    result[newKey] = {
      key: newKey,
      slots: (chest.slots ?? []).map((slot) => cloneInventorySlot(slot)),
    };
  }
  return result;
}

export function convertFurnacesToNew(
  furnaces: Record<string, FurnaceData> | undefined,
  coreX: number = LEGACY_CORE_X,
  coreY: number = LEGACY_CORE_Y,
  skippedKeys?: SkippedMetadataKey[]
): Record<string, FurnaceData> | undefined {
  if (furnaces === undefined || furnaces === null) return furnaces;
  const result: Record<string, FurnaceData> = {};
  for (const [recordKey, furnace] of Object.entries(furnaces)) {
    if (!furnace) continue;
    const rawKey = parseTileKey(recordKey) ? recordKey : furnace.key;
    const newKey = convertTileKeyToNew(rawKey, coreX, coreY);
    if (!newKey) {
      skippedKeys?.push({
        source: 'furnaces',
        key: recordKey,
        reason: 'Invalid tile key format',
      });
      continue;
    }
    result[newKey] = {
      ...furnace,
      key: newKey,
      input: cloneInventorySlot(furnace.input),
      output: cloneInventorySlot(furnace.output),
    };
  }
  return result;
}

export function convertCookingPotsToNew(
  cookingPots: Record<string, CookingPotData> | undefined,
  coreX: number = LEGACY_CORE_X,
  coreY: number = LEGACY_CORE_Y,
  skippedKeys?: SkippedMetadataKey[]
): Record<string, CookingPotData> | undefined {
  if (cookingPots === undefined || cookingPots === null) return cookingPots;
  const result: Record<string, CookingPotData> = {};
  for (const [recordKey, pot] of Object.entries(cookingPots)) {
    if (!pot) continue;
    const rawKey = parseTileKey(recordKey) ? recordKey : pot.key;
    const newKey = convertTileKeyToNew(rawKey, coreX, coreY);
    if (!newKey) {
      skippedKeys?.push({
        source: 'cookingPots',
        key: recordKey,
        reason: 'Invalid tile key format',
      });
      continue;
    }
    result[newKey] = {
      ...pot,
      key: newKey,
      slot1: cloneInventorySlot(pot.slot1),
      slot2: cloneInventorySlot(pot.slot2),
      output: cloneInventorySlot(pot.output),
    };
  }
  return result;
}

export function convertSalvageStationsToNew(
  salvageStations: Record<string, SalvageStationData> | undefined,
  coreX: number = LEGACY_CORE_X,
  coreY: number = LEGACY_CORE_Y,
  skippedKeys?: SkippedMetadataKey[]
): Record<string, SalvageStationData> | undefined {
  if (salvageStations === undefined || salvageStations === null) return salvageStations;
  const result: Record<string, SalvageStationData> = {};
  for (const [recordKey, station] of Object.entries(salvageStations)) {
    if (!station) continue;
    const rawKey = parseTileKey(recordKey) ? recordKey : station.key;
    const newKey = convertTileKeyToNew(rawKey, coreX, coreY);
    if (!newKey) {
      skippedKeys?.push({
        source: 'salvageStations',
        key: recordKey,
        reason: 'Invalid tile key format',
      });
      continue;
    }
    result[newKey] = {
      key: newKey,
      slots: (station.slots ?? []).map((slot) => cloneInventorySlot(slot)),
    };
  }
  return result;
}

export function convertCropsToNew(
  crops: Record<string, CropInstance> | undefined,
  coreX: number = LEGACY_CORE_X,
  coreY: number = LEGACY_CORE_Y,
  skippedKeys?: SkippedMetadataKey[]
): Record<string, CropInstance> | undefined {
  if (crops === undefined || crops === null) return crops;
  const result: Record<string, CropInstance> = {};
  for (const [recordKey, crop] of Object.entries(crops)) {
    if (!crop) continue;
    let oldTx = crop.tx;
    let oldTy = crop.ty;
    if (!Number.isFinite(oldTx) || !Number.isFinite(oldTy)) {
      const parsed = parseTileKey(recordKey);
      if (!parsed) {
        skippedKeys?.push({
          source: 'crops',
          key: recordKey,
          reason: 'Invalid crop coordinates and key format',
        });
        continue;
      }
      oldTx = parsed.tx;
      oldTy = parsed.ty;
    }
    const nextCoord = legacyTileToNewTile(oldTx, oldTy, coreX, coreY);
    const newKey = formatTileKey(nextCoord.tx, nextCoord.ty);
    result[newKey] = {
      ...crop,
      tx: nextCoord.tx,
      ty: nextCoord.ty,
    };
  }
  return result;
}

export function convertMapPinsToNew(
  pins: MapPin[] | undefined,
  coreX: number = LEGACY_CORE_X,
  coreY: number = LEGACY_CORE_Y
): MapPin[] | undefined {
  if (pins === undefined || pins === null) return pins;
  return pins.map((pin) => {
    const next = legacyTileToNewTile(pin.tx, pin.ty, coreX, coreY);
    return {
      ...pin,
      tx: next.tx,
      ty: next.ty,
    };
  });
}

export function convertTileKeyListToNew(
  keys: string[] | undefined,
  sourceName: string,
  coreX: number = LEGACY_CORE_X,
  coreY: number = LEGACY_CORE_Y,
  skippedKeys?: SkippedMetadataKey[]
): string[] | undefined {
  if (keys === undefined || keys === null) return keys;
  const result: string[] = [];
  for (const key of keys) {
    const converted = convertTileKeyToNew(key, coreX, coreY);
    if (!converted) {
      skippedKeys?.push({
        source: sourceName,
        key: String(key),
        reason: 'Invalid tile key format',
      });
      continue;
    }
    result.push(converted);
  }
  return result;
}

export function convertFloorFiresToNew(
  floorFires: Record<string, number> | undefined,
  coreX: number = LEGACY_CORE_X,
  coreY: number = LEGACY_CORE_Y,
  skippedKeys?: SkippedMetadataKey[]
): Record<string, number> | undefined {
  if (floorFires === undefined || floorFires === null) return floorFires;
  const result: Record<string, number> = {};
  for (const [key, remaining] of Object.entries(floorFires)) {
    const newKey = convertTileKeyToNew(key, coreX, coreY);
    if (!newKey) {
      skippedKeys?.push({
        source: 'floorFires',
        key,
        reason: 'Invalid tile key format',
      });
      continue;
    }
    result[newKey] = remaining;
  }
  return result;
}

export function convertBossSigilsToNew(
  bossSigils: WorldData['bossSigils'] | undefined,
  coreX: number = LEGACY_CORE_X,
  coreY: number = LEGACY_CORE_Y
): WorldData['bossSigils'] | undefined {
  if (bossSigils === undefined || bossSigils === null) return bossSigils;
  return {
    glurch: legacyTileToNewTile(bossSigils.glurch.tx, bossSigils.glurch.ty, coreX, coreY),
    ghorm: legacyTileToNewTile(bossSigils.ghorm.tx, bossSigils.ghorm.ty, coreX, coreY),
    malugaz: legacyTileToNewTile(bossSigils.malugaz.tx, bossSigils.malugaz.ty, coreX, coreY),
  };
}

export function convertPlayerStateToNew(
  player: PlayerState | undefined,
  coreX: number = LEGACY_CORE_X,
  coreY: number = LEGACY_CORE_Y
): PlayerState | undefined {
  if (player === undefined || player === null) return player;
  const nextPos = legacyToNewCoord(player.x, player.y, coreX, coreY);
  const nextSpawnX =
    typeof player.spawnX === 'number' && Number.isFinite(player.spawnX)
      ? legacyToNewCoord(player.spawnX, 0, coreX, coreY).x
      : player.spawnX;
  const nextSpawnY =
    typeof player.spawnY === 'number' && Number.isFinite(player.spawnY)
      ? legacyToNewCoord(0, player.spawnY, coreX, coreY).y
      : player.spawnY;

  return {
    ...player,
    x: nextPos.x,
    y: nextPos.y,
    ...(player.spawnX !== undefined || nextSpawnX !== undefined ? { spawnX: nextSpawnX } : {}),
    ...(player.spawnY !== undefined || nextSpawnY !== undefined ? { spawnY: nextSpawnY } : {}),
    inventory: (player.inventory ?? []).map((slot) => cloneInventorySlot(slot)),
    equipment: { ...player.equipment },
    ...(player.equipmentMeta
      ? {
          equipmentMeta: Object.fromEntries(
            Object.entries(player.equipmentMeta).map(([k, v]) => [k, v ? { ...v } : v])
          ),
        }
      : {}),
    pouches: [...player.pouches] as PlayerState['pouches'],
    pouchInventories: player.pouchInventories.map((arr) =>
      arr.map((slot) => cloneInventorySlot(slot))
    ) as PlayerState['pouchInventories'],
    ...(player.trashedItem !== undefined
      ? { trashedItem: cloneInventorySlot(player.trashedItem) }
      : {}),
    petState: {
      ...player.petState,
      skills: { ...player.petState.skills },
    },
    souls: Object.fromEntries(
      Object.entries(player.souls).map(([k, v]) => [k, { ...v }])
    ) as PlayerState['souls'],
    ...(player.loadouts
      ? {
          loadouts: player.loadouts.map((lo) => ({ ...lo })) as PlayerState['loadouts'],
        }
      : {}),
    ...(player.loadoutMeta
      ? {
          loadoutMeta: player.loadoutMeta.map((lm) =>
            Object.fromEntries(Object.entries(lm).map(([k, v]) => [k, v ? { ...v } : v]))
          ) as PlayerState['loadoutMeta'],
        }
      : {}),
    skills: Object.fromEntries(
      Object.entries(player.skills).map(([k, v]) => [k, { ...v }])
    ) as PlayerState['skills'],
    ...(player.unlockedWorkbenches
      ? { unlockedWorkbenches: [...player.unlockedWorkbenches] }
      : {}),
    ...(player.discoveredRecipes
      ? { discoveredRecipes: [...player.discoveredRecipes] }
      : {}),
  };
}

export function convertEnemyEntityToNew(
  enemy: EnemyEntity,
  coreX: number = LEGACY_CORE_X,
  coreY: number = LEGACY_CORE_Y
): EnemyEntity {
  const nextPos = legacyToNewCoord(enemy.x, enemy.y, coreX, coreY);
  const nextTargetX =
    typeof enemy.targetX === 'number' && Number.isFinite(enemy.targetX)
      ? legacyToNewCoord(enemy.targetX, 0, coreX, coreY).x
      : enemy.targetX;
  const nextTargetY =
    typeof enemy.targetY === 'number' && Number.isFinite(enemy.targetY)
      ? legacyToNewCoord(0, enemy.targetY, coreX, coreY).y
      : enemy.targetY;
  const nextHomeX =
    typeof enemy.homeX === 'number' && Number.isFinite(enemy.homeX)
      ? legacyToNewCoord(enemy.homeX, 0, coreX, coreY).x
      : enemy.homeX;
  const nextHomeY =
    typeof enemy.homeY === 'number' && Number.isFinite(enemy.homeY)
      ? legacyToNewCoord(0, enemy.homeY, coreX, coreY).y
      : enemy.homeY;
  const nextLeapStartX =
    typeof enemy.leapStartX === 'number' && Number.isFinite(enemy.leapStartX)
      ? legacyToNewCoord(enemy.leapStartX, 0, coreX, coreY).x
      : enemy.leapStartX;
  const nextLeapStartY =
    typeof enemy.leapStartY === 'number' && Number.isFinite(enemy.leapStartY)
      ? legacyToNewCoord(0, enemy.leapStartY, coreX, coreY).y
      : enemy.leapStartY;
  const nextSegmentHistory = enemy.segmentHistory
    ? enemy.segmentHistory.map((seg) => legacyToNewCoord(seg.x, seg.y, coreX, coreY))
    : enemy.segmentHistory;

  return {
    ...enemy,
    x: nextPos.x,
    y: nextPos.y,
    ...(enemy.targetX !== undefined || nextTargetX !== undefined ? { targetX: nextTargetX } : {}),
    ...(enemy.targetY !== undefined || nextTargetY !== undefined ? { targetY: nextTargetY } : {}),
    ...(enemy.homeX !== undefined || nextHomeX !== undefined ? { homeX: nextHomeX } : {}),
    ...(enemy.homeY !== undefined || nextHomeY !== undefined ? { homeY: nextHomeY } : {}),
    ...(enemy.leapStartX !== undefined || nextLeapStartX !== undefined
      ? { leapStartX: nextLeapStartX }
      : {}),
    ...(enemy.leapStartY !== undefined || nextLeapStartY !== undefined
      ? { leapStartY: nextLeapStartY }
      : {}),
    ...(enemy.segmentHistory !== undefined ? { segmentHistory: nextSegmentHistory } : {}),
  };
}

export function convertEnemiesToNew(
  enemies: EnemyEntity[] | undefined,
  coreX: number = LEGACY_CORE_X,
  coreY: number = LEGACY_CORE_Y
): EnemyEntity[] | undefined {
  if (enemies === undefined || enemies === null) return enemies;
  return enemies.map((enemy) => convertEnemyEntityToNew(enemy, coreX, coreY));
}

export function convertDroppedItemsToNew(
  items: DroppedItem[] | undefined,
  coreX: number = LEGACY_CORE_X,
  coreY: number = LEGACY_CORE_Y
): DroppedItem[] | undefined {
  if (items === undefined || items === null) return items;
  return items.map((item) => {
    const nextPos = legacyToNewCoord(item.x, item.y, coreX, coreY);
    return {
      ...item,
      x: nextPos.x,
      y: nextPos.y,
      ...(item.dishData
        ? {
            dishData: {
              ...item.dishData,
              ingredients: [...item.dishData.ingredients] as [
                DroppedItem['itemId'],
                DroppedItem['itemId'],
              ],
            },
          }
        : {}),
    };
  });
}

export function convertPlacedBombsToNew(
  bombs: PlacedBomb[] | undefined,
  coreX: number = LEGACY_CORE_X,
  coreY: number = LEGACY_CORE_Y
): PlacedBomb[] | undefined {
  if (bombs === undefined || bombs === null) return bombs;
  return bombs.map((bomb) => {
    const nextPos = legacyToNewCoord(bomb.x, bomb.y, coreX, coreY);
    return {
      ...bomb,
      x: nextPos.x,
      y: nextPos.y,
    };
  });
}

export function convertProjectilesToNew(
  projectiles: ProjectileEntity[] | undefined,
  coreX: number = LEGACY_CORE_X,
  coreY: number = LEGACY_CORE_Y
): ProjectileEntity[] | undefined {
  if (projectiles === undefined || projectiles === null) return projectiles;
  return projectiles.map((proj) => {
    const nextPos = legacyToNewCoord(proj.x, proj.y, coreX, coreY);
    return {
      ...proj,
      x: nextPos.x,
      y: nextPos.y,
    };
  });
}

export function convertTileDamagesToNew(
  tileDamages: TileDamage[] | undefined,
  coreX: number = LEGACY_CORE_X,
  coreY: number = LEGACY_CORE_Y
): TileDamage[] | undefined {
  if (tileDamages === undefined || tileDamages === null) return tileDamages;
  return tileDamages.map((td) => {
    const next = legacyTileToNewTile(td.tx, td.ty, coreX, coreY);
    return {
      ...td,
      tx: next.tx,
      ty: next.ty,
    };
  });
}

/**
 * Converts all coordinate-bearing metadata from a legacy WorldData (Core at (320, 320))
 * into core-centered coordinates (Core at (0, 0)) without mutating the source WorldData.
 */
export function convertWorldMetadataToNew(
  world: WorldData,
  options: LegacyAdapterOptions = {}
): ConvertedWorldMetadata {
  if (isConvertedWorldMetadata(world)) {
    throw new Error('Metadata is already in CORE_CENTERED coordinate space.');
  }
  const coreX = options.coreX ?? LEGACY_CORE_X;
  const coreY = options.coreY ?? LEGACY_CORE_Y;
  const skippedKeys: SkippedMetadataKey[] = [];

  const chests = convertChestsToNew(world.chests, coreX, coreY, skippedKeys) ?? {};
  const furnaces = convertFurnacesToNew(world.furnaces, coreX, coreY, skippedKeys);
  const cookingPots = convertCookingPotsToNew(world.cookingPots, coreX, coreY, skippedKeys);
  const salvageStations = convertSalvageStationsToNew(
    world.salvageStations,
    coreX,
    coreY,
    skippedKeys
  );
  const crops = convertCropsToNew(world.crops, coreX, coreY, skippedKeys) ?? {};
  const pins = convertMapPinsToNew(world.pins, coreX, coreY);
  const placedTileKeys = convertTileKeyListToNew(
    world.placedTileKeys,
    'placedTileKeys',
    coreX,
    coreY,
    skippedKeys
  );
  const skylights = convertTileKeyListToNew(
    world.skylights,
    'skylights',
    coreX,
    coreY,
    skippedKeys
  );
  const floorFires = convertFloorFiresToNew(world.floorFires, coreX, coreY, skippedKeys);
  const beardedMerchantPos = convertPointToNew(world.beardedMerchantPos, coreX, coreY);
  const cloakedMerchantPos = convertPointToNew(world.cloakedMerchantPos, coreX, coreY);
  const bossSigils = convertBossSigilsToNew(world.bossSigils, coreX, coreY);

  return {
    coordinateSpace: 'CORE_CENTERED',
    sourceCoordinateSpace: 'LEGACY_640',
    originCoreX: coreX,
    originCoreY: coreY,
    chests,
    furnaces,
    cookingPots,
    salvageStations,
    crops,
    pins,
    placedTileKeys,
    skylights,
    floorFires,
    beardedMerchantPos,
    cloakedMerchantPos,
    bossSigils,
    defeatedBosses: [...(world.defeatedBosses ?? [])],
    activatedStatues: world.activatedStatues ? { ...world.activatedStatues } : undefined,
    coreAwakened: world.coreAwakened,
    greatWallOpened: world.greatWallOpened,
    scannedBosses: world.scannedBosses ? { ...world.scannedBosses } : undefined,
    cloakedMerchantUnlocked: world.cloakedMerchantUnlocked,
    ghormOrbitAngle: world.ghormOrbitAngle,
    skippedKeys,
  };
}

/**
 * Applies converted CORE_CENTERED metadata fields onto a WorldData object without altering
 * its terrain/floor/explored buffers or dimensions.
 */
export function applyConvertedWorldMetadata(
  world: WorldData,
  converted: ConvertedWorldMetadata
): WorldData {
  return {
    width: world.width,
    height: world.height,
    seed: world.seed,
    crops: converted.crops,
    chests: converted.chests,
    furnaces: converted.furnaces,
    cookingPots: converted.cookingPots,
    salvageStations: converted.salvageStations,
    defeatedBosses: [...converted.defeatedBosses],
    pins: converted.pins ? converted.pins.map((p) => ({ ...p })) : undefined,
    placedTileKeys: converted.placedTileKeys ? [...converted.placedTileKeys] : undefined,
    skylights: converted.skylights ? [...converted.skylights] : undefined,
    activatedStatues: converted.activatedStatues
      ? { ...converted.activatedStatues }
      : undefined,
    coreAwakened: converted.coreAwakened,
    greatWallOpened: converted.greatWallOpened,
    scannedBosses: converted.scannedBosses
      ? { ...converted.scannedBosses }
      : undefined,
    cloakedMerchantUnlocked: converted.cloakedMerchantUnlocked,
    beardedMerchantPos: converted.beardedMerchantPos
      ? { ...converted.beardedMerchantPos }
      : undefined,
    cloakedMerchantPos: converted.cloakedMerchantPos
      ? { ...converted.cloakedMerchantPos }
      : undefined,
    bossSigils: converted.bossSigils
      ? {
          glurch: { ...converted.bossSigils.glurch },
          ghorm: { ...converted.bossSigils.ghorm },
          malugaz: { ...converted.bossSigils.malugaz },
        }
      : undefined,
    ghormOrbitAngle: converted.ghormOrbitAngle,
    floorFires: converted.floorFires ? { ...converted.floorFires } : undefined,
  };
}

/**
 * Converts a full bundle (WorldData metadata + optional player, enemies, transient entities)
 * from LEGACY_640 coordinates to CORE_CENTERED coordinates without mutating any inputs.
 */
export function convertLegacyMetadataBundle(
  input: {
    world: WorldData;
    player?: PlayerState;
    enemies?: EnemyEntity[];
    droppedItems?: DroppedItem[];
    placedBombs?: PlacedBomb[];
    projectiles?: ProjectileEntity[];
    tileDamages?: TileDamage[];
  },
  options: LegacyAdapterOptions = {}
): ConvertedMetadataBundle {
  const coreX = options.coreX ?? LEGACY_CORE_X;
  const coreY = options.coreY ?? LEGACY_CORE_Y;
  return {
    coordinateSpace: 'CORE_CENTERED',
    sourceCoordinateSpace: 'LEGACY_640',
    originCoreX: coreX,
    originCoreY: coreY,
    worldMetadata: convertWorldMetadataToNew(input.world, { coreX, coreY }),
    player: convertPlayerStateToNew(input.player, coreX, coreY),
    enemies: convertEnemiesToNew(input.enemies, coreX, coreY),
    droppedItems: convertDroppedItemsToNew(input.droppedItems, coreX, coreY),
    placedBombs: convertPlacedBombsToNew(input.placedBombs, coreX, coreY),
    projectiles: convertProjectilesToNew(input.projectiles, coreX, coreY),
    tileDamages: convertTileDamagesToNew(input.tileDamages, coreX, coreY),
  };
}

/**
 * Verifies converted CORE_CENTERED metadata against the untouched LEGACY_640 source data.
 */
export function verifyConvertedWorldMetadata(
  sourceWorld: WorldData,
  converted: ConvertedWorldMetadata,
  extras?: {
    sourcePlayer?: PlayerState;
    convertedPlayer?: PlayerState;
    sourceEnemies?: EnemyEntity[];
    convertedEnemies?: EnemyEntity[];
  }
): MetadataVerificationResult {
  const mismatches: MetadataVerificationMismatch[] = [];
  let checkedItems = 0;

  if (!isConvertedWorldMetadata(converted)) {
    mismatches.push({
      category: 'header',
      keyOrIndex: 'coordinateSpace',
      field: 'coordinateSpace',
      expected: 'CORE_CENTERED',
      actual: String((converted as { coordinateSpace?: unknown })?.coordinateSpace),
    });
    return { ok: false, checkedItems: 1, mismatches };
  }

  const coreX = converted.originCoreX;
  const coreY = converted.originCoreY;

  const checkTileKeyMap = <T>(
    category: string,
    src: Record<string, T> | undefined,
    dst: Record<string, T> | undefined,
    extraCheck?: (srcKey: string, srcVal: T, dstVal: T, expectedKey: string) => void
  ) => {
    if (src === undefined) {
      checkedItems++;
      if (dst !== undefined) {
        mismatches.push({
          category,
          keyOrIndex: 'record',
          field: 'defined',
          expected: 'undefined',
          actual: 'defined',
        });
      }
      return;
    }
    if (dst === undefined) {
      mismatches.push({
        category,
        keyOrIndex: 'record',
        field: 'defined',
        expected: 'defined',
        actual: 'undefined',
      });
      return;
    }
    for (const [oldKey, srcVal] of Object.entries(src)) {
      const expectedNewKey = convertTileKeyToNew(oldKey, coreX, coreY);
      if (!expectedNewKey) continue;
      checkedItems++;
      const dstVal = dst[expectedNewKey];
      if (dstVal === undefined) {
        mismatches.push({
          category,
          keyOrIndex: oldKey,
          field: 'mappedKey',
          expected: expectedNewKey,
          actual: 'missing',
        });
        continue;
      }
      if (extraCheck) {
        extraCheck(oldKey, srcVal, dstVal, expectedNewKey);
      }
    }
  };

  checkTileKeyMap('chests', sourceWorld.chests, converted.chests, (oldKey, s, d, newKey) => {
    if (d.key !== newKey) {
      mismatches.push({
        category: 'chests',
        keyOrIndex: oldKey,
        field: 'key',
        expected: newKey,
        actual: d.key,
      });
    }
    if (s.slots.length !== d.slots.length) {
      mismatches.push({
        category: 'chests',
        keyOrIndex: oldKey,
        field: 'slots.length',
        expected: String(s.slots.length),
        actual: String(d.slots.length),
      });
    }
  });

  checkTileKeyMap('furnaces', sourceWorld.furnaces, converted.furnaces, (oldKey, s, d, newKey) => {
    if (d.key !== newKey || d.station !== s.station || d.progress !== s.progress) {
      mismatches.push({
        category: 'furnaces',
        keyOrIndex: oldKey,
        field: 'metadata',
        expected: `${newKey}:${s.station}:${s.progress}`,
        actual: `${d.key}:${d.station}:${d.progress}`,
      });
    }
  });

  checkTileKeyMap(
    'cookingPots',
    sourceWorld.cookingPots,
    converted.cookingPots,
    (oldKey, s, d, newKey) => {
      if (d.key !== newKey || d.progress !== s.progress) {
        mismatches.push({
          category: 'cookingPots',
          keyOrIndex: oldKey,
          field: 'metadata',
          expected: `${newKey}:${s.progress}`,
          actual: `${d.key}:${d.progress}`,
        });
      }
    }
  );

  checkTileKeyMap(
    'salvageStations',
    sourceWorld.salvageStations,
    converted.salvageStations,
    (oldKey, s, d, newKey) => {
      if (d.key !== newKey || d.slots.length !== s.slots.length) {
        mismatches.push({
          category: 'salvageStations',
          keyOrIndex: oldKey,
          field: 'metadata',
          expected: `${newKey}:${s.slots.length}`,
          actual: `${d.key}:${d.slots.length}`,
        });
      }
    }
  );

  checkTileKeyMap('crops', sourceWorld.crops, converted.crops, (oldKey, s, d) => {
    const exp = legacyTileToNewTile(s.tx, s.ty, coreX, coreY);
    if (d.tx !== exp.tx || d.ty !== exp.ty || d.type !== s.type || d.stage !== s.stage) {
      mismatches.push({
        category: 'crops',
        keyOrIndex: oldKey,
        field: 'crop',
        expected: `${exp.tx},${exp.ty}:${s.type}:${s.stage}`,
        actual: `${d.tx},${d.ty}:${d.type}:${d.stage}`,
      });
    }
  });

  checkTileKeyMap('floorFires', sourceWorld.floorFires, converted.floorFires, (oldKey, s, d) => {
    if (d !== s) {
      mismatches.push({
        category: 'floorFires',
        keyOrIndex: oldKey,
        field: 'duration',
        expected: String(s),
        actual: String(d),
      });
    }
  });

  // Pins
  if (sourceWorld.pins === undefined) {
    checkedItems++;
    if (converted.pins !== undefined) {
      mismatches.push({
        category: 'pins',
        keyOrIndex: 'array',
        field: 'defined',
        expected: 'undefined',
        actual: 'defined',
      });
    }
  } else if (!converted.pins || converted.pins.length !== sourceWorld.pins.length) {
    mismatches.push({
      category: 'pins',
      keyOrIndex: 'length',
      field: 'length',
      expected: String(sourceWorld.pins.length),
      actual: String(converted.pins?.length ?? 'undefined'),
    });
  } else {
    for (let i = 0; i < sourceWorld.pins.length; i++) {
      checkedItems++;
      const s = sourceWorld.pins[i];
      const d = converted.pins[i];
      const exp = legacyTileToNewTile(s.tx, s.ty, coreX, coreY);
      if (d.tx !== exp.tx || d.ty !== exp.ty || d.id !== s.id || d.color !== s.color || d.label !== s.label) {
        mismatches.push({
          category: 'pins',
          keyOrIndex: String(i),
          field: 'pin',
          expected: `${s.id}:${exp.tx},${exp.ty}:${s.color}:${s.label ?? ''}`,
          actual: `${d.id}:${d.tx},${d.ty}:${d.color}:${d.label ?? ''}`,
        });
      }
    }
  }

  // placedTileKeys & skylights
  const checkKeyList = (
    category: string,
    src: string[] | undefined,
    dst: string[] | undefined
  ) => {
    if (src === undefined) {
      checkedItems++;
      if (dst !== undefined) {
        mismatches.push({
          category,
          keyOrIndex: 'array',
          field: 'defined',
          expected: 'undefined',
          actual: 'defined',
        });
      }
      return;
    }
    const validExpected = src
      .map((k) => convertTileKeyToNew(k, coreX, coreY))
      .filter((k): k is string => k !== null);
    if (!dst || dst.length !== validExpected.length) {
      mismatches.push({
        category,
        keyOrIndex: 'length',
        field: 'length',
        expected: String(validExpected.length),
        actual: String(dst?.length ?? 'undefined'),
      });
      return;
    }
    for (let i = 0; i < validExpected.length; i++) {
      checkedItems++;
      if (dst[i] !== validExpected[i]) {
        mismatches.push({
          category,
          keyOrIndex: String(i),
          field: 'key',
          expected: validExpected[i],
          actual: dst[i],
        });
      }
    }
  };

  checkKeyList('placedTileKeys', sourceWorld.placedTileKeys, converted.placedTileKeys);
  checkKeyList('skylights', sourceWorld.skylights, converted.skylights);

  // Merchants
  const checkPoint = (
    category: string,
    src: Point2D | undefined,
    dst: Point2D | undefined
  ) => {
    checkedItems++;
    if (src === undefined) {
      if (dst !== undefined) {
        mismatches.push({
          category,
          keyOrIndex: 'pos',
          field: 'defined',
          expected: 'undefined',
          actual: 'defined',
        });
      }
      return;
    }
    const exp = legacyToNewCoord(src.x, src.y, coreX, coreY);
    if (!dst || !Object.is(dst.x, exp.x) || !Object.is(dst.y, exp.y)) {
      mismatches.push({
        category,
        keyOrIndex: 'pos',
        field: 'xy',
        expected: `${exp.x},${exp.y}`,
        actual: dst ? `${dst.x},${dst.y}` : 'undefined',
      });
    }
  };

  checkPoint('beardedMerchantPos', sourceWorld.beardedMerchantPos, converted.beardedMerchantPos);
  checkPoint('cloakedMerchantPos', sourceWorld.cloakedMerchantPos, converted.cloakedMerchantPos);

  // Boss sigils
  if (sourceWorld.bossSigils) {
    for (const bossKey of ['glurch', 'ghorm', 'malugaz'] as const) {
      checkedItems++;
      const s = sourceWorld.bossSigils[bossKey];
      const d = converted.bossSigils?.[bossKey];
      const exp = legacyTileToNewTile(s.tx, s.ty, coreX, coreY);
      if (!d || d.tx !== exp.tx || d.ty !== exp.ty) {
        mismatches.push({
          category: 'bossSigils',
          keyOrIndex: bossKey,
          field: 'tx,ty',
          expected: `${exp.tx},${exp.ty}`,
          actual: d ? `${d.tx},${d.ty}` : 'undefined',
        });
      }
    }
  } else {
    checkedItems++;
    if (converted.bossSigils !== undefined) {
      mismatches.push({
        category: 'bossSigils',
        keyOrIndex: 'object',
        field: 'defined',
        expected: 'undefined',
        actual: 'defined',
      });
    }
  }

  // Player verification
  if (extras?.sourcePlayer && extras?.convertedPlayer) {
    checkedItems++;
    const sp = extras.sourcePlayer;
    const cp = extras.convertedPlayer;
    const exp = legacyToNewCoord(sp.x, sp.y, coreX, coreY);
    if (!Object.is(cp.x, exp.x) || !Object.is(cp.y, exp.y)) {
      mismatches.push({
        category: 'player',
        keyOrIndex: 'player',
        field: 'x,y',
        expected: `${exp.x},${exp.y}`,
        actual: `${cp.x},${cp.y}`,
      });
    }
    if (sp.spawnX !== undefined || cp.spawnX !== undefined) {
      checkedItems++;
      const expSpawnX = sp.spawnX !== undefined ? legacyToNewCoord(sp.spawnX, 0, coreX, coreY).x : undefined;
      if (!Object.is(cp.spawnX, expSpawnX)) {
        mismatches.push({
          category: 'player',
          keyOrIndex: 'player',
          field: 'spawnX',
          expected: String(expSpawnX),
          actual: String(cp.spawnX),
        });
      }
    }
    if (sp.spawnY !== undefined || cp.spawnY !== undefined) {
      checkedItems++;
      const expSpawnY = sp.spawnY !== undefined ? legacyToNewCoord(0, sp.spawnY, coreX, coreY).y : undefined;
      if (!Object.is(cp.spawnY, expSpawnY)) {
        mismatches.push({
          category: 'player',
          keyOrIndex: 'player',
          field: 'spawnY',
          expected: String(expSpawnY),
          actual: String(cp.spawnY),
        });
      }
    }
  }

  // Enemies verification
  if (extras?.sourceEnemies && extras?.convertedEnemies) {
    if (extras.sourceEnemies.length !== extras.convertedEnemies.length) {
      mismatches.push({
        category: 'enemies',
        keyOrIndex: 'length',
        field: 'length',
        expected: String(extras.sourceEnemies.length),
        actual: String(extras.convertedEnemies.length),
      });
    } else {
      for (let i = 0; i < extras.sourceEnemies.length; i++) {
        checkedItems++;
        const se = extras.sourceEnemies[i];
        const ce = extras.convertedEnemies[i];
        const exp = legacyToNewCoord(se.x, se.y, coreX, coreY);
        if (!Object.is(ce.x, exp.x) || !Object.is(ce.y, exp.y) || ce.id !== se.id) {
          mismatches.push({
            category: 'enemies',
            keyOrIndex: se.id,
            field: 'x,y',
            expected: `${exp.x},${exp.y}`,
            actual: `${ce.x},${ce.y}`,
          });
        }
      }
    }
  }

  return {
    ok: mismatches.length === 0,
    checkedItems,
    mismatches,
  };
}
