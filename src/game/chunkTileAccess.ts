import { CHUNK_SIZE, ChunkData, ChunkWorld, worldToChunkCoord } from './chunkWorld';
import {
  LEGACY_CORE_X,
  LEGACY_CORE_Y,
  isNewCoordInLegacyBounds,
} from './legacyWorldAdapter';
import { TileType } from './types';
import { WORLD_HEIGHT, WORLD_WIDTH } from './worldGen';

export interface ChunkTileAccessOptions {
  coreX?: number;
  coreY?: number;
  legacyWidth?: number;
  legacyHeight?: number;
  restrictToLegacyBounds?: boolean;
  allowCreateChunkOnWrite?: boolean;
}

export interface TileCoordAddress {
  tx: number;
  ty: number;
  cx: number;
  cy: number;
  lx: number;
  ly: number;
  index: number;
  inLegacyBounds: boolean;
}

export type TileAccessFailureReason =
  | 'OUT_OF_BOUNDS'
  | 'CHUNK_NOT_GENERATED'
  | 'INVALID_VALUE';

export interface TileReadResult<T extends number> {
  ok: boolean;
  value: T | undefined;
  chunkExists: boolean;
  chunkGenerated: boolean;
  dirty: boolean;
  inLegacyBounds: boolean;
  cx: number;
  cy: number;
  lx: number;
  ly: number;
  reason?: 'OUT_OF_BOUNDS' | 'CHUNK_NOT_GENERATED';
}

export interface TileWriteResult {
  ok: boolean;
  cx: number;
  cy: number;
  lx: number;
  ly: number;
  createdChunk: boolean;
  dirty: boolean;
  reason?: TileAccessFailureReason;
}

export interface TileWriteOptions {
  createIfMissing?: boolean;
}

function normalizeZero(n: number): number {
  return n === 0 ? 0 : n;
}

function assertIntegerTileCoord(x: number, y: number): void {
  if (!Number.isSafeInteger(x) || !Number.isSafeInteger(y)) {
    throw new RangeError(
      `Tile coordinates must be safe integers; received (${x}, ${y}).`
    );
  }
}

function assertIntegerChunkCoord(cx: number, cy: number): void {
  if (!Number.isSafeInteger(cx) || !Number.isSafeInteger(cy)) {
    throw new RangeError(
      `Chunk coordinates must be safe integers; received (${cx}, ${cy}).`
    );
  }
}

function isValidUint8TileValue(value: number): boolean {
  return Number.isInteger(value) && value >= 0 && value <= 255;
}

export class ChunkTileAccess {
  public readonly chunkWorld: ChunkWorld;
  public readonly coreX: number;
  public readonly coreY: number;
  public readonly legacyWidth: number;
  public readonly legacyHeight: number;
  public readonly restrictToLegacyBounds: boolean;
  public readonly allowCreateChunkOnWrite: boolean;

  constructor(chunkWorld: ChunkWorld, options: ChunkTileAccessOptions = {}) {
    this.chunkWorld = chunkWorld;
    this.coreX = options.coreX ?? LEGACY_CORE_X;
    this.coreY = options.coreY ?? LEGACY_CORE_Y;
    this.legacyWidth = options.legacyWidth ?? WORLD_WIDTH;
    this.legacyHeight = options.legacyHeight ?? WORLD_HEIGHT;
    this.restrictToLegacyBounds = options.restrictToLegacyBounds ?? false;
    this.allowCreateChunkOnWrite = options.allowCreateChunkOnWrite ?? false;
  }

  public isInLegacyBounds(x: number, y: number): boolean {
    if (!Number.isSafeInteger(x) || !Number.isSafeInteger(y)) {
      return false;
    }
    return isNewCoordInLegacyBounds(
      normalizeZero(x),
      normalizeZero(y),
      this.legacyWidth,
      this.legacyHeight,
      this.coreX,
      this.coreY
    );
  }

  public resolveCoord(x: number, y: number): TileCoordAddress {
    assertIntegerTileCoord(x, y);
    const tx = normalizeZero(x);
    const ty = normalizeZero(y);
    // Uses Math.floor() inside worldToChunkCoord so negative coordinates map accurately.
    const { cx, cy, lx, ly, index } = worldToChunkCoord(tx, ty);
    return {
      tx,
      ty,
      cx,
      cy,
      lx,
      ly,
      index,
      inLegacyBounds: this.isInLegacyBounds(tx, ty),
    };
  }

  public getChunk(cx: number, cy: number): ChunkData | undefined {
    assertIntegerChunkCoord(cx, cy);
    return this.chunkWorld.getChunk(normalizeZero(cx), normalizeZero(cy));
  }

