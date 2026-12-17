import { CHUNK_SIZE, ChunkData, ChunkWorld, getChunkKey, worldToChunkCoord } from './chunkWorld';
import {
  LEGACY_CORE_X,
  LEGACY_CORE_Y,
  Point2D,
  TileCoord2D,
  legacyTileToNewTile,
  legacyToNewCoord,
  newTileToLegacyTile,
  newToLegacyCoord,
} from './legacyWorldAdapter';
import type { CoordinateSpace } from './legacyWorldMetadataAdapter';
import type { TileType } from './types';

export const DEFAULT_TILE_PX = 32;

export interface WorldBounds {
  width: number;
  height: number;
  minTx: number;
  maxTx: number;
  minTy: number;
  maxTy: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export interface CameraViewport {
  zoom: number;
  viewW: number;
  viewH: number;
  camLeft: number;
  camTop: number;
  worldOffsetX: number;
  worldOffsetY: number;
}

export interface VisibleTileRange {
  startTx: number;
  endTx: number;
  startTy: number;
  endTy: number;
}

export interface VisibleChunkRange {
  minCx: number;
  maxCx: number;
  minCy: number;
  maxCy: number;
}

function normalizeZero(n: number): number {
  return n === 0 ? 0 : n;
}

/**
 * Computes playable world bounds in the given coordinate space without hardcoding (0, 0) origin.
 * In LEGACY_640: [0, width - 1] / [0, width].
 * In CORE_CENTERED: [-legacyCoreX, width - 1 - legacyCoreX] / [-legacyCoreX, width - legacyCoreX].
 */
export function getWorldBounds(
  width: number,
  height: number,
  space: CoordinateSpace,
  legacyCoreX: number = LEGACY_CORE_X,
  legacyCoreY: number = LEGACY_CORE_Y
): WorldBounds {
  if (space === 'CORE_CENTERED') {
    const minTile = legacyTileToNewTile(0, 0, legacyCoreX, legacyCoreY);
    const maxTile = legacyTileToNewTile(width - 1, height - 1, legacyCoreX, legacyCoreY);
    return {
      width,
      height,
      minTx: minTile.tx,
      maxTx: maxTile.tx,
      minTy: minTile.ty,
      maxTy: maxTile.ty,
      minX: minTile.tx,
      maxX: normalizeZero(maxTile.tx + 1),
      minY: minTile.ty,
      maxY: normalizeZero(maxTile.ty + 1),
    };
  }
  return {
    width,
    height,
    minTx: 0,
    maxTx: width - 1,
    minTy: 0,
    maxTy: height - 1,
    minX: 0,
    maxX: width,
    minY: 0,
    maxY: height,
  };
}

/**
 * Converts an in-game world position (float) to ChunkWorld logical position (Core at (0, 0)).
 */
export function worldPosToChunkPos(
  wx: number,
  wy: number,
  space: CoordinateSpace,
  legacyCoreX: number = LEGACY_CORE_X,
  legacyCoreY: number = LEGACY_CORE_Y
): Point2D {
  if (space === 'CORE_CENTERED') {
    return { x: normalizeZero(wx), y: normalizeZero(wy) };
  }
  return legacyToNewCoord(wx, wy, legacyCoreX, legacyCoreY);
}

/**
 * Converts a ChunkWorld logical position (Core at (0, 0)) back to in-game world position (float).
 */
export function chunkPosToWorldPos(
  cx: number,
  cy: number,
  space: CoordinateSpace,
  legacyCoreX: number = LEGACY_CORE_X,
  legacyCoreY: number = LEGACY_CORE_Y
): Point2D {
  if (space === 'CORE_CENTERED') {
    return { x: normalizeZero(cx), y: normalizeZero(cy) };
  }
  return newToLegacyCoord(cx, cy, legacyCoreX, legacyCoreY);
}

/**
 * Converts an in-game world tile coordinate to ChunkWorld tile coordinate (Core at (0, 0)).
 */
export function worldTileToChunkTile(
  tx: number,
  ty: number,
  space: CoordinateSpace,
  legacyCoreX: number = LEGACY_CORE_X,
  legacyCoreY: number = LEGACY_CORE_Y
): TileCoord2D {
  if (space === 'CORE_CENTERED') {
    return { tx: normalizeZero(Math.floor(tx)), ty: normalizeZero(Math.floor(ty)) };
  }
  return legacyTileToNewTile(tx, ty, legacyCoreX, legacyCoreY);
}

/**
 * Converts a ChunkWorld tile coordinate (Core at (0, 0)) back to in-game world tile coordinate.
 */
export function chunkTileToWorldTile(
  ntx: number,
  nty: number,
  space: CoordinateSpace,
  legacyCoreX: number = LEGACY_CORE_X,
  legacyCoreY: number = LEGACY_CORE_Y
): TileCoord2D {
  if (space === 'CORE_CENTERED') {
    return { tx: normalizeZero(Math.floor(ntx)), ty: normalizeZero(Math.floor(nty)) };
  }
  return newTileToLegacyTile(ntx, nty, legacyCoreX, legacyCoreY);
}

/**
 * Converts continuous in-game world coordinates to main game Canvas pixel coordinates.
 */
export function worldToCanvasPos(
  wx: number,
  wy: number,
  cameraX: number,
  cameraY: number,
  canvasWidth: number,
  canvasHeight: number,
  zoom: number,
  tilePx: number = DEFAULT_TILE_PX
): Point2D {
  return {
    x: normalizeZero(canvasWidth / 2 + (wx - cameraX) * tilePx * zoom),
    y: normalizeZero(canvasHeight / 2 + (wy - cameraY) * tilePx * zoom),
  };
}

/**
 * Converts main game Canvas pixel coordinates to continuous in-game world coordinates.
 */
export function canvasToWorldPos(
  sx: number,
  sy: number,
  cameraX: number,
  cameraY: number,
  canvasWidth: number,
  canvasHeight: number,
  zoom: number,
  tilePx: number = DEFAULT_TILE_PX
): Point2D {
  return {
    x: normalizeZero(cameraX + (sx - canvasWidth / 2) / (tilePx * zoom)),
    y: normalizeZero(cameraY + (sy - canvasHeight / 2) / (tilePx * zoom)),
  };
}

/**
 * Computes camera viewport parameters and rounded pixel offset for Canvas rendering.
 */
export function computeCameraViewport(
  cameraX: number,
  cameraY: number,
  canvasWidth: number,
  canvasHeight: number,
  zoom: number,
  shakeX: number = 0,
  shakeY: number = 0,
  tilePx: number = DEFAULT_TILE_PX
): CameraViewport {
  const viewW = canvasWidth / zoom;
  const viewH = canvasHeight / zoom;
  const camLeft = cameraX - viewW / (2 * tilePx);
  const camTop = cameraY - viewH / (2 * tilePx);
  const worldOffsetX = Math.round(-camLeft * tilePx + shakeX);
  const worldOffsetY = Math.round(-camTop * tilePx + shakeY);
  return {
    zoom,
    viewW,
    viewH,
    camLeft,
    camTop,
    worldOffsetX,
    worldOffsetY,
  };
}

/**
 * Computes the visible tile range, optionally clamped against origin-independent WorldBounds.
 * When bounds is null/undefined (dynamic chunk streaming mode), returns pure camera-derived range.
 */
export function computeVisibleTileRange(
  cameraX: number,
  cameraY: number,
  canvasWidth: number,
  canvasHeight: number,
  zoom: number,
  bounds?: Pick<WorldBounds, 'minTx' | 'maxTx' | 'minTy' | 'maxTy'> | null,
  padding: number = 1,
  tilePx: number = DEFAULT_TILE_PX
): VisibleTileRange {
  const safeZoom = zoom > 0 ? zoom : 1;
  const viewW = canvasWidth / safeZoom;
  const viewH = canvasHeight / safeZoom;
  const camLeft = cameraX - viewW / (2 * tilePx);
  const camTop = cameraY - viewH / (2 * tilePx);

  const rawStartTx = Math.floor(camLeft) - padding;
  const rawEndTx = Math.ceil(camLeft + viewW / tilePx) + padding;
  const rawStartTy = Math.floor(camTop) - padding;
  const rawEndTy = Math.ceil(camTop + viewH / tilePx) + padding;

  if (!bounds) {
    return {
      startTx: rawStartTx,
      endTx: rawEndTx,
      startTy: rawStartTy,
      endTy: rawEndTy,
    };
  }

  return {
    startTx: Math.max(bounds.minTx, rawStartTx),
    endTx: Math.min(bounds.maxTx, rawEndTx),
    startTy: Math.max(bounds.minTy, rawStartTy),
    endTy: Math.min(bounds.maxTy, rawEndTy),
  };
}

/**
 * Computes the ChunkWorld chunk range covering a visible world-tile rectangle.
 * Separates tile-level render bounds from ChunkWorld 32x32 chunk coordinates.
 */
export function computeVisibleChunkRange(
  tileRange: VisibleTileRange,
  space: CoordinateSpace,
  legacyCoreX: number = LEGACY_CORE_X,
  legacyCoreY: number = LEGACY_CORE_Y
): VisibleChunkRange {
  const minChunkTile = worldTileToChunkTile(
    tileRange.startTx,
    tileRange.startTy,
    space,
    legacyCoreX,
    legacyCoreY
  );
  const maxChunkTile = worldTileToChunkTile(
    tileRange.endTx,
    tileRange.endTy,
    space,
    legacyCoreX,
    legacyCoreY
  );
  const minChunk = worldToChunkCoord(minChunkTile.tx, minChunkTile.ty);
  const maxChunk = worldToChunkCoord(maxChunkTile.tx, maxChunkTile.ty);
  return {
    minCx: minChunk.cx,
    maxCx: maxChunk.cx,
    minCy: minChunk.cy,
    maxCy: maxChunk.cy,
  };
}

/**
 * Smooth origin-independent camera follow step toward target position.
 */
export function stepCameraFollow(
  cameraX: number,
  cameraY: number,
  targetX: number,
  targetY: number,
  dt: number
): Point2D {
  const lerp = 1 - Math.pow(0.001, dt);
  return {
    x: cameraX + (targetX - cameraX) * lerp,
    y: cameraY + (targetY - cameraY) * lerp,
  };
}

/**
 * Computes the top-left world tile coordinate of the minimap centered on the player.
 */
export function getMinimapOrigin(
  playerX: number,
  playerY: number,
  minimapWidth: number,
  minimapHeight: number
): TileCoord2D {
  return {
    tx: normalizeZero(Math.floor(playerX - minimapWidth / 2)),
    ty: normalizeZero(Math.floor(playerY - minimapHeight / 2)),
  };
}

/**
 * Converts world coordinates into minimap canvas pixel coordinates.
 */
export function worldToMinimapPos(
  wx: number,
  wy: number,
  originX: number,
  originY: number
): Point2D {
  return {
    x: normalizeZero(wx - originX),
    y: normalizeZero(wy - originY),
  };
}

/**
 * Converts minimap canvas pixel coordinates back into world coordinates.
 */
export function minimapToWorldPos(
  mx: number,
  my: number,
  originX: number,
  originY: number
): Point2D {
  return {
    x: normalizeZero(originX + mx),
    y: normalizeZero(originY + my),
  };
}

/**
 * Converts world coordinates into WorldMap modal Canvas pixel coordinates.
 */
export function worldToWorldMapScreen(
  wx: number,
  wy: number,
  viewCenterX: number,
  viewCenterY: number,
  canvasWidth: number,
  canvasHeight: number,
  zoom: number
): Point2D {
  return {
    x: normalizeZero((wx - viewCenterX) * zoom + canvasWidth / 2),
    y: normalizeZero((wy - viewCenterY) * zoom + canvasHeight / 2),
  };
}

/**
 * Converts WorldMap modal Canvas pixel coordinates back into continuous world coordinates.
 */
export function worldMapScreenToWorldPos(
  sx: number,
  sy: number,
  viewCenterX: number,
  viewCenterY: number,
  canvasWidth: number,
  canvasHeight: number,
  zoom: number
): Point2D {
  return {
    x: normalizeZero(viewCenterX + (sx - canvasWidth / 2) / zoom),
    y: normalizeZero(viewCenterY + (sy - canvasHeight / 2) / zoom),
  };
}

/**
 * Converts WorldMap modal Canvas pixel coordinates to integer world tile coordinates.
 */
export function worldMapScreenToWorldTile(
  sx: number,
  sy: number,
  viewCenterX: number,
  viewCenterY: number,
  canvasWidth: number,
  canvasHeight: number,
  zoom: number
): TileCoord2D {
  const pos = worldMapScreenToWorldPos(
    sx,
    sy,
    viewCenterX,
    viewCenterY,
    canvasWidth,
    canvasHeight,
    zoom
  );
  return {
    tx: normalizeZero(Math.floor(pos.x)),
    ty: normalizeZero(Math.floor(pos.y)),
  };
}

/**
 * Clamps WorldMap camera center against origin-independent WorldBounds when provided.
 */
export function clampWorldMapCenter(
  centerX: number,
  centerY: number,
  bounds?: Pick<WorldBounds, 'minX' | 'maxX' | 'minY' | 'maxY'> | null
): Point2D {
  if (!bounds) {
    return {
      x: normalizeZero(centerX),
      y: normalizeZero(centerY),
    };
  }
  return {
    x: normalizeZero(Math.max(bounds.minX, Math.min(bounds.maxX, centerX))),
    y: normalizeZero(Math.max(bounds.minY, Math.min(bounds.maxY, centerY))),
  };
}

/**
 * Computes the world tile range covered by the minimap canvas, optionally clamped to WorldBounds.
 */
export function computeMinimapVisibleTileRange(
  originX: number,
  originY: number,
  minimapWidth: number,
  minimapHeight: number,
  bounds?: Pick<WorldBounds, 'minTx' | 'maxTx' | 'minTy' | 'maxTy'> | null
): VisibleTileRange {
  if (!bounds) {
    return {
      startTx: originX,
      endTx: originX + minimapWidth - 1,
      startTy: originY,
      endTy: originY + minimapHeight - 1,
    };
  }
  return {
    startTx: Math.max(bounds.minTx, originX),
    endTx: Math.min(bounds.maxTx, originX + minimapWidth - 1),
    startTy: Math.max(bounds.minTy, originY),
    endTy: Math.min(bounds.maxTy, originY + minimapHeight - 1),
  };
}

/**
 * Computes the world tile range visible inside the WorldMap modal canvas for a given center and zoom,
 * optionally clamped to WorldBounds.
 */
export function computeWorldMapVisibleTileRange(
  viewCenterX: number,
  viewCenterY: number,
  canvasWidth: number,
  canvasHeight: number,
  zoom: number,
  bounds?: Pick<WorldBounds, 'minTx' | 'maxTx' | 'minTy' | 'maxTy'> | null,
  padding: number = 1
): VisibleTileRange {
  const safeZoom = zoom > 0 ? zoom : 1;
  const topLeft = worldMapScreenToWorldPos(
    0,
    0,
    viewCenterX,
    viewCenterY,
    canvasWidth,
    canvasHeight,
    safeZoom
  );
  const bottomRight = worldMapScreenToWorldPos(
    canvasWidth,
    canvasHeight,
    viewCenterX,
    viewCenterY,
    canvasWidth,
    canvasHeight,
    safeZoom
  );
  const rawStartTx = Math.floor(topLeft.x) - padding;
  const rawEndTx = Math.ceil(bottomRight.x) + padding;
  const rawStartTy = Math.floor(topLeft.y) - padding;
  const rawEndTy = Math.ceil(bottomRight.y) + padding;

  if (!bounds) {
    return {
      startTx: rawStartTx,
      endTx: rawEndTx,
      startTy: rawStartTy,
      endTy: rawEndTy,
    };
  }
  return {
    startTx: Math.max(bounds.minTx, rawStartTx),
    endTx: Math.min(bounds.maxTx, rawEndTx),
    startTy: Math.max(bounds.minTy, rawStartTy),
    endTy: Math.min(bounds.maxTy, rawEndTy),
  };
}

export interface RenderTileSample {
  generated: boolean;
  tile: TileType | undefined;
  baseFloor: TileType | undefined;
  explored: boolean;
  inBounds: boolean;
  cx: number;
  cy: number;
  reason?: 'OUT_OF_BOUNDS' | 'CHUNK_NOT_GENERATED';
}

export interface ChunkRenderCacheOptions {
  bounds: WorldBounds;
  space: CoordinateSpace;
  legacyCoreX?: number;
  legacyCoreY?: number;
  restrictToBounds?: boolean;
  onChunkAccessed?: (cx: number, cy: number) => void;
}

/**
 * Per-frame chunk-level cache for direct ChunkWorld terrain/floor/explored rendering.
 * Pre-fetches each visible chunk once via computeVisibleChunkRange() without ever
 * allocating ungenerated chunks or reading legacy WorldData arrays.
 */
export class ChunkRenderCache {
  public readonly chunkWorld: ChunkWorld;
  public readonly space: CoordinateSpace;
  public readonly legacyCoreX: number;
  public readonly legacyCoreY: number;
  public readonly bounds: WorldBounds;
  public readonly restrictToBounds: boolean;
  public readonly chunkRange: VisibleChunkRange;
  public readonly offsetX: number;
  public readonly offsetY: number;
  public chunkLookupCount = 0;
  public invalidated = false;

