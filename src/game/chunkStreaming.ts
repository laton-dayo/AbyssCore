import {
  CHUNK_RAW_BYTES,
  CHUNK_SIZE,
  CHUNK_TILE_COUNT,
  ChunkData,
  ChunkWorld,
  getChunkKey,
  worldToChunkCoord,
} from './chunkWorld';
import { LEGACY_CORE_X, LEGACY_CORE_Y } from './legacyWorldAdapter';
import type { CoordinateSpace } from './legacyWorldMetadataAdapter';
import {
  VisibleChunkRange,
  VisibleTileRange,
  WorldBounds,
  computeVisibleChunkRange,
  computeVisibleTileRange,
  worldTileToChunkTile,
} from './viewportCoords';

export type ChunkLifecycleState =
  | 'UNLOADED'
  | 'QUEUED'
  | 'GENERATING'
  | 'READY'
  | 'UNLOAD_CANDIDATE'
  | 'FAILED';

export type UnloadBlockerReason =
  | 'GENERATING'
  | 'PROTECTED_LEGACY_CHUNK'
  | 'NEAR_PLAYER'
  | 'IN_CAMERA_VIEW'
  | 'DIRTY_UNSAVED'
  | 'SAVE_IN_FLIGHT'
  | 'ACTIVE_ENTITY'
  | 'HAS_PERSISTENT_STATE'
  | 'EXTERNAL_PIN';

export interface StreamingRadii {
  generationRadiusChunks: number;
  retentionRadiusChunks: number;
  visibleRadiusChunks: number;
}

export interface ComputeStreamingRadiiInput {
  canvasWidth: number;
  canvasHeight: number;
  zoom: number;
  tilePx?: number;
  lightPaddingTiles?: number;
  prefetchMarginChunks?: number;
  holdBufferChunks?: number;
}

export interface ChunkStreamRequest {
  key: string;
  cx: number;
  cy: number;
  priority: number; // smaller = higher priority
}

export interface ChunkGenerationOutcome {
  key: string;
  cx: number;
  cy: number;
  status: 'GENERATED' | 'ALREADY_READY' | 'DEDUPLICATED_IN_FLIGHT' | 'FAILED' | 'OUT_OF_BOUNDS';
  chunk?: ChunkData;
  error?: string;
}

export interface ChunkRestoreOutcome {
  key: string;
  cx: number;
  cy: number;
  status: 'ALREADY_READY' | 'RESTORED';
  source: 'MEMORY' | 'INDEXED_DB' | 'GENERATOR';
  chunk: ChunkData;
}

export interface ChunkLruMetadata {
  key: string;
  cx: number;
  cy: number;
  lastAccessSeq: number;
  lastAccessTimeMs: number;
  lastRenderedSeq: number;
  lastRenderedTimeMs: number;
  lastUsedSeq: number;
  lastUsedTimeMs: number;
  memoryBytes: number;
  generated: boolean;
  dirty: boolean;
  persisted: boolean;
  revision: number;
  unloadable: boolean;
  blockedReasons: UnloadBlockerReason[];
}

export interface ChunkMemoryPolicy {
  maxLoadedChunks: number;
  maxMemoryBytes: number;
  activeWindowChunks: number;
  dynamicCacheHeadroom: number;
  protectedLegacyCount: number;
  estimatedChunkBytes: number;
}

export interface ComputeChunkMemoryPolicyInput {
  radii: StreamingRadii;
  visibleChunkRange?: VisibleChunkRange | null;
  protectLegacy400Chunks?: boolean;
  loadedLegacy400Count?: number;
  maxLoadedChunksOverride?: number | null;
  maxMemoryBytesOverride?: number | null;
}

export interface UnloadCandidateInfo {
  key: string;
  cx: number;
  cy: number;
  distanceFromPlayerChunks: number;
  eligible: boolean;
  blockedReasons: UnloadBlockerReason[];
  hasLivePersistentMetadata?: boolean;
}

export interface ChunkStreamingUpdateInput {
  playerX: number;
  playerY: number;
  cameraX: number;
  cameraY: number;
  canvasWidth: number;
  canvasHeight: number;
  zoom: number;
  coordinateSpace: CoordinateSpace;
  legacyCoreX?: number;
  legacyCoreY?: number;
  bounds?: WorldBounds | null;
  restrictToBounds?: boolean;
  allowGenerateOutsideBounds?: boolean;
  maxGenerationsPerTick?: number;
  saveInFlight?: boolean;
  activeEntityChunkKeys?: ReadonlySet<string>;
  persistentStateChunkKeys?: ReadonlySet<string>;
  externalPinnedChunkKeys?: ReadonlySet<string>;
  persistedChunkKeys?: ReadonlySet<string>;
}

export interface ChunkStreamingUpdateSummary {
  radii: StreamingRadii;
  memoryPolicy: ChunkMemoryPolicy;
  playerChunk: { cx: number; cy: number };
  visibleChunkRange: VisibleChunkRange;
  queuedCount: number;
  pendingRestoreKeys: ChunkStreamRequest[];
  generatedThisTick: ChunkData[];
  failedThisTick: Array<{ key: string; cx: number; cy: number; error: string }>;
  reusedReadyCount: number;
  unloadCandidateCount: number;
  overMemoryBudgetChunks: number;
}

export interface ChunkStreamingMetrics {
  lastRadii: StreamingRadii;
  lastMemoryPolicy: ChunkMemoryPolicy;
  lastPlayerChunk: { cx: number; cy: number } | null;
  lastVisibleChunkRange: VisibleChunkRange | null;
  loadedChunkCount: number;
  estimatedMemoryBytes: number;
  queuedCount: number;
  generatingCount: number;
  restoringCount: number;
  failedCount: number;
  unloadCandidateCount: number;
  totalGeneratedCount: number;
  totalUnloadedCount: number;
  totalRestoredFromIdbCount: number;
  deduplicatedRequestCount: number;
}

