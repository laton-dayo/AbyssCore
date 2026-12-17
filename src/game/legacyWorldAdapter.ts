import {
  CHUNK_SIZE,
  ChunkData,
  ChunkWorld,
  getChunkKey,
  worldToChunkCoord,
} from './chunkWorld';
import { LegacyWorldData, TileType } from './types';
import { WORLD_HEIGHT, WORLD_WIDTH } from './worldGen';

export const LEGACY_CORE_X = 320;
export const LEGACY_CORE_Y = 320;
export const NEW_CORE_X = 0;
export const NEW_CORE_Y = 0;

export function getLegacyCoreCenter(): { cx: number; cy: number } {
  return { cx: LEGACY_CORE_X, cy: LEGACY_CORE_Y };
}

export enum ChunkMigrationState {
  UNINITIALIZED = 'UNINITIALIZED',
  GENERATED_UNMIGRATED = 'GENERATED_UNMIGRATED',
  MIGRATED = 'MIGRATED',
  OUT_OF_LEGACY_RANGE = 'OUT_OF_LEGACY_RANGE',
}

export interface Point2D {
  x: number;
  y: number;
}

export interface TileCoord2D {
  tx: number;
  ty: number;
}

export interface LegacyAdapterOptions {
  coreX?: number;
  coreY?: number;
}

export interface MigrationSummary {
  migratedChunks: number;
  migratedTiles: number;
  width: number;
  height: number;
}

export interface MigrationMismatch {
  oldX: number;
  oldY: number;
  newX: number;
  newY: number;
  field: 'tiles' | 'baseFloors' | 'explored';
  expected: number;
  actual: number;
}

export interface MigrationVerificationResult {
  ok: boolean;
  checkedTiles: number;
  expectedTiles: number;
  tileMismatches: number;
  baseFloorMismatches: number;
  exploredMismatches: number;
  unmigratedChunks: number;
  firstMismatch?: MigrationMismatch;
}

function normalizeZero(n: number): number {
  return n === 0 ? 0 : n;
}

function assertFiniteCoord(x: number, y: number, label: string): void {
  if (!Number.isFinite(x) || !Number.isFinite(y)) {
    throw new RangeError(`Invalid ${label} coordinate: (${x}, ${y})`);
  }
}

/**
 * Converts legacy world coordinates (Core at (320, 320)) into new logical coordinates (Core at (0, 0)).
 * Preserves floating-point precision for entity/player positions.
 */
export function legacyToNewCoord(
  oldX: number,
  oldY: number,
  coreX: number = LEGACY_CORE_X,
  coreY: number = LEGACY_CORE_Y
): Point2D {
  assertFiniteCoord(oldX, oldY, 'legacy');
  return {
    x: normalizeZero(oldX - coreX),
    y: normalizeZero(oldY - coreY),
  };
}

/**
 * Converts new logical coordinates (Core at (0, 0)) back into legacy world coordinates (Core at (320, 320)).
 * Preserves floating-point precision for entity/player positions.
 */
export function newToLegacyCoord(
  newX: number,
  newY: number,
  coreX: number = LEGACY_CORE_X,
  coreY: number = LEGACY_CORE_Y
): Point2D {
  assertFiniteCoord(newX, newY, 'world');
  return {
    x: normalizeZero(newX + coreX),
    y: normalizeZero(newY + coreY),
  };
}

/**
 * Converts legacy tile coordinates (floored integer tile indices) into new core-centered tile coordinates.
 */
export function legacyTileToNewTile(
  oldTx: number,
  oldTy: number,
  coreX: number = LEGACY_CORE_X,
  coreY: number = LEGACY_CORE_Y
): TileCoord2D {
  assertFiniteCoord(oldTx, oldTy, 'legacy tile');
  return {
    tx: normalizeZero(Math.floor(oldTx) - coreX),
    ty: normalizeZero(Math.floor(oldTy) - coreY),
  };
}

/**
 * Converts new core-centered tile coordinates (floored integer tile indices) into legacy tile coordinates.
 */
export function newTileToLegacyTile(
  newTx: number,
  newTy: number,
  coreX: number = LEGACY_CORE_X,
  coreY: number = LEGACY_CORE_Y
): TileCoord2D {
  assertFiniteCoord(newTx, newTy, 'world tile');
  return {
    tx: normalizeZero(Math.floor(newTx) + coreX),
    ty: normalizeZero(Math.floor(newTy) + coreY),
  };
}

/**
 * Checks whether a legacy coordinate lies strictly inside [0, width) x [0, height).
 */
