import {
  CHUNK_SIZE,
  ChunkGenerationContext,
  ChunkGenerator,
  chunkLocalToWorldCoord,
  createDeterministicRng,
  deriveChunkSeed,
} from './chunkWorld';
import { BiomeType, ChestData, InventorySlot, TileType } from './types';
import {
  GHORM_ORBIT_RADIUS,
  GREAT_WALL_INNER,
  GREAT_WALL_OUTER,
  MALUGAZ_THRONE_HALF,
  MALUGAZ_THRONE_OFFSET_X,
  MALUGAZ_THRONE_OFFSET_Y,
  fbm,
  getBiomeAt,
  hash2D,
  isSunkenSeaSector,
  valueNoise,
} from './worldGen';

export const CORE_CENTER_TX = 0;
export const CORE_CENTER_TY = 0;

/**
 * Deterministic macro-cell grid for multi-tile procedural structures.
 * Using CELL_SIZE=48, CELL_OFFSET=-24, MARGIN=7, max radius/half <= 6 guarantees
 * a >=3 tile gap between any two cells' structures (zero inter-cell conflicts)
 * while allowing individual structures to span chunk boundaries (e.g. 31|32 and -1|0).
 */
export const STRUCTURE_CELL_SIZE = 48;
export const STRUCTURE_CELL_OFFSET = -24;
export const STRUCTURE_CELL_MARGIN = 7;
export const STRUCTURE_MAX_HALF = 6;

const LAYER_SALTS = {
  ORES: 0x2c1b3c6d,
  FLORA: 0x517cc1b7,
  STRUCTURES: 0x94d049bb,
  CHEST_LOOT: 0xbf58476d,
  LANDMARKS: 0x369dea0f,
} as const;

export type DeterministicStructureKind = 'MEADOW_POCKET' | 'RUIN_CHAMBER';

export interface DeterministicStructureSpec {
  id: string;
  kind: DeterministicStructureKind;
  cellX: number;
  cellY: number;
  centerTx: number;
  centerTy: number;
  minTx: number;
  maxTx: number;
  minTy: number;
  maxTy: number;
  halfW: number;
  halfH: number;
  radius: number;
  tier: 1 | 2 | 3;
  outerAbyss: boolean;
  chest?: ChestData;
}

export interface DeterministicChunkGeneratorOptions {
  /**
   * Optional override for Core sanctuary / boss landmark stamping inside chunk coords.
   * Defaults to true.
   */
  includeLandmarks?: boolean;
  /**
   * Optional override for cross-chunk macro-cell structures (meadows / ruin chambers).
   * Defaults to true.
   */
  includeStructures?: boolean;
}

function normalizeZero(n: number): number {
  return n === 0 ? 0 : n;
}

/**
 * Derives a deterministic 32-bit unsigned seed for a chunk layer from (worldSeed, cx, cy, salt).
 */