export const DEFAULT_LIGHT_PADDING_TILES = 7;
export const DEFAULT_MAX_GENERATIONS_PER_TICK = 4;

/**
 * Computes generation & retention chunk radii dynamically from canvas dimensions, camera zoom,
 * lighting margin, and chunk size rather than hardcoding arbitrary constants.
 */
export function computeStreamingRadii(input: ComputeStreamingRadiiInput): StreamingRadii {
  const tilePx = input.tilePx ?? 32;
  const lightPad = input.lightPaddingTiles ?? DEFAULT_LIGHT_PADDING_TILES;
  const prefetchMargin = input.prefetchMarginChunks ?? 1;
  const holdBuffer = input.holdBufferChunks ?? 2;
  const safeZoom = Number.isFinite(input.zoom) && input.zoom > 0 ? input.zoom : 1;
  const safeW = Number.isFinite(input.canvasWidth) && input.canvasWidth > 0 ? input.canvasWidth : 1280;
  const safeH = Number.isFinite(input.canvasHeight) && input.canvasHeight > 0 ? input.canvasHeight : 720;

  const viewHalfTilesX = safeW / (2 * tilePx * safeZoom) + lightPad + 1;
  const viewHalfTilesY = safeH / (2 * tilePx * safeZoom) + lightPad + 1;
  const visibleRadiusChunks = Math.max(
    1,
    Math.ceil(Math.max(viewHalfTilesX, viewHalfTilesY) / CHUNK_SIZE)
  );
  const generationRadiusChunks = Math.max(2, Math.min(5, visibleRadiusChunks + prefetchMargin));
  const retentionRadiusChunks = Math.max(
    generationRadiusChunks + holdBuffer,
    generationRadiusChunks + 2
  );

  return {
    visibleRadiusChunks,
    generationRadiusChunks,
    retentionRadiusChunks,
  };
}

export function isLegacy400Chunk(cx: number, cy: number): boolean {
  return cx >= -10 && cx <= 9 && cy >= -10 && cy <= 9;
}

function hasAnyExploredTile(chunk: ChunkData): boolean {
  const exp = chunk.explored;
  for (let i = 0; i < exp.length; i++) {
    if (exp[i] !== 0) return true;
  }
  return false;
}

function validateGeneratedChunkIntegrity(chunk: ChunkData | undefined): chunk is ChunkData {
  if (!chunk || !chunk.generated) return false;
  if (!(chunk.tiles instanceof Uint8Array) || chunk.tiles.length !== CHUNK_TILE_COUNT) {
    return false;
  }
  if (!(chunk.baseFloors instanceof Uint8Array) || chunk.baseFloors.length !== CHUNK_TILE_COUNT) {
    return false;
  }
  if (!(chunk.explored instanceof Uint8Array) || chunk.explored.length !== CHUNK_TILE_COUNT) {
    return false;
  }
  return true;
}

export function computeChunkMemoryPolicy(
  input: ComputeChunkMemoryPolicyInput
): ChunkMemoryPolicy {
  const activeSide = Math.max(1, 2 * input.radii.retentionRadiusChunks + 1);
  const visibleCount = input.visibleChunkRange
    ? Math.max(
        1,
        (input.visibleChunkRange.maxCx - input.visibleChunkRange.minCx + 1) *
          (input.visibleChunkRange.maxCy - input.visibleChunkRange.minCy + 1)
      )
    : 9;
  const activeWindowChunks = Math.max(activeSide * activeSide, visibleCount + 16);
  const dynamicCacheHeadroom = Math.max(24, Math.min(96, Math.ceil(activeWindowChunks * 0.5)));
  const protectedLegacyCount =
    input.protectLegacy400Chunks !== false ? Math.max(0, input.loadedLegacy400Count ?? 0) : 0;

  const computedMaxChunks = protectedLegacyCount + activeWindowChunks + dynamicCacheHeadroom;
  const maxLoadedChunks =
    typeof input.maxLoadedChunksOverride === 'number' &&
    Number.isFinite(input.maxLoadedChunksOverride) &&
    input.maxLoadedChunksOverride > 0
      ? Math.max(1, Math.floor(input.maxLoadedChunksOverride))
      : typeof input.maxMemoryBytesOverride === 'number' &&
          Number.isFinite(input.maxMemoryBytesOverride) &&
          input.maxMemoryBytesOverride > 0
        ? Math.max(1, Math.floor(input.maxMemoryBytesOverride / CHUNK_RAW_BYTES))
        : computedMaxChunks;
  const maxMemoryBytes =
    typeof input.maxMemoryBytesOverride === 'number' &&
    Number.isFinite(input.maxMemoryBytesOverride) &&
    input.maxMemoryBytesOverride > 0
      ? Math.floor(input.maxMemoryBytesOverride)
      : maxLoadedChunks * CHUNK_RAW_BYTES;

  return {
    maxLoadedChunks,
    maxMemoryBytes,
    activeWindowChunks,
    dynamicCacheHeadroom,
    protectedLegacyCount,
    estimatedChunkBytes: CHUNK_RAW_BYTES,
  };
}

export interface ChunkStreamingManagerOptions {
  protectLegacy400Chunks?: boolean;
  allowGeneration?: boolean;
  maxLoadedChunks?: number | null;
  maxMemoryBytes?: number | null;
}

/**
 * Explicit lifecycle & streaming coordinator for ChunkWorld.
 * - Keeps read access strictly separated from chunk creation.
 * - Deduplicates concurrent/repeated generation & restore requests for identical (cx, cy).
 * - Prevents partial/failed generations from entering generated state.
 * - Tracks per-chunk LRU usage and adaptive memory limits for safe 9-step eviction.
 */