export function isLegacyCoordInBounds(
  oldX: number,
  oldY: number,
  width: number = WORLD_WIDTH,
  height: number = WORLD_HEIGHT
): boolean {
  if (!Number.isFinite(oldX) || !Number.isFinite(oldY)) {
    return false;
  }
  const tx = Math.floor(oldX);
  const ty = Math.floor(oldY);
  return tx >= 0 && tx < width && ty >= 0 && ty < height;
}

/**
 * Checks whether a new core-centered coordinate corresponds to a valid tile inside the legacy bounds.
 */
export function isNewCoordInLegacyBounds(
  newX: number,
  newY: number,
  width: number = WORLD_WIDTH,
  height: number = WORLD_HEIGHT,
  coreX: number = LEGACY_CORE_X,
  coreY: number = LEGACY_CORE_Y
): boolean {
  if (!Number.isFinite(newX) || !Number.isFinite(newY)) {
    return false;
  }
  const old = newToLegacyCoord(newX, newY, coreX, coreY);
  return isLegacyCoordInBounds(old.x, old.y, width, height);
}

export class LegacyWorldAdapter {
  public readonly legacyWorld: LegacyWorldData;
  public readonly chunkWorld: ChunkWorld;
  public readonly coreX: number;
  public readonly coreY: number;
  private readonly migratedChunkKeys = new Set<string>();

  constructor(
    legacyWorld: LegacyWorldData,
    chunkWorld?: ChunkWorld,
    options: LegacyAdapterOptions = {}
  ) {
    const expectedCount = legacyWorld.width * legacyWorld.height;
    if (
      legacyWorld.width <= 0 ||
      legacyWorld.height <= 0 ||
      legacyWorld.tiles.length < expectedCount ||
      legacyWorld.baseFloors.length < expectedCount ||
      legacyWorld.explored.length < expectedCount
    ) {
      throw new RangeError('Invalid legacy WorldData dimensions or backing arrays.');
    }
    this.legacyWorld = legacyWorld;
    this.chunkWorld = chunkWorld ?? new ChunkWorld(legacyWorld.seed);
    this.coreX = options.coreX ?? LEGACY_CORE_X;
    this.coreY = options.coreY ?? LEGACY_CORE_Y;
  }

  public toNewCoord(oldX: number, oldY: number): Point2D {
    return legacyToNewCoord(oldX, oldY, this.coreX, this.coreY);
  }

  public toLegacyCoord(newX: number, newY: number): Point2D {
    return newToLegacyCoord(newX, newY, this.coreX, this.coreY);
  }

  public isInLegacyBounds(oldX: number, oldY: number): boolean {
    return isLegacyCoordInBounds(oldX, oldY, this.legacyWorld.width, this.legacyWorld.height);
  }

  public isNewCoordInLegacyBounds(newX: number, newY: number): boolean {
    return isNewCoordInLegacyBounds(
      newX,
      newY,
      this.legacyWorld.width,
      this.legacyWorld.height,
      this.coreX,
      this.coreY
    );
  }

  public getLegacyChunkRange(): {
    minCx: number;
    maxCx: number;
    minCy: number;
    maxCy: number;
  } {
    const minNew = legacyTileToNewTile(0, 0, this.coreX, this.coreY);
    const maxNew = legacyTileToNewTile(
      this.legacyWorld.width - 1,
      this.legacyWorld.height - 1,
      this.coreX,
      this.coreY
    );
    const minChunk = worldToChunkCoord(minNew.tx, minNew.ty);
    const maxChunk = worldToChunkCoord(maxNew.tx, maxNew.ty);
    return {
      minCx: minChunk.cx,
      maxCx: maxChunk.cx,
      minCy: minChunk.cy,
      maxCy: maxChunk.cy,
    };
  }

  public isChunkInLegacyRange(cx: number, cy: number): boolean {
    if (!Number.isFinite(cx) || !Number.isFinite(cy)) return false;
    const ncx = Math.floor(cx);
    const ncy = Math.floor(cy);
    const { tx: oldMinX, ty: oldMinY } = newTileToLegacyTile(
      ncx * CHUNK_SIZE,
      ncy * CHUNK_SIZE,
      this.coreX,
      this.coreY
    );
    const oldMaxX = oldMinX + CHUNK_SIZE - 1;
    const oldMaxY = oldMinY + CHUNK_SIZE - 1;
    return (
      oldMaxX >= 0 &&
      oldMinX < this.legacyWorld.width &&
      oldMaxY >= 0 &&
      oldMinY < this.legacyWorld.height
    );
  }