export function deriveChunkSubSeed(
  worldSeed: number,
  cx: number,
  cy: number,
  salt: number
): number {
  const base = deriveChunkSeed(worldSeed, cx, cy);
  let h = (base ^ (salt >>> 0) ^ 0x9e3779b9) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/**
 * Derives a deterministic 32-bit unsigned seed bound strictly to a world tile (tx, ty) and salt.
 * Independent of chunk coordinates and generation order.
 */
export function deriveWorldTileSeed(
  worldSeed: number,
  tx: number,
  ty: number,
  salt: number = 0
): number {
  return deriveChunkSeed((worldSeed >>> 0) ^ (salt >>> 0), tx | 0, ty | 0);
}

/**
 * Derives a deterministic 32-bit unsigned seed for a structure macro-cell (rx, ry).
 */
export function deriveMacroCellSeed(
  worldSeed: number,
  rx: number,
  ry: number,
  salt: number = LAYER_SALTS.STRUCTURES
): number {
  return deriveChunkSeed((worldSeed >>> 0) ^ (salt >>> 0), rx | 0, ry | 0);
}

/**
 * Creates a deterministic Mulberry32 PRNG for a specific chunk generation layer.
 */
export function createChunkLayerRng(
  worldSeed: number,
  cx: number,
  cy: number,
  salt: number
): () => number {
  return createDeterministicRng(deriveChunkSubSeed(worldSeed, cx, cy, salt));
}

function createRuinChestLoot(
  worldSeed: number,
  rx: number,
  ry: number,
  centerTx: number,
  centerTy: number,
  tier: 1 | 2 | 3
): ChestData {
  const rng = createDeterministicRng(
    deriveMacroCellSeed(worldSeed, rx, ry, LAYER_SALTS.CHEST_LOOT)
  );
  const slots: Array<InventorySlot | null> = Array(18).fill(null);

  if (tier === 1) {
    slots[0] = { itemId: 'copper_ingot', count: 3 + Math.floor(rng() * 4) };
    slots[1] = { itemId: 'healing_potion', count: 1 + Math.floor(rng() * 2) };
    slots[2] = { itemId: 'heart_berry_seed', count: 2 + Math.floor(rng() * 3) };
    slots[3] = { itemId: 'ancient_coin', count: 15 + Math.floor(rng() * 16) };
    if (rng() < 0.35) {
      slots[4] = { itemId: 'wood_bow', count: 1 };
    } else if (rng() < 0.3) {
      slots[4] = { itemId: 'copper_key', count: 1 };
    }
    if (rng() < 0.4) {
      slots[5] = { itemId: 'carrock_seed', count: 2 };
    }
  } else if (tier === 2) {
    slots[0] = { itemId: 'tin_ingot', count: 3 + Math.floor(rng() * 3) };
    slots[1] = { itemId: 'iron_ingot', count: 2 + Math.floor(rng() * 3) };
    slots[2] = { itemId: 'healing_potion', count: 2 };
    slots[3] = {
      itemId: rng() < 0.5 ? 'glow_tulip_seed' : 'puffungi_seed',
      count: 2,
    };
    slots[4] = { itemId: 'ancient_coin', count: 30 + Math.floor(rng() * 25) };
    if (rng() < 0.35) {
      slots[5] = { itemId: 'iron_lantern', count: 1 };
    } else if (rng() < 0.3) {
      slots[5] = { itemId: 'ore_pouch', count: 1 };
    } else if (rng() < 0.3) {
      slots[5] = { itemId: 'iron_key', count: 1 };
    }
  } else {
    slots[0] = {
      itemId: rng() < 0.5 ? 'gold_ingot' : 'scarlet_ingot',
      count: 3 + Math.floor(rng() * 4),
    };
    slots[1] = { itemId: 'gem', count: 1 + Math.floor(rng() * 3) };
    slots[2] = { itemId: 'greater_potion', count: 2 };
    slots[3] = {
      itemId: rng() < 0.5 ? 'bomb_pepper_seed' : 'grumpkin_seed',
      count: 2,
    };
    slots[4] = { itemId: 'ancient_coin', count: 55 + Math.floor(rng() * 35) };
    if (rng() < 0.35) {
      slots[5] = { itemId: 'valuable_pouch', count: 1 };
    } else if (rng() < 0.3) {
      slots[5] = { itemId: 'swift_feather', count: 1 };
    } else if (rng() < 0.3) {
      slots[5] = { itemId: 'scarlet_key', count: 1 };
    }
  }

  return {
    key: `${centerTx},${centerTy}`,
    slots,
  };
}

function isNearProtectedLandmark(tx: number, ty: number): boolean {
  const rawD = Math.hypot(tx - CORE_CENTER_TX, ty - CORE_CENTER_TY);
  if (rawD < 26) return true;
  if (rawD > GREAT_WALL_INNER - 8 && rawD < GREAT_WALL_OUTER + 8) return true;
  if (Math.abs(rawD - GHORM_ORBIT_RADIUS) < 10) return true;

  const glurchX = CORE_CENTER_TX + 46;
  const glurchY = CORE_CENTER_TY - 46;
  if (Math.hypot(tx - glurchX, ty - glurchY) < 18) return true;

  const malugazX = CORE_CENTER_TX + MALUGAZ_THRONE_OFFSET_X;
  const malugazY = CORE_CENTER_TY + MALUGAZ_THRONE_OFFSET_Y;
  if (Math.abs(tx - malugazX) < 18 && Math.abs(ty - malugazY) < 18) return true;

  return false;
}

/**
 * Deterministically resolves at most one structure spec belonging to macro-cell (rx, ry).
 * Depends solely on (worldSeed, rx, ry), never on surrounding chunks or generation order.
 */
export function resolveMacroCellStructure(
  worldSeed: number,
  rx: number,
  ry: number
): DeterministicStructureSpec | null {
  const nrx = normalizeZero(Math.floor(rx));
  const nry = normalizeZero(Math.floor(ry));
  const rng = createDeterministicRng(
    deriveMacroCellSeed(worldSeed, nrx, nry, LAYER_SALTS.STRUCTURES)
  );

  const cellMinTx = nrx * STRUCTURE_CELL_SIZE + STRUCTURE_CELL_OFFSET;
  const cellMinTy = nry * STRUCTURE_CELL_SIZE + STRUCTURE_CELL_OFFSET;
  const usableSpan = STRUCTURE_CELL_SIZE - STRUCTURE_CELL_MARGIN * 2;
  const centerTx = normalizeZero(
    cellMinTx + STRUCTURE_CELL_MARGIN + Math.floor(rng() * usableSpan)
  );
  const centerTy = normalizeZero(
    cellMinTy + STRUCTURE_CELL_MARGIN + Math.floor(rng() * usableSpan)
  );

  const rawD = Math.hypot(centerTx - CORE_CENTER_TX, centerTy - CORE_CENTER_TY);
  if (isNearProtectedLandmark(centerTx, centerTy)) {
    return null;
  }
  if (rawD > GREAT_WALL_OUTER && isSunkenSeaSector(centerTx, centerTy, CORE_CENTER_TX, CORE_CENTER_TY)) {
    return null;
  }

  const roll = rng();

  // Meadow pocket in Dirt/Clay ring
  if (rawD >= 28 && rawD <= 135 && roll < 0.36) {
    const rad = 4.2 + rng() * 1.8;
    const half = Math.min(STRUCTURE_MAX_HALF, Math.ceil(rad));
    return {
      id: `meadow_${nrx}_${nry}`,
      kind: 'MEADOW_POCKET',
      cellX: nrx,
      cellY: nry,
      centerTx,
      centerTy,
      minTx: centerTx - half,
      maxTx: centerTx + half,
      minTy: centerTy - half,
      maxTy: centerTy + half,
      halfW: half,
      halfH: half,
      radius: rad,
      tier: 1,
      outerAbyss: false,
    };
  }

  // Ruin chamber across walkable stone/dirt/abyss rings
  const ruinChance = rawD <= GREAT_WALL_INNER ? 0.42 : 0.32;
  if (roll >= 0.36 && roll < 0.36 + ruinChance) {
    const halfW = 4 + Math.floor(rng() * 3); // 4..6
    const halfH = 4 + Math.floor(rng() * 3); // 4..6
    const tier: 1 | 2 | 3 = rawD > 185 ? 3 : rawD > 95 ? 2 : 1;
    const outerAbyss = rawD > GREAT_WALL_OUTER;
    const chest = createRuinChestLoot(worldSeed, nrx, nry, centerTx, centerTy, tier);
    return {
      id: `ruin_${nrx}_${nry}`,
      kind: 'RUIN_CHAMBER',
      cellX: nrx,
      cellY: nry,
      centerTx,
      centerTy,
      minTx: centerTx - halfW,
      maxTx: centerTx + halfW,
      minTy: centerTy - halfH,
      maxTy: centerTy + halfH,
      halfW,
      halfH,
      radius: Math.hypot(halfW, halfH),
      tier,
      outerAbyss,
      chest,
    };
  }

  return null;
}

/**
 * Pure helper: lists all deterministic structures whose footprint intersects chunk (cx, cy),
 * sorted canonically by (cellY, cellX). Performs no chunk allocation or mutation.
 */
export function resolveStructuresOverlappingChunk(
  worldSeed: number,
  cx: number,
  cy: number
): DeterministicStructureSpec[] {
  const ncx = normalizeZero(Math.floor(cx));
  const ncy = normalizeZero(Math.floor(cy));
  const chunkMinTx = ncx * CHUNK_SIZE;
  const chunkMaxTx = chunkMinTx + CHUNK_SIZE - 1;
  const chunkMinTy = ncy * CHUNK_SIZE;
  const chunkMaxTy = chunkMinTy + CHUNK_SIZE - 1;

  const minRx = Math.floor(
    (chunkMinTx - STRUCTURE_MAX_HALF - STRUCTURE_CELL_OFFSET) / STRUCTURE_CELL_SIZE
  );
  const maxRx = Math.floor(
    (chunkMaxTx + STRUCTURE_MAX_HALF - STRUCTURE_CELL_OFFSET) / STRUCTURE_CELL_SIZE
  );
  const minRy = Math.floor(
    (chunkMinTy - STRUCTURE_MAX_HALF - STRUCTURE_CELL_OFFSET) / STRUCTURE_CELL_SIZE
  );
  const maxRy = Math.floor(
    (chunkMaxTy + STRUCTURE_MAX_HALF - STRUCTURE_CELL_OFFSET) / STRUCTURE_CELL_SIZE
  );

  const specs: DeterministicStructureSpec[] = [];
  for (let ry = minRy; ry <= maxRy; ry++) {
    for (let rx = minRx; rx <= maxRx; rx++) {
      const spec = resolveMacroCellStructure(worldSeed, rx, ry);
      if (!spec) continue;
      if (
        spec.maxTx < chunkMinTx ||
        spec.minTx > chunkMaxTx ||
        spec.maxTy < chunkMinTy ||
        spec.minTy > chunkMaxTy
      ) {
        continue;
      }
      specs.push(spec);
    }
  }
  return specs;
}

/**
 * Pure helper: resolves deterministic chest definitions placed strictly inside chunk (cx, cy).
 */
export function getDeterministicChestsInChunk(
  worldSeed: number,
  cx: number,
  cy: number
): ChestData[] {
  const ncx = normalizeZero(Math.floor(cx));
  const ncy = normalizeZero(Math.floor(cy));
  const chunkMinTx = ncx * CHUNK_SIZE;
  const chunkMaxTx = chunkMinTx + CHUNK_SIZE - 1;
  const chunkMinTy = ncy * CHUNK_SIZE;
  const chunkMaxTy = chunkMinTy + CHUNK_SIZE - 1;

  const chests: ChestData[] = [];
  for (const spec of resolveStructuresOverlappingChunk(worldSeed, ncx, ncy)) {
    if (!spec.chest) continue;
    if (
      spec.centerTx >= chunkMinTx &&
      spec.centerTx <= chunkMaxTx &&
      spec.centerTy >= chunkMinTy &&
      spec.centerTy <= chunkMaxTy
    ) {
      chests.push(spec.chest);
    }
  }
  return chests;
}

function generateBaseTileAndFloor(
  tx: number,
  ty: number,
  worldSeed: number
): { tile: TileType; floor: TileType } {
  const dx = tx - CORE_CENTER_TX;
  const dy = ty - CORE_CENTER_TY;
  const rawDist = Math.hypot(dx, dy);

  if (rawDist > GREAT_WALL_INNER && rawDist <= GREAT_WALL_OUTER) {
    return {
      floor: TileType.STONE_FLOOR,
      tile: TileType.GREAT_WALL,
    };
  }

  const dist = rawDist + (fbm(tx * 0.055, ty * 0.055, worldSeed + 3) - 0.5) * 14;

  if (rawDist > GREAT_WALL_OUTER && isSunkenSeaSector(tx, ty, CORE_CENTER_TX, CORE_CENTER_TY)) {
    const islandN = fbm(tx * 0.07, ty * 0.07, worldSeed + 211);
    const reefN = valueNoise(tx * 0.14, ty * 0.14, worldSeed + 313);
    if (islandN > 0.56) {
      const isInnerIsland = islandN > 0.65;
      const floor = isInnerIsland ? TileType.SEA_FLOOR : TileType.SAND_FLOOR;
      let tile: TileType = floor;
      if (isInnerIsland && reefN > 0.76) {
        tile = TileType.CORAL_WALL;
      } else if (!isInnerIsland && reefN > 0.84) {
        tile = TileType.SAND_WALL;
      }
      return { floor, tile };
    }
    return { floor: TileType.WATER, tile: TileType.WATER };
  }

  let floor: TileType = TileType.DIRT_FLOOR;
  let wall: TileType = TileType.DIRT_WALL;

  if (dist <= 95) {
    const slimePatch = valueNoise(tx * 0.09, ty * 0.09, worldSeed + 41);
    floor = slimePatch > 0.72 && rawDist > 16 ? TileType.SLIME_GROUND : TileType.DIRT_FLOOR;
    wall = TileType.DIRT_WALL;
  } else if (dist <= 185) {
    floor = TileType.DIRT_FLOOR;
    wall = valueNoise(tx * 0.11, ty * 0.11, worldSeed + 11) > 0.46 ? TileType.CLAY_WALL : TileType.DIRT_WALL;
  } else if (rawDist <= GREAT_WALL_INNER) {
    floor = TileType.STONE_FLOOR;
    wall = TileType.STONE_WALL;
  } else {
    floor = TileType.ABYSS_FLOOR;
    wall = TileType.ABYSS_WALL;
  }

  const caveN = fbm(tx * 0.075, ty * 0.075, worldSeed + 7);
  const tunnelN = Math.abs(fbm(tx * 0.055, ty * 0.055, worldSeed + 91) - 0.5);

  if (caveN > 0.54 || tunnelN < 0.06) {
    if (rawDist > 290 && caveN > 0.71 && tunnelN > 0.095) {
      return { floor: TileType.LAVA, tile: TileType.LAVA };
    }
    if (rawDist > 130 && caveN > 0.7 && tunnelN > 0.09) {
      return { floor: TileType.WATER, tile: TileType.WATER };
    }
    return { floor, tile: floor };
  }

  return { floor, tile: wall };
}

/**
 * Pure deterministic sampler for base terrain (floor + wall/water/lava) at any CORE_CENTERED tile.
 */
export function sampleBaseTerrainTileAndFloor(
  tx: number,
  ty: number,
  worldSeed: number
): { tile: TileType; floor: TileType } {
  return generateBaseTileAndFloor(tx, ty, worldSeed);
}

/**
 * Continuous coordinate-based ore/root placement so veins cross chunk seams naturally
 * with zero generation-order dependence.
 */
function pickOreOrRootForWall(
  tx: number,
  ty: number,
  currentTile: TileType,
  worldSeed: number
): TileType {
  // Continuous 2D cluster fields so veins smoothly span chunk boundaries
  const veinField = fbm(tx * 0.17, ty * 0.17, worldSeed + 409);
  const rootField = fbm(tx * 0.19, ty * 0.19, worldSeed + 523);
  const roll = hash2D(tx, ty, worldSeed + LAYER_SALTS.ORES);

  if (currentTile === TileType.CORAL_WALL || currentTile === TileType.SAND_WALL) {
    if ((rootField > 0.62 && roll < 0.55) || roll < 0.14) return TileType.CORAL_ROOT;
    if ((veinField > 0.64 && roll < 0.7) || roll < 0.24) return TileType.OCTARINE_ORE;
    return currentTile;
  }

  if (
    currentTile !== TileType.DIRT_WALL &&
    currentTile !== TileType.CLAY_WALL &&
    currentTile !== TileType.STONE_WALL &&
    currentTile !== TileType.ABYSS_WALL
  ) {
    return currentTile;
  }

  const inOreVein = veinField > 0.61;
  const inRootVein = rootField > 0.63;
  const dist = Math.hypot(tx - CORE_CENTER_TX, ty - CORE_CENTER_TY);

  if (dist <= 95) {
    if ((inOreVein && roll < 0.42) || roll < 0.055) return TileType.COPPER_ORE;
    if ((inRootVein && roll < 0.58) || roll < 0.105) return TileType.WOOD_ROOT;
    return currentTile;
  }

  if (dist <= 185) {
    if (inOreVein) {
      return roll < 0.34 ? TileType.COPPER_ORE : TileType.TIN_ORE;
    }
    if (roll < 0.028) return TileType.COPPER_ORE;
    if (roll < 0.075) return TileType.TIN_ORE;
    if ((inRootVein && roll < 0.52) || roll < 0.115) return TileType.WOOD_ROOT;
    return currentTile;
  }

  if (dist <= GREAT_WALL_INNER) {
    if (inOreVein) {
      if (roll < 0.22) return TileType.TIN_ORE;
      if (roll < 0.74) return TileType.IRON_ORE;
      return TileType.SCARLET_ORE;
    }
    if (roll < 0.02) return TileType.TIN_ORE;
    if (roll < 0.07) return TileType.IRON_ORE;
    if (roll < 0.098) return TileType.SCARLET_ORE;
    if (inRootVein && roll < 0.35) return TileType.WOOD_ROOT;
    return currentTile;
  }

  // Outer Abyss / Far Infinity
  if (inOreVein) {
    if (dist > 304 && roll > 0.84) return TileType.SOLARITE_ORE;
    if (dist > 296 && roll > 0.68) return TileType.GALAXITE_ORE;
    if (roll < 0.2) return TileType.IRON_ORE;
    if (roll < 0.48) return TileType.GOLD_ORE;
    if (roll < 0.74) return TileType.SCARLET_ORE;
    if (roll < 0.9) return TileType.OCTARINE_ORE;
    return TileType.GEM_ORE;
  }

  if (roll < 0.022) return TileType.IRON_ORE;
  if (roll < 0.052) return TileType.GOLD_ORE;
  if (roll < 0.08) return TileType.SCARLET_ORE;
  if (roll < 0.098) return TileType.OCTARINE_ORE;
  if (roll < 0.11) return TileType.GEM_ORE;
  if (dist > 292 && inRootVein && roll < 0.38) return TileType.GLEAM_ROOT;
  return currentTile;
}

function applyStructureClippedToChunk(
  spec: DeterministicStructureSpec,
  chunkMinTx: number,
  chunkMinTy: number,
  tiles: Uint8Array,
  baseFloors: Uint8Array,
  worldSeed: number
): void {
  const startTx = Math.max(chunkMinTx, spec.minTx);
  const endTx = Math.min(chunkMinTx + CHUNK_SIZE - 1, spec.maxTx);
  const startTy = Math.max(chunkMinTy, spec.minTy);
  const endTy = Math.min(chunkMinTy + CHUNK_SIZE - 1, spec.maxTy);

  if (spec.kind === 'MEADOW_POCKET') {
    for (let ty = startTy; ty <= endTy; ty++) {
      const ly = ty - chunkMinTy;
      for (let tx = startTx; tx <= endTx; tx++) {
        const lx = tx - chunkMinTx;
        const d = Math.hypot(tx - spec.centerTx, ty - spec.centerTy);
        if (d > spec.radius) continue;
        if (Math.hypot(tx - CORE_CENTER_TX, ty - CORE_CENTER_TY) <= 14) continue;
        const idx = ly * CHUNK_SIZE + lx;
        const curTile = tiles[idx];
        baseFloors[idx] = TileType.MEADOW_FLOOR;
        if (curTile === TileType.DIRT_WALL || curTile === TileType.CLAY_WALL) {
          tiles[idx] = TileType.MEADOW_WALL;
        } else if (curTile === TileType.DIRT_FLOOR || curTile === TileType.SLIME_GROUND) {
          const wallRoll = hash2D(tx, ty, worldSeed + LAYER_SALTS.STRUCTURES + 19);
          tiles[idx] = wallRoll < 0.22 && d > 1.8 ? TileType.MEADOW_WALL : TileType.MEADOW_FLOOR;
        }
      }
    }
    return;
  }

  // RUIN_CHAMBER
  const minX = spec.centerTx - spec.halfW;
  const maxX = spec.centerTx + spec.halfW;
  const minY = spec.centerTy - spec.halfH;
  const maxY = spec.centerTy + spec.halfH;

  for (let ty = startTy; ty <= endTy; ty++) {
    const ly = ty - chunkMinTy;
    for (let tx = startTx; tx <= endTx; tx++) {
      const lx = tx - chunkMinTx;
      if (tx < minX || tx > maxX || ty < minY || ty > maxY) continue;
      const idx = ly * CHUNK_SIZE + lx;
      const isBorder = tx === minX || tx === maxX || ty === minY || ty === maxY;
      baseFloors[idx] = TileType.RUIN_FLOOR;
      if (isBorder) {
        if (tx === spec.centerTx || ty === spec.centerTy) {
          tiles[idx] = TileType.RUIN_FLOOR;
        } else {
          tiles[idx] = spec.outerAbyss ? TileType.ABYSS_WALL : TileType.RUIN_WALL;
        }
      } else {
        tiles[idx] = TileType.RUIN_FLOOR;
      }
    }
  }

  // Torch at (centerTx - 1, centerTy - 1) if within this chunk
  const torchTx = spec.centerTx - 1;
  const torchTy = spec.centerTy - 1;
  if (
    torchTx >= chunkMinTx &&
    torchTx < chunkMinTx + CHUNK_SIZE &&
    torchTy >= chunkMinTy &&
    torchTy < chunkMinTy + CHUNK_SIZE
  ) {
    const idx = (torchTy - chunkMinTy) * CHUNK_SIZE + (torchTx - chunkMinTx);
    tiles[idx] = TileType.TORCH;
  }

  // Chest at center if within this chunk
  if (
    spec.centerTx >= chunkMinTx &&
    spec.centerTx < chunkMinTx + CHUNK_SIZE &&
    spec.centerTy >= chunkMinTy &&
    spec.centerTy < chunkMinTy + CHUNK_SIZE
  ) {
    const idx = (spec.centerTy - chunkMinTy) * CHUNK_SIZE + (spec.centerTx - chunkMinTx);
    tiles[idx] = TileType.CHEST;
  }
}

function applyCoreLandmarksClippedToChunk(
  chunkMinTx: number,
  chunkMinTy: number,
  tiles: Uint8Array,
  baseFloors: Uint8Array,
  worldSeed: number
): void {
  const chunkMaxTx = chunkMinTx + CHUNK_SIZE - 1;
  const chunkMaxTy = chunkMinTy + CHUNK_SIZE - 1;

  const setLocal = (tx: number, ty: number, tile: TileType, floor?: TileType) => {
    if (tx < chunkMinTx || tx > chunkMaxTx || ty < chunkMinTy || ty > chunkMaxTy) return;
    const idx = (ty - chunkMinTy) * CHUNK_SIZE + (tx - chunkMinTx);
    if (floor !== undefined) baseFloors[idx] = floor;
    tiles[idx] = tile;
  };

  // 1. Core Sanctuary around (0, 0)
  if (chunkMaxTx >= -9 && chunkMinTx <= 9 && chunkMaxTy >= -9 && chunkMinTy <= 9) {
    const sx0 = Math.max(chunkMinTx, -8);
    const sx1 = Math.min(chunkMaxTx, 8);
    const sy0 = Math.max(chunkMinTy, -8);
    const sy1 = Math.min(chunkMaxTy, 8);
    for (let ty = sy0; ty <= sy1; ty++) {
      for (let tx = sx0; tx <= sx1; tx++) {
        const d = Math.hypot(tx, ty);
        if (d <= 7.5) {
          const fl = d <= 4.6 ? TileType.RUIN_FLOOR : TileType.DIRT_FLOOR;
          setLocal(tx, ty, fl, fl);
        }
      }
    }
    setLocal(0, 0, TileType.CORE_ALTAR);
    setLocal(0, -4, TileType.GLURCH_STATUE);
    setLocal(-4, 0, TileType.GHORM_STATUE);
    setLocal(4, 0, TileType.MALUGAZ_STATUE);
    setLocal(-2, -2, TileType.TORCH);
    setLocal(2, -2, TileType.TORCH);
    setLocal(-2, 2, TileType.TORCH);
    setLocal(2, 2, TileType.TORCH);
    setLocal(-9, 0, TileType.WOOD_ROOT);
    setLocal(-9, 1, TileType.WOOD_ROOT);
    setLocal(9, -1, TileType.COPPER_ORE);
    setLocal(9, 0, TileType.COPPER_ORE);
    setLocal(0, -9, TileType.COPPER_ORE);
    setLocal(1, -9, TileType.WOOD_ROOT);
  }

  // 2. Glurch Arena around (46, -46)
  const glurchX = CORE_CENTER_TX + 46;
  const glurchY = CORE_CENTER_TY - 46;
  if (
    chunkMaxTx >= glurchX - 11 &&
    chunkMinTx <= glurchX + 11 &&
    chunkMaxTy >= glurchY - 11 &&
    chunkMinTy <= glurchY + 11
  ) {
    const gx0 = Math.max(chunkMinTx, glurchX - 11);
    const gx1 = Math.min(chunkMaxTx, glurchX + 11);
    const gy0 = Math.max(chunkMinTy, glurchY - 11);
    const gy1 = Math.min(chunkMaxTy, glurchY + 11);
    for (let ty = gy0; ty <= gy1; ty++) {
      for (let tx = gx0; tx <= gx1; tx++) {
        const d = Math.hypot(tx - glurchX, ty - glurchY);
        if (d <= 10.6) {
          const slimeRoll = hash2D(tx, ty, worldSeed + LAYER_SALTS.LANDMARKS);
          const fl = d <= 7.5 && slimeRoll < 0.72 ? TileType.SLIME_GROUND : TileType.DIRT_FLOOR;
          setLocal(tx, ty, fl, fl);
        }
      }
    }
    setLocal(glurchX, glurchY, TileType.GLURCH_SIGIL);
    setLocal(glurchX - 5, glurchY - 5, TileType.TORCH);
    setLocal(glurchX + 5, glurchY - 5, TileType.TORCH);
    setLocal(glurchX - 5, glurchY + 5, TileType.TORCH);
    setLocal(glurchX + 5, glurchY + 5, TileType.TORCH);
  }

  // 3. Ghorm Orbit Ring (R = 250)
  const ringBound = GHORM_ORBIT_RADIUS + 4;
  if (
    chunkMaxTx >= -ringBound &&
    chunkMinTx <= ringBound &&
    chunkMaxTy >= -ringBound &&
    chunkMinTy <= ringBound
  ) {
    const rx0 = Math.max(chunkMinTx, -ringBound);
    const rx1 = Math.min(chunkMaxTx, ringBound);
    const ry0 = Math.max(chunkMinTy, -ringBound);
    const ry1 = Math.min(chunkMaxTy, ringBound);
    for (let ty = ry0; ty <= ry1; ty++) {
      for (let tx = rx0; tx <= rx1; tx++) {
        const d = Math.hypot(tx, ty);
        if (Math.abs(d - GHORM_ORBIT_RADIUS) <= 2.6) {
          const isSlimeTrail = Math.abs(d - GHORM_ORBIT_RADIUS) <= 1.5;
          const fl = isSlimeTrail ? TileType.SLIME_GROUND : TileType.STONE_FLOOR;
          setLocal(tx, ty, fl, fl);
        }
      }
    }
    setLocal(GHORM_ORBIT_RADIUS, 0, TileType.GHORM_SIGIL);
  }

  // 4. Malugaz Throne Room around (-160, -160)
  const malugazX = CORE_CENTER_TX + MALUGAZ_THRONE_OFFSET_X;
  const malugazY = CORE_CENTER_TY + MALUGAZ_THRONE_OFFSET_Y;
  if (
    chunkMaxTx >= malugazX - MALUGAZ_THRONE_HALF &&
    chunkMinTx <= malugazX + MALUGAZ_THRONE_HALF &&
    chunkMaxTy >= malugazY - MALUGAZ_THRONE_HALF &&
    chunkMinTy <= malugazY + MALUGAZ_THRONE_HALF + 3
  ) {
    const mx0 = Math.max(chunkMinTx, malugazX - MALUGAZ_THRONE_HALF);
    const mx1 = Math.min(chunkMaxTx, malugazX + MALUGAZ_THRONE_HALF);
    const my0 = Math.max(chunkMinTy, malugazY - MALUGAZ_THRONE_HALF);
    const my1 = Math.min(chunkMaxTy, malugazY + MALUGAZ_THRONE_HALF);
    for (let ty = my0; ty <= my1; ty++) {
      for (let tx = mx0; tx <= mx1; tx++) {
        const isBorder =
          tx === malugazX - MALUGAZ_THRONE_HALF ||
          tx === malugazX + MALUGAZ_THRONE_HALF ||
          ty === malugazY - MALUGAZ_THRONE_HALF ||
          ty === malugazY + MALUGAZ_THRONE_HALF;
        if (isBorder) {
          const isSouthDoor =
            ty === malugazY + MALUGAZ_THRONE_HALF && Math.abs(tx - malugazX) <= 1;
          setLocal(
            tx,
            ty,
            isSouthDoor ? TileType.RUIN_FLOOR : TileType.THRONE_WALL,
            TileType.RUIN_FLOOR
          );
        } else {
          setLocal(tx, ty, TileType.RUIN_FLOOR, TileType.RUIN_FLOOR);
        }
      }
    }
    for (let ty = malugazY + MALUGAZ_THRONE_HALF + 1; ty <= malugazY + MALUGAZ_THRONE_HALF + 3; ty++) {
      for (let tx = malugazX - 1; tx <= malugazX + 1; tx++) {
        setLocal(tx, ty, TileType.RUIN_FLOOR, TileType.RUIN_FLOOR);
      }
    }
    setLocal(malugazX, malugazY, TileType.THRONE_CREST);
    setLocal(malugazX - 5, malugazY - 5, TileType.TORCH);
    setLocal(malugazX + 5, malugazY - 5, TileType.TORCH);
    setLocal(malugazX - 5, malugazY + 5, TileType.TORCH);
    setLocal(malugazX + 5, malugazY + 5, TileType.TORCH);
    setLocal(malugazX - 3, malugazY, TileType.TORCH);
    setLocal(malugazX + 3, malugazY, TileType.TORCH);
  }
}

/**
 * Generates a single 32x32 chunk purely from (worldSeed, cx, cy) in CORE_CENTERED coordinates.
 * Completely independent of Math.random(), neighbor generation state, or chunk generation order.
 */
export function generateDeterministicChunk(
  context: ChunkGenerationContext,
  options: DeterministicChunkGeneratorOptions = {}
): void {
  const { worldSeed, cx, cy, tiles, baseFloors, explored } = context;
  const includeLandmarks = options.includeLandmarks ?? true;
  const includeStructures = options.includeStructures ?? true;

  const origin = chunkLocalToWorldCoord(cx, cy, 0, 0);
  const chunkMinTx = origin.tx;
  const chunkMinTy = origin.ty;

  // Pass 1: Continuous pointwise terrain, biome zoning, caves, water, and lava
  // Pass 2: Continuous cross-chunk ore veins and roots + coordinate-keyed flora
  for (let ly = 0; ly < CHUNK_SIZE; ly++) {
    const ty = chunkMinTy + ly;
    for (let lx = 0; lx < CHUNK_SIZE; lx++) {
      const tx = chunkMinTx + lx;
      const idx = ly * CHUNK_SIZE + lx;

      const { tile: baseTile, floor } = generateBaseTileAndFloor(tx, ty, worldSeed);
      let finalTile = pickOreOrRootForWall(tx, ty, baseTile, worldSeed);

      if (
        (finalTile === TileType.DIRT_FLOOR ||
          finalTile === TileType.SLIME_GROUND ||
          finalTile === TileType.STONE_FLOOR ||
          finalTile === TileType.ABYSS_FLOOR ||
          finalTile === TileType.SAND_FLOOR ||
          finalTile === TileType.SEA_FLOOR) &&
        !isNearProtectedLandmark(tx, ty)
      ) {
        const floraRoll = hash2D(tx, ty, worldSeed + LAYER_SALTS.FLORA);
        if (floraRoll < 0.008) {
          finalTile = TileType.GLOW_PLANT;
        } else if (
          (finalTile === TileType.SAND_FLOOR || finalTile === TileType.SEA_FLOOR) &&
          isSunkenSeaSector(tx, ty, CORE_CENTER_TX, CORE_CENTER_TY) &&
          floraRoll < 0.033
        ) {
          finalTile = TileType.DIG_SPOT;
        }
      }

      baseFloors[idx] = floor;
      tiles[idx] = finalTile;
      explored[idx] = 0;
    }
  }

  // Pass 3: Cross-chunk macro-cell structures (Meadows & Ruin Chambers), clipped cleanly to this chunk
  if (includeStructures) {
    const overlappingSpecs = resolveStructuresOverlappingChunk(worldSeed, cx, cy);
    for (const spec of overlappingSpecs) {
      applyStructureClippedToChunk(spec, chunkMinTx, chunkMinTy, tiles, baseFloors, worldSeed);
    }
  }

  // Pass 4: Core-centered fixed landmarks when chunk overlaps them
  if (includeLandmarks) {
    applyCoreLandmarksClippedToChunk(chunkMinTx, chunkMinTy, tiles, baseFloors, worldSeed);
  }
}

export function createDeterministicChunkGenerator(
  options: DeterministicChunkGeneratorOptions = {}
): ChunkGenerator {
  return (context: ChunkGenerationContext) => {
    generateDeterministicChunk(context, options);
  };
}

export function getChunkBiomeSignature(cx: number, cy: number): BiomeType {
  const centerTx = cx * CHUNK_SIZE + (CHUNK_SIZE >> 1);
  const centerTy = cy * CHUNK_SIZE + (CHUNK_SIZE >> 1);
  return getBiomeAt(centerTx, centerTy, CORE_CENTER_TX, CORE_CENTER_TY);
}