export class ChunkStreamingManager {
  private readonly chunkWorld: ChunkWorld;
  private readonly protectLegacy400Chunks: boolean;
  private allowGeneration: boolean;
  private maxLoadedChunksOverride: number | null;
  private maxMemoryBytesOverride: number | null;

  private readonly pendingQueue = new Map<string, ChunkStreamRequest>();
  private readonly generatingKeys = new Set<string>();
  private readonly restoringKeys = new Set<string>();
  private readonly inFlightPromises = new Map<string, Promise<ChunkGenerationOutcome>>();
  private readonly restoreInFlightPromises = new Map<string, Promise<ChunkRestoreOutcome>>();
  private readonly failedErrors = new Map<string, string>();
  private readonly unloadCandidates = new Map<string, UnloadCandidateInfo>();
  private readonly lastEvaluatedStates = new Map<string, UnloadCandidateInfo>();
  private readonly externalPins = new Set<string>();
  private readonly lruEntries = new Map<
    string,
    {
      lastAccessSeq: number;
      lastAccessTimeMs: number;
      lastRenderedSeq: number;
      lastRenderedTimeMs: number;
      lastUsedSeq: number;
      lastUsedTimeMs: number;
    }
  >();

  private lruSeqCounter = 0;
  private lastRadii: StreamingRadii = computeStreamingRadii({
    canvasWidth: 1280,
    canvasHeight: 720,
    zoom: 1,
  });
  private lastMemoryPolicy: ChunkMemoryPolicy = computeChunkMemoryPolicy({
    radii: this.lastRadii,
    protectLegacy400Chunks: true,
    loadedLegacy400Count: 0,
  });
  private lastPlayerChunk: { cx: number; cy: number } | null = null;
  private lastVisibleChunkRange: VisibleChunkRange | null = null;
  private totalGeneratedCount = 0;
  private totalUnloadedCount = 0;
  private totalRestoredFromIdbCount = 0;
  private deduplicatedRequestCount = 0;

  constructor(chunkWorld: ChunkWorld, options: ChunkStreamingManagerOptions = {}) {
    this.chunkWorld = chunkWorld;
    this.protectLegacy400Chunks = options.protectLegacy400Chunks ?? true;
    this.allowGeneration = options.allowGeneration ?? true;
    this.maxLoadedChunksOverride = options.maxLoadedChunks ?? null;
    this.maxMemoryBytesOverride = options.maxMemoryBytes ?? null;
    this.lastMemoryPolicy = computeChunkMemoryPolicy({
      radii: this.lastRadii,
      protectLegacy400Chunks: this.protectLegacy400Chunks,
      loadedLegacy400Count: this.countLoadedLegacy400Chunks(),
      maxLoadedChunksOverride: this.maxLoadedChunksOverride,
      maxMemoryBytesOverride: this.maxMemoryBytesOverride,
    });
  }

  private countLoadedLegacy400Chunks(): number {
    if (!this.protectLegacy400Chunks) return 0;
    let count = 0;
    for (const chunk of this.chunkWorld.getAllChunks()) {
      if (isLegacy400Chunk(chunk.cx, chunk.cy)) {
        count++;
      }
    }
    return count;
  }

  public setMemoryBudget(budget: {
    maxLoadedChunks?: number | null;
    maxMemoryBytes?: number | null;
  }): void {
    if (budget.maxLoadedChunks !== undefined) {
      this.maxLoadedChunksOverride = budget.maxLoadedChunks;
    }
    if (budget.maxMemoryBytes !== undefined) {
      this.maxMemoryBytesOverride = budget.maxMemoryBytes;
    }
    this.lastMemoryPolicy = computeChunkMemoryPolicy({
      radii: this.lastRadii,
      visibleChunkRange: this.lastVisibleChunkRange,
      protectLegacy400Chunks: this.protectLegacy400Chunks,
      loadedLegacy400Count: this.countLoadedLegacy400Chunks(),
      maxLoadedChunksOverride: this.maxLoadedChunksOverride,
      maxMemoryBytesOverride: this.maxMemoryBytesOverride,
    });
  }

  public getMemoryPolicy(): ChunkMemoryPolicy {
    return { ...this.lastMemoryPolicy };
  }

  public setAllowGeneration(allow: boolean): void {
    this.allowGeneration = allow;
  }

  public isGenerationAllowed(): boolean {
    return this.allowGeneration;
  }

  public pinChunk(cx: number, cy: number): void {
    this.externalPins.add(getChunkKey(cx, cy));
  }

  public unpinChunk(cx: number, cy: number): void {
    this.externalPins.delete(getChunkKey(cx, cy));
  }

  public isChunkGenerating(cx: number, cy: number): boolean {
    return this.generatingKeys.has(getChunkKey(cx, cy));
  }

  public isChunkRestoring(cx: number, cy: number): boolean {
    return this.restoringKeys.has(getChunkKey(cx, cy));
  }

  public getChunkFailure(cx: number, cy: number): string | undefined {
    return this.failedErrors.get(getChunkKey(cx, cy));
  }

  public clearChunkFailure(cx: number, cy: number): void {
    this.failedErrors.delete(getChunkKey(cx, cy));
  }

  private ensureLruEntry(key: string, nowMs = Date.now()) {
    let entry = this.lruEntries.get(key);
    if (!entry) {
      const seq = ++this.lruSeqCounter;
      entry = {
        lastAccessSeq: seq,
        lastAccessTimeMs: nowMs,
        lastRenderedSeq: 0,
        lastRenderedTimeMs: 0,
        lastUsedSeq: seq,
        lastUsedTimeMs: nowMs,
      };
      this.lruEntries.set(key, entry);
    }
    return entry;
  }