  private readonly spanX: number;
  private readonly spanY: number;
  private readonly grid: Array<ChunkData | null>;
  private readonly overflowCache = new Map<string, ChunkData | null>();
  private readonly onChunkAccessed?: (cx: number, cy: number) => void;
  private capturedEpoch: number;

  constructor(
    chunkWorld: ChunkWorld,
    tileRange: VisibleTileRange,
    options: ChunkRenderCacheOptions
  ) {
    this.chunkWorld = chunkWorld;
    this.bounds = options.bounds;
    this.space = options.space;
    this.legacyCoreX = options.legacyCoreX ?? LEGACY_CORE_X;
    this.legacyCoreY = options.legacyCoreY ?? LEGACY_CORE_Y;
    this.restrictToBounds = options.restrictToBounds ?? true;
    this.onChunkAccessed = options.onChunkAccessed;
    this.capturedEpoch = chunkWorld.getMembershipEpoch();

    const originChunkTile = worldTileToChunkTile(
      0,
      0,
      this.space,
      this.legacyCoreX,
      this.legacyCoreY
    );
    this.offsetX = originChunkTile.tx;
    this.offsetY = originChunkTile.ty;

    if (tileRange.startTx > tileRange.endTx || tileRange.startTy > tileRange.endTy) {
      this.chunkRange = { minCx: 0, maxCx: -1, minCy: 0, maxCy: -1 };
      this.spanX = 0;
      this.spanY = 0;
      this.grid = [];
      return;
    }

    this.chunkRange = computeVisibleChunkRange(
      tileRange,
      this.space,
      this.legacyCoreX,
      this.legacyCoreY
    );
    this.spanX = Math.max(0, this.chunkRange.maxCx - this.chunkRange.minCx + 1);
    this.spanY = Math.max(0, this.chunkRange.maxCy - this.chunkRange.minCy + 1);
    this.grid = new Array<ChunkData | null>(this.spanX * this.spanY);

    for (let cy = this.chunkRange.minCy; cy <= this.chunkRange.maxCy; cy++) {
      const rowOff = (cy - this.chunkRange.minCy) * this.spanX;
      for (let cx = this.chunkRange.minCx; cx <= this.chunkRange.maxCx; cx++) {
        this.grid[rowOff + (cx - this.chunkRange.minCx)] = this.fetchGeneratedChunkOnce(cx, cy);
      }
    }
  }