  public getChunkAt(x: number, y: number): ChunkData | undefined {
    const { cx, cy } = this.resolveCoord(x, y);
    return this.chunkWorld.getChunk(cx, cy);
  }

  public hasChunk(cx: number, cy: number): boolean {
    assertIntegerChunkCoord(cx, cy);
    return this.chunkWorld.hasChunk(normalizeZero(cx), normalizeZero(cy));
  }

  public hasChunkAt(x: number, y: number): boolean {
    const { cx, cy } = this.resolveCoord(x, y);
    return this.chunkWorld.hasChunk(cx, cy);
  }

  public isChunkGenerated(cx: number, cy: number): boolean {
    assertIntegerChunkCoord(cx, cy);
    return this.chunkWorld.isChunkGenerated(normalizeZero(cx), normalizeZero(cy));
  }

  public isChunkGeneratedAt(x: number, y: number): boolean {
    const { cx, cy } = this.resolveCoord(x, y);
    return this.chunkWorld.isChunkGenerated(cx, cy);
  }

  public isChunkUngenerated(cx: number, cy: number): boolean {
    return !this.isChunkGenerated(cx, cy);
  }

  public isChunkUngeneratedAt(x: number, y: number): boolean {
    return !this.isChunkGeneratedAt(x, y);
  }

  public ensureChunk(cx: number, cy: number): ChunkData {
    assertIntegerChunkCoord(cx, cy);
    return this.chunkWorld.getOrCreateChunk(normalizeZero(cx), normalizeZero(cy));
  }

  public ensureChunkAt(x: number, y: number): ChunkData {
    const { cx, cy } = this.resolveCoord(x, y);
    return this.chunkWorld.getOrCreateChunk(cx, cy);
  }

  public isChunkDirty(cx: number, cy: number): boolean {
    assertIntegerChunkCoord(cx, cy);
    return this.chunkWorld.isChunkDirty(normalizeZero(cx), normalizeZero(cy));
  }

  public isChunkDirtyAt(x: number, y: number): boolean {
    const { cx, cy } = this.resolveCoord(x, y);
    return this.chunkWorld.isChunkDirty(cx, cy);
  }

  public markChunkDirty(cx: number, cy: number): boolean {
    assertIntegerChunkCoord(cx, cy);
    const ncx = normalizeZero(cx);
    const ncy = normalizeZero(cy);
    if (!this.chunkWorld.hasChunk(ncx, ncy)) return false;
    this.chunkWorld.markChunkDirty(ncx, ncy);
    return true;
  }

  public markChunkDirtyAt(x: number, y: number): boolean {
    const { cx, cy } = this.resolveCoord(x, y);
    return this.markChunkDirty(cx, cy);
  }

  public clearChunkDirty(cx: number, cy: number): boolean {
    assertIntegerChunkCoord(cx, cy);
    const ncx = normalizeZero(cx);
    const ncy = normalizeZero(cy);
    if (!this.chunkWorld.hasChunk(ncx, ncy)) return false;
    this.chunkWorld.clearChunkDirty(ncx, ncy);
    return true;
  }

  public clearChunkDirtyAt(x: number, y: number): boolean {
    const { cx, cy } = this.resolveCoord(x, y);
    return this.clearChunkDirty(cx, cy);
  }

  public readTile(x: number, y: number): TileReadResult<TileType> {
    const addr = this.resolveCoord(x, y);
    if (this.restrictToLegacyBounds && !addr.inLegacyBounds) {
      return {
        ok: false,
        value: undefined,
        chunkExists: false,
        chunkGenerated: false,
        dirty: false,
        inLegacyBounds: false,
        cx: addr.cx,
        cy: addr.cy,
        lx: addr.lx,
        ly: addr.ly,
        reason: 'OUT_OF_BOUNDS',
      };
    }
    const chunk = this.chunkWorld.getChunk(addr.cx, addr.cy);
    if (!chunk || !chunk.generated) {
      return {
        ok: false,
        value: undefined,
        chunkExists: Boolean(chunk),
        chunkGenerated: Boolean(chunk?.generated),
        dirty: Boolean(chunk?.dirty),
        inLegacyBounds: addr.inLegacyBounds,
        cx: addr.cx,
        cy: addr.cy,
        lx: addr.lx,
        ly: addr.ly,
        reason: 'CHUNK_NOT_GENERATED',
      };
    }
    return {
      ok: true,
      value: chunk.tiles[addr.index] as TileType,
      chunkExists: true,
      chunkGenerated: true,
      dirty: chunk.dirty,
      inLegacyBounds: addr.inLegacyBounds,
      cx: addr.cx,
      cy: addr.cy,
      lx: addr.lx,
      ly: addr.ly,
    };
  }

