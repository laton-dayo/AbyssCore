import {
  createDeterministicChunkGenerator,
  sampleBaseTerrainTileAndFloor,
} from './chunkGenerator';
import {
  ChunkLruMetadata,
  ChunkMemoryPolicy,
  ChunkRestoreOutcome,
  ChunkStreamRequest,
  ChunkStreamingManager,
  ChunkStreamingUpdateSummary,
  UnloadBlockerReason,
  computeStreamingRadii,
  isLegacy400Chunk,
} from './chunkStreaming';
import { ChunkTileAccess } from './chunkTileAccess';
import { CHUNK_SIZE, ChunkData, ChunkWorld, getChunkKey, worldToChunkCoord } from './chunkWorld';
import {
  COOKING_DURATION_SEC,
  canSlotsStack,
  cloneDishData,
  cloneInventorySlot,
  getIngredientCategory,
  isCookableIngredient,
  parseRecipeKey,
  resolveCookedDish,
} from './cooking';
import {
  ANVIL_TIERS,
  BEARDED_MERCHANT_OFFERS,
  CLOAKED_MERCHANT_OFFERS,
  FurnaceSmeltRule,
  getFurnaceSmeltRule,
  getFurnaceStationForTile,
  isFurnaceStation,
  ITEMS,
  RECIPES,
  STATION_INFO,
  TILE_SPECS,
  WORKBENCH_TIERS,
} from './items';
import { DEFAULT_KEYBINDINGS, KeyBindings } from './keybindings';
import {
  LEGACY_CORE_X,
  LEGACY_CORE_Y,
  LegacyWorldAdapter,
  NEW_CORE_X,
  NEW_CORE_Y,
  Point2D,
  TileCoord2D,
} from './legacyWorldAdapter';
import {
  CoordinateSpace,
  applyConvertedWorldMetadata,
  convertLegacyMetadataBundle,
} from './legacyWorldMetadataAdapter';
import {
  CameraViewport,
  ChunkRenderCache,
  VisibleChunkRange,
  VisibleTileRange,
  WorldBounds,
  canvasToWorldPos,
  chunkPosToWorldPos,
  computeCameraViewport,
  computeMinimapVisibleTileRange,
  computeVisibleChunkRange,
  computeVisibleTileRange,
  computeWorldMapVisibleTileRange,
  getMinimapOrigin,
  getWorldBounds,
  minimapToWorldPos,
  stepCameraFollow,
  worldMapScreenToWorldTile,
  worldPosToChunkPos,
  worldTileToChunkTile,
  worldToCanvasPos,
  worldToMinimapPos,
  worldToWorldMapScreen,
} from './viewportCoords';
import {
  canItemFitPouchCategory,
  createDefaultPetState,
  createDefaultSouls,
  getEarnedPetPointsForLevel,
  getPetBonuses,
  getPetExpForNextLevel,
  getSpentPetPoints,
  MAX_PET_LEVEL,
  normalizePetState,
  normalizeSouls,
  PET_SKILL_MAX_RANK,
  RESET_ANCIENT_COIN_COST,
} from './petAndSouls';
import {
  applyDurabilityLoss,
  canSalvageItem,
  createSlotWithDurability,
  extractEquipMeta,
  getEffectiveItemStats,
  getReinforceEligibilityAndCost,
  getRepairEligibilityAndCost,
  getSlotDurabilityState,
  rollSalvageYield,
} from './salvage';
import {
  canUnlockTalent,
  createDefaultSkills,
  getEarnedSkillPointsForLevel,
  getSkillExpForNextLevel,
  getSpentSkillPoints,
  getSumSkillLevelsAboveOne,
  getTalentRank,
  getTotalSkillPoints,
  MAX_SKILL_LEVEL,
  normalizeSkills,
  SKILL_DEFINITIONS,
  SKILL_TREES,
  SkillId,
} from './skills';
import { DEBUG_CHEST_KEY } from './debugChest';
import { isDevModeEnabled } from './devMode';
import { sound } from './sound';
import {
  CookingPotRenderVisualState,
  FurnaceRenderVisualState,
  RenderWorldSnapshot,
} from './renderer/RenderWorldSnapshot';
import {
  WorldRenderer,
  computeCookingPotLightSpec,
  computeFurnaceLightSpec,
} from './renderer/WorldRenderer';
import {
  getActiveV3StoreDriver,
  hasCustomV2StoreDriver,
  hasCustomV3StoreDriver,
  hasNativeIndexedDB,
  shouldUseV3Persistence,
} from './indexedDbSaveStore';
import {
  ChunkEncodeCache,
  LoadGameResult,
  createEmptyEquipment,
  decodeAndValidateStoredChunkV3,
  discardCorruptedV2SaveAsync,
  discardCorruptedV3SaveAsync,
  generateWorldId,
  loadGameFromStorageAsync,
  loadGameFromStorageSyncFallback,
  normalizeDiscoveredRecipes,
  normalizeUnlockedWorkbenches,
  recoverV2FromV1BackupAsync,
  recoverV3FromBackupAsync,
  resolveChunkV3Async,
  saveGameV2SyncMemoryFallback,
  saveGameV2ToStorageAsync,
  saveGameV3ToStorageAsync,
  saveSingleChunkV3Async,
} from './storage';
import {
  ActiveCookingPotView,
  ActiveFurnaceView,
  ActiveSalvageStationView,
  BiomeType,
  ChestData,
  CookedDishData,
  CookingPotData,
  CraftingStation,
  CraftRecipe,
  CropType,
  DroppedItem,
  EnemyEntity,
  EnemyType,
  EquipItemMeta,
  EquipmentLoadout,
  EquipmentSlotKey,
  EquipSlotType,
  FloatingText,
  FurnaceData,
  FurnaceStation,
  GamePhase,
  HudSnapshot,
  InventorySlot,
  ItemId,
  LegacyWorldData,
  LoadoutSlotKey,
  MapPin,
  Particle,
  PetSkillId,
  PlacedBomb,
  PlayerState,
  PouchIndex,
  ProjectileEntity,
  SalvageStationData,
  SoulId,
  StationRequirement,
  TileDamage,
  TileType,
  WeaponStyle,
  WorldData,
} from './types';
import {
  createEnemyInstance,
  generateWorld,
  getBiomeAt,
  getBiomeLabel,
  GHORM_ORBIT_RADIUS,
  GREAT_WALL_INNER,
  GREAT_WALL_OUTER,
  MALUGAZ_THRONE_HALF,
  MALUGAZ_THRONE_OFFSET_X,
  MALUGAZ_THRONE_OFFSET_Y,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from './worldGen';

export const TILE_PX = 32;
export const CHEST_CRAFT_RADIUS = 10;
export const CHEST_CRAFT_MAX_CHESTS = 20;

export const BASE_BUILDER_RESULT_IDS: ReadonlySet<ItemId> = new Set<ItemId>([
  'wood_wall',
  'stone_wall_item',
  'paintable_wall',
  'scarlet_wall',
  'coral_wall',
  'galaxite_wall',
  'gleam_wall',
  'glass_wall',
  'straw_bale_wall',
  'wood_floor',
  'stone_floor',
  'paintable_floor',
  'free_flooring',
  'scarlet_floor',
  'coral_floor',
  'galaxite_floor',
  'gleam_floor',
  'glass_floor',
  'woven_straw_floor',
  'lit_floor',
  'wood_bridge',
  'stone_bridge',
  'scarlet_bridge',
  'coral_bridge',
  'galaxite_bridge',
  'gleam_bridge',
  'glass_bridge',
  'wood_fence',
  'stone_fence',
  'scarlet_fence',
  'coral_fence',
  'galaxite_fence',
  'gleam_fence',
]);

export const INDUSTRY_SPECIALIST_RESULT_IDS: ReadonlySet<ItemId> = new Set<ItemId>([
  'electrical_wire',
  'rail',
  'conveyor_belt',
]);

export interface SafeUnloadResult {
  key: string;
  cx: number;
  cy: number;
  unloaded: boolean;
  abortedReason?:
    | 'ENGINE_UNINITIALIZED'
    | 'CHUNK_NOT_IN_MEMORY'
    | 'UNLOAD_LOCKED'
    | 'NOT_ELIGIBLE'
    | 'ACTIVITY_REAPPEARED'
    | 'SAVE_FAILED'
    | 'REVISION_CHANGED_AFTER_SAVE'
    | 'STILL_DIRTY_AFTER_SAVE'
    | 'V3_PERSISTENCE_UNAVAILABLE'
    | 'NOT_CONFIRMED_IN_INDEXEDDB'
    | 'ACTIVE_RENDER_REFERENCE';
  blockedReasons?: UnloadBlockerReason[];
}

export class GameEngine {
  public world!: WorldData;
  public player!: PlayerState;
  public enemies: EnemyEntity[] = [];
  public projectiles: ProjectileEntity[] = [];
  public drops: DroppedItem[] = [];
  public particles: Particle[] = [];
  public furnaceSmokeParticles: Particle[] = [];
  public floatingTexts: FloatingText[] = [];
  public tileDamages: Map<string, TileDamage> = new Map();
  public placedBombs: PlacedBomb[] = [];

  public keys: Set<string> = new Set();
  public keyBindings: KeyBindings = { ...DEFAULT_KEYBINDINGS };
  public torchFocusActive = false;
  public mouseScreenX = 0;
  public mouseScreenY = 0;
  public mouseWorldX: number;
  public mouseWorldY: number;
  public mouseLeftDown = false;
  public mouseRightJustPressed = false;

  public cameraX: number;
  public cameraY: number;
  public shakeTime = 0;
  public shakeIntensity = 0;
  public elapsedTime = 0;
  public walkPhase = 0;
  private autoSaveTimer = 0;
  private enemySpawnTimer = 0;
  private bannerTimer = 0;
  public bannerText: string | null = null;
  private discoveredBosses: Set<string> = new Set();

  private hudSyncTimer = 0;
  private onHudUpdate: (hud: HudSnapshot) => void;
  private onOpenChest: (chestKey: string) => void;
  private onOpenCrafting: (station: CraftingStation) => void;
  private onOpenMerchant?: (kind: 'BEARDED' | 'CLOAKED') => void;
  private onGameOver: () => void;

  public activeStationTile: { tx: number; ty: number; station: CraftingStation } | null = null;
  private skylightsSet: Set<string> = new Set();
  public debugItemsGrantedInSession = false;

  // Wall verification scene (dev-mode only). When set, places test walls and
  // positions the player for occlusion verification. Does not affect save data.
  public wallVerificationPattern: 'none' | 'single' | 'horizontal' | 'vertical' | 'l-shape' | 'chunk-boundary' = 'none';
  private _wallVerificationAnchorTx = 0;
  private _wallVerificationAnchorTy = 0;

  public setupWallVerification(pattern: 'none' | 'single' | 'horizontal' | 'vertical' | 'l-shape' | 'chunk-boundary'): void {
    if (!isDevModeEnabled()) return;
    this.wallVerificationPattern = pattern;
    if (pattern === 'none') {
      this.clearWallVerification();
      return;
    }
    // Use a safe area near the core for verification scenes
    const { cx, cy } = this.getCoreCenter();
    this._wallVerificationAnchorTx = cx;
    this._wallVerificationAnchorTy = cy;

    // Clear a verification area (stone floor)
    const minTx = this._wallVerificationAnchorTx - 12;
    const maxTx = this._wallVerificationAnchorTx + 12;
    const minTy = this._wallVerificationAnchorTy - 12;
    const maxTy = this._wallVerificationAnchorTy + 12;
    for (let ty = minTy; ty <= maxTy; ty++) {
      for (let tx = minTx; tx <= maxTx; tx++) {
        this.setTile(tx, ty, TileType.STONE_FLOOR);
        this.setBaseFloor(tx, ty, TileType.STONE_FLOOR);
        this.setExplored(tx, ty, 1);
      }
    }

    // Position player at center of verification area
    this.player.x = this._wallVerificationAnchorTx + 0.5;
    this.player.y = this._wallVerificationAnchorTy + 2.5;
    this.cameraX = this.player.x;
    this.cameraY = this.player.y;

    // Place walls according to pattern
    const ax = this._wallVerificationAnchorTx;
    const ay = this._wallVerificationAnchorTy;
    if (pattern === 'single') {
      this.setTile(ax, ay, TileType.STONE_WALL);
    } else if (pattern === 'horizontal') {
      for (let dx = -3; dx <= 3; dx++) this.setTile(ax + dx, ay, TileType.STONE_WALL);
    } else if (pattern === 'vertical') {
      for (let dy = -3; dy <= 3; dy++) this.setTile(ax, ay + dy, TileType.STONE_WALL);
    } else if (pattern === 'l-shape') {
      this.setTile(ax, ay, TileType.STONE_WALL);
      this.setTile(ax + 1, ay, TileType.STONE_WALL);
      this.setTile(ax + 2, ay, TileType.STONE_WALL);
      this.setTile(ax + 2, ay + 1, TileType.STONE_WALL);
      this.setTile(ax + 2, ay + 2, TileType.STONE_WALL);
    } else if (pattern === 'chunk-boundary') {
      // Chunk size is 32. Place walls straddling cx=0/1 boundary at tx=31/32.
      const btx = 31;
      const bty = ay;
      this.setTile(btx, bty, TileType.STONE_WALL);
      this.setTile(btx + 1, bty, TileType.STONE_WALL);
      // Also a second row south for approach
      this.setTile(btx, bty + 1, TileType.STONE_WALL);
      this.setTile(btx + 1, bty + 1, TileType.STONE_WALL);
      this.player.x = btx + 1.5;
      this.player.y = bty + 2.5;
      this.cameraX = this.player.x;
      this.cameraY = this.player.y;
    }
  }

  public clearWallVerification(): void {
    this.wallVerificationPattern = 'none';
  }

  public getWallVerificationPattern(): 'none' | 'single' | 'horizontal' | 'vertical' | 'l-shape' | 'chunk-boundary' {
    return this.wallVerificationPattern;
  }

  private worldRenderer = new WorldRenderer();
  private renderFurnaceVisualStates = new Map<string, FurnaceRenderVisualState>();
  private renderCookingPotVisualStates = new Map<string, CookingPotRenderVisualState>();
  private mapColorLut: Uint32Array | null = null;
  private minimapOffscreen: HTMLCanvasElement | null = null;
  private minimapImageData: ImageData | null = null;
  private worldMapOffscreen: HTMLCanvasElement | null = null;
  private worldMapImageData: ImageData | null = null;
  private lastMinimapChunkLookups = 0;
  private lastWorldMapChunkLookups = 0;
  private walkDustTimer = 0;
  private furnaceVisualTime = 0;
  private furnaceSmokeTimers: Map<string, number> = new Map();
  private cookingSteamTimers: Map<string, number> = new Map();
  private hungerWarned = false;
  private runningDistanceAccum = 0;
  private movingTimer = 0;
  private continuousMoveTimer = 0;
  private stationaryTimer = 0;
  private dashSpeedBuffTimer = 0;
  private mineRunBuffTimer = 0;
  private mineAlloyBuffTimer = 0;
  private meleeAngerStacks = 0;
  private meleeAngerTimer = 0;
  private meleeFuryTimer = 0;
  private meleeStubbornTargetId: string | null = null;
  private meleeStubbornStacks = 0;
  private rangeMomentumStacks = 0;
  private rangeMomentumTimer = 0;
  private rangeWeaknessTimer = 0;
  private rangeChargeMeleeTimer = 0;
  private lingeringHealRemaining = 0;
  private lingeringHealTick = 0;
  private fireHazardCooldown = 0;
  private malugazOutOfArenaTimer = 0;
  private enemyPoisonMap: Map<string, number> = new Map();
  private enemySlowMap: Map<string, number> = new Map();
  private enemyStunMap: Map<string, number> = new Map();
  private enemyBurnMap: Map<string, number> = new Map();
  private enemySpikeCooldownMap: Map<string, number> = new Map();
  private turretCooldownMap: Map<string, number> = new Map();
  private lastPressurePlateKey: string | null = null;
  private placedTilesSet: Set<string> = new Set();
  private chunkWorld: ChunkWorld | null = null;
  private chunkTileAccess: ChunkTileAccess | null = null;
  private chunkStreaming: ChunkStreamingManager | null = null;
  private legacyWorldAdapter: LegacyWorldAdapter | null = null;
  private chunkEncodeCache = new ChunkEncodeCache();
  private trackedRenderCaches = new Set<WeakRef<ChunkRenderCache>>();
  private dynamicWorldBounds = true;
  private worldId: string = generateWorldId();
  private saveGeneration = 0;
  private persistedChunkKeys: Set<string> = new Set();
  private hasWrittenV3Baseline = false;
  private saveInFlight = false;
  private saveQueueTail: Promise<boolean> = Promise.resolve(true);
  private pendingSaveBatchPromise: Promise<boolean> | null = null;
  private pendingSingleChunkSaves = new Map<string, Promise<boolean>>();
  private pendingChunkUnloads = new Map<string, Promise<SafeUnloadResult>>();
  private unloadPassInFlight: Promise<SafeUnloadResult[]> | null = null;
  private lastAutoEvictNoProgressAtMs = 0;
  private lastAutoEvictNoProgressLoadedCount = -1;
  private lastStreamingCanvasWidth = 1280;
  private lastStreamingCanvasHeight = 720;
  private lastLoadResult: LoadGameResult | null = null;
  private readonly coordinateSpace: CoordinateSpace = 'CORE_CENTERED';

  // Cursor item for inventory drag/swap (managed cleanly via callbacks or React state)
  private idSeq = 1;

  constructor(callbacks: {
    onHudUpdate: (hud: HudSnapshot) => void;
    onOpenChest: (chestKey: string) => void;
    onOpenCrafting: (station: CraftingStation) => void;
    onOpenMerchant?: (kind: 'BEARDED' | 'CLOAKED') => void;
    onGameOver: () => void;
  }) {
    this.onHudUpdate = callbacks.onHudUpdate;
    this.onOpenChest = callbacks.onOpenChest;
    this.onOpenCrafting = callbacks.onOpenCrafting;
    this.onOpenMerchant = callbacks.onOpenMerchant;
    this.onGameOver = callbacks.onGameOver;
    const { cx, cy } = this.getCoreCenter();
    this.mouseWorldX = cx;
    this.mouseWorldY = cy;
    this.cameraX = cx;
    this.cameraY = cy;
  }

  public getCoordinateSpace(): CoordinateSpace {
    return this.coordinateSpace;
  }

  public resolveCoreCenterForSpace(space: CoordinateSpace): { cx: number; cy: number } {
    if (space === 'CORE_CENTERED') {
      return { cx: NEW_CORE_X, cy: NEW_CORE_Y };
    }
    return {
      cx: Math.floor((this.world?.width ?? WORLD_WIDTH) / 2),
      cy: Math.floor((this.world?.height ?? WORLD_HEIGHT) / 2),
    };
  }

  public getCoreCenter(): { cx: number; cy: number } {
    return this.resolveCoreCenterForSpace(this.coordinateSpace);
  }

  public getLegacyCoreCenter(): { cx: number; cy: number } {
    return {
      cx: LEGACY_CORE_X,
      cy: LEGACY_CORE_Y,
    };
  }

  public getWorldBounds(): WorldBounds {
    const w = this.world?.width ?? WORLD_WIDTH;
    const h = this.world?.height ?? WORLD_HEIGHT;
    const { cx, cy } = this.getLegacyCoreCenter();
    return getWorldBounds(w, h, this.coordinateSpace, cx, cy);
  }

  public worldToChunkPos(wx: number, wy: number): Point2D {
    const { cx, cy } = this.getLegacyCoreCenter();
    return worldPosToChunkPos(wx, wy, this.coordinateSpace, cx, cy);
  }

  public chunkToWorldPos(cx: number, cy: number): Point2D {
    const { cx: legacyCx, cy: legacyCy } = this.getLegacyCoreCenter();
    return chunkPosToWorldPos(cx, cy, this.coordinateSpace, legacyCx, legacyCy);
  }

  public worldToCanvasPos(
    wx: number,
    wy: number,
    canvasWidth: number,
    canvasHeight: number
  ): Point2D {
    const zoom = this.getCameraScale(canvasWidth, canvasHeight);
    return worldToCanvasPos(
      wx,
      wy,
      this.cameraX,
      this.cameraY,
      canvasWidth,
      canvasHeight,
      zoom,
      TILE_PX
    );
  }

  public canvasToWorldPos(
    sx: number,
    sy: number,
    canvasWidth: number,
    canvasHeight: number
  ): Point2D {
    const zoom = this.getCameraScale(canvasWidth, canvasHeight);
    return canvasToWorldPos(
      sx,
      sy,
      this.cameraX,
      this.cameraY,
      canvasWidth,
      canvasHeight,
      zoom,
      TILE_PX
    );
  }

  public worldToMinimapPos(
    wx: number,
    wy: number,
    minimapWidth: number,
    minimapHeight: number
  ): Point2D {
    const origin = getMinimapOrigin(this.player.x, this.player.y, minimapWidth, minimapHeight);
    return worldToMinimapPos(wx, wy, origin.tx, origin.ty);
  }

  public minimapToWorldPos(
    mx: number,
    my: number,
    minimapWidth: number,
    minimapHeight: number
  ): Point2D {
    const origin = getMinimapOrigin(this.player.x, this.player.y, minimapWidth, minimapHeight);
    return minimapToWorldPos(mx, my, origin.tx, origin.ty);
  }

  public worldToWorldMapPos(
    wx: number,
    wy: number,
    viewCenterX: number,
    viewCenterY: number,
    canvasWidth: number,
    canvasHeight: number,
    zoom: number
  ): Point2D {
    return worldToWorldMapScreen(wx, wy, viewCenterX, viewCenterY, canvasWidth, canvasHeight, zoom);
  }

  public worldMapToWorldTile(
    sx: number,
    sy: number,
    viewCenterX: number,
    viewCenterY: number,
    canvasWidth: number,
    canvasHeight: number,
    zoom: number
  ): TileCoord2D {
    return worldMapScreenToWorldTile(
      sx,
      sy,
      viewCenterX,
      viewCenterY,
      canvasWidth,
      canvasHeight,
      zoom
    );
  }

  public computeRenderRanges(
    canvasWidth: number,
    canvasHeight: number,
    padding: number = 1
  ): {
    bounds: WorldBounds;
    viewport: CameraViewport;
    tileRange: VisibleTileRange;
    chunkRange: VisibleChunkRange;
  } {
    const bounds = this.getWorldBounds();
    const activeBounds = this.dynamicWorldBounds ? null : bounds;
    const zoom = this.getCameraScale(canvasWidth, canvasHeight);
    const viewport = computeCameraViewport(
      this.cameraX,
      this.cameraY,
      canvasWidth,
      canvasHeight,
      zoom,
      0,
      0,
      TILE_PX
    );
    const tileRange = computeVisibleTileRange(
      this.cameraX,
      this.cameraY,
      canvasWidth,
      canvasHeight,
      zoom,
      activeBounds,
      padding,
      TILE_PX
    );
    const { cx, cy } = this.getLegacyCoreCenter();
    const chunkRange = computeVisibleChunkRange(tileRange, this.coordinateSpace, cx, cy);
    return { bounds, viewport, tileRange, chunkRange };
  }

  public createRenderChunkCache(tileRange: VisibleTileRange): ChunkRenderCache | null {
    if (!this.chunkWorld) return null;
    const bounds = this.getWorldBounds();
    const { cx, cy } = this.getLegacyCoreCenter();
    const cache = new ChunkRenderCache(this.chunkWorld, tileRange, {
      bounds,
      space: this.coordinateSpace,
      legacyCoreX: cx,
      legacyCoreY: cy,
      restrictToBounds: !this.dynamicWorldBounds,
      onChunkAccessed: (chunkX, chunkY) => {
        this.chunkStreaming?.touchChunkRendered(chunkX, chunkY);
      },
    });
    this.registerTrackedRenderCache(cache);
    return cache;
  }

  private registerTrackedRenderCache(cache: ChunkRenderCache): void {
    if (this.trackedRenderCaches.size > 16) {
      for (const ref of this.trackedRenderCaches) {
        const deref = ref.deref();
        if (!deref || deref.invalidated) {
          this.trackedRenderCaches.delete(ref);
        }
      }
    }
    this.trackedRenderCaches.add(new WeakRef(cache));
  }

  public getWorldRenderer(): WorldRenderer {
    return this.worldRenderer;
  }

  public invalidateChunkRenderCaches(cx: number, cy: number): void {
    for (const ref of this.trackedRenderCaches) {
      const cache = ref.deref();
      if (!cache || cache.invalidated) {
        this.trackedRenderCaches.delete(ref);
        continue;
      }
      cache.invalidateChunk(cx, cy);
    }
    this.worldRenderer.onChunkInvalidated(cx, cy);
  }

  public invalidateAllRenderCaches(): void {
    for (const ref of this.trackedRenderCaches) {
      const cache = ref.deref();
      if (cache) {
        cache.invalidateAll();
      }
    }
    this.trackedRenderCaches.clear();
    this.worldRenderer.dispose();
  }

  public createMinimapRenderCache(
    minimapWidth: number,
    minimapHeight: number
  ): ChunkRenderCache | null {
    if (!this.world) return null;
    this.requireChunkWorld('createMinimapRenderCache');
    const bounds = this.dynamicWorldBounds ? null : this.getWorldBounds();
    const { tx: originX, ty: originY } = getMinimapOrigin(
      this.player.x,
      this.player.y,
      minimapWidth,
      minimapHeight
    );
    const tileRange = computeMinimapVisibleTileRange(
      originX,
      originY,
      minimapWidth,
      minimapHeight,
      bounds
    );
    return this.createRenderChunkCache(tileRange);
  }

  public createWorldMapRenderCache(
    canvasWidth: number,
    canvasHeight: number,
    viewCenterX: number,
    viewCenterY: number,
    zoom: number,
    padding: number = 1
  ): { tileRange: VisibleTileRange; cache: ChunkRenderCache } | null {
    if (!this.world) return null;
    this.requireChunkWorld('createWorldMapRenderCache');
    const bounds = this.dynamicWorldBounds ? null : this.getWorldBounds();
    const tileRange = computeWorldMapVisibleTileRange(
      viewCenterX,
      viewCenterY,
      canvasWidth,
      canvasHeight,
      zoom,
      bounds,
      padding
    );
    const cache = this.createRenderChunkCache(tileRange);
    if (!cache) return null;
    return { tileRange, cache };
  }

  public getLastMapRenderChunkCounts(): { minimap: number; worldMap: number } {
    return {
      minimap: this.lastMinimapChunkLookups,
      worldMap: this.lastWorldMapChunkLookups,
    };
  }

  /**
   * Inspects chunk generation and tile state separately from TileType.DIRT_FLOOR (0).
   */
  public getRenderTileChunkState(tx: number, ty: number): {
    generated: boolean;
    tile: TileType | undefined;
    baseFloor: TileType | undefined;
    explored: boolean;
    reason?: 'OUT_OF_BOUNDS' | 'CHUNK_NOT_GENERATED';
  } {
    const access = this.requireChunkTileAccess('getRenderTileChunkState');
    if (!Number.isInteger(tx) || !Number.isInteger(ty)) {
      return {
        generated: false,
        tile: undefined,
        baseFloor: undefined,
        explored: false,
        reason: 'OUT_OF_BOUNDS',
      };
    }
    const { tx: ntx, ty: nty } = this.toChunkTileCoord(tx, ty);
    const tileRes = access.readTile(ntx, nty);
    if (!tileRes.ok) {
      return {
        generated: false,
        tile: undefined,
        baseFloor: undefined,
        explored: false,
        reason: tileRes.reason,
      };
    }
    const floorRes = access.readBaseFloor(ntx, nty);
    const expRes = access.readExplored(ntx, nty);
    return {
      generated: true,
      tile: tileRes.value,
      baseFloor: floorRes.value,
      explored: expRes.value === 1,
    };
  }

  public updateMouseWorldPosition(canvasWidth: number, canvasHeight: number): void {
    const pos = this.canvasToWorldPos(this.mouseScreenX, this.mouseScreenY, canvasWidth, canvasHeight);
    this.mouseWorldX = pos.x;
    this.mouseWorldY = pos.y;
  }

  private getCoreSpawnPos(): { x: number; y: number } {
    const { cx, cy } = this.getCoreCenter();
    return { x: cx + 0.5, y: cy + 2.5 };
  }

  private isNearCore(tx: number, ty: number, radius = 4): boolean {
    const { cx, cy } = this.getCoreCenter();
    return Math.hypot(tx - cx, ty - cy) <= radius;
  }

  private getBiomeAtTile(tx: number, ty: number): BiomeType {
    const { cx, cy } = this.getCoreCenter();
    return getBiomeAt(tx, ty, cx, cy);
  }

  private getMalugazThroneFallback(): { tx: number; ty: number } {
    const { cx, cy } = this.getCoreCenter();
    return {
      tx: cx + MALUGAZ_THRONE_OFFSET_X,
      ty: cy + MALUGAZ_THRONE_OFFSET_Y,
    };
  }

  private getGhormOrbitRadius(): number {
    return Math.min(GHORM_ORBIT_RADIUS, Math.floor(this.world.width * 0.39));
  }

  public getBeardedMerchantPos(): { x: number; y: number } {
    const { cx, cy } = this.getCoreCenter();
    return this.world?.beardedMerchantPos ?? { x: cx - 3.5, y: cy + 2.5 };
  }

  public getCloakedMerchantPos(): { x: number; y: number } {
    const { cx, cy } = this.getCoreCenter();
    return this.world?.cloakedMerchantPos ?? { x: cx + 3.5, y: cy + 2.5 };
  }

  public get merchantX(): number {
    return this.getBeardedMerchantPos().x;
  }

  public get merchantY(): number {
    return this.getBeardedMerchantPos().y;
  }

  public getChunkWorld(): ChunkWorld | null {
    return this.chunkWorld;
  }

  public getChunkTileAccess(): ChunkTileAccess | null {
    return this.chunkTileAccess;
  }

  public getChunkStreamingManager(): ChunkStreamingManager | null {
    return this.chunkStreaming;
  }

  public getWorldId(): string {
    return this.worldId;
  }

  public getSaveGeneration(): number {
    return this.saveGeneration;
  }

  public getPersistedChunkKeys(): ReadonlySet<string> {
    return this.persistedChunkKeys;
  }

  public isDynamicWorldBoundsEnabled(): boolean {
    return this.dynamicWorldBounds && this.coordinateSpace === 'CORE_CENTERED';
  }

  public setDynamicWorldBoundsEnabled(enabled: boolean): void {
    this.dynamicWorldBounds = enabled;
    if (this.chunkWorld && this.world) {
      const { cx: legacyCoreX, cy: legacyCoreY } = this.getLegacyCoreCenter();
      this.chunkTileAccess = new ChunkTileAccess(this.chunkWorld, {
        coreX: legacyCoreX,
        coreY: legacyCoreY,
        legacyWidth: this.world.width,
        legacyHeight: this.world.height,
        restrictToLegacyBounds: !this.isDynamicWorldBoundsEnabled(),
        allowCreateChunkOnWrite: false,
      });
    }
  }

  public getLegacyWorldAdapter(): LegacyWorldAdapter | null {
    return this.legacyWorldAdapter;
  }

  private requireChunkWorld(caller: string): ChunkWorld {
    if (!this.world) {
      throw new Error(
        `GameEngine.world is not initialized when calling ${caller}(). Call initNewWorld() or loadSavedWorld() first.`
      );
    }
    if (!this.chunkWorld) {
      throw new Error(
        `GameEngine.chunkWorld is not initialized when calling ${caller}(). ChunkWorld must be initialized before tile or map operations.`
      );
    }
    return this.chunkWorld;
  }

  private requireChunkTileAccess(caller: string): ChunkTileAccess {
    if (!this.world) {
      throw new Error(
        `GameEngine.world is not initialized when calling ${caller}(). Call initNewWorld() or loadSavedWorld() first.`
      );
    }
    if (!this.chunkTileAccess) {
      throw new Error(
        `GameEngine.chunkTileAccess is not initialized when calling ${caller}(). ChunkTileAccess must be initialized before tile access.`
      );
    }
    return this.chunkTileAccess;
  }

  private resetChunkStorage(): void {
    this.chunkWorld = null;
    this.chunkTileAccess = null;
    this.chunkStreaming = null;
    this.legacyWorldAdapter = null;
    this.chunkEncodeCache.clear();
    this.invalidateAllRenderCaches();
    this.pendingChunkUnloads.clear();
    this.unloadPassInFlight = null;
  }

  private initChunkStorageFromRestoredChunks(chunkWorld: ChunkWorld): void {
    if (!this.world) {
      throw new Error('Cannot initialize ChunkWorld from restored chunks before GameEngine.world is set.');
    }
    if (!chunkWorld.hasGenerator()) {
      chunkWorld.setGenerator(createDeterministicChunkGenerator());
    }
    const { cx: legacyCoreX, cy: legacyCoreY } = this.getLegacyCoreCenter();
    this.chunkWorld = chunkWorld;
    this.legacyWorldAdapter = null;
    this.chunkTileAccess = new ChunkTileAccess(chunkWorld, {
      coreX: legacyCoreX,
      coreY: legacyCoreY,
      legacyWidth: this.world.width,
      legacyHeight: this.world.height,
      restrictToLegacyBounds: !this.isDynamicWorldBoundsEnabled(),
      allowCreateChunkOnWrite: false,
    });
    this.chunkStreaming = new ChunkStreamingManager(chunkWorld, {
      protectLegacy400Chunks: true,
      allowGeneration: true,
    });
    this.chunkEncodeCache.clear();
  }

  private initChunkStorageFromLegacyWorld(legacyWorld: LegacyWorldData): void {
    if (!this.world) {
      throw new Error('Cannot initialize ChunkWorld from legacy world before GameEngine.world is set.');
    }
    const { cx: legacyCoreX, cy: legacyCoreY } = this.getLegacyCoreCenter();
    const chunkWorld = new ChunkWorld(legacyWorld.seed);
    const adapter = new LegacyWorldAdapter(legacyWorld, chunkWorld, {
      coreX: legacyCoreX,
      coreY: legacyCoreY,
    });
    const summary = adapter.migrateAll();
    const verification = adapter.verifyMigration();
    if (!verification.ok || summary.migratedTiles !== legacyWorld.width * legacyWorld.height) {
      throw new Error(
        `Legacy world chunk migration failed (checked=${verification.checkedTiles}/${verification.expectedTiles}, tileMismatches=${verification.tileMismatches}, floorMismatches=${verification.baseFloorMismatches}, exploredMismatches=${verification.exploredMismatches})`
      );
    }
    chunkWorld.setGenerator(createDeterministicChunkGenerator());

    this.chunkWorld = chunkWorld;
    this.legacyWorldAdapter = adapter;
    this.chunkTileAccess = new ChunkTileAccess(chunkWorld, {
      coreX: legacyCoreX,
      coreY: legacyCoreY,
      legacyWidth: this.world.width,
      legacyHeight: this.world.height,
      restrictToLegacyBounds: !this.isDynamicWorldBoundsEnabled(),
      allowCreateChunkOnWrite: false,
    });
    this.chunkStreaming = new ChunkStreamingManager(chunkWorld, {
      protectLegacy400Chunks: true,
      allowGeneration: true,
    });
    this.chunkEncodeCache.clear();
  }

  private collectChunkStreamingActivitySets(): {
    activeEntityChunkKeys: Set<string>;
    persistentStateChunkKeys: Set<string>;
  } {
    const activeEntityChunkKeys = new Set<string>();
    const persistentStateChunkKeys = new Set<string>();

    const addChunkKey = (target: Set<string>, wx: number, wy: number) => {
      if (!Number.isFinite(wx) || !Number.isFinite(wy)) return;
      const { tx: ntx, ty: nty } = this.toChunkTileCoord(Math.floor(wx), Math.floor(wy));
      const { cx, cy } = worldToChunkCoord(ntx, nty);
      target.add(getChunkKey(cx, cy));
    };

    const addTileKey = (target: Set<string>, tileKey: string) => {
      const comma = tileKey.indexOf(',');
      if (comma <= 0 || comma >= tileKey.length - 1) return;
      const tx = Number(tileKey.slice(0, comma));
      const ty = Number(tileKey.slice(comma + 1));
      if (!Number.isInteger(tx) || !Number.isInteger(ty)) return;
      addChunkKey(target, tx, ty);
    };

    if (this.player) {
      addChunkKey(activeEntityChunkKeys, this.player.x, this.player.y);
      if (Number.isFinite(this.player.spawnX) && Number.isFinite(this.player.spawnY)) {
        addChunkKey(persistentStateChunkKeys, this.player.spawnX!, this.player.spawnY!);
      }
    }

    for (const e of this.enemies) {
      addChunkKey(activeEntityChunkKeys, e.x, e.y);
    }
    for (const p of this.projectiles) {
      addChunkKey(activeEntityChunkKeys, p.x, p.y);
    }
    for (const d of this.drops) {
      addChunkKey(activeEntityChunkKeys, d.x, d.y);
    }
    for (const b of this.placedBombs) {
      addChunkKey(activeEntityChunkKeys, b.x, b.y);
    }
    if (this.activeStationTile) {
      addChunkKey(activeEntityChunkKeys, this.activeStationTile.tx, this.activeStationTile.ty);
    }

    if (this.world) {
      const bm = this.getBeardedMerchantPos();
      const cm = this.getCloakedMerchantPos();
      addChunkKey(activeEntityChunkKeys, bm.x, bm.y);
      addChunkKey(activeEntityChunkKeys, cm.x, cm.y);

      for (const k of Object.keys(this.world.chests || {})) addTileKey(persistentStateChunkKeys, k);
      for (const k of Object.keys(this.world.crops || {})) addTileKey(persistentStateChunkKeys, k);
      for (const k of Object.keys(this.world.furnaces || {})) addTileKey(persistentStateChunkKeys, k);
      for (const k of Object.keys(this.world.cookingPots || {})) addTileKey(persistentStateChunkKeys, k);
      for (const k of Object.keys(this.world.salvageStations || {})) addTileKey(persistentStateChunkKeys, k);
      for (const k of Object.keys(this.world.floorFires || {})) addTileKey(persistentStateChunkKeys, k);
      for (const k of this.placedTilesSet) addTileKey(persistentStateChunkKeys, k);
      for (const k of this.skylightsSet) addTileKey(persistentStateChunkKeys, k);
    }

    return { activeEntityChunkKeys, persistentStateChunkKeys };
  }

  public getChunkMemoryPolicy(): ChunkMemoryPolicy | null {
    return this.chunkStreaming ? this.chunkStreaming.getMemoryPolicy() : null;
  }

  public updateChunkStreaming(
    canvasWidth = 1280,
    canvasHeight = 720,
    maxGenerationsPerTick?: number
  ): ChunkStreamingUpdateSummary | null {
    if (!this.world || !this.chunkWorld || !this.chunkStreaming || !this.player) {
      return null;
    }
    this.lastStreamingCanvasWidth = canvasWidth;
    this.lastStreamingCanvasHeight = canvasHeight;
    const { cx: legacyCoreX, cy: legacyCoreY } = this.getLegacyCoreCenter();
    const zoom = this.getCameraScale(canvasWidth, canvasHeight);
    const { activeEntityChunkKeys, persistentStateChunkKeys } =
      this.collectChunkStreamingActivitySets();

    const summary = this.chunkStreaming.updateStreamingWindow({
      playerX: this.player.x,
      playerY: this.player.y,
      cameraX: this.cameraX,
      cameraY: this.cameraY,
      canvasWidth,
      canvasHeight,
      zoom,
      coordinateSpace: this.coordinateSpace,
      legacyCoreX,
      legacyCoreY,
      bounds: this.getWorldBounds(),
      restrictToBounds: !this.dynamicWorldBounds,
      maxGenerationsPerTick,
      saveInFlight: this.saveInFlight,
      activeEntityChunkKeys,
      persistentStateChunkKeys,
      persistedChunkKeys: this.persistedChunkKeys,
    });

    if (summary.pendingRestoreKeys.length > 0 && shouldUseV3Persistence()) {
      void this.resolvePendingChunksAsync(summary.pendingRestoreKeys).catch((err) => {
        console.error('Background chunk restore failed:', err);
      });
    }

    if (
      this.dynamicWorldBounds &&
      summary.overMemoryBudgetChunks > 0 &&
      shouldUseV3Persistence() &&
      !this.unloadPassInFlight &&
      !this.saveInFlight
    ) {
      const loadedCount = this.chunkWorld?.getLoadedChunkCount() ?? -1;
      const zeroProgressCoolingDown =
        this.lastAutoEvictNoProgressAtMs > 0 &&
        this.lastAutoEvictNoProgressLoadedCount === loadedCount &&
        Date.now() - this.lastAutoEvictNoProgressAtMs < 500;
      if (!zeroProgressCoolingDown) {
        void this.evictChunksOverBudgetAsync().catch((err) => {
          console.error('Background LRU chunk unload failed:', err);
        });
      }
    }

    return summary;
  }

  private async resolvePendingChunksAsync(requests: ChunkStreamRequest[]): Promise<void> {
    const concurrency = Math.min(4, requests.length);
    for (let i = 0; i < concurrency; i++) {
      const req = requests[i];
      try {
        await this.resolveChunkAsync(req.cx, req.cy);
      } catch {
        // Explicit corruption / failure already recorded in ChunkStreamingManager
      }
    }
  }

  private nextId(prefix: string): string {
    this.idSeq += 1;
    return `${prefix}_${this.idSeq}`;
  }

  private ensureSkills() {
    this.player.skills = normalizeSkills(this.player.skills);
    if (typeof this.player.hunger !== 'number') this.player.hunger = 100;
    if (typeof this.player.maxHunger !== 'number') this.player.maxHunger = 100;
    if (!this.player.pouches) {
      this.player.pouches = [null, null, null, null];
    }
    if (!this.player.pouchInventories) {
      this.player.pouchInventories = [[], [], [], []];
    }
    for (let pi = 0; pi < 4; pi++) {
      const pId = this.player.pouches[pi];
      if (!pId) {
        this.player.pouchInventories[pi] = [];
        continue;
      }
      const pDef = ITEMS[pId];
      const cap = pDef?.pouchCapacity ?? 10;
      const cat = pDef?.pouchCategory ?? 'ORE_BLOCK';
      const cur = this.player.pouchInventories[pi] ?? [];
      const next: Array<InventorySlot | null> = Array(cap).fill(null);
      for (let si = 0; si < cur.length; si++) {
        const s = cur[si];
        if (!s || !ITEMS[s.itemId]) continue;
        if (si < cap && canItemFitPouchCategory(cat, ITEMS[s.itemId], s.itemId)) {
          next[si] = s;
        }
      }
      this.player.pouchInventories[pi] = next;
    }
    if (this.player.trashedItem === undefined) {
      this.player.trashedItem = null;
    }
    this.player.petState = normalizePetState(this.player.petState);
    this.player.souls = normalizeSouls(this.player.souls);
    this.player.unlockedWorkbenches = normalizeUnlockedWorkbenches(this.player.unlockedWorkbenches);
    this.player.discoveredRecipes = normalizeDiscoveredRecipes(this.player.discoveredRecipes);
    return this.player.skills;
  }

  private getHighestPlacedWorkbenchIdx(): number {
    let highestWbIdx = -1;
    for (const key of this.placedTilesSet) {
      const comma = key.indexOf(',');
      if (comma <= 0 || comma >= key.length - 1) continue;
      const rawX = key.slice(0, comma);
      const rawY = key.slice(comma + 1);
      if (rawX.trim() !== rawX || rawY.trim() !== rawY) continue;
      const tx = Number(rawX);
      const ty = Number(rawY);
      if (!Number.isInteger(tx) || !Number.isInteger(ty) || !this.isInWorldBounds(tx, ty)) {
        continue;
      }
      const st = this.getStationForTile(this.getTile(tx, ty));
      if (!st) continue;
      const idx = WORKBENCH_TIERS.indexOf(st);
      if (idx > highestWbIdx) {
        highestWbIdx = idx;
      }
    }
    return highestWbIdx;
  }

  private backfillLegacyPlacedWorkbenchesOnLoad() {
    let savedHighestWbIdx = 0;
    for (const st of this.player.unlockedWorkbenches ?? []) {
      const idx = WORKBENCH_TIERS.indexOf(st);
      if (idx > savedHighestWbIdx) {
        savedHighestWbIdx = idx;
      }
    }

    const needsBackfill =
      this.placedTilesSet.size === 0 ||
      (savedHighestWbIdx >= 1 && this.getHighestPlacedWorkbenchIdx() < savedHighestWbIdx);
    if (!needsBackfill) return;

    const chunkWorld = this.requireChunkWorld('backfillLegacyPlacedWorkbenchesOnLoad');
    const { cx: legacyCoreX, cy: legacyCoreY } = this.getLegacyCoreCenter();
    let added = false;

    for (const chunk of chunkWorld.getAllChunks()) {
      if (!chunk.generated) continue;
      const baseNtx = chunk.cx * CHUNK_SIZE;
      const baseNty = chunk.cy * CHUNK_SIZE;
      for (let ly = 0; ly < CHUNK_SIZE; ly++) {
        const rowOffset = ly * CHUNK_SIZE;
        const nty = baseNty + ly;
        for (let lx = 0; lx < CHUNK_SIZE; lx++) {
          const tile = chunk.tiles[rowOffset + lx] as TileType;
          const st = this.getStationForTile(tile);
          if (!st || !WORKBENCH_TIERS.includes(st)) continue;
          const ntx = baseNtx + lx;
          const { x: tx, y: ty } = chunkPosToWorldPos(
            ntx,
            nty,
            this.coordinateSpace,
            legacyCoreX,
            legacyCoreY
          );
          if (!this.isInWorldBounds(tx, ty)) continue;
          const key = `${tx},${ty}`;
          if (!this.placedTilesSet.has(key)) {
            this.placedTilesSet.add(key);
            added = true;
          }
        }
      }
    }
    if (added) {
      this.world.placedTileKeys = Array.from(this.placedTilesSet);
    }
  }

  private syncPlacedWorkbenches() {
    const highestWbIdx = this.getHighestPlacedWorkbenchIdx();
    this.player.unlockedWorkbenches =
      highestWbIdx >= 0 ? WORKBENCH_TIERS.slice(0, highestWbIdx + 1) : ['WORKBENCH'];
  }

  public initNewWorld() {
    this.resetChunkStorage();
    this.worldId = generateWorldId();
    this.saveGeneration = 0;
    this.persistedChunkKeys.clear();
    this.hasWrittenV3Baseline = false;
    this.pendingSingleChunkSaves.clear();
    const gen = generateWorld();
    const convertedBundle = convertLegacyMetadataBundle(
      {
        world: gen.world,
        enemies: gen.enemies,
      },
      {
        coreX: LEGACY_CORE_X,
        coreY: LEGACY_CORE_Y,
      }
    );
    this.world = applyConvertedWorldMetadata(gen.world, convertedBundle.worldMetadata);
    if (!this.world.furnaces) this.world.furnaces = {};
    if (!this.world.cookingPots) this.world.cookingPots = {};
    if (!this.world.salvageStations) this.world.salvageStations = {};
    this.world.placedTileKeys = [];
    this.world.skylights = [];
    this.placedTilesSet.clear();
    this.skylightsSet.clear();
    this.activeStationTile = null;
    this.debugItemsGrantedInSession = false;
    this.enemies = convertedBundle.enemies ?? [];
    this.projectiles = [];
    this.drops = [];
    this.particles = [];
    this.furnaceSmokeParticles = [];
    this.furnaceSmokeTimers.clear();
    this.cookingSteamTimers.clear();
    this.furnaceVisualTime = 0;
    this.floatingTexts = [];
    this.tileDamages.clear();
    this.discoveredBosses.clear();
    this.hungerWarned = false;
    this.runningDistanceAccum = 0;
    this.movingTimer = 0;
    this.continuousMoveTimer = 0;
    this.stationaryTimer = 0;
    this.dashSpeedBuffTimer = 0;
    this.mineRunBuffTimer = 0;
    this.mineAlloyBuffTimer = 0;
    this.meleeAngerStacks = 0;
    this.meleeAngerTimer = 0;
    this.meleeFuryTimer = 0;
    this.meleeStubbornTargetId = null;
    this.meleeStubbornStacks = 0;
    this.rangeMomentumStacks = 0;
    this.rangeMomentumTimer = 0;
    this.rangeWeaknessTimer = 0;
    this.rangeChargeMeleeTimer = 0;
    this.lingeringHealRemaining = 0;
    this.lingeringHealTick = 0;
    this.fireHazardCooldown = 0;
    this.malugazOutOfArenaTimer = 0;
    this.enemyPoisonMap.clear();
    this.enemySlowMap.clear();
    this.enemyStunMap.clear();
    this.enemyBurnMap.clear();
    this.enemySpikeCooldownMap.clear();
    this.turretCooldownMap.clear();
    this.lastPressurePlateKey = null;
    this.placedBombs = [];

    const inventory: Array<InventorySlot | null> = Array(45).fill(null);
    inventory[0] = createSlotWithDurability('wood_pickaxe', 1);
    inventory[1] = createSlotWithDurability('wood_sword', 1);
    inventory[2] = { itemId: 'torch', count: 8 };
    inventory[3] = { itemId: 'heart_berry', count: 4 };

    const coreSpawn = this.getCoreSpawnPos();

    this.player = {
      x: coreSpawn.x,
      y: coreSpawn.y,
      vx: 0,
      vy: 0,
      facingX: 0,
      facingY: 1,
      hp: 100,
      maxHp: 100,
      hunger: 100,
      maxHunger: 100,
      invulnTimer: 0,
      attackCooldown: 0,
      swingTimer: 0,
      swingAngle: 0,
      selectedHotbar: 0,
      inventory,
      equipment: {
        ...createEmptyEquipment(),
      },
      equipmentMeta: {},
      pouches: [null, null, null, null],
      pouchInventories: [[], [], [], []],
      trashedItem: null,
      petState: createDefaultPetState(),
      souls: createDefaultSouls(),
      activeLoadout: 0,
      loadouts: [
        {
          helm: null,
          breast: null,
          pants: null,
          necklace: null,
          ring1: null,
          ring2: null,
          offhand: null,
        },
        {
          helm: null,
          breast: null,
          pants: null,
          necklace: null,
          ring1: null,
          ring2: null,
          offhand: null,
        },
        {
          helm: null,
          breast: null,
          pants: null,
          necklace: null,
          ring1: null,
          ring2: null,
          offhand: null,
        },
      ],
      loadoutMeta: [{}, {}, {}],
      skills: createDefaultSkills(),
      buffTimer: 0,
      buffAttack: 0,
      buffDefense: 0,
      buffSpeed: 0,
      buffMeleePct: 0,
      buffRangePct: 0,
      offhandCooldown: 0,
      guardTimer: 0,
      unlockedWorkbenches: ['WORKBENCH'],
      discoveredRecipes: [],
      permanentHpBonus: 0,
      consumedGoldenLarvaMeat: false,
    };

    this.initChunkStorageFromLegacyWorld(gen.world);
    this.cameraX = this.player.x;
    this.cameraY = this.player.y;
    this.updateChunkStreaming();
    this.revealAroundPlayer(8);
    for (const dirtyChunk of this.chunkWorld!.getDirtyChunks()) {
      this.chunkWorld!.clearChunkDirty(dirtyChunk.cx, dirtyChunk.cy);
    }
    this.showBanner('古代コアの聖域で目覚めた — 採掘を始めよう！', 4.0);
    this.emitHud();
  }

  public getLastLoadResult(): LoadGameResult | null {
    return this.lastLoadResult;
  }

  private applyLoadedWorldResult(result: LoadGameResult): boolean {
    this.lastLoadResult = result;
    if (result.status === 'CORRUPTED_V2') {
      this.showBanner('セーブデータ(v2)が破損しているため読み込めません', 5.0);
      return false;
    }
    if (result.status === 'CORRUPTED_V3') {
      this.showBanner('セーブデータ(v3)が破損しているため読み込めません', 5.0);
      return false;
    }
    if (result.status === 'MIGRATION_FAILED') {
      this.showBanner('旧セーブデータからの移行に失敗しました', 5.0);
      return false;
    }
    if (
      result.status !== 'OK_V2' &&
      result.status !== 'MIGRATED_V1_TO_V2' &&
      result.status !== 'OK_V3' &&
      result.status !== 'MIGRATED_V1_TO_V3' &&
      result.status !== 'MIGRATED_V2_TO_V3'
    ) {
      return false;
    }

    this.resetChunkStorage();
    this.worldId = result.worldId ?? generateWorldId();
    this.saveGeneration = result.saveGeneration ?? 0;
    this.persistedChunkKeys = new Set(result.persistedChunkKeys ?? []);
    this.hasWrittenV3Baseline =
      result.status === 'OK_V3' ||
      result.status === 'MIGRATED_V1_TO_V3' ||
      result.status === 'MIGRATED_V2_TO_V3';
    this.pendingSingleChunkSaves.clear();
    this.world = result.world;
    if (!this.world.furnaces) this.world.furnaces = {};
    if (!this.world.cookingPots) this.world.cookingPots = {};
    if (!this.world.salvageStations) this.world.salvageStations = {};
    if (!this.world.floorFires) this.world.floorFires = {};
    const { cx, cy } = this.getCoreCenter();
    if (!this.world.activatedStatues) {
      this.world.activatedStatues = { glurch: false, ghorm: false, malugaz: false };
    }
    if (!this.world.scannedBosses) {
      this.world.scannedBosses = { ghorm: false, malugaz: false };
    }
    if (!this.world.beardedMerchantPos) {
      this.world.beardedMerchantPos = { x: cx - 3.5, y: cy + 2.5 };
    }
    if (!this.world.cloakedMerchantPos) {
      this.world.cloakedMerchantPos = { x: cx + 3.5, y: cy + 2.5 };
    }
    if (!this.world.bossSigils) {
      const bounds = this.dynamicWorldBounds ? null : this.getWorldBounds();
      this.world.bossSigils = {
        glurch: { tx: cx + 46, ty: cy - 46 },
        ghorm: {
          tx: bounds ? Math.min(bounds.maxTx - 5, cx + GHORM_ORBIT_RADIUS) : cx + GHORM_ORBIT_RADIUS,
          ty: cy,
        },
        malugaz: {
          tx: bounds ? Math.max(bounds.minTx + 12, cx + MALUGAZ_THRONE_OFFSET_X) : cx + MALUGAZ_THRONE_OFFSET_X,
          ty: bounds ? Math.max(bounds.minTy + 12, cy + MALUGAZ_THRONE_OFFSET_Y) : cy + MALUGAZ_THRONE_OFFSET_Y,
        },
      };
    }

    this.initChunkStorageFromRestoredChunks(result.chunkWorld);
    if (this.world.greatWallOpened) {
      this.clearGreatWallRingTiles();
      if (this.dynamicWorldBounds) {
        this.clearLegacyWorldBorderBedrock();
      }
    }

    this.placedTilesSet = new Set(this.world.placedTileKeys ?? []);
    this.skylightsSet = new Set(this.world.skylights ?? []);
    this.activeStationTile = null;
    this.debugItemsGrantedInSession = false;

    // Hide/clean untouched legacy starter bonus chest from pre-debug-chest saves
    const starterKey = `${cx + 3},${cy}`;
    if (
      this.getTile(cx + 3, cy) === TileType.CHEST &&
      !this.placedTilesSet.has(starterKey)
    ) {
      const legacyChest = this.world.chests[starterKey];
      const legacyMaxCounts: Partial<Record<ItemId, number>> = {
        torch: 6,
        wood: 8,
        heart_berry: 4,
        heart_berry_seed: 3,
      };
      const isUntouchedLegacyBonus =
        !legacyChest ||
        legacyChest.slots.every(
          (s) =>
            !s ||
            (s.itemId in legacyMaxCounts &&
              s.count <= (legacyMaxCounts[s.itemId] ?? 0))
        );
      if (isUntouchedLegacyBonus) {
        this.setTile(cx + 3, cy, TileType.RUIN_FLOOR);
        this.setBaseFloor(cx + 3, cy, TileType.RUIN_FLOOR);
        delete this.world.chests[starterKey];
      }
    }

    this.player = result.player;
    this.ensureSkills();
    this.backfillLegacyPlacedWorkbenchesOnLoad();
    this.syncPlacedWorkbenches();
    this.projectiles = [];
    this.drops = [];
    this.particles = [];
    this.furnaceSmokeParticles = [];
    this.furnaceSmokeTimers.clear();
    this.cookingSteamTimers.clear();
    this.furnaceVisualTime = 0;
    this.floatingTexts = [];
    this.tileDamages.clear();
    this.discoveredBosses.clear();
    this.runningDistanceAccum = 0;
    this.movingTimer = 0;
    this.continuousMoveTimer = 0;
    this.stationaryTimer = 0;
    this.dashSpeedBuffTimer = 0;
    this.mineRunBuffTimer = 0;
    this.mineAlloyBuffTimer = 0;
    this.meleeAngerStacks = 0;
    this.meleeAngerTimer = 0;
    this.meleeFuryTimer = 0;
    this.meleeStubbornTargetId = null;
    this.meleeStubbornStacks = 0;
    this.rangeMomentumStacks = 0;
    this.rangeMomentumTimer = 0;
    this.rangeWeaknessTimer = 0;
    this.rangeChargeMeleeTimer = 0;
    this.lingeringHealRemaining = 0;
    this.lingeringHealTick = 0;
    this.fireHazardCooldown = 0;
    this.malugazOutOfArenaTimer = 0;
    this.enemyPoisonMap.clear();
    this.enemySlowMap.clear();
    this.enemyStunMap.clear();
    this.enemyBurnMap.clear();
    this.enemySpikeCooldownMap.clear();
    this.turretCooldownMap.clear();
    this.lastPressurePlateKey = null;
    this.placedBombs = [];

    this.world.defeatedBosses = this.world.defeatedBosses.filter(
      (b) => b !== 'boss_slime_king' && b !== 'boss_iron_titan'
    );

    // Repopulate Three Titans bosses if undefeated (Malugaz is summon-only)
    this.enemies = [];
    if (!this.world.defeatedBosses.includes('boss_glurch')) {
      const gs = this.world.bossSigils.glurch;
      this.enemies.push(
        createEnemyInstance('boss_glurch', EnemyType.BOSS_GLURCH, gs.tx + 0.5, gs.ty + 0.5, 'boss_glurch')
      );
    }
    if (!this.world.defeatedBosses.includes('boss_ghorm')) {
      const orbitAng = this.world.ghormOrbitAngle ?? -Math.PI * 0.25;
      const orbitR = this.getGhormOrbitRadius();
      const gx = cx + Math.cos(orbitAng) * orbitR + 0.5;
      const gy = cy + Math.sin(orbitAng) * orbitR + 0.5;
      const ghorm = createEnemyInstance('boss_ghorm', EnemyType.BOSS_GHORM, gx, gy, 'boss_ghorm', cx, cy);
      ghorm.orbitAngle = orbitAng;
      ghorm.headingAngle = orbitAng + Math.PI * 0.5;
      this.enemies.push(ghorm);
    }
    this.cameraX = this.player.x;
    this.cameraY = this.player.y;
    this.updateChunkStreaming();
    this.spawnAmbientEnemies(56);
    this.relocateOverflowBackpackSlots();
    this.recomputeMaxHp();
    this.revealAroundPlayer(8);
    this.showBanner(
      result.status === 'MIGRATED_V1_TO_V2'
        ? '旧セーブ(v1)を新形式(v2)へ移行して再開しました'
        : result.status === 'MIGRATED_V1_TO_V3'
          ? '旧セーブ(v1)を新形式(v3)へ移行して再開しました'
          : result.status === 'MIGRATED_V2_TO_V3'
            ? '既存セーブ(v2)をチャンク単位保存(v3)へ移行して再開しました'
            : '探索を再開しました',
      3.0
    );
    this.emitHud();
    return true;
  }

  public async loadSavedWorldAsync(): Promise<boolean> {
    const result = await loadGameFromStorageAsync({
      expectedCoordinateSpace: this.coordinateSpace,
    });
    return this.applyLoadedWorldResult(result);
  }

  public async recoverFromCorruptedV2Async(): Promise<boolean> {
    const result = await recoverV2FromV1BackupAsync({
      expectedCoordinateSpace: this.coordinateSpace,
    });
    return this.applyLoadedWorldResult(result);
  }

  public async recoverFromCorruptedV3Async(): Promise<boolean> {
    const result = await recoverV3FromBackupAsync({
      expectedCoordinateSpace: this.coordinateSpace,
    });
    return this.applyLoadedWorldResult(result);
  }

  public async discardCorruptedV2Async(): Promise<void> {
    await discardCorruptedV2SaveAsync();
    this.lastLoadResult = null;
  }

  public async discardCorruptedV3Async(): Promise<void> {
    await discardCorruptedV3SaveAsync();
    this.lastLoadResult = null;
  }

  public loadSavedWorld(): boolean {
    const result = loadGameFromStorageSyncFallback({
      expectedCoordinateSpace: this.coordinateSpace,
    });
    return this.applyLoadedWorldResult(result);
  }

  private spawnAmbientEnemies(targetCount: number) {
    let attempts = 0;
    const { cx, cy } = this.getCoreCenter();
    const mSigil = this.world.bossSigils?.malugaz ?? this.getMalugazThroneFallback();
    const bounds = this.getWorldBounds();
    const spawnSpanX = Math.max(1, bounds.width - 10);
    const spawnSpanY = Math.max(1, bounds.height - 10);
    const ptx = Math.floor(this.player.x);
    const pty = Math.floor(this.player.y);
    const playerOutsideLegacy =
      ptx < bounds.minTx + 24 ||
      ptx > bounds.maxTx - 24 ||
      pty < bounds.minTy + 24 ||
      pty > bounds.maxTy - 24;
    const localSpawnRadius = 46;
    while (this.enemies.length < targetCount && attempts < 260) {
      attempts++;
      const useLocalStreamingWindow =
        this.dynamicWorldBounds && (playerOutsideLegacy || attempts % 2 === 0);
      const tx = useLocalStreamingWindow
        ? ptx + Math.floor((Math.random() * 2 - 1) * localSpawnRadius)
        : bounds.minTx + 5 + Math.floor(Math.random() * spawnSpanX);
      const ty = useLocalStreamingWindow
        ? pty + Math.floor((Math.random() * 2 - 1) * localSpawnRadius)
        : bounds.minTy + 5 + Math.floor(Math.random() * spawnSpanY);
      const distPlayer = Math.hypot(tx - this.player.x, ty - this.player.y);
      const distCore = Math.hypot(tx - cx, ty - cy);
      if (distPlayer < 13 || distCore < 14) continue;
      if (
        Math.abs(tx - mSigil.tx) <= MALUGAZ_THRONE_HALF + 2 &&
        Math.abs(ty - mSigil.ty) <= MALUGAZ_THRONE_HALF + 2
      ) {
        continue;
      }
      if (!this.isTileInGeneratedChunk(tx, ty)) continue;

      const t = this.getTile(tx, ty);
      if (
        t !== TileType.DIRT_FLOOR &&
        t !== TileType.SLIME_GROUND &&
        t !== TileType.STONE_FLOOR &&
        t !== TileType.ABYSS_FLOOR &&
        t !== TileType.SAND_FLOOR &&
        t !== TileType.SEA_FLOOR
      ) {
        continue;
      }

      let eType = EnemyType.SLIME;
      if (distCore > GREAT_WALL_OUTER) {
        const r = Math.random();
        eType = r < 0.45 ? EnemyType.CRYSTAL_SENTINEL : r < 0.85 ? EnemyType.STONE_GOLEM : EnemyType.GLOW_BEETLE;
      } else if (distCore > 185) {
        const r = Math.random();
        eType =
          r < 0.5
            ? EnemyType.CAVELING
            : r < 0.72
              ? EnemyType.SPORE_ARCHER
              : r < 0.9
                ? EnemyType.STONE_GOLEM
                : EnemyType.GLOW_BEETLE;
      } else if (distCore > 95) {
        const r = Math.random();
        eType = r < 0.36 ? EnemyType.SPORE_ARCHER : r < 0.68 ? EnemyType.STONE_GOLEM : r < 0.85 ? EnemyType.SLIME : EnemyType.GLOW_BEETLE;
      } else {
        const r = Math.random();
        eType = r < 0.65 ? EnemyType.SLIME : r < 0.82 ? EnemyType.SPORE_ARCHER : EnemyType.GLOW_BEETLE;
      }
      this.enemies.push(createEnemyInstance(this.nextId('mob'), eType, tx + 0.5, ty + 0.5));
    }
  }

  private clearDirtyIfRevisionMatches(
    chunkWorld: ChunkWorld,
    capturedRevisions: Map<string, number>
  ): boolean {
    let hadMidSaveMutation = false;
    for (const [key, capturedRev] of capturedRevisions.entries()) {
      const [cxStr, cyStr] = key.split(',');
      const cx = Number(cxStr);
      const cy = Number(cyStr);
      if (chunkWorld.getChunkRevision(cx, cy) === capturedRev) {
        chunkWorld.clearChunkDirty(cx, cy);
      } else {
        this.chunkEncodeCache.invalidate(key);
        hadMidSaveMutation = true;
      }
    }
    return hadMidSaveMutation;
  }

  private async performSingleSavePass(): Promise<{ ok: boolean; hadMidSaveMutation: boolean }> {
    if (this.debugItemsGrantedInSession || !this.world) {
      return { ok: false, hadMidSaveMutation: false };
    }
    const chunkWorldSnapshot = this.requireChunkWorld('performSingleSavePass');
    this.world.placedTileKeys = Array.from(this.placedTilesSet);
    this.world.skylights = Array.from(this.skylightsSet);
    const worldSnapshot = this.world;
    const { cx: legacyCoreX, cy: legacyCoreY } = this.getLegacyCoreCenter();
    const biomeName = getBiomeLabel(
      this.getBiomeAtTile(Math.floor(this.player.x), Math.floor(this.player.y))
    );

    if (shouldUseV3Persistence()) {
      const nextGen = this.saveGeneration + 1;
      const res = await saveGameV3ToStorageAsync({
        worldId: this.worldId,
        saveGeneration: nextGen,
        player: this.player,
        world: worldSnapshot,
        chunkWorld: chunkWorldSnapshot,
        biomeName,
        coordinateSpace: this.coordinateSpace,
        legacyCoreX,
        legacyCoreY,
        persistedChunkKeys: this.persistedChunkKeys,
        forceIncludeAllGenerated: !this.hasWrittenV3Baseline,
        encodeCache: this.chunkEncodeCache,
      });

      if (this.chunkWorld !== chunkWorldSnapshot || this.world !== worldSnapshot) {
        return { ok: res.ok, hadMidSaveMutation: false };
      }

      if (!res.ok) {
        for (const key of res.reencodedKeys) {
          this.chunkEncodeCache.invalidate(key);
        }
        return { ok: false, hadMidSaveMutation: false };
      }

      this.saveGeneration = res.saveGeneration;
      this.hasWrittenV3Baseline = true;
      this.persistedChunkKeys = new Set(res.persistedChunkKeys);
      const hadMidSaveMutation = this.clearDirtyIfRevisionMatches(
        chunkWorldSnapshot,
        res.capturedRevisions
      );
      return { ok: true, hadMidSaveMutation };
    }

    const res = await saveGameV2ToStorageAsync({
      player: this.player,
      world: worldSnapshot,
      chunkWorld: chunkWorldSnapshot,
      biomeName,
      coordinateSpace: this.coordinateSpace,
      legacyCoreX,
      legacyCoreY,
      encodeCache: this.chunkEncodeCache,
    });

    if (this.chunkWorld !== chunkWorldSnapshot || this.world !== worldSnapshot) {
      return { ok: res.ok, hadMidSaveMutation: false };
    }

    if (!res.ok) {
      for (const key of res.reencodedKeys) {
        this.chunkEncodeCache.invalidate(key);
      }
      return { ok: false, hadMidSaveMutation: false };
    }

    const hadMidSaveMutation = this.clearDirtyIfRevisionMatches(
      chunkWorldSnapshot,
      res.capturedRevisions
    );
    return { ok: true, hadMidSaveMutation };
  }

  private async runSaveWithMidMutationRetry(): Promise<boolean> {
    this.saveInFlight = true;
    try {
      let attempts = 0;
      while (attempts < 4) {
        attempts++;
        const { ok, hadMidSaveMutation } = await this.performSingleSavePass();
        if (!ok) {
          return false;
        }
        if (!hadMidSaveMutation || this.pendingSaveBatchPromise !== null) {
          return true;
        }
      }
      return true;
    } finally {
      this.saveInFlight = false;
    }
  }

  public saveNowAsync(): Promise<boolean> {
    if (this.debugItemsGrantedInSession || !this.world) {
      return Promise.resolve(false);
    }
    if (!this.saveInFlight && !this.pendingSaveBatchPromise) {
      const p = this.runSaveWithMidMutationRetry();
      this.saveQueueTail = p.catch(() => false);
      return p;
    }
    if (!this.pendingSaveBatchPromise) {
      const queued = this.saveQueueTail.then(async () => {
        this.pendingSaveBatchPromise = null;
        return this.runSaveWithMidMutationRetry();
      });
      this.pendingSaveBatchPromise = queued;
      this.saveQueueTail = queued.catch(() => false);
    }
    return this.pendingSaveBatchPromise;
  }

  /**
   * Coalesces and serializes saving a single modified chunk (v3 mode), ensuring
   * revision consistency and preserving dirty flags if mutated mid-flight or failed.
   */
  public saveChunkAsync(cx: number, cy: number): Promise<boolean> {
    if (this.debugItemsGrantedInSession || !this.world) {
      return Promise.resolve(false);
    }
    if (!shouldUseV3Persistence()) {
      return this.saveNowAsync();
    }
    const chunkKey = getChunkKey(cx, cy);
    const existingPending = this.pendingSingleChunkSaves.get(chunkKey);
    if (existingPending) {
      return existingPending;
    }

    const task = this.saveQueueTail.then(async () => {
      this.pendingSingleChunkSaves.delete(chunkKey);
      const chunkWorldSnapshot = this.chunkWorld;
      if (!chunkWorldSnapshot || !this.world) return false;
      this.saveInFlight = true;
      try {
        let attempts = 0;
        while (attempts < 4) {
          attempts++;
          const res = await saveSingleChunkV3Async({
            worldId: this.worldId,
            saveGeneration: Math.max(1, this.saveGeneration),
            chunkWorld: chunkWorldSnapshot,
            cx,
            cy,
            encodeCache: this.chunkEncodeCache,
          });
          if (!res.ok || res.capturedRevision === null) {
            return false;
          }
          if (this.chunkWorld !== chunkWorldSnapshot) {
            return true;
          }
          this.persistedChunkKeys.add(chunkKey);
          const revMap = new Map<string, number>([[chunkKey, res.capturedRevision]]);
          const hadMidMutation = this.clearDirtyIfRevisionMatches(chunkWorldSnapshot, revMap);
          if (!hadMidMutation) {
            return true;
          }
        }
        return true;
      } finally {
        this.saveInFlight = false;
      }
    });

    this.pendingSingleChunkSaves.set(chunkKey, task);
    this.saveQueueTail = task.catch(() => false);
    return task;
  }

  public async resolveChunkAsync(cx: number, cy: number): Promise<{
    source: 'MEMORY' | 'INDEXED_DB' | 'GENERATOR';
    chunk: ChunkData;
  }> {
    const chunkWorld = this.requireChunkWorld('resolveChunkAsync');
    const streaming = this.chunkStreaming;
    const worldIdSnapshot = this.worldId;

    const runResolve = async () => {
      const res = await resolveChunkV3Async({
        chunkWorld,
        worldId: worldIdSnapshot,
        cx,
        cy,
        persistedChunkKeys: this.persistedChunkKeys,
        streamingManager: streaming ?? undefined,
      });
      if (this.chunkWorld === chunkWorld && res.source !== 'MEMORY') {
        this.invalidateChunkRenderCaches(res.chunk.cx, res.chunk.cy);
      }
      return res;
    };

    if (streaming) {
      const outcome: ChunkRestoreOutcome = await streaming.requestChunkRestoreAsync(
        cx,
        cy,
        runResolve
      );
      return { source: outcome.source, chunk: outcome.chunk };
    }
    return runResolve();
  }

  private evaluateSingleChunkSafetyNow(
    cx: number,
    cy: number
  ): {
    eligibleClean: boolean;
    flushableIfSaved: boolean;
    blockedReasons: UnloadBlockerReason[];
    hasLivePersistentMetadata: boolean;
  } {
    if (!this.world || !this.chunkWorld || !this.chunkStreaming || !this.player) {
      return {
        eligibleClean: false,
        flushableIfSaved: false,
        blockedReasons: ['GENERATING'],
        hasLivePersistentMetadata: true,
      };
    }
    const ncx = Math.floor(cx);
    const ncy = Math.floor(cy);
    const key = getChunkKey(ncx, ncy);
    const chunk = this.chunkWorld.getChunk(ncx, ncy);
    if (!chunk || !chunk.generated || chunk.unloaded) {
      return {
        eligibleClean: false,
        flushableIfSaved: false,
        blockedReasons: ['GENERATING'],
        hasLivePersistentMetadata: true,
      };
    }

    const { cx: legacyCoreX, cy: legacyCoreY } = this.getLegacyCoreCenter();
    const zoom = this.getCameraScale(
      this.lastStreamingCanvasWidth,
      this.lastStreamingCanvasHeight
    );
    const radii = computeStreamingRadii({
      canvasWidth: this.lastStreamingCanvasWidth,
      canvasHeight: this.lastStreamingCanvasHeight,
      zoom,
    });
    const playerTile = this.toChunkTileCoord(
      Math.floor(this.player.x),
      Math.floor(this.player.y)
    );
    const playerChunk = worldToChunkCoord(playerTile.tx, playerTile.ty);
    const activeBounds = this.dynamicWorldBounds ? null : this.getWorldBounds();
    const visTiles = computeVisibleTileRange(
      this.cameraX,
      this.cameraY,
      this.lastStreamingCanvasWidth,
      this.lastStreamingCanvasHeight,
      zoom,
      activeBounds,
      8
    );
    const visibleRange = computeVisibleChunkRange(
      visTiles,
      this.coordinateSpace,
      legacyCoreX,
      legacyCoreY
    );
    const { activeEntityChunkKeys, persistentStateChunkKeys } =
      this.collectChunkStreamingActivitySets();

    const blockedReasons: UnloadBlockerReason[] = [];
    const dist = Math.max(Math.abs(ncx - playerChunk.cx), Math.abs(ncy - playerChunk.cy));
    if (
      this.chunkStreaming.isChunkGenerating(ncx, ncy) ||
      this.chunkStreaming.isChunkRestoring(ncx, ncy)
    ) {
      blockedReasons.push('GENERATING');
    }
    if (isLegacy400Chunk(ncx, ncy)) {
      blockedReasons.push('PROTECTED_LEGACY_CHUNK');
    }
    if (dist <= radii.retentionRadiusChunks) {
      blockedReasons.push('NEAR_PLAYER');
    }
    if (
      ncx >= visibleRange.minCx - 1 &&
      ncx <= visibleRange.maxCx + 1 &&
      ncy >= visibleRange.minCy - 1 &&
      ncy <= visibleRange.maxCy + 1
    ) {
      blockedReasons.push('IN_CAMERA_VIEW');
    }
    if (chunk.dirty) {
      blockedReasons.push('DIRTY_UNSAVED');
    }
    if (this.saveInFlight || this.pendingSingleChunkSaves.has(key)) {
      blockedReasons.push('SAVE_IN_FLIGHT');
    }
    if (activeEntityChunkKeys.has(key)) {
      blockedReasons.push('ACTIVE_ENTITY');
    }
    const hasLiveMeta = persistentStateChunkKeys.has(key);
    let hasExplored = false;
    for (let i = 0; i < chunk.explored.length; i++) {
      if (chunk.explored[i] !== 0) {
        hasExplored = true;
        break;
      }
    }
    const isPersisted = this.persistedChunkKeys.has(key);
    if (hasLiveMeta || (hasExplored && !isPersisted)) {
      blockedReasons.push('HAS_PERSISTENT_STATE');
    }
    const priorEval = this.chunkStreaming.getChunkUnloadEvaluation(ncx, ncy);
    if (priorEval?.blockedReasons.includes('EXTERNAL_PIN')) {
      blockedReasons.push('EXTERNAL_PIN');
    }

    const eligibleClean = blockedReasons.length === 0;
    const flushableIfSaved =
      !hasLiveMeta &&
      blockedReasons.every((r) => r === 'DIRTY_UNSAVED' || r === 'HAS_PERSISTENT_STATE');

    return {
      eligibleClean,
      flushableIfSaved,
      blockedReasons,
      hasLivePersistentMetadata: hasLiveMeta,
    };
  }

  /**
   * Executes the mandatory 9-step safe chunk unload sequence:
   * 1. Confirm chunk is a valid unload candidate
   * 2. Re-confirm current activity (player, camera, entities, pins, legacy400, persistent state)
   * 3. Inspect dirty & persistence state
   * 4. Save via saveChunkAsync() if dirty or unpersisted and wait for completion
   * 5. Verify revision did not mutate after save
   * 6. Confirm persisted record exists in IndexedDB
   * 7. Invalidate ChunkEncodeCache & active ChunkRenderCache references
   * 8. Delete chunk from ChunkWorld
   * 9. Transition ChunkStreamingManager state to UNLOADED
   */
  public unloadChunkSafelyAsync(cx: number, cy: number): Promise<SafeUnloadResult> {
    const ncx = Math.floor(cx);
    const ncy = Math.floor(cy);
    const key = getChunkKey(ncx, ncy);
    const existingPending = this.pendingChunkUnloads.get(key);
    if (existingPending) {
      return existingPending;
    }

    const task = this.executeSafeChunkUnloadStepsAsync(ncx, ncy, key).finally(() => {
      this.pendingChunkUnloads.delete(key);
    });
    this.pendingChunkUnloads.set(key, task);
    return task;
  }

  private async executeSafeChunkUnloadStepsAsync(
    ncx: number,
    ncy: number,
    key: string
  ): Promise<SafeUnloadResult> {
    const chunkWorldSnapshot = this.chunkWorld;
    const streamingSnapshot = this.chunkStreaming;
    const worldSnapshot = this.world;
    if (!chunkWorldSnapshot || !streamingSnapshot || !worldSnapshot || !this.player) {
      return { key, cx: ncx, cy: ncy, unloaded: false, abortedReason: 'ENGINE_UNINITIALIZED' };
    }

    const chunk = chunkWorldSnapshot.getChunk(ncx, ncy);
    if (!chunk || !chunk.generated || chunk.unloaded) {
      return { key, cx: ncx, cy: ncy, unloaded: false, abortedReason: 'CHUNK_NOT_IN_MEMORY' };
    }

    // Step 1: Confirm chunk is an unload candidate (clean eligible OR flushable dirty/explored-only)
    const streamingEval = streamingSnapshot.getChunkUnloadEvaluation(ncx, ncy);
    if (streamingEval && !streamingEval.eligible) {
      const onlyFlushableBlockers =
        !streamingEval.hasLivePersistentMetadata &&
        streamingEval.blockedReasons.every(
          (r) => r === 'DIRTY_UNSAVED' || r === 'HAS_PERSISTENT_STATE'
        );
      if (!onlyFlushableBlockers) {
        return {
          key,
          cx: ncx,
          cy: ncy,
          unloaded: false,
          abortedReason: 'NOT_ELIGIBLE',
          blockedReasons: [...streamingEval.blockedReasons],
        };
      }
    }

    // Step 2: Re-confirm current activity right before persistence check
    const preSaveSafety = this.evaluateSingleChunkSafetyNow(ncx, ncy);
    if (!preSaveSafety.eligibleClean && !preSaveSafety.flushableIfSaved) {
      return {
        key,
        cx: ncx,
        cy: ncy,
        unloaded: false,
        abortedReason: 'NOT_ELIGIBLE',
        blockedReasons: preSaveSafety.blockedReasons,
      };
    }

    // Step 3: Check dirty / persisted state
    const driver = getActiveV3StoreDriver();
    if (!shouldUseV3Persistence() || !driver) {
      return {
        key,
        cx: ncx,
        cy: ncy,
        unloaded: false,
        abortedReason: 'V3_PERSISTENCE_UNAVAILABLE',
      };
    }

    const needsSave = chunk.dirty || !this.persistedChunkKeys.has(key);

    // Step 4: If dirty or not yet persisted, save chunk asynchronously and await completion
    if (needsSave) {
      const saveOk = await this.saveChunkAsync(ncx, ncy);
      if (
        !saveOk ||
        this.chunkWorld !== chunkWorldSnapshot ||
        this.chunkStreaming !== streamingSnapshot ||
        this.world !== worldSnapshot ||
        chunk.unloaded ||
        chunkWorldSnapshot.getChunk(ncx, ncy) !== chunk
      ) {
        return { key, cx: ncx, cy: ncy, unloaded: false, abortedReason: 'SAVE_FAILED' };
      }
    }

    // Step 5: Verify post-save revision & dirty state, and re-confirm no activity appeared during await
    const revAfterSave = chunkWorldSnapshot.getChunkRevision(ncx, ncy);
    if (chunk.dirty) {
      return { key, cx: ncx, cy: ncy, unloaded: false, abortedReason: 'STILL_DIRTY_AFTER_SAVE' };
    }
    const postSaveSafety = this.evaluateSingleChunkSafetyNow(ncx, ncy);
    if (!postSaveSafety.eligibleClean) {
      return {
        key,
        cx: ncx,
        cy: ncy,
        unloaded: false,
        abortedReason: 'ACTIVITY_REAPPEARED',
        blockedReasons: postSaveSafety.blockedReasons,
      };
    }

    // Step 6: Confirm persisted record exists in IndexedDB
    if (!this.persistedChunkKeys.has(key)) {
      return {
        key,
        cx: ncx,
        cy: ncy,
        unloaded: false,
        abortedReason: 'NOT_CONFIRMED_IN_INDEXEDDB',
      };
    }

    let storedRecord: unknown | null = null;
    try {
      storedRecord = await driver.readChunk(this.worldId, key);
    } catch {
      return {
        key,
        cx: ncx,
        cy: ncy,
        unloaded: false,
        abortedReason: 'NOT_CONFIRMED_IN_INDEXEDDB',
      };
    }

    try {
      const decodedStored = decodeAndValidateStoredChunkV3(storedRecord, {
        worldId: this.worldId,
        worldSeed: chunkWorldSnapshot.seed,
        expectedChunkKey: key,
      });
      if (decodedStored.revision < revAfterSave) {
        return {
          key,
          cx: ncx,
          cy: ncy,
          unloaded: false,
          abortedReason: 'NOT_CONFIRMED_IN_INDEXEDDB',
        };
      }
    } catch {
      return {
        key,
        cx: ncx,
        cy: ncy,
        unloaded: false,
        abortedReason: 'NOT_CONFIRMED_IN_INDEXEDDB',
      };
    }

    // Re-check after readChunk await: ensure world intact, no mid-await mutation, and still inactive
    if (
      this.chunkWorld !== chunkWorldSnapshot ||
      this.chunkStreaming !== streamingSnapshot ||
      chunk.unloaded ||
      chunkWorldSnapshot.getChunk(ncx, ncy) !== chunk
    ) {
      return { key, cx: ncx, cy: ncy, unloaded: false, abortedReason: 'CHUNK_NOT_IN_MEMORY' };
    }
    if (chunk.dirty || chunkWorldSnapshot.getChunkRevision(ncx, ncy) !== revAfterSave) {
      return {
        key,
        cx: ncx,
        cy: ncy,
        unloaded: false,
        abortedReason: 'REVISION_CHANGED_AFTER_SAVE',
      };
    }
    const finalSafety = this.evaluateSingleChunkSafetyNow(ncx, ncy);
    if (!finalSafety.eligibleClean) {
      return {
        key,
        cx: ncx,
        cy: ncy,
        unloaded: false,
        abortedReason: 'ACTIVITY_REAPPEARED',
        blockedReasons: finalSafety.blockedReasons,
      };
    }

    // Step 7: Invalidate encode cache & active render caches
    this.chunkEncodeCache.invalidate(key);
    this.invalidateChunkRenderCaches(ncx, ncy);

    // Step 8: Delete chunk from ChunkWorld
    const deleted = chunkWorldSnapshot.unloadChunk(ncx, ncy);
    if (!deleted) {
      return { key, cx: ncx, cy: ncy, unloaded: false, abortedReason: 'CHUNK_NOT_IN_MEMORY' };
    }

    // Step 9: Update ChunkStreamingManager state to UNLOADED
    streamingSnapshot.markChunkUnloaded(ncx, ncy);

    return { key, cx: ncx, cy: ncy, unloaded: true };
  }

  public evictChunksOverBudgetAsync(maxEvictions?: number): Promise<SafeUnloadResult[]> {
    if (this.unloadPassInFlight) {
      return this.unloadPassInFlight;
    }
    const run = (async (): Promise<SafeUnloadResult[]> => {
      await Promise.resolve();
      if (!this.world || !this.chunkWorld || !this.chunkStreaming || !this.player) {
        return [];
      }
      const { cx: legacyCoreX, cy: legacyCoreY } = this.getLegacyCoreCenter();
      const zoom = this.getCameraScale(
        this.lastStreamingCanvasWidth,
        this.lastStreamingCanvasHeight
      );
      const { activeEntityChunkKeys, persistentStateChunkKeys } =
        this.collectChunkStreamingActivitySets();
      this.chunkStreaming.refreshUnloadEvaluations({
        playerX: this.player.x,
        playerY: this.player.y,
        cameraX: this.cameraX,
        cameraY: this.cameraY,
        canvasWidth: this.lastStreamingCanvasWidth,
        canvasHeight: this.lastStreamingCanvasHeight,
        zoom,
        coordinateSpace: this.coordinateSpace,
        legacyCoreX,
        legacyCoreY,
        bounds: this.getWorldBounds(),
        restrictToBounds: !this.dynamicWorldBounds,
        saveInFlight: this.saveInFlight,
        activeEntityChunkKeys,
        persistentStateChunkKeys,
        persistedChunkKeys: this.persistedChunkKeys,
      });
      const candidates: ChunkLruMetadata[] = this.chunkStreaming.selectLruUnloadCandidates(
        maxEvictions,
        {
          allowDirtyFlushable: true,
          persistedChunkKeys: this.persistedChunkKeys,
        }
      );
      const results: SafeUnloadResult[] = [];
      for (const candidate of candidates) {
        const res = await this.unloadChunkSafelyAsync(candidate.cx, candidate.cy);
        results.push(res);
      }
      if (results.some((r) => r.unloaded)) {
        this.lastAutoEvictNoProgressAtMs = 0;
        this.lastAutoEvictNoProgressLoadedCount = -1;
      } else {
        this.lastAutoEvictNoProgressAtMs = Date.now();
        this.lastAutoEvictNoProgressLoadedCount = this.chunkWorld.getLoadedChunkCount();
      }
      return results;
    })().finally(() => {
      if (this.unloadPassInFlight === run) {
        this.unloadPassInFlight = null;
      }
    });
    this.unloadPassInFlight = run;
    return run;
  }

  public async flushPendingSaves(): Promise<boolean> {
    return this.saveQueueTail;
  }

  public saveNow(): boolean {
    if (this.debugItemsGrantedInSession || !this.world) {
      return false;
    }
    const chunkWorld = this.requireChunkWorld('saveNow');
    this.world.placedTileKeys = Array.from(this.placedTilesSet);
    this.world.skylights = Array.from(this.skylightsSet);

    if (!hasNativeIndexedDB() && !hasCustomV2StoreDriver() && !hasCustomV3StoreDriver()) {
      const { cx: legacyCoreX, cy: legacyCoreY } = this.getLegacyCoreCenter();
      const biomeName = getBiomeLabel(
        this.getBiomeAtTile(Math.floor(this.player.x), Math.floor(this.player.y))
      );
      const res = saveGameV2SyncMemoryFallback({
        player: this.player,
        world: this.world,
        chunkWorld,
        biomeName,
        coordinateSpace: this.coordinateSpace,
        legacyCoreX,
        legacyCoreY,
        encodeCache: this.chunkEncodeCache,
      });
      if (res.ok) {
        this.clearDirtyIfRevisionMatches(chunkWorld, res.capturedRevisions);
      }
      return res.ok;
    }

    void this.saveNowAsync().catch((err) => {
      console.error('Background save failed:', err);
    });
    return true;
  }

  public respawnPlayer() {
    this.recomputeMaxHp();
    this.player.hp = Math.round(this.player.maxHp * 0.8);
    this.player.hunger = Math.max(60, this.player.hunger ?? 100);
    this.hungerWarned = false;
    const { cx, cy } = this.getCoreCenter();

    let spawnAtBed = false;
    if (this.player.spawnX !== undefined && this.player.spawnY !== undefined) {
      const btx = Math.floor(this.player.spawnX);
      const bty = Math.floor(this.player.spawnY);
      if (this.getTile(btx, bty) === TileType.BED) {
        this.player.x = btx + 0.5;
        this.player.y = bty + 1.1;
        if (this.collidesCircleWithWorld(this.player.x, this.player.y, 0.32)) {
          this.player.x = btx + 0.5;
          this.player.y = bty - 0.6;
        }
        if (this.collidesCircleWithWorld(this.player.x, this.player.y, 0.32)) {
          this.player.x = cx + 0.5;
          this.player.y = cy + 2.5;
        } else {
          spawnAtBed = true;
        }
      } else {
        this.player.spawnX = undefined;
        this.player.spawnY = undefined;
      }
    }
    if (!spawnAtBed) {
      this.player.x = cx + 0.5;
      this.player.y = cy + 2.5;
    }

    // Reset Malugaz to Phase 1 full HP if fighting when player died
    const mFallback = this.getMalugazThroneFallback();
    for (const e of this.enemies) {
      if (e.type === EnemyType.BOSS_MALUGAZ) {
        e.hp = e.maxHp;
        e.phase = 1;
        e.aiState = 'IDLE';
        e.stateTimer = 0;
        e.x = e.homeX ?? mFallback.tx + 0.5;
        e.y = e.homeY ?? mFallback.ty + 0.5;
      }
    }

    this.player.invulnTimer = 2.0;
    this.cameraX = this.player.x;
    this.cameraY = this.player.y;
    this.updateChunkStreaming();
    this.projectiles = [];
    this.showBanner(spawnAtBed ? 'ベッドで目を覚ました' : '古代コアの力で蘇生した', 3.0);
    this.emitHud();
  }

  public showBanner(text: string, duration = 3.0) {
    this.bannerText = text;
    this.bannerTimer = duration;
  }

  private toChunkTileCoord(tx: number, ty: number): TileCoord2D {
    const legacyCore = this.getLegacyCoreCenter();
    const coreX = this.chunkTileAccess?.coreX ?? legacyCore.cx;
    const coreY = this.chunkTileAccess?.coreY ?? legacyCore.cy;
    return worldTileToChunkTile(tx, ty, this.coordinateSpace, coreX, coreY);
  }

  public isInWorldBounds(x: number, y: number): boolean {
    if (!this.world || !Number.isInteger(x) || !Number.isInteger(y)) {
      return false;
    }
    if (this.isDynamicWorldBoundsEnabled()) {
      return true;
    }
    const bounds = this.getWorldBounds();
    return (
      x >= bounds.minTx &&
      x <= bounds.maxTx &&
      y >= bounds.minTy &&
      y <= bounds.maxTy
    );
  }

  private isTileInGeneratedChunk(tx: number, ty: number): boolean {
    const access = this.requireChunkTileAccess('isTileInGeneratedChunk');
    if (!this.isInWorldBounds(tx, ty)) return false;
    const { tx: ntx, ty: nty } = this.toChunkTileCoord(tx, ty);
    return access.isChunkGeneratedAt(ntx, nty);
  }

  public getTile(tx: number, ty: number): TileType {
    const access = this.requireChunkTileAccess('getTile');
    if (!this.isInWorldBounds(tx, ty)) {
      return TileType.BEDROCK;
    }
    const { tx: ntx, ty: nty } = this.toChunkTileCoord(tx, ty);
    const val = access.getTile(ntx, nty);
    return val === undefined ? TileType.BEDROCK : val;
  }

  public setTile(tx: number, ty: number, tile: TileType) {
    const access = this.requireChunkTileAccess('setTile');
    if (!this.isInWorldBounds(tx, ty)) return;
    const { tx: ntx, ty: nty } = this.toChunkTileCoord(tx, ty);
    if (access.getTile(ntx, nty) === tile) return;
    access.setTile(ntx, nty, tile);
    if (this.chunkStreaming) {
      const { cx, cy } = worldToChunkCoord(ntx, nty);
      this.chunkStreaming.touchChunkAccess(cx, cy);
    }
  }

  public getBaseFloor(x: number, y: number): TileType {
    const access = this.requireChunkTileAccess('getBaseFloor');
    if (!this.isInWorldBounds(x, y)) {
      return TileType.DIRT_FLOOR;
    }
    const { tx: ntx, ty: nty } = this.toChunkTileCoord(x, y);
    const val = access.getBaseFloor(ntx, nty);
    return val === undefined ? TileType.DIRT_FLOOR : val;
  }

  public setBaseFloor(x: number, y: number, value: TileType): void {
    const access = this.requireChunkTileAccess('setBaseFloor');
    if (!this.isInWorldBounds(x, y)) return;
    const { tx: ntx, ty: nty } = this.toChunkTileCoord(x, y);
    if (access.getBaseFloor(ntx, nty) === value) return;
    access.setBaseFloor(ntx, nty, value);
    if (this.chunkStreaming) {
      const { cx, cy } = worldToChunkCoord(ntx, nty);
      this.chunkStreaming.touchChunkAccess(cx, cy);
    }
  }

  public isExplored(x: number, y: number): boolean {
    const access = this.requireChunkTileAccess('isExplored');
    if (!this.isInWorldBounds(x, y)) return false;
    const { tx: ntx, ty: nty } = this.toChunkTileCoord(x, y);
    return access.getExplored(ntx, nty) === 1;
  }

  public setExplored(x: number, y: number, value: boolean | number): void {
    const access = this.requireChunkTileAccess('setExplored');
    if (!this.isInWorldBounds(x, y)) return;
    const nextVal = value ? 1 : 0;
    const { tx: ntx, ty: nty } = this.toChunkTileCoord(x, y);
    if (access.getExplored(ntx, nty) === nextVal) return;
    access.setExplored(ntx, nty, nextVal);
    if (this.chunkStreaming) {
      const { cx, cy } = worldToChunkCoord(ntx, nty);
      this.chunkStreaming.touchChunkAccess(cx, cy);
    }
  }

  public isDebugChestAt(tx: number, ty: number): boolean {
    if (!isDevModeEnabled() || !this.world) return false;
    const { cx, cy } = this.getCoreCenter();
    return tx === cx + 3 && ty === cy;
  }

  private isSolid(tx: number, ty: number): boolean {
    if (this.isDebugChestAt(tx, ty)) return true;
    const t = this.getTile(tx, ty);
    if (t === TileType.WATER || t === TileType.LAVA) return true;
    return TILE_SPECS[t]?.isWall ?? false;
  }

  private isPlayerHoldingBoat(): boolean {
    const heldSlot = this.player.inventory[this.player.selectedHotbar];
    if (!heldSlot) return false;
    return ITEMS[heldSlot.itemId]?.isVehicle === 'BOAT';
  }

  private isSolidForPlayer(tx: number, ty: number): boolean {
    if (this.isDebugChestAt(tx, ty)) return true;
    const t = this.getTile(tx, ty);
    if (t === TileType.WATER) return !this.isPlayerHoldingBoat();
    if (t === TileType.LAVA) return true;
    return TILE_SPECS[t]?.isWall ?? false;
  }

  private isProjectileBlocked(tx: number, ty: number): boolean {
    if (this.isDebugChestAt(tx, ty)) return true;
    const t = this.getTile(tx, ty);
    if (t === TileType.WATER || t === TileType.LAVA) return false;
    return TILE_SPECS[t]?.isWall ?? false;
  }

  public getComputedStats() {
    const eq = this.player.equipment;
    let equipDefense = 0;
    let bonusHp = 0;
    let bonusAtk = 0;
    let bonusMineSpd = 0;
    let bonusSpd = 0;
    let equipCritChance = 0;
    let equipCritDamage = 0;
    let equipDodge = 0;
    let slimeSlowResistPct = 0;
    const hasAccessory = Boolean(eq.necklace || eq.ring1 || eq.ring2);

    const equipKeys: EquipmentSlotKey[] = [
      'helm',
      'breast',
      'pants',
      'necklace',
      'ring1',
      'ring2',
      'offhand',
      'lantern',
      'bag',
      'pet',
    ];
    for (const slotKey of equipKeys) {
      const id = eq[slotKey];
      if (!id) continue;
      const def = ITEMS[id];
      if (!def) continue;
      const eff = getEffectiveItemStats(id, this.player.equipmentMeta?.[slotKey]);
      equipDefense += eff.defense;
      bonusHp += eff.bonusMaxHp;
      bonusAtk += eff.bonusAttack;
      bonusMineSpd += eff.bonusMiningSpeed;
      bonusSpd += eff.bonusSpeed;
      equipCritChance += eff.bonusCritChancePct;
      equipCritDamage += eff.bonusCritDamagePct;
      equipDodge += eff.bonusDodgePct;
      slimeSlowResistPct += eff.slimeSlowResistPct ?? 0;
    }

    for (const pId of this.player.pouches ?? []) {
      if (!pId) continue;
      const pDef = ITEMS[pId];
      if (!pDef) continue;
      equipDefense += pDef.defense ?? 0;
      bonusHp += pDef.bonusMaxHp ?? 0;
      bonusAtk += pDef.bonusAttack ?? 0;
      bonusMineSpd += pDef.bonusMiningSpeed ?? 0;
      bonusSpd += pDef.bonusSpeed ?? 0;
    }

    const petBonus = eq.pet ? getPetBonuses(this.player.petState ?? createDefaultPetState()) : null;
    if (petBonus) {
      equipDefense += petBonus.defense;
      bonusHp += petBonus.maxHp;
      bonusMineSpd += petBonus.miningSpeedPct / 100;
      bonusSpd += petBonus.speedPct / 100;
      equipCritChance += petBonus.critChancePct;
      equipCritDamage += petBonus.critDamagePct;
      equipDodge += petBonus.dodgePct;
    }

    const skills = this.ensureSkills();
    const heldSlot = this.player.inventory[this.player.selectedHotbar];
    const heldDef = heldSlot ? ITEMS[heldSlot.itemId] : null;
    const heldEff = heldSlot ? getEffectiveItemStats(heldSlot.itemId, heldSlot) : null;
    const baseWeaponAtk = heldEff && heldDef?.attackDamage ? (heldEff.broken ? 4 : heldEff.attackDamage) : 4;
    const isBow = Boolean(heldDef?.weaponStyle === WeaponStyle.BOW && !heldEff?.broken);

    // Mining ranks
    const mine0 = getTalentRank(skills, 'mining', 'mine_0');
    const mine1r = getTalentRank(skills, 'mining', 'mine_1r');
    const mine2l = getTalentRank(skills, 'mining', 'mine_2l');
    const mine2c = getTalentRank(skills, 'mining', 'mine_2c');
    const mine3l = getTalentRank(skills, 'mining', 'mine_3l');

    // Running ranks
    const run1l = getTalentRank(skills, 'running', 'run_1l');
    const run1r = getTalentRank(skills, 'running', 'run_1r');
    const run2l = getTalentRank(skills, 'running', 'run_2l');
    const run2c = getTalentRank(skills, 'running', 'run_2c');
    const run2r = getTalentRank(skills, 'running', 'run_2r');
    const run3r = getTalentRank(skills, 'running', 'run_3r');

    // Melee ranks
    const melee0 = getTalentRank(skills, 'melee', 'melee_0');
    const melee1r = getTalentRank(skills, 'melee', 'melee_1r');
    const melee2l = getTalentRank(skills, 'melee', 'melee_2l');
    const melee2r = getTalentRank(skills, 'melee', 'melee_2r');
    const melee3l = getTalentRank(skills, 'melee', 'melee_3l');

    // Vitality ranks
    const vit0 = getTalentRank(skills, 'vitality', 'vit_0');
    const vit1l = getTalentRank(skills, 'vitality', 'vit_1l');
    const vit1r = getTalentRank(skills, 'vitality', 'vit_1r');
    const vit2l = getTalentRank(skills, 'vitality', 'vit_2l');
    const vit2c = getTalentRank(skills, 'vitality', 'vit_2c');

    // Crafting ranks
    const craft1r = getTalentRank(skills, 'crafting', 'craft_1r');
    const craft2r = getTalentRank(skills, 'crafting', 'craft_2r');
    const craft3r = getTalentRank(skills, 'crafting', 'craft_3r');

    // Range ranks
    const range0 = getTalentRank(skills, 'range', 'range_0');
    const range3l = getTalentRank(skills, 'range', 'range_3l');
    const range3r = getTalentRank(skills, 'range', 'range_3r');

    // Gardening & Cooking ranks
    const garden2l = getTalentRank(skills, 'gardening', 'garden_2l');
    const garden2c = getTalentRank(skills, 'gardening', 'garden_2c');
    const cook1r = getTalentRank(skills, 'cooking', 'cook_1r');
    const cook2l = getTalentRank(skills, 'cooking', 'cook_2l');
    const cook2r = getTalentRank(skills, 'cooking', 'cook_2r');
    const cook3r = getTalentRank(skills, 'cooking', 'cook_3r');

    // Max HP: Base 100 + Vitality Lv (+1/lv) + Maxed Out! (% of sum skill levels) + equip + Titan Soul (Druidra)
    const totalSkillLvs = getSumSkillLevelsAboveOne(skills);
    const maxedOutHp = Math.floor(totalSkillLvs * vit0 * 0.06);
    const souls = this.player.souls;
    const druidraMult = souls?.druidra?.unlocked && souls?.druidra?.active ? 1.1 : 1.0;
    const crydraMult = souls?.crydra?.unlocked && souls?.crydra?.active ? 1.1 : 1.0;
    const pydraMult = souls?.pydra?.unlocked && souls?.pydra?.active ? 1.1 : 1.0;
    const permHp = this.player.permanentHpBonus ?? 0;
    const maxHp = Math.round((100 + (skills.vitality.level - 1) + maxedOutHp + bonusHp + permHp) * druidraMult);

    // Move Speed
    const hungerPenalty = this.player.hunger <= 0 ? 0.8 : 1.0;
    const tempoActive = this.continuousMoveTimer >= 1.8;
    const extraRunSpd =
      (skills.running.level - 1) * 0.001 +
      (tempoActive ? run1r * 0.02 : 0) +
      (this.dashSpeedBuffTimer > 0 ? run2r * 0.04 : 0) +
      (this.mineRunBuffTimer > 0 ? mine3l * 0.04 : 0) +
      bonusSpd +
      this.player.buffSpeed * (1 + cook1r * 0.2);
    const moveSpeedMult = (1 + extraRunSpd) * hungerPenalty;

    // Defense (Crafting base +0.5%/lv armor, High quality equip, Unbreakable, Breaking barriers, Crydra Soul)
    const armorMult =
      1 +
      (skills.crafting.level - 1) * 0.005 +
      craft1r * 0.03 +
      (this.player.hp < maxHp * 0.5 ? craft3r * 0.06 : 0);
    const speedIncreasePct = Math.max(0, (moveSpeedMult - 1) * 100);
    const breakingBarriersDef = Math.floor((speedIncreasePct * run3r * 0.06) / 2);
    const cookBuffDef = Math.round((this.player.buffDefense ?? 0) * (1 + cook1r * 0.2));
    const defense = Math.round((Math.round(equipDefense * armorMult) + breakingBarriersDef + cookBuffDef) * crydraMult);

    // Mining Damage & Speed
    const miningPower = heldEff ? heldEff.miningPower : 0;
    const baseMineDmg = miningPower > 0 ? 8 + miningPower * 4 + (skills.mining.level - 1) : skills.mining.level - 1;
    const miningDamage = Math.round(
      baseMineDmg * (1 + mine0 * 0.02) * (heldEff ? heldEff.miningDamageMult : 1)
    );
    const miningSpeedMult =
      (heldEff ? heldEff.miningSpeed : 1) *
      (1 + mine2c * 0.03 + (this.mineAlloyBuffTimer > 0 ? mine1r * 0.04 : 0) + bonusMineSpd) *
      hungerPenalty;

    // Conditionals for Damage
    const fullHpDmg = this.player.hp >= maxHp * 0.99 ? vit1l * 0.02 : 0;
    const lowHpDmg = this.player.hp < maxHp * 0.5 ? vit1r * 0.04 : 0;
    const foodAuraDmg = this.player.buffTimer > 0 ? cook2r * 0.04 : 0;
    const tempoDmg = tempoActive ? run2c * 0.03 : 0;
    const jewelryAtk = hasAccessory ? craft2r * 2 : 0;
    const minerStrengthAtk = Math.round(miningDamage * mine2l * 0.02);
    const cookBuffAtk = this.player.buffAttack * (1 + cook1r * 0.2);
    const petDmgBonus = petBonus ? petBonus.damagePct / 100 : 0;

    // Melee Damage
    const potionMeleePct = this.player.buffTimer > 0 ? (this.player.buffMeleePct ?? 0) * (1 + cook1r * 0.2) : 0;
    const potionRangePct = this.player.buffTimer > 0 ? (this.player.buffRangePct ?? 0) * (1 + cook1r * 0.2) : 0;
    const meleeSkillMult =
      (1 +
        (skills.melee.level - 1) * 0.005 +
        this.meleeAngerStacks * 0.01 +
        (this.rangeChargeMeleeTimer > 0 ? 0.3 : 0) +
        fullHpDmg +
        lowHpDmg +
        foodAuraDmg +
        tempoDmg +
        potionMeleePct +
        petDmgBonus) *
      pydraMult;
    const meleeBase = (isBow ? 4 : baseWeaponAtk) + bonusAtk + cookBuffAtk + jewelryAtk + minerStrengthAtk;
    const meleeDamage = Math.round(meleeBase * meleeSkillMult);

    // Range Damage
    const stationaryRangeBonus = this.stationaryTimer >= 3 ? range3l * 0.05 : 0;
    const rangeSkillMult =
      (1 +
        (skills.range.level - 1) * 0.005 +
        this.rangeMomentumStacks * 0.02 +
        stationaryRangeBonus +
        fullHpDmg +
        lowHpDmg +
        foodAuraDmg +
        tempoDmg +
        potionRangePct +
        petDmgBonus) *
      pydraMult;
    const rangeBase = (isBow ? baseWeaponAtk : 8) + bonusAtk + cookBuffAtk + jewelryAtk;
    const rangeDamage = Math.round(rangeBase * rangeSkillMult);

    const attack = isBow ? rangeDamage : meleeDamage;

    // Secondary combat stats
    const critChancePct =
      equipCritChance + melee2l * 2 + (isBow && this.rangeWeaknessTimer > 0 ? 50 : 0);
    const critDamagePct =
      150 + equipCritDamage + melee2r * 6 + range3r * 8 + garden2l * 5;
    const dodgeChancePct =
      equipDodge + run1l * 2 + run2l * 2 + getTalentRank(skills, 'fishing', 'fish_2l') * 2;
    const meleeSpeedPct =
      100 +
      melee0 * 2 +
      (this.meleeFuryTimer > 0 ? melee1r * 6 : 0) +
      (this.player.buffTimer > 0 ? cook2l : 0);
    const rangeSpeedPct = 100 + range0 * 2;
    const bossDamagePct = melee3l * 4 + (petBonus?.bossDamagePct ?? 0);
    const thornsDamage = garden2c * 10;
    const lifeRegenBase =
      (this.player.hunger >= 70 - getTalentRank(skills, 'cooking', 'cook_1l') * 2 ? 1.5 : 0) +
      (this.player.hp < maxHp * 0.5 ? vit2l * 0.2 : 0) +
      cook3r * 0.1;
    const lifeRegenPerSec = Number((lifeRegenBase * (1 + vit2c * 0.06)).toFixed(2));

    return {
      attack,
      meleeDamage,
      rangeDamage,
      defense,
      miningPower,
      miningDamage,
      miningSpeedMult,
      moveSpeedMult,
      maxHp,
      critChancePct,
      critDamagePct,
      dodgeChancePct,
      meleeSpeedPct,
      rangeSpeedPct,
      bossDamagePct,
      thornsDamage,
      lifeRegenPerSec,
      slimeSlowResistPct,
    };
  }

  public recomputeMaxHp() {
    const stats = this.getComputedStats();
    this.player.maxHp = stats.maxHp;
    if (this.player.hp > this.player.maxHp) {
      this.player.hp = this.player.maxHp;
    }
  }

  public addSkillExp(skillId: SkillId, amount: number) {
    if (amount <= 0) return;
    const skills = this.ensureSkills();
    const entry = skills[skillId];
    if (entry.level >= MAX_SKILL_LEVEL) {
      entry.exp = 0;
      entry.expToNext = 0;
      return;
    }

    entry.exp += amount;
    const label = SKILL_DEFINITIONS[skillId].name;

    while (entry.level < MAX_SKILL_LEVEL && entry.exp >= entry.expToNext) {
      entry.exp -= entry.expToNext;
      entry.level += 1;
      entry.expToNext = getSkillExpForNextLevel(entry.level);

      let gainedPts = 0;
      if (entry.level % 5 === 0) gainedPts += 1;
      if (entry.level === MAX_SKILL_LEVEL) gainedPts += 5;
      if (gainedPts > 0) {
        entry.points += gainedPts;
      }

      this.recomputeMaxHp();
      if (skillId === 'vitality') {
        this.player.hp = Math.min(this.player.maxHp, this.player.hp + 1);
      }

      sound.levelUp();
      this.addFloatingText(
        this.player.x,
        this.player.y - 0.95,
        `${label} Lv.${entry.level}${gainedPts > 0 ? ` (+${gainedPts}Pt)` : ''}`,
        gainedPts > 0 ? '#facc15' : '#38bdf8'
      );
      if (gainedPts > 0) {
        this.showBanner(`${label} Lv.${entry.level} 到達！ スキルポイント +${gainedPts}`, 3.2);
      }
    }

    if (entry.level >= MAX_SKILL_LEVEL) {
      entry.exp = 0;
      entry.expToNext = 0;
    }
  }

  public unlockTalentNode(skillId: SkillId, nodeId: string): boolean {
    const skills = this.ensureSkills();
    const node = SKILL_TREES[skillId]?.find((n) => n.id === nodeId);
    if (!node || !canUnlockTalent(skills, skillId, node)) return false;

    const entry = skills[skillId];
    entry.points -= 1;
    entry.talents[nodeId] = (entry.talents[nodeId] ?? 0) + 1;

    this.recomputeMaxHp();
    sound.craft();
    this.emitHud();
    return true;
  }

  public resetSkillTalents(skillId: SkillId): boolean {
    const skills = this.ensureSkills();
    const entry = skills[skillId];
    if (!entry) return false;
    if (getSpentSkillPoints(entry) <= 0) return false;
    if (this.countItem('ancient_coin') < RESET_ANCIENT_COIN_COST) {
      sound.cantMine();
      this.addFloatingText(
        this.player.x,
        this.player.y - 0.8,
        `古代のコイン×${RESET_ANCIENT_COIN_COST}が必要`,
        '#f87171'
      );
      return false;
    }

    this.consumeItem('ancient_coin', RESET_ANCIENT_COIN_COST);
    entry.talents = {};
    entry.points = getEarnedSkillPointsForLevel(entry.level);
    this.recomputeMaxHp();
    sound.craft();
    this.emitHud();
    return true;
  }

  public addPetExp(amount: number) {
    if (amount <= 0 || !this.player.equipment.pet) return;
    this.ensureSkills();
    const pet = this.player.petState;
    if (pet.level >= MAX_PET_LEVEL) {
      pet.exp = 0;
      pet.expToNext = 0;
      return;
    }
    pet.exp += amount;
    while (pet.level < MAX_PET_LEVEL && pet.exp >= pet.expToNext) {
      pet.exp -= pet.expToNext;
      pet.level += 1;
      pet.expToNext = getPetExpForNextLevel(pet.level);
      const earnedAfter = getEarnedPetPointsForLevel(pet.level);
      const earnedBefore = getEarnedPetPointsForLevel(pet.level - 1);
      const delta = earnedAfter - earnedBefore;
      if (delta > 0) {
        pet.points += delta;
      }
      sound.levelUp();
      this.addFloatingText(
        this.player.x,
        this.player.y - 1.1,
        `${pet.name} Lv.${pet.level}${delta > 0 ? ` (+${delta}Pt)` : ''}`,
        '#4ade80'
      );
      this.recomputeMaxHp();
    }
    if (pet.level >= MAX_PET_LEVEL) {
      pet.exp = 0;
      pet.expToNext = 0;
    }
  }

  public unlockPetSkill(skillId: PetSkillId): boolean {
    if (!this.player.equipment.pet) return false;
    this.ensureSkills();
    const pet = this.player.petState;
    const rank = pet.skills[skillId] ?? 0;
    if (pet.points <= 0 || rank >= PET_SKILL_MAX_RANK) return false;
    pet.points -= 1;
    pet.skills[skillId] = rank + 1;
    this.recomputeMaxHp();
    sound.craft();
    this.emitHud();
    return true;
  }

  public resetPetSkills(): boolean {
    if (!this.player.equipment.pet) return false;
    this.ensureSkills();
    const pet = this.player.petState;
    if (getSpentPetPoints(pet) <= 0) return false;
    if (this.countItem('ancient_coin') < RESET_ANCIENT_COIN_COST) {
      sound.cantMine();
      return false;
    }
    this.consumeItem('ancient_coin', RESET_ANCIENT_COIN_COST);
    for (const k of Object.keys(pet.skills) as PetSkillId[]) {
      pet.skills[k] = 0;
    }
    pet.points = getEarnedPetPointsForLevel(pet.level);
    this.recomputeMaxHp();
    sound.craft();
    this.emitHud();
    return true;
  }

  public renamePet(rawName: string): boolean {
    if (!this.player.equipment.pet) return false;
    this.ensureSkills();
    const trimmed = rawName.trim().slice(0, 16);
    if (!trimmed) return false;
    this.player.petState.name = trimmed;
    sound.place();
    this.emitHud();
    return true;
  }

  public toggleSoulActive(soulId: SoulId): boolean {
    this.ensureSkills();
    const entry = this.player.souls[soulId];
    if (!entry || !entry.unlocked) return false;
    entry.active = !entry.active;
    this.recomputeMaxHp();
    sound.place();
    this.emitHud();
    return true;
  }

  private getActiveInventoryLength(): number {
    const bonus = this.player.equipment?.bag
      ? (ITEMS[this.player.equipment.bag]?.bagBonusSlots ?? 10)
      : 0;
    return 30 + bonus;
  }

  private relocateOverflowBackpackSlots() {
    const activeLen = this.getActiveInventoryLength();
    if (activeLen >= this.player.inventory.length) return;
    for (let i = activeLen; i < this.player.inventory.length; i++) {
      const overflow = this.player.inventory[i];
      if (!overflow) continue;
      this.player.inventory[i] = null;
      const def = ITEMS[overflow.itemId];
      let rem = overflow.count;

      for (let j = 0; j < activeLen && rem > 0; j++) {
        const s = this.player.inventory[j];
        if (s && canSlotsStack(s, overflow) && s.count < def.maxStack) {
          const take = Math.min(rem, def.maxStack - s.count);
          s.count += take;
          rem -= take;
        }
      }
      for (let j = 0; j < activeLen && rem > 0; j++) {
        if (!this.player.inventory[j]) {
          const take = Math.min(rem, def.maxStack);
          this.player.inventory[j] = cloneInventorySlot(overflow, take);
          rem -= take;
        }
      }
      if (rem > 0) {
        this.spawnDrop(this.player.x, this.player.y + 0.5, overflow.itemId, rem, true, overflow.dishData);
      }
    }
  }

  public addItemToInventory(
    itemId: ItemId,
    count: number,
    dishData?: CookedDishData,
    itemMeta?: EquipItemMeta,
    isDebugItem = false
  ): number {
    const def = ITEMS[itemId];
    let remaining = count;
    const invLen = this.getActiveInventoryLength();
    const effectiveMeta: EquipItemMeta | undefined = isDebugItem
      ? { ...itemMeta, debugItem: true }
      : itemMeta;
    const hasMetaDurability = getSlotDurabilityState(itemId, effectiveMeta) !== null;
    const probe: InventorySlot = {
      itemId,
      count: 1,
      ...(dishData ? { dishData } : {}),
      ...(effectiveMeta?.debugItem ? { debugItem: true } : {}),
    };

    // 1. Fill existing stacks (only if non-durability stackable)
    if (!hasMetaDurability && def.maxStack > 1) {
      for (let i = 0; i < invLen && remaining > 0; i++) {
        const slot = this.player.inventory[i];
        if (slot && canSlotsStack(slot, probe) && slot.count < def.maxStack) {
          const take = Math.min(remaining, def.maxStack - slot.count);
          slot.count += take;
          remaining -= take;
        }
      }
    }

    // 2. Fill empty slots (hotbar 0..9 first, then active backpack)
    for (let i = 0; i < invLen && remaining > 0; i++) {
      if (!this.player.inventory[i]) {
        const take = Math.min(remaining, def.maxStack);
        const created = createSlotWithDurability(itemId, take, effectiveMeta);
        if (dishData) created.dishData = cloneDishData(dishData);
        if (effectiveMeta?.debugItem) created.debugItem = true;
        this.player.inventory[i] = created;
        remaining -= take;
      }
    }

    this.emitHud();
    return remaining;
  }

  public grantDebugChestItem(itemId: ItemId, count: number): boolean {
    if (!isDevModeEnabled()) return false;
    const def = ITEMS[itemId];
    if (!def) return false;
    const safeCount = Math.max(1, Math.min(def.maxStack, Math.floor(count)));
    this.debugItemsGrantedInSession = true;
    const rem = this.addItemToInventory(itemId, safeCount, undefined, undefined, true);
    const gained = safeCount - rem;
    if (gained > 0) {
      sound.pickup();
      this.addFloatingText(
        this.player.x,
        this.player.y - 0.7,
        `[DEV] +${def.name}${gained > 1 ? ` ×${gained}` : ''}`,
        '#38bdf8'
      );
      this.emitHud();
      return true;
    }
    sound.cantMine();
    this.addFloatingText(this.player.x, this.player.y - 0.7, 'インベントリに空きがありません', '#f87171');
    return false;
  }

  public purgeDebugItemsFromSession() {
    if (!this.player || !this.world) return;
    for (let i = 0; i < this.player.inventory.length; i++) {
      if (this.player.inventory[i]?.debugItem) {
        this.player.inventory[i] = null;
      }
    }
    for (let pi = 0; pi < this.player.pouchInventories.length; pi++) {
      const pInv = this.player.pouchInventories[pi];
      if (!pInv) continue;
      for (let si = 0; si < pInv.length; si++) {
        if (pInv[si]?.debugItem) pInv[si] = null;
      }
    }
    if (this.player.trashedItem?.debugItem) {
      this.player.trashedItem = null;
    }
    if (this.player.equipmentMeta) {
      for (const sk of Object.keys(this.player.equipmentMeta) as EquipmentSlotKey[]) {
        if (this.player.equipmentMeta[sk]?.debugItem) {
          this.player.equipment[sk] = null;
          delete this.player.equipmentMeta[sk];
        }
      }
    }
    if (this.player.loadouts && this.player.loadoutMeta) {
      for (let li = 0; li < 3; li++) {
        const meta = this.player.loadoutMeta[li];
        const lo = this.player.loadouts[li];
        if (!meta || !lo) continue;
        for (const lk of Object.keys(meta) as LoadoutSlotKey[]) {
          if (meta[lk]?.debugItem) {
            lo[lk] = null;
            delete meta[lk];
          }
        }
      }
    }
    for (const c of Object.values(this.world.chests)) {
      for (let i = 0; i < c.slots.length; i++) {
        if (c.slots[i]?.debugItem) c.slots[i] = null;
      }
    }
    for (const f of Object.values(this.world.furnaces || {})) {
      if (f.input?.debugItem) f.input = null;
      if (f.output?.debugItem) f.output = null;
    }
    for (const p of Object.values(this.world.cookingPots || {})) {
      if (p.slot1?.debugItem) p.slot1 = null;
      if (p.slot2?.debugItem) p.slot2 = null;
      if (p.output?.debugItem) p.output = null;
    }
    for (const s of Object.values(this.world.salvageStations || {})) {
      for (let i = 0; i < s.slots.length; i++) {
        if (s.slots[i]?.debugItem) s.slots[i] = null;
      }
    }
    this.drops = this.drops.filter((d) => !d.debugItem);
    this.recomputeMaxHp();
    this.emitHud();
  }

  private addPickedItemToInventoryOrPouch(
    itemId: ItemId,
    count: number,
    dishData?: CookedDishData,
    itemMeta?: EquipItemMeta
  ): number {
    const def = ITEMS[itemId];
    let remaining = count;
    const invLen = this.getActiveInventoryLength();
    const hasMetaDurability = getSlotDurabilityState(itemId, itemMeta) !== null;
    const probe: InventorySlot = {
      itemId,
      count: 1,
      ...(dishData ? { dishData } : {}),
      ...(itemMeta?.debugItem ? { debugItem: true } : {}),
    };

    // 1. Fill existing stacks in main inventory
    if (!hasMetaDurability && def.maxStack > 1) {
      for (let i = 0; i < invLen && remaining > 0; i++) {
        const slot = this.player.inventory[i];
        if (slot && canSlotsStack(slot, probe) && slot.count < def.maxStack) {
          const take = Math.min(remaining, def.maxStack - slot.count);
          slot.count += take;
          remaining -= take;
        }
      }
    }

    // 2. Route to matching specialized pouches (ORE_BLOCK, SEED_CROP, VALUABLE) if equipped
    for (let pi = 0; pi < 4 && remaining > 0; pi++) {
      const pId = this.player.pouches?.[pi];
      if (!pId) continue;
      const pDef = ITEMS[pId];
      const cat = pDef.pouchCategory;
      if (!cat) continue;
      if (!canItemFitPouchCategory(cat, def, itemId)) continue;
      const slots = this.player.pouchInventories[pi];
      for (let si = 0; si < slots.length && remaining > 0; si++) {
        const ps = slots[si];
        if (ps && canSlotsStack(ps, probe) && ps.count < def.maxStack) {
          const take = Math.min(remaining, def.maxStack - ps.count);
          ps.count += take;
          remaining -= take;
        }
      }
      for (let si = 0; si < slots.length && remaining > 0; si++) {
        if (!slots[si]) {
          const take = Math.min(remaining, def.maxStack);
          const created = createSlotWithDurability(itemId, take, itemMeta);
          if (dishData) created.dishData = cloneDishData(dishData);
          if (itemMeta?.debugItem) created.debugItem = true;
          slots[si] = created;
          remaining -= take;
        }
      }
    }

    // 3. Fill empty slots in active main inventory
    for (let i = 0; i < invLen && remaining > 0; i++) {
      if (!this.player.inventory[i]) {
        const take = Math.min(remaining, def.maxStack);
        const created = createSlotWithDurability(itemId, take, itemMeta);
        if (dishData) created.dishData = cloneDishData(dishData);
        if (itemMeta?.debugItem) created.debugItem = true;
        this.player.inventory[i] = created;
        remaining -= take;
      }
    }

    this.emitHud();
    return remaining;
  }

  public countItem(itemId: ItemId): number {
    let total = 0;
    for (const slot of this.player.inventory) {
      if (slot && slot.itemId === itemId) total += slot.count;
    }
    for (const pouchInv of this.player.pouchInventories ?? []) {
      for (const ps of pouchInv) {
        if (ps && ps.itemId === itemId) total += ps.count;
      }
    }
    return total;
  }

  public consumeItem(itemId: ItemId, count: number): boolean {
    if (this.countItem(itemId) < count) return false;
    let rem = count;
    for (let i = this.player.inventory.length - 1; i >= 0 && rem > 0; i--) {
      const slot = this.player.inventory[i];
      if (slot && slot.itemId === itemId) {
        const take = Math.min(rem, slot.count);
        slot.count -= take;
        rem -= take;
        if (slot.count <= 0) {
          this.player.inventory[i] = null;
        }
      }
    }
    for (let pi = 3; pi >= 0 && rem > 0; pi--) {
      const slots = this.player.pouchInventories?.[pi];
      if (!slots) continue;
      for (let si = slots.length - 1; si >= 0 && rem > 0; si--) {
        const ps = slots[si];
        if (ps && ps.itemId === itemId) {
          const take = Math.min(rem, ps.count);
          ps.count -= take;
          rem -= take;
          if (ps.count <= 0) {
            slots[si] = null;
          }
        }
      }
    }
    this.emitHud();
    return true;
  }

  private isCookingRecipe(recipe: CraftRecipe): boolean {
    return recipe.station === 'COOKING_POT';
  }

  private getStationForTile(tile: TileType): CraftingStation | null {
    for (const st of Object.keys(STATION_INFO) as CraftingStation[]) {
      if (STATION_INFO[st].tile === tile) return st;
    }
    return null;
  }

  public setActiveStationTile(info: { tx: number; ty: number; station: CraftingStation } | null) {
    this.activeStationTile = info;
    this.emitHud();
  }

  private doesTileSatisfyStation(
    tileStation: CraftingStation | null,
    requiredStation: CraftingStation
  ): boolean {
    if (!tileStation) return false;
    if (tileStation === requiredStation) return true;
    const reqWbIdx = WORKBENCH_TIERS.indexOf(requiredStation);
    if (reqWbIdx >= 0) {
      const actualWbIdx = WORKBENCH_TIERS.indexOf(tileStation);
      return actualWbIdx >= reqWbIdx;
    }
    const reqAnvIdx = ANVIL_TIERS.indexOf(requiredStation);
    if (reqAnvIdx >= 0) {
      const actualAnvIdx = ANVIL_TIERS.indexOf(tileStation);
      return actualAnvIdx >= reqAnvIdx;
    }
    return false;
  }

  private resolveStationCenter(station: CraftingStation): { tx: number; ty: number } | null {
    if (this.activeStationTile) {
      const { tx, ty } = this.activeStationTile;
      const distToPlayer = Math.hypot(tx + 0.5 - this.player.x, ty + 0.5 - this.player.y);
      const actualSt = this.getStationForTile(this.getTile(tx, ty));
      if (distToPlayer <= 4.8 && this.doesTileSatisfyStation(actualSt, station)) {
        return { tx, ty };
      }
    }

    const px = Math.floor(this.player.x);
    const py = Math.floor(this.player.y);
    let best: { tx: number; ty: number; distSq: number } | null = null;
    for (let dy = -3; dy <= 3; dy++) {
      for (let dx = -3; dx <= 3; dx++) {
        const tx = px + dx;
        const ty = py + dy;
        const actualSt = this.getStationForTile(this.getTile(tx, ty));
        if (!this.doesTileSatisfyStation(actualSt, station)) continue;
        const distSq = dx * dx + dy * dy;
        if (!best || distSq < best.distSq) {
          best = { tx, ty, distSq };
        }
      }
    }
    return best ? { tx: best.tx, ty: best.ty } : null;
  }

  public getNearbyCraftingChests(
    station: StationRequirement
  ): Array<{ key: string; chest: ChestData; distSq: number }> {
    if (station === 'NONE') return [];
    const center = this.resolveStationCenter(station);
    if (!center) return [];

    const maxDistSq = CHEST_CRAFT_RADIUS * CHEST_CRAFT_RADIUS;
    const found: Array<{ key: string; chest: ChestData; distSq: number }> = [];
    for (const [key, chest] of Object.entries(this.world.chests)) {
      const parts = key.split(',');
      if (parts.length !== 2) continue;
      const cx = Number(parts[0]);
      const cy = Number(parts[1]);
      if (!Number.isInteger(cx) || !Number.isInteger(cy)) continue;
      if (!this.isChestTile(this.getTile(cx, cy))) continue;

      const dx = cx - center.tx;
      const dy = cy - center.ty;
      const distSq = dx * dx + dy * dy;
      if (distSq <= maxDistSq) {
        found.push({ key, chest, distSq });
      }
    }

    found.sort((a, b) => a.distSq - b.distSq || a.key.localeCompare(b.key));
    return found.slice(0, CHEST_CRAFT_MAX_CHESTS);
  }

  public countCraftingMaterial(
    itemId: ItemId,
    station: StationRequirement,
    chests?: Array<{ key: string; chest: ChestData; distSq: number }>
  ): number {
    let total = this.countItem(itemId);
    if (station === 'NONE') return total;
    const targetChests = chests ?? this.getNearbyCraftingChests(station);
    for (const entry of targetChests) {
      for (const slot of entry.chest.slots) {
        if (slot && slot.itemId === itemId) {
          total += slot.count;
        }
      }
    }
    return total;
  }

  private consumeCraftingMaterial(
    itemId: ItemId,
    count: number,
    chests: Array<{ key: string; chest: ChestData; distSq: number }>
  ) {
    let rem = count;
    // 1. Player main inventory first (end-to-start, matching consumeItem)
    for (let i = this.player.inventory.length - 1; i >= 0 && rem > 0; i--) {
      const slot = this.player.inventory[i];
      if (slot && slot.itemId === itemId) {
        const take = Math.min(rem, slot.count);
        slot.count -= take;
        rem -= take;
        if (slot.count <= 0) {
          this.player.inventory[i] = null;
        }
      }
    }
    // 2. Player pouches next
    for (let pi = 3; pi >= 0 && rem > 0; pi--) {
      const slots = this.player.pouchInventories?.[pi];
      if (!slots) continue;
      for (let si = slots.length - 1; si >= 0 && rem > 0; si--) {
        const ps = slots[si];
        if (ps && ps.itemId === itemId) {
          const take = Math.min(rem, ps.count);
          ps.count -= take;
          rem -= take;
          if (ps.count <= 0) {
            slots[si] = null;
          }
        }
      }
    }
    // 3. Nearest chests in ascending distance order (do NOT move items into inventory)
    for (const entry of chests) {
      if (rem <= 0) break;
      const cSlots = entry.chest.slots;
      for (let si = 0; si < cSlots.length && rem > 0; si++) {
        const cs = cSlots[si];
        if (cs && cs.itemId === itemId) {
          const take = Math.min(rem, cs.count);
          cs.count -= take;
          rem -= take;
          if (cs.count <= 0) {
            cSlots[si] = null;
          }
        }
      }
    }
  }

  public isTilePowered(startTx: number, startTy: number): boolean {
    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const;
    const queue: Array<[number, number]> = [[startTx, startTy]];
    const visited = new Set<string>([`${startTx},${startTy}`]);
    let head = 0;

    while (head < queue.length && visited.size <= 512) {
      const [cx, cy] = queue[head++];
      for (const [dx, dy] of dirs) {
        const nx = cx + dx;
        const ny = cy + dy;
        const nt = this.getTile(nx, ny);
        if (nt === TileType.GENERATOR) return true;
        if (nt === TileType.ELECTRICAL_WIRE) {
          const nk = `${nx},${ny}`;
          if (!visited.has(nk)) {
            visited.add(nk);
            queue.push([nx, ny]);
          }
        }
      }
    }
    return false;
  }

  public isStationPowered(station: CraftingStation): boolean {
    if (station !== 'TABLE_SAW') return true;
    if (
      this.activeStationTile &&
      this.activeStationTile.station === 'TABLE_SAW' &&
      this.getTile(this.activeStationTile.tx, this.activeStationTile.ty) === TileType.TABLE_SAW
    ) {
      return this.isTilePowered(this.activeStationTile.tx, this.activeStationTile.ty);
    }
    const px = Math.floor(this.player.x);
    const py = Math.floor(this.player.y);
    for (let dy = -3; dy <= 3; dy++) {
      for (let dx = -3; dx <= 3; dx++) {
        const tx = px + dx;
        const ty = py + dy;
        if (this.getTile(tx, ty) === TileType.TABLE_SAW && this.isTilePowered(tx, ty)) {
          return true;
        }
      }
    }
    return false;
  }

  public craftRecipe(recipe: CraftRecipe): boolean {
    if (isFurnaceStation(recipe.station)) {
      return false;
    }
    const nearbyStations = this.getNearbyStations();
    if (recipe.station !== 'NONE' && !nearbyStations.includes(recipe.station)) {
      return false;
    }
    if (recipe.station === 'TABLE_SAW' && !this.isStationPowered('TABLE_SAW')) {
      sound.cantMine();
      this.addFloatingText(
        this.player.x,
        this.player.y - 0.7,
        '電力が必要です（発電機・電線を接続）',
        '#f87171'
      );
      return false;
    }

    const chests = this.getNearbyCraftingChests(recipe.station);
    const requiredTotals = new Map<ItemId, number>();
    for (const ing of recipe.ingredients) {
      requiredTotals.set(ing.itemId, (requiredTotals.get(ing.itemId) ?? 0) + ing.count);
    }
    for (const [itemId, needed] of requiredTotals.entries()) {
      if (this.countCraftingMaterial(itemId, recipe.station, chests) < needed) {
        return false;
      }
    }
    for (const [itemId, needed] of requiredTotals.entries()) {
      this.consumeCraftingMaterial(itemId, needed, chests);
    }

    const skills = this.ensureSkills();
    const isCooking = this.isCookingRecipe(recipe);
    let totalOut = recipe.resultCount;

    if (isCooking) {
      const cook3l = getTalentRank(skills, 'cooking', 'cook_3l');
      const bonusChance = (skills.cooking.level - 1) * 0.002 + cook3l * 0.05;
      if (Math.random() < bonusChance) {
        totalOut += 1;
      }
      this.addSkillExp(
        'cooking',
        recipe.resultId === 'glow_berry_pudding' || recipe.resultId === 'pepper_wrap' ? 10 : 6
      );
    } else {
      const craft0 = getTalentRank(skills, 'crafting', 'craft_0');
      const craft1l = getTalentRank(skills, 'crafting', 'craft_1l');
      const craft2l = getTalentRank(skills, 'crafting', 'craft_2l');
      const craft2c = getTalentRank(skills, 'crafting', 'craft_2c');
      const craft3l = getTalentRank(skills, 'crafting', 'craft_3l');

      const isWorkbenchStation =
        recipe.station !== 'NONE' && WORKBENCH_TIERS.includes(recipe.station);
      const isAnvilStation =
        recipe.station !== 'NONE' && ANVIL_TIERS.includes(recipe.station);
      const isAlchemyStation =
        recipe.station === 'ALCHEMY_TABLE' ||
        recipe.station === 'DISTILLERY_TABLE';
      const isBaseBuilderTarget = BASE_BUILDER_RESULT_IDS.has(recipe.resultId);
      const isIndustryTarget = INDUSTRY_SPECIALIST_RESULT_IDS.has(recipe.resultId);

      if (isBaseBuilderTarget && craft0 > 0 && Math.random() < craft0 * 0.06) {
        totalOut += 1;
      }
      if (isAlchemyStation && craft2l > 0 && Math.random() < craft2l * 0.04) {
        totalOut += 1;
      }
      if (isIndustryTarget && craft2c > 0) {
        totalOut += craft2c;
      }

      const refundChance =
        (recipe.tab === 'GEAR' ? craft1l * 0.04 : 0) +
        (isWorkbenchStation || isAnvilStation ? craft3l * 0.05 : 0);
      if (refundChance > 0 && recipe.ingredients.length > 0 && Math.random() < refundChance) {
        const refundIng = recipe.ingredients[Math.floor(Math.random() * recipe.ingredients.length)];
        const refundRem = this.addItemToInventory(refundIng.itemId, 1);
        if (refundRem > 0) this.spawnDrop(this.player.x, this.player.y, refundIng.itemId, refundRem);
      }

      const craftExp = isWorkbenchStation || isAnvilStation ? 7 : 4;
      this.addSkillExp('crafting', craftExp);
    }

    const leftover = this.addItemToInventory(recipe.resultId, totalOut);
    if (leftover > 0) {
      this.spawnDrop(this.player.x, this.player.y, recipe.resultId, leftover);
    }
    sound.craft();
    this.addFloatingText(
      this.player.x,
      this.player.y - 0.7,
      `+${ITEMS[recipe.resultId].name} ×${totalOut}`,
      totalOut > recipe.resultCount ? '#facc15' : '#38bdf8'
    );
    this.emitHud();
    return true;
  }

  private syncActiveLoadoutSnapshot() {
    if (!this.player.loadouts) {
      const empty: EquipmentLoadout = {
        helm: null,
        breast: null,
        pants: null,
        necklace: null,
        ring1: null,
        ring2: null,
        offhand: null,
      };
      this.player.loadouts = [{ ...empty }, { ...empty }, { ...empty }];
    }
    if (!this.player.loadoutMeta) {
      this.player.loadoutMeta = [{}, {}, {}];
    }
    if (!this.player.equipmentMeta) {
      this.player.equipmentMeta = {};
    }
    const idx = this.player.activeLoadout ?? 0;
    const keys: LoadoutSlotKey[] = [
      'helm',
      'breast',
      'pants',
      'necklace',
      'ring1',
      'ring2',
      'offhand',
    ];
    for (const k of keys) {
      this.player.loadouts[idx][k] = this.player.equipment[k];
      const meta = this.player.equipmentMeta[k];
      if (meta && this.player.equipment[k]) {
        this.player.loadoutMeta[idx][k] = { ...meta };
      } else {
        delete this.player.loadoutMeta[idx][k];
      }
    }
  }

  public switchLoadout(nextIdx: 0 | 1 | 2) {
    this.syncActiveLoadoutSnapshot();
    const curIdx = this.player.activeLoadout ?? 0;
    if (curIdx === nextIdx) return;
    this.player.activeLoadout = nextIdx;
    const target = this.player.loadouts![nextIdx];
    const targetMeta = this.player.loadoutMeta?.[nextIdx] ?? {};
    if (!this.player.equipmentMeta) this.player.equipmentMeta = {};
    const keys: LoadoutSlotKey[] = [
      'helm',
      'breast',
      'pants',
      'necklace',
      'ring1',
      'ring2',
      'offhand',
    ];
    for (const k of keys) {
      this.player.equipment[k] = target[k] ?? null;
      if (target[k] && targetMeta[k]) {
        this.player.equipmentMeta[k] = { ...targetMeta[k] };
      } else {
        delete this.player.equipmentMeta[k];
      }
    }
    sound.place();
    this.recomputeMaxHp();
    this.emitHud();
  }

  public getTargetSlotForItem(equipType: EquipSlotType): EquipmentSlotKey | null {
    switch (equipType) {
      case EquipSlotType.HEAD:
        return 'helm';
      case EquipSlotType.BODY:
        return 'breast';
      case EquipSlotType.PANTS:
        return 'pants';
      case EquipSlotType.NECKLACE:
        return 'necklace';
      case EquipSlotType.RING:
        if (!this.player.equipment.ring1) return 'ring1';
        if (!this.player.equipment.ring2) return 'ring2';
        return 'ring1';
      case EquipSlotType.OFFHAND:
        return 'offhand';
      case EquipSlotType.LANTERN:
        return 'lantern';
      case EquipSlotType.BAG:
        return 'bag';
      case EquipSlotType.PET:
        return 'pet';
      case EquipSlotType.POUCH:
        return null;
    }
  }

  public canItemFitEquipmentSlot(slotKey: EquipmentSlotKey, itemId: ItemId): boolean {
    const eqType = ITEMS[itemId]?.equipSlot;
    if (!eqType) return false;
    if (slotKey === 'ring1' || slotKey === 'ring2') return eqType === EquipSlotType.RING;
    const map: Record<EquipmentSlotKey, EquipSlotType> = {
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
    return map[slotKey] === eqType;
  }

  public setEquipmentSlot(
    slotKey: EquipmentSlotKey,
    itemId: ItemId | null,
    meta?: EquipItemMeta
  ) {
    if (itemId && !this.canItemFitEquipmentSlot(slotKey, itemId)) return;
    if (!this.player.equipmentMeta) this.player.equipmentMeta = {};
    this.player.equipment[slotKey] = itemId;
    if (itemId) {
      const dur = getSlotDurabilityState(itemId, meta);
      if (dur || meta?.upgradeLevel) {
        this.player.equipmentMeta[slotKey] = {
          ...(dur
            ? {
                durability: dur.current,
                maxDurability: dur.max,
                ...(dur.reinforced ? { reinforced: true } : {}),
              }
            : {}),
          ...(meta?.upgradeLevel ? { upgradeLevel: meta.upgradeLevel } : {}),
        };
      } else {
        delete this.player.equipmentMeta[slotKey];
      }
    } else {
      delete this.player.equipmentMeta[slotKey];
    }
    if (slotKey === 'bag') {
      this.relocateOverflowBackpackSlots();
    }
    this.syncActiveLoadoutSnapshot();
    sound.place();
    this.recomputeMaxHp();
    this.emitHud();
  }

  private flushPouchContents(pouchIdx: PouchIndex) {
    const items = this.player.pouchInventories?.[pouchIdx] ?? [];
    for (const s of items) {
      if (!s || s.count <= 0) continue;
      const rem = this.addItemToInventory(s.itemId, s.count, s.dishData);
      if (rem > 0) {
        this.spawnDrop(this.player.x, this.player.y + 0.4, s.itemId, rem, true, s.dishData);
      }
    }
    this.player.pouchInventories[pouchIdx] = [];
  }

  public setPouchSlot(pouchIdx: PouchIndex, itemId: ItemId | null): boolean {
    this.ensureSkills();
    if (itemId && ITEMS[itemId]?.equipSlot !== EquipSlotType.POUCH) return false;
    const prev = this.player.pouches[pouchIdx];
    if (prev && prev !== itemId) {
      this.flushPouchContents(pouchIdx);
    }
    this.player.pouches[pouchIdx] = itemId;
    if (itemId) {
      if (prev !== itemId) {
        const cap = ITEMS[itemId].pouchCapacity ?? 10;
        this.player.pouchInventories[pouchIdx] = Array(cap).fill(null);
      }
    } else {
      this.player.pouchInventories[pouchIdx] = [];
    }
    sound.place();
    this.recomputeMaxHp();
    this.emitHud();
    return true;
  }

  public unequipPouchSlot(pouchIdx: PouchIndex) {
    this.ensureSkills();
    const equipped = this.player.pouches[pouchIdx];
    if (!equipped) return;
    this.flushPouchContents(pouchIdx);
    const leftover = this.addItemToInventory(equipped, 1);
    if (leftover > 0) {
      this.spawnDrop(this.player.x, this.player.y + 0.4, equipped, leftover, true);
    }
    this.player.pouches[pouchIdx] = null;
    this.player.pouchInventories[pouchIdx] = [];
    this.recomputeMaxHp();
    sound.place();
    this.emitHud();
  }

  public setPouchInventorySlot(
    pouchIdx: PouchIndex,
    slotIdx: number,
    slot: InventorySlot | null
  ): boolean {
    this.ensureSkills();
    const pId = this.player.pouches[pouchIdx];
    if (!pId) return false;
    const pDef = ITEMS[pId];
    const pInv = this.player.pouchInventories[pouchIdx];
    if (slotIdx < 0 || slotIdx >= pInv.length) return false;
    if (slot) {
      const iDef = ITEMS[slot.itemId];
      if (!iDef || !canItemFitPouchCategory(pDef.pouchCategory ?? 'ORE_BLOCK', iDef, slot.itemId)) {
        sound.cantMine();
        this.addFloatingText(this.player.x, this.player.y - 0.8, 'このポーチには収納できません', '#f87171');
        return false;
      }
      pInv[slotIdx] = cloneInventorySlot(slot);
    } else {
      pInv[slotIdx] = null;
    }
    sound.place();
    this.emitHud();
    return true;
  }

  public shiftMoveToPouch(invIdx: number, pouchIdx: PouchIndex): boolean {
    this.ensureSkills();
    const slot = this.player.inventory[invIdx];
    const pId = this.player.pouches[pouchIdx];
    if (!slot || !pId) return false;
    const pDef = ITEMS[pId];
    const iDef = ITEMS[slot.itemId];
    if (!canItemFitPouchCategory(pDef.pouchCategory ?? 'ORE_BLOCK', iDef, slot.itemId)) {
      return false;
    }
    const pInv = this.player.pouchInventories[pouchIdx];
    let rem = slot.count;
    for (let i = 0; i < pInv.length && rem > 0; i++) {
      const ps = pInv[i];
      if (ps && canSlotsStack(ps, slot) && ps.count < iDef.maxStack) {
        const take = Math.min(rem, iDef.maxStack - ps.count);
        ps.count += take;
        rem -= take;
      }
    }
    for (let i = 0; i < pInv.length && rem > 0; i++) {
      if (!pInv[i]) {
        const take = Math.min(rem, iDef.maxStack);
        pInv[i] = cloneInventorySlot(slot, take);
        rem -= take;
      }
    }
    if (rem === slot.count) return false;
    if (rem <= 0) {
      this.player.inventory[invIdx] = null;
    } else {
      slot.count = rem;
    }
    sound.place();
    this.emitHud();
    return true;
  }

  public shiftMoveFromPouch(pouchIdx: PouchIndex, slotIdx: number): boolean {
    this.ensureSkills();
    const pInv = this.player.pouchInventories[pouchIdx];
    const ps = pInv?.[slotIdx];
    if (!ps) return false;
    const rem = this.addItemToInventory(ps.itemId, ps.count, ps.dishData);
    if (rem === ps.count) return false;
    if (rem <= 0) {
      pInv[slotIdx] = null;
    } else {
      ps.count = rem;
    }
    sound.pickup();
    this.emitHud();
    return true;
  }

  public equipFromSlot(slotIndex: number) {
    const slot = this.player.inventory[slotIndex];
    if (!slot || slot.count !== 1) return;
    const def = ITEMS[slot.itemId];
    if (!def.equipSlot) return;

    if (def.equipSlot === EquipSlotType.POUCH) {
      this.ensureSkills();
      let targetIdx: PouchIndex = 0;
      const emptyIdx = this.player.pouches.findIndex((p) => p === null);
      if (emptyIdx >= 0) {
        targetIdx = emptyIdx as PouchIndex;
      }
      const prevPouch = this.player.pouches[targetIdx];
      if (prevPouch) {
        this.flushPouchContents(targetIdx);
        this.player.inventory[slotIndex] = { itemId: prevPouch, count: 1 };
      } else {
        this.player.inventory[slotIndex] = null;
      }
      this.player.pouches[targetIdx] = slot.itemId;
      this.player.pouchInventories[targetIdx] = Array(def.pouchCapacity ?? 10).fill(null);
      sound.place();
      this.recomputeMaxHp();
      this.emitHud();
      return;
    }

    const targetKey = this.getTargetSlotForItem(def.equipSlot);
    if (!targetKey) return;
    if (!this.player.equipmentMeta) this.player.equipmentMeta = {};
    const prev = this.player.equipment[targetKey];
    const prevMeta = this.player.equipmentMeta[targetKey];
    const nextMeta = extractEquipMeta(slot);
    this.player.equipment[targetKey] = slot.itemId;
    if (nextMeta) {
      this.player.equipmentMeta[targetKey] = nextMeta;
    } else {
      delete this.player.equipmentMeta[targetKey];
    }
    this.syncActiveLoadoutSnapshot();
    if (prev) {
      this.player.inventory[slotIndex] = createSlotWithDurability(prev, 1, prevMeta);
    } else {
      this.player.inventory[slotIndex] = null;
    }
    sound.place();
    this.recomputeMaxHp();
    this.emitHud();
  }

  public unequipSlot(slotKey: EquipmentSlotKey) {
    const equipped = this.player.equipment[slotKey];
    if (!equipped) return;
    const eqMeta = this.player.equipmentMeta?.[slotKey];
    const prevBag = this.player.equipment.bag;
    if (slotKey === 'bag') {
      this.player.equipment.bag = null;
      this.relocateOverflowBackpackSlots();
    }
    const leftover = this.addItemToInventory(equipped, 1, undefined, eqMeta);
    if (leftover === 0) {
      this.player.equipment[slotKey] = null;
      if (this.player.equipmentMeta) delete this.player.equipmentMeta[slotKey];
      this.syncActiveLoadoutSnapshot();
      this.recomputeMaxHp();
      sound.place();
      this.emitHud();
    } else if (slotKey === 'bag') {
      this.player.equipment.bag = prevBag;
      this.emitHud();
    }
  }

  public useInventorySlot(slotIndex: number) {
    const slot = this.player.inventory[slotIndex];
    if (!slot) return;
    const def = ITEMS[slot.itemId];
    if (def.equipSlot) {
      this.equipFromSlot(slotIndex);
      return;
    }
    if (def.healAmount || def.foodRestore || def.buffDuration || slot.dishData) {
      this.consumeConsumable(slotIndex);
    }
  }

  private consumeConsumable(slotIndex: number): boolean {
    const slot = this.player.inventory[slotIndex];
    if (!slot) return false;
    const def = ITEMS[slot.itemId];
    const dish = slot.dishData;
    const rawHealAmount = dish?.healAmount ?? def.healAmount ?? 0;
    const rawFoodRestore = dish?.foodRestore ?? def.foodRestore ?? 0;
    const rawBuffDuration = dish?.buffDuration ?? def.buffDuration ?? 0;
    const rawBuffAttack = dish?.buffAttack ?? def.buffAttack ?? 0;
    const rawBuffDefense = dish?.buffDefense ?? def.buffDefense ?? 0;
    const rawBuffSpeed = dish?.buffSpeed ?? def.buffSpeed ?? 0;
    const rawBuffMeleePct = dish?.buffMeleePct ?? def.buffMeleePct ?? 0;
    const rawBuffRangePct = dish?.buffRangePct ?? def.buffRangePct ?? 0;
    if (!rawHealAmount && !rawFoodRestore && !rawBuffDuration) return false;

    const skills = this.ensureSkills();
    const vit2r = getTalentRank(skills, 'vitality', 'vit_2r');
    const cook0 = getTalentRank(skills, 'cooking', 'cook_0');
    const cook1r = getTalentRank(skills, 'cooking', 'cook_1r');
    const cook2c = getTalentRank(skills, 'cooking', 'cook_2c');
    const garden1l = getTalentRank(skills, 'gardening', 'garden_1l');

    const isPotion = def.category === 'POTION';
    const isPlantFood =
      Boolean(dish?.ingredients.some((id) => getIngredientCategory(id) === 'PLANT')) ||
      slot.itemId === 'heart_berry' ||
      slot.itemId === 'glow_tulip' ||
      slot.itemId === 'bomb_pepper' ||
      slot.itemId === 'carrock' ||
      slot.itemId === 'puffungi' ||
      slot.itemId === 'pewpaya' ||
      slot.itemId === 'pinegrapple' ||
      slot.itemId === 'bloat_oat' ||
      slot.itemId === 'grumpkin' ||
      slot.itemId === 'sunrice' ||
      slot.itemId === 'lunacorn' ||
      slot.itemId === 'mushroom' ||
      slot.itemId === 'berry_pudding' ||
      slot.itemId === 'mushroom_pudding' ||
      slot.itemId === 'glow_berry_pudding' ||
      slot.itemId === 'pepper_wrap' ||
      slot.itemId === 'crunchy_salad' ||
      slot.itemId === 'tropical_smoothie' ||
      slot.itemId === 'hearty_oatmeal' ||
      slot.itemId === 'puffy_risotto' ||
      slot.itemId === 'grumpkin_pie' ||
      slot.itemId === 'lunacorn_pudding';

    const healAmt = Math.round(rawHealAmount);
    if (isPotion && vit2r > 0 && healAmt > 0) {
      this.lingeringHealRemaining += Math.round(healAmt * vit2r * 0.06);
    }

    const foodMult = 1 + cook0 * 0.05 + (isPlantFood ? garden1l * 0.05 : 0);
    const foodAmt = Math.round(rawFoodRestore * foodMult);

    const healed = Math.min(this.player.maxHp - this.player.hp, healAmt);
    this.player.hp = Math.min(this.player.maxHp, this.player.hp + healAmt);
    if (foodAmt > 0) {
      this.player.hunger = Math.min(this.player.maxHunger, (this.player.hunger ?? 100) + foodAmt);
      if (this.player.hunger > 15) this.hungerWarned = false;
    }
    if (rawBuffDuration > 0) {
      const durMult = 1 + cook2c * 0.06;
      const effMult = 1 + cook1r * 0.2;
      this.player.buffTimer = Math.max(this.player.buffTimer, Math.round(rawBuffDuration * durMult));
      this.player.buffAttack = Math.max(
        this.player.buffAttack,
        Math.round(rawBuffAttack * effMult)
      );
      this.player.buffDefense = Math.max(
        this.player.buffDefense ?? 0,
        Math.round(rawBuffDefense * effMult)
      );
      this.player.buffSpeed = Math.max(this.player.buffSpeed, rawBuffSpeed * effMult);
      this.player.buffMeleePct = Math.max(this.player.buffMeleePct ?? 0, rawBuffMeleePct);
      this.player.buffRangePct = Math.max(this.player.buffRangePct ?? 0, rawBuffRangePct);
    }

    let grantedPermHp = 0;
    if (def.permanentMaxHpBonus && !this.player.consumedGoldenLarvaMeat) {
      this.player.consumedGoldenLarvaMeat = true;
      this.player.permanentHpBonus = (this.player.permanentHpBonus ?? 0) + def.permanentMaxHpBonus;
      this.recomputeMaxHp();
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + def.permanentMaxHpBonus);
      grantedPermHp = def.permanentMaxHpBonus;
      this.showBanner(`黄金のラーバの肉を食べた！ 最大体力が永久に +${def.permanentMaxHpBonus} 増加！`, 4.0);
    }

    slot.count -= 1;
    if (slot.count <= 0) {
      this.player.inventory[slotIndex] = null;
    }
    sound.eat();
    if (grantedPermHp > 0) {
      this.addFloatingText(this.player.x, this.player.y - 0.9, `最大HP永久 +${grantedPermHp}!`, '#facc15');
    } else if (foodAmt > 0 && healed > 0) {
      this.addFloatingText(this.player.x, this.player.y - 0.7, `+${healed} HP / +${foodAmt} 満腹`, '#4ade80');
    } else if (foodAmt > 0) {
      this.addFloatingText(this.player.x, this.player.y - 0.7, `+${foodAmt} 満腹`, '#fbbf24');
    } else if (healAmt > 0) {
      this.addFloatingText(
        this.player.x,
        this.player.y - 0.7,
        healed > 0 ? `+${healed} HP` : 'HP MAX',
        '#4ade80'
      );
    } else if (rawBuffMeleePct) {
      this.addFloatingText(
        this.player.x,
        this.player.y - 0.7,
        `近接ダメージ+${Math.round(rawBuffMeleePct * 100)}%`,
        '#fb923c'
      );
    } else if (rawBuffRangePct) {
      this.addFloatingText(
        this.player.x,
        this.player.y - 0.7,
        `遠距離ダメージ+${Math.round(rawBuffRangePct * 100)}%`,
        '#38bdf8'
      );
    } else if (rawBuffDefense) {
      this.addFloatingText(
        this.player.x,
        this.player.y - 0.7,
        `防御力+${rawBuffDefense}`,
        '#94a3b8'
      );
    }
    this.emitHud();
    return true;
  }

  public swapSlots(idxA: number, idxB: number) {
    if (idxA === idxB) return;
    const a = this.player.inventory[idxA];
    const b = this.player.inventory[idxB];
    if (a && b && canSlotsStack(a, b)) {
      const maxStack = ITEMS[a.itemId].maxStack;
      const move = Math.min(a.count, maxStack - b.count);
      if (move > 0) {
        b.count += move;
        a.count -= move;
        if (a.count <= 0) this.player.inventory[idxA] = null;
        this.emitHud();
        return;
      }
    }
    this.player.inventory[idxA] = b;
    this.player.inventory[idxB] = a;
    this.emitHud();
  }

  public setSlot(idx: number, slot: InventorySlot | null) {
    if (idx < 0 || idx >= this.player.inventory.length) return;
    this.player.inventory[idx] = slot ? cloneInventorySlot(slot) : null;
    this.emitHud();
  }

  public returnOrDropItem(slot: InventorySlot) {
    const meta = extractEquipMeta(slot);
    const rem = this.addItemToInventory(slot.itemId, slot.count, slot.dishData, meta);
    if (rem > 0) {
      this.spawnDrop(this.player.x, this.player.y + 0.5, slot.itemId, rem, true, slot.dishData, meta);
    }
    this.emitHud();
  }

  public toggleSlotLock(idx: number) {
    const slot = this.player.inventory[idx];
    if (!slot) return;
    slot.locked = !slot.locked;
    sound.place();
    this.emitHud();
  }

  public setTrashedItem(slot: InventorySlot | null): boolean {
    if (slot?.locked) {
      this.addFloatingText(this.player.x, this.player.y - 0.8, 'ロック中のため破棄不可', '#fbbf24');
      sound.cantMine();
      return false;
    }
    this.player.trashedItem = slot ? cloneInventorySlot(slot) : null;
    sound.place();
    this.emitHud();
    return true;
  }

  public trashSlotItem(idx: number): boolean {
    const slot = this.player.inventory[idx];
    if (!slot) return false;
    if (slot.locked) {
      this.addFloatingText(this.player.x, this.player.y - 0.8, 'ロック中のため削除不可', '#fbbf24');
      sound.cantMine();
      return false;
    }
    this.player.trashedItem = cloneInventorySlot(slot);
    this.player.inventory[idx] = null;
    sound.place();
    this.emitHud();
    return true;
  }

  public deleteSlotItem(idx: number): boolean {
    return this.trashSlotItem(idx);
  }

  public shiftMoveSlot(
    idx: number,
    openChestKey: string | null,
    openFurnaceKey?: string | null,
    openCookingPotKey?: string | null,
    openSalvageKey?: string | null
  ) {
    const slot = this.player.inventory[idx];
    if (!slot) return;
    const def = ITEMS[slot.itemId];

    // If chest is open, move directly to chest
    if (openChestKey) {
      this.transferToChest(idx, openChestKey);
      return;
    }

    // If furnace is open, attempt to insert valid smelting material into input slot
    if (openFurnaceKey) {
      this.shiftInsertToFurnace(idx, openFurnaceKey);
      return;
    }

    // If cooking pot is open, attempt to insert valid cookable ingredient into pot slots
    if (openCookingPotKey) {
      this.shiftInsertToCookingPot(idx, openCookingPotKey);
      return;
    }

    // If salvage station is open, attempt to insert salvageable item into salvage grid
    if (openSalvageKey) {
      this.shiftInsertToSalvage(idx, openSalvageKey);
      return;
    }

    // If equipment, equip immediately
    if (def.equipSlot) {
      this.equipFromSlot(idx);
      return;
    }

    // Move between hotbar (0..9) and active backpack (10..29 or 10..39)
    const isHotbar = idx < 10;
    const targetStart = isHotbar ? 10 : 0;
    const targetEnd = isHotbar ? this.getActiveInventoryLength() : 10;

    // 1. Merge into existing stack
    for (let i = targetStart; i < targetEnd && slot.count > 0; i++) {
      const ts = this.player.inventory[i];
      if (ts && canSlotsStack(ts, slot) && ts.count < def.maxStack) {
        const take = Math.min(slot.count, def.maxStack - ts.count);
        ts.count += take;
        slot.count -= take;
      }
    }
    // 2. Place into empty slot
    for (let i = targetStart; i < targetEnd && slot.count > 0; i++) {
      if (!this.player.inventory[i]) {
        const take = Math.min(slot.count, def.maxStack);
        this.player.inventory[i] = cloneInventorySlot(slot, take);
        slot.count -= take;
      }
    }
    if (slot.count <= 0) {
      this.player.inventory[idx] = null;
    }
    sound.place();
    this.emitHud();
  }

  public sortInventory() {
    // Merge & sort unlocked items in active backpack
    const unlocked: InventorySlot[] = [];
    const freeIndices: number[] = [];
    const invLen = this.getActiveInventoryLength();

    for (let i = 10; i < invLen; i++) {
      const s = this.player.inventory[i];
      if (!s) {
        freeIndices.push(i);
      } else if (!s.locked) {
        unlocked.push(cloneInventorySlot(s));
        this.player.inventory[i] = null;
        freeIndices.push(i);
      }
    }

    // Merge identical stacks
    const merged: InventorySlot[] = [];
    for (const item of unlocked) {
      const maxStack = ITEMS[item.itemId].maxStack;
      let rem = item.count;
      for (const m of merged) {
        if (canSlotsStack(m, item) && m.count < maxStack) {
          const take = Math.min(rem, maxStack - m.count);
          m.count += take;
          rem -= take;
        }
      }
      while (rem > 0) {
        const take = Math.min(rem, maxStack);
        merged.push(cloneInventorySlot(item, take));
        rem -= take;
      }
    }

    // Sort by category then name
    merged.sort((a, b) => {
      const da = ITEMS[a.itemId];
      const db = ITEMS[b.itemId];
      if (da.category !== db.category) return da.category.localeCompare(db.category);
      const nameA = a.dishData?.name ?? da.name;
      const nameB = b.dishData?.name ?? db.name;
      return nameA.localeCompare(nameB, 'ja');
    });

    for (let k = 0; k < merged.length; k++) {
      if (k < freeIndices.length) {
        this.player.inventory[freeIndices[k]] = merged[k];
      } else {
        const left = this.addItemToInventory(merged[k].itemId, merged[k].count, merged[k].dishData);
        if (left > 0) {
          this.spawnDrop(this.player.x, this.player.y + 0.5, merged[k].itemId, left, true, merged[k].dishData);
        }
      }
    }

    sound.craft();
    this.emitHud();
  }

  public quickStackToNearbyChests(): number {
    const px = Math.floor(this.player.x);
    const py = Math.floor(this.player.y);
    const nearbyChests: ChestData[] = [];

    for (let dy = -5; dy <= 5; dy++) {
      for (let dx = -5; dx <= 5; dx++) {
        const tx = px + dx;
        const ty = py + dy;
        if (this.isChestTile(this.getTile(tx, ty))) {
          const c = this.world.chests[`${tx},${ty}`];
          if (c) nearbyChests.push(c);
        }
      }
    }

    if (nearbyChests.length === 0) {
      this.addFloatingText(this.player.x, this.player.y - 0.8, '近くにチェストがありません', '#94a3b8');
      return 0;
    }

    let movedCount = 0;
    const invLen = this.getActiveInventoryLength();
    for (let i = 10; i < invLen; i++) {
      const slot = this.player.inventory[i];
      if (!slot || slot.locked) continue;
      const maxStack = ITEMS[slot.itemId].maxStack;

      for (const chest of nearbyChests) {
        const chestHasItem = chest.slots.some((cs) => cs && canSlotsStack(cs, slot));
        if (!chestHasItem) continue;

        for (let ci = 0; ci < chest.slots.length && slot.count > 0; ci++) {
          const cs = chest.slots[ci];
          if (cs && canSlotsStack(cs, slot) && cs.count < maxStack) {
            const take = Math.min(slot.count, maxStack - cs.count);
            cs.count += take;
            slot.count -= take;
            movedCount += take;
          }
        }
        for (let ci = 0; ci < chest.slots.length && slot.count > 0; ci++) {
          if (!chest.slots[ci]) {
            const take = Math.min(slot.count, maxStack);
            chest.slots[ci] = cloneInventorySlot(slot, take);
            movedCount += take;
            slot.count -= take;
          }
        }
      }

      if (slot.count <= 0) {
        this.player.inventory[i] = null;
      }
    }

    if (movedCount > 0) {
      sound.pickup();
      this.addFloatingText(this.player.x, this.player.y - 0.8, `クイックスタック ×${movedCount}`, '#38bdf8');
    } else {
      this.addFloatingText(this.player.x, this.player.y - 0.8, '一致するアイテムがありません', '#94a3b8');
    }
    this.emitHud();
    return movedCount;
  }

  public dropSlotItem(slotIndex: number) {
    const slot = this.player.inventory[slotIndex];
    if (!slot || slot.locked) return;
    const angle = Math.atan2(this.player.facingY, this.player.facingX);
    this.spawnDrop(
      this.player.x + Math.cos(angle) * 0.8,
      this.player.y + Math.sin(angle) * 0.8,
      slot.itemId,
      slot.count,
      true,
      slot.dishData,
      extractEquipMeta(slot)
    );
    this.player.inventory[slotIndex] = null;
    sound.place();
    this.emitHud();
  }

  public transferToChest(invIdx: number, chestKey: string) {
    const chest = this.world.chests[chestKey];
    const slot = this.player.inventory[invIdx];
    if (!chest || !slot) return;
    const maxStack = ITEMS[slot.itemId].maxStack;

    // Stack into chest
    for (let i = 0; i < chest.slots.length && slot.count > 0; i++) {
      const cs = chest.slots[i];
      if (cs && canSlotsStack(cs, slot) && cs.count < maxStack) {
        const take = Math.min(slot.count, maxStack - cs.count);
        cs.count += take;
        slot.count -= take;
      }
    }
    for (let i = 0; i < chest.slots.length && slot.count > 0; i++) {
      if (!chest.slots[i]) {
        const take = Math.min(slot.count, maxStack);
        chest.slots[i] = cloneInventorySlot(slot, take);
        slot.count -= take;
      }
    }
    if (slot.count <= 0) {
      this.player.inventory[invIdx] = null;
    }
    sound.place();
    this.emitHud();
  }

  public transferFromChest(chestKey: string, chestIdx: number) {
    const chest = this.world.chests[chestKey];
    if (!chest) return;
    const cs = chest.slots[chestIdx];
    if (!cs) return;
    const rem = this.addItemToInventory(cs.itemId, cs.count, cs.dishData, extractEquipMeta(cs));
    if (rem <= 0) {
      chest.slots[chestIdx] = null;
    } else {
      cs.count = rem;
    }
    sound.pickup();
    this.emitHud();
  }

  public sortChest(chestKey: string) {
    const chest = this.world.chests[chestKey];
    if (!chest) return;
    const merged: InventorySlot[] = [];
    for (let i = 0; i < chest.slots.length; i++) {
      const s = chest.slots[i];
      if (!s) continue;
      const maxStack = ITEMS[s.itemId].maxStack;
      let rem = s.count;
      for (const m of merged) {
        if (canSlotsStack(m, s) && m.count < maxStack) {
          const take = Math.min(rem, maxStack - m.count);
          m.count += take;
          rem -= take;
        }
      }
      while (rem > 0) {
        const take = Math.min(rem, maxStack);
        merged.push(cloneInventorySlot(s, take));
        rem -= take;
      }
    }
    merged.sort((a, b) => {
      const da = ITEMS[a.itemId];
      const db = ITEMS[b.itemId];
      if (da.category !== db.category) return da.category.localeCompare(db.category);
      const nameA = a.dishData?.name ?? da.name;
      const nameB = b.dishData?.name ?? db.name;
      return nameA.localeCompare(nameB, 'ja');
    });
    for (let i = 0; i < chest.slots.length; i++) {
      chest.slots[i] = merged[i] ?? null;
    }
    for (let i = chest.slots.length; i < merged.length; i++) {
      const left = this.addItemToInventory(merged[i].itemId, merged[i].count, merged[i].dishData);
      if (left > 0) {
        this.spawnDrop(this.player.x, this.player.y + 0.5, merged[i].itemId, left, true, merged[i].dishData);
      }
    }
    sound.craft();
    this.emitHud();
  }

  public quickStackToSpecificChest(chestKey: string): number {
    const chest = this.world.chests[chestKey];
    if (!chest) return 0;
    let movedCount = 0;
    const invLen = this.getActiveInventoryLength();
    for (let i = 10; i < invLen; i++) {
      const slot = this.player.inventory[i];
      if (!slot || slot.locked) continue;
      const chestHasItem = chest.slots.some((cs) => cs && canSlotsStack(cs, slot));
      if (!chestHasItem) continue;
      const maxStack = ITEMS[slot.itemId].maxStack;
      for (let ci = 0; ci < chest.slots.length && slot.count > 0; ci++) {
        const cs = chest.slots[ci];
        if (cs && canSlotsStack(cs, slot) && cs.count < maxStack) {
          const take = Math.min(slot.count, maxStack - cs.count);
          cs.count += take;
          slot.count -= take;
          movedCount += take;
        }
      }
      for (let ci = 0; ci < chest.slots.length && slot.count > 0; ci++) {
        if (!chest.slots[ci]) {
          const take = Math.min(slot.count, maxStack);
          chest.slots[ci] = cloneInventorySlot(slot, take);
          movedCount += take;
          slot.count -= take;
        }
      }
      if (slot.count <= 0) {
        this.player.inventory[i] = null;
      }
    }
    if (movedCount > 0) {
      sound.pickup();
      this.addFloatingText(this.player.x, this.player.y - 0.8, `収納 ×${movedCount}`, '#38bdf8');
    } else {
      this.addFloatingText(this.player.x, this.player.y - 0.8, '一致するアイテムがありません', '#94a3b8');
    }
    this.emitHud();
    return movedCount;
  }

  private getFurnaceMap(): Record<string, FurnaceData> {
    if (!this.world.furnaces) {
      this.world.furnaces = {};
    }
    return this.world.furnaces;
  }

  private getOrCreateFurnace(
    tx: number,
    ty: number,
    expectedStation?: FurnaceStation
  ): FurnaceData | null {
    const actualStation = getFurnaceStationForTile(this.getTile(tx, ty));
    if (!actualStation || (expectedStation && actualStation !== expectedStation)) {
      return null;
    }
    const key = `${tx},${ty}`;
    const map = this.getFurnaceMap();
    const existing = map[key];
    if (!existing || existing.station !== actualStation) {
      map[key] = {
        key,
        station: actualStation,
        input: null,
        output: null,
        progress: 0,
      };
    }
    return map[key];
  }

  private getFurnaceByKey(key: string): FurnaceData | null {
    const parts = key.split(',');
    if (parts.length !== 2) return null;
    const tx = Number(parts[0]);
    const ty = Number(parts[1]);
    if (!Number.isInteger(tx) || !Number.isInteger(ty)) return null;
    return this.getOrCreateFurnace(tx, ty);
  }

  private resolveActiveFurnaceRule(
    furnace: FurnaceData
  ): { rule: FurnaceSmeltRule; outMaxStack: number } | null {
    if (!furnace.input || furnace.input.count <= 0) return null;
    const rule = getFurnaceSmeltRule(furnace.station, furnace.input.itemId);
    if (!rule || furnace.input.count < rule.inputCount) return null;
    const outMaxStack = ITEMS[rule.outputId].maxStack;
    if (furnace.output) {
      if (furnace.output.itemId !== rule.outputId) return null;
      if (furnace.output.count + rule.outputCount > outMaxStack) return null;
    }
    return { rule, outMaxStack };
  }

  public getFurnaceVisualState(tx: number, ty: number): 'EMPTY' | 'SMELTING' | 'COMPLETED' {
    const fEntry = this.world.furnaces?.[`${tx},${ty}`];
    if (!fEntry) return 'EMPTY';
    if (this.resolveActiveFurnaceRule(fEntry)) return 'SMELTING';
    if (fEntry.output && fEntry.output.count > 0) return 'COMPLETED';
    return 'EMPTY';
  }

  public getFurnaceLightSpec(
    station: CraftingStation,
    state: 'EMPTY' | 'SMELTING' | 'COMPLETED',
    tx = 0,
    ty = 0
  ): {
    r: number;
    color: string;
    midColor: string;
    bloomColor: string;
    bloomRadius: number;
  } | null {
    return computeFurnaceLightSpec(station, state, this.furnaceVisualTime, tx, ty);
  }

  private updateFurnaceVisualEffects(dt: number) {
    if (dt <= 0) return;
    this.furnaceVisualTime += dt;

    for (let i = this.furnaceSmokeParticles.length - 1; i >= 0; i--) {
      const pt = this.furnaceSmokeParticles[i];
      pt.x += (pt.vx + Math.sin(this.furnaceVisualTime * 3.2 + pt.y * 3.4) * 0.12) * dt;
      pt.y += pt.vy * dt;
      pt.vy *= Math.max(0.88, 1 - 0.16 * dt);
      pt.life -= dt;
      if (pt.life <= 0) {
        this.furnaceSmokeParticles.splice(i, 1);
      }
    }

    const map = this.world.furnaces;
    if (!map) return;

    const smokeColors = ['#f1f5f9', '#e2e8f0', '#cbd5e1', '#d6d3d1'];
    for (const [key, furnace] of Object.entries(map)) {
      const comma = key.indexOf(',');
      if (comma < 0) continue;
      const tx = Number(key.slice(0, comma));
      const ty = Number(key.slice(comma + 1));
      if (!Number.isInteger(tx) || !Number.isInteger(ty)) continue;

      if (
        Math.abs(tx - this.cameraX) > 22 ||
        Math.abs(ty - this.cameraY) > 16 ||
        !this.isExplored(tx, ty)
      ) {
        this.furnaceSmokeTimers.delete(key);
        continue;
      }

      if (this.getFurnaceVisualState(tx, ty) !== 'SMELTING') {
        this.furnaceSmokeTimers.delete(key);
        continue;
      }

      let timer = this.furnaceSmokeTimers.get(key);
      if (timer === undefined) {
        timer = 0.03;
      }
      timer -= dt;
      if (timer <= 0) {
        if (this.furnaceSmokeParticles.length < 180) {
          const life = 1.35 + Math.random() * 0.45;
          const colorIdx = Math.floor(Math.random() * smokeColors.length);
          const puffSize =
            furnace.station === 'FURY_FORGE'
              ? 6 + (Math.random() < 0.45 ? 2 : 0)
              : 4 + (Math.random() < 0.5 ? 2 : 0);
          this.furnaceSmokeParticles.push({
            x: tx + 0.5 + (Math.random() - 0.5) * 0.14,
            y: ty + 0.02,
            vx: (Math.random() - 0.5) * 0.12,
            vy: -0.66 - Math.random() * 0.22,
            life,
            maxLife: life,
            size: puffSize,
            color: smokeColors[colorIdx],
          });
        }
        timer =
          furnace.station === 'FURY_FORGE'
            ? 0.17 + Math.random() * 0.09
            : 0.21 + Math.random() * 0.11;
      }
      this.furnaceSmokeTimers.set(key, timer);
    }
  }

  public getActiveFurnaceView(): ActiveFurnaceView | null {
    if (!this.activeStationTile || !isFurnaceStation(this.activeStationTile.station)) {
      return null;
    }
    const furnace = this.getOrCreateFurnace(
      this.activeStationTile.tx,
      this.activeStationTile.ty,
      this.activeStationTile.station
    );
    if (!furnace) return null;
    const rule = furnace.input
      ? getFurnaceSmeltRule(furnace.station, furnace.input.itemId)
      : null;
    const active = this.resolveActiveFurnaceRule(furnace);
    return {
      key: furnace.key,
      station: furnace.station,
      input: furnace.input ? { ...furnace.input } : null,
      output: furnace.output ? { ...furnace.output } : null,
      progress: active ? furnace.progress : 0,
      smeltDuration: active ? active.rule.durationSec : 0,
      expectedOutputId: rule ? rule.outputId : null,
    };
  }

  private tickFurnaces(dt: number): { completedAny: boolean; anyActive: boolean } {
    if (dt <= 0) return { completedAny: false, anyActive: false };
    const map = this.getFurnaceMap();
    let completedAny = false;
    let anyActive = false;

    for (const [key, furnace] of Object.entries(map)) {
      const parts = key.split(',');
      if (parts.length !== 2) {
        delete map[key];
        continue;
      }
      const tx = Number(parts[0]);
      const ty = Number(parts[1]);
      if (!Number.isInteger(tx) || !Number.isInteger(ty)) {
        delete map[key];
        continue;
      }
      const tileStation = getFurnaceStationForTile(this.getTile(tx, ty));
      if (!tileStation || tileStation !== furnace.station) {
        delete map[key];
        continue;
      }

      const active = this.resolveActiveFurnaceRule(furnace);
      if (!active) {
        if (furnace.progress !== 0) {
          furnace.progress = 0;
        }
        continue;
      }

      anyActive = true;
      furnace.progress += dt;

      while (furnace.progress >= active.rule.durationSec) {
        if (!furnace.input || furnace.input.count < active.rule.inputCount) {
          furnace.progress = 0;
          break;
        }
        if (
          furnace.output &&
          (furnace.output.itemId !== active.rule.outputId ||
            furnace.output.count + active.rule.outputCount > active.outMaxStack)
        ) {
          furnace.progress = 0;
          break;
        }

        furnace.input.count -= active.rule.inputCount;
        if (furnace.input.count <= 0) {
          furnace.input = null;
        }

        if (!furnace.output) {
          furnace.output = {
            itemId: active.rule.outputId,
            count: active.rule.outputCount,
          };
        } else {
          furnace.output = {
            itemId: furnace.output.itemId,
            count: furnace.output.count + active.rule.outputCount,
          };
        }

        furnace.progress -= active.rule.durationSec;
        completedAny = true;

        if (!this.resolveActiveFurnaceRule(furnace)) {
          furnace.progress = 0;
          break;
        }
      }
    }

    return { completedAny, anyActive };
  }

  public tickBackgroundFurnaces(dt: number) {
    const clampedDt = Math.min(Math.max(0, dt), 0.05);
    if (clampedDt <= 0) return;
    const { completedAny: fDone, anyActive: fActive } = this.tickFurnaces(clampedDt);
    const { completedAny: cDone, anyActive: cActive } = this.tickCookingPots(clampedDt);
    this.updateFurnaceVisualEffects(clampedDt);
    this.updateCookingPotVisualEffects(clampedDt);
    this.hudSyncTimer += clampedDt;
    const furnaceOpen = Boolean(
      this.activeStationTile && isFurnaceStation(this.activeStationTile.station)
    );
    const cookingOpen = this.activeStationTile?.station === 'COOKING_POT';
    if (
      fDone ||
      cDone ||
      (furnaceOpen && fActive && this.hudSyncTimer >= 0.08) ||
      (cookingOpen && cActive && this.hudSyncTimer >= 0.08)
    ) {
      this.hudSyncTimer = 0;
      this.emitHud();
    }
  }

  public setFurnaceInputSlot(key: string, next: InventorySlot | null): boolean {
    const furnace = this.getFurnaceByKey(key);
    if (!furnace) return false;
    if (!next || next.count <= 0) {
      furnace.input = null;
      furnace.progress = 0;
      sound.place();
      this.emitHud();
      return true;
    }
    const rule = getFurnaceSmeltRule(furnace.station, next.itemId);
    if (!rule) {
      sound.cantMine();
      this.addFloatingText(this.player.x, this.player.y - 0.7, 'この炉では精錬できません', '#f87171');
      return false;
    }
    const maxStack = ITEMS[next.itemId].maxStack;
    const clampedCount = Math.min(Math.max(1, Math.floor(next.count)), maxStack);
    const itemChanged = !furnace.input || furnace.input.itemId !== next.itemId;
    furnace.input = { itemId: next.itemId, count: clampedCount };
    if (itemChanged) {
      furnace.progress = 0;
    }
    sound.place();
    this.emitHud();
    return true;
  }

  public setFurnaceOutputSlot(key: string, next: InventorySlot | null): boolean {
    const furnace = this.getFurnaceByKey(key);
    if (!furnace || !furnace.output) return false;
    if (!next || next.count <= 0) {
      furnace.output = null;
      sound.pickup();
      this.emitHud();
      return true;
    }
    // Output slot is take-only: never allow inserting items or increasing output count
    if (next.itemId !== furnace.output.itemId || next.count >= furnace.output.count) {
      sound.cantMine();
      return false;
    }
    furnace.output = { itemId: furnace.output.itemId, count: Math.floor(next.count) };
    sound.pickup();
    this.emitHud();
    return true;
  }

  public shiftCollectFurnaceOutput(key: string): boolean {
    const furnace = this.getFurnaceByKey(key);
    if (!furnace || !furnace.output || furnace.output.count <= 0) return false;
    const itemId = furnace.output.itemId;
    const before = furnace.output.count;
    const rem = this.addItemToInventory(itemId, before);
    if (rem === before) {
      sound.cantMine();
      this.addFloatingText(this.player.x, this.player.y - 0.7, 'インベントリがいっぱいです', '#fbbf24');
      this.emitHud();
      return false;
    }
    furnace.output = rem > 0 ? { itemId, count: rem } : null;
    sound.pickup();
    this.emitHud();
    return true;
  }

  public shiftCollectFurnaceInput(key: string): boolean {
    const furnace = this.getFurnaceByKey(key);
    if (!furnace || !furnace.input || furnace.input.count <= 0) return false;
    const itemId = furnace.input.itemId;
    const before = furnace.input.count;
    const rem = this.addItemToInventory(itemId, before);
    if (rem === before) {
      sound.cantMine();
      this.addFloatingText(this.player.x, this.player.y - 0.7, 'インベントリがいっぱいです', '#fbbf24');
      this.emitHud();
      return false;
    }
    furnace.input = rem > 0 ? { itemId, count: rem } : null;
    if (!furnace.input) {
      furnace.progress = 0;
    }
    sound.pickup();
    this.emitHud();
    return true;
  }

  public shiftInsertToFurnace(invIdx: number, furnaceKey: string): boolean {
    const furnace = this.getFurnaceByKey(furnaceKey);
    const slot = this.player.inventory[invIdx];
    if (!furnace || !slot || slot.count <= 0) return false;
    const rule = getFurnaceSmeltRule(furnace.station, slot.itemId);
    if (!rule) {
      sound.cantMine();
      this.addFloatingText(this.player.x, this.player.y - 0.7, 'この炉では精錬できません', '#f87171');
      return false;
    }
    const maxStack = ITEMS[slot.itemId].maxStack;
    if (!furnace.input) {
      const move = Math.min(slot.count, maxStack);
      furnace.input = { itemId: slot.itemId, count: move };
      furnace.progress = 0;
      slot.count -= move;
      if (slot.count <= 0) this.player.inventory[invIdx] = null;
      sound.place();
      this.emitHud();
      return true;
    }
    if (furnace.input.itemId === slot.itemId) {
      const space = maxStack - furnace.input.count;
      if (space <= 0) {
        sound.cantMine();
        return false;
      }
      const move = Math.min(slot.count, space);
      furnace.input.count += move;
      slot.count -= move;
      if (slot.count <= 0) this.player.inventory[invIdx] = null;
      sound.place();
      this.emitHud();
      return true;
    }
    if (slot.count <= maxStack && furnace.input.count <= ITEMS[furnace.input.itemId].maxStack) {
      const prev = furnace.input;
      furnace.input = { itemId: slot.itemId, count: slot.count };
      furnace.progress = 0;
      this.player.inventory[invIdx] = { ...prev };
      sound.place();
      this.emitHud();
      return true;
    }
    return false;
  }

  private getCookingPotMap(): Record<string, CookingPotData> {
    if (!this.world.cookingPots) {
      this.world.cookingPots = {};
    }
    return this.world.cookingPots;
  }

  private getOrCreateCookingPot(tx: number, ty: number): CookingPotData | null {
    if (this.getTile(tx, ty) !== TileType.COOKING_POT) {
      return null;
    }
    const key = `${tx},${ty}`;
    const map = this.getCookingPotMap();
    if (!map[key]) {
      map[key] = {
        key,
        slot1: null,
        slot2: null,
        output: null,
        progress: 0,
      };
    }
    return map[key];
  }

  private getCookingPotByKey(key: string): CookingPotData | null {
    const parts = key.split(',');
    if (parts.length !== 2) return null;
    const tx = Number(parts[0]);
    const ty = Number(parts[1]);
    if (!Number.isInteger(tx) || !Number.isInteger(ty)) return null;
    return this.getOrCreateCookingPot(tx, ty);
  }

  private resolveActiveCookingDish(pot: CookingPotData): {
    itemId: ItemId;
    dishData: CookedDishData;
    outMaxStack: number;
    blockedByOutput: boolean;
  } | null {
    if (!pot.slot1 || pot.slot1.count <= 0 || !pot.slot2 || pot.slot2.count <= 0) {
      return null;
    }
    const skills = this.ensureSkills();
    const resolved = resolveCookedDish(pot.slot1.itemId, pot.slot2.itemId, {
      cookingSkill: skills.cooking,
    });
    if (!resolved) return null;
    const outMaxStack = ITEMS[resolved.itemId].maxStack;
    const probe: InventorySlot = {
      itemId: resolved.itemId,
      count: 1,
      dishData: resolved.dishData,
    };
    const blockedByOutput = Boolean(
      pot.output &&
        (!canSlotsStack(pot.output, probe) || pot.output.count + 1 > outMaxStack)
    );
    return {
      itemId: resolved.itemId,
      dishData: resolved.dishData,
      outMaxStack,
      blockedByOutput,
    };
  }

  public getCookingPotVisualState(tx: number, ty: number): 'EMPTY' | 'COOKING' | 'COMPLETED' {
    const pot = this.world.cookingPots?.[`${tx},${ty}`];
    if (!pot) return 'EMPTY';
    const active = this.resolveActiveCookingDish(pot);
    if (active && !active.blockedByOutput) return 'COOKING';
    if (pot.output && pot.output.count > 0) return 'COMPLETED';
    return 'EMPTY';
  }

  public getCookingPotLightSpec(
    state: 'EMPTY' | 'COOKING' | 'COMPLETED',
    tx = 0,
    ty = 0
  ): {
    r: number;
    color: string;
    midColor: string;
    bloomColor: string;
    bloomRadius: number;
  } {
    return computeCookingPotLightSpec(state, this.furnaceVisualTime, tx, ty);
  }

  private updateCookingPotVisualEffects(dt: number) {
    if (dt <= 0) return;
    const map = this.world.cookingPots;
    if (!map) return;

    const steamColors = ['#f8fafc', '#e2e8f0', '#f1f5f9'];
    for (const [key] of Object.entries(map)) {
      const comma = key.indexOf(',');
      if (comma < 0) continue;
      const tx = Number(key.slice(0, comma));
      const ty = Number(key.slice(comma + 1));
      if (!Number.isInteger(tx) || !Number.isInteger(ty)) continue;

      if (
        Math.abs(tx - this.cameraX) > 22 ||
        Math.abs(ty - this.cameraY) > 16 ||
        !this.isExplored(tx, ty)
      ) {
        this.cookingSteamTimers.delete(key);
        continue;
      }

      if (this.getCookingPotVisualState(tx, ty) !== 'COOKING') {
        this.cookingSteamTimers.delete(key);
        continue;
      }

      let timer = this.cookingSteamTimers.get(key);
      if (timer === undefined) timer = 0.05;
      timer -= dt;
      if (timer <= 0) {
        if (this.furnaceSmokeParticles.length < 180) {
          const life = 1.05 + Math.random() * 0.35;
          const colorIdx = Math.floor(Math.random() * steamColors.length);
          this.furnaceSmokeParticles.push({
            x: tx + 0.5 + (Math.random() - 0.5) * 0.2,
            y: ty + 0.08,
            vx: (Math.random() - 0.5) * 0.1,
            vy: -0.45 - Math.random() * 0.18,
            life,
            maxLife: life,
            size: Math.random() < 0.5 ? 3 : 4,
            color: steamColors[colorIdx],
          });
        }
        timer = 0.24 + Math.random() * 0.12;
      }
      this.cookingSteamTimers.set(key, timer);
    }
  }

  private tickCookingPots(dt: number): { completedAny: boolean; anyActive: boolean } {
    if (dt <= 0) return { completedAny: false, anyActive: false };
    const map = this.getCookingPotMap();
    let completedAny = false;
    let anyActive = false;

    for (const [key, pot] of Object.entries(map)) {
      const parts = key.split(',');
      if (parts.length !== 2) {
        delete map[key];
        continue;
      }
      const tx = Number(parts[0]);
      const ty = Number(parts[1]);
      if (!Number.isInteger(tx) || !Number.isInteger(ty) || this.getTile(tx, ty) !== TileType.COOKING_POT) {
        delete map[key];
        continue;
      }

      const active = this.resolveActiveCookingDish(pot);
      if (!active || active.blockedByOutput) {
        if (pot.progress !== 0) {
          pot.progress = 0;
        }
        continue;
      }

      anyActive = true;
      pot.progress += dt;

      while (pot.progress >= COOKING_DURATION_SEC) {
        const curActive = this.resolveActiveCookingDish(pot);
        if (!curActive || curActive.blockedByOutput || !pot.slot1 || !pot.slot2) {
          pot.progress = 0;
          break;
        }

        pot.slot1.count -= 1;
        if (pot.slot1.count <= 0) pot.slot1 = null;
        pot.slot2.count -= 1;
        if (pot.slot2.count <= 0) pot.slot2 = null;

        const skills = this.ensureSkills();
        const cook3l = getTalentRank(skills, 'cooking', 'cook_3l');
        const bonusChance = (skills.cooking.level - 1) * 0.002 + cook3l * 0.05;
        const producedCount = 1 + (Math.random() < bonusChance ? 1 : 0);

        const currentOutCount = pot.output?.count ?? 0;
        const room = Math.max(0, curActive.outMaxStack - currentOutCount);
        const toPot = Math.min(producedCount, room);
        const overflow = producedCount - toPot;

        if (toPot > 0) {
          pot.output = {
            itemId: curActive.itemId,
            count: currentOutCount + toPot,
            dishData: cloneDishData(curActive.dishData),
          };
        }
        if (overflow > 0) {
          const rem = this.addItemToInventory(curActive.itemId, overflow, curActive.dishData);
          if (rem > 0) {
            this.spawnDrop(tx + 0.5, ty + 0.7, curActive.itemId, rem, false, curActive.dishData);
          }
        }

        const discovered = this.player.discoveredRecipes ?? [];
        if (!discovered.includes(curActive.dishData.recipeKey)) {
          discovered.push(curActive.dishData.recipeKey);
          this.player.discoveredRecipes = discovered;
        }

        const xp =
          curActive.dishData.rarity === 'EPIC'
            ? 14
            : curActive.dishData.rarity === 'RARE'
              ? 10
              : 6;
        this.addSkillExp('cooking', xp);

        if (Math.hypot(tx + 0.5 - this.player.x, ty + 0.5 - this.player.y) <= 8) {
          this.addFloatingText(
            tx + 0.5,
            ty - 0.35,
            `+${curActive.dishData.name}${producedCount > 1 ? ` ×${producedCount}` : ''}`,
            curActive.dishData.rarity === 'EPIC'
              ? '#c084fc'
              : curActive.dishData.rarity === 'RARE'
                ? '#38bdf8'
                : '#4ade80'
          );
        }

        pot.progress -= COOKING_DURATION_SEC;
        completedAny = true;

        const nextActive = this.resolveActiveCookingDish(pot);
        if (!nextActive || nextActive.blockedByOutput) {
          pot.progress = 0;
          break;
        }
      }
    }

    return { completedAny, anyActive };
  }

  public getActiveCookingPotView(): ActiveCookingPotView | null {
    if (!this.activeStationTile || this.activeStationTile.station !== 'COOKING_POT') {
      return null;
    }
    const pot = this.getOrCreateCookingPot(this.activeStationTile.tx, this.activeStationTile.ty);
    if (!pot) return null;
    const active = this.resolveActiveCookingDish(pot);
    return {
      key: pot.key,
      slot1: pot.slot1 ? cloneInventorySlot(pot.slot1) : null,
      slot2: pot.slot2 ? cloneInventorySlot(pot.slot2) : null,
      output: pot.output ? cloneInventorySlot(pot.output) : null,
      progress: active && !active.blockedByOutput ? pot.progress : 0,
      cookDuration: active && !active.blockedByOutput ? COOKING_DURATION_SEC : 0,
      expectedDish: active ? cloneDishData(active.dishData) : null,
      expectedOutputId: active ? active.itemId : null,
      blockedByOutput: Boolean(active?.blockedByOutput),
    };
  }

  public setCookingPotInputSlot(
    key: string,
    slotIdx: 1 | 2,
    next: InventorySlot | null
  ): boolean {
    const pot = this.getCookingPotByKey(key);
    if (!pot) return false;
    const prev = slotIdx === 1 ? pot.slot1 : pot.slot2;
    if (!next || next.count <= 0) {
      if (slotIdx === 1) pot.slot1 = null;
      else pot.slot2 = null;
      pot.progress = 0;
      sound.place();
      this.emitHud();
      return true;
    }
    if (!isCookableIngredient(next.itemId)) {
      sound.cantMine();
      this.addFloatingText(this.player.x, this.player.y - 0.7, '調理できる食材を入れてください', '#f87171');
      return false;
    }
    const maxStack = ITEMS[next.itemId].maxStack;
    const clampedCount = Math.min(Math.max(1, Math.floor(next.count)), maxStack);
    const itemChanged = !prev || prev.itemId !== next.itemId;
    const nextSlot: InventorySlot = { itemId: next.itemId, count: clampedCount };
    if (slotIdx === 1) pot.slot1 = nextSlot;
    else pot.slot2 = nextSlot;
    if (itemChanged) {
      pot.progress = 0;
    }
    sound.place();
    this.emitHud();
    return true;
  }

  public setCookingPotOutputSlot(key: string, next: InventorySlot | null): boolean {
    const pot = this.getCookingPotByKey(key);
    if (!pot || !pot.output) return false;
    if (!next || next.count <= 0) {
      pot.output = null;
      sound.pickup();
      this.emitHud();
      return true;
    }
    if (!canSlotsStack(next, pot.output) || next.count >= pot.output.count) {
      sound.cantMine();
      return false;
    }
    pot.output = cloneInventorySlot(pot.output, Math.floor(next.count));
    sound.pickup();
    this.emitHud();
    return true;
  }

  public shiftCollectCookingPotOutput(key: string): boolean {
    const pot = this.getCookingPotByKey(key);
    if (!pot || !pot.output || pot.output.count <= 0) return false;
    const before = pot.output.count;
    const rem = this.addItemToInventory(pot.output.itemId, before, pot.output.dishData);
    if (rem === before) {
      sound.cantMine();
      this.addFloatingText(this.player.x, this.player.y - 0.7, 'インベントリがいっぱいです', '#fbbf24');
      this.emitHud();
      return false;
    }
    pot.output = rem > 0 ? cloneInventorySlot(pot.output, rem) : null;
    sound.pickup();
    this.emitHud();
    return true;
  }

  public shiftCollectCookingPotInput(key: string, slotIdx: 1 | 2): boolean {
    const pot = this.getCookingPotByKey(key);
    if (!pot) return false;
    const target = slotIdx === 1 ? pot.slot1 : pot.slot2;
    if (!target || target.count <= 0) return false;
    const before = target.count;
    const rem = this.addItemToInventory(target.itemId, before);
    if (rem === before) {
      sound.cantMine();
      this.addFloatingText(this.player.x, this.player.y - 0.7, 'インベントリがいっぱいです', '#fbbf24');
      this.emitHud();
      return false;
    }
    const updated: InventorySlot | null = rem > 0 ? { itemId: target.itemId, count: rem } : null;
    if (slotIdx === 1) pot.slot1 = updated;
    else pot.slot2 = updated;
    if (!updated) pot.progress = 0;
    sound.pickup();
    this.emitHud();
    return true;
  }

  public shiftInsertToCookingPot(invIdx: number, potKey: string): boolean {
    const pot = this.getCookingPotByKey(potKey);
    const slot = this.player.inventory[invIdx];
    if (!pot || !slot || slot.count <= 0) return false;
    if (!isCookableIngredient(slot.itemId)) {
      sound.cantMine();
      this.addFloatingText(this.player.x, this.player.y - 0.7, '調理できる食材を入れてください', '#f87171');
      return false;
    }
    const maxStack = ITEMS[slot.itemId].maxStack;

    // 1. Stack onto matching slot1 or slot2
    for (const idx of [1, 2] as const) {
      const target = idx === 1 ? pot.slot1 : pot.slot2;
      if (target && target.itemId === slot.itemId) {
        const space = maxStack - target.count;
        if (space > 0) {
          const move = Math.min(slot.count, space);
          target.count += move;
          slot.count -= move;
          if (slot.count <= 0) this.player.inventory[invIdx] = null;
          sound.place();
          this.emitHud();
          return true;
        }
      }
    }

    // 2. Fill empty slot1 then slot2
    if (!pot.slot1) {
      const move = Math.min(slot.count, maxStack);
      pot.slot1 = { itemId: slot.itemId, count: move };
      pot.progress = 0;
      slot.count -= move;
      if (slot.count <= 0) this.player.inventory[invIdx] = null;
      sound.place();
      this.emitHud();
      return true;
    }
    if (!pot.slot2) {
      const move = Math.min(slot.count, maxStack);
      pot.slot2 = { itemId: slot.itemId, count: move };
      pot.progress = 0;
      slot.count -= move;
      if (slot.count <= 0) this.player.inventory[invIdx] = null;
      sound.place();
      this.emitHud();
      return true;
    }

    // 3. Swap with slot1
    if (slot.count <= maxStack && pot.slot1.count <= ITEMS[pot.slot1.itemId].maxStack) {
      const prev = pot.slot1;
      pot.slot1 = { itemId: slot.itemId, count: slot.count };
      pot.progress = 0;
      this.player.inventory[invIdx] = { ...prev };
      sound.place();
      this.emitHud();
      return true;
    }
    return false;
  }

  public insertRecipeToCookingPot(potKey: string, recipeKey: string): boolean {
    const pot = this.getCookingPotByKey(potKey);
    const pair = parseRecipeKey(recipeKey);
    if (!pot || !pair) return false;
    const [idA, idB] = pair;

    const countInPotFor = (itemId: ItemId): number =>
      (pot.slot1?.itemId === itemId ? pot.slot1.count : 0) +
      (pot.slot2?.itemId === itemId ? pot.slot2.count : 0);

    const totalAvail = (itemId: ItemId) => this.countItem(itemId) + countInPotFor(itemId);
    if (idA === idB) {
      if (totalAvail(idA) < 2) {
        sound.cantMine();
        this.addFloatingText(this.player.x, this.player.y - 0.7, '食材が足りません', '#f87171');
        return false;
      }
    } else if (totalAvail(idA) < 1 || totalAvail(idB) < 1) {
      sound.cantMine();
      this.addFloatingText(this.player.x, this.player.y - 0.7, '食材が足りません', '#f87171');
      return false;
    }

    const returnSlotToPlayer = (slot: InventorySlot | null) => {
      if (!slot || slot.count <= 0) return;
      const rem = this.addItemToInventory(slot.itemId, slot.count, slot.dishData);
      if (rem > 0) {
        this.spawnDrop(this.player.x, this.player.y + 0.5, slot.itemId, rem, true, slot.dishData);
      }
    };

    const alreadyMatchedDirect =
      pot.slot1?.itemId === idA && pot.slot2?.itemId === idB;
    const alreadyMatchedSwapped =
      pot.slot1?.itemId === idB && pot.slot2?.itemId === idA;

    if (alreadyMatchedDirect || alreadyMatchedSwapped) {
      const target1 = alreadyMatchedSwapped ? idB : idA;
      const target2 = alreadyMatchedSwapped ? idA : idB;
      let added = false;
      if (pot.slot1 && pot.slot1.count < ITEMS[target1].maxStack && this.consumeItem(target1, 1)) {
        pot.slot1.count += 1;
        added = true;
      }
      if (pot.slot2 && pot.slot2.count < ITEMS[target2].maxStack && this.consumeItem(target2, 1)) {
        pot.slot2.count += 1;
        added = true;
      }
      if (added) {
        sound.place();
        this.emitHud();
      }
      return added;
    }

    // Clear mismatched slots back to player before assigning desired pair
    if (pot.slot1 && pot.slot1.itemId !== idA) {
      returnSlotToPlayer(pot.slot1);
      pot.slot1 = null;
      pot.progress = 0;
    }
    if (pot.slot2 && pot.slot2.itemId !== idB) {
      if (idA === idB && pot.slot2.itemId === idA) {
        // compatible
      } else {
        returnSlotToPlayer(pot.slot2);
        pot.slot2 = null;
        pot.progress = 0;
      }
    }

    if (idA === idB) {
      if (pot.slot1 && pot.slot1.count > 1 && !pot.slot2) {
        pot.slot1.count -= 1;
        pot.slot2 = { itemId: idB, count: 1 };
      } else if (pot.slot2 && pot.slot2.count > 1 && !pot.slot1) {
        pot.slot2.count -= 1;
        pot.slot1 = { itemId: idA, count: 1 };
      }
    }

    if (!pot.slot1 && this.consumeItem(idA, 1)) {
      pot.slot1 = { itemId: idA, count: 1 };
      pot.progress = 0;
    }
    if (!pot.slot2 && this.consumeItem(idB, 1)) {
      pot.slot2 = { itemId: idB, count: 1 };
      pot.progress = 0;
    }

    sound.place();
    this.emitHud();
    return Boolean(pot.slot1 && pot.slot2);
  }

  public getNearbyStations(): CraftingStation[] {
    const px = Math.floor(this.player.x);
    const py = Math.floor(this.player.y);
    const found = new Set<CraftingStation>();
    for (let dy = -3; dy <= 3; dy++) {
      for (let dx = -3; dx <= 3; dx++) {
        const t = this.getTile(px + dx, py + dy);
        const st = this.getStationForTile(t);
        if (st) {
          if (st === 'GLURCH_STATUE' && !this.world.activatedStatues?.glurch) continue;
          if (st === 'GHORM_STATUE' && !this.world.activatedStatues?.ghorm) continue;
          if (st === 'MALUGAZ_STATUE' && !this.world.activatedStatues?.malugaz) continue;
          found.add(st);
          const wbIdx = WORKBENCH_TIERS.indexOf(st);
          if (wbIdx > 0) {
            for (let i = 0; i < wbIdx; i++) {
              found.add(WORKBENCH_TIERS[i]);
            }
          }
          const anvIdx = ANVIL_TIERS.indexOf(st);
          if (anvIdx > 0) {
            for (let i = 0; i < anvIdx; i++) {
              found.add(ANVIL_TIERS[i]);
            }
          }
        }
      }
    }
    return Array.from(found);
  }

  private getSalvageStationMap(): Record<string, SalvageStationData> {
    if (!this.world.salvageStations) {
      this.world.salvageStations = {};
    }
    return this.world.salvageStations;
  }

  private getOrCreateSalvageStation(tx: number, ty: number): SalvageStationData | null {
    if (this.getTile(tx, ty) !== TileType.SALVAGE_STATION) {
      return null;
    }
    const key = `${tx},${ty}`;
    const map = this.getSalvageStationMap();
    if (!map[key]) {
      map[key] = {
        key,
        slots: Array(6).fill(null),
      };
    }
    return map[key];
  }

  private getSalvageStationByKey(key: string): SalvageStationData | null {
    const parts = key.split(',');
    if (parts.length !== 2) return null;
    const tx = Number(parts[0]);
    const ty = Number(parts[1]);
    if (!Number.isInteger(tx) || !Number.isInteger(ty)) return null;
    return this.getOrCreateSalvageStation(tx, ty);
  }

  private getActiveSalvageStationView(): ActiveSalvageStationView | null {
    const stInfo = this.activeStationTile;
    if (!stInfo || stInfo.station !== 'SALVAGE_STATION') return null;
    const distToPlayer = Math.hypot(stInfo.tx + 0.5 - this.player.x, stInfo.ty + 0.5 - this.player.y);
    if (distToPlayer > 4.8) return null;
    const st = this.getOrCreateSalvageStation(stInfo.tx, stInfo.ty);
    if (!st) return null;
    return {
      key: st.key,
      slots: st.slots.map((s) => (s ? cloneInventorySlot(s) : null)),
    };
  }

  public setSalvageSlot(key: string, slotIdx: number, next: InventorySlot | null): boolean {
    const st = this.getSalvageStationByKey(key);
    if (!st || slotIdx < 0 || slotIdx >= 6) return false;
    if (!next || next.count <= 0) {
      st.slots[slotIdx] = null;
      sound.pickup();
      this.emitHud();
      return true;
    }
    const check = canSalvageItem(next.itemId);
    if (!check.ok) {
      sound.cantMine();
      this.addFloatingText(this.player.x, this.player.y - 0.8, check.reason ?? '分解できません', '#f87171');
      return false;
    }
    const maxStack = ITEMS[next.itemId].maxStack;
    const clamped = Math.min(Math.max(1, Math.floor(next.count)), maxStack);
    const cloned = cloneInventorySlot(next, clamped);
    delete cloned.locked;
    st.slots[slotIdx] = cloned;
    sound.place();
    this.emitHud();
    return true;
  }

  public shiftInsertToSalvage(invIdx: number, key: string): boolean {
    const st = this.getSalvageStationByKey(key);
    const slot = this.player.inventory[invIdx];
    if (!st || !slot || slot.count <= 0) return false;
    const check = canSalvageItem(slot.itemId);
    if (!check.ok) {
      sound.cantMine();
      this.addFloatingText(this.player.x, this.player.y - 0.8, check.reason ?? '分解できません', '#f87171');
      return false;
    }
    const maxStack = ITEMS[slot.itemId].maxStack;

    // 1. Stack onto matching slot if stackable
    for (let i = 0; i < 6; i++) {
      const existing = st.slots[i];
      if (existing && canSlotsStack(existing, slot) && existing.count < maxStack) {
        const space = maxStack - existing.count;
        const move = Math.min(space, slot.count);
        existing.count += move;
        slot.count -= move;
        if (slot.count <= 0) this.player.inventory[invIdx] = null;
        sound.place();
        this.emitHud();
        return true;
      }
    }

    // 2. Place in first empty salvage slot
    for (let i = 0; i < 6; i++) {
      if (!st.slots[i]) {
        const move = Math.min(maxStack, slot.count);
        const inserted = cloneInventorySlot(slot, move);
        delete inserted.locked;
        st.slots[i] = inserted;
        slot.count -= move;
        if (slot.count <= 0) this.player.inventory[invIdx] = null;
        sound.place();
        this.emitHud();
        return true;
      }
    }
    return false;
  }

  public shiftCollectSalvageSlot(key: string, slotIdx: number): boolean {
    const st = this.getSalvageStationByKey(key);
    if (!st || slotIdx < 0 || slotIdx >= 6) return false;
    const target = st.slots[slotIdx];
    if (!target || target.count <= 0) return false;
    const before = target.count;
    const rem = this.addItemToInventory(
      target.itemId,
      before,
      target.dishData,
      extractEquipMeta(target)
    );
    if (rem === before) {
      sound.cantMine();
      this.addFloatingText(this.player.x, this.player.y - 0.7, 'インベントリがいっぱいです', '#fbbf24');
      this.emitHud();
      return false;
    }
    st.slots[slotIdx] = rem > 0 ? cloneInventorySlot(target, rem) : null;
    sound.pickup();
    this.emitHud();
    return true;
  }

  public executeSalvage(key: string): {
    success: boolean;
    gained: Array<{ itemId: ItemId; count: number }>;
  } {
    const st = this.getSalvageStationByKey(key);
    if (!st) return { success: false, gained: [] };

    const totalMap = new Map<ItemId, number>();
    let salvagedItems = 0;

    for (let i = 0; i < 6; i++) {
      const slot = st.slots[i];
      if (!slot || slot.count <= 0) continue;
      if (!canSalvageItem(slot.itemId).ok) continue;
      const rolled = rollSalvageYield(slot);
      for (const mat of rolled.materials) {
        if (mat.count > 0) {
          totalMap.set(mat.itemId, (totalMap.get(mat.itemId) ?? 0) + mat.count);
        }
      }
      if (rolled.scrapParts > 0) {
        totalMap.set('scrap_part', (totalMap.get('scrap_part') ?? 0) + rolled.scrapParts);
      }
      st.slots[i] = null;
      salvagedItems += 1;
    }

    if (salvagedItems === 0) {
      sound.cantMine();
      return { success: false, gained: [] };
    }

    const gained: Array<{ itemId: ItemId; count: number }> = [];
    for (const [itemId, count] of totalMap.entries()) {
      if (count <= 0) continue;
      gained.push({ itemId, count });
      const rem = this.addPickedItemToInventoryOrPouch(itemId, count);
      if (rem > 0) {
        this.spawnDrop(this.player.x, this.player.y + 0.4, itemId, rem);
      }
    }

    const summary = gained
      .slice(0, 3)
      .map((g) => `${ITEMS[g.itemId].name}×${g.count}`)
      .join(' ');
    sound.craft();
    this.addFloatingText(
      this.player.x,
      this.player.y - 0.85,
      summary ? `分解完了: ${summary}` : '分解完了！',
      '#7dd3fc'
    );
    this.emitHud();
    return { success: true, gained };
  }

  public repairItemAtStation(
    target: { kind: 'inv'; idx: number } | { kind: 'equip'; slotKey: EquipmentSlotKey }
  ): boolean {
    const skills = this.ensureSkills();
    const blacksmithRank = getTalentRank(skills, 'crafting', 'craft_3l');

    let itemId: ItemId | null = null;
    let meta: EquipItemMeta | InventorySlot | null = null;
    if (target.kind === 'inv') {
      const s = this.player.inventory[target.idx];
      if (!s) return false;
      itemId = s.itemId;
      meta = s;
    } else {
      itemId = this.player.equipment[target.slotKey];
      if (!itemId) return false;
      meta = this.player.equipmentMeta?.[target.slotKey] ?? null;
    }

    const info = getRepairEligibilityAndCost(itemId, meta, blacksmithRank);
    if (!info.eligible) {
      sound.cantMine();
      this.addFloatingText(
        this.player.x,
        this.player.y - 0.8,
        info.reason ?? '修理できません',
        '#fbbf24'
      );
      return false;
    }

    const chests = this.getNearbyCraftingChests('SALVAGE_STATION');
    const ownedScrap = this.countCraftingMaterial('scrap_part', 'SALVAGE_STATION', chests);
    if (ownedScrap < info.scrapCost) {
      sound.cantMine();
      this.addFloatingText(
        this.player.x,
        this.player.y - 0.8,
        `ガラクタ部品が不足 (${ownedScrap}/${info.scrapCost})`,
        '#f87171'
      );
      return false;
    }

    this.consumeCraftingMaterial('scrap_part', info.scrapCost, chests);

    if (target.kind === 'inv') {
      const s = this.player.inventory[target.idx]!;
      s.durability = info.baseMaxDurability;
      s.maxDurability = info.baseMaxDurability;
      delete s.reinforced;
    } else {
      if (!this.player.equipmentMeta) this.player.equipmentMeta = {};
      const prev = this.player.equipmentMeta[target.slotKey] ?? {};
      const nextMeta: EquipItemMeta = {
        ...prev,
        durability: info.baseMaxDurability,
        maxDurability: info.baseMaxDurability,
      };
      delete nextMeta.reinforced;
      this.player.equipmentMeta[target.slotKey] = nextMeta;
      this.syncActiveLoadoutSnapshot();
      this.recomputeMaxHp();
    }

    sound.craft();
    this.addFloatingText(
      this.player.x,
      this.player.y - 0.85,
      `修理完了: ${ITEMS[itemId].name} (ガラクタ-${info.scrapCost})`,
      '#38bdf8'
    );
    this.emitHud();
    return true;
  }

  public reinforceItemAtStation(
    target: { kind: 'inv'; idx: number } | { kind: 'equip'; slotKey: EquipmentSlotKey }
  ): boolean {
    const skills = this.ensureSkills();
    const blacksmithRank = getTalentRank(skills, 'crafting', 'craft_3l');

    let itemId: ItemId | null = null;
    let meta: EquipItemMeta | InventorySlot | null = null;
    if (target.kind === 'inv') {
      const s = this.player.inventory[target.idx];
      if (!s) return false;
      itemId = s.itemId;
      meta = s;
    } else {
      itemId = this.player.equipment[target.slotKey];
      if (!itemId) return false;
      meta = this.player.equipmentMeta?.[target.slotKey] ?? null;
    }

    const info = getReinforceEligibilityAndCost(itemId, meta, blacksmithRank);
    if (!info.eligible) {
      sound.cantMine();
      this.addFloatingText(
        this.player.x,
        this.player.y - 0.8,
        info.reason ?? '強化できません',
        '#fbbf24'
      );
      return false;
    }

    const chests = this.getNearbyCraftingChests('SALVAGE_STATION');
    const reqTotals = new Map<ItemId, number>();
    for (const m of info.materials) {
      reqTotals.set(m.itemId, (reqTotals.get(m.itemId) ?? 0) + m.count);
    }
    if (info.repairScrapCost > 0) {
      reqTotals.set(
        'scrap_part',
        (reqTotals.get('scrap_part') ?? 0) + info.repairScrapCost
      );
    }

    for (const [reqId, needed] of reqTotals.entries()) {
      const have = this.countCraftingMaterial(reqId, 'SALVAGE_STATION', chests);
      if (have < needed) {
        sound.cantMine();
        this.addFloatingText(
          this.player.x,
          this.player.y - 0.8,
          `${ITEMS[reqId].name}が不足 (${have}/${needed})`,
          '#f87171'
        );
        return false;
      }
    }

    for (const [reqId, needed] of reqTotals.entries()) {
      this.consumeCraftingMaterial(reqId, needed, chests);
    }

    if (target.kind === 'inv') {
      const s = this.player.inventory[target.idx]!;
      s.durability = info.targetMaxDurability;
      s.maxDurability = info.targetMaxDurability;
      s.reinforced = true;
    } else {
      if (!this.player.equipmentMeta) this.player.equipmentMeta = {};
      const prev = this.player.equipmentMeta[target.slotKey] ?? {};
      this.player.equipmentMeta[target.slotKey] = {
        ...prev,
        durability: info.targetMaxDurability,
        maxDurability: info.targetMaxDurability,
        reinforced: true,
      };
      this.syncActiveLoadoutSnapshot();
      this.recomputeMaxHp();
    }

    sound.levelUp();
    this.addFloatingText(
      this.player.x,
      this.player.y - 0.85,
      `強化完了！ ${ITEMS[itemId].name} (+15% 性能)`,
      '#facc15'
    );
    this.emitHud();
    return true;
  }

  private reduceInventorySlotDurability(slotIndex: number, loss: number) {
    const slot = this.player.inventory[slotIndex];
    if (!slot || loss <= 0) return;
    const res = applyDurabilityLoss(slot, slot.itemId, loss);
    this.player.inventory[slotIndex] = res.next;
    if (res.brokeNow) {
      sound.cantMine();
      this.addFloatingText(
        this.player.x,
        this.player.y - 0.9,
        `${ITEMS[slot.itemId].name}が破損！修理が必要です`,
        '#f87171'
      );
    } else if (res.reinforceEndedNow) {
      this.addFloatingText(
        this.player.x,
        this.player.y - 0.9,
        `${ITEMS[slot.itemId].name}の強化ボーナスが終了`,
        '#fbbf24'
      );
    }
    this.emitHud();
  }

  private reduceEquipSlotDurability(slotKey: EquipmentSlotKey, loss: number) {
    const eqId = this.player.equipment[slotKey];
    if (!eqId || loss <= 0) return;
    if (!this.player.equipmentMeta) this.player.equipmentMeta = {};
    const curMeta = this.player.equipmentMeta[slotKey] ?? {};
    const res = applyDurabilityLoss(curMeta, eqId, loss);
    this.player.equipmentMeta[slotKey] = res.next;
    this.syncActiveLoadoutSnapshot();
    if (res.brokeNow) {
      this.recomputeMaxHp();
      sound.cantMine();
      this.addFloatingText(
        this.player.x,
        this.player.y - 0.9,
        `${ITEMS[eqId].name}が破損！修理が必要です`,
        '#f87171'
      );
    } else if (res.reinforceEndedNow) {
      this.recomputeMaxHp();
      this.addFloatingText(
        this.player.x,
        this.player.y - 0.9,
        `${ITEMS[eqId].name}の強化ボーナスが終了`,
        '#fbbf24'
      );
    }
  }

  private spawnDrop(
    x: number,
    y: number,
    itemId: ItemId,
    count: number,
    longDelay = false,
    dishData?: CookedDishData,
    itemMeta?: EquipItemMeta
  ) {
    const angle = Math.random() * Math.PI * 2;
    const spd = 1.4 + Math.random() * 1.4;
    const dur = getSlotDurabilityState(itemId, itemMeta);
    this.drops.push({
      id: this.nextId('drop'),
      itemId,
      count,
      x,
      y,
      vx: Math.cos(angle) * spd,
      vy: Math.sin(angle) * spd,
      bobPhase: Math.random() * Math.PI * 2,
      pickupDelay: longDelay ? 0.9 : 0.25,
      ...(dishData ? { dishData: cloneDishData(dishData) } : {}),
      ...(itemMeta?.debugItem ? { debugItem: true } : {}),
      ...(dur
        ? {
            durability: dur.current,
            maxDurability: dur.max,
            ...(dur.reinforced ? { reinforced: true } : {}),
          }
        : {}),
    });
  }

  private addParticles(x: number, y: number, color: string, count: number, speed = 2.5) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = (0.3 + Math.random() * 0.7) * speed;
      const life = 0.22 + Math.random() * 0.25;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        life,
        maxLife: life,
        size: 2 + Math.floor(Math.random() * 3),
        color,
      });
    }
  }

  private addFloatingText(x: number, y: number, text: string, color: string) {
    this.floatingTexts.push({
      x,
      y,
      vy: -1.35,
      text,
      color,
      life: 0.95,
      maxLife: 0.95,
    });
  }

  private triggerShake(intensity: number, time: number) {
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
    this.shakeTime = Math.max(this.shakeTime, time);
  }

  private revealAroundPlayer(radius: number) {
    const px = Math.floor(this.player.x);
    const py = Math.floor(this.player.y);
    const r2 = radius * radius;
    const bounds = this.dynamicWorldBounds ? null : this.getWorldBounds();
    const minX = bounds ? Math.max(bounds.minTx, px - radius) : px - radius;
    const maxX = bounds ? Math.min(bounds.maxTx, px + radius) : px + radius;
    const minY = bounds ? Math.max(bounds.minTy, py - radius) : py - radius;
    const maxY = bounds ? Math.min(bounds.maxTy, py + radius) : py + radius;
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        if ((x - px) * (x - px) + (y - py) * (y - py) <= r2) {
          this.setExplored(x, y, true);
        }
      }
    }
  }

  public getCameraScale(width: number, height: number): number {
    const safeW = Math.max(320, width);
    const safeH = Math.max(240, height);
    const ratio = Math.min(safeW / 1280, safeH / 720);
    return Math.max(0.78, Math.min(1.5, ratio));
  }

  private isChestTile(t: TileType): boolean {
    return (
      t === TileType.CHEST ||
      t === TileType.GLURCH_CHEST ||
      t === TileType.GHORM_CHEST ||
      t === TileType.MALUGAZ_CHEST
    );
  }

  private clearGreatWallRingTiles(): number {
    const { cx, cy } = this.getCoreCenter();
    const bounds = this.dynamicWorldBounds ? null : this.getWorldBounds();
    const rOuterCeil = Math.ceil(GREAT_WALL_OUTER);
    const minY = bounds ? Math.max(bounds.minTy, cy - rOuterCeil) : cy - rOuterCeil;
    const maxY = bounds ? Math.min(bounds.maxTy, cy + rOuterCeil) : cy + rOuterCeil;
    const rInSq = GREAT_WALL_INNER * GREAT_WALL_INNER;
    const rOutSq = GREAT_WALL_OUTER * GREAT_WALL_OUTER;
    let clearedCount = 0;

    const clearSpan = (txStart: number, txEnd: number, ty: number) => {
      const x0 = bounds ? Math.max(bounds.minTx, txStart) : txStart;
      const x1 = bounds ? Math.min(bounds.maxTx, txEnd) : txEnd;
      for (let tx = x0; tx <= x1; tx++) {
        if (this.getTile(tx, ty) === TileType.GREAT_WALL) {
          this.setTile(tx, ty, this.getBaseFloor(tx, ty));
          clearedCount++;
        }
      }
    };

    for (let ty = minY; ty <= maxY; ty++) {
      const dy = ty - cy;
      const dySq = dy * dy;
      if (dySq > rOutSq) continue;

      const outerDx = Math.ceil(Math.sqrt(rOutSq - dySq));
      if (dySq >= rInSq) {
        clearSpan(cx - outerDx, cx + outerDx, ty);
      } else {
        const innerDx = Math.floor(Math.sqrt(rInSq - dySq));
        if (innerDx <= 1) {
          clearSpan(cx - outerDx, cx + outerDx, ty);
        } else {
          clearSpan(cx - outerDx, cx - innerDx, ty);
          clearSpan(cx + innerDx, cx + outerDx, ty);
        }
      }
    }

    return clearedCount;
  }

  /**
   * Opens the 2-tile outer BEDROCK border of the initial 640x640 world into seamless
   * deterministic outer terrain so dynamic world expansion is walkable in all 4 directions.
   */
  private clearLegacyWorldBorderBedrock(): number {
    if (!this.world) return 0;
    const bounds = this.getWorldBounds();
    const borderX = [bounds.minTx, bounds.minTx + 1, bounds.maxTx - 1, bounds.maxTx];
    const borderY = [bounds.minTy, bounds.minTy + 1, bounds.maxTy - 1, bounds.maxTy];
    let clearedCount = 0;

    const replaceIfBedrock = (tx: number, ty: number) => {
      if (!this.isTileInGeneratedChunk(tx, ty)) return;
      if (this.getTile(tx, ty) !== TileType.BEDROCK) return;
      const sampled = sampleBaseTerrainTileAndFloor(tx, ty, this.world.seed);
      this.setBaseFloor(tx, ty, sampled.floor);
      this.setTile(tx, ty, sampled.tile);
      clearedCount++;
    };

    for (const ty of borderY) {
      for (let tx = bounds.minTx; tx <= bounds.maxTx; tx++) {
        replaceIfBedrock(tx, ty);
      }
    }
    for (let ty = bounds.minTy + 2; ty <= bounds.maxTy - 2; ty++) {
      for (const tx of borderX) {
        replaceIfBedrock(tx, ty);
      }
    }
    return clearedCount;
  }

  private openGreatWall() {
    if (this.world.greatWallOpened) return;
    this.world.greatWallOpened = true;
    this.clearGreatWallRingTiles();
    if (this.dynamicWorldBounds) {
      this.clearLegacyWorldBorderBedrock();
    }
    this.tileDamages.clear();
    sound.bossRoar();
    this.triggerShake(8, 0.45);
    this.addParticles(this.player.x, this.player.y, '#38bdf8', 24, 4.5);
    this.showBanner('大いなる壁が開いた！ 外縁の深海・荒野・結晶エリアへ進める！', 5.0);
    this.saveNow();
    this.emitHud();
  }

  private spawnFloorFire(tx: number, ty: number, duration = 7.5) {
    if (!this.isTileInGeneratedChunk(tx, ty)) return;
    const t = this.getTile(tx, ty);
    const spec = TILE_SPECS[t];
    if (
      spec?.isWall ||
      t === TileType.WATER ||
      t === TileType.LAVA ||
      t === TileType.GLURCH_SIGIL ||
      t === TileType.GHORM_SIGIL ||
      t === TileType.THRONE_CREST ||
      t === TileType.CORE_ALTAR ||
      t === TileType.GLURCH_STATUE ||
      t === TileType.GHORM_STATUE ||
      t === TileType.MALUGAZ_STATUE
    ) {
      return;
    }
    if (t !== TileType.FLOOR_FIRE) {
      this.setTile(tx, ty, TileType.FLOOR_FIRE);
    }
    if (!this.world.floorFires) this.world.floorFires = {};
    this.world.floorFires[`${tx},${ty}`] = Math.max(
      this.world.floorFires[`${tx},${ty}`] ?? 0,
      duration
    );
  }

  private updateFloorFires(dt: number) {
    if (this.fireHazardCooldown > 0) {
      this.fireHazardCooldown = Math.max(0, this.fireHazardCooldown - dt);
    }
    const fires = this.world.floorFires;
    if (fires) {
      for (const [key, rem] of Object.entries(fires)) {
        const next = rem - dt;
        if (next <= 0) {
          delete fires[key];
          const [sx, sy] = key.split(',');
          const tx = Number(sx);
          const ty = Number(sy);
          if (
            Number.isInteger(tx) &&
            Number.isInteger(ty) &&
            this.getTile(tx, ty) === TileType.FLOOR_FIRE
          ) {
            this.setTile(tx, ty, this.getBaseFloor(tx, ty));
          }
        } else {
          fires[key] = next;
        }
      }
    }

    const ptx = Math.floor(this.player.x);
    const pty = Math.floor(this.player.y);
    if (
      this.getTile(ptx, pty) === TileType.FLOOR_FIRE &&
      this.fireHazardCooldown <= 0 &&
      this.player.invulnTimer <= 0
    ) {
      this.fireHazardCooldown = 0.55;
      this.damagePlayer(14, true);
    }
  }

  private clearThroneFloorFires() {
    const mSigil = this.world.bossSigils?.malugaz ?? this.getMalugazThroneFallback();
    const bounds = this.dynamicWorldBounds ? null : this.getWorldBounds();
    const minX = bounds ? Math.max(bounds.minTx, mSigil.tx - MALUGAZ_THRONE_HALF) : mSigil.tx - MALUGAZ_THRONE_HALF;
    const maxX = bounds ? Math.min(bounds.maxTx, mSigil.tx + MALUGAZ_THRONE_HALF) : mSigil.tx + MALUGAZ_THRONE_HALF;
    const minY = bounds ? Math.max(bounds.minTy, mSigil.ty - MALUGAZ_THRONE_HALF) : mSigil.ty - MALUGAZ_THRONE_HALF;
    const maxY = bounds ? Math.min(bounds.maxTy, mSigil.ty + MALUGAZ_THRONE_HALF) : mSigil.ty + MALUGAZ_THRONE_HALF;
    for (let ty = minY; ty <= maxY; ty++) {
      for (let tx = minX; tx <= maxX; tx++) {
        if (this.getTile(tx, ty) === TileType.FLOOR_FIRE) {
          this.setTile(tx, ty, this.getBaseFloor(tx, ty));
          if (this.world.floorFires) {
            delete this.world.floorFires[`${tx},${ty}`];
          }
        }
      }
    }
  }

  private findBossChestTile(nearX: number, nearY: number): { tx: number; ty: number } {
    const bounds = this.dynamicWorldBounds ? null : this.getWorldBounds();
    const hasBorder = bounds ? bounds.width >= 5 && bounds.height >= 5 : false;
    const minSafeTx = bounds ? (hasBorder ? bounds.minTx + 2 : bounds.minTx) : -Infinity;
    const maxSafeTx = bounds ? (hasBorder ? bounds.maxTx - 2 : bounds.maxTx) : Infinity;
    const minSafeTy = bounds ? (hasBorder ? bounds.minTy + 2 : bounds.minTy) : -Infinity;
    const maxSafeTy = bounds ? (hasBorder ? bounds.maxTy - 2 : bounds.maxTy) : Infinity;
    const cx = Math.max(minSafeTx, Math.min(maxSafeTx, Math.floor(nearX)));
    const cy = Math.max(minSafeTy, Math.min(maxSafeTy, Math.floor(nearY)));
    const isProtected = (t: TileType) =>
      TILE_SPECS[t]?.isWall ||
      t === TileType.WATER ||
      t === TileType.LAVA ||
      t === TileType.GLURCH_SIGIL ||
      t === TileType.GHORM_SIGIL ||
      t === TileType.THRONE_CREST ||
      t === TileType.CORE_ALTAR ||
      t === TileType.GLURCH_STATUE ||
      t === TileType.GHORM_STATUE ||
      t === TileType.MALUGAZ_STATUE ||
      this.isChestTile(t) ||
      this.getStationForTile(t) !== null;

    for (let r = 1; r <= 6; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const tx = cx + dx;
          const ty = cy + dy;
          if (!this.isTileInGeneratedChunk(tx, ty)) continue;
          if (!isProtected(this.getTile(tx, ty))) return { tx, ty };
        }
      }
    }
    return { tx: cx, ty: cy };
  }

  private populateBossChest(
    chestTile: TileType.GLURCH_CHEST | TileType.GHORM_CHEST | TileType.MALUGAZ_CHEST,
    tx: number,
    ty: number
  ) {
    const key = `${tx},${ty}`;
    this.setTile(tx, ty, chestTile);
    this.placedTilesSet.add(key);
    const slots: Array<InventorySlot | null> = Array(18).fill(null);

    const addChestItem = (itemId: ItemId, count = 1) => {
      const def = ITEMS[itemId];
      const maxStack = def?.maxStack ?? 1;
      let rem = count;
      if (maxStack > 1) {
        for (let i = 0; i < slots.length && rem > 0; i++) {
          const existing = slots[i];
          if (existing && existing.itemId === itemId && existing.count < maxStack) {
            const add = Math.min(rem, maxStack - existing.count);
            existing.count += add;
            rem -= add;
          }
        }
      }
      while (rem > 0) {
        const idx = slots.findIndex((s) => s === null);
        if (idx < 0) break;
        const put = Math.min(rem, maxStack);
        slots[idx] = createSlotWithDurability(itemId, put);
        rem -= put;
      }
    };

    const pickDistinct = (pool: ItemId[], pickCount: number) => {
      const avail = [...pool];
      for (let i = 0; i < pickCount && avail.length > 0; i++) {
        const r = Math.floor(Math.random() * avail.length);
        const id = avail.splice(r, 1)[0];
        addChestItem(id, 1);
      }
    };

    if (chestTile === TileType.GLURCH_CHEST) {
      // Wiki Guaranteed drops: Glurch's Eye + Slime Oil (chest itself is Glurch Chest)
      addChestItem('glurch_eye', 1);
      addChestItem('slime_oil', 1);

      // Wiki Group 1 (Guaranteed 1 unique/accessory/weapon roll from existing canon items)
      const group1Pool: ItemId[] = [
        'slimy_wand',
        'rusty_dagger',
        'melted_crystal_ring',
        'wiggly_rosary_necklace',
        'crescent_ring',
        'swift_feather',
      ];
      addChestItem(group1Pool[Math.floor(Math.random() * group1Pool.length)], 1);

      // Wiki Group 2 (5 rolls from canon resources / figurine; NO copper_ingot, NO ancient_coin)
      const group2Table: Array<{ id: ItemId; min: number; max: number; weight: number }> = [
        { id: 'slime_gel', min: 8, max: 10, weight: 10 },
        { id: 'copper_ore', min: 2, max: 5, weight: 8 },
        { id: 'tin_ore', min: 1, max: 3, weight: 5 },
        { id: 'gem', min: 1, max: 2, weight: 5 },
        { id: 'mechanical_part', min: 1, max: 2, weight: 5 },
        { id: 'glurch_figurine', min: 1, max: 1, weight: 3 },
      ];
      const totalWeight = group2Table.reduce((acc, e) => acc + e.weight, 0);
      for (let roll = 0; roll < 5; roll++) {
        let r = Math.random() * totalWeight;
        let chosen = group2Table[0];
        for (const entry of group2Table) {
          r -= entry.weight;
          if (r <= 0) {
            chosen = entry;
            break;
          }
        }
        const qty = chosen.min + Math.floor(Math.random() * (chosen.max - chosen.min + 1));
        addChestItem(chosen.id, qty);
      }
    } else if (chestTile === TileType.GHORM_CHEST) {
      addChestItem('ghorm_horn', 1);
      addChestItem('mysterious_idol', 1);
      addChestItem('larva_meat', 3 + Math.floor(Math.random() * 3));
      addChestItem('tin_ingot', 8 + Math.floor(Math.random() * 5));
      addChestItem('ancient_coin', 90 + Math.floor(Math.random() * 35));
      pickDistinct(
        ['ghorm_stomach_bag', 'golden_larva_meat', 'larva_ring', 'larva_chestplate', 'musket', 'arcane_staff', 'hand_drill', 'cooking_pot_lid'],
        3
      );
    } else {
      addChestItem('stolen_crystal_heart', 1);
      addChestItem('iron_ingot', 10 + Math.floor(Math.random() * 6));
      addChestItem('gold_ingot', 6 + Math.floor(Math.random() * 5));
      addChestItem('ancient_coin', 140 + Math.floor(Math.random() * 50));
      pickDistinct(
        ['battle_axe', 'fireball_staff', 'hand_mortar', 'sky_hat', 'sky_poncho', 'sky_pants', 'skull_ring', 'skull_necklace', 'hourglass_ring', 'rift_lens'],
        3
      );
    }

    this.world.chests[key] = { key, slots };
  }

  public update(dt: number, phase: GamePhase, canvasWidth: number, canvasHeight: number) {
    if (phase !== GamePhase.PLAYING) return;
    const clampedDt = Math.min(dt, 0.05);
    this.elapsedTime += clampedDt;

    // Update world mouse coordinates accounting for responsive camera zoom
    this.updateMouseWorldPosition(canvasWidth, canvasHeight);

    // Cooldowns & timers
    if (this.player.invulnTimer > 0) this.player.invulnTimer -= clampedDt;
    if (this.player.attackCooldown > 0) this.player.attackCooldown -= clampedDt;
    if (this.player.swingTimer > 0) this.player.swingTimer -= clampedDt;
    if ((this.player.offhandCooldown ?? 0) > 0) {
      this.player.offhandCooldown = Math.max(0, (this.player.offhandCooldown ?? 0) - clampedDt);
    }
    if ((this.player.guardTimer ?? 0) > 0) {
      this.player.guardTimer = Math.max(0, (this.player.guardTimer ?? 0) - clampedDt);
    }
    if (this.player.buffTimer > 0) {
      this.player.buffTimer -= clampedDt;
      if (this.player.buffTimer <= 0) {
        this.player.buffAttack = 0;
        this.player.buffDefense = 0;
        this.player.buffSpeed = 0;
        this.player.buffMeleePct = 0;
        this.player.buffRangePct = 0;
      }
    }
    if (this.bannerTimer > 0) {
      this.bannerTimer -= clampedDt;
      if (this.bannerTimer <= 0) this.bannerText = null;
    }
    if (this.shakeTime > 0) {
      this.shakeTime -= clampedDt;
      if (this.shakeTime <= 0) this.shakeIntensity = 0;
    }

    if (this.dashSpeedBuffTimer > 0) this.dashSpeedBuffTimer = Math.max(0, this.dashSpeedBuffTimer - clampedDt);
    if (this.mineRunBuffTimer > 0) this.mineRunBuffTimer = Math.max(0, this.mineRunBuffTimer - clampedDt);
    if (this.mineAlloyBuffTimer > 0) this.mineAlloyBuffTimer = Math.max(0, this.mineAlloyBuffTimer - clampedDt);
    if (this.meleeAngerTimer > 0) {
      this.meleeAngerTimer -= clampedDt;
      if (this.meleeAngerTimer <= 0) this.meleeAngerStacks = 0;
    }
    if (this.meleeFuryTimer > 0) this.meleeFuryTimer = Math.max(0, this.meleeFuryTimer - clampedDt);
    if (this.rangeMomentumTimer > 0) {
      this.rangeMomentumTimer -= clampedDt;
      if (this.rangeMomentumTimer <= 0) this.rangeMomentumStacks = 0;
    }
    if (this.rangeWeaknessTimer > 0) this.rangeWeaknessTimer = Math.max(0, this.rangeWeaknessTimer - clampedDt);
    if (this.rangeChargeMeleeTimer > 0) this.rangeChargeMeleeTimer = Math.max(0, this.rangeChargeMeleeTimer - clampedDt);

    this.updatePlayerMovement(clampedDt);
    this.updateHungerAndRegen(clampedDt);
    this.handlePlayerActions();
    this.updateCrops(clampedDt);
    this.tickFurnaces(clampedDt);
    this.tickCookingPots(clampedDt);
    this.updateFurnaceVisualEffects(clampedDt);
    this.updateCookingPotVisualEffects(clampedDt);
    this.updateFloorFires(clampedDt);
    this.updatePlacedStructures(clampedDt);
    this.updateEnemies(clampedDt);
    this.updateProjectiles(clampedDt);
    this.updateBombs(clampedDt);
    this.updateDrops(clampedDt);
    this.updateParticles(clampedDt);

    // Smooth camera follow
    const nextCam = stepCameraFollow(
      this.cameraX,
      this.cameraY,
      this.player.x,
      this.player.y,
      clampedDt
    );
    this.cameraX = nextCam.x;
    this.cameraY = nextCam.y;

    // Update chunk streaming window around player and camera
    this.updateChunkStreaming(canvasWidth, canvasHeight);

    // Periodic autosave (every 15s)
    this.autoSaveTimer += clampedDt;
    if (this.autoSaveTimer >= 15) {
      this.autoSaveTimer = 0;
      this.saveNow();
    }

    // Periodic ambient mob maintenance
    this.enemySpawnTimer += clampedDt;
    if (this.enemySpawnTimer >= 8) {
      this.enemySpawnTimer = 0;
      if (this.enemies.length < 34) {
        this.spawnAmbientEnemies(34);
      }
    }

    // HUD sync (~10 Hz for smooth React responsiveness without excess re-renders)
    this.hudSyncTimer += clampedDt;
    if (this.hudSyncTimer >= 0.1) {
      this.hudSyncTimer = 0;
      this.emitHud();
    }
  }

  private updateHungerAndRegen(dt: number) {
    const skills = this.ensureSkills();
    const run0 = getTalentRank(skills, 'running', 'run_0');
    const cook1l = getTalentRank(skills, 'cooking', 'cook_1l');
    const vit2l = getTalentRank(skills, 'vitality', 'vit_2l');
    const vit2c = getTalentRank(skills, 'vitality', 'vit_2c');
    const cook3r = getTalentRank(skills, 'cooking', 'cook_3r');

    const isMoving = this.movingTimer > 0;
    const moveHungerMult = Math.max(0.5, 1 - run0 * 0.05);
    const drainRate = isMoving ? 0.42 * moveHungerMult : 0.24;
    this.player.hunger = Math.max(0, this.player.hunger - drainRate * dt);

    const regenThreshold = Math.max(40, 70 - cook1l * 2);
    let regenRate = cook3r * 0.1;
    if (this.player.hunger >= regenThreshold) regenRate += 1.5;
    if (this.player.hp < this.player.maxHp * 0.5) regenRate += vit2l * 0.2;

    if (regenRate > 0 && this.player.hp < this.player.maxHp) {
      const regenMult = 1 + vit2c * 0.06;
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + regenRate * regenMult * dt);
    }

    if (this.lingeringHealRemaining > 0) {
      this.lingeringHealTick += dt;
      if (this.lingeringHealTick >= 0.5) {
        this.lingeringHealTick -= 0.5;
        const step = Math.min(this.lingeringHealRemaining, Math.max(1, Math.ceil(this.lingeringHealRemaining * 0.2)));
        this.lingeringHealRemaining -= step;
        this.player.hp = Math.min(this.player.maxHp, this.player.hp + step);
      }
    }

    if (this.player.hunger <= 0 && !this.hungerWarned) {
      this.hungerWarned = true;
      this.showBanner('空腹状態！ 料理や木の実を食べて満腹度を回復しよう', 3.5);
    }
  }

  private updatePlayerMovement(dt: number) {
    if (this.movingTimer > 0) this.movingTimer = Math.max(0, this.movingTimer - dt);

    let dx = 0;
    let dy = 0;
    if (this.keys.has(this.keyBindings.moveUp) || this.keys.has('ArrowUp')) dy -= 1;
    if (this.keys.has(this.keyBindings.moveDown) || this.keys.has('ArrowDown')) dy += 1;
    if (this.keys.has(this.keyBindings.moveLeft) || this.keys.has('ArrowLeft')) dx -= 1;
    if (this.keys.has(this.keyBindings.moveRight) || this.keys.has('ArrowRight')) dx += 1;

    if (dx !== 0 || dy !== 0) {
      const len = Math.hypot(dx, dy);
      dx /= len;
      dy /= len;
      this.player.facingX = dx;
      this.player.facingY = dy;
      this.walkPhase += dt * 7;
      this.walkDustTimer += dt;
      if (this.walkDustTimer >= 0.18) {
        this.walkDustTimer = 0;
        this.particles.push({
          x: this.player.x + (Math.random() - 0.5) * 0.2,
          y: this.player.y + 0.25,
          vx: -dx * 0.8 + (Math.random() - 0.5) * 0.4,
          vy: -dy * 0.8 - 0.2,
          life: 0.28,
          maxLife: 0.28,
          size: 3,
          color: 'rgba(148, 163, 184, 0.55)',
        });
      }
    } else {
      this.walkPhase = 0;
      this.walkDustTimer = 0;
    }

    const stats = this.getComputedStats();
    const underTile = this.getTile(Math.floor(this.player.x), Math.floor(this.player.y));
    const floorBonus =
      underTile === TileType.WOOD_FLOOR ||
      underTile === TileType.WOOD_BRIDGE ||
      underTile === TileType.STONE_BRIDGE ||
      underTile === TileType.RUIN_FLOOR ||
      underTile === TileType.GOLD_FLOOR ||
      underTile === TileType.PAINTABLE_FLOOR ||
      underTile === TileType.FREE_FLOORING ||
      underTile === TileType.SCARLET_FLOOR ||
      underTile === TileType.SCARLET_BRIDGE ||
      underTile === TileType.CORAL_FLOOR ||
      underTile === TileType.CORAL_BRIDGE ||
      underTile === TileType.GALAXITE_FLOOR ||
      underTile === TileType.GALAXITE_BRIDGE ||
      underTile === TileType.GLEAM_FLOOR ||
      underTile === TileType.GLEAM_BRIDGE ||
      underTile === TileType.GLASS_FLOOR ||
      underTile === TileType.GLASS_BRIDGE ||
      underTile === TileType.WOVEN_STRAW_FLOOR ||
      underTile === TileType.LIT_FLOOR ||
      underTile === TileType.RAIL
        ? 1.15
        : 1.0;

    const slimeSlow =
      underTile === TileType.SLIME_GROUND
        ? 1 - 0.35 * Math.max(0, 1 - (stats.slimeSlowResistPct ?? 0) / 100)
        : 1.0;

    const speed =
      5.4 *
      stats.moveSpeedMult *
      floorBonus *
      slimeSlow *
      (underTile === TileType.WATER && this.isPlayerHoldingBoat() ? 1.45 : 1.0);
    const stepX = dx * speed * dt;
    const stepY = dy * speed * dt;

    const oldX = this.player.x;
    const oldY = this.player.y;
    const radius = 0.32;
    const nextX = this.player.x + stepX;
    if (!this.collidesPlayerWithWorld(nextX, this.player.y, radius)) {
      this.player.x = nextX;
    }
    const nextY = this.player.y + stepY;
    if (!this.collidesPlayerWithWorld(this.player.x, nextY, radius)) {
      this.player.y = nextY;
    }

    // Running skill EXP based strictly on actual distance moved (prevents wall-pushing exploit)
    const actualMoved = Math.hypot(this.player.x - oldX, this.player.y - oldY);
    if (actualMoved > 0.001) {
      this.movingTimer = 0.25;
      this.continuousMoveTimer += dt;
      this.stationaryTimer = 0;
      this.runningDistanceAccum += actualMoved;
      if (this.runningDistanceAccum >= 1.5) {
        this.runningDistanceAccum -= 1.5;
        this.addSkillExp('running', 1);
      }
    } else {
      this.continuousMoveTimer = 0;
      this.stationaryTimer += dt;
    }

    this.revealAroundPlayer(8);
  }

  private collidesPlayerWithWorld(cx: number, cy: number, r: number): boolean {
    const minTx = Math.floor(cx - r);
    const maxTx = Math.floor(cx + r);
    const minTy = Math.floor(cy - r);
    const maxTy = Math.floor(cy + r);
    for (let ty = minTy; ty <= maxTy; ty++) {
      for (let tx = minTx; tx <= maxTx; tx++) {
        if (this.isSolidForPlayer(tx, ty)) {
          const nearX = Math.max(tx, Math.min(cx, tx + 1));
          const nearY = Math.max(ty, Math.min(cy, ty + 1));
          if ((cx - nearX) * (cx - nearX) + (cy - nearY) * (cy - nearY) < r * r) {
            return true;
          }
        }
      }
    }
    return false;
  }

  private collidesCircleWithWorld(cx: number, cy: number, r: number): boolean {
    const minTx = Math.floor(cx - r);
    const maxTx = Math.floor(cx + r);
    const minTy = Math.floor(cy - r);
    const maxTy = Math.floor(cy + r);
    for (let ty = minTy; ty <= maxTy; ty++) {
      for (let tx = minTx; tx <= maxTx; tx++) {
        if (this.isSolid(tx, ty)) {
          const nearX = Math.max(tx, Math.min(cx, tx + 1));
          const nearY = Math.max(ty, Math.min(cy, ty + 1));
          if ((cx - nearX) * (cx - nearX) + (cy - nearY) * (cy - nearY) < r * r) {
            return true;
          }
        }
      }
    }
    return false;
  }

  private handlePlayerActions() {
    // Left click: Attack / Mine
    if (this.mouseLeftDown && this.player.attackCooldown <= 0) {
      const heldSlot = this.player.inventory[this.player.selectedHotbar];
      const heldDef = heldSlot ? ITEMS[heldSlot.itemId] : null;
      const aimAngle = Math.atan2(this.mouseWorldY - this.player.y, this.mouseWorldX - this.player.x);
      this.player.facingX = Math.cos(aimAngle);
      this.player.facingY = Math.sin(aimAngle);

      if (heldDef?.weaponStyle === WeaponStyle.BOW) {
        const bowDur = heldSlot ? getSlotDurabilityState(heldSlot.itemId, heldSlot) : null;
        if (bowDur?.isBroken) {
          this.player.attackCooldown = 0.35;
          sound.cantMine();
          this.addFloatingText(
            this.player.x,
            this.player.y - 0.8,
            `${heldDef.name}は破損しています（修理が必要）`,
            '#f87171'
          );
        } else {
          this.firePlayerBow(aimAngle, heldDef.attackCooldown ?? 0.4);
        }
      } else {
        this.performMeleeOrMine(aimAngle, heldDef);
      }
    }

    // Right click: Item Use / Place / Eat / Till / Plant (or Torch Focus placement)
    if (this.mouseRightJustPressed) {
      this.mouseRightJustPressed = false;
      this.handleRightClick();
    }
  }

  public useOffhand() {
    if ((this.player.offhandCooldown ?? 0) > 0) return;

    const offId = this.player.equipment.offhand;
    if (!offId) return; // Nothing equipped in left hand -> no action

    const offDef = ITEMS[offId];
    const skills = this.ensureSkills();
    const run2r = getTalentRank(skills, 'running', 'run_2r');
    const run3l = getTalentRank(skills, 'running', 'run_3l');

    // Shields: pure defensive guard (NO blink, NO teleport, NO dash)
    if (
      offId === 'wood_shield' ||
      offId === 'iron_shield' ||
      offId === 'scarlet_shield' ||
      offId === 'octarine_shield' ||
      offId === 'cooking_pot_lid'
    ) {
      const shieldDur = getSlotDurabilityState(offId, this.player.equipmentMeta?.offhand);
      if (shieldDur?.isBroken) {
        sound.cantMine();
        this.addFloatingText(
          this.player.x,
          this.player.y - 0.7,
          `${offDef.name}は破損しています`,
          '#f87171'
        );
        return;
      }
      this.player.guardTimer =
        offId === 'octarine_shield'
          ? 1.35
          : offId === 'scarlet_shield'
            ? 1.25
            : offId === 'iron_shield'
              ? 1.1
              : offId === 'cooking_pot_lid'
                ? 1.0
                : 0.85;
      this.player.offhandCooldown = Math.max(0.75, Number((1.25 - run3l * 0.05).toFixed(2)));
      sound.place();
      this.addParticles(this.player.x, this.player.y, '#38bdf8', 6, 1.8);
      this.addFloatingText(this.player.x, this.player.y - 0.7, 'ガード', '#38bdf8');
      this.emitHud();
      return;
    }

    // Dash feather / Rift Lens: dash or blink movement in input/aim direction
    if (!offDef?.dashPower) return;
    const dashDist = offDef.dashPower;

    let dx = 0;
    let dy = 0;
    if (this.keys.has(this.keyBindings.moveUp) || this.keys.has('ArrowUp')) dy -= 1;
    if (this.keys.has(this.keyBindings.moveDown) || this.keys.has('ArrowDown')) dy += 1;
    if (this.keys.has(this.keyBindings.moveLeft) || this.keys.has('ArrowLeft')) dx -= 1;
    if (this.keys.has(this.keyBindings.moveRight) || this.keys.has('ArrowRight')) dx += 1;

    if (dx === 0 && dy === 0) {
      const ang = Math.atan2(this.mouseWorldY - this.player.y, this.mouseWorldX - this.player.x);
      dx = Math.cos(ang);
      dy = Math.sin(ang);
    } else {
      const len = Math.hypot(dx, dy);
      dx /= len;
      dy /= len;
    }

    if (offId === 'rift_lens') {
      const bounds = this.dynamicWorldBounds ? null : this.getWorldBounds();
      let moved = false;
      for (let dist = dashDist; dist >= 0.6; dist -= 0.35) {
        const tx = this.player.x + dx * dist;
        const ty = this.player.y + dy * dist;
        const withinBounds =
          !bounds ||
          (tx > bounds.minX + 1.5 &&
            ty > bounds.minY + 1.5 &&
            tx < bounds.maxX - 1.5 &&
            ty < bounds.maxY - 1.5);
        if (withinBounds && !this.collidesCircleWithWorld(tx, ty, 0.32)) {
          this.addParticles(this.player.x, this.player.y, '#c084fc', 8, 2.5);
          this.player.x = tx;
          this.player.y = ty;
          moved = true;
          break;
        }
      }
      if (!moved) {
        sound.cantMine();
        return;
      }
      if (run2r > 0) {
        this.dashSpeedBuffTimer = 5.0;
      }
      this.player.offhandCooldown = Math.max(0.8, Number((1.4 - run3l * 0.05).toFixed(2)));
      sound.swing();
      this.addParticles(this.player.x, this.player.y, '#c084fc', 12, 3.2);
      this.addFloatingText(this.player.x, this.player.y - 0.7, 'リフト跳躍', '#c084fc');
      this.revealAroundPlayer(8);
      this.emitHud();
      return;
    }

    const steps = 6;
    for (let s = 0; s < steps; s++) {
      const nx = this.player.x + (dx * dashDist) / steps;
      if (!this.collidesCircleWithWorld(nx, this.player.y, 0.32)) {
        this.player.x = nx;
      }
      const ny = this.player.y + (dy * dashDist) / steps;
      if (!this.collidesCircleWithWorld(this.player.x, ny, 0.32)) {
        this.player.y = ny;
      }
    }

    if (run2r > 0) {
      this.dashSpeedBuffTimer = 5.0;
    }
    this.player.offhandCooldown = Math.max(0.55, Number((1.1 - run3l * 0.05).toFixed(2)));
    sound.swing();
    this.addParticles(this.player.x, this.player.y, '#38bdf8', 10, 3.0);
    this.revealAroundPlayer(8);
    this.emitHud();
  }

  public buyMerchantOffer(offerId: string, kind: 'BEARDED' | 'CLOAKED' = 'BEARDED'): boolean {
    const list = kind === 'CLOAKED' ? CLOAKED_MERCHANT_OFFERS : BEARDED_MERCHANT_OFFERS;
    const offer = list.find((o) => o.id === offerId);
    if (!offer) return false;
    if (this.countItem(offer.costItemId) < offer.costCount) {
      sound.cantMine();
      this.addFloatingText(this.player.x, this.player.y - 0.7, '古代のコインが不足しています', '#f87171');
      return false;
    }
    this.consumeItem(offer.costItemId, offer.costCount);
    const rem = this.addItemToInventory(offer.itemId, offer.count);
    if (rem > 0) {
      this.spawnDrop(this.player.x, this.player.y, offer.itemId, rem);
    }
    sound.craft();
    this.addFloatingText(
      this.player.x,
      this.player.y - 0.7,
      `購入: ${ITEMS[offer.itemId].name}${offer.count > 1 ? ` ×${offer.count}` : ''}`,
      '#facc15'
    );
    this.emitHud();
    return true;
  }

  public activateBossStatue(
    statueStation: 'GLURCH_STATUE' | 'GHORM_STATUE' | 'MALUGAZ_STATUE',
    source: 'inventory' | 'cursor',
    cursorItemId?: ItemId
  ): boolean {
    if (!this.world.activatedStatues) {
      this.world.activatedStatues = { glurch: false, ghorm: false, malugaz: false };
    }
    const meta =
      statueStation === 'GLURCH_STATUE'
        ? {
            key: 'glurch' as const,
            name: 'グラーチの像',
            relic: 'glurch_eye' as ItemId,
            color: '#fb923c',
            tile: TileType.GLURCH_STATUE,
          }
        : statueStation === 'GHORM_STATUE'
          ? {
              key: 'ghorm' as const,
              name: 'ゴームの像',
              relic: 'ghorm_horn' as ItemId,
              color: '#38bdf8',
              tile: TileType.GHORM_STATUE,
            }
          : {
              key: 'malugaz' as const,
              name: 'マルガズの像',
              relic: 'stolen_crystal_heart' as ItemId,
              color: '#c084fc',
              tile: TileType.MALUGAZ_STATUE,
            };

    if (this.world.activatedStatues[meta.key]) {
      return false;
    }

    let fx = Math.floor(this.player.x);
    let fy = Math.floor(this.player.y);
    if (this.activeStationTile && this.activeStationTile.station === statueStation) {
      fx = this.activeStationTile.tx;
      fy = this.activeStationTile.ty;
    } else {
      const near = this.resolveStationCenter(statueStation);
      if (near) {
        fx = near.tx;
        fy = near.ty;
      }
    }
    if (this.getTile(fx, fy) !== meta.tile) {
      const center = this.resolveStationCenter(statueStation);
      if (!center) {
        return false;
      }
      fx = center.tx;
      fy = center.ty;
    }

    if (source === 'cursor') {
      if (cursorItemId !== meta.relic) {
        sound.cantMine();
        this.addFloatingText(
          fx + 0.5,
          fy - 0.3,
          `${meta.name}：要 ${ITEMS[meta.relic].name}`,
          meta.color
        );
        return false;
      }
    } else {
      if (!this.consumeItem(meta.relic, 1)) {
        sound.cantMine();
        this.addFloatingText(
          fx + 0.5,
          fy - 0.3,
          `${meta.name}：要 ${ITEMS[meta.relic].name}`,
          meta.color
        );
        return false;
      }
    }

    this.world.activatedStatues[meta.key] = true;
    sound.levelUp();
    this.triggerShake(4, 0.25);
    this.addParticles(fx + 0.5, fy + 0.5, meta.color, 18, 3.5);
    this.showBanner(`${meta.name}が起動した！`, 3.5);
    this.saveNow();
    this.emitHud();
    return true;
  }

  public interactAtCursorOrNearby() {
    const cursorTx = Math.floor(this.mouseWorldX);
    const cursorTy = Math.floor(this.mouseWorldY);
    const cursorDist = Math.hypot(cursorTx + 0.5 - this.player.x, cursorTy + 0.5 - this.player.y);
    const bearded = this.getBeardedMerchantPos();
    const cursorToMerchant = Math.hypot(this.mouseWorldX - bearded.x, this.mouseWorldY - bearded.y);
    const playerToMerchant = Math.hypot(this.player.x - bearded.x, this.player.y - bearded.y);

    if (
      (cursorToMerchant <= 1.35 && playerToMerchant <= 3.5) ||
      playerToMerchant <= 2.1
    ) {
      if (this.onOpenMerchant) {
        this.onOpenMerchant('BEARDED');
        return;
      }
    }

    if (this.world.cloakedMerchantUnlocked) {
      const cloaked = this.getCloakedMerchantPos();
      const cursorToCloaked = Math.hypot(this.mouseWorldX - cloaked.x, this.mouseWorldY - cloaked.y);
      const playerToCloaked = Math.hypot(this.player.x - cloaked.x, this.player.y - cloaked.y);
      if (
        (cursorToCloaked <= 1.35 && playerToCloaked <= 3.5) ||
        playerToCloaked <= 2.1
      ) {
        if (this.onOpenMerchant) {
          this.onOpenMerchant('CLOAKED');
          return;
        }
      }
    }

    const tryTile = (tx: number, ty: number): boolean => {
      if (this.isDebugChestAt(tx, ty)) {
        this.onOpenChest(DEBUG_CHEST_KEY);
        return true;
      }
      const tile = this.getTile(tx, ty);
      if (this.isChestTile(tile)) {
        const key = `${tx},${ty}`;
        if (!this.world.chests[key]) {
          this.world.chests[key] = { key, slots: Array(18).fill(null) };
        }
        this.onOpenChest(key);
        return true;
      }

      // Boss Statues always open their dedicated altar UI via getStationForTile below,
      // regardless of activation state or whether the player owns the required boss item.
      // Item consumption and activation only happen explicitly via activateBossStatue().

      if (tile === TileType.CORE_ALTAR) {
        const st = this.world.activatedStatues ?? { glurch: false, ghorm: false, malugaz: false };
        const activeCount = (st.glurch ? 1 : 0) + (st.ghorm ? 1 : 0) + (st.malugaz ? 1 : 0);
        if (activeCount >= 3) {
          if (!this.world.coreAwakened) {
            this.world.coreAwakened = true;
            sound.bossRoar();
            this.triggerShake(7, 0.4);
            this.addParticles(tx + 0.5, ty + 0.5, '#38bdf8', 26, 4.5);
            this.showBanner('古代コアが覚醒した！ 大いなる壁に近づいて開こう！', 5.0);
            this.saveNow();
            this.emitHud();
          } else if (!this.world.greatWallOpened) {
            sound.craft();
            this.addFloatingText(tx + 0.5, ty - 0.4, '古代コア覚醒済み — 大いなる壁へ向かおう', '#38bdf8');
          } else {
            sound.craft();
            this.addFloatingText(tx + 0.5, ty - 0.4, '古代コア（覚醒済み・壁開放済み）', '#38bdf8');
          }
        } else {
          sound.cantMine();
          this.addFloatingText(tx + 0.5, ty - 0.4, `古代コア（起動済み像 ${activeCount}/3）`, '#38bdf8');
        }
        return true;
      }

      if (tile === TileType.GREAT_WALL) {
        if (this.world.coreAwakened && !this.world.greatWallOpened) {
          this.openGreatWall();
        } else {
          sound.cantMine();
          this.addFloatingText(tx + 0.5, ty - 0.3, '3体の像と古代コアを覚醒させると開く', '#38bdf8');
        }
        return true;
      }

      if (tile === TileType.MYSTERIOUS_IDOL_TILE) {
        if (!this.world.cloakedMerchantUnlocked) {
          this.world.cloakedMerchantUnlocked = true;
          this.world.cloakedMerchantPos = { x: tx + 0.5, y: ty + 1.1 };
          sound.levelUp();
          this.addParticles(tx + 0.5, ty + 0.5, '#38bdf8', 14, 3.0);
          this.showBanner('謎の偶像に引き寄せられ、覆面の商人が現れた！', 4.0);
          this.saveNow();
          this.emitHud();
        } else {
          this.addFloatingText(tx + 0.5, ty - 0.3, '謎の偶像（覆面の商人が滞在可能）', '#38bdf8');
        }
        return true;
      }

      const station = this.getStationForTile(tile);
      if (station) {
        if (isFurnaceStation(station)) {
          this.getOrCreateFurnace(tx, ty, station);
        } else if (station === 'COOKING_POT') {
          this.getOrCreateCookingPot(tx, ty);
        } else if (station === 'SALVAGE_STATION') {
          this.getOrCreateSalvageStation(tx, ty);
        }
        this.activeStationTile = { tx, ty, station };
        if (WORKBENCH_TIERS.includes(station)) {
          this.syncPlacedWorkbenches();
        }
        this.emitHud();
        this.onOpenCrafting(station);
        return true;
      }
      const spec = TILE_SPECS[tile];
      if (spec?.togglesToTile !== undefined) {
        const nextTile = spec.togglesToTile;
        const nextSpec = TILE_SPECS[nextTile];
        if (
          nextSpec?.isWall &&
          Math.floor(this.player.x) === tx &&
          Math.floor(this.player.y) === ty
        ) {
          this.addFloatingText(tx + 0.5, ty - 0.2, '移動してから閉めてください', '#fbbf24');
          return true;
        }
        this.setTile(tx, ty, nextTile);
        sound.place();
        return true;
      }
      if (spec?.isBed || tile === TileType.BED) {
        this.player.spawnX = tx + 0.5;
        this.player.spawnY = ty + 0.5;
        sound.craft();
        this.addFloatingText(tx + 0.5, ty - 0.3, '復活地点を登録した', '#38bdf8');
        this.saveNow();
        return true;
      }
      const cropKey = `${tx},${ty}`;
      const crop = this.world.crops[cropKey];
      if (crop && crop.stage === 2) {
        this.harvestMatureCrop(tx, ty, cropKey);
        return true;
      }
      if (tile === TileType.GLOW_PLANT) {
        this.breakTile(tx, ty, tile);
        return true;
      }
      if (tile === TileType.HYDRA_ALTAR) {
        sound.craft();
        this.addParticles(tx + 0.5, ty + 0.3, '#38bdf8', 8, 2.2);
        this.addFloatingText(tx + 0.5, ty - 0.3, 'ヒドラの祭壇（儀式の作業台）', '#38bdf8');
        return true;
      }
      return false;
    };

    // 1. Prioritize hovered tile within reach
    if (cursorDist <= 3.2 && tryTile(cursorTx, cursorTy)) {
      return;
    }

    // 2. Otherwise search adjacent tiles near player (nearest tile first)
    const px = Math.floor(this.player.x);
    const py = Math.floor(this.player.y);
    const candidates: Array<{ tx: number; ty: number; distSq: number }> = [];
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        if (Math.hypot(dx, dy) <= 2.2) {
          const tx = px + dx;
          const ty = py + dy;
          const ddx = tx + 0.5 - this.player.x;
          const ddy = ty + 0.5 - this.player.y;
          candidates.push({ tx, ty, distSq: ddx * ddx + ddy * ddy });
        }
      }
    }
    candidates.sort((a, b) => a.distSq - b.distSq);
    for (const c of candidates) {
      if (tryTile(c.tx, c.ty)) {
        return;
      }
    }
  }

  private harvestMatureCrop(tx: number, ty: number, cropKey: string) {
    const crop = this.world.crops[cropKey];
    if (!crop || crop.stage !== 2) return;
    delete this.world.crops[cropKey];
    sound.pickup();

    const skills = this.ensureSkills();
    const gardenLv = skills.gardening.level;
    const garden0 = getTalentRank(skills, 'gardening', 'garden_0');
    const garden1r = getTalentRank(skills, 'gardening', 'garden_1r');
    const garden3l = getTalentRank(skills, 'gardening', 'garden_3l');

    const extraCropChance = (gardenLv - 1) * 0.004 + garden3l * 0.03;
    const extraCrop = Math.random() < extraCropChance ? 1 : 0;
    const extraSeed = Math.random() < 0.5 + garden0 * 0.05 ? 1 : 0;

    const cropHarvestMap: Record<CropType, { item: ItemId; seed: ItemId }> = {
      [CropType.HEART_BERRY]: { item: 'heart_berry', seed: 'heart_berry_seed' },
      [CropType.GLOW_TULIP]: { item: 'glow_tulip', seed: 'glow_tulip_seed' },
      [CropType.BOMB_PEPPER]: { item: 'bomb_pepper', seed: 'bomb_pepper_seed' },
      [CropType.CARROCK]: { item: 'carrock', seed: 'carrock_seed' },
      [CropType.PUFFUNGI]: { item: 'puffungi', seed: 'puffungi_seed' },
      [CropType.PEWPAYA]: { item: 'pewpaya', seed: 'pewpaya_seed' },
      [CropType.PINEGRAPPLE]: { item: 'pinegrapple', seed: 'pinegrapple_seed' },
      [CropType.BLOAT_OAT]: { item: 'bloat_oat', seed: 'bloat_oat_seed' },
      [CropType.GRUMPKIN]: { item: 'grumpkin', seed: 'grumpkin_seed' },
      [CropType.SUNRICE]: { item: 'sunrice', seed: 'sunrice_seed' },
      [CropType.LUNACORN]: { item: 'lunacorn', seed: 'lunacorn_seed' },
    };
    const hDrop = cropHarvestMap[crop.type] ?? cropHarvestMap[CropType.HEART_BERRY];
    this.spawnDrop(tx + 0.5, ty + 0.5, hDrop.item, 2 + extraCrop);
    this.spawnDrop(tx + 0.5, ty + 0.5, hDrop.seed, 1 + extraSeed);

    if (garden3l > 0 && Math.random() < garden3l * 0.03) {
      this.spawnDrop(tx + 0.5, ty + 0.5, 'heart_berry', 1);
    }
    if (garden1r > 0) {
      this.player.hunger = Math.min(this.player.maxHunger, this.player.hunger + garden1r);
    }

    this.addSkillExp('gardening', 6);
    this.addParticles(tx + 0.5, ty + 0.5, '#4ade80', 8, 2.0);
  }

  private firePlayerBow(aimAngle: number, cooldown: number) {
    const stats = this.getComputedStats();
    const heldSlot = this.player.inventory[this.player.selectedHotbar];
    const heldDef = heldSlot ? ITEMS[heldSlot.itemId] : null;
    const pType = heldDef?.projectileType;
    const arrowSpeed =
      pType === 'BULLET'
        ? 22
        : pType === 'ARCANE'
          ? 13
          : pType === 'FIREBALL'
            ? 11
            : pType === 'MORTAR'
              ? 10.5
              : 14.5;
    const isCrit = Math.random() < stats.critChancePct / 100;
    const dmg = isCrit
      ? Math.round(stats.rangeDamage * (stats.critDamagePct / 100))
      : stats.rangeDamage;

    this.player.attackCooldown = cooldown / (stats.rangeSpeedPct / 100);
    this.player.swingTimer = 0.14;
    this.player.swingAngle = aimAngle;
    this.player.hunger = Math.max(0, this.player.hunger - 0.12);
    sound.shootBow();

    const color =
      heldDef?.projectileColor ??
      (isCrit ? '#f97316' : '#fde047');

    this.projectiles.push({
      id: this.nextId('p'),
      fromPlayer: true,
      x: this.player.x + Math.cos(aimAngle) * 0.5,
      y: this.player.y + Math.sin(aimAngle) * 0.5,
      vx: Math.cos(aimAngle) * arrowSpeed,
      vy: Math.sin(aimAngle) * arrowSpeed,
      damage: dmg,
      radius: pType === 'MORTAR' ? 0.3 : 0.22,
      life: pType === 'BULLET' ? 0.85 : 1.15,
      color,
      ...(pType === 'MORTAR' ? { explosiveRadius: 2.1 } : {}),
      ...(pType === 'FIREBALL' ? { appliesBurn: true } : {}),
    });
    const bowIdx = this.player.selectedHotbar;
    if (this.player.inventory[bowIdx]) {
      this.reduceInventorySlotDurability(bowIdx, 1);
    }
  }

  private performMeleeOrMine(aimAngle: number, heldDef: (typeof ITEMS)[ItemId] | null) {
    const heldSlot = this.player.inventory[this.player.selectedHotbar];
    const heldDur = heldSlot ? getSlotDurabilityState(heldSlot.itemId, heldSlot) : null;
    const stats = this.getComputedStats();
    const skills = this.ensureSkills();
    const melee1l = getTalentRank(skills, 'melee', 'melee_1l');
    const melee1r = getTalentRank(skills, 'melee', 'melee_1r');
    const melee2c = getTalentRank(skills, 'melee', 'melee_2c');
    const melee3l = getTalentRank(skills, 'melee', 'melee_3l');
    const melee3r = getTalentRank(skills, 'melee', 'melee_3r');

    const baseCooldown = heldDef?.attackCooldown ?? 0.32;
    this.player.attackCooldown = baseCooldown / (stats.meleeSpeedPct / 100);
    this.player.swingTimer = 0.16;
    this.player.swingAngle = aimAngle;
    this.player.hunger = Math.max(0, this.player.hunger - 0.1);

    const meleeRange = heldDef?.attackRange ?? 1.85;
    let hitAnyEnemy = false;

    for (const enemy of [...this.enemies]) {
      if ((enemy.jumpZ ?? 0) > 0.7) continue;
      let hitX = enemy.x;
      let hitY = enemy.y;
      let hitRad = enemy.radius;
      let dx = hitX - this.player.x;
      let dy = hitY - this.player.y;
      let dist = Math.hypot(dx, dy);

      if (dist > meleeRange + hitRad && enemy.type === EnemyType.BOSS_GHORM && enemy.segmentHistory) {
        for (let si = 0; si < Math.min(14, enemy.segmentHistory.length); si++) {
          const seg = enemy.segmentHistory[si];
          const sd = Math.hypot(seg.x - this.player.x, seg.y - this.player.y);
          if (sd <= meleeRange + 1.35) {
            hitX = seg.x;
            hitY = seg.y;
            hitRad = 1.35;
            dx = seg.x - this.player.x;
            dy = seg.y - this.player.y;
            dist = sd;
            break;
          }
        }
      }

      if (dist <= meleeRange + hitRad) {
        const angleToEnemy = Math.atan2(dy, dx);
        let diff = Math.abs(angleToEnemy - aimAngle);
        if (diff > Math.PI) diff = Math.PI * 2 - diff;
        if (diff <= 1.15 || dist < 1.1) {
          const isCrit = Math.random() < stats.critChancePct / 100;
          let dmg = isCrit
            ? Math.round(stats.meleeDamage * (stats.critDamagePct / 100))
            : stats.meleeDamage;

          if (enemy.isBoss && melee3l > 0) {
            dmg = Math.round(dmg * (1 + melee3l * 0.04));
          }
          if (melee2c > 0 && this.meleeStubbornTargetId === enemy.id) {
            dmg = Math.round(dmg * (1 + melee2c * 0.03));
          }
          this.meleeStubbornTargetId = enemy.id;
          this.meleeStubbornStacks += 1;

          this.damageEnemy(enemy, dmg, aimAngle, isCrit);
          if (heldSlot?.itemId === 'slimy_wand' && !heldDur?.isBroken) {
            this.enemySlowMap.set(enemy.id, 3.5);
          }

          if (melee1l > 0) {
            this.meleeAngerStacks = Math.min(melee1l * 4, this.meleeAngerStacks + 1);
            this.meleeAngerTimer = 4.0;
          }
          if (melee1r > 0 && Math.random() < 0.1) {
            this.meleeFuryTimer = 3.0;
          }
          if (melee3r > 0 && Math.random() < 0.1) {
            const heal = Math.max(1, Math.round(this.player.maxHp * (melee3r * 0.01)));
            this.player.hp = Math.min(this.player.maxHp, this.player.hp + heal);
          }

          this.addSkillExp('melee', 3);
          hitAnyEnemy = true;
        }
      }
    }

    if (hitAnyEnemy) {
      if (heldSlot && heldDef?.attackDamage && !heldDur?.isBroken) {
        this.reduceInventorySlotDurability(this.player.selectedHotbar, 1);
      }
      sound.hitEnemy();
      return;
    }

    // Otherwise check mining targeted tile
    const tx = Math.floor(this.mouseWorldX);
    const ty = Math.floor(this.mouseWorldY);
    const distToTile = Math.hypot(tx + 0.5 - this.player.x, ty + 0.5 - this.player.y);

    if (distToTile <= 2.9) {
      if (this.isDebugChestAt(tx, ty)) {
        sound.cantMine();
        this.addFloatingText(tx + 0.5, ty, 'デバッグチェストは破壊できません', '#38bdf8');
        return;
      }
      const tile = this.getTile(tx, ty);
      const spec = TILE_SPECS[tile];
      const canHarvestWithHand =
        tile === TileType.GLOW_PLANT ||
        tile === TileType.TORCH ||
        tile === TileType.DECORATIVE_TORCH;
      const isShovelFloor =
        Boolean(heldDef?.isShovel) &&
        !heldDur?.isBroken &&
        (tile === TileType.WOOD_BRIDGE ||
          tile === TileType.STONE_BRIDGE ||
          tile === TileType.SCARLET_BRIDGE ||
          tile === TileType.CORAL_BRIDGE ||
          tile === TileType.GALAXITE_BRIDGE ||
          tile === TileType.GLEAM_BRIDGE ||
          tile === TileType.GLASS_FLOOR ||
          tile === TileType.GLASS_BRIDGE ||
          tile === TileType.WOOD_FLOOR ||
          tile === TileType.GOLD_FLOOR ||
          tile === TileType.PAINTABLE_FLOOR ||
          tile === TileType.FREE_FLOORING ||
          tile === TileType.SCARLET_FLOOR ||
          tile === TileType.CORAL_FLOOR ||
          tile === TileType.GALAXITE_FLOOR ||
          tile === TileType.GLEAM_FLOOR ||
          tile === TileType.WOVEN_STRAW_FLOOR ||
          tile === TileType.LIT_FLOOR ||
          tile === TileType.MEADOW_FLOOR ||
          tile === TileType.SAND_FLOOR ||
          tile === TileType.JUNGLE_FLOOR ||
          tile === TileType.SEA_FLOOR ||
          tile === TileType.CRYSTAL_FLOOR ||
          tile === TileType.STONE_FLOOR ||
          tile === TileType.DIG_SPOT ||
          tile === TileType.RAIL);

      if (
        spec &&
        spec.hardness < 99 &&
        (stats.miningPower > 0 || canHarvestWithHand || isShovelFloor)
      ) {
        const effPower = Math.max(stats.miningPower, canHarvestWithHand || isShovelFloor ? 1 : 0);
        if (effPower < spec.hardness) {
          sound.cantMine();
          this.addFloatingText(tx + 0.5, ty, `要 採掘力${spec.hardness}`, '#f87171');
          return;
        }

        const key = `${tx},${ty}`;
        let td = this.tileDamages.get(key);
        if (!td) {
          td = { tx, ty, damage: 0, maxHp: spec.hp, lastHit: this.elapsedTime };
          this.tileDamages.set(key, td);
        }

        const mineDmg = stats.miningDamage * stats.miningSpeedMult;
        td.damage += mineDmg;
        td.lastHit = this.elapsedTime;

        // Core Keeper Wiki: +1 Mining EXP per hit on natural mineable walls/ores
        if (!this.placedTilesSet.has(key) && spec.exp > 0 && tile !== TileType.GLOW_PLANT) {
          this.addSkillExp('mining', 1);
        }

        const pColor =
          tile === TileType.COPPER_ORE
            ? '#f97316'
            : tile === TileType.TIN_ORE
              ? '#7dd3fc'
              : tile === TileType.IRON_ORE
                ? '#cbd5e1'
                : tile === TileType.GOLD_ORE
                  ? '#facc15'
                  : tile === TileType.GEM_ORE
                    ? '#10b981'
                    : tile === TileType.SCARLET_ORE
                      ? '#ef4444'
                      : tile === TileType.OCTARINE_ORE
                        ? '#38bdf8'
                        : tile === TileType.GALAXITE_ORE
                          ? '#a855f7'
                          : tile === TileType.SOLARITE_ORE
                            ? '#facc15'
                            : tile === TileType.PANDORIUM_ORE
                              ? '#ec4899'
                              : '#94a3b8';
        this.addParticles(tx + 0.5, ty + 0.5, pColor, 5, 2.2);

        if (heldSlot && (heldDef?.miningPower || heldDef?.isShovel) && !heldDur?.isBroken) {
          this.reduceInventorySlotDurability(this.player.selectedHotbar, 1);
        }

        if (td.damage >= td.maxHp) {
          this.tileDamages.delete(key);
          this.breakTile(tx, ty, tile);
        } else {
          sound.mineHit(spec.hardness);
        }
        return;
      }
      if (heldDur?.isBroken && heldDef?.miningPower && spec && spec.hardness < 99) {
        sound.cantMine();
        this.addFloatingText(tx + 0.5, ty, `${heldDef.name}は破損中（修理が必要）`, '#f87171');
        return;
      }
      if (tile === TileType.GREAT_WALL) {
        if (this.world.coreAwakened && !this.world.greatWallOpened) {
          this.openGreatWall();
        } else {
          sound.cantMine();
          this.addFloatingText(tx + 0.5, ty, 'コア覚醒後に開く', '#38bdf8');
        }
        return;
      }
      if (tile === TileType.THRONE_WALL) {
        sound.cantMine();
        this.addFloatingText(tx + 0.5, ty, '破壊不可の玉座の壁', '#94a3b8');
        return;
      }
    }

    sound.swing();
  }

  private breakTile(tx: number, ty: number, tile: TileType) {
    const spec = TILE_SPECS[tile];
    sound.mineBreak();
    this.triggerShake(2.2, 0.08);

    const tileKey = `${tx},${ty}`;
    const wasPlayerPlaced = this.placedTilesSet.has(tileKey);
    if (wasPlayerPlaced) {
      this.placedTilesSet.delete(tileKey);
    }

    // If breaking a chest (standard or boss chest), spill its contents safely!
    if (this.isChestTile(tile)) {
      const chest = this.world.chests[tileKey];
      if (chest) {
        for (const s of chest.slots) {
          if (s) {
            this.spawnDrop(
              tx + 0.5,
              ty + 0.5,
              s.itemId,
              s.count,
              false,
              s.dishData,
              extractEquipMeta(s)
            );
          }
        }
        delete this.world.chests[tileKey];
      }
    }

    // If breaking a furnace, spill its stored input & output safely!
    const furnaceMap = this.getFurnaceMap();
    const brokenFurnace = furnaceMap[tileKey];
    if (brokenFurnace) {
      if (brokenFurnace.input && brokenFurnace.input.count > 0) {
        this.spawnDrop(
          tx + 0.5,
          ty + 0.5,
          brokenFurnace.input.itemId,
          brokenFurnace.input.count
        );
      }
      if (brokenFurnace.output && brokenFurnace.output.count > 0) {
        this.spawnDrop(
          tx + 0.5,
          ty + 0.5,
          brokenFurnace.output.itemId,
          brokenFurnace.output.count
        );
      }
      delete furnaceMap[tileKey];
    }

    // If breaking a cooking pot, spill slot1, slot2, and output (preserving dishData)!
    const potMap = this.getCookingPotMap();
    const brokenPot = potMap[tileKey];
    if (brokenPot) {
      if (brokenPot.slot1 && brokenPot.slot1.count > 0) {
        this.spawnDrop(tx + 0.5, ty + 0.5, brokenPot.slot1.itemId, brokenPot.slot1.count);
      }
      if (brokenPot.slot2 && brokenPot.slot2.count > 0) {
        this.spawnDrop(tx + 0.5, ty + 0.5, brokenPot.slot2.itemId, brokenPot.slot2.count);
      }
      if (brokenPot.output && brokenPot.output.count > 0) {
        this.spawnDrop(
          tx + 0.5,
          ty + 0.5,
          brokenPot.output.itemId,
          brokenPot.output.count,
          false,
          brokenPot.output.dishData
        );
      }
      delete potMap[tileKey];
    }

    // If breaking a salvage station, spill any placed items preserving durability!
    const salvageMap = this.getSalvageStationMap();
    const brokenSalvage = salvageMap[tileKey];
    if (brokenSalvage) {
      for (const s of brokenSalvage.slots) {
        if (s && s.count > 0) {
          this.spawnDrop(
            tx + 0.5,
            ty + 0.5,
            s.itemId,
            s.count,
            false,
            s.dishData,
            extractEquipMeta(s)
          );
        }
      }
      delete salvageMap[tileKey];
    }

    if (
      this.activeStationTile &&
      this.activeStationTile.tx === tx &&
      this.activeStationTile.ty === ty
    ) {
      this.activeStationTile = null;
    }

    const baseFloor = this.getBaseFloor(tx, ty);
    const isPlacedFloorTile =
      tile === TileType.WOOD_FLOOR ||
      tile === TileType.GOLD_FLOOR ||
      tile === TileType.STONE_FLOOR ||
      tile === TileType.PAINTABLE_FLOOR ||
      tile === TileType.FREE_FLOORING ||
      tile === TileType.SCARLET_FLOOR ||
      tile === TileType.CORAL_FLOOR ||
      tile === TileType.GALAXITE_FLOOR ||
      tile === TileType.GLEAM_FLOOR ||
      tile === TileType.WOVEN_STRAW_FLOOR ||
      tile === TileType.LIT_FLOOR ||
      tile === TileType.SAND_FLOOR ||
      tile === TileType.JUNGLE_FLOOR ||
      tile === TileType.SEA_FLOOR ||
      tile === TileType.CRYSTAL_FLOOR;
    const replacement = isPlacedFloorTile ? TileType.DIRT_FLOOR : baseFloor;
    if (isPlacedFloorTile) {
      this.setBaseFloor(tx, ty, TileType.DIRT_FLOOR);
    }
    this.setTile(tx, ty, replacement);
    const brokenStation = this.getStationForTile(tile);
    if (brokenStation && WORKBENCH_TIERS.includes(brokenStation)) {
      this.syncPlacedWorkbenches();
    }

    const skills = this.ensureSkills();
    const mine1l = getTalentRank(skills, 'mining', 'mine_1l');
    const mine1r = getTalentRank(skills, 'mining', 'mine_1r');
    const mine3l = getTalentRank(skills, 'mining', 'mine_3l');
    const mine3r = getTalentRank(skills, 'mining', 'mine_3r');

    const isOre =
      tile === TileType.COPPER_ORE ||
      tile === TileType.TIN_ORE ||
      tile === TileType.IRON_ORE ||
      tile === TileType.GOLD_ORE ||
      tile === TileType.GEM_ORE ||
      tile === TileType.SCARLET_ORE ||
      tile === TileType.OCTARINE_ORE ||
      tile === TileType.GALAXITE_ORE ||
      tile === TileType.SOLARITE_ORE ||
      tile === TileType.PANDORIUM_ORE;

    const extraDropChance = !wasPlayerPlaced && isOre ? mine1l * 0.05 : 0;
    const extraOre = spec.dropId && Math.random() < extraDropChance ? 1 : 0;
    if (spec.dropId) {
      this.spawnDrop(tx + 0.5, ty + 0.5, spec.dropId, (spec.dropCount ?? 1) + extraOre);
    }
    if (spec.bonusDropId && Math.random() < (spec.bonusChance ?? 0)) {
      this.spawnDrop(tx + 0.5, ty + 0.5, spec.bonusDropId, 1);
    }
    if (tile === TileType.DIG_SPOT && this.getBiomeAtTile(tx, ty) === BiomeType.SUNKEN_SEA && Math.random() < 0.35) {
      this.spawnDrop(tx + 0.5, ty + 0.5, 'octarine_ore', 1);
    }
    if (
      !wasPlayerPlaced &&
      (tile === TileType.DIRT_WALL || tile === TileType.CLAY_WALL) &&
      Math.random() < 0.02
    ) {
      this.spawnDrop(tx + 0.5, ty + 0.5, 'stone_ring', 1);
    }
    if (!wasPlayerPlaced && spec.exp > 0 && mine3r > 0 && Math.random() < mine3r * 0.002) {
      this.spawnDrop(tx + 0.5, ty + 0.5, Math.random() < 0.5 ? 'gem' : 'ancient_coin', 1);
    }
    if (!wasPlayerPlaced && mine3l > 0 && spec.isWall) {
      this.mineRunBuffTimer = 4.0;
    }
    if (!wasPlayerPlaced && isOre && mine1r > 0) {
      this.mineAlloyBuffTimer = 4.0;
    }

    if (tile === TileType.GLOW_PLANT) {
      this.addSkillExp('gardening', 3);
    }
  }

  private handleRightClick() {
    const tx = Math.floor(this.mouseWorldX);
    const ty = Math.floor(this.mouseWorldY);
    const dist = Math.hypot(tx + 0.5 - this.player.x, ty + 0.5 - this.player.y);
    const clickedTile = this.getTile(tx, ty);

    // Torch Focus Mode (Left Shift held): quick-place torch from anywhere in inventory!
    if (this.torchFocusActive) {
      if (dist <= 3.2 && this.countItem('torch') > 0) {
        const validFloor =
          clickedTile === TileType.DIRT_FLOOR ||
          clickedTile === TileType.STONE_FLOOR ||
          clickedTile === TileType.RUIN_FLOOR ||
          clickedTile === TileType.ABYSS_FLOOR ||
          clickedTile === TileType.SAND_FLOOR ||
          clickedTile === TileType.JUNGLE_FLOOR ||
          clickedTile === TileType.SEA_FLOOR ||
          clickedTile === TileType.CRYSTAL_FLOOR ||
          clickedTile === TileType.WOOD_FLOOR ||
          clickedTile === TileType.WOOD_BRIDGE ||
          clickedTile === TileType.STONE_BRIDGE ||
          clickedTile === TileType.SCARLET_FLOOR ||
          clickedTile === TileType.SCARLET_BRIDGE ||
          clickedTile === TileType.CORAL_FLOOR ||
          clickedTile === TileType.CORAL_BRIDGE ||
          clickedTile === TileType.GALAXITE_FLOOR ||
          clickedTile === TileType.GALAXITE_BRIDGE ||
          clickedTile === TileType.GLEAM_FLOOR ||
          clickedTile === TileType.GLEAM_BRIDGE ||
          clickedTile === TileType.GLASS_FLOOR ||
          clickedTile === TileType.GLASS_BRIDGE ||
          clickedTile === TileType.PAINTABLE_FLOOR ||
          clickedTile === TileType.FREE_FLOORING ||
          clickedTile === TileType.WOVEN_STRAW_FLOOR ||
          clickedTile === TileType.LIT_FLOOR ||
          clickedTile === TileType.MEADOW_FLOOR ||
          clickedTile === TileType.GOLD_FLOOR;
        if (validFloor && this.consumeItem('torch', 1)) {
          this.setTile(tx, ty, TileType.TORCH);
          sound.place();
          return;
        }
      }
    }

    // 0.5. Right-click Bearded or Cloaked Merchant NPC to open shop
    const bearded = this.getBeardedMerchantPos();
    if (
      this.onOpenMerchant &&
      Math.hypot(this.mouseWorldX - bearded.x, this.mouseWorldY - bearded.y) <= 1.35 &&
      Math.hypot(this.player.x - bearded.x, this.player.y - bearded.y) <= 3.5
    ) {
      this.onOpenMerchant('BEARDED');
      return;
    }

    if (this.world.cloakedMerchantUnlocked && this.onOpenMerchant) {
      const cloaked = this.getCloakedMerchantPos();
      if (
        Math.hypot(this.mouseWorldX - cloaked.x, this.mouseWorldY - cloaked.y) <= 1.35 &&
        Math.hypot(this.player.x - cloaked.x, this.player.y - cloaked.y) <= 3.5
      ) {
        this.onOpenMerchant('CLOAKED');
        return;
      }
    }

    // 1. Harvest ripe crop if clicking right on it
    if (dist <= 3.0) {
      const cropKey = `${tx},${ty}`;
      const crop = this.world.crops[cropKey];
      if (crop && crop.stage === 2) {
        this.harvestMatureCrop(tx, ty, cropKey);
        return;
      }
    }

    // 1.5. Interact with placed Chest, Boss Statue, Core Altar, Great Wall, Mysterious Idol, Station, Door, or Bed
    if (
      dist <= 3.0 &&
      (this.isDebugChestAt(tx, ty) ||
        this.isChestTile(clickedTile) ||
        clickedTile === TileType.GLURCH_STATUE ||
        clickedTile === TileType.GHORM_STATUE ||
        clickedTile === TileType.MALUGAZ_STATUE ||
        clickedTile === TileType.CORE_ALTAR ||
        clickedTile === TileType.GREAT_WALL ||
        clickedTile === TileType.MYSTERIOUS_IDOL_TILE ||
        this.getStationForTile(clickedTile) !== null ||
        TILE_SPECS[clickedTile]?.togglesToTile !== undefined ||
        TILE_SPECS[clickedTile]?.isBed)
    ) {
      this.interactAtCursorOrNearby();
      return;
    }

    // 2. Use held item (Consumable / Equip / Hoe / Seed / Bucket / Fishing / Bomb / Placeable)
    const heldIdx = this.player.selectedHotbar;
    const heldSlot = this.player.inventory[heldIdx];
    if (!heldSlot) {
      return;
    }
    const def = ITEMS[heldSlot.itemId];

    // Food / Potion / Buff Consumables
    if (def.healAmount || def.foodRestore || def.buffDuration || heldSlot.dishData) {
      this.consumeConsumable(heldIdx);
      return;
    }

    // Equip directly
    if (def.equipSlot) {
      this.equipFromSlot(heldIdx);
      return;
    }

    const dirLabel = (dx: number, dy: number): string => {
      const ang = Math.atan2(dy, dx);
      const dirs = ['東', '南東', '南', '南西', '西', '北西', '北', '北東'];
      const idx = Math.round(((ang + Math.PI * 2) % (Math.PI * 2)) / (Math.PI / 4)) % 8;
      return dirs[idx];
    };

    // Boss Scanners (Ghorm / Malugaz) — usable anywhere without tile reach limit
    if (def.isBossScanner) {
      if (!this.world.scannedBosses) {
        this.world.scannedBosses = { ghorm: false, malugaz: false };
      }
      if (def.isBossScanner === 'GHORM') {
        this.world.scannedBosses.ghorm = true;
        const ghorm = this.enemies.find((e) => e.type === EnemyType.BOSS_GHORM);
        const { cx, cy } = this.getCoreCenter();
        const orbitAng = this.world.ghormOrbitAngle ?? -Math.PI * 0.25;
        const gx = ghorm ? ghorm.x : cx + Math.cos(orbitAng) * GHORM_ORBIT_RADIUS;
        const gy = ghorm ? ghorm.y : cy + Math.sin(orbitAng) * GHORM_ORBIT_RADIUS;
        const d = Math.round(Math.hypot(gx - this.player.x, gy - this.player.y));
        const dir = dirLabel(gx - this.player.x, gy - this.player.y);
        sound.levelUp();
        this.addParticles(this.player.x, this.player.y, '#38bdf8', 12, 2.8);
        this.showBanner(`スキャン完了：ゴームの軌道と位置をマップに表示（${dir} 約${d}m）`, 4.5);
      } else if (def.isBossScanner === 'MALUGAZ') {
        this.world.scannedBosses.malugaz = true;
        const mPos = this.world.bossSigils?.malugaz ?? this.getMalugazThroneFallback();
        const d = Math.round(Math.hypot(mPos.tx - this.player.x, mPos.ty - this.player.y));
        const dir = dirLabel(mPos.tx - this.player.x, mPos.ty - this.player.y);
        sound.levelUp();
        this.addParticles(this.player.x, this.player.y, '#c084fc', 12, 2.8);
        this.showBanner(`スキャン完了：マルガズの王座の間をマップに表示（${dir} 約${d}m）`, 4.5);
      }
      this.saveNow();
      this.emitHud();
      return;
    }

    // Boss Summon Idols / Skull — check nearby sigil/crest within reach
    if (def.isBossSummon) {
      const targetSigilTile =
        def.isBossSummon === 'GLURCH'
          ? TileType.GLURCH_SIGIL
          : def.isBossSummon === 'GHORM'
            ? TileType.GHORM_SIGIL
            : TileType.THRONE_CREST;
      const targetEnemyType =
        def.isBossSummon === 'GLURCH'
          ? EnemyType.BOSS_GLURCH
          : def.isBossSummon === 'GHORM'
            ? EnemyType.BOSS_GHORM
            : EnemyType.BOSS_MALUGAZ;
      const sigilName =
        def.isBossSummon === 'GLURCH'
          ? 'グラーチの魔法陣'
          : def.isBossSummon === 'GHORM'
            ? 'ゴームの紋章'
            : '王座の紋章';

      let sigilPos: { tx: number; ty: number } | null = null;
      if (dist <= 4.5 && clickedTile === targetSigilTile) {
        sigilPos = { tx, ty };
      } else {
        const ptx = Math.floor(this.player.x);
        const pty = Math.floor(this.player.y);
        for (let r = 0; r <= 4 && !sigilPos; r++) {
          for (let dy = -r; dy <= r && !sigilPos; dy++) {
            for (let dx = -r; dx <= r; dx++) {
              const sx = ptx + dx;
              const sy = pty + dy;
              if (this.getTile(sx, sy) === targetSigilTile) {
                sigilPos = { tx: sx, ty: sy };
                break;
              }
            }
          }
        }
      }

      if (!sigilPos) {
        sound.cantMine();
        this.addFloatingText(this.player.x, this.player.y - 0.8, `${sigilName}の近くで使用してください`, '#fbbf24');
        return;
      }

      if (this.enemies.some((e) => e.type === targetEnemyType)) {
        sound.cantMine();
        this.addFloatingText(this.player.x, this.player.y - 0.8, 'このボスはすでに出現しています', '#f87171');
        return;
      }

      const bossId =
        def.isBossSummon === 'GLURCH'
          ? 'boss_glurch'
          : def.isBossSummon === 'GHORM'
            ? 'boss_ghorm'
            : 'boss_malugaz';
      const { cx, cy } = this.getCoreCenter();
      const boss = createEnemyInstance(
        bossId,
        targetEnemyType,
        sigilPos.tx + 0.5,
        sigilPos.ty + 0.5,
        bossId,
        cx,
        cy
      );
      if (targetEnemyType === EnemyType.BOSS_GLURCH) {
        boss.homeX = sigilPos.tx + 0.5;
        boss.homeY = sigilPos.ty + 0.5;
        boss.isAggroed = true;
        boss.specialTimer = 0.55;
      } else if (targetEnemyType === EnemyType.BOSS_GHORM) {
        const ang = Math.atan2(sigilPos.ty - cy, sigilPos.tx - cx);
        boss.orbitAngle = ang;
        boss.headingAngle = ang + Math.PI * 0.5;
      } else if (targetEnemyType === EnemyType.BOSS_MALUGAZ) {
        boss.homeX = sigilPos.tx + 0.5;
        boss.homeY = sigilPos.ty + 0.5;
        this.malugazOutOfArenaTimer = 0;
      }
      this.enemies.push(boss);

      heldSlot.count -= 1;
      if (heldSlot.count <= 0) this.player.inventory[heldIdx] = null;
      sound.bossRoar();
      this.triggerShake(7.5, 0.35);
      this.addParticles(sigilPos.tx + 0.5, sigilPos.ty + 0.5, '#f97316', 22, 4.2);
      this.showBanner(`ボス召喚：${boss.name} が現れた！`, 4.0);
      this.emitHud();
      return;
    }

    if (dist > 3.2) {
      this.addFloatingText(tx + 0.5, ty, '遠すぎます', '#94a3b8');
      return;
    }

    // Roofing Gadget -> Toggle skylight opening overhead
    if (def.isRoofingGadget) {
      if (clickedTile === TileType.BEDROCK) {
        sound.cantMine();
        this.addFloatingText(tx + 0.5, ty, '岩盤には天窓を作れません', '#f87171');
        return;
      }
      const skyKey = `${tx},${ty}`;
      if (this.skylightsSet.has(skyKey)) {
        this.skylightsSet.delete(skyKey);
        this.addFloatingText(tx + 0.5, ty - 0.3, '天窓を閉鎖', '#94a3b8');
      } else {
        this.skylightsSet.add(skyKey);
        this.addFloatingText(tx + 0.5, ty - 0.3, '天窓を開放', '#bae6fd');
      }
      sound.place();
      this.addParticles(tx + 0.5, ty + 0.5, '#bae6fd', 8, 2.2);
      this.saveNow();
      return;
    }

    // Bomb placement
    if (def.bombDamage && def.bombRadius) {
      if (this.isSolid(tx, ty)) return;
      this.placedBombs.push({
        id: this.nextId('bomb'),
        x: tx + 0.5,
        y: ty + 0.5,
        fuse: 2.0,
        maxFuse: 2.0,
        radius: def.bombRadius,
        damage: def.bombDamage,
        miningPower: def.bombMiningPower ?? 2,
      });
      heldSlot.count -= 1;
      if (heldSlot.count <= 0) this.player.inventory[heldIdx] = null;
      sound.place();
      this.emitHud();
      return;
    }

    const heldDur = getSlotDurabilityState(heldSlot.itemId, heldSlot);
    if (
      heldDur?.isBroken &&
      (def.isBugNet ||
        def.isFishingRod ||
        def.isShovel ||
        def.isHoe ||
        def.isWateringCan ||
        def.isGardenTrowel ||
        def.isRoofingGadget)
    ) {
      sound.cantMine();
      this.addFloatingText(this.player.x, this.player.y - 0.8, '破損しているため使用できません', '#f87171');
      return;
    }

    // Bug Net -> Catch glow beetles or harvest glow plants cleanly
    if (def.isBugNet) {
      if (clickedTile === TileType.GLOW_PLANT) {
        this.breakTile(tx, ty, TileType.GLOW_PLANT);
        this.reduceInventorySlotDurability(heldIdx, 1);
        return;
      }
      const critterIdx = this.enemies.findIndex(
        (e) =>
          e.type === EnemyType.GLOW_BEETLE &&
          Math.hypot(e.x - this.mouseWorldX, e.y - this.mouseWorldY) <= 1.6
      );
      if (critterIdx >= 0) {
        const critter = this.enemies[critterIdx];
        this.enemies.splice(critterIdx, 1);
        sound.pickup();
        this.addParticles(critter.x, critter.y, '#22d3ee', 10, 2.5);
        this.addFloatingText(critter.x, critter.y - 0.5, '発光カブトムシを捕獲!', '#22d3ee');
        const rem = this.addPickedItemToInventoryOrPouch('glow_tulip', 1);
        if (rem > 0) this.spawnDrop(critter.x, critter.y, 'glow_tulip', rem);
        const remSeed = this.addPickedItemToInventoryOrPouch('glow_tulip_seed', 1);
        if (remSeed > 0) this.spawnDrop(critter.x, critter.y, 'glow_tulip_seed', remSeed);
        this.reduceInventorySlotDurability(heldIdx, 1);
        this.emitHud();
      }
      return;
    }

    // Bucket -> Scoop or Place Water
    if (def.isBucket === 'EMPTY') {
      if (clickedTile === TileType.WATER) {
        this.setTile(tx, ty, TileType.DIRT_FLOOR);
        this.setBaseFloor(tx, ty, TileType.DIRT_FLOOR);
        heldSlot.itemId = 'water_bucket';
        sound.pickup();
        this.addParticles(tx + 0.5, ty + 0.5, '#38bdf8', 8, 2.2);
        this.emitHud();
      }
      return;
    }
    if (def.isBucket === 'WATER') {
      const ptx = Math.floor(this.player.x);
      const pty = Math.floor(this.player.y);
      const nearCore = this.isNearCore(tx, ty, 4);
      const canFill =
        (clickedTile === TileType.DIRT_FLOOR ||
          clickedTile === TileType.STONE_FLOOR ||
          clickedTile === TileType.RUIN_FLOOR ||
          clickedTile === TileType.ABYSS_FLOOR ||
          clickedTile === TileType.SAND_FLOOR ||
          clickedTile === TileType.JUNGLE_FLOOR ||
          clickedTile === TileType.CRYSTAL_FLOOR) &&
        (tx !== ptx || ty !== pty) &&
        !nearCore;
      if (canFill) {
        this.setTile(tx, ty, TileType.WATER);
        this.setBaseFloor(tx, ty, TileType.WATER);
        heldSlot.itemId = 'bucket';
        sound.place();
        this.addParticles(tx + 0.5, ty + 0.5, '#38bdf8', 10, 2.4);
        this.emitHud();
      }
      return;
    }

    // Fishing Rod -> Catch biome fish from Water tiles (with Lure & high-tier fish support)
    if (def.isFishingRod) {
      if (clickedTile !== TileType.WATER) {
        this.addFloatingText(tx + 0.5, ty, '水辺を狙ってください', '#38bdf8');
        return;
      }
      const skills = this.ensureSkills();
      let lureBonus = 0;
      if (this.countItem('sweet_lure') > 0) lureBonus = 45;
      else if (this.countItem('sticky_lure') > 0) lureBonus = 35;
      else if (this.countItem('spicy_lure') > 0) lureBonus = 30;
      else if (this.countItem('glowing_lure') > 0) lureBonus = 25;

      const totalPower = (def.fishingPower ?? 0) + (skills.fishing.level - 1) + lureBonus;
      const biome = this.getBiomeAtTile(tx, ty);
      let pool: ItemId[] = ['orange_cave_guppy', 'blue_cave_guppy', 'rock_jaw', 'jewel_crab'];
      if (totalPower >= 240 && Math.random() < 0.35) {
        pool = ['elder_dragonfish', 'tornis_kingfish', 'mold_shark', 'starlight_nautilus', 'emerald_ribbon_eel'];
      } else if (totalPower >= 160 && Math.random() < 0.45) {
        pool = ['mold_shark', 'starlight_nautilus', 'emerald_ribbon_eel', 'vampire_eel', 'devil_worm'];
      } else if (biome === BiomeType.SUNKEN_SEA) {
        if (totalPower < 130) {
          sound.cantMine();
          this.addFloatingText(tx + 0.5, ty, '釣り力が足りません（要 130）', '#f87171');
          return;
        }
        pool = ['starlight_nautilus', 'emerald_ribbon_eel', 'elder_dragonfish', 'tornis_kingfish', 'mold_shark', 'rock_jaw'];
      } else if (biome === BiomeType.STONE_RUINS || biome === BiomeType.CRYSTAL_ABYSS) {
        if (totalPower < 100) {
          sound.cantMine();
          this.addFloatingText(tx + 0.5, ty, '釣り力が足りません（要 100）', '#f87171');
          return;
        }
        pool = ['devil_worm', 'vampire_eel', 'jewel_crab', 'rock_jaw'];
      } else if (biome === BiomeType.CLAY_CAVERN) {
        if (totalPower < 60) {
          sound.cantMine();
          this.addFloatingText(tx + 0.5, ty, '釣り力が足りません（要 60）', '#f87171');
          return;
        }
        pool = ['yellow_blister_head', 'green_blister_head', 'devil_worm', 'jewel_crab'];
      }
      const caughtId = pool[Math.floor(Math.random() * pool.length)];
      const rem = this.addPickedItemToInventoryOrPouch(caughtId, 1);
      if (rem > 0) this.spawnDrop(this.player.x, this.player.y, caughtId, rem);
      this.addSkillExp('fishing', 6);
      sound.pickup();
      this.addParticles(tx + 0.5, ty + 0.5, '#38bdf8', 10, 2.6);
      this.addFloatingText(tx + 0.5, ty - 0.3, `釣り上げた！ ${ITEMS[caughtId].name}`, '#38bdf8');
      this.reduceInventorySlotDurability(heldIdx, 1);
      this.emitHud();
      return;
    }

    // Lure tooltip cue
    if (def.isLure) {
      this.addFloatingText(this.player.x, this.player.y - 0.7, '所持して釣りをすると釣り力と希少魚率が上昇', '#38bdf8');
      return;
    }

    // Musical Instruments
    if (def.isInstrument) {
      sound.levelUp();
      this.addParticles(this.player.x, this.player.y - 0.4, '#facc15', 8, 2.2);
      this.addFloatingText(this.player.x, this.player.y - 0.9, `♪ ${def.name} ♪`, '#fde047');
      return;
    }

    // Paintbrushes
    if (def.paintColor) {
      if (clickedTile === TileType.PAINTABLE_FLOOR || clickedTile === TileType.PAINTABLE_WALL) {
        sound.place();
        this.addParticles(tx + 0.5, ty + 0.5, def.paintColor, 10, 2.4);
        this.addFloatingText(tx + 0.5, ty - 0.3, '塗装した！', def.paintColor);
      } else {
        this.addFloatingText(tx + 0.5, ty, '塗装可能な床・壁に使えます', '#94a3b8');
      }
      return;
    }

    // Shovel -> Dig digging spot, placed floor/bridge, or dig dirt floor into water pit
    if (def.isShovel) {
      if (clickedTile === TileType.DIG_SPOT) {
        this.breakTile(tx, ty, TileType.DIG_SPOT);
        this.reduceInventorySlotDurability(heldIdx, 1);
        this.emitHud();
        return;
      }
      if (
        clickedTile === TileType.WOOD_BRIDGE ||
        clickedTile === TileType.STONE_BRIDGE ||
        clickedTile === TileType.SCARLET_BRIDGE ||
        clickedTile === TileType.CORAL_BRIDGE ||
        clickedTile === TileType.GALAXITE_BRIDGE ||
        clickedTile === TileType.GLEAM_BRIDGE ||
        clickedTile === TileType.GLASS_FLOOR ||
        clickedTile === TileType.GLASS_BRIDGE ||
        clickedTile === TileType.WOOD_FLOOR ||
        clickedTile === TileType.GOLD_FLOOR ||
        clickedTile === TileType.PAINTABLE_FLOOR ||
        clickedTile === TileType.FREE_FLOORING ||
        clickedTile === TileType.SCARLET_FLOOR ||
        clickedTile === TileType.CORAL_FLOOR ||
        clickedTile === TileType.GALAXITE_FLOOR ||
        clickedTile === TileType.GLEAM_FLOOR ||
        clickedTile === TileType.WOVEN_STRAW_FLOOR ||
        clickedTile === TileType.LIT_FLOOR ||
        clickedTile === TileType.SAND_FLOOR ||
        clickedTile === TileType.JUNGLE_FLOOR ||
        clickedTile === TileType.SEA_FLOOR ||
        clickedTile === TileType.CRYSTAL_FLOOR ||
        clickedTile === TileType.STONE_FLOOR ||
        clickedTile === TileType.RAIL
      ) {
        this.breakTile(tx, ty, clickedTile);
        this.reduceInventorySlotDurability(heldIdx, 1);
        return;
      }
      if (clickedTile === TileType.TILLED_SOIL) {
        this.setTile(tx, ty, TileType.DIRT_FLOOR);
        sound.place();
        this.addParticles(tx + 0.5, ty + 0.5, '#78350f', 6, 1.8);
        this.reduceInventorySlotDurability(heldIdx, 1);
        return;
      }
      if (clickedTile === TileType.MEADOW_FLOOR) {
        this.setTile(tx, ty, TileType.DIRT_FLOOR);
        this.setBaseFloor(tx, ty, TileType.DIRT_FLOOR);
        this.spawnDrop(tx + 0.5, ty + 0.5, 'meadow_block', 1);
        sound.mineBreak();
        this.addParticles(tx + 0.5, ty + 0.5, '#84cc16', 6, 1.8);
        this.reduceInventorySlotDurability(heldIdx, 1);
        this.emitHud();
        return;
      }
      if (clickedTile === TileType.DIRT_FLOOR) {
        const ptx = Math.floor(this.player.x);
        const pty = Math.floor(this.player.y);
        const nearCore = this.isNearCore(tx, ty, 4);
        if ((tx !== ptx || ty !== pty) && !nearCore) {
          this.setTile(tx, ty, TileType.WATER);
          this.setBaseFloor(tx, ty, TileType.WATER);
          this.spawnDrop(tx + 0.5, ty + 0.5, 'dirt', 1);
          sound.mineBreak();
          this.addParticles(tx + 0.5, ty + 0.5, '#78350f', 6, 1.8);
          this.reduceInventorySlotDurability(heldIdx, 1);
          this.emitHud();
        }
      }
      return;
    }

    // Hoe -> Till dirt floor
    if (def.isHoe) {
      if (
        clickedTile === TileType.DIRT_FLOOR ||
        clickedTile === TileType.MEADOW_FLOOR ||
        clickedTile === TileType.STONE_FLOOR ||
        clickedTile === TileType.SAND_FLOOR ||
        clickedTile === TileType.JUNGLE_FLOOR ||
        clickedTile === TileType.SEA_FLOOR ||
        clickedTile === TileType.CRYSTAL_FLOOR
      ) {
        this.setTile(tx, ty, TileType.TILLED_SOIL);
        sound.place();
        this.addParticles(tx + 0.5, ty + 0.5, '#78350f', 6, 1.8);
        this.reduceInventorySlotDurability(heldIdx, 1);
      }
      return;
    }

    // Watering Can -> Accelerate planted crop growth & extinguish floor fire (1x1 or 2x2)
    if (def.isWateringCan) {
      const range = def.waterRange ?? 1;
      let wateredAny = false;
      for (let dy = 0; dy < range; dy++) {
        for (let dx = 0; dx < range; dx++) {
          const wx = tx + dx;
          const wy = ty + dy;
          if (this.getTile(wx, wy) === TileType.FLOOR_FIRE) {
            this.setTile(wx, wy, this.getBaseFloor(wx, wy));
            if (this.world.floorFires) {
              delete this.world.floorFires[`${wx},${wy}`];
            }
            this.addParticles(wx + 0.5, wy + 0.5, '#bae6fd', 6, 2.0);
            wateredAny = true;
          }
          const cropKey = `${wx},${wy}`;
          const crop = this.world.crops[cropKey];
          if (crop && crop.stage < 2) {
            crop.progress = Math.min(1, crop.progress + 0.35);
            crop.stage = crop.progress >= 1 ? 2 : crop.progress >= 0.45 ? 1 : 0;
            this.addParticles(wx + 0.5, wy + 0.5, '#38bdf8', 6, 2.0);
            wateredAny = true;
          }
        }
      }
      if (wateredAny || range >= 2) {
        sound.place();
        if (!wateredAny) this.addParticles(tx + 0.5, ty + 0.5, '#38bdf8', 5, 1.8);
        this.reduceInventorySlotDurability(heldIdx, 1);
      }
      return;
    }

    // Garden Trowel -> Batch-plant seeds from inventory/pouches onto TILLED_SOIL (5x5)
    if (def.isGardenTrowel) {
      const range = def.plantRange ?? 5;
      const radius = Math.floor(range / 2);

      const findSeedSlot = ():
        | { kind: 'inv'; idx: number; seedId: ItemId; cropType: CropType }
        | { kind: 'pouch'; pouchIdx: number; slotIdx: number; seedId: ItemId; cropType: CropType }
        | null => {
        for (let i = 0; i < this.player.inventory.length; i++) {
          const sl = this.player.inventory[i];
          if (!sl || sl.count <= 0) continue;
          const sDef = ITEMS[sl.itemId];
          if (sDef?.plantsCrop) {
            return { kind: 'inv', idx: i, seedId: sl.itemId, cropType: sDef.plantsCrop };
          }
        }
        for (let p = 0; p < this.player.pouchInventories.length; p++) {
          const pSlots = this.player.pouchInventories[p];
          if (!pSlots) continue;
          for (let j = 0; j < pSlots.length; j++) {
            const sl = pSlots[j];
            if (!sl || sl.count <= 0) continue;
            const sDef = ITEMS[sl.itemId];
            if (sDef?.plantsCrop) {
              return { kind: 'pouch', pouchIdx: p, slotIdx: j, seedId: sl.itemId, cropType: sDef.plantsCrop };
            }
          }
        }
        return null;
      };

      if (!findSeedSlot()) {
        this.addFloatingText(tx + 0.5, ty, '植える種がありません', '#fbbf24');
        return;
      }

      let plantedCount = 0;
      for (let dy = -radius; dy <= radius; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          const wx = tx + dx;
          const wy = ty + dy;
          if (!this.isInWorldBounds(wx, wy)) continue;
          if (this.getTile(wx, wy) !== TileType.TILLED_SOIL) continue;
          const cropKey = `${wx},${wy}`;
          if (this.world.crops[cropKey]) continue;
          const nextSeed = findSeedSlot();
          if (!nextSeed) break;

          this.world.crops[cropKey] = {
            tx: wx,
            ty: wy,
            type: nextSeed.cropType,
            progress: 0,
            stage: 0,
          };
          if (nextSeed.kind === 'inv') {
            const s = this.player.inventory[nextSeed.idx]!;
            s.count -= 1;
            if (s.count <= 0) this.player.inventory[nextSeed.idx] = null;
          } else {
            const s = this.player.pouchInventories[nextSeed.pouchIdx][nextSeed.slotIdx]!;
            s.count -= 1;
            if (s.count <= 0) this.player.pouchInventories[nextSeed.pouchIdx][nextSeed.slotIdx] = null;
          }
          this.addParticles(wx + 0.5, wy + 0.5, '#4ade80', 4, 1.6);
          plantedCount++;
        }
      }

      if (plantedCount > 0) {
        sound.place();
        this.reduceInventorySlotDurability(heldIdx, 1);
        this.emitHud();
      } else {
        this.addFloatingText(tx + 0.5, ty, '耕した土に植えてください', '#fbbf24');
      }
      return;
    }

    // Seed -> Plant on TILLED_SOIL
    if (def.plantsCrop) {
      const cropKey = `${tx},${ty}`;
      if (clickedTile === TileType.TILLED_SOIL && !this.world.crops[cropKey]) {
        this.world.crops[cropKey] = {
          tx,
          ty,
          type: def.plantsCrop,
          progress: 0,
          stage: 0,
        };
        heldSlot.count -= 1;
        if (heldSlot.count <= 0) this.player.inventory[heldIdx] = null;
        sound.place();
        this.emitHud();
      } else {
        this.addFloatingText(tx + 0.5, ty, '耕した土に植えてください', '#fbbf24');
      }
      return;
    }

    // Placeable tile / furniture / wall / floor / bridge / door / fence / trap
    if (def.placesTile !== undefined) {
      const target = def.placesTile;
      const spec = TILE_SPECS[target];
      const isBridge =
        target === TileType.WOOD_BRIDGE ||
        target === TileType.STONE_BRIDGE ||
        target === TileType.SCARLET_BRIDGE ||
        target === TileType.CORAL_BRIDGE ||
        target === TileType.GALAXITE_BRIDGE ||
        target === TileType.GLEAM_BRIDGE ||
        target === TileType.GLASS_BRIDGE;
      const isTargetFloor =
        target === TileType.WOOD_FLOOR ||
        target === TileType.STONE_FLOOR ||
        target === TileType.GOLD_FLOOR ||
        target === TileType.RUIN_FLOOR ||
        target === TileType.PAINTABLE_FLOOR ||
        target === TileType.FREE_FLOORING ||
        target === TileType.SCARLET_FLOOR ||
        target === TileType.CORAL_FLOOR ||
        target === TileType.GALAXITE_FLOOR ||
        target === TileType.GLEAM_FLOOR ||
        target === TileType.GLASS_FLOOR ||
        target === TileType.WOVEN_STRAW_FLOOR ||
        target === TileType.LIT_FLOOR ||
        target === TileType.SAND_FLOOR ||
        target === TileType.JUNGLE_FLOOR ||
        target === TileType.SEA_FLOOR ||
        target === TileType.CRYSTAL_FLOOR;

      if (this.isDebugChestAt(tx, ty)) {
        return;
      }

      // Prevent placing solid walls on top of player
      if (spec.isWall) {
        const ptx = Math.floor(this.player.x);
        const pty = Math.floor(this.player.y);
        if (tx === ptx && ty === pty) return;
      }

      const isBridgeTile =
        clickedTile === TileType.WOOD_BRIDGE ||
        clickedTile === TileType.STONE_BRIDGE ||
        clickedTile === TileType.SCARLET_BRIDGE ||
        clickedTile === TileType.CORAL_BRIDGE ||
        clickedTile === TileType.GALAXITE_BRIDGE ||
        clickedTile === TileType.GLEAM_BRIDGE ||
        clickedTile === TileType.GLASS_BRIDGE;

      if (!isBridge && !isTargetFloor && isBridgeTile) {
        this.addFloatingText(tx + 0.5, ty, '橋の上には設置できません', '#fbbf24');
        return;
      }

      const validCurrentFloor =
        clickedTile === TileType.DIRT_FLOOR ||
        clickedTile === TileType.MEADOW_FLOOR ||
        clickedTile === TileType.STONE_FLOOR ||
        clickedTile === TileType.RUIN_FLOOR ||
        clickedTile === TileType.ABYSS_FLOOR ||
        clickedTile === TileType.SAND_FLOOR ||
        clickedTile === TileType.JUNGLE_FLOOR ||
        clickedTile === TileType.SEA_FLOOR ||
        clickedTile === TileType.CRYSTAL_FLOOR ||
        clickedTile === TileType.WOOD_FLOOR ||
        clickedTile === TileType.GOLD_FLOOR ||
        clickedTile === TileType.PAINTABLE_FLOOR ||
        clickedTile === TileType.FREE_FLOORING ||
        clickedTile === TileType.SCARLET_FLOOR ||
        clickedTile === TileType.CORAL_FLOOR ||
        clickedTile === TileType.GALAXITE_FLOOR ||
        clickedTile === TileType.GLEAM_FLOOR ||
        clickedTile === TileType.GLASS_FLOOR ||
        clickedTile === TileType.WOVEN_STRAW_FLOOR ||
        clickedTile === TileType.LIT_FLOOR ||
        (isBridge &&
          (clickedTile === TileType.WATER ||
            (target !== TileType.WOOD_BRIDGE && clickedTile === TileType.LAVA)));

      if (!validCurrentFloor) return;

      if (isTargetFloor) {
        // Placing floor
        this.setTile(tx, ty, target);
        this.setBaseFloor(tx, ty, target);
        this.placedTilesSet.add(`${tx},${ty}`);
      } else {
        this.setTile(tx, ty, target);
        this.placedTilesSet.add(`${tx},${ty}`);
        if (this.isChestTile(target)) {
          const cKey = `${tx},${ty}`;
          this.world.chests[cKey] = { key: cKey, slots: Array(18).fill(null) };
        }
        const findNpcSpot = (): { x: number; y: number } => {
          const dirs: Array<[number, number]> = [
            [0, 1],
            [1, 0],
            [-1, 0],
            [0, -1],
            [1, 1],
            [-1, 1],
          ];
          for (const [dx, dy] of dirs) {
            const nx = tx + dx;
            const ny = ty + dy;
            if (!this.isSolid(nx, ny)) {
              return { x: nx + 0.5, y: ny + 0.5 };
            }
          }
          return { x: tx + 0.5, y: ty + 1.1 };
        };
        if (target === TileType.SLIME_OIL_TILE) {
          this.world.beardedMerchantPos = findNpcSpot();
          this.showBanner('スライム油を設置！ ヒゲ商人が近くにやってきた！', 3.5);
        } else if (target === TileType.MYSTERIOUS_IDOL_TILE) {
          this.world.cloakedMerchantUnlocked = true;
          this.world.cloakedMerchantPos = findNpcSpot();
          this.showBanner('謎の偶像を設置！ 覆面の商人が拠点にやってきた！', 4.0);
        }
        const placedFurnaceStation = getFurnaceStationForTile(target);
        if (placedFurnaceStation) {
          const fKey = `${tx},${ty}`;
          this.getFurnaceMap()[fKey] = {
            key: fKey,
            station: placedFurnaceStation,
            input: null,
            output: null,
            progress: 0,
          };
        }
        const placedStation = this.getStationForTile(target);
        if (placedStation && WORKBENCH_TIERS.includes(placedStation)) {
          this.syncPlacedWorkbenches();
        }
      }

      heldSlot.count -= 1;
      if (heldSlot.count <= 0) this.player.inventory[heldIdx] = null;
      sound.place();
      this.emitHud();
    }
  }

  private updateCrops(dt: number) {
    const skills = this.ensureSkills();
    const gardenLv = skills.gardening.level;
    const baseGrowthSpeed = 1 + (gardenLv - 1) * 0.003;
    const keys = Object.keys(this.world.crops);
    for (const k of keys) {
      const crop = this.world.crops[k];
      if (crop.stage >= 2) continue;
      let hasSprinkler = false;
      for (let sy = -2; sy <= 2 && !hasSprinkler; sy++) {
        for (let sx = -2; sx <= 2; sx++) {
          if (this.getTile(crop.tx + sx, crop.ty + sy) === TileType.SPRINKLER) {
            hasSprinkler = true;
            break;
          }
        }
      }
      const growthSpeed = baseGrowthSpeed * (hasSprinkler ? 1.8 : 1.0);
      crop.progress += (dt / 32) * growthSpeed;
      if (crop.progress >= 1) {
        crop.progress = 1;
        crop.stage = 2;
      } else if (crop.progress >= 0.45) {
        crop.stage = 1;
      }
    }
  }

  private updatePlacedStructures(dt: number) {
    // Decrement turret cooldowns
    for (const [k, cd] of this.turretCooldownMap.entries()) {
      if (cd - dt <= 0) this.turretCooldownMap.delete(k);
      else this.turretCooldownMap.set(k, cd - dt);
    }

    const ptx = Math.floor(this.player.x);
    const pty = Math.floor(this.player.y);
    const bounds = this.dynamicWorldBounds ? null : this.getWorldBounds();
    const minX = bounds ? Math.max(bounds.minTx, ptx - 14) : ptx - 14;
    const maxX = bounds ? Math.min(bounds.maxTx, ptx + 14) : ptx + 14;
    const minY = bounds ? Math.max(bounds.minTy, pty - 14) : pty - 14;
    const maxY = bounds ? Math.min(bounds.maxTy, pty + 14) : pty + 14;

    for (let ty = minY; ty <= maxY; ty++) {
      for (let tx = minX; tx <= maxX; tx++) {
        const tile = this.getTile(tx, ty);
        if (tile === TileType.GALAXITE_TURRET) {
          const key = `${tx},${ty}`;
          if ((this.turretCooldownMap.get(key) ?? 0) > 0) continue;
          const cx = tx + 0.5;
          const cy = ty + 0.5;
          let bestEnemy: EnemyEntity | null = null;
          let bestDist = 8.5;
          for (const e of this.enemies) {
            if (e.isPassive || e.hp <= 0) continue;
            const d = Math.hypot(e.x - cx, e.y - cy);
            if (d < bestDist) {
              bestDist = d;
              bestEnemy = e;
            }
          }
          if (bestEnemy) {
            this.turretCooldownMap.set(key, 1.15);
            const ang = Math.atan2(bestEnemy.y - cy, bestEnemy.x - cx);
            this.projectiles.push({
              id: this.nextId('proj'),
              fromPlayer: true,
              x: cx,
              y: cy,
              vx: Math.cos(ang) * 11,
              vy: Math.sin(ang) * 11,
              damage: 28,
              radius: 0.22,
              life: 1.0,
              color: '#e879f9',
            });
            this.addParticles(cx, cy, '#e879f9', 3, 2.0);
          }
        } else if (tile === TileType.ITEM_COLLECTOR) {
          const cx = tx + 0.5;
          const cy = ty + 0.5;
          for (const d of this.drops) {
            if (d.pickupDelay > 0) continue;
            const dist = Math.hypot(cx - d.x, cy - d.y);
            if (dist > 0.35 && dist < 4.5) {
              const pull = 4.0 * dt;
              d.x += ((cx - d.x) / dist) * pull;
              d.y += ((cy - d.y) / dist) * pull;
            }
          }
        }
      }
    }

    // Pressure plate edge-triggered neighbor door/gate toggle
    const underTile = this.getTile(ptx, pty);
    if (underTile === TileType.PRESSURE_PLATE) {
      const key = `${ptx},${pty}`;
      if (this.lastPressurePlateKey !== key) {
        this.lastPressurePlateKey = key;
        let toggled = false;
        const dirs = [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ];
        for (const [dx, dy] of dirs) {
          const ntx = ptx + dx;
          const nty = pty + dy;
          const nt = this.getTile(ntx, nty);
          const nextTile = TILE_SPECS[nt]?.togglesToTile;
          if (nextTile !== undefined) {
            this.setTile(ntx, nty, nextTile);
            toggled = true;
          }
        }
        if (toggled) {
          sound.place();
        }
      }
    } else {
      this.lastPressurePlateKey = null;
    }
  }

  private damageEnemy(enemy: EnemyEntity, rawDamage: number, knockAngle: number, isCrit = false) {
    if (enemy.type === EnemyType.BOSS_MALUGAZ) {
      const mFallback = this.getMalugazThroneFallback();
      const hx = enemy.homeX ?? mFallback.tx + 0.5;
      const hy = enemy.homeY ?? mFallback.ty + 0.5;
      if (
        Math.abs(this.player.x - hx) > MALUGAZ_THRONE_HALF + 0.5 ||
        Math.abs(this.player.y - hy) > MALUGAZ_THRONE_HALF + 0.5
      ) {
        this.addFloatingText(enemy.x, enemy.y - enemy.radius, '王座の間の中でのみ有効', '#94a3b8');
        return;
      }
    }

    const skills = this.ensureSkills();
    const garden2r = getTalentRank(skills, 'gardening', 'garden_2r');
    const garden3r = getTalentRank(skills, 'gardening', 'garden_3r');
    const melee2l = getTalentRank(skills, 'melee', 'melee_2l');

    let finalDmg = rawDamage;
    if (garden3r > 0 && (this.enemyPoisonMap.get(enemy.id) ?? 0) > 0) {
      finalDmg = Math.round(finalDmg * (1 + garden3r * 0.05));
    }
    if (garden2r > 0 && Math.random() < garden2r * 0.03) {
      this.enemyPoisonMap.set(enemy.id, 4.0);
    }

    enemy.hp -= finalDmg;
    enemy.hitFlash = 0.14;
    if (enemy.type === EnemyType.BOSS_GLURCH) {
      enemy.isAggroed = true;
    }
    if (enemy.isPassive) {
      enemy.patrolAngle = knockAngle;
      enemy.patrolTimer = 2.5;
    }
    if (enemy.type !== EnemyType.BOSS_GHORM && enemy.type !== EnemyType.BOSS_GLURCH) {
      const kb = (enemy.isBoss ? 0.12 : 0.42) * (1 + melee2l * 0.12);
      const nx = enemy.x + Math.cos(knockAngle) * kb;
      const ny = enemy.y + Math.sin(knockAngle) * kb;
      if (!this.collidesCircleWithWorld(nx, ny, enemy.radius)) {
        enemy.x = nx;
        enemy.y = ny;
      }
    }

    this.addFloatingText(
      enemy.x,
      enemy.y - enemy.radius,
      isCrit ? `CRIT -${finalDmg}!` : `-${finalDmg}`,
      isCrit ? '#facc15' : '#ffffff'
    );
    this.addParticles(enemy.x, enemy.y, enemy.isBoss || isCrit ? '#facc15' : '#ef4444', 6, 3.0);

    // Core Keeper Wiki: Pet gains EXP when player deals damage to enemies
    if (this.player.equipment.pet && !enemy.isPassive) {
      this.addPetExp(enemy.isBoss ? 5 : 2);
    }

    if (enemy.hp <= 0) {
      if (enemy.type === EnemyType.BOSS_MALUGAZ && enemy.phase !== 2) {
        enemy.phase = 2;
        enemy.hp = enemy.maxHp;
        enemy.speed = 4.2;
        enemy.aiState = 'WINDUP';
        enemy.stateTimer = 0.9;
        enemy.specialTimer = 1.2;
        sound.bossRoar();
        this.triggerShake(7.5, 0.35);
        this.addParticles(enemy.x, enemy.y, '#f97316', 24, 4.5);
        this.showBanner('頽廃の王マルガズ 第2形態：炎の狂乱！', 4.0);
        return;
      }
      this.onEnemyKilled(enemy);
    }
  }

  private onEnemyKilled(enemy: EnemyEntity) {
    if (!this.enemies.some((e) => e.id === enemy.id)) return;
    this.enemies = this.enemies.filter((e) => e.id !== enemy.id);
    this.enemyPoisonMap.delete(enemy.id);
    this.enemySlowMap.delete(enemy.id);
    this.enemyStunMap.delete(enemy.id);
    this.enemyBurnMap.delete(enemy.id);
    sound.mineBreak();
    this.addParticles(enemy.x, enemy.y, '#facc15', enemy.isBoss ? 24 : 12, 4.0);

    if (enemy.type === EnemyType.SLIME) {
      this.spawnDrop(enemy.x, enemy.y, 'slime_gel', 1 + (Math.random() < 0.5 ? 1 : 0));
      if (Math.random() < 0.35) this.spawnDrop(enemy.x, enemy.y, 'copper_ore', 1);
      if (Math.random() < 0.22) this.spawnDrop(enemy.x, enemy.y, 'heart_berry_seed', 1);
      if (Math.random() < 0.65) this.spawnDrop(enemy.x, enemy.y, 'ancient_coin', 3 + Math.floor(Math.random() * 4));
      this.addSkillExp('vitality', 5);
    } else if (enemy.type === EnemyType.GLOW_BEETLE) {
      this.spawnDrop(enemy.x, enemy.y, 'glow_tulip', 1);
      if (Math.random() < 0.5) this.spawnDrop(enemy.x, enemy.y, 'slime_gel', 1);
      if (Math.random() < 0.4) this.spawnDrop(enemy.x, enemy.y, 'mushroom', 1);
      this.addSkillExp('vitality', 3);
    } else if (enemy.type === EnemyType.SPORE_ARCHER) {
      this.spawnDrop(enemy.x, enemy.y, 'wood', 2);
      this.spawnDrop(enemy.x, enemy.y, 'fiber', 1);
      if (Math.random() < 0.35) this.spawnDrop(enemy.x, enemy.y, 'tin_ore', 1);
      if (Math.random() < 0.35) this.spawnDrop(enemy.x, enemy.y, 'iron_ore', 1);
      if (Math.random() < 0.25) {
        this.spawnDrop(
          enemy.x,
          enemy.y,
          Math.random() < 0.5 ? 'glow_tulip_seed' : 'bomb_pepper_seed',
          1
        );
      }
      if (Math.random() < 0.12) this.spawnDrop(enemy.x, enemy.y, 'wood_bow', 1);
      this.spawnDrop(enemy.x, enemy.y, 'ancient_coin', 5 + Math.floor(Math.random() * 5));
      this.addSkillExp('vitality', 8);
    } else if (enemy.type === EnemyType.STONE_GOLEM) {
      this.spawnDrop(enemy.x, enemy.y, 'stone', 3);
      this.spawnDrop(enemy.x, enemy.y, 'iron_ore', 2);
      if (Math.random() < 0.35) this.spawnDrop(enemy.x, enemy.y, 'tin_ore', 2);
      if (Math.random() < 0.3) this.spawnDrop(enemy.x, enemy.y, 'mushroom', 1);
      this.spawnDrop(enemy.x, enemy.y, 'ancient_coin', 8 + Math.floor(Math.random() * 7));
      this.addSkillExp('vitality', 12);
    } else if (enemy.type === EnemyType.CAVELING) {
      if (Math.random() < 0.45) this.spawnDrop(enemy.x, enemy.y, 'crystal_skull_shard', 1);
      if (Math.random() < 0.5) this.spawnDrop(enemy.x, enemy.y, 'iron_ore', 1 + (Math.random() < 0.4 ? 1 : 0));
      if (Math.random() < 0.35) this.spawnDrop(enemy.x, enemy.y, 'gold_ore', 1);
      if (Math.random() < 0.5) this.spawnDrop(enemy.x, enemy.y, 'fiber', 1);
      this.spawnDrop(enemy.x, enemy.y, 'ancient_coin', 10 + Math.floor(Math.random() * 9));
      this.addSkillExp('vitality', 14);
    } else if (enemy.type === EnemyType.CRYSTAL_SENTINEL) {
      this.spawnDrop(enemy.x, enemy.y, 'gold_ore', 2);
      this.spawnDrop(enemy.x, enemy.y, 'gem', 1);
      this.spawnDrop(enemy.x, enemy.y, 'ancient_coin', 14 + Math.floor(Math.random() * 9));
      this.addSkillExp('vitality', 18);
    } else if (enemy.type === EnemyType.BOSS_GLURCH) {
      if (!this.world.defeatedBosses.includes('boss_glurch')) {
        this.world.defeatedBosses.push('boss_glurch');
      }
      const cPos = this.findBossChestTile(enemy.x, enemy.y);
      this.populateBossChest(TileType.GLURCH_CHEST, cPos.tx, cPos.ty);
      this.addSkillExp('vitality', 65);
      this.triggerShake(7, 0.35);
      this.showBanner('撃破：奇怪生命体グラーチ！ グラーチの宝箱が出現した！', 5.0);
      this.saveNow();
    } else if (enemy.type === EnemyType.BOSS_GHORM) {
      if (!this.world.defeatedBosses.includes('boss_ghorm')) {
        this.world.defeatedBosses.push('boss_ghorm');
      }
      const cPos = this.findBossChestTile(enemy.x, enemy.y);
      this.populateBossChest(TileType.GHORM_CHEST, cPos.tx, cPos.ty);
      this.addSkillExp('vitality', 95);
      this.triggerShake(8.5, 0.4);
      this.showBanner('撃破：大喰らいのゴーム！ ゴームの宝箱が出現した！', 5.0);
      this.saveNow();
    } else if (enemy.type === EnemyType.BOSS_MALUGAZ) {
      if (!this.world.defeatedBosses.includes('boss_malugaz')) {
        this.world.defeatedBosses.push('boss_malugaz');
      }
      this.clearThroneFloorFires();
      const cPos = this.findBossChestTile(enemy.x, enemy.y);
      this.populateBossChest(TileType.MALUGAZ_CHEST, cPos.tx, cPos.ty);
      this.addSkillExp('vitality', 120);
      this.triggerShake(9.5, 0.45);
      this.showBanner('撃破：頽廃の王マルガズ！ マルガズの宝箱が出現した！', 5.0);
      this.saveNow();
    }
  }

  private canGlurchDestroyTile(tx: number, ty: number, tile: TileType): boolean {
    if (!this.isTileInGeneratedChunk(tx, ty)) {
      return false;
    }
    if (
      tile === TileType.BEDROCK ||
      tile === TileType.GREAT_WALL ||
      tile === TileType.THRONE_WALL ||
      tile === TileType.CORE_ALTAR ||
      tile === TileType.GLURCH_STATUE ||
      tile === TileType.GHORM_STATUE ||
      tile === TileType.MALUGAZ_STATUE ||
      tile === TileType.GLURCH_SIGIL ||
      tile === TileType.GHORM_SIGIL ||
      tile === TileType.THRONE_CREST ||
      tile === TileType.PORTAL ||
      tile === TileType.WAYPOINT ||
      tile === TileType.HYDRA_ALTAR ||
      tile === TileType.BED ||
      tile === TileType.PET_BED ||
      this.isChestTile(tile) ||
      this.getStationForTile(tile) !== null
    ) {
      return false;
    }
    const spec = TILE_SPECS[tile];
    return Boolean(spec && spec.isWall && spec.hardness < 99);
  }

  private destroyWallsAroundGlurch(cx: number, cy: number, radius = 3.5) {
    const bounds = this.dynamicWorldBounds ? null : this.getWorldBounds();
    const minTx = bounds ? Math.max(bounds.minTx, Math.floor(cx - radius)) : Math.floor(cx - radius);
    const maxTx = bounds ? Math.min(bounds.maxTx, Math.ceil(cx + radius)) : Math.ceil(cx + radius);
    const minTy = bounds ? Math.max(bounds.minTy, Math.floor(cy - radius)) : Math.floor(cy - radius);
    const maxTy = bounds ? Math.min(bounds.maxTy, Math.ceil(cy + radius)) : Math.ceil(cy + radius);
    for (let ty = minTy; ty <= maxTy; ty++) {
      for (let tx = minTx; tx <= maxTx; tx++) {
        if (Math.hypot(tx + 0.5 - cx, ty + 0.5 - cy) <= radius) {
          const t = this.getTile(tx, ty);
          if (this.canGlurchDestroyTile(tx, ty, t)) {
            this.breakTile(tx, ty, t);
          }
        }
      }
    }
  }

  private placeGlurchLandingSlime(cx: number, cy: number) {
    const bounds = this.dynamicWorldBounds ? null : this.getWorldBounds();
    const minTx = bounds ? Math.max(bounds.minTx, Math.floor(cx - 2)) : Math.floor(cx - 2);
    const maxTx = bounds ? Math.min(bounds.maxTx, Math.floor(cx + 2)) : Math.floor(cx + 2);
    const minTy = bounds ? Math.max(bounds.minTy, Math.floor(cy - 2)) : Math.floor(cy - 2);
    const maxTy = bounds ? Math.min(bounds.maxTy, Math.floor(cy + 2)) : Math.floor(cy + 2);
    for (let ty = minTy; ty <= maxTy; ty++) {
      for (let tx = minTx; tx <= maxTx; tx++) {
        if (!this.isTileInGeneratedChunk(tx, ty)) continue;
        if (Math.hypot(tx + 0.5 - cx, ty + 0.5 - cy) > 1.95) continue;
        const gt = this.getTile(tx, ty);
        if (
          TILE_SPECS[gt]?.isWall ||
          gt === TileType.WATER ||
          gt === TileType.LAVA ||
          gt === TileType.GLURCH_SIGIL ||
          gt === TileType.GHORM_SIGIL ||
          gt === TileType.THRONE_CREST ||
          gt === TileType.CORE_ALTAR ||
          gt === TileType.PORTAL ||
          gt === TileType.WAYPOINT ||
          gt === TileType.TORCH ||
          gt === TileType.DECORATIVE_TORCH ||
          gt === TileType.TILLED_SOIL ||
          gt === TileType.FLOOR_FIRE ||
          gt === TileType.WOOD_BRIDGE ||
          gt === TileType.STONE_BRIDGE ||
          gt === TileType.SCARLET_BRIDGE ||
          gt === TileType.CORAL_BRIDGE ||
          gt === TileType.GALAXITE_BRIDGE ||
          gt === TileType.GLEAM_BRIDGE ||
          gt === TileType.GLASS_BRIDGE ||
          gt === TileType.RAIL ||
          gt === TileType.PRESSURE_PLATE ||
          gt === TileType.RUG ||
          gt === TileType.HEART_RUG ||
          gt === TileType.EERIE_RUG ||
          gt === TileType.GLURCH_FIGURINE_TILE ||
          gt === TileType.SLIME_OIL_TILE ||
          gt === TileType.MYSTERIOUS_IDOL_TILE ||
          this.isChestTile(gt) ||
          this.getStationForTile(gt) !== null ||
          Boolean(this.world.crops[`${tx},${ty}`])
        ) {
          continue;
        }
        this.setTile(tx, ty, TileType.SLIME_GROUND);
        this.setBaseFloor(tx, ty, TileType.SLIME_GROUND);
      }
    }
  }

  private updateEnemies(dt: number) {
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.hitFlash > 0) e.hitFlash -= dt;
      if ((e.landFlashTimer ?? 0) > 0) e.landFlashTimer = Math.max(0, (e.landFlashTimer ?? 0) - dt);
      if (e.attackTimer > 0) e.attackTimer -= dt;
      if (e.specialTimer > 0) e.specialTimer -= dt;

      const spikeCd = this.enemySpikeCooldownMap.get(e.id) ?? 0;
      if (spikeCd > 0) {
        if (spikeCd - dt <= 0) this.enemySpikeCooldownMap.delete(e.id);
        else this.enemySpikeCooldownMap.set(e.id, spikeCd - dt);
      }

      if (!e.isPassive && (e.jumpZ ?? 0) < 0.3 && (this.enemySpikeCooldownMap.get(e.id) ?? 0) <= 0) {
        const off = e.radius * 0.65;
        const samplePts: Array<[number, number]> = [
          [e.x, e.y],
          [e.x - off, e.y],
          [e.x + off, e.y],
          [e.x, e.y - off],
          [e.x, e.y + off],
        ];
        let bestSpikeDmg = 0;
        let hitGalaxiteTrap = false;
        for (const [sx, sy] of samplePts) {
          const t = this.getTile(Math.floor(sx), Math.floor(sy));
          const dmg = TILE_SPECS[t]?.spikeDamage ?? 0;
          if (dmg > bestSpikeDmg) bestSpikeDmg = dmg;
          if (t === TileType.GALAXITE_TRAP) hitGalaxiteTrap = true;
        }
        if (bestSpikeDmg > 0) {
          this.enemySpikeCooldownMap.set(e.id, 0.75);
          if (hitGalaxiteTrap) {
            this.enemyBurnMap.set(e.id, 3.0);
          }
          this.damageEnemy(e, bestSpikeDmg, Math.random() * Math.PI * 2);
          if (e.hp <= 0) continue;
        }
      }

      const burnRem = this.enemyBurnMap.get(e.id) ?? 0;
      if (burnRem > 0) {
        const nextB = burnRem - dt;
        if (nextB <= 0) this.enemyBurnMap.delete(e.id);
        else {
          this.enemyBurnMap.set(e.id, nextB);
          e.hp -= 8 * dt;
          if (Math.random() < 0.25) {
            this.addParticles(e.x, e.y, '#f97316', 1, 1.4);
          }
          if (e.hp <= 0) {
            this.onEnemyKilled(e);
            continue;
          }
        }
      }

      const poisonRem = this.enemyPoisonMap.get(e.id) ?? 0;
      if (poisonRem > 0) {
        const nextP = poisonRem - dt;
        if (nextP <= 0) this.enemyPoisonMap.delete(e.id);
        else {
          this.enemyPoisonMap.set(e.id, nextP);
          e.hp -= 3 * dt;
          if (e.hp <= 0) {
            this.onEnemyKilled(e);
            continue;
          }
        }
      }
      const slowRem = this.enemySlowMap.get(e.id) ?? 0;
      let slowMult = 1.0;
      if (slowRem > 0) {
        if (slowRem - dt <= 0) this.enemySlowMap.delete(e.id);
        else {
          this.enemySlowMap.set(e.id, slowRem - dt);
          slowMult = 0.55;
        }
      }

      const stunRem =
        e.type === EnemyType.BOSS_GLURCH ? 0 : (this.enemyStunMap.get(e.id) ?? 0);
      if (e.type === EnemyType.BOSS_GLURCH && this.enemyStunMap.has(e.id)) {
        this.enemyStunMap.delete(e.id);
      }
      if (stunRem > 0) {
        if (stunRem - dt <= 0) this.enemyStunMap.delete(e.id);
        else {
          this.enemyStunMap.set(e.id, stunRem - dt);
          continue;
        }
      }

      const dx = this.player.x - e.x;
      const dy = this.player.y - e.y;
      const dist = Math.hypot(dx, dy);

      if (dist > 36 && !e.isBoss) continue; // Sleep far mobs for perf

      // Passive critters simply roam and flee briefly when hurt
      if (e.isPassive) {
        e.patrolTimer -= dt;
        if (e.patrolTimer <= 0) {
          e.patrolTimer = 1.6 + Math.random() * 2.4;
          e.patrolAngle = Math.random() * Math.PI * 2;
        }
        const spdMult = e.hitFlash > 0 ? 1.8 : 0.45;
        this.moveEntity(
          e,
          Math.cos(e.patrolAngle) * e.speed * spdMult * slowMult * dt,
          Math.sin(e.patrolAngle) * e.speed * spdMult * slowMult * dt
        );
        continue;
      }

      // 1. BOSS_GLURCH state machine (Canon Core Keeper: Leap-only movement, 3.5-tile wall break mid-leap, landing-only Slime Ground, Enrage <=30% HP, 23-tile leash reset, NO ranged orbs)
      if (e.type === EnemyType.BOSS_GLURCH) {
        const gs = this.world.bossSigils?.glurch;
        const hx = e.homeX ?? (gs ? gs.tx + 0.5 : e.x);
        const hy = e.homeY ?? (gs ? gs.ty + 0.5 : e.y);
        const distFromHome = Math.hypot(this.player.x - hx, this.player.y - hy);

        const wasEnraged = Boolean(e.enraged);
        e.enraged = e.hp <= e.maxHp * 0.3;
        if (!wasEnraged && e.enraged && e.isAggroed) {
          sound.bossRoar();
          this.triggerShake(5.5, 0.28);
          this.addParticles(e.x, e.y, '#fb923c', 18, 4.0);
          this.showBanner('奇怪生命体グラーチが激怒した！', 3.0);
        }

        if (e.aiState === 'WINDUP') {
          e.headingAngle = Math.atan2(dy, dx);
          e.stateTimer = (e.stateTimer ?? 0) - dt;
          if ((e.stateTimer ?? 0) <= 0) {
            e.leapStartX = e.x;
            e.leapStartY = e.y;
            const maxLeapDist = e.enraged ? 8.0 : 6.8;
            const rawDist = Math.hypot(this.player.x - e.x, this.player.y - e.y);
            let tx = this.player.x;
            let ty = this.player.y;
            if (rawDist > maxLeapDist && rawDist > 0.001) {
              const ang = Math.atan2(this.player.y - e.y, this.player.x - e.x);
              tx = e.x + Math.cos(ang) * maxLeapDist;
              ty = e.y + Math.sin(ang) * maxLeapDist;
            }
            if (!this.dynamicWorldBounds) {
              const bounds = this.getWorldBounds();
              tx = Math.max(bounds.minX + 2.5, Math.min(bounds.maxX - 2.5, tx));
              ty = Math.max(bounds.minY + 2.5, Math.min(bounds.maxY - 2.5, ty));
            }
            const destTile = this.getTile(Math.floor(tx), Math.floor(ty));
            if (
              destTile === TileType.BEDROCK ||
              destTile === TileType.GREAT_WALL ||
              destTile === TileType.THRONE_WALL
            ) {
              const backAng = Math.atan2(e.y - ty, e.x - tx);
              for (let step = 0.5; step <= maxLeapDist; step += 0.5) {
                const candX = tx + Math.cos(backAng) * step;
                const candY = ty + Math.sin(backAng) * step;
                const ct = this.getTile(Math.floor(candX), Math.floor(candY));
                if (
                  ct !== TileType.BEDROCK &&
                  ct !== TileType.GREAT_WALL &&
                  ct !== TileType.THRONE_WALL
                ) {
                  tx = candX;
                  ty = candY;
                  break;
                }
              }
            }
            e.targetX = tx;
            e.targetY = ty;
            e.headingAngle = Math.atan2(ty - e.y, tx - e.x);
            e.aiState = 'LEAP';
            e.stateTimer = e.enraged ? 0.56 : 0.78;
            sound.bossRoar();
          }
          continue;
        }

        if (e.aiState === 'LEAP') {
          const leapDur = e.enraged ? 0.56 : 0.78;
          e.stateTimer = Math.max(0, (e.stateTimer ?? 0) - dt);
          const progress = Math.max(0, Math.min(1, 1 - e.stateTimer / leapDur));
          const sx = e.leapStartX ?? e.x;
          const sy = e.leapStartY ?? e.y;
          const tx = e.targetX ?? e.x;
          const ty = e.targetY ?? e.y;
          const nx = sx + (tx - sx) * progress;
          const ny = sy + (ty - sy) * progress;
          const blockTile = this.getTile(Math.floor(nx), Math.floor(ny));
          const blockedHard =
            blockTile === TileType.BEDROCK ||
            blockTile === TileType.GREAT_WALL ||
            blockTile === TileType.THRONE_WALL;
          if (!blockedHard) {
            e.x = nx;
            e.y = ny;
          }
          e.jumpZ = Math.sin(progress * Math.PI) * 2.6;

          // Destroy destructible walls within 3.5 tiles DURING leap (without creating SLIME_GROUND)
          if (progress >= 0.08) {
            this.destroyWallsAroundGlurch(e.x, e.y, 3.5);
          }

          if (e.stateTimer <= 0) {
            this.destroyWallsAroundGlurch(e.x, e.y, 3.5);
            e.jumpZ = 0;
            e.landFlashTimer = 0.24;
            sound.mineBreak();
            this.triggerShake(6.5, 0.28);
            this.addParticles(e.x, e.y, '#fb923c', 18, 4.5);

            // Generate SLIME_GROUND strictly upon landing around impact position
            this.placeGlurchLandingSlime(e.x, e.y);

            // Landing impact deals 60 damage + knocks player outward
            const dPlayer = Math.hypot(this.player.x - e.x, this.player.y - e.y);
            if (dPlayer <= 2.35 && this.player.invulnTimer <= 0) {
              const knockOrigin =
                dPlayer > 0.05
                  ? { x: e.x, y: e.y, force: 1.45 }
                  : { x: e.leapStartX ?? e.x, y: e.leapStartY ?? e.y, force: 1.45 };
              this.damagePlayer(e.attack, true, knockOrigin);
            }

            e.aiState = 'IDLE';
            e.specialTimer = e.enraged ? 0.34 : 0.85;
            e.targetX = undefined;
            e.targetY = undefined;
            e.leapStartX = undefined;
            e.leapStartY = undefined;
          }
          continue;
        }

        // IDLE state (no walking/sliding, waits until 4-tile aggro or damaged)
        if (!e.isAggroed && dist <= e.aggroRange) {
          e.isAggroed = true;
        }

        if (e.isAggroed && distFromHome > 23.0) {
          e.x = hx;
          e.y = hy;
          e.hp = e.maxHp;
          e.enraged = false;
          e.isAggroed = false;
          e.aggroRange = 4;
          e.aiState = 'IDLE';
          e.jumpZ = 0;
          e.stateTimer = 0;
          e.specialTimer = 0.6;
          e.targetX = undefined;
          e.targetY = undefined;
          e.leapStartX = undefined;
          e.leapStartY = undefined;
          this.discoveredBosses.delete(e.id);
          this.showBanner('グラーチから離れたため初期位置に戻った', 2.5);
          continue;
        }

        if (e.isAggroed) {
          if (!this.discoveredBosses.has(e.id)) {
            this.discoveredBosses.add(e.id);
            sound.bossRoar();
            this.triggerShake(5, 0.3);
            this.showBanner(`BOSS出現：${e.name}`, 3.5);
          }

          if (dist <= e.radius + 0.34 && this.player.invulnTimer <= 0) {
            this.damagePlayer(e.attack, true, { x: e.x, y: e.y, force: 0.95 });
          }

          if (e.specialTimer <= 0) {
            e.headingAngle = Math.atan2(dy, dx);
            e.aiState = 'WINDUP';
            e.stateTimer = e.enraged ? 0.43 : 0.65;
          }
        }
        continue;
      }

      // 2. BOSS_GHORM orbit & enrage chase (with multi-segment history & wall crushing)
      if (e.type === EnemyType.BOSS_GHORM) {
        const { cx, cy } = this.getCoreCenter();
        const orbitR = this.getGhormOrbitRadius();
        e.enraged = e.hp < e.maxHp * 0.85 || dist <= 11;

        if (!e.segmentHistory || e.segmentHistory.length === 0) {
          const hAng = e.headingAngle ?? 0;
          e.segmentHistory = [];
          for (let s = 1; s <= 16; s++) {
            e.segmentHistory.push({
              x: e.x - Math.cos(hAng) * s * 1.15,
              y: e.y - Math.sin(hAng) * s * 1.15,
            });
          }
        }

        if (dist <= 32 && !this.discoveredBosses.has(e.id)) {
          this.discoveredBosses.add(e.id);
          sound.bossRoar();
          this.triggerShake(5, 0.3);
          this.showBanner(`BOSS出現：${e.name}`, 3.5);
        }

        if (!e.enraged) {
          e.aiState = 'ORBIT';
          const angSpd = (e.speed * slowMult) / Math.max(10, orbitR);
          e.orbitAngle = (e.orbitAngle ?? Math.atan2(e.y - cy, e.x - cx)) + angSpd * dt;
          this.world.ghormOrbitAngle = e.orbitAngle;
          const targetX = cx + Math.cos(e.orbitAngle) * orbitR + 0.5;
          const targetY = cy + Math.sin(e.orbitAngle) * orbitR + 0.5;
          e.headingAngle = Math.atan2(targetY - e.y, targetX - e.x);
          e.x = targetX;
          e.y = targetY;
        } else {
          e.aiState = 'CHASE';
          const moveSpd = e.speed * 1.25 * slowMult;
          const ang = Math.atan2(dy, dx);
          e.headingAngle = ang;
          const nx = e.x + Math.cos(ang) * moveSpd * dt;
          const ny = e.y + Math.sin(ang) * moveSpd * dt;
          const ntx = Math.floor(nx);
          const nty = Math.floor(ny);
          const blockingTile = this.getTile(ntx, nty);
          const blockedHard =
            blockingTile === TileType.BEDROCK ||
            blockingTile === TileType.GREAT_WALL ||
            blockingTile === TileType.THRONE_WALL;
          if (!blockedHard) {
            e.x = nx;
            e.y = ny;
          }
        }

        // Crush soft walls along Ghorm's path into SLIME_GROUND
        const hx = Math.floor(e.x);
        const hy = Math.floor(e.y);
        for (let wy = -1; wy <= 1; wy++) {
          for (let wx = -1; wx <= 1; wx++) {
            const gx = hx + wx;
            const gy = hy + wy;
            if (!this.isTileInGeneratedChunk(gx, gy)) continue;
            const gt = this.getTile(gx, gy);
            const gSpec = TILE_SPECS[gt];
            if (
              gSpec?.isWall &&
              gSpec.hardness <= 3 &&
              gt !== TileType.BEDROCK &&
              gt !== TileType.GREAT_WALL &&
              gt !== TileType.THRONE_WALL &&
              !this.isChestTile(gt)
            ) {
              this.setTile(gx, gy, TileType.SLIME_GROUND);
              this.setBaseFloor(gx, gy, TileType.SLIME_GROUND);
            }
          }
        }

        // Update trailing 16 segments smoothly (~1.15 tiles spacing)
        let prev = { x: e.x, y: e.y };
        for (let s = 0; s < e.segmentHistory.length; s++) {
          const seg = e.segmentHistory[s];
          const sdx = prev.x - seg.x;
          const sdy = prev.y - seg.y;
          const sd = Math.hypot(sdx, sdy);
          const desired = 1.15;
          if (sd > 0.001) {
            seg.x = prev.x - (sdx / sd) * desired;
            seg.y = prev.y - (sdy / sd) * desired;
          }
          prev = seg;
        }

        // Contact damage from head OR body segments
        if (this.player.invulnTimer <= 0) {
          let hitPlayer = dist <= e.radius + 0.34;
          if (!hitPlayer) {
            for (let s = 0; s < Math.min(14, e.segmentHistory.length); s++) {
              const seg = e.segmentHistory[s];
              if (Math.hypot(this.player.x - seg.x, this.player.y - seg.y) <= 1.35 + 0.34) {
                hitPlayer = true;
                break;
              }
            }
          }
          if (hitPlayer) {
            this.damagePlayer(e.attack, true);
          }
        }
        continue;
      }

      // 3. BOSS_MALUGAZ Throne Room state machine (Phase 1 Teleport+Fireball, Phase 2 Fire Dash+Wall Stun)
      if (e.type === EnemyType.BOSS_MALUGAZ) {
        const mFallback = this.getMalugazThroneFallback();
        const hx = e.homeX ?? mFallback.tx + 0.5;
        const hy = e.homeY ?? mFallback.ty + 0.5;
        const playerOutside =
          Math.abs(this.player.x - hx) > MALUGAZ_THRONE_HALF + 0.6 ||
          Math.abs(this.player.y - hy) > MALUGAZ_THRONE_HALF + 0.6;

        if (playerOutside) {
          this.malugazOutOfArenaTimer += dt;
          if (this.malugazOutOfArenaTimer >= 2.5) {
            this.malugazOutOfArenaTimer = 0;
            e.hp = e.maxHp;
            e.phase = 1;
            e.speed = 2.6;
            e.aiState = 'IDLE';
            e.stateTimer = 0;
            e.x = hx;
            e.y = hy;
            this.clearThroneFloorFires();
            this.showBanner('王座の間から離れたためマルガズがリセットされた', 3.0);
          }
          continue;
        }
        this.malugazOutOfArenaTimer = 0;

        if (!this.discoveredBosses.has(e.id)) {
          this.discoveredBosses.add(e.id);
          sound.bossRoar();
          this.triggerShake(5, 0.3);
          this.showBanner(`BOSS出現：${e.name}`, 3.5);
        }

        if (e.phase === 2) {
          if (e.aiState === 'WINDUP') {
            e.stateTimer = (e.stateTimer ?? 0) - dt;
            if ((e.stateTimer ?? 0) <= 0) {
              e.aiState = 'DASH';
              e.stateTimer = 0.85;
              e.headingAngle = Math.atan2(dy, dx);
              sound.bossRoar();
            }
            continue;
          } else if (e.aiState === 'DASH') {
            e.stateTimer = (e.stateTimer ?? 0) - dt;
            const ang = e.headingAngle ?? Math.atan2(dy, dx);
            const dashSpd = 8.6 * slowMult;
            const nx = e.x + Math.cos(ang) * dashSpd * dt;
            const ny = e.y + Math.sin(ang) * dashSpd * dt;
            this.spawnFloorFire(Math.floor(e.x), Math.floor(e.y), 7.5);
            if (this.collidesCircleWithWorld(nx, ny, e.radius)) {
              this.enemyStunMap.set(e.id, 2.0);
              e.aiState = 'IDLE';
              sound.mineBreak();
              this.triggerShake(6, 0.25);
              this.addFloatingText(e.x, e.y - 1.2, '壁に激突！ スタン！', '#facc15');
              continue;
            }
            e.x = nx;
            e.y = ny;
            if (dist <= e.radius + 0.38 && this.player.invulnTimer <= 0) {
              this.damagePlayer(Math.round(e.attack * 1.15), true);
            }
            if ((e.stateTimer ?? 0) <= 0) {
              e.aiState = 'IDLE';
            }
            continue;
          } else {
            const dirX = dx / Math.max(0.001, dist);
            const dirY = dy / Math.max(0.001, dist);
            this.moveEntity(e, dirX * e.speed * slowMult * dt, dirY * e.speed * slowMult * dt);
            if (e.specialTimer <= 0) {
              e.specialTimer = 3.0;
              e.aiState = 'WINDUP';
              e.stateTimer = 0.55;
            }
            if (dist <= e.radius + 0.34 && this.player.invulnTimer <= 0) {
              this.damagePlayer(e.attack, true);
            }
            continue;
          }
        }

        // Phase 1
        if (e.aiState === 'WINDUP') {
          e.stateTimer = (e.stateTimer ?? 0) - dt;
          if ((e.stateTimer ?? 0) <= 0) {
            e.aiState = 'IDLE';
            for (let attempt = 0; attempt < 12; attempt++) {
              const rx = Math.floor(hx) + Math.floor(Math.random() * 13) - 6;
              const ry = Math.floor(hy) + Math.floor(Math.random() * 13) - 6;
              if (!this.isSolid(rx, ry)) {
                this.addParticles(e.x, e.y, '#c084fc', 12, 3.0);
                e.x = rx + 0.5;
                e.y = ry + 0.5;
                this.addParticles(e.x, e.y, '#f97316', 14, 3.2);
                break;
              }
            }
            const baseAng = Math.atan2(this.player.y - e.y, this.player.x - e.x);
            for (let k = -1; k <= 1; k++) {
              const ang = baseAng + k * 0.28;
              this.projectiles.push({
                id: this.nextId('mp'),
                fromPlayer: false,
                x: e.x + Math.cos(ang) * 0.6,
                y: e.y + Math.sin(ang) * 0.6,
                vx: Math.cos(ang) * 7.8,
                vy: Math.sin(ang) * 7.8,
                damage: e.attack,
                radius: 0.26,
                life: 2.0,
                color: '#f97316',
                leavesFire: true,
              });
            }
            sound.bossRoar();
          }
          continue;
        }

        const dirX = dx / Math.max(0.001, dist);
        const dirY = dy / Math.max(0.001, dist);
        if (dist > 6.5) {
          this.moveEntity(e, dirX * e.speed * slowMult * dt, dirY * e.speed * slowMult * dt);
        } else if (dist < 3.5) {
          this.moveEntity(e, -dirX * e.speed * 0.7 * slowMult * dt, -dirY * e.speed * 0.7 * slowMult * dt);
        }
        if (e.attackTimer <= 0) {
          e.attackTimer = 1.75;
          const ang = Math.atan2(this.player.y - e.y, this.player.x - e.x);
          this.projectiles.push({
            id: this.nextId('mp'),
            fromPlayer: false,
            x: e.x + Math.cos(ang) * 0.5,
            y: e.y + Math.sin(ang) * 0.5,
            vx: Math.cos(ang) * 7.2,
            vy: Math.sin(ang) * 7.2,
            damage: e.attack,
            radius: 0.25,
            life: 1.9,
            color: '#f97316',
            leavesFire: true,
          });
        }
        if (e.specialTimer <= 0) {
          e.specialTimer = 4.0;
          e.aiState = 'WINDUP';
          e.stateTimer = 0.65;
        }
        if (dist <= e.radius + 0.34 && this.player.invulnTimer <= 0) {
          this.damagePlayer(e.attack, true);
        }
        continue;
      }

      if (dist <= e.aggroRange) {
        if (e.isBoss && !this.discoveredBosses.has(e.id)) {
          this.discoveredBosses.add(e.id);
          sound.bossRoar();
          this.triggerShake(5, 0.3);
          this.showBanner(`BOSS出現：${e.name}`, 3.5);
        }

        const dirX = dx / Math.max(0.001, dist);
        const dirY = dy / Math.max(0.001, dist);

        // Ranged behavior for archers, crystal sentinels & cavelings
        if (
          e.type === EnemyType.SPORE_ARCHER ||
          e.type === EnemyType.CRYSTAL_SENTINEL ||
          e.type === EnemyType.CAVELING
        ) {
          if (dist > 5.5) {
            this.moveEntity(e, dirX * e.speed * slowMult * dt, dirY * e.speed * slowMult * dt);
          } else if (dist < 3.2) {
            this.moveEntity(e, -dirX * e.speed * 0.7 * slowMult * dt, -dirY * e.speed * 0.7 * slowMult * dt);
          }
          if (e.attackTimer <= 0) {
            e.attackTimer = e.type === EnemyType.CRYSTAL_SENTINEL ? 1.4 : e.type === EnemyType.CAVELING ? 1.65 : 1.9;
            const ang = Math.atan2(dy, dx);
            this.projectiles.push({
              id: this.nextId('ep'),
              fromPlayer: false,
              x: e.x + Math.cos(ang) * 0.4,
              y: e.y + Math.sin(ang) * 0.4,
              vx: Math.cos(ang) * 7.2,
              vy: Math.sin(ang) * 7.2,
              damage: e.attack,
              radius: 0.2,
              life: 1.8,
              color:
                e.type === EnemyType.CRYSTAL_SENTINEL
                  ? '#22d3ee'
                  : e.type === EnemyType.CAVELING
                    ? '#38bdf8'
                    : '#c084fc',
            });
          }
        } else {
          // Melee pursuit
          this.moveEntity(e, dirX * e.speed * slowMult * dt, dirY * e.speed * slowMult * dt);
        }

        // Contact damage to player
        if (dist <= e.radius + 0.34 && this.player.invulnTimer <= 0) {
          this.damagePlayer(e.attack, e.isBoss);
        }
      } else {
        // Gentle patrol
        e.patrolTimer -= dt;
        if (e.patrolTimer <= 0) {
          e.patrolTimer = 1.5 + Math.random() * 2.5;
          e.patrolAngle = Math.random() * Math.PI * 2;
        }
        this.moveEntity(
          e,
          Math.cos(e.patrolAngle) * e.speed * 0.35 * slowMult * dt,
          Math.sin(e.patrolAngle) * e.speed * 0.35 * slowMult * dt
        );
      }
    }
  }

  private moveEntity(e: EnemyEntity, dx: number, dy: number) {
    if (!this.collidesCircleWithWorld(e.x + dx, e.y, e.radius)) {
      e.x += dx;
    } else {
      e.patrolAngle += Math.PI * 0.6;
    }
    if (!this.collidesCircleWithWorld(e.x, e.y + dy, e.radius)) {
      e.y += dy;
    } else {
      e.patrolAngle += Math.PI * 0.6;
    }
  }

  private damagePlayer(
    rawDmg: number,
    fromBoss = false,
    knockFrom?: { x: number; y: number; force?: number }
  ) {
    const skills = this.ensureSkills();
    const stats = this.getComputedStats();
    const vit3l = getTalentRank(skills, 'vitality', 'vit_3l');
    const vit3r = getTalentRank(skills, 'vitality', 'vit_3r');
    const garden2c = getTalentRank(skills, 'gardening', 'garden_2c');

    if (stats.dodgeChancePct > 0 && Math.random() < stats.dodgeChancePct / 100) {
      this.player.invulnTimer = 0.45;
      sound.swing();
      this.addFloatingText(this.player.x, this.player.y - 0.7, '回避!', '#38bdf8');
      this.addParticles(this.player.x, this.player.y, '#38bdf8', 6, 2.5);
      return;
    }

    const offhandId = this.player.equipment.offhand;
    const shieldDur = offhandId
      ? getSlotDurabilityState(offhandId, this.player.equipmentMeta?.offhand)
      : null;
    const guardActive = (this.player.guardTimer ?? 0) > 0 && !shieldDur?.isBroken;
    const guardBonus = guardActive
      ? offhandId === 'octarine_shield'
        ? 0.25
        : offhandId === 'scarlet_shield'
          ? 0.3
          : offhandId === 'iron_shield'
            ? 0.35
            : offhandId === 'cooking_pot_lid'
              ? 0.4
              : 0.45
      : 1.0;
    const bossReduce = fromBoss ? Math.max(0.5, 1 - vit3l * 0.03) : 1.0;
    const mitigated = Math.max(
      1,
      Math.round((rawDmg - Math.floor(stats.defense * 0.7)) * guardBonus * bossReduce)
    );
    this.player.hp = Math.max(0, this.player.hp - mitigated);
    this.player.invulnTimer = 0.75;
    if (knockFrom) {
      const kdx = this.player.x - knockFrom.x;
      const kdy = this.player.y - knockFrom.y;
      const kdist = Math.hypot(kdx, kdy);
      const ux = kdist > 0.001 ? kdx / kdist : 0;
      const uy = kdist > 0.001 ? kdy / kdist : 1;
      const force = knockFrom.force ?? 1.2;
      const steps = 6;
      for (let s = 0; s < steps; s++) {
        const sx = (ux * force) / steps;
        const sy = (uy * force) / steps;
        if (!this.collidesPlayerWithWorld(this.player.x + sx, this.player.y, 0.32)) {
          this.player.x += sx;
        }
        if (!this.collidesPlayerWithWorld(this.player.x, this.player.y + sy, 0.32)) {
          this.player.y += sy;
        }
      }
    }
    sound.playerHurt();
    this.triggerShake(4.5, 0.16);
    this.addFloatingText(this.player.x, this.player.y - 0.6, `-${mitigated}`, '#ef4444');
    this.addParticles(this.player.x, this.player.y, '#ef4444', 8, 3.0);

    // Wear shield if actively guarding, and wear equipped armor when hit significantly (>= 3% maxHp or >= 2 raw damage)
    if (guardActive && offhandId) {
      this.reduceEquipSlotDurability('offhand', 1);
    }
    if (rawDmg >= Math.max(2, Math.ceil(this.player.maxHp * 0.03))) {
      for (const armorKey of ['helm', 'breast', 'pants'] as const) {
        if (this.player.equipment[armorKey]) {
          this.reduceEquipSlotDurability(armorKey, 1);
        }
      }
    }

    // Gardening Thorny Skin reflect damage
    if (garden2c > 0) {
      const thornsDmg = garden2c * 10;
      for (const e of [...this.enemies]) {
        if (!e.isPassive && Math.hypot(e.x - this.player.x, e.y - this.player.y) <= e.radius + 1.8) {
          this.damageEnemy(e, thornsDmg, Math.atan2(e.y - this.player.y, e.x - this.player.x));
        }
      }
    }

    // Vitality Cheat Death
    if (this.player.hp <= 0 && vit3r > 0 && Math.random() < vit3r * 0.02) {
      this.player.hp = Math.max(10, Math.round(this.player.maxHp * 0.15));
      this.player.invulnTimer = 1.8;
      this.addFloatingText(this.player.x, this.player.y - 0.9, '死を欺く！', '#facc15');
    }

    this.emitHud();

    if (this.player.hp <= 0) {
      this.onGameOver();
    }
  }

  private updateProjectiles(dt: number) {
    const detonateSplash = (p: ProjectileEntity) => {
      if (!p.explosiveRadius) return;
      sound.mineBreak();
      this.triggerShake(4.0, 0.15);
      this.addParticles(p.x, p.y, '#fb7185', 14, 3.8);
      for (const oe of [...this.enemies]) {
        if ((oe.jumpZ ?? 0) > 0.7) continue;
        if (Math.hypot(oe.x - p.x, oe.y - p.y) <= p.explosiveRadius + oe.radius) {
          this.damageEnemy(oe, Math.round(p.damage * 0.8), Math.atan2(oe.y - p.y, oe.x - p.x));
        }
      }
    };

    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;

      if (p.life <= 0 || this.isProjectileBlocked(Math.floor(p.x), Math.floor(p.y))) {
        if (!p.fromPlayer && p.leavesFire && Math.random() < 0.65) {
          this.spawnFloorFire(Math.floor(p.x), Math.floor(p.y), 7.0);
        }
        if (p.fromPlayer && p.explosiveRadius) {
          detonateSplash(p);
        } else {
          this.addParticles(p.x, p.y, p.color, 4, 1.5);
        }
        this.projectiles.splice(i, 1);
        continue;
      }

      if (p.fromPlayer) {
        let hit = false;
        const skills = this.ensureSkills();
        const range1l = getTalentRank(skills, 'range', 'range_1l');
        const range1r = getTalentRank(skills, 'range', 'range_1r');
        const range2c = getTalentRank(skills, 'range', 'range_2c');
        const range2r = getTalentRank(skills, 'range', 'range_2r');

        for (const e of [...this.enemies]) {
          if ((e.jumpZ ?? 0) > 0.7) continue;
          let hitThis = Math.hypot(e.x - p.x, e.y - p.y) <= e.radius + p.radius;
          if (!hitThis && e.type === EnemyType.BOSS_GHORM && e.segmentHistory) {
            for (let si = 0; si < Math.min(14, e.segmentHistory.length); si++) {
              const seg = e.segmentHistory[si];
              if (Math.hypot(seg.x - p.x, seg.y - p.y) <= 1.35 + p.radius) {
                hitThis = true;
                break;
              }
            }
          }
          if (hitThis) {
            if (p.explosiveRadius) {
              detonateSplash(p);
            } else {
              this.damageEnemy(e, p.damage, Math.atan2(p.vy, p.vx));
            }
            if (p.appliesBurn) {
              this.enemyBurnMap.set(e.id, 3.5);
            }
            if (p.appliesSlow) {
              this.enemySlowMap.set(e.id, 3.5);
            }
            if (range1l > 0) {
              this.rangeMomentumStacks = Math.min(range1l * 2, this.rangeMomentumStacks + 1);
              this.rangeMomentumTimer = 4.0;
            }
            if (range1r > 0 && Math.random() < range1r * 0.02) {
              this.rangeWeaknessTimer = 4.0;
            }
            if (range2c > 0 && Math.random() < range2c * 0.04) {
              this.rangeChargeMeleeTimer = 4.0;
            }
            if (range2r > 0 && !e.isBoss && Math.random() < range2r * 0.04) {
              this.enemyStunMap.set(e.id, 1.0);
            }
            this.addSkillExp('range', 3);
            sound.hitEnemy();
            hit = true;
            break;
          }
        }
        if (hit) {
          this.projectiles.splice(i, 1);
        }
      } else {
        if (
          this.player.invulnTimer <= 0 &&
          Math.hypot(this.player.x - p.x, this.player.y - p.y) <= 0.35 + p.radius
        ) {
          if (p.leavesFire && Math.random() < 0.65) {
            this.spawnFloorFire(Math.floor(p.x), Math.floor(p.y), 7.0);
          }
          this.damagePlayer(p.damage);
          this.projectiles.splice(i, 1);
        }
      }
    }
  }

  private updateBombs(dt: number) {
    for (let i = this.placedBombs.length - 1; i >= 0; i--) {
      const b = this.placedBombs[i];
      b.fuse -= dt;
      if (b.fuse <= 0) {
        this.placedBombs.splice(i, 1);
        this.detonateBomb(b);
      }
    }
  }

  private detonateBomb(b: PlacedBomb) {
    sound.mineBreak();
    this.triggerShake(6.5, 0.25);
    this.addParticles(b.x, b.y, '#f97316', 18, 4.5);
    this.addParticles(b.x, b.y, '#fde047', 10, 3.2);

    const minTx = Math.floor(b.x - b.radius);
    const maxTx = Math.floor(b.x + b.radius);
    const minTy = Math.floor(b.y - b.radius);
    const maxTy = Math.floor(b.y + b.radius);
    for (let ty = minTy; ty <= maxTy; ty++) {
      for (let tx = minTx; tx <= maxTx; tx++) {
        if (Math.hypot(tx + 0.5 - b.x, ty + 0.5 - b.y) <= b.radius) {
          const tile = this.getTile(tx, ty);
          const spec = TILE_SPECS[tile];
          if (spec && spec.hardness < 99 && spec.hardness <= b.miningPower && spec.isWall) {
            this.breakTile(tx, ty, tile);
          }
        }
      }
    }

    const skills = this.ensureSkills();
    const expMult = 1 + (skills.explosives.level - 1) * 0.005;
    let hitEnemy = false;
    for (const e of [...this.enemies]) {
      if ((e.jumpZ ?? 0) > 0.7) continue;
      if (Math.hypot(e.x - b.x, e.y - b.y) <= b.radius + e.radius) {
        const dmg = Math.round(b.damage * expMult);
        this.damageEnemy(e, dmg, Math.atan2(e.y - b.y, e.x - b.x));
        hitEnemy = true;
      }
    }
    this.addSkillExp('explosives', hitEnemy ? 6 : 3);
  }

  private updateDrops(dt: number) {
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i];
      d.bobPhase += dt * 4.5;
      if (d.pickupDelay > 0) d.pickupDelay -= dt;

      d.vx *= Math.pow(0.05, dt);
      d.vy *= Math.pow(0.05, dt);
      const nx = d.x + d.vx * dt;
      const ny = d.y + d.vy * dt;
      if (!this.isSolid(Math.floor(nx), Math.floor(ny))) {
        d.x = nx;
        d.y = ny;
      }

      const dist = Math.hypot(this.player.x - d.x, this.player.y - d.y);
      if (d.pickupDelay <= 0 && dist < 2.2) {
        // Magnet pull
        const pull = 7.5 * dt;
        d.x += ((this.player.x - d.x) / Math.max(0.1, dist)) * pull;
        d.y += ((this.player.y - d.y) / Math.max(0.1, dist)) * pull;
      }

      if (d.pickupDelay <= 0 && dist < 0.65) {
        const dropMeta: EquipItemMeta | undefined =
          d.durability !== undefined || d.debugItem
            ? {
                ...(d.durability !== undefined
                  ? {
                      durability: d.durability,
                      maxDurability: d.maxDurability,
                      reinforced: d.reinforced,
                    }
                  : {}),
                ...(d.debugItem ? { debugItem: true } : {}),
              }
            : undefined;
        const rem = this.addPickedItemToInventoryOrPouch(d.itemId, d.count, d.dishData, dropMeta);
        if (rem < d.count) {
          sound.pickup();
          const dropName = d.dishData?.name ?? ITEMS[d.itemId].name;
          this.addFloatingText(
            this.player.x,
            this.player.y - 0.65,
            `+${dropName}${d.count - rem > 1 ? ` ×${d.count - rem}` : ''}`,
            '#a7f3d0'
          );
        }
        if (rem <= 0) {
          this.drops.splice(i, 1);
        } else {
          d.count = rem;
        }
      }
    }
  }

  private updateParticles(dt: number) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.life -= dt;
      if (pt.life <= 0) this.particles.splice(i, 1);
    }
    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.y += ft.vy * dt;
      ft.life -= dt;
      if (ft.life <= 0) this.floatingTexts.splice(i, 1);
    }
  }

  public emitHud() {
    const stats = this.getComputedStats();
    const nearbyStations = this.getNearbyStations();
    const ptx = Math.floor(this.player.x);
    const pty = Math.floor(this.player.y);

    let activeBoss: HudSnapshot['activeBoss'] = null;
    for (const e of this.enemies) {
      if (!e.isBoss) continue;
      const bDist = Math.hypot(e.x - this.player.x, e.y - this.player.y);
      const showBoss =
        e.type === EnemyType.BOSS_GLURCH
          ? (Boolean(e.isAggroed) && bDist <= 24) || bDist <= 12
          : bDist <= 18;
      if (showBoss) {
        activeBoss = { name: e.name, hp: Math.max(0, e.hp), maxHp: e.maxHp };
        break;
      }
    }

    const skills = this.ensureSkills();

    const chestCenterStation: CraftingStation | null =
      this.activeStationTile?.station ?? (nearbyStations[0] ?? null);
    const nearbyChestsForCraft = chestCenterStation
      ? this.getNearbyCraftingChests(chestCenterStation)
      : [];
    const nearbyChestItemCounts: Partial<Record<ItemId, number>> = {};
    for (const entry of nearbyChestsForCraft) {
      for (const s of entry.chest.slots) {
        if (s) {
          nearbyChestItemCounts[s.itemId] = (nearbyChestItemCounts[s.itemId] ?? 0) + s.count;
        }
      }
    }

    const activeBuffSummaryParts: string[] = [];
    if (this.player.buffTimer > 0) {
      const cook1r = getTalentRank(skills, 'cooking', 'cook_1r');
      const effMult = 1 + cook1r * 0.2;
      if (this.player.buffAttack > 0) {
        activeBuffSummaryParts.push(`攻+${Math.round(this.player.buffAttack * effMult)}`);
      }
      if ((this.player.buffDefense ?? 0) > 0) {
        activeBuffSummaryParts.push(`防+${Math.round((this.player.buffDefense ?? 0) * effMult)}`);
      }
      if ((this.player.buffMeleePct ?? 0) > 0) {
        activeBuffSummaryParts.push(`近接+${Math.round((this.player.buffMeleePct ?? 0) * effMult * 100)}%`);
      }
      if ((this.player.buffRangePct ?? 0) > 0) {
        activeBuffSummaryParts.push(`遠距離+${Math.round((this.player.buffRangePct ?? 0) * effMult * 100)}%`);
      }
      if (this.player.buffSpeed > 0) {
        activeBuffSummaryParts.push(`速度+${Math.round(this.player.buffSpeed * effMult * 100)}%`);
      }
    }

    this.onHudUpdate({
      hp: this.player.hp,
      maxHp: this.player.maxHp,
      hunger: this.player.hunger ?? 100,
      maxHunger: this.player.maxHunger ?? 100,
      totalSkillPoints: getTotalSkillPoints(skills),
      skills: normalizeSkills(skills),
      biomeName: getBiomeLabel(this.getBiomeAtTile(ptx, pty)),
      playerTileX: ptx,
      playerTileY: pty,
      worldWidth: this.world.width,
      worldHeight: this.world.height,
      worldMinX: this.getWorldBounds().minX,
      worldMinY: this.getWorldBounds().minY,
      worldMaxX: this.getWorldBounds().maxX,
      worldMaxY: this.getWorldBounds().maxY,
      dynamicWorldBounds: this.dynamicWorldBounds,
      selectedHotbar: this.player.selectedHotbar,
      hotbar: this.player.inventory.slice(0, 10).map((s) => (s ? cloneInventorySlot(s) : null)),
      inventory: this.player.inventory.map((s) => (s ? cloneInventorySlot(s) : null)),
      equipment: { ...this.player.equipment },
      equipmentMeta: this.player.equipmentMeta
        ? Object.fromEntries(
            Object.entries(this.player.equipmentMeta).map(([k, v]) => [k, v ? { ...v } : undefined])
          )
        : undefined,
      pouches: [...(this.player.pouches ?? [null, null, null, null])] as PlayerState['pouches'],
      pouchInventories: (
        this.player.pouchInventories ?? [[], [], [], []]
      ).map((arr) =>
        arr.map((s) => (s ? cloneInventorySlot(s) : null))
      ) as PlayerState['pouchInventories'],
      trashedItem: this.player.trashedItem ? cloneInventorySlot(this.player.trashedItem) : null,
      petState: normalizePetState(this.player.petState),
      souls: normalizeSouls(this.player.souls),
      ancientCoins: this.countItem('ancient_coin'),
      activeLoadout: this.player.activeLoadout ?? 0,
      computedStats: {
        attack: stats.attack,
        meleeDamage: stats.meleeDamage,
        rangeDamage: stats.rangeDamage,
        defense: stats.defense,
        miningPower: stats.miningPower,
        miningDamage: stats.miningDamage,
        miningSpeedPct: Math.round(stats.miningSpeedMult * 100),
        moveSpeedPct: Math.round(stats.moveSpeedMult * 100),
        critChancePct: stats.critChancePct,
        critDamagePct: stats.critDamagePct,
        dodgeChancePct: stats.dodgeChancePct,
        meleeSpeedPct: stats.meleeSpeedPct,
        rangeSpeedPct: stats.rangeSpeedPct,
        bossDamagePct: stats.bossDamagePct,
        thornsDamage: stats.thornsDamage,
        lifeRegenPerSec: stats.lifeRegenPerSec,
      },
      nearbyStations,
      unlockedWorkbenches: normalizeUnlockedWorkbenches(this.player.unlockedWorkbenches),
      nearbyChestItemCounts,
      nearbyChestCount: nearbyChestsForCraft.length,
      tableSawPowered: this.isStationPowered('TABLE_SAW'),
      activeFurnace: this.getActiveFurnaceView(),
      activeCookingPot: this.getActiveCookingPotView(),
      activeSalvageStation: this.getActiveSalvageStationView(),
      discoveredRecipes: [...(this.player.discoveredRecipes ?? [])],
      activeBoss,
      bannerText: this.bannerText,
      defeatedBosses: [...this.world.defeatedBosses],
      activatedStatues: this.world.activatedStatues ? { ...this.world.activatedStatues } : undefined,
      coreAwakened: this.world.coreAwakened,
      greatWallOpened: this.world.greatWallOpened,
      scannedBosses: this.world.scannedBosses ? { ...this.world.scannedBosses } : undefined,
      cloakedMerchantUnlocked: this.world.cloakedMerchantUnlocked,
      buffRemaining: Math.max(0, Math.ceil(this.player.buffTimer)),
      activeBuffSummary: activeBuffSummaryParts.length > 0 ? activeBuffSummaryParts.join(' · ') : null,
      torchFocus: this.torchFocusActive,
      offhandCooldown: Number((this.player.offhandCooldown ?? 0).toFixed(1)),
      guardActive: (this.player.guardTimer ?? 0) > 0,
    });
  }

  public buildRenderWorldSnapshot(width: number, height: number): RenderWorldSnapshot | null {
    if (!this.world) return null;
    this.requireChunkWorld('render');

    const activeBounds = this.dynamicWorldBounds ? null : this.getWorldBounds();
    const zoom = this.getCameraScale(width, height);
    const shakeX = this.shakeTime > 0 ? (Math.random() - 0.5) * this.shakeIntensity * 2 : 0;
    const shakeY = this.shakeTime > 0 ? (Math.random() - 0.5) * this.shakeIntensity * 2 : 0;

    const { worldOffsetX, worldOffsetY } = computeCameraViewport(
      this.cameraX,
      this.cameraY,
      width,
      height,
      zoom,
      shakeX,
      shakeY,
      TILE_PX
    );

    const visibleTileRange = computeVisibleTileRange(
      this.cameraX,
      this.cameraY,
      width,
      height,
      zoom,
      activeBounds,
      1,
      TILE_PX
    );

    const lightStartTy = activeBounds
      ? Math.max(activeBounds.minTy, visibleTileRange.startTy - 7)
      : visibleTileRange.startTy - 7;
    const lightEndTy = activeBounds
      ? Math.min(activeBounds.maxTy, visibleTileRange.endTy + 7)
      : visibleTileRange.endTy + 7;
    const lightStartTx = activeBounds
      ? Math.max(activeBounds.minTx, visibleTileRange.startTx - 7)
      : visibleTileRange.startTx - 7;
    const lightEndTx = activeBounds
      ? Math.min(activeBounds.maxTx, visibleTileRange.endTx + 7)
      : visibleTileRange.endTx + 7;

    const lightTileRange = {
      startTx: lightStartTx,
      endTx: lightEndTx,
      startTy: lightStartTy,
      endTy: lightEndTy,
    };

    const renderCache = this.createRenderChunkCache(lightTileRange);
    if (!renderCache) return null;

    this.renderFurnaceVisualStates.clear();
    if (this.world.furnaces) {
      for (const key in this.world.furnaces) {
        const comma = key.indexOf(',');
        if (comma < 0) continue;
        const ftx = Number(key.slice(0, comma));
        const fty = Number(key.slice(comma + 1));
        if (
          ftx >= lightStartTx &&
          ftx <= lightEndTx &&
          fty >= lightStartTy &&
          fty <= lightEndTy
        ) {
          this.renderFurnaceVisualStates.set(key, this.getFurnaceVisualState(ftx, fty));
        }
      }
    }

    this.renderCookingPotVisualStates.clear();
    if (this.world.cookingPots) {
      for (const key in this.world.cookingPots) {
        const comma = key.indexOf(',');
        if (comma < 0) continue;
        const ptx = Number(key.slice(0, comma));
        const pty = Number(key.slice(comma + 1));
        if (
          ptx >= lightStartTx &&
          ptx <= lightEndTx &&
          pty >= lightStartTy &&
          pty <= lightEndTy
        ) {
          this.renderCookingPotVisualStates.set(key, this.getCookingPotVisualState(ptx, pty));
        }
      }
    }

    const devCore = isDevModeEnabled() ? this.getCoreCenter() : null;

    return {
      chunkSize: CHUNK_SIZE,
      elapsedTime: this.elapsedTime,
      furnaceVisualTime: this.furnaceVisualTime,
      mouseWorldX: this.mouseWorldX,
      mouseWorldY: this.mouseWorldY,
      camera: {
        width,
        height,
        zoom,
        worldOffsetX,
        worldOffsetY,
        tilePx: TILE_PX,
        visibleTileRange,
        lightTileRange,
        minBoundedTy: activeBounds ? activeBounds.minTy : null,
      },
      chunkCache: renderCache,
      player: {
        x: this.player.x,
        y: this.player.y,
        facingX: this.player.facingX,
        facingY: this.player.facingY,
        walkPhase: this.walkPhase,
        invulnTimer: this.player.invulnTimer,
        guardTimer: this.player.guardTimer,
        swingTimer: this.player.swingTimer,
        swingAngle: this.player.swingAngle,
        heldSlot: this.player.inventory[this.player.selectedHotbar] ?? null,
        lanternId: this.player.equipment.lantern ?? null,
        torchFocusActive: this.torchFocusActive,
      },
      world: {
        coreAwakened: Boolean(this.world.coreAwakened),
        activatedStatues: this.world.activatedStatues,
        crops: this.world.crops,
        skylights: this.skylightsSet,
        tileDamages: this.tileDamages,
        furnaceVisualStates: this.renderFurnaceVisualStates,
        cookingPotVisualStates: this.renderCookingPotVisualStates,
        debugChestTile: devCore ? { tx: devCore.cx + 3, ty: devCore.cy } : null,
        devLightPos: devCore ? { x: devCore.cx + 3.5, y: devCore.cy + 0.5 } : null,
      },
      entities: {
        enemies: this.enemies,
        drops: this.drops,
        placedBombs: this.placedBombs,
        projectiles: this.projectiles,
        particles: this.particles,
        furnaceSmokeParticles: this.furnaceSmokeParticles,
        floatingTexts: this.floatingTexts,
        beardedMerchant: this.getBeardedMerchantPos(),
        cloakedMerchant: this.world.cloakedMerchantUnlocked
          ? this.getCloakedMerchantPos()
          : null,
      },
      isTilePowered: (tx: number, ty: number) => this.isTilePowered(tx, ty),
    };
  }

  public render(ctx: CanvasRenderingContext2D, width: number, height: number) {
    const snapshot = this.buildRenderWorldSnapshot(width, height);
    if (!snapshot) return;
    this.worldRenderer.render(ctx, snapshot);

    // Dev-mode wall verification overlay: shows current pattern and player/wall info
    if (isDevModeEnabled() && this.wallVerificationPattern !== 'none') {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = '#000000';
      ctx.fillRect(10, 10, 420, 110);
      ctx.fillStyle = '#ffffff';
      ctx.font = '14px monospace';
      ctx.textAlign = 'left';
      const lines = [
        `Wall Verification: ${this.wallVerificationPattern}`,
        `Player: (${this.player.x.toFixed(2)}, ${this.player.y.toFixed(2)})`,
        `Camera: (${this.cameraX.toFixed(2)}, ${this.cameraY.toFixed(2)})`,
        `Keys 1-5: single/horizontal/vertical/l-shape/chunk-boundary`,
        `Key 0: clear verification scene`,
      ];
      lines.forEach((line, i) => {
        ctx.fillText(line, 20, 30 + i * 18);
      });
      ctx.restore();
    }
  }

  private getMapTileColor(t: TileType): string {
    if (t === TileType.STONE_FLOOR || t === TileType.RUIN_FLOOR) return '#535e70';
    if (t === TileType.ABYSS_FLOOR || t === TileType.CRYSTAL_FLOOR) return '#2c2559';
    if (t === TileType.SAND_FLOOR) return '#d6b66f';
    if (t === TileType.JUNGLE_FLOOR) return '#2e6b3e';
    if (t === TileType.SEA_FLOOR) return '#204e68';
    if (t === TileType.WOOD_FLOOR || t === TileType.WOOD_BRIDGE) return '#a66938';
    if (t === TileType.STONE_BRIDGE) return '#788496';
    if (t === TileType.SCARLET_FLOOR || t === TileType.SCARLET_BRIDGE) return '#991b1b';
    if (t === TileType.CORAL_FLOOR || t === TileType.CORAL_BRIDGE) return '#b45309';
    if (t === TileType.GALAXITE_FLOOR || t === TileType.GALAXITE_BRIDGE) return '#6b21a8';
    if (t === TileType.GLEAM_FLOOR || t === TileType.GLEAM_BRIDGE) return '#0f766e';
    if (t === TileType.GLASS_FLOOR || t === TileType.GLASS_BRIDGE) return '#67e8f9';
    if (t === TileType.PAINTABLE_FLOOR) return '#cbd5e1';
    if (t === TileType.FREE_FLOORING) return '#d6d3d1';
    if (t === TileType.MEADOW_FLOOR) return '#4d7c0f';
    if (t === TileType.MEADOW_WALL) return '#65a30d';
    if (t === TileType.STRAW_BALE_WALL) return '#ca8a04';
    if (t === TileType.WOVEN_STRAW_FLOOR) return '#d97706';
    if (t === TileType.LIT_FLOOR) return '#67e8f9';
    if (t === TileType.DECORATIVE_TORCH) return '#fde047';
    if (t === TileType.DIG_SPOT) return '#b45309';
    if (t === TileType.GOLD_FLOOR) return '#eab308';
    if (t === TileType.WATER) return '#1d4ed8';
    if (t === TileType.LAVA) return '#f97316';
    if (t === TileType.DIRT_WALL || t === TileType.CLAY_WALL) return '#4a301e';
    if (t === TileType.STONE_WALL || t === TileType.RUIN_WALL) return '#353e4a';
    if (t === TileType.PAINTABLE_WALL) return '#94a3b8';
    if (t === TileType.ABYSS_WALL || t === TileType.CRYSTAL_WALL) return '#1e163b';
    if (t === TileType.SAND_WALL) return '#9e8247';
    if (t === TileType.GRASS_WALL) return '#1f4d2c';
    if (t === TileType.SCARLET_WALL) return '#7f1d1d';
    if (t === TileType.CORAL_WALL || t === TileType.CORAL_ROOT) return '#9a3412';
    if (t === TileType.GALAXITE_WALL) return '#4c1d95';
    if (t === TileType.GLEAM_WALL || t === TileType.GLEAM_ROOT) return '#115e59';
    if (t === TileType.GLASS_WALL) return '#38bdf8';
    if (t === TileType.COPPER_ORE) return '#f97316';
    if (t === TileType.TIN_ORE) return '#7dd3fc';
    if (t === TileType.IRON_ORE) return '#e2e8f0';
    if (t === TileType.GOLD_ORE) return '#facc15';
    if (t === TileType.GEM_ORE) return '#10b981';
    if (t === TileType.SCARLET_ORE) return '#ef4444';
    if (t === TileType.OCTARINE_ORE) return '#38bdf8';
    if (t === TileType.GALAXITE_ORE) return '#a855f7';
    if (t === TileType.SOLARITE_ORE) return '#fde047';
    if (t === TileType.PANDORIUM_ORE) return '#ec4899';
    if (t === TileType.SLIME_GROUND) return '#ea580c';
    if (t === TileType.FLOOR_FIRE) return '#ef4444';
    if (t === TileType.THRONE_WALL) return '#475569';
    if (t === TileType.GREAT_WALL) return '#38bdf8';
    if (t === TileType.GLURCH_SIGIL) return '#fb923c';
    if (t === TileType.GHORM_SIGIL) return '#38bdf8';
    if (t === TileType.THRONE_CREST) return '#c084fc';
    if (t === TileType.GLURCH_STATUE) return '#fb923c';
    if (t === TileType.GHORM_STATUE) return '#38bdf8';
    if (t === TileType.MALUGAZ_STATUE) return '#c084fc';
    if (t === TileType.GLURCH_CHEST) return '#f97316';
    if (t === TileType.GHORM_CHEST) return '#0ea5e9';
    if (t === TileType.MALUGAZ_CHEST) return '#a855f7';
    if (t === TileType.SLIME_OIL_TILE) return '#ea580c';
    if (t === TileType.MYSTERIOUS_IDOL_TILE) return '#38bdf8';
    if (t === TileType.GLURCH_FIGURINE_TILE) return '#fb923c';
    if (t === TileType.TORCH) return '#fde047';
    if (t === TileType.CORE_ALTAR || t === TileType.PORTAL || t === TileType.WAYPOINT) return '#38bdf8';
    if (t === TileType.BED || t === TileType.PET_BED) return '#60a5fa';
    if (this.isChestTile(t) || this.getStationForTile(t) !== null) return '#d97706';
    return '#8c6244';
  }

  private ensureMapColorLut(): Uint32Array {
    if (this.mapColorLut) return this.mapColorLut;
    const lut = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      const hex = this.getMapTileColor(i as TileType);
      const r = parseInt(hex.slice(1, 3), 16) || 0;
      const g = parseInt(hex.slice(3, 5), 16) || 0;
      const b = parseInt(hex.slice(5, 7), 16) || 0;
      lut[i] = r | (g << 8) | (b << 16);
    }
    this.mapColorLut = lut;
    return lut;
  }

  public renderMinimap(canvas: HTMLCanvasElement) {
    if (!this.world) return;
    this.requireChunkWorld('renderMinimap');
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    if (
      !this.minimapOffscreen ||
      this.minimapOffscreen.width !== w ||
      this.minimapOffscreen.height !== h
    ) {
      this.minimapOffscreen = document.createElement('canvas');
      this.minimapOffscreen.width = w;
      this.minimapOffscreen.height = h;
      this.minimapImageData = ctx.createImageData(w, h);
    }
    const offCtx = this.minimapOffscreen.getContext('2d');
    if (!offCtx || !this.minimapImageData) return;

    const lut = this.ensureMapColorLut();
    const data = this.minimapImageData.data;
    const bounds = this.getWorldBounds();
    const activeBounds = this.dynamicWorldBounds ? null : bounds;
    const worldW = bounds.width;
    const { tx: originX, ty: originY } = getMinimapOrigin(this.player.x, this.player.y, w, h);
    const renderCache = this.createMinimapRenderCache(w, h);
    if (!renderCache) return;

    for (let sy = 0; sy < h; sy++) {
      const wy = originY + sy;
      if (activeBounds && (wy < activeBounds.minTy || wy > activeBounds.maxTy)) {
        const rowPixelStart = sy * w * 4;
        for (let sx = 0; sx < w; sx++) {
          const p = rowPixelStart + sx * 4;
          data[p] = 7;
          data[p + 1] = 9;
          data[p + 2] = 15;
          data[p + 3] = 255;
        }
        continue;
      }

      const nty = wy + renderCache.offsetY;
      const cy = Math.floor(nty / CHUNK_SIZE);
      const chunkRowOffset = (nty - cy * CHUNK_SIZE) * CHUNK_SIZE;
      let cachedCx = Number.NaN;
      let cachedChunk: ChunkData | null = null;

      for (let sx = 0; sx < w; sx++) {
        const p = (sy * w + sx) * 4;
        const wx = originX + sx;
        if (activeBounds && (wx < activeBounds.minTx || wx > activeBounds.maxTx)) {
          data[p] = 7;
          data[p + 1] = 9;
          data[p + 2] = 15;
          data[p + 3] = 255;
          continue;
        }
        const ntx = wx + renderCache.offsetX;
        const cx = Math.floor(ntx / CHUNK_SIZE);
        if (cx !== cachedCx) {
          cachedCx = cx;
          cachedChunk = renderCache.getChunk(cx, cy);
        }
        if (!cachedChunk) {
          data[p] = 7;
          data[p + 1] = 9;
          data[p + 2] = 15;
          data[p + 3] = 255;
          continue;
        }
        const localIdx = chunkRowOffset + (ntx - cx * CHUNK_SIZE);
        if (!cachedChunk.explored[localIdx]) {
          data[p] = 7;
          data[p + 1] = 9;
          data[p + 2] = 15;
          data[p + 3] = 255;
          continue;
        }
        const c = lut[cachedChunk.tiles[localIdx]];
        data[p] = c & 0xff;
        data[p + 1] = (c >> 8) & 0xff;
        data[p + 2] = (c >> 16) & 0xff;
        data[p + 3] = 255;
      }
    }
    ctx.putImageData(this.minimapImageData, 0, 0);

    const { cx, cy } = this.getCoreCenter();

    if (isDevModeEnabled()) {
      const dmPos = worldToMinimapPos(cx + 3, cy, originX, originY);
      if (dmPos.x >= 0 && dmPos.x < w && dmPos.y >= 0 && dmPos.y < h) {
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(dmPos.x, dmPos.y, 2, 2);
      }
    }

    // Scanned Boss Overlays on Minimap
    if (this.world.scannedBosses?.ghorm) {
      const orbitR = Math.min(GHORM_ORBIT_RADIUS, Math.floor(worldW * 0.39));
      const coreMini = worldToMinimapPos(cx, cy, originX, originY);
      ctx.save();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.5)';
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.arc(coreMini.x, coreMini.y, orbitR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      const ghorm = this.enemies.find((en) => en.type === EnemyType.BOSS_GHORM);
      const ang = this.world.ghormOrbitAngle ?? 0;
      const gPos = worldToMinimapPos(
        ghorm ? ghorm.x : cx + Math.cos(ang) * orbitR,
        ghorm ? ghorm.y : cy + Math.sin(ang) * orbitR,
        originX,
        originY
      );
      if (gPos.x >= -4 && gPos.x <= w + 4 && gPos.y >= -4 && gPos.y <= h + 4) {
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(Math.round(gPos.x) - 2, Math.round(gPos.y) - 2, 5, 5);
      }
    }

    if (this.world.scannedBosses?.malugaz && this.world.bossSigils?.malugaz) {
      const mPos = worldToMinimapPos(
        this.world.bossSigils.malugaz.tx,
        this.world.bossSigils.malugaz.ty,
        originX,
        originY
      );
      if (mPos.x >= -4 && mPos.x <= w + 4 && mPos.y >= -4 && mPos.y <= h + 4) {
        ctx.fillStyle = '#c084fc';
        ctx.fillRect(mPos.x - 2, mPos.y - 2, 5, 5);
      }
    }

    // Draw Boss markers if explored nearby (checked directly via ChunkRenderCache)
    for (const e of this.enemies) {
      if (e.isBoss) {
        const bx = Math.floor(e.x);
        const by = Math.floor(e.y);
        if (
          bx >= originX - 4 &&
          bx <= originX + w + 4 &&
          by >= originY - 4 &&
          by <= originY + h + 4 &&
          renderCache.isExplored(bx, by)
        ) {
          const bPos = worldToMinimapPos(bx, by, originX, originY);
          if (bPos.x >= -3 && bPos.x <= w + 3 && bPos.y >= -3 && bPos.y <= h + 3) {
            ctx.fillStyle = '#ef4444';
            ctx.fillRect(bPos.x - 2, bPos.y - 2, 5, 5);
          }
        }
      }
    }

    this.lastMinimapChunkLookups = renderCache.chunkLookupCount;

    // Core indicator
    const corePos = worldToMinimapPos(cx, cy, originX, originY);
    if (corePos.x >= -2 && corePos.x <= w + 2 && corePos.y >= -2 && corePos.y <= h + 2) {
      ctx.fillStyle = this.world.coreAwakened ? '#67e8f9' : '#38bdf8';
      ctx.fillRect(corePos.x - 1, corePos.y - 1, 3, 3);
    }

    // Custom Map Pins
    for (const pin of this.world.pins || []) {
      const pinPos = worldToMinimapPos(pin.tx, pin.ty, originX, originY);
      if (pinPos.x >= -2 && pinPos.x <= w + 2 && pinPos.y >= -2 && pinPos.y <= h + 2) {
        ctx.fillStyle = pin.color;
        ctx.fillRect(pinPos.x - 1, pinPos.y - 1, 3, 3);
      }
    }

    // Player blinking marker
    const playerPos = worldToMinimapPos(
      Math.floor(this.player.x),
      Math.floor(this.player.y),
      originX,
      originY
    );
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(playerPos.x - 2, playerPos.y - 2, 4, 4);
    ctx.fillStyle = '#22c55e';
    ctx.fillRect(playerPos.x - 1, playerPos.y - 1, 2, 2);
  }

  public toggleMapPin(tx: number, ty: number) {
    if (!this.dynamicWorldBounds) {
      const bounds = this.getWorldBounds();
      if (tx < bounds.minTx || ty < bounds.minTy || tx > bounds.maxTx || ty > bounds.maxTy) return;
    }
    if (!this.world.pins) this.world.pins = [];

    const existingIdx = this.world.pins.findIndex(
      (p) => Math.hypot(p.tx - tx, p.ty - ty) <= 2.2
    );
    if (existingIdx >= 0) {
      this.world.pins.splice(existingIdx, 1);
      sound.place();
    } else {
      const colors = ['#f43f5e', '#facc15', '#38bdf8', '#a855f7', '#4ade80'];
      const color = colors[this.world.pins.length % colors.length];
      this.world.pins.push({
        id: this.nextId('pin'),
        tx,
        ty,
        color,
      });
      sound.pickup();
    }
    this.saveNow();
  }

  public renderWorldMap(
    canvas: HTMLCanvasElement,
    viewCenterX: number,
    viewCenterY: number,
    zoom: number
  ) {
    if (!this.world) return;
    this.requireChunkWorld('renderWorldMap');
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#06070b';
    ctx.fillRect(0, 0, w, h);

    const bounds = this.getWorldBounds();
    const worldW = bounds.width;
    const mapRender = this.createWorldMapRenderCache(w, h, viewCenterX, viewCenterY, zoom, 1);
    if (!mapRender) return;
    const { tileRange: visRange, cache: renderCache } = mapRender;

    if (visRange.startTx <= visRange.endTx && visRange.startTy <= visRange.endTy) {
      const visW = visRange.endTx - visRange.startTx + 1;
      const visH = visRange.endTy - visRange.startTy + 1;

      if (
        !this.worldMapOffscreen ||
        this.worldMapOffscreen.width !== visW ||
        this.worldMapOffscreen.height !== visH
      ) {
        this.worldMapOffscreen = document.createElement('canvas');
        this.worldMapOffscreen.width = visW;
        this.worldMapOffscreen.height = visH;
        const mCtxInit = this.worldMapOffscreen.getContext('2d');
        if (mCtxInit) {
          this.worldMapImageData = mCtxInit.createImageData(visW, visH);
        }
      }

      const mCtx = this.worldMapOffscreen.getContext('2d');
      if (mCtx && this.worldMapImageData) {
        const lut = this.ensureMapColorLut();
        const data = this.worldMapImageData.data;

        for (let ry = 0; ry < visH; ry++) {
          const wy = visRange.startTy + ry;
          const nty = wy + renderCache.offsetY;
          const cy = Math.floor(nty / CHUNK_SIZE);
          const chunkRowOffset = (nty - cy * CHUNK_SIZE) * CHUNK_SIZE;
          let cachedCx = Number.NaN;
          let cachedChunk: ChunkData | null = null;
          const rowBase = ry * visW;

          for (let rx = 0; rx < visW; rx++) {
            const wx = visRange.startTx + rx;
            const ntx = wx + renderCache.offsetX;
            const cx = Math.floor(ntx / CHUNK_SIZE);
            if (cx !== cachedCx) {
              cachedCx = cx;
              cachedChunk = renderCache.getChunk(cx, cy);
            }
            const p = (rowBase + rx) * 4;
            if (!cachedChunk) {
              data[p] = 6;
              data[p + 1] = 7;
              data[p + 2] = 11;
              data[p + 3] = 255;
              continue;
            }
            const localIdx = chunkRowOffset + (ntx - cx * CHUNK_SIZE);
            if (!cachedChunk.explored[localIdx]) {
              data[p] = 6;
              data[p + 1] = 7;
              data[p + 2] = 11;
              data[p + 3] = 255;
            } else {
              const c = lut[cachedChunk.tiles[localIdx]];
              data[p] = c & 0xff;
              data[p + 1] = (c >> 8) & 0xff;
              data[p + 2] = (c >> 16) & 0xff;
              data[p + 3] = 255;
            }
          }
        }
        mCtx.putImageData(this.worldMapImageData, 0, 0);
        const mapTopLeft = worldToWorldMapScreen(
          visRange.startTx,
          visRange.startTy,
          viewCenterX,
          viewCenterY,
          w,
          h,
          zoom
        );
        ctx.drawImage(
          this.worldMapOffscreen,
          Math.round(mapTopLeft.x),
          Math.round(mapTopLeft.y),
          Math.round(visW * zoom),
          Math.round(visH * zoom)
        );
      }
    }

    const { cx, cy } = this.getCoreCenter();

    // Core Marker
    const coreScreen = worldToWorldMapScreen(
      cx + 0.5,
      cy + 0.5,
      viewCenterX,
      viewCenterY,
      w,
      h,
      zoom
    );
    const coreSx = Math.round(coreScreen.x);
    const coreSy = Math.round(coreScreen.y);
    ctx.fillStyle = this.world.coreAwakened ? '#67e8f9' : '#38bdf8';
    ctx.beginPath();
    ctx.arc(coreSx, coreSy, Math.max(4, zoom * 1.1), 0, Math.PI * 2);
    ctx.fill();

    // Scanned Boss Overlays
    if (this.world.scannedBosses?.ghorm) {
      const orbitR = Math.min(GHORM_ORBIT_RADIUS, Math.floor(worldW * 0.39));
      ctx.save();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.arc(coreSx, coreSy, orbitR * zoom, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      const ghorm = this.enemies.find((en) => en.type === EnemyType.BOSS_GHORM);
      const ang = this.world.ghormOrbitAngle ?? 0;
      const gScreen = worldToWorldMapScreen(
        ghorm ? ghorm.x : cx + Math.cos(ang) * orbitR,
        ghorm ? ghorm.y : cy + Math.sin(ang) * orbitR,
        viewCenterX,
        viewCenterY,
        w,
        h,
        zoom
      );
      const gsx = Math.round(gScreen.x);
      const gsy = Math.round(gScreen.y);
      ctx.fillStyle = '#0ea5e9';
      ctx.beginPath();
      ctx.arc(gsx, gsy, Math.max(5, zoom * 1.3), 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#e0f2fe';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    if (this.world.scannedBosses?.malugaz && this.world.bossSigils?.malugaz) {
      const mScreen = worldToWorldMapScreen(
        this.world.bossSigils.malugaz.tx + 0.5,
        this.world.bossSigils.malugaz.ty + 0.5,
        viewCenterX,
        viewCenterY,
        w,
        h,
        zoom
      );
      const msx = Math.round(mScreen.x);
      const msy = Math.round(mScreen.y);
      ctx.fillStyle = '#a855f7';
      ctx.beginPath();
      ctx.arc(msx, msy, Math.max(5, zoom * 1.3), 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#f3e8ff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // Discovered Bosses (checked directly via ChunkRenderCache)
    for (const e of this.enemies) {
      if (!e.isBoss) continue;
      const bx = Math.floor(e.x);
      const by = Math.floor(e.y);
      if (
        bx < visRange.startTx - 10 ||
        bx > visRange.endTx + 10 ||
        by < visRange.startTy - 10 ||
        by > visRange.endTy + 10
      ) {
        continue;
      }
      if (!renderCache.isExplored(bx, by)) continue;
      const bScreen = worldToWorldMapScreen(e.x, e.y, viewCenterX, viewCenterY, w, h, zoom);
      const bsx = Math.round(bScreen.x);
      const bsy = Math.round(bScreen.y);
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(bsx, bsy, Math.max(5, zoom * 1.3), 0, Math.PI * 2);
      ctx.fill();
    }

    this.lastWorldMapChunkLookups = renderCache.chunkLookupCount;

    // Custom Pins
    for (const pin of this.world.pins || []) {
      const pinScreen = worldToWorldMapScreen(
        pin.tx + 0.5,
        pin.ty + 0.5,
        viewCenterX,
        viewCenterY,
        w,
        h,
        zoom
      );
      const psx = Math.round(pinScreen.x);
      const psy = Math.round(pinScreen.y);
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(psx, psy, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = pin.color;
      ctx.beginPath();
      ctx.arc(psx, psy, 5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Player Position
    const pScreen = worldToWorldMapScreen(
      this.player.x,
      this.player.y,
      viewCenterX,
      viewCenterY,
      w,
      h,
      zoom
    );
    const pSx = Math.round(pScreen.x);
    const pSy = Math.round(pScreen.y);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(pSx, pSy, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#22c55e';
    ctx.beginPath();
    ctx.arc(pSx, pSy, 4, 0, Math.PI * 2);
    ctx.fill();
  }
}