  public isChunkMigrated(cx: number, cy: number): boolean {
    return this.migratedChunkKeys.has(getChunkKey(cx, cy));
  }

  public getChunkMigrationState(cx: number, cy: number): ChunkMigrationState {
    if (!this.isChunkInLegacyRange(cx, cy)) {
      return ChunkMigrationState.OUT_OF_LEGACY_RANGE;
    }
    if (this.isChunkMigrated(cx, cy) && this.chunkWorld.isChunkGenerated(cx, cy)) {
      return ChunkMigrationState.MIGRATED;
    }
    if (this.chunkWorld.isChunkGenerated(cx, cy)) {
      return ChunkMigrationState.GENERATED_UNMIGRATED;
    }
    return ChunkMigrationState.UNINITIALIZED;
  }

  /**
   * Reads a tile directly from legacy WorldData without mutating it.
   * Returns undefined if the coordinate is outside legacy bounds.
   */
  public readLegacyTile(oldX: number, oldY: number): TileType | undefined {
    if (!this.isInLegacyBounds(oldX, oldY)) return undefined;
    const tx = Math.floor(oldX);
    const ty = Math.floor(oldY);
    return this.legacyWorld.tiles[ty * this.legacyWorld.width + tx] as TileType;
  }

  public readLegacyBaseFloor(oldX: number, oldY: number): TileType | undefined {
    if (!this.isInLegacyBounds(oldX, oldY)) return undefined;
    const tx = Math.floor(oldX);
    const ty = Math.floor(oldY);
    return this.legacyWorld.baseFloors[ty * this.legacyWorld.width + tx] as TileType;
  }

  public readLegacyExplored(oldX: number, oldY: number): number | undefined {
    if (!this.isInLegacyBounds(oldX, oldY)) return undefined;
    const tx = Math.floor(oldX);
    const ty = Math.floor(oldY);
    return this.legacyWorld.explored[ty * this.legacyWorld.width + tx];
  }

  /**
   * Migrates a single 32x32 chunk from the immutable legacy WorldData into ChunkWorld.
   * Idempotent: running this multiple times yields the exact same ChunkData without mutating legacyWorld.
   */
  public migrateChunk(cx: number, cy: number): { chunk: ChunkData | null; copiedTiles: number } {
    if (!Number.isFinite(cx) || !Number.isFinite(cy)) {
      throw new RangeError(`Invalid chunk coordinates: (${cx}, ${cy})`);
    }
    const ncx = normalizeZero(Math.floor(cx));
    const ncy = normalizeZero(Math.floor(cy));

    const { tx: chunkOldMinX, ty: chunkOldMinY } = newTileToLegacyTile(
      ncx * CHUNK_SIZE,
      ncy * CHUNK_SIZE,
      this.coreX,
      this.coreY
    );

    const startLx = Math.max(0, -chunkOldMinX);
    const endLx = Math.min(CHUNK_SIZE - 1, this.legacyWorld.width - 1 - chunkOldMinX);
    const startLy = Math.max(0, -chunkOldMinY);
    const endLy = Math.min(CHUNK_SIZE - 1, this.legacyWorld.height - 1 - chunkOldMinY);

    if (startLx > endLx || startLy > endLy) {
      return { chunk: null, copiedTiles: 0 };
    }

    const chunk = this.chunkWorld.getOrCreateChunk(ncx, ncy);
    const { width, tiles, baseFloors, explored } = this.legacyWorld;
    let copiedTiles = 0;

    for (let ly = startLy; ly <= endLy; ly++) {
      const oldY = chunkOldMinY + ly;
      const legacyRowOffset = oldY * width;
      const chunkRowOffset = ly * CHUNK_SIZE;
      for (let lx = startLx; lx <= endLx; lx++) {
        const oldX = chunkOldMinX + lx;
        const legacyIdx = legacyRowOffset + oldX;
        const localIdx = chunkRowOffset + lx;
        chunk.tiles[localIdx] = tiles[legacyIdx];
        chunk.baseFloors[localIdx] = baseFloors[legacyIdx];
        chunk.explored[localIdx] = explored[legacyIdx];
        copiedTiles++;
      }
    }

    chunk.generated = true;
    chunk.dirty = false;
    this.migratedChunkKeys.add(chunk.key);

    return { chunk, copiedTiles };
  }