  public invalidateChunk(cx: number, cy: number): void {
    const key = getChunkKey(cx, cy);
    this.overflowCache.delete(key);
    if (
      cx >= this.chunkRange.minCx &&
      cx <= this.chunkRange.maxCx &&
      cy >= this.chunkRange.minCy &&
      cy <= this.chunkRange.maxCy
    ) {
      this.grid[(cy - this.chunkRange.minCy) * this.spanX + (cx - this.chunkRange.minCx)] = null;
    }
    this.capturedEpoch = this.chunkWorld.getMembershipEpoch();
  }

  public invalidateAll(): void {
    this.grid.fill(null);
    this.overflowCache.clear();
    this.invalidated = true;
  }

  public getCachedChunkKeys(): string[] {
    const keys: string[] = [];
    for (const chunk of this.grid) {
      if (chunk) keys.push(chunk.key);
    }
    for (const [k, chunk] of this.overflowCache.entries()) {
      if (chunk) keys.push(k);
    }
    return keys;
  }

  private fetchGeneratedChunkOnce(cx: number, cy: number): ChunkData | null {
    this.chunkLookupCount++;
    const chunk = this.chunkWorld.getChunk(cx, cy);
    if (chunk && chunk.generated && !chunk.unloaded) {
      this.onChunkAccessed?.(chunk.cx, chunk.cy);
      return chunk;
    }
    return null;
  }