  public touchChunkAccess(cx: number, cy: number, nowMs = Date.now()): void {
    const key = getChunkKey(cx, cy);
    const entry = this.ensureLruEntry(key, nowMs);
    const seq = ++this.lruSeqCounter;
    entry.lastAccessSeq = seq;
    entry.lastAccessTimeMs = nowMs;
    entry.lastUsedSeq = seq;
    entry.lastUsedTimeMs = nowMs;
  }

  public touchChunkRendered(cx: number, cy: number, nowMs = Date.now()): void {
    const key = getChunkKey(cx, cy);
    const entry = this.ensureLruEntry(key, nowMs);
    const seq = ++this.lruSeqCounter;
    entry.lastRenderedSeq = seq;
    entry.lastRenderedTimeMs = nowMs;
    entry.lastUsedSeq = seq;
    entry.lastUsedTimeMs = nowMs;
  }

  public markChunkUnloaded(cx: number, cy: number): void {
    const key = getChunkKey(cx, cy);
    this.pendingQueue.delete(key);
    this.unloadCandidates.delete(key);
    this.lastEvaluatedStates.delete(key);
    this.lruEntries.delete(key);
    this.totalUnloadedCount++;
  }

  public getChunkLruMetadata(
    cx: number,
    cy: number,
    persistedChunkKeys?: ReadonlySet<string>
  ): ChunkLruMetadata | undefined {
    const chunk = this.chunkWorld.getChunk(cx, cy);
    if (!chunk) return undefined;
    const entry = this.ensureLruEntry(chunk.key);
    const evalInfo = this.lastEvaluatedStates.get(chunk.key);
    const persisted = persistedChunkKeys ? persistedChunkKeys.has(chunk.key) : false;
    return {
      key: chunk.key,
      cx: chunk.cx,
      cy: chunk.cy,
      lastAccessSeq: entry.lastAccessSeq,
      lastAccessTimeMs: entry.lastAccessTimeMs,
      lastRenderedSeq: entry.lastRenderedSeq,
      lastRenderedTimeMs: entry.lastRenderedTimeMs,
      lastUsedSeq: entry.lastUsedSeq,
      lastUsedTimeMs: entry.lastUsedTimeMs,
      memoryBytes: CHUNK_RAW_BYTES,
      generated: chunk.generated,
      dirty: chunk.dirty,
      persisted,
      revision: this.chunkWorld.getChunkRevision(chunk.cx, chunk.cy),
      unloadable: evalInfo?.eligible ?? false,
      blockedReasons: evalInfo ? [...evalInfo.blockedReasons] : [],
    };
  }

  public getLruOrderedChunks(persistedChunkKeys?: ReadonlySet<string>): ChunkLruMetadata[] {
    const list: ChunkLruMetadata[] = [];
    for (const chunk of this.chunkWorld.getAllChunks()) {
      const meta = this.getChunkLruMetadata(chunk.cx, chunk.cy, persistedChunkKeys);
      if (meta) {
        list.push(meta);
      }
    }
    list.sort((a, b) => {
      if (a.lastUsedSeq !== b.lastUsedSeq) return a.lastUsedSeq - b.lastUsedSeq;
      if (a.lastUsedTimeMs !== b.lastUsedTimeMs) return a.lastUsedTimeMs - b.lastUsedTimeMs;
      return a.key.localeCompare(b.key);
    });
    return list;
  }

  /**
   * Selects safe LRU eviction candidates ordered from least-recently-used to newest.
   * Respects all safety blockers; if `allowDirtyFlushable=true`, chunks whose ONLY
   * remaining blocker is `DIRTY_UNSAVED` are eligible for the 9-step save-then-unload flow.
   */
  public selectLruUnloadCandidates(
    limit?: number,
    options?: {
      allowDirtyFlushable?: boolean;
      persistedChunkKeys?: ReadonlySet<string>;
    }
  ): ChunkLruMetadata[] {
    const allowDirtyFlushable = options?.allowDirtyFlushable ?? true;
    const policy = this.getMemoryPolicy();
    const loadedCount = this.chunkWorld.getLoadedChunkCount();
    const currentBytes = this.chunkWorld.getEstimatedMemoryBytes();
    const overChunks = Math.max(0, loadedCount - policy.maxLoadedChunks);
    const overBytesChunks =
      currentBytes > policy.maxMemoryBytes
        ? Math.ceil((currentBytes - policy.maxMemoryBytes) / CHUNK_RAW_BYTES)
        : 0;
    const targetCount = limit !== undefined ? Math.max(0, limit) : Math.max(overChunks, overBytesChunks);
    if (targetCount <= 0) {
      return [];
    }

    const ordered = this.getLruOrderedChunks(options?.persistedChunkKeys);
    const selected: ChunkLruMetadata[] = [];
    for (const item of ordered) {
      if (selected.length >= targetCount) break;
      const evalInfo = this.lastEvaluatedStates.get(item.key);
      if (!evalInfo) continue;
      if (evalInfo.eligible) {
        selected.push(item);
        continue;
      }
      if (
        allowDirtyFlushable &&
        !evalInfo.hasLivePersistentMetadata &&
        evalInfo.blockedReasons.length > 0 &&
        evalInfo.blockedReasons.every((r) => r === 'DIRTY_UNSAVED' || r === 'HAS_PERSISTENT_STATE')
      ) {
        selected.push(item);
      }
    }
    return selected;
  }

  public getChunkLifecycleState(cx: number, cy: number): ChunkLifecycleState {
    const key = getChunkKey(cx, cy);
    if (this.generatingKeys.has(key) || this.restoringKeys.has(key)) {
      return 'GENERATING';
    }
    const existing = this.chunkWorld.getChunk(cx, cy);
    if (existing && existing.generated) {
      if (this.unloadCandidates.has(key)) {
        return 'UNLOAD_CANDIDATE';
      }
      return 'READY';
    }
    if (this.failedErrors.has(key)) {
      return 'FAILED';
    }
    if (this.pendingQueue.has(key)) {
      return 'QUEUED';
    }
    return 'UNLOADED';
  }

