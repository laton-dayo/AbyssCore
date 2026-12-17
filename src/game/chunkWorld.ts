import { TileType } from './types';

export const CHUNK_SIZE = 32;
export const CHUNK_TILE_COUNT = CHUNK_SIZE * CHUNK_SIZE;
export const CHUNK_RAW_BYTES = CHUNK_TILE_COUNT * 3; // tiles + baseFloors + explored (Uint8Array)

export interface ChunkCoord {
  cx: number;
  cy: number;
}

export interface WorldToChunkResult {
  cx: number;
  cy: number;
  lx: number;
  ly: number;
  index: number;
}

export interface ChunkData {
  cx: number;
  cy: number;
  key: string;
  seed: number;
  tiles: Uint8Array;
  baseFloors: Uint8Array;
  explored: Uint8Array;
  generated: boolean;
  dirty: boolean;
  unloaded?: boolean;
}

export interface ChunkGenerationContext {
  worldSeed: number;
  chunkSeed: number;
  cx: number;
  cy: number;
  size: number;
  tiles: Uint8Array;
  baseFloors: Uint8Array;
  explored: Uint8Array;
  rng: () => number;
}

export type ChunkGenerator = (context: ChunkGenerationContext) => void;

export interface ChunkWorldOptions {
  defaultTile?: TileType;
  defaultFloor?: TileType;
  generator?: ChunkGenerator;
}

export interface RestoreChunkInput {
  cx: number;
  cy: number;
  chunkKey?: string;
  tiles: Uint8Array;
  baseFloors: Uint8Array;
  explored: Uint8Array;
  generated?: boolean;
  revision?: number;
}

function normalizeZero(n: number): number {
  return n === 0 ? 0 : n;
}

function normalizeChunkCoordComponent(c: number): number {
  if (!Number.isFinite(c)) {
    throw new RangeError(`Invalid chunk coordinate: ${c}`);
  }
  return normalizeZero(Math.floor(c));
}

export function getChunkKey(cx: number, cy: number): string {
  const ncx = normalizeChunkCoordComponent(cx);
  const ncy = normalizeChunkCoordComponent(cy);
  return `${ncx},${ncy}`;
}

export function worldToChunkCoord(tx: number, ty: number): WorldToChunkResult {
  if (!Number.isFinite(tx) || !Number.isFinite(ty)) {
    throw new RangeError(`Invalid world coordinate: (${tx}, ${ty})`);
  }
  const wtx = Math.floor(tx);
  const wty = Math.floor(ty);
  const cx = normalizeZero(Math.floor(wtx / CHUNK_SIZE));
  const cy = normalizeZero(Math.floor(wty / CHUNK_SIZE));
  const lx = normalizeZero(wtx - cx * CHUNK_SIZE);
  const ly = normalizeZero(wty - cy * CHUNK_SIZE);
  const index = ly * CHUNK_SIZE + lx;
  return { cx, cy, lx, ly, index };
}

export function chunkLocalToWorldCoord(
  cx: number,
  cy: number,
  lx: number,
  ly: number
): { tx: number; ty: number } {
  const ncx = normalizeChunkCoordComponent(cx);
  const ncy = normalizeChunkCoordComponent(cy);
  const nlx = normalizeZero(Math.floor(lx));
  const nly = normalizeZero(Math.floor(ly));
  if (nlx < 0 || nlx >= CHUNK_SIZE || nly < 0 || nly >= CHUNK_SIZE) {
    throw new RangeError(`Local tile coordinate out of range [0, ${CHUNK_SIZE - 1}]: (${lx}, ${ly})`);
  }
  return {
    tx: normalizeZero(ncx * CHUNK_SIZE + nlx),
    ty: normalizeZero(ncy * CHUNK_SIZE + nly),
  };
}