  public isInWorldBounds(tx: number, ty: number): boolean {
    return (
      Number.isInteger(tx) &&
      Number.isInteger(ty) &&
      tx >= this.bounds.minTx &&
      tx <= this.bounds.maxTx &&
      ty >= this.bounds.minTy &&
      ty <= this.bounds.maxTy
    );
  }

  private isValidCachedChunk(cx: number, cy: number, cached: ChunkData | null): cached is ChunkData {
    if (!cached || cached.unloaded || !cached.generated) {
      return false;
    }
    if (this.capturedEpoch !== this.chunkWorld.getMembershipEpoch()) {
      const live = this.chunkWorld.getChunk(cx, cy);
      if (live !== cached) {
        return false;
      }
    }
    return true;
  }

  /**
   * Returns an already-generated ChunkData for chunk coordinates (cx, cy), or null if
   * the chunk does not exist / is not generated / was unloaded. Never triggers chunk creation.
   */
  public getChunk(cx: number, cy: number): ChunkData | null {
    if (this.invalidated) {
      return null;
    }
    if (
      cx >= this.chunkRange.minCx &&
      cx <= this.chunkRange.maxCx &&
      cy >= this.chunkRange.minCy &&
      cy <= this.chunkRange.maxCy
    ) {
      const idx = (cy - this.chunkRange.minCy) * this.spanX + (cx - this.chunkRange.minCx);
      const cached = this.grid[idx];
      if (!this.isValidCachedChunk(cx, cy, cached)) {
        if (cached !== null) {
          this.grid[idx] = null;
        }
        return null;
      }
      return cached;
    }
    const key = getChunkKey(cx, cy);
    if (this.overflowCache.has(key)) {
      const cached = this.overflowCache.get(key) ?? null;
      if (!this.isValidCachedChunk(cx, cy, cached)) {
        this.overflowCache.delete(key);
        return null;
      }
      return cached;
    }
    const chunk = this.fetchGeneratedChunkOnce(cx, cy);
    this.overflowCache.set(key, chunk);
    return chunk;
  }