  public getUnloadCandidates(): UnloadCandidateInfo[] {
    return Array.from(this.unloadCandidates.values());
  }

  public getChunkUnloadEvaluation(cx: number, cy: number): UnloadCandidateInfo | undefined {
    return this.lastEvaluatedStates.get(getChunkKey(cx, cy));
  }

  public getMetrics(): ChunkStreamingMetrics {
    return {
      lastRadii: { ...this.lastRadii },
      lastMemoryPolicy: { ...this.lastMemoryPolicy },
      lastPlayerChunk: this.lastPlayerChunk ? { ...this.lastPlayerChunk } : null,
      lastVisibleChunkRange: this.lastVisibleChunkRange ? { ...this.lastVisibleChunkRange } : null,
      loadedChunkCount: this.chunkWorld.getLoadedChunkCount(),
      estimatedMemoryBytes: this.chunkWorld.getEstimatedMemoryBytes(),
      queuedCount: this.pendingQueue.size,
      generatingCount: this.generatingKeys.size,
      restoringCount: this.restoringKeys.size,
      failedCount: this.failedErrors.size,
      unloadCandidateCount: this.unloadCandidates.size,
      totalGeneratedCount: this.totalGeneratedCount,
      totalUnloadedCount: this.totalUnloadedCount,
      totalRestoredFromIdbCount: this.totalRestoredFromIdbCount,
      deduplicatedRequestCount: this.deduplicatedRequestCount,
    };
  }

  /**
   * Queues a chunk for deterministic generation if not already generated/queued/in-flight.
   * Duplicate requests for the same (cx, cy) are coalesced cleanly.
   */
  public requestChunkGeneration(
    cx: number,
    cy: number,
    priority: number = 100
  ): 'QUEUED' | 'ALREADY_READY' | 'DEDUPLICATED_QUEUED' | 'DEDUPLICATED_IN_FLIGHT' {
    const key = getChunkKey(cx, cy);
    const existing = this.chunkWorld.getChunk(cx, cy);
    if (existing && existing.generated) {
      this.pendingQueue.delete(key);
      return 'ALREADY_READY';
    }
    if (this.generatingKeys.has(key)) {
      this.deduplicatedRequestCount++;
      return 'DEDUPLICATED_IN_FLIGHT';
    }
    const queued = this.pendingQueue.get(key);
    if (queued) {
      if (priority < queued.priority) {
        queued.priority = priority;
      }
      this.deduplicatedRequestCount++;
      return 'DEDUPLICATED_QUEUED';
    }
    this.pendingQueue.set(key, { key, cx: Math.floor(cx), cy: Math.floor(cy), priority });
    return 'QUEUED';
  }

  /**
   * Synchronously generates a single missing chunk while guaranteeing:
   * - Already generated / restored chunks are never overwritten.
   * - Concurrent / duplicate invocations for the same chunk do not run twice.
   * - Failures do not leave partial chunks marked generated in ChunkWorld.
   */
  public generateChunkNow(
    cx: number,
    cy: number,
    options?: { fromRestoreFallback?: boolean }
  ): ChunkGenerationOutcome {
    const ncx = Math.floor(cx);
    const ncy = Math.floor(cy);
    const key = getChunkKey(ncx, ncy);

    const existing = this.chunkWorld.getChunk(ncx, ncy);
    if (existing && existing.generated) {
      this.pendingQueue.delete(key);
      this.failedErrors.delete(key);
      return { key, cx: ncx, cy: ncy, status: 'ALREADY_READY', chunk: existing };
    }

    if (
      this.generatingKeys.has(key) ||
      (!options?.fromRestoreFallback && this.restoringKeys.has(key))
    ) {
      this.deduplicatedRequestCount++;
      return { key, cx: ncx, cy: ncy, status: 'DEDUPLICATED_IN_FLIGHT' };
    }

    this.pendingQueue.delete(key);
    this.generatingKeys.add(key);

    try {
      const result = this.chunkWorld.generateChunkIfMissing(ncx, ncy);
      if (!validateGeneratedChunkIntegrity(result.chunk)) {
        throw new Error(`Generated chunk (${ncx}, ${ncy}) failed buffer integrity validation.`);
      }
      this.failedErrors.delete(key);
      this.touchChunkAccess(ncx, ncy);
      if (result.created) {
        this.totalGeneratedCount++;
        return { key, cx: ncx, cy: ncy, status: 'GENERATED', chunk: result.chunk };
      }
      return { key, cx: ncx, cy: ncy, status: 'ALREADY_READY', chunk: result.chunk };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.failedErrors.set(key, message);
      return { key, cx: ncx, cy: ncy, status: 'FAILED', error: message };
    } finally {
      this.generatingKeys.delete(key);
    }
  }

  /**
   * Async coalescing wrapper so callers requesting the same chunk concurrently share a single run.
   */
  public requestChunkAsync(cx: number, cy: number): Promise<ChunkGenerationOutcome> {
    const ncx = Math.floor(cx);
    const ncy = Math.floor(cy);
    const key = getChunkKey(ncx, ncy);

    const existing = this.chunkWorld.getChunk(ncx, ncy);
    if (existing && existing.generated) {
      this.touchChunkAccess(ncx, ncy);
      return Promise.resolve({
        key,
        cx: ncx,
        cy: ncy,
        status: 'ALREADY_READY',
        chunk: existing,
      });
    }

    const inFlight = this.inFlightPromises.get(key);
    if (inFlight) {
      this.deduplicatedRequestCount++;
      return inFlight;
    }

    const promise = Promise.resolve().then(() => {
      try {
        return this.generateChunkNow(ncx, ncy);
      } finally {
        this.inFlightPromises.delete(key);
      }
    });
    this.inFlightPromises.set(key, promise);
    return promise;
  }