  public readBaseFloor(x: number, y: number): TileReadResult<TileType> {
    const addr = this.resolveCoord(x, y);
    if (this.restrictToLegacyBounds && !addr.inLegacyBounds) {
      return {
        ok: false,
        value: undefined,
        chunkExists: false,
        chunkGenerated: false,
        dirty: false,
        inLegacyBounds: false,
        cx: addr.cx,
        cy: addr.cy,
        lx: addr.lx,
        ly: addr.ly,
        reason: 'OUT_OF_BOUNDS',
      };
    }
    const chunk = this.chunkWorld.getChunk(addr.cx, addr.cy);
    if (!chunk || !chunk.generated) {
      return {
        ok: false,
        value: undefined,
        chunkExists: Boolean(chunk),
        chunkGenerated: Boolean(chunk?.generated),
        dirty: Boolean(chunk?.dirty),
        inLegacyBounds: addr.inLegacyBounds,
        cx: addr.cx,
        cy: addr.cy,
        lx: addr.lx,
        ly: addr.ly,
        reason: 'CHUNK_NOT_GENERATED',
      };
    }
    return {
      ok: true,
      value: chunk.baseFloors[addr.index] as TileType,
      chunkExists: true,
      chunkGenerated: true,
      dirty: chunk.dirty,
      inLegacyBounds: addr.inLegacyBounds,
      cx: addr.cx,
      cy: addr.cy,
      lx: addr.lx,
      ly: addr.ly,
    };
  }

  public readExplored(x: number, y: number): TileReadResult<number> {
    const addr = this.resolveCoord(x, y);
    if (this.restrictToLegacyBounds && !addr.inLegacyBounds) {
      return {
        ok: false,
        value: undefined,
        chunkExists: false,
        chunkGenerated: false,
        dirty: false,
        inLegacyBounds: false,
        cx: addr.cx,
        cy: addr.cy,
        lx: addr.lx,
        ly: addr.ly,
        reason: 'OUT_OF_BOUNDS',
      };
    }
    const chunk = this.chunkWorld.getChunk(addr.cx, addr.cy);
    if (!chunk || !chunk.generated) {
      return {
        ok: false,
        value: undefined,
        chunkExists: Boolean(chunk),
        chunkGenerated: Boolean(chunk?.generated),
        dirty: Boolean(chunk?.dirty),
        inLegacyBounds: addr.inLegacyBounds,
        cx: addr.cx,
        cy: addr.cy,
        lx: addr.lx,
        ly: addr.ly,
        reason: 'CHUNK_NOT_GENERATED',
      };
    }
    return {
      ok: true,
      value: chunk.explored[addr.index],
      chunkExists: true,
      chunkGenerated: true,
      dirty: chunk.dirty,
      inLegacyBounds: addr.inLegacyBounds,
      cx: addr.cx,
      cy: addr.cy,
      lx: addr.lx,
      ly: addr.ly,
    };
  }

  /**
   * Non-allocating tile read: returns undefined when the target chunk does not exist
   * (or is out of bounds when restrictToLegacyBounds=true).
   * Distinguishes ungenerated chunks (undefined) from generated TileType.DIRT_FLOOR (0).
   */
  public getTile(x: number, y: number): TileType | undefined {
    return this.readTile(x, y).value;
  }

  public getBaseFloor(x: number, y: number): TileType | undefined {
    return this.readBaseFloor(x, y).value;
  }

  public getExplored(x: number, y: number): number | undefined {
    return this.readExplored(x, y).value;
  }