  public readTileSample(tx: number, ty: number): RenderTileSample {
    const inBounds = this.isInWorldBounds(tx, ty);
    if (!Number.isInteger(tx) || !Number.isInteger(ty) || (this.restrictToBounds && !inBounds)) {
      return {
        generated: false,
        tile: undefined,
        baseFloor: undefined,
        explored: false,
        inBounds: false,
        cx: 0,
        cy: 0,
        reason: 'OUT_OF_BOUNDS',
      };
    }

    const ntx = normalizeZero(tx + this.offsetX);
    const nty = normalizeZero(ty + this.offsetY);
    const { cx, cy, index } = worldToChunkCoord(ntx, nty);
    const chunk = this.getChunk(cx, cy);
    if (!chunk) {
      return {
        generated: false,
        tile: undefined,
        baseFloor: undefined,
        explored: false,
        inBounds,
        cx,
        cy,
        reason: 'CHUNK_NOT_GENERATED',
      };
    }

    return {
      generated: true,
      tile: chunk.tiles[index] as TileType,
      baseFloor: chunk.baseFloors[index] as TileType,
      explored: chunk.explored[index] === 1,
      inBounds,
      cx,
      cy,
    };
  }

  public isExplored(tx: number, ty: number): boolean {
    if (!Number.isInteger(tx) || !Number.isInteger(ty)) return false;
    if (this.restrictToBounds && !this.isInWorldBounds(tx, ty)) return false;
    const ntx = normalizeZero(tx + this.offsetX);
    const nty = normalizeZero(ty + this.offsetY);
    const cx = normalizeZero(Math.floor(ntx / CHUNK_SIZE));
    const cy = normalizeZero(Math.floor(nty / CHUNK_SIZE));
    const chunk = this.getChunk(cx, cy);
    if (!chunk) return false;
    const lx = ntx - cx * CHUNK_SIZE;
    const ly = nty - cy * CHUNK_SIZE;
    return chunk.explored[ly * CHUNK_SIZE + lx] === 1;
  }
}