// Deterministic 32-bit chunk seed derived purely from worldSeed and integer chunk coords
export function deriveChunkSeed(worldSeed: number, cx: number, cy: number): number {
  const ncx = normalizeChunkCoordComponent(cx) | 0;
  const ncy = normalizeChunkCoordComponent(cy) | 0;
  let h = (worldSeed >>> 0) ^ 0x9e3779b9;
  h = Math.imul(h ^ ncx, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h = Math.imul(h ^ ncy, 0x27d4eb2f);
  h ^= h >>> 16;
  return h >>> 0;
}

// Deterministic Mulberry32 PRNG (independent of Math.random())
export function createDeterministicRng(seed: number): () => number {
  let a = seed >>> 0;
  return function rand(): number {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class ChunkWorld {
  public readonly seed: number;
  private readonly defaultTile: TileType;
  private readonly defaultFloor: TileType;
  private generator?: ChunkGenerator;
  private readonly chunks = new Map<string, ChunkData>();
  private readonly chunkRevisions = new Map<string, number>();
  private membershipEpoch = 0;

  constructor(seed: number, options: ChunkWorldOptions = {}) {
    this.seed = Number.isFinite(seed) ? seed >>> 0 : 0;
    this.defaultTile = options.defaultTile ?? TileType.DIRT_FLOOR;
    this.defaultFloor = options.defaultFloor ?? TileType.DIRT_FLOOR;
    this.generator = options.generator;
  }

  public getMembershipEpoch(): number {
    return this.membershipEpoch;
  }

  public hasGenerator(): boolean {
    return typeof this.generator === 'function';
  }

  public setGenerator(generator?: ChunkGenerator): void {
    this.generator = generator;
  }

  private bumpChunkRevision(key: string): number {
    const next = (this.chunkRevisions.get(key) ?? 0) + 1;
    this.chunkRevisions.set(key, next);
    return next;
  }

  public getChunkRevision(cx: number, cy: number): number {
    return this.chunkRevisions.get(getChunkKey(cx, cy)) ?? 0;
  }

  public hasChunk(cx: number, cy: number): boolean {
    return this.chunks.has(getChunkKey(cx, cy));
  }

  public isChunkGenerated(cx: number, cy: number): boolean {
    const chunk = this.getChunk(cx, cy);
    return Boolean(chunk?.generated);
  }

  public getChunk(cx: number, cy: number): ChunkData | undefined {
    return this.chunks.get(getChunkKey(cx, cy));
  }

  public restoreChunk(input: RestoreChunkInput): ChunkData {
    if (!Number.isSafeInteger(input.cx) || !Number.isSafeInteger(input.cy)) {
      throw new RangeError(`Invalid restored chunk coordinates: (${input.cx}, ${input.cy})`);
    }
    const ncx = normalizeZero(input.cx);
    const ncy = normalizeZero(input.cy);
    const key = getChunkKey(ncx, ncy);
    if (input.chunkKey !== undefined && input.chunkKey !== key) {
      throw new Error(`Chunk key mismatch: expected "${key}", got "${input.chunkKey}"`);
    }
    if (input.generated !== undefined && input.generated !== true) {
      throw new Error(`Restored chunk "${key}" is not marked as generated`);
    }
    if (!(input.tiles instanceof Uint8Array) || input.tiles.length !== CHUNK_TILE_COUNT) {
      throw new RangeError(
        `Invalid tiles buffer length for chunk "${key}": expected ${CHUNK_TILE_COUNT}, got ${
          input.tiles instanceof Uint8Array ? input.tiles.length : typeof input.tiles
        }`
      );
    }
    if (!(input.baseFloors instanceof Uint8Array) || input.baseFloors.length !== CHUNK_TILE_COUNT) {
      throw new RangeError(
        `Invalid baseFloors buffer length for chunk "${key}": expected ${CHUNK_TILE_COUNT}, got ${
          input.baseFloors instanceof Uint8Array ? input.baseFloors.length : typeof input.baseFloors
        }`
      );
    }
    if (!(input.explored instanceof Uint8Array) || input.explored.length !== CHUNK_TILE_COUNT) {
      throw new RangeError(
        `Invalid explored buffer length for chunk "${key}": expected ${CHUNK_TILE_COUNT}, got ${
          input.explored instanceof Uint8Array ? input.explored.length : typeof input.explored
        }`
      );
    }

    const chunk: ChunkData = {
      cx: ncx,
      cy: ncy,
      key,
      seed: deriveChunkSeed(this.seed, ncx, ncy),
      tiles: new Uint8Array(input.tiles),
      baseFloors: new Uint8Array(input.baseFloors),
      explored: new Uint8Array(input.explored),
      generated: true,
      dirty: false,
      unloaded: false,
    };

    this.chunks.set(key, chunk);
    this.membershipEpoch++;
    if (typeof input.revision === 'number' && Number.isFinite(input.revision) && input.revision >= 0) {
      this.chunkRevisions.set(key, Math.floor(input.revision));
    } else if (!this.chunkRevisions.has(key)) {
      this.chunkRevisions.set(key, 0);
    }
    return chunk;
  }

  public createChunk(cx: number, cy: number): ChunkData {
    const ncx = normalizeChunkCoordComponent(cx);
    const ncy = normalizeChunkCoordComponent(cy);
    const key = getChunkKey(ncx, ncy);
    const existing = this.chunks.get(key);
    if (existing) {
      return existing;
    }

    const chunkSeed = deriveChunkSeed(this.seed, ncx, ncy);
    const tiles = new Uint8Array(CHUNK_TILE_COUNT);
    const baseFloors = new Uint8Array(CHUNK_TILE_COUNT);
    const explored = new Uint8Array(CHUNK_TILE_COUNT);

    tiles.fill(this.defaultTile);
    baseFloors.fill(this.defaultFloor);

    if (this.generator) {
      this.generator({
        worldSeed: this.seed,
        chunkSeed,
        cx: ncx,
        cy: ncy,
        size: CHUNK_SIZE,
        tiles,
        baseFloors,
        explored,
        rng: createDeterministicRng(chunkSeed),
      });
    }

    const chunk: ChunkData = {
      cx: ncx,
      cy: ncy,
      key,
      seed: chunkSeed,
      tiles,
      baseFloors,
      explored,
      generated: true,
      dirty: false,
      unloaded: false,
    };

    this.chunks.set(key, chunk);
    this.membershipEpoch++;
    if (!this.chunkRevisions.has(key)) {
      this.chunkRevisions.set(key, 0);
    }
    return chunk;
  }

  public getOrCreateChunk(cx: number, cy: number): ChunkData {
    return this.getChunk(cx, cy) ?? this.createChunk(cx, cy);
  }

  /**
   * Generates chunk (cx, cy) only when it does not already exist (never overwrites
   * previously generated or restoreChunk()-restored chunks).
   */
  public generateChunkIfMissing(
    cx: number,
    cy: number
  ): { chunk: ChunkData; created: boolean } {
    const ncx = normalizeChunkCoordComponent(cx);
    const ncy = normalizeChunkCoordComponent(cy);
    const existing = this.getChunk(ncx, ncy);
    if (existing) {
      return { chunk: existing, created: false };
    }
    return { chunk: this.createChunk(ncx, ncy), created: true };
  }

  public getTile(tx: number, ty: number): TileType {
    const { cx, cy, index } = worldToChunkCoord(tx, ty);
    const chunk = this.getOrCreateChunk(cx, cy);
    return chunk.tiles[index] as TileType;
  }

  public setTile(tx: number, ty: number, tile: TileType): void {
    const { cx, cy, index } = worldToChunkCoord(tx, ty);
    const chunk = this.getOrCreateChunk(cx, cy);
    chunk.tiles[index] = tile;
    chunk.dirty = true;
    this.bumpChunkRevision(chunk.key);
  }

  public getBaseFloor(tx: number, ty: number): TileType {
    const { cx, cy, index } = worldToChunkCoord(tx, ty);
    const chunk = this.getOrCreateChunk(cx, cy);
    return chunk.baseFloors[index] as TileType;
  }

  public setBaseFloor(tx: number, ty: number, floor: TileType): void {
    const { cx, cy, index } = worldToChunkCoord(tx, ty);
    const chunk = this.getOrCreateChunk(cx, cy);
    chunk.baseFloors[index] = floor;
    chunk.dirty = true;
    this.bumpChunkRevision(chunk.key);
  }

  public getExplored(tx: number, ty: number): number {
    const { cx, cy, index } = worldToChunkCoord(tx, ty);
    const chunk = this.getChunk(cx, cy);
    return chunk ? chunk.explored[index] : 0;
  }

  public isExplored(tx: number, ty: number): boolean {
    return this.getExplored(tx, ty) !== 0;
  }

  public setExplored(tx: number, ty: number, explored: boolean | number): void {
    const { cx, cy, index } = worldToChunkCoord(tx, ty);
    const chunk = this.getOrCreateChunk(cx, cy);
    const val = explored ? 1 : 0;
    chunk.explored[index] = val;
    chunk.dirty = true;
    this.bumpChunkRevision(chunk.key);
  }

  public isChunkDirty(cx: number, cy: number): boolean {
    return Boolean(this.getChunk(cx, cy)?.dirty);
  }

  public markChunkDirty(cx: number, cy: number): void {
    const chunk = this.getChunk(cx, cy);
    if (chunk) {
      chunk.dirty = true;
      this.bumpChunkRevision(chunk.key);
    }
  }

  public clearChunkDirty(cx: number, cy: number): void {
    const chunk = this.getChunk(cx, cy);
    if (chunk) {
      chunk.dirty = false;
    }
  }

  public getDirtyChunks(): ChunkData[] {
    const dirty: ChunkData[] = [];
    for (const chunk of this.chunks.values()) {
      if (chunk.dirty) {
        dirty.push(chunk);
      }
    }
    return dirty;
  }

  /**
   * Evicts a chunk from active ChunkWorld memory while keeping its monotonic revision record.
   * Marks the evicted ChunkData instance as unloaded so any stale cache pointers fail safely.
   */
  public unloadChunk(cx: number, cy: number): boolean {
    const key = getChunkKey(cx, cy);
    const existing = this.chunks.get(key);
    if (!existing) {
      return false;
    }
    existing.unloaded = true;
    this.chunks.delete(key);
    this.membershipEpoch++;
    return true;
  }

  public getLoadedChunkCount(): number {
    return this.chunks.size;
  }

  public getEstimatedMemoryBytes(): number {
    return this.chunks.size * CHUNK_RAW_BYTES;
  }

  public getAllChunks(): ChunkData[] {
    return Array.from(this.chunks.values());
  }
}