  public setTile(
    x: number,
    y: number,
    value: TileType,
    options?: TileWriteOptions
  ): TileWriteResult {
    const addr = this.resolveCoord(x, y);
    if (this.restrictToLegacyBounds && !addr.inLegacyBounds) {
      return {
        ok: false,
        cx: addr.cx,
        cy: addr.cy,
        lx: addr.lx,
        ly: addr.ly,
        createdChunk: false,
        dirty: false,
        reason: 'OUT_OF_BOUNDS',
      };
    }
    if (!isValidUint8TileValue(value)) {
      return {
        ok: false,
        cx: addr.cx,
        cy: addr.cy,
        lx: addr.lx,
        ly: addr.ly,
        createdChunk: false,
        dirty: false,
        reason: 'INVALID_VALUE',
      };
    }

    let chunk = this.chunkWorld.getChunk(addr.cx, addr.cy);
    let createdChunk = false;
    if (!chunk || !chunk.generated) {
      const shouldCreate = options?.createIfMissing ?? this.allowCreateChunkOnWrite;
      if (!shouldCreate) {
        return {
          ok: false,
          cx: addr.cx,
          cy: addr.cy,
          lx: addr.lx,
          ly: addr.ly,
          createdChunk: false,
          dirty: Boolean(chunk?.dirty),
          reason: 'CHUNK_NOT_GENERATED',
        };
      }
      chunk = this.chunkWorld.getOrCreateChunk(addr.cx, addr.cy);
      createdChunk = true;
    }

    this.chunkWorld.setTile(addr.tx, addr.ty, value);
    return {
      ok: true,
      cx: addr.cx,
      cy: addr.cy,
      lx: addr.lx,
      ly: addr.ly,
      createdChunk,
      dirty: chunk.dirty,
    };
  }

  public setBaseFloor(
    x: number,
    y: number,
    value: TileType,
    options?: TileWriteOptions
  ): TileWriteResult {
    const addr = this.resolveCoord(x, y);
    if (this.restrictToLegacyBounds && !addr.inLegacyBounds) {
      return {
        ok: false,
        cx: addr.cx,
        cy: addr.cy,
        lx: addr.lx,
        ly: addr.ly,
        createdChunk: false,
        dirty: false,
        reason: 'OUT_OF_BOUNDS',
      };
    }
    if (!isValidUint8TileValue(value)) {
      return {
        ok: false,
        cx: addr.cx,
        cy: addr.cy,
        lx: addr.lx,
        ly: addr.ly,
        createdChunk: false,
        dirty: false,
        reason: 'INVALID_VALUE',
      };
    }

    let chunk = this.chunkWorld.getChunk(addr.cx, addr.cy);
    let createdChunk = false;
    if (!chunk || !chunk.generated) {
      const shouldCreate = options?.createIfMissing ?? this.allowCreateChunkOnWrite;
      if (!shouldCreate) {
        return {
          ok: false,
          cx: addr.cx,
          cy: addr.cy,
          lx: addr.lx,
          ly: addr.ly,
          createdChunk: false,
          dirty: Boolean(chunk?.dirty),
          reason: 'CHUNK_NOT_GENERATED',
        };
      }
      chunk = this.chunkWorld.getOrCreateChunk(addr.cx, addr.cy);
      createdChunk = true;
    }

    this.chunkWorld.setBaseFloor(addr.tx, addr.ty, value);
    return {
      ok: true,
      cx: addr.cx,
      cy: addr.cy,
      lx: addr.lx,
      ly: addr.ly,
      createdChunk,
      dirty: chunk.dirty,
    };
  }

  public setExplored(
    x: number,
    y: number,
    value: boolean | number,
    options?: TileWriteOptions
  ): TileWriteResult {
    const addr = this.resolveCoord(x, y);
    if (this.restrictToLegacyBounds && !addr.inLegacyBounds) {
      return {
        ok: false,
        cx: addr.cx,
        cy: addr.cy,
        lx: addr.lx,
        ly: addr.ly,
        createdChunk: false,
        dirty: false,
        reason: 'OUT_OF_BOUNDS',
      };
    }
    if (
      typeof value !== 'boolean' &&
      value !== 0 &&
      value !== 1
    ) {
      return {
        ok: false,
        cx: addr.cx,
        cy: addr.cy,
        lx: addr.lx,
        ly: addr.ly,
        createdChunk: false,
        dirty: false,
        reason: 'INVALID_VALUE',
      };
    }

    let chunk = this.chunkWorld.getChunk(addr.cx, addr.cy);
    let createdChunk = false;
    if (!chunk || !chunk.generated) {
      const shouldCreate = options?.createIfMissing ?? this.allowCreateChunkOnWrite;
      if (!shouldCreate) {
        return {
          ok: false,
          cx: addr.cx,
          cy: addr.cy,
          lx: addr.lx,
          ly: addr.ly,
          createdChunk: false,
          dirty: Boolean(chunk?.dirty),
          reason: 'CHUNK_NOT_GENERATED',
        };
      }
      chunk = this.chunkWorld.getOrCreateChunk(addr.cx, addr.cy);
      createdChunk = true;
    }

    this.chunkWorld.setExplored(addr.tx, addr.ty, value);
    return {
      ok: true,
      cx: addr.cx,
      cy: addr.cy,
      lx: addr.lx,
      ly: addr.ly,
      createdChunk,
      dirty: chunk.dirty,
    };
  }
}

export { CHUNK_SIZE };