  /**
   * Async coalescing restore wrapper:
   * - Concurrent revisit/restore requests for the same (cx, cy) share one IndexedDB/generator run.
   * - Never overwrites an already-loaded chunk.
   * - Propagates corruption errors and records FAILED state without falling back to regeneration.
   */
  public requestChunkRestoreAsync(
    cx: number,
    cy: number,
    resolver: () => Promise<{ source: 'MEMORY' | 'INDEXED_DB' | 'GENERATOR'; chunk: ChunkData }>
  ): Promise<ChunkRestoreOutcome> {
    const ncx = Math.floor(cx);
    const ncy = Math.floor(cy);
    const key = getChunkKey(ncx, ncy);

    const existing = this.chunkWorld.getChunk(ncx, ncy);
    if (existing && existing.generated && !existing.unloaded) {
      this.touchChunkAccess(ncx, ncy);
      this.failedErrors.delete(key);
      return Promise.resolve({
        key,
        cx: ncx,
        cy: ncy,
        status: 'ALREADY_READY',
        source: 'MEMORY',
        chunk: existing,
      });
    }

    const existingInFlight = this.restoreInFlightPromises.get(key);
    if (existingInFlight) {
      this.deduplicatedRequestCount++;
      return existingInFlight;
    }

    this.pendingQueue.delete(key);
    this.restoringKeys.add(key);

    const promise = Promise.resolve()
      .then(async (): Promise<ChunkRestoreOutcome> => {
        const res = await resolver();
        this.failedErrors.delete(key);
        this.unloadCandidates.delete(key);
        if (res.source === 'INDEXED_DB') {
          this.totalRestoredFromIdbCount++;
        }
        this.touchChunkAccess(ncx, ncy);
        return {
          key,
          cx: ncx,
          cy: ncy,
          status: res.source === 'MEMORY' ? 'ALREADY_READY' : 'RESTORED',
          source: res.source,
          chunk: res.chunk,
        };
      })
      .catch((err) => {
        const msg = err instanceof Error ? err.message : String(err);
        this.failedErrors.set(key, msg);
        throw err;
      })
      .finally(() => {
        this.restoringKeys.delete(key);
        this.restoreInFlightPromises.delete(key);
      });

    this.restoreInFlightPromises.set(key, promise);
    return promise;
  }