  /**
   * Migrates the entire legacy WorldData into ChunkWorld without mutating legacyWorld.
   * Idempotent across repeated calls.
   */
  public migrateAll(): MigrationSummary {
    const { minCx, maxCx, minCy, maxCy } = this.getLegacyChunkRange();
    let migratedChunks = 0;
    let migratedTiles = 0;

    for (let cy = minCy; cy <= maxCy; cy++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        const result = this.migrateChunk(cx, cy);
        if (result.chunk) {
          migratedChunks++;
          migratedTiles += result.copiedTiles;
        }
      }
    }

    return {
      migratedChunks,
      migratedTiles,
      width: this.legacyWorld.width,
      height: this.legacyWorld.height,
    };
  }

  /**
   * Verifies every tile in legacyWorld against ChunkWorld (tiles, baseFloors, explored).
   */
  public verifyMigration(): MigrationVerificationResult {
    const { width, height, tiles, baseFloors, explored } = this.legacyWorld;
    const expectedTiles = width * height;
    let checkedTiles = 0;
    let tileMismatches = 0;
    let baseFloorMismatches = 0;
    let exploredMismatches = 0;
    let firstMismatch: MigrationMismatch | undefined;

    const unmigratedChunkSet = new Set<string>();

    for (let oldY = 0; oldY < height; oldY++) {
      const legacyRowOffset = oldY * width;
      const newY = normalizeZero(oldY - this.coreY);
      for (let oldX = 0; oldX < width; oldX++) {
        const legacyIdx = legacyRowOffset + oldX;
        const newX = normalizeZero(oldX - this.coreX);
        const { cx, cy, index } = worldToChunkCoord(newX, newY);
        const chunk = this.chunkWorld.getChunk(cx, cy);

        if (!chunk || !this.isChunkMigrated(cx, cy)) {
          unmigratedChunkSet.add(getChunkKey(cx, cy));
          const expTile = tiles[legacyIdx];
          if (!firstMismatch) {
            firstMismatch = {
              oldX,
              oldY,
              newX,
              newY,
              field: 'tiles',
              expected: expTile,
              actual: -1,
            };
          }
          tileMismatches++;
          baseFloorMismatches++;
          exploredMismatches++;
          checkedTiles++;
          continue;
        }

        const expTile = tiles[legacyIdx];
        const actTile = chunk.tiles[index];
        if (actTile !== expTile) {
          tileMismatches++;
          if (!firstMismatch) {
            firstMismatch = {
              oldX,
              oldY,
              newX,
              newY,
              field: 'tiles',
              expected: expTile,
              actual: actTile,
            };
          }
        }

        const expFloor = baseFloors[legacyIdx];
        const actFloor = chunk.baseFloors[index];
        if (actFloor !== expFloor) {
          baseFloorMismatches++;
          if (!firstMismatch) {
            firstMismatch = {
              oldX,
              oldY,
              newX,
              newY,
              field: 'baseFloors',
              expected: expFloor,
              actual: actFloor,
            };
          }
        }

        const expExplored = explored[legacyIdx];
        const actExplored = chunk.explored[index];
        if (actExplored !== expExplored) {
          exploredMismatches++;
          if (!firstMismatch) {
            firstMismatch = {
              oldX,
              oldY,
              newX,
              newY,
              field: 'explored',
              expected: expExplored,
              actual: actExplored,
            };
          }
        }

        checkedTiles++;
      }
    }

    const unmigratedChunks = unmigratedChunkSet.size;
    return {
      ok:
        checkedTiles === expectedTiles &&
        tileMismatches === 0 &&
        baseFloorMismatches === 0 &&
        exploredMismatches === 0 &&
        unmigratedChunks === 0,
      checkedTiles,
      expectedTiles,
      tileMismatches,
      baseFloorMismatches,
      exploredMismatches,
      unmigratedChunks,
      firstMismatch,
    };
  }

  /**
   * Reads a tile using legacy coordinates.
   * Returns undefined when outside legacy bounds.
   * Reads from ChunkWorld if that chunk has been migrated; otherwise reads safely from legacyWorld.
   */
  public getTileByLegacyCoord(oldX: number, oldY: number): TileType | undefined {
    if (!this.isInLegacyBounds(oldX, oldY)) return undefined;
    const { tx, ty } = legacyTileToNewTile(oldX, oldY, this.coreX, this.coreY);
    const { cx, cy } = worldToChunkCoord(tx, ty);
    if (this.isChunkMigrated(cx, cy)) {
      return this.chunkWorld.getTile(tx, ty);
    }
    return this.readLegacyTile(oldX, oldY);
  }

  public getBaseFloorByLegacyCoord(oldX: number, oldY: number): TileType | undefined {
    if (!this.isInLegacyBounds(oldX, oldY)) return undefined;
    const { tx, ty } = legacyTileToNewTile(oldX, oldY, this.coreX, this.coreY);
    const { cx, cy } = worldToChunkCoord(tx, ty);
    if (this.isChunkMigrated(cx, cy)) {
      return this.chunkWorld.getBaseFloor(tx, ty);
    }
    return this.readLegacyBaseFloor(oldX, oldY);
  }

  public getExploredByLegacyCoord(oldX: number, oldY: number): number | undefined {
    if (!this.isInLegacyBounds(oldX, oldY)) return undefined;
    const { tx, ty } = legacyTileToNewTile(oldX, oldY, this.coreX, this.coreY);
    const { cx, cy } = worldToChunkCoord(tx, ty);
    if (this.isChunkMigrated(cx, cy)) {
      return this.chunkWorld.getExplored(tx, ty);
    }
    return this.readLegacyExplored(oldX, oldY);
  }

  /**
   * Writes a tile into ChunkWorld using legacy coordinates without modifying legacyWorld.
   * Automatically migrates the enclosing chunk first if unmigrated so sibling tiles are preserved.
   * Returns false if outside legacy bounds.
   */
  public setTileByLegacyCoord(oldX: number, oldY: number, tile: TileType): boolean {
    if (!this.isInLegacyBounds(oldX, oldY)) return false;
    const { tx, ty } = legacyTileToNewTile(oldX, oldY, this.coreX, this.coreY);
    const { cx, cy } = worldToChunkCoord(tx, ty);
    if (!this.isChunkMigrated(cx, cy)) {
      this.migrateChunk(cx, cy);
    }
    this.chunkWorld.setTile(tx, ty, tile);
    return true;
  }

  public setBaseFloorByLegacyCoord(oldX: number, oldY: number, floor: TileType): boolean {
    if (!this.isInLegacyBounds(oldX, oldY)) return false;
    const { tx, ty } = legacyTileToNewTile(oldX, oldY, this.coreX, this.coreY);
    const { cx, cy } = worldToChunkCoord(tx, ty);
    if (!this.isChunkMigrated(cx, cy)) {
      this.migrateChunk(cx, cy);
    }
    this.chunkWorld.setBaseFloor(tx, ty, floor);
    return true;
  }

  public setExploredByLegacyCoord(oldX: number, oldY: number, explored: boolean | number): boolean {
    if (!this.isInLegacyBounds(oldX, oldY)) return false;
    const { tx, ty } = legacyTileToNewTile(oldX, oldY, this.coreX, this.coreY);
    const { cx, cy } = worldToChunkCoord(tx, ty);
    if (!this.isChunkMigrated(cx, cy)) {
      this.migrateChunk(cx, cy);
    }
    this.chunkWorld.setExplored(tx, ty, explored);
    return true;
  }

  /**
   * Reads a tile using new core-centered coordinates.
   * Returns undefined if outside legacy bounds and the target chunk has not been generated/migrated.
   */
  public getTileByNewCoord(newX: number, newY: number): TileType | undefined {
    assertFiniteCoord(newX, newY, 'world');
    const tx = normalizeZero(Math.floor(newX));
    const ty = normalizeZero(Math.floor(newY));
    const { cx, cy } = worldToChunkCoord(tx, ty);
    if (this.isChunkInLegacyRange(cx, cy)) {
      const old = newToLegacyCoord(tx, ty, this.coreX, this.coreY);
      if (!this.isInLegacyBounds(old.x, old.y)) {
        return undefined;
      }
      if (!this.isChunkMigrated(cx, cy)) {
        return this.readLegacyTile(old.x, old.y);
      }
      return this.chunkWorld.getTile(tx, ty);
    }
    if (this.chunkWorld.isChunkGenerated(cx, cy)) {
      return this.chunkWorld.getTile(tx, ty);
    }
    return undefined;
  }
}

export function migrateLegacyWorldToChunks(
  legacyWorld: LegacyWorldData,
  chunkWorld?: ChunkWorld,
  options: LegacyAdapterOptions = {}
): { adapter: LegacyWorldAdapter; summary: MigrationSummary; verification: MigrationVerificationResult } {
  const adapter = new LegacyWorldAdapter(legacyWorld, chunkWorld, options);
  const summary = adapter.migrateAll();
  const verification = adapter.verifyMigration();
  return { adapter, summary, verification };
}