  /**
   * Updates the streaming window around player and camera:
   * - Prioritizes immediate player chunk, camera visible chunks, and prefetch ring.
   * - Respects legacy bounds when restrictToBounds=true (protecting 640x640 borders).
   * - Caps synchronous generation per tick to prevent frame stutters.
   * - Evaluates unload candidates safely without deleting loaded chunks.
   */
  public updateStreamingWindow(input: ChunkStreamingUpdateInput): ChunkStreamingUpdateSummary {
    const legacyCoreX = input.legacyCoreX ?? LEGACY_CORE_X;
    const legacyCoreY = input.legacyCoreY ?? LEGACY_CORE_Y;
    const restrictToBounds = input.restrictToBounds ?? false;
    const maxPerTick = Math.max(0, input.maxGenerationsPerTick ?? DEFAULT_MAX_GENERATIONS_PER_TICK);

    const radii = computeStreamingRadii({
      canvasWidth: input.canvasWidth,
      canvasHeight: input.canvasHeight,
      zoom: input.zoom,
    });
    this.lastRadii = radii;

    const playerChunkTile = worldTileToChunkTile(
      Math.floor(input.playerX),
      Math.floor(input.playerY),
      input.coordinateSpace,
      legacyCoreX,
      legacyCoreY
    );
    const playerChunkCoord = worldToChunkCoord(playerChunkTile.tx, playerChunkTile.ty);
    const pcx = playerChunkCoord.cx;
    const pcy = playerChunkCoord.cy;
    this.lastPlayerChunk = { cx: pcx, cy: pcy };

    const activeBounds = restrictToBounds ? input.bounds ?? null : null;
    const visTileRange: VisibleTileRange = computeVisibleTileRange(
      input.cameraX,
      input.cameraY,
      input.canvasWidth,
      input.canvasHeight,
      input.zoom,
      activeBounds,
      1 + DEFAULT_LIGHT_PADDING_TILES
    );
    const visibleChunkRange = computeVisibleChunkRange(
      visTileRange,
      input.coordinateSpace,
      legacyCoreX,
      legacyCoreY
    );
    this.lastVisibleChunkRange = visibleChunkRange;

    const memoryPolicy = computeChunkMemoryPolicy({
      radii,
      visibleChunkRange,
      protectLegacy400Chunks: this.protectLegacy400Chunks,
      loadedLegacy400Count: this.countLoadedLegacy400Chunks(),
      maxLoadedChunksOverride: this.maxLoadedChunksOverride,
      maxMemoryBytesOverride: this.maxMemoryBytesOverride,
    });
    this.lastMemoryPolicy = memoryPolicy;

    const isChunkAllowedByBounds = (cx: number, cy: number): boolean => {
      if (!restrictToBounds || !input.bounds) return true;
      const minChunkTile = worldTileToChunkTile(
        input.bounds.minTx,
        input.bounds.minTy,
        input.coordinateSpace,
        legacyCoreX,
        legacyCoreY
      );
      const maxChunkTile = worldTileToChunkTile(
        input.bounds.maxTx,
        input.bounds.maxTy,
        input.coordinateSpace,
        legacyCoreX,
        legacyCoreY
      );
      const minC = worldToChunkCoord(minChunkTile.tx, minChunkTile.ty);
      const maxC = worldToChunkCoord(maxChunkTile.tx, maxChunkTile.ty);
      return cx >= minC.cx && cx <= maxC.cx && cy >= minC.cy && cy <= maxC.cy;
    };

    let reusedReadyCount = 0;
    const generatedThisTick: ChunkData[] = [];
    const failedThisTick: Array<{ key: string; cx: number; cy: number; error: string }> = [];
    const pendingRestoreKeys: ChunkStreamRequest[] = [];

    if (this.allowGeneration) {
      // 1. Ensure camera visible range + player generation radius are queued with priority
      const minGenCx = Math.min(visibleChunkRange.minCx, pcx - radii.generationRadiusChunks);
      const maxGenCx = Math.max(visibleChunkRange.maxCx, pcx + radii.generationRadiusChunks);
      const minGenCy = Math.min(visibleChunkRange.minCy, pcy - radii.generationRadiusChunks);
      const maxGenCy = Math.max(visibleChunkRange.maxCy, pcy + radii.generationRadiusChunks);

      // Clear stale far requests no longer in current window
      for (const [qKey, req] of this.pendingQueue.entries()) {
        if (
          req.cx < minGenCx - 1 ||
          req.cx > maxGenCx + 1 ||
          req.cy < minGenCy - 1 ||
          req.cy > maxGenCy + 1
        ) {
          this.pendingQueue.delete(qKey);
        }
      }

      for (let cy = minGenCy; cy <= maxGenCy; cy++) {
        for (let cx = minGenCx; cx <= maxGenCx; cx++) {
          if (!isChunkAllowedByBounds(cx, cy)) continue;
          const existing = this.chunkWorld.getChunk(cx, cy);
          if (existing && existing.generated) {
            reusedReadyCount++;
            this.pendingQueue.delete(existing.key);
            this.touchChunkAccess(cx, cy);
            continue;
          }

          const key = getChunkKey(cx, cy);
          const distPlayer = Math.max(Math.abs(cx - pcx), Math.abs(cy - pcy));
          const inCameraView =
            cx >= visibleChunkRange.minCx &&
            cx <= visibleChunkRange.maxCx &&
            cy >= visibleChunkRange.minCy &&
            cy <= visibleChunkRange.maxCy;
          // Immediate priority for player's chunk & direct neighbors, then camera view, then ring
          const priority =
            distPlayer === 0
              ? 0
              : distPlayer <= 1
                ? 1
                : inCameraView
                  ? 10 + distPlayer
                  : 100 + distPlayer;

          // If chunk already has persisted IndexedDB data or an active async restore,
          // DO NOT regenerate synchronously with ChunkGenerator — schedule async restore instead!
          if (input.persistedChunkKeys?.has(key) || this.restoringKeys.has(key)) {
            this.pendingQueue.delete(key);
            if (!this.restoringKeys.has(key) && !this.failedErrors.has(key)) {
              pendingRestoreKeys.push({ key, cx, cy, priority });
            }
            continue;
          }
          if (this.failedErrors.has(key)) {
            continue;
          }

          this.requestChunkGeneration(cx, cy, priority);
        }
      }

      pendingRestoreKeys.sort((a, b) => a.priority - b.priority);

      // 2. Always guarantee player's immediate chunk & 1-ring exist cleanly for physics/collision
      const urgentImmediate: ChunkStreamRequest[] = [];
      const deferredQueue: ChunkStreamRequest[] = [];
      for (const req of this.pendingQueue.values()) {
        if (input.persistedChunkKeys?.has(req.key) || this.restoringKeys.has(req.key)) {
          this.pendingQueue.delete(req.key);
          continue;
        }
        if (req.priority <= 1) {
          urgentImmediate.push(req);
        } else {
          deferredQueue.push(req);
        }
      }
      urgentImmediate.sort((a, b) => a.priority - b.priority);
      deferredQueue.sort((a, b) => a.priority - b.priority);

      if (maxPerTick > 0) {
        for (const req of urgentImmediate) {
          const outcome = this.generateChunkNow(req.cx, req.cy);
          if (outcome.status === 'GENERATED' && outcome.chunk) {
            generatedThisTick.push(outcome.chunk);
          } else if (outcome.status === 'FAILED') {
            failedThisTick.push({
              key: outcome.key,
              cx: outcome.cx,
              cy: outcome.cy,
              error: outcome.error ?? 'Unknown generation error',
            });
          }
        }

        const remainingBudget = Math.max(0, maxPerTick - generatedThisTick.length);
        for (let i = 0; i < Math.min(remainingBudget, deferredQueue.length); i++) {
          const req = deferredQueue[i];
          const outcome = this.generateChunkNow(req.cx, req.cy);
          if (outcome.status === 'GENERATED' && outcome.chunk) {
            generatedThisTick.push(outcome.chunk);
          } else if (outcome.status === 'FAILED') {
            failedThisTick.push({
              key: outcome.key,
              cx: outcome.cx,
              cy: outcome.cy,
              error: outcome.error ?? 'Unknown generation error',
            });
          }
        }
      }
    }

    // 3. Evaluate unload candidates safely
    this.evaluateUnloadCandidates({
      pcx,
      pcy,
      retentionRadiusChunks: radii.retentionRadiusChunks,
      visibleChunkRange,
      saveInFlight: input.saveInFlight ?? false,
      activeEntityChunkKeys: input.activeEntityChunkKeys,
      persistentStateChunkKeys: input.persistentStateChunkKeys,
      externalPinnedChunkKeys: input.externalPinnedChunkKeys,
      persistedChunkKeys: input.persistedChunkKeys,
    });

    const overMemoryBudgetChunks = Math.max(
      0,
      this.chunkWorld.getLoadedChunkCount() - memoryPolicy.maxLoadedChunks
    );

    return {
      radii,
      memoryPolicy,
      playerChunk: { cx: pcx, cy: pcy },
      visibleChunkRange,
      queuedCount: this.pendingQueue.size,
      pendingRestoreKeys,
      generatedThisTick,
      failedThisTick,
      reusedReadyCount,
      unloadCandidateCount: this.unloadCandidates.size,
      overMemoryBudgetChunks,
    };
  }

  public refreshUnloadEvaluations(input: {
    playerX: number;
    playerY: number;
    cameraX: number;
    cameraY: number;
    canvasWidth: number;
    canvasHeight: number;
    zoom: number;
    coordinateSpace: CoordinateSpace;
    legacyCoreX?: number;
    legacyCoreY?: number;
    bounds?: WorldBounds | null;
    restrictToBounds?: boolean;
    saveInFlight?: boolean;
    activeEntityChunkKeys?: ReadonlySet<string>;
    persistentStateChunkKeys?: ReadonlySet<string>;
    externalPinnedChunkKeys?: ReadonlySet<string>;
    persistedChunkKeys?: ReadonlySet<string>;
  }): void {
    const legacyCoreX = input.legacyCoreX ?? LEGACY_CORE_X;
    const legacyCoreY = input.legacyCoreY ?? LEGACY_CORE_Y;
    const restrictToBounds = input.restrictToBounds ?? false;
    const radii = computeStreamingRadii({
      canvasWidth: input.canvasWidth,
      canvasHeight: input.canvasHeight,
      zoom: input.zoom,
    });
    const playerChunkTile = worldTileToChunkTile(
      Math.floor(input.playerX),
      Math.floor(input.playerY),
      input.coordinateSpace,
      legacyCoreX,
      legacyCoreY
    );
    const playerChunkCoord = worldToChunkCoord(playerChunkTile.tx, playerChunkTile.ty);
    const activeBounds = restrictToBounds ? input.bounds ?? null : null;
    const visTileRange = computeVisibleTileRange(
      input.cameraX,
      input.cameraY,
      input.canvasWidth,
      input.canvasHeight,
      input.zoom,
      activeBounds,
      1 + DEFAULT_LIGHT_PADDING_TILES
    );
    const visibleChunkRange = computeVisibleChunkRange(
      visTileRange,
      input.coordinateSpace,
      legacyCoreX,
      legacyCoreY
    );
    this.evaluateUnloadCandidates({
      pcx: playerChunkCoord.cx,
      pcy: playerChunkCoord.cy,
      retentionRadiusChunks: radii.retentionRadiusChunks,
      visibleChunkRange,
      saveInFlight: input.saveInFlight ?? false,
      activeEntityChunkKeys: input.activeEntityChunkKeys,
      persistentStateChunkKeys: input.persistentStateChunkKeys,
      externalPinnedChunkKeys: input.externalPinnedChunkKeys,
      persistedChunkKeys: input.persistedChunkKeys,
    });
  }

  private evaluateUnloadCandidates(params: {
    pcx: number;
    pcy: number;
    retentionRadiusChunks: number;
    visibleChunkRange: VisibleChunkRange;
    saveInFlight: boolean;
    activeEntityChunkKeys?: ReadonlySet<string>;
    persistentStateChunkKeys?: ReadonlySet<string>;
    externalPinnedChunkKeys?: ReadonlySet<string>;
    persistedChunkKeys?: ReadonlySet<string>;
  }): void {
    this.unloadCandidates.clear();
    this.lastEvaluatedStates.clear();

    for (const chunk of this.chunkWorld.getAllChunks()) {
      this.ensureLruEntry(chunk.key);
      const blockedReasons: UnloadBlockerReason[] = [];
      const dist = Math.max(Math.abs(chunk.cx - params.pcx), Math.abs(chunk.cy - params.pcy));

      if (this.generatingKeys.has(chunk.key) || this.restoringKeys.has(chunk.key)) {
        blockedReasons.push('GENERATING');
      }
      if (this.protectLegacy400Chunks && isLegacy400Chunk(chunk.cx, chunk.cy)) {
        blockedReasons.push('PROTECTED_LEGACY_CHUNK');
      }
      if (dist <= params.retentionRadiusChunks) {
        blockedReasons.push('NEAR_PLAYER');
      }
      if (
        chunk.cx >= params.visibleChunkRange.minCx - 1 &&
        chunk.cx <= params.visibleChunkRange.maxCx + 1 &&
        chunk.cy >= params.visibleChunkRange.minCy - 1 &&
        chunk.cy <= params.visibleChunkRange.maxCy + 1
      ) {
        blockedReasons.push('IN_CAMERA_VIEW');
      }
      if (chunk.dirty) {
        blockedReasons.push('DIRTY_UNSAVED');
      }
      if (params.saveInFlight) {
        blockedReasons.push('SAVE_IN_FLIGHT');
      }
      if (params.activeEntityChunkKeys?.has(chunk.key)) {
        blockedReasons.push('ACTIVE_ENTITY');
      }
      const hasLiveMeta = params.persistentStateChunkKeys?.has(chunk.key) ?? false;
      const isPersisted = params.persistedChunkKeys?.has(chunk.key) ?? false;
      const hasUnpersistedExploration = hasAnyExploredTile(chunk) && !isPersisted;
      if (hasLiveMeta || hasUnpersistedExploration) {
        blockedReasons.push('HAS_PERSISTENT_STATE');
      }
      if (
        this.externalPins.has(chunk.key) ||
        params.externalPinnedChunkKeys?.has(chunk.key)
      ) {
        blockedReasons.push('EXTERNAL_PIN');
      }

      const info: UnloadCandidateInfo = {
        key: chunk.key,
        cx: chunk.cx,
        cy: chunk.cy,
        distanceFromPlayerChunks: dist,
        eligible: blockedReasons.length === 0,
        blockedReasons,
        hasLivePersistentMetadata: hasLiveMeta,
      };
      this.lastEvaluatedStates.set(chunk.key, info);
      if (info.eligible) {
        this.unloadCandidates.set(chunk.key, info);
      }
    }
  }
}
