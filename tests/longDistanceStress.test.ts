// Headless browser shims for GameEngine and storage.ts
const memoryStorage = new Map<string, string>();
const mockLocalStorage = {
  getItem: (key: string) => memoryStorage.get(key) ?? null,
  setItem: (key: string, value: string) => {
    memoryStorage.set(key, value);
  },
  removeItem: (key: string) => {
    memoryStorage.delete(key);
  },
  clear: () => {
    memoryStorage.clear();
  },
};

function createMockCanvas(width: number, height: number) {
  const noop = () => {};
  const grad = { addColorStop: noop };
  const ctx: Record<string, unknown> = {
    imageSmoothingEnabled: false,
    fillStyle: '#000',
    strokeStyle: '#000',
    globalAlpha: 1,
    lineWidth: 1,
    font: '12px sans-serif',
    textAlign: 'left',
    textBaseline: 'top',
    save: noop,
    restore: noop,
    scale: noop,
    translate: noop,
    rotate: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    rect: noop,
    clip: noop,
    arcTo: noop,
    quadraticCurveTo: noop,
    bezierCurveTo: noop,
    ellipse: noop,
    setLineDash: noop,
    fill: noop,
    stroke: noop,
    clearRect: noop,
    fillRect: noop,
    strokeRect: noop,
    drawImage: noop,
    arc: noop,
    fillText: noop,
    strokeText: noop,
    measureText: () => ({ width: 10 }),
    createImageData: (w: number, h: number) => ({
      width: w,
      height: h,
      data: new Uint8ClampedArray(w * h * 4),
    }),
    getImageData: (_x: number, _y: number, w: number, h: number) => ({
      width: w,
      height: h,
      data: new Uint8ClampedArray(w * h * 4),
    }),
    putImageData: noop,
    createRadialGradient: () => grad,
    createLinearGradient: () => grad,
  };

  return {
    width,
    height,
    getContext: () => ctx as unknown as CanvasRenderingContext2D,
  };
}

(globalThis as unknown as { localStorage: typeof mockLocalStorage }).localStorage = mockLocalStorage;
(globalThis as unknown as { window: Record<string, unknown> }).window = {
  localStorage: mockLocalStorage,
  AudioContext: undefined,
  webkitAudioContext: undefined,
  addEventListener: () => {},
  removeEventListener: () => {},
};
(globalThis as unknown as { document: Record<string, unknown> }).document = {
  createElement: () => createMockCanvas(32, 32),
};

import { createDeterministicChunkGenerator } from '../src/game/chunkGenerator';
import { CHUNK_RAW_BYTES, CHUNK_SIZE, ChunkWorld } from '../src/game/chunkWorld';
import { GameEngine } from '../src/game/engine';
import {
  clearInMemoryV2FallbackStore,
  createMemoryV3StoreDriver,
  setCustomV2StoreDriver,
  setCustomV3StoreDriver,
  V3ChunkStoreDriver,
} from '../src/game/indexedDbSaveStore';
import { CropType, GamePhase, TileType } from '../src/game/types';

let passed = 0;
let failed = 0;

function assert(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (!Object.is(actual, expected)) {
    throw new Error(`${message}: expected ${String(expected)}, got ${String(actual)}`);
  }
}

async function runTest(name: string, fn: () => void | Promise<void>): Promise<void> {
  try {
    await fn();
    passed++;
    console.log(`PASS: ${name}`);
  } catch (err) {
    failed++;
    console.error(`FAIL: ${name}`);
    console.error(err);
  }
}

function createEngine(): GameEngine {
  return new GameEngine({
    onHudUpdate: () => {},
    onOpenChest: () => {},
    onOpenCrafting: () => {},
    onGameOver: () => {},
  });
}

function resetStores(v3Driver: V3ChunkStoreDriver | null): void {
  clearInMemoryV2FallbackStore();
  memoryStorage.clear();
  setCustomV2StoreDriver(null);
  setCustomV3StoreDriver(v3Driver);
}

type EngineInternal = {
  openGreatWall: () => void;
  revealAroundPlayer: (radius: number) => void;
  isTileInGeneratedChunk: (tx: number, ty: number) => boolean;
  placedTilesSet: Set<string>;
};

function asInternal(engine: GameEngine): EngineInternal {
  return engine as unknown as EngineInternal;
}

async function main(): Promise<void> {
  try {
    await runTest('1. 8方向(N/S/E/W/NE/NW/SE/SW)で旧境界+500タイル以上(±900以上)への長距離移動が破綻しない', async () => {
      const driver = createMemoryV3StoreDriver();
      resetStores(driver);

      const engine = createEngine();
      engine.initNewWorld();
      const internal = asInternal(engine);
      internal.openGreatWall();
      assertEqual(await engine.saveNowAsync(), true, 'baseline save');

      const cw = engine.getChunkWorld()!;
      const streaming = engine.getChunkStreamingManager()!;
      const mainCanvas = createMockCanvas(1280, 720);
      const miniCanvas = createMockCanvas(160, 160);
      const ctx = mainCanvas.getContext();

      // Test all 8 directions out to distance >= 900 tiles (old border +/-320 + >580 tiles)
      const directions: Array<{ name: string; dx: number; dy: number }> = [
        { name: 'N', dx: 0, dy: -1 },
        { name: 'S', dx: 0, dy: 1 },
        { name: 'E', dx: 1, dy: 0 },
        { name: 'W', dx: -1, dy: 0 },
        { name: 'NE', dx: 1, dy: -1 },
        { name: 'NW', dx: -1, dy: -1 },
        { name: 'SE', dx: 1, dy: 1 },
        { name: 'SW', dx: -1, dy: 1 },
      ];

      for (const dir of directions) {
        let curX = dir.dx * 316 + 0.5;
        let curY = dir.dy * 316 + 0.5;

        // Walk out in 32-tile steps up to +/- 920 tiles (> 600 tiles beyond 320 edge)
        for (let step = 1; step <= 20; step++) {
          const prevCamX = engine.cameraX;
          const prevCamY = engine.cameraY;
          curX += dir.dx * 32;
          curY += dir.dy * 32;
          engine.player.x = curX;
          engine.player.y = curY;

          // Exercise update loop -> camera follow + streaming + lighting/fog + minimap
          engine.update(0.25, GamePhase.PLAYING, 1280, 720);
          engine.updateChunkStreaming(1280, 720, 64);

          const ptx = Math.floor(curX);
          const pty = Math.floor(curY);
          const pcx = Math.floor(ptx / CHUNK_SIZE);
          const pcy = Math.floor(pty / CHUNK_SIZE);

          assertEqual(cw.hasChunk(pcx, pcy), true, `${dir.name} step ${step}: chunk (${pcx},${pcy}) generated`);
          assert(
            Math.hypot(engine.cameraX - curX, engine.cameraY - curY) <
              Math.hypot(prevCamX - curX, prevCamY - curY) + 1e-6 || step === 1,
            `${dir.name} step ${step}: camera tracks player`
          );

          // Render main canvas + minimap cleanly at outer positive & negative coordinates
          engine.render(ctx, 1280, 720);
          engine.renderMinimap(miniCanvas as unknown as HTMLCanvasElement);

          // Distant ungenerated chunk 5000 tiles further must remain ungenerated and return BEDROCK (never DIRT_FLOOR=0)
          const farTx = ptx + (dir.dx || 1) * 5000;
          const farTy = pty + (dir.dy || 1) * 5000;
          assertEqual(internal.isTileInGeneratedChunk(farTx, farTy), false, `${dir.name}: far ungenerated chunk not implicitly created`);
          assertEqual(engine.getTile(farTx, farTy), TileType.BEDROCK, `${dir.name}: ungenerated tile returns BEDROCK, not DIRT_FLOOR`);
        }

        const reachedDist = Math.max(Math.abs(curX), Math.abs(curY));
        assert(reachedDist >= 920, `${dir.name} reached distance >= 920 (actual=${reachedDist})`);
      }

      const m = streaming.getMetrics();
      assert(m.totalGeneratedCount > 100, `generated >100 outer chunks across 8 directions (${m.totalGeneratedCount})`);
      assertEqual(m.failedCount, 0, 'zero failed chunks during 8-direction expedition');
    });

    await runTest('2. 長距離移動中のメモリ検証・LRU回収・legacy400保護・無制限増加しないこと', async () => {
      const driver = createMemoryV3StoreDriver();
      resetStores(driver);

      const engine = createEngine();
      engine.initNewWorld();
      asInternal(engine).openGreatWall();
      assertEqual(await engine.saveNowAsync(), true, 'baseline save');

      const cw = engine.getChunkWorld()!;
      const streaming = engine.getChunkStreamingManager()!;
      const snapshots: Array<{
        stepDist: number;
        loaded: number;
        unloaded: number;
        generated: number;
        restored: number;
        memKB: number;
        queued: number;
        inFlight: number;
        failed: number;
        lruEntriesSize: number;
      }> = [];

      // Create an active metadata-protected chunk along the route at (16, 0) -> tile (520, 8)
      engine.player.x = 520.5;
      engine.player.y = 8.5;
      engine.cameraX = 520.5;
      engine.cameraY = 8.5;
      engine.updateChunkStreaming(1280, 720, 64);
      engine.setTile(520, 8, TileType.CHEST);
      asInternal(engine).placedTilesSet.add('520,8');
      engine.world.chests['520,8'] = {
        key: '520,8',
        slots: [{ itemId: 'scarlet_ore', count: 5 }, ...Array(19).fill(null)],
      };

      // Walk 3,200+ tiles east and 2,400+ tiles west-northwest in streaming steps
      const route: Array<[number, number, number]> = [];
      for (let x = 400; x <= 2800; x += 96) {
        route.push([x + 0.5, 8.5, x]);
      }
      for (let x = 0; x >= -2400; x -= 96) {
        route.push([x + 0.5, -Math.abs(x) * 0.5 + 0.5, Math.abs(x) + 2800]);
      }

      for (let idx = 0; idx < route.length; idx++) {
        const [px, py, distLabel] = route[idx];
        engine.player.x = px;
        engine.player.y = py;
        engine.cameraX = px;
        engine.cameraY = py;
        // Clear pending restores/evictions smoothly across ticks
        for (let sub = 0; sub < 3; sub++) {
          engine.updateChunkStreaming(1280, 720, 32);
          await engine.evictChunksOverBudgetAsync();
        }

        if (idx % 6 === 0 || idx === route.length - 1) {
          const metrics = streaming.getMetrics();
          const lruMapSize = (streaming as unknown as { lruEntries: Map<string, unknown> }).lruEntries.size;
          snapshots.push({
            stepDist: distLabel,
            loaded: metrics.loadedChunkCount,
            unloaded: metrics.totalUnloadedCount,
            generated: metrics.totalGeneratedCount,
            restored: metrics.totalRestoredFromIdbCount,
            memKB: Math.round(metrics.estimatedMemoryBytes / 1024),
            queued: metrics.queuedCount,
            inFlight: metrics.generatingCount + metrics.restoringCount,
            failed: metrics.failedCount,
            lruEntriesSize: lruMapSize,
          });
        }
      }

      console.log('Memory telemetry across expedition:', JSON.stringify(snapshots));

      const finalMetrics = streaming.getMetrics();
      const budget = finalMetrics.lastMemoryPolicy.maxLoadedChunks;
      const lruEntriesFinal = (streaming as unknown as { lruEntries: Map<string, unknown> }).lruEntries.size;
      const evalMapSize = (streaming as unknown as { lastEvaluatedStates: Map<string, unknown> }).lastEvaluatedStates.size;

      // Verify bounded memory despite hundreds of visited chunks
      assert(finalMetrics.totalGeneratedCount >= 200, `generated >= 200 outer chunks (${finalMetrics.totalGeneratedCount})`);
      assert(finalMetrics.totalUnloadedCount >= 100, `LRU unloaded >= 100 chunks (${finalMetrics.totalUnloadedCount})`);
      assert(
        finalMetrics.loadedChunkCount <= budget + 16,
        `loaded chunks remained bounded near budget (${finalMetrics.loadedChunkCount} <= ${budget + 16})`
      );
      assert(
        finalMetrics.estimatedMemoryBytes <= (budget + 16) * CHUNK_RAW_BYTES,
        'estimated memory bytes remained bounded'
      );
      // Verify LRU tracking structures did not leak unloaded entries
      assertEqual(lruEntriesFinal, finalMetrics.loadedChunkCount, 'lruEntries size tracks only loaded chunks (no leak)');
      assertEqual(evalMapSize, finalMetrics.loadedChunkCount, 'lastEvaluatedStates size tracks only loaded chunks (no leak)');
      assertEqual(finalMetrics.failedCount, 0, 'zero failed chunks');

      // Legacy400 and metadata-protected chunk (16,0) must NEVER be evicted
      assertEqual(cw.hasChunk(0, 0), true, 'legacy core chunk (0,0) protected');
      assertEqual(cw.hasChunk(-10, -10), true, 'legacy NW corner chunk (-10,-10) protected');
      assertEqual(cw.hasChunk(9, 9), true, 'legacy SE corner chunk (9,9) protected');
      assertEqual(cw.hasChunk(16, 0), true, 'metadata-protected chunk (16,0) not evicted');
      assertEqual(engine.getTile(520, 8), TileType.CHEST, 'chest preserved in (16,0)');
    });

    await runTest('3. 長距離移動後の再訪問でタイル・床・探索・鉱石・チェスト・設備・作物が完全復元される', async () => {
      const driver = createMemoryV3StoreDriver();
      resetStores(driver);

      const engine = createEngine();
      engine.initNewWorld();
      asInternal(engine).openGreatWall();
      assertEqual(await engine.saveNowAsync(), true, 'baseline save');
      const cw = engine.getChunkWorld()!;
      const streaming = engine.getChunkStreamingManager()!;

      // Target A: negative outer chunk (-28, -24) -> tile (-890, -760), clean terrain/floor/explored/ore edits
      engine.player.x = -890.5;
      engine.player.y = -760.5;
      engine.cameraX = engine.player.x;
      engine.cameraY = engine.player.y;
      engine.updateChunkStreaming(1280, 720, 64);

      engine.setTile(-890, -760, TileType.CRYSTAL_WALL);
      engine.setTile(-889, -760, TileType.GALAXITE_ORE);
      engine.setBaseFloor(-890, -760, TileType.CORAL_FLOOR);
      engine.setTile(-888, -760, TileType.DIRT_FLOOR); // wall destruction / floor reveal
      engine.setBaseFloor(-888, -760, TileType.LIT_FLOOR);
      engine.setExplored(-890, -760, true);
      engine.setExplored(-888, -760, true);

      // Target B: positive outer chunk (26, -18) -> tile (840, -570) with chest, furnace, crop (protected metadata)
      engine.player.x = 840.5;
      engine.player.y = -570.5;
      engine.cameraX = engine.player.x;
      engine.cameraY = engine.player.y;
      engine.updateChunkStreaming(1280, 720, 64);

      engine.setTile(840, -570, TileType.CHEST);
      asInternal(engine).placedTilesSet.add('840,-570');
      engine.world.chests['840,-570'] = {
        key: '840,-570',
        slots: [{ itemId: 'octarine_ore', count: 14 }, ...Array(19).fill(null)],
      };
      engine.setTile(841, -570, TileType.FURNACE);
      asInternal(engine).placedTilesSet.add('841,-570');
      if (!engine.world.furnaces) engine.world.furnaces = {};
      engine.world.furnaces['841,-570'] = {
        key: '841,-570',
        station: 'FURNACE',
        input: { itemId: 'gold_ore', count: 3 },
        output: { itemId: 'gold_ingot', count: 2 },
        progress: 0.4,
      };
      engine.setTile(842, -570, TileType.TILLED_SOIL);
      asInternal(engine).placedTilesSet.add('842,-570');
      engine.world.crops['842,-570'] = {
        tx: 842,
        ty: -570,
        type: CropType.GLOW_TULIP,
        progress: 0.5,
        stage: 1,
      };

      // Travel far away to (1800, 1800) and unload Target A safely via LRU
      engine.player.x = 1800.5;
      engine.player.y = 1800.5;
      engine.cameraX = 1800.5;
      engine.cameraY = 1800.5;
      engine.updateChunkStreaming(1280, 720, 64);

      const unloadA = await engine.unloadChunkSafelyAsync(-28, -24);
      assertEqual(unloadA.unloaded, true, 'Target A (-28,-24) safely unloaded');
      assertEqual(cw.hasChunk(-28, -24), false, 'Target A evicted from RAM');
      assertEqual(streaming.getChunkLifecycleState(-28, -24), 'UNLOADED', 'Target A lifecycle UNLOADED');
      // Target B has live chest/furnace/crop metadata, so unload is safely blocked
      const unloadB = await engine.unloadChunkSafelyAsync(26, -18);
      assertEqual(unloadB.unloaded, false, 'Target B (26,-18) protected by persistent metadata');

      // Revisit Target A via streaming + async restore
      engine.player.x = -890.5;
      engine.player.y = -760.5;
      engine.cameraX = engine.player.x;
      engine.cameraY = engine.player.y;
      const summary = engine.updateChunkStreaming(1280, 720, 64)!;
      assert(
        summary.pendingRestoreKeys.some((r) => r.cx === -28 && r.cy === -24),
        'revisiting Target A schedules async IndexedDB restore instead of regeneration'
      );

      const restored = await engine.resolveChunkAsync(-28, -24);
      assertEqual(restored.source, 'INDEXED_DB', 'Target A restored from IndexedDB');
      assertEqual(engine.getTile(-890, -760), TileType.CRYSTAL_WALL, 'placed wall restored');
      assertEqual(engine.getTile(-889, -760), TileType.GALAXITE_ORE, 'ore restored');
      assertEqual(engine.getBaseFloor(-890, -760), TileType.CORAL_FLOOR, 'baseFloor restored');
      assertEqual(engine.getTile(-888, -760), TileType.DIRT_FLOOR, 'cleared tile stayed cleared');
      assertEqual(engine.getBaseFloor(-888, -760), TileType.LIT_FLOOR, 'lit floor restored');
      assertEqual(engine.isExplored(-890, -760), true, 'explored state restored');
      assertEqual(engine.isExplored(-888, -760), true, 'explored state 2 restored');

      // Verify Target B metadata remained intact
      assertEqual(engine.world.chests['840,-570']?.slots[0]?.count, 14, 'outer chest preserved');
      assertEqual(engine.world.furnaces?.['841,-570']?.output?.itemId, 'gold_ingot', 'outer furnace preserved');
      assertEqual(engine.world.crops['842,-570']?.type, CropType.GLOW_TULIP, 'outer crop preserved');
    });

    await runTest('4. アンロード済みチャンクを含むセーブ→リロード→ロード→再訪問で全変更が保持される', async () => {
      const driver = createMemoryV3StoreDriver();
      resetStores(driver);

      // Step 1: Start inside 640x640 and open Great Wall (flush its background save first)
      const engineA = createEngine();
      engineA.initNewWorld();
      asInternal(engineA).openGreatWall();
      assertEqual(await engineA.flushPendingSaves(), true, 'baseline openGreatWall save settled');

      // Step 2-3: Move outside old bounds and modify multiple outer chunks
      const edits: Array<{ px: number; py: number; tx: number; ty: number; tile: TileType; floor: TileType }> = [
        { px: -620.5, py: 455.5, tx: -620, ty: 455, tile: TileType.SCARLET_WALL, floor: TileType.SCARLET_FLOOR },
        { px: 710.5, py: -600.5, tx: 710, ty: -600, tile: TileType.GLASS_WALL, floor: TileType.GLASS_FLOOR },
        { px: 965.5, py: 965.5, tx: 965, ty: 965, tile: TileType.GALAXITE_WALL, floor: TileType.GOLD_FLOOR },
      ];
      for (const e of edits) {
        engineA.player.x = e.px;
        engineA.player.y = e.py;
        engineA.cameraX = e.px;
        engineA.cameraY = e.py;
        engineA.updateChunkStreaming(1280, 720, 64);
        engineA.setBaseFloor(e.tx, e.ty, e.floor);
        engineA.setTile(e.tx, e.ty, e.tile);
        engineA.setExplored(e.tx, e.ty, true);
      }

      // Step 4: Unload two edited outer chunks BEFORE manual save (player standing at 3rd chunk (30,30))
      const u1 = await engineA.unloadChunkSafelyAsync(-20, 14);
      const u2 = await engineA.unloadChunkSafelyAsync(22, -19);
      assertEqual(u1.unloaded, true, `chunk (-20,14) unloaded prior to manual save (${u1.abortedReason ?? 'ok'})`);
      assertEqual(u2.unloaded, true, `chunk (22,-19) unloaded prior to manual save (${u2.abortedReason ?? 'ok'})`);

      // Step 5: Manual save while (-20,14) and (22,-19) are UNLOADED and (30,30) is dirty in RAM
      assertEqual(await engineA.saveNowAsync(), true, 'manual save succeeds with unloaded chunks');

      // Verify manifest persistedChunkKeys retains BOTH unloaded chunks and active chunk
      const rawManifest = driver.getManifestRawInternal() as { persistedChunkKeys: string[] };
      assert(rawManifest.persistedChunkKeys.includes('-20,14'), 'manifest retains unloaded (-20,14)');
      assert(rawManifest.persistedChunkKeys.includes('22,-19'), 'manifest retains unloaded (22,-19)');
      assert(rawManifest.persistedChunkKeys.includes('30,30'), 'manifest includes dirty active (30,30)');

      // Step 6-7: Simulate full reload into fresh GameEngine
      const engineB = createEngine();
      assertEqual(await engineB.loadSavedWorldAsync(), true, 'reload loadSavedWorldAsync succeeds');
      assertEqual(engineB.getLastLoadResult()?.status, 'OK_V3', 'status OK_V3');

      // Step 8-9: Return to all 3 outer chunks (pumping async restore on revisit) and verify tiles, floors, explored
      for (const e of edits) {
        engineB.player.x = e.px;
        engineB.player.y = e.py;
        engineB.cameraX = e.px;
        engineB.cameraY = e.py;
        for (let tick = 0; tick < 6; tick++) {
          engineB.updateChunkStreaming(1280, 720, 64);
          await new Promise((r) => setTimeout(r, 0));
        }
        assertEqual(engineB.getTile(e.tx, e.ty), e.tile, `reloaded tile at (${e.tx},${e.ty})`);
        assertEqual(engineB.getBaseFloor(e.tx, e.ty), e.floor, `reloaded floor at (${e.tx},${e.ty})`);
        assertEqual(engineB.isExplored(e.tx, e.ty), true, `reloaded explored at (${e.tx},${e.ty})`);
      }
    });

    await runTest('5. 決定論的生成(負座標・チャンク境界・生成順非依存・再生成・保存変更の上書き防止)', async () => {
      const driver = createMemoryV3StoreDriver();
      resetStores(driver);

      const seed = 987654321;
      const coords: Array<[number, number]> = [
        [-25, -31],
        [-24, -31], // seam neighbor
        [-11, 0],
        [15, 15],
        [16, 15], // seam neighbor
      ];

      // Instance A generates in forward order
      const cwA = new ChunkWorld(seed, { generator: createDeterministicChunkGenerator() });
      for (const [cx, cy] of coords) {
        cwA.createChunk(cx, cy);
      }

      // Instance B generates in reversed order
      const cwB = new ChunkWorld(seed, { generator: createDeterministicChunkGenerator() });
      for (const [cx, cy] of [...coords].reverse()) {
        cwB.createChunk(cx, cy);
      }

      for (const [cx, cy] of coords) {
        const a = cwA.getChunk(cx, cy)!;
        const b = cwB.getChunk(cx, cy)!;
        for (let i = 0; i < a.tiles.length; i++) {
          assertEqual(a.tiles[i], b.tiles[i], `order-independent tile (${cx},${cy})[${i}]`);
          assertEqual(a.baseFloors[i], b.baseFloors[i], `order-independent floor (${cx},${cy})[${i}]`);
        }
      }

      // Engine instance: compare initial generation vs unpersisted unload+regen vs IDB edit protection
      const engine = createEngine();
      engine.initNewWorld();
      const engSeed = engine.world.seed;
      const cwEng = engine.getChunkWorld()!;

      const refCw = new ChunkWorld(engSeed, { generator: createDeterministicChunkGenerator() });
      const refChunk = refCw.createChunk(-25, -31);

      const resGen = await engine.resolveChunkAsync(-25, -31);
      assertEqual(resGen.source, 'GENERATOR', 'first resolve uses GENERATOR');
      for (let i = 0; i < refChunk.tiles.length; i++) {
        assertEqual(resGen.chunk.tiles[i], refChunk.tiles[i], `first gen matches reference (${i})`);
      }

      // Unload unpersisted chunk & regenerate
      cwEng.unloadChunk(-25, -31);
      const resRegen = await engine.resolveChunkAsync(-25, -31);
      assertEqual(resRegen.source, 'GENERATOR', 'unpersisted unload regens via GENERATOR');
      for (let i = 0; i < refChunk.tiles.length; i++) {
        assertEqual(resRegen.chunk.tiles[i], refChunk.tiles[i], `regen matches reference (${i})`);
      }

      // Edit tile, save to IDB, unload, revisit -> IDB edit must NEVER be overwritten by generator!
      const editTx = -25 * CHUNK_SIZE + 5;
      const editTy = -31 * CHUNK_SIZE + 7;
      engine.setTile(editTx, editTy, TileType.TORCH);
      assertEqual(await engine.saveNowAsync(), true, 'save baseline + edited (-25,-31)');
      const unloadRes = await engine.unloadChunkSafelyAsync(-25, -31);
      assertEqual(unloadRes.unloaded, true, 'edited (-25,-31) unloaded cleanly');

      const resIdb = await engine.resolveChunkAsync(-25, -31);
      assertEqual(resIdb.source, 'INDEXED_DB', 'restored from INDEXED_DB');
      assertEqual(engine.getTile(editTx, editTy), TileType.TORCH, 'saved custom edit NOT overwritten by deterministic gen');
    });

    await runTest('6. 遅延非同期ドライバ下での競合(重複生成・重複復元・保存中変異・アンロード中止・破損復旧・キュー整合)', async () => {
      let failChunkRead = false;
      let onChunkReadHook: ((chunkKey: string) => void) | null = null;
      const baseDriver = createMemoryV3StoreDriver({
        delayMs: 8,
        simulateReadError: ({ op, chunkKey }) => {
          if (failChunkRead && op === 'chunk' && chunkKey === '-19,-19') {
            return new Error('Transient simulated IDB read failure');
          }
          return null;
        },
      });
      const driver: V3ChunkStoreDriver = {
        ...baseDriver,
        readChunk: async (worldId, chunkKey) => {
          const res = await baseDriver.readChunk(worldId, chunkKey);
          onChunkReadHook?.(chunkKey);
          return res;
        },
      };
      resetStores(driver);

      const engine = createEngine();
      engine.initNewWorld();
      asInternal(engine).openGreatWall();
      assertEqual(await engine.flushPendingSaves(), true, 'openGreatWall save settled');
      assertEqual(await engine.saveNowAsync(), true, 'baseline save succeeds');

      const cw = engine.getChunkWorld()!;
      const streaming = engine.getChunkStreamingManager()!;

      // 6A. Coalesced concurrent chunk generation
      const beforeMetrics = streaming.getMetrics();
      const genPromises = Array.from({ length: 8 }, () => streaming.requestChunkAsync(-19, -19));
      const genOutcomes = await Promise.all(genPromises);
      const afterMetrics = streaming.getMetrics();
      assertEqual(new Set(genOutcomes).size, 1, '8 concurrent requests share single coalesced outcome object');
      assertEqual(genOutcomes[0].status, 'GENERATED', 'coalesced outcome status is GENERATED');
      assertEqual(afterMetrics.totalGeneratedCount, beforeMetrics.totalGeneratedCount + 1, 'chunk generated once');
      assertEqual(
        afterMetrics.deduplicatedRequestCount,
        beforeMetrics.deduplicatedRequestCount + 7,
        '7 duplicate concurrent requests coalesced'
      );

      // 6B. Mid-save mutation keeps chunk dirty and retries cleanly
      engine.setTile(-19 * CHUNK_SIZE + 1, -19 * CHUNK_SIZE + 1, TileType.IRON_ORE);
      const savePromise = engine.saveNowAsync();
      // Mutate SAME chunk while async write is delayed in-flight!
      engine.setTile(-19 * CHUNK_SIZE + 2, -19 * CHUNK_SIZE + 2, TileType.GOLD_ORE);
      assertEqual(await savePromise, true, 'save with mid-flight mutation succeeds after retry');
      assertEqual(cw.isChunkDirty(-19, -19), false, 'mid-flight retry flushed latest revision cleanly');

      // 6C. Concurrent unload calls coalesce + stale ChunkRenderCache invalidated
      const staleCache = engine.createRenderChunkCache({
        startTx: -19 * CHUNK_SIZE,
        endTx: -19 * CHUNK_SIZE + 10,
        startTy: -19 * CHUNK_SIZE,
        endTy: -19 * CHUNK_SIZE + 10,
      })!;
      assertEqual(staleCache.readTileSample(-19 * CHUNK_SIZE + 2, -19 * CHUNK_SIZE + 2).generated, true, 'cache valid pre-unload');

      const [uA, uB] = await Promise.all([
        engine.unloadChunkSafelyAsync(-19, -19),
        engine.unloadChunkSafelyAsync(-19, -19),
      ]);
      assertEqual(uA.unloaded, true, 'first unload succeeded');
      assertEqual(uB.unloaded, true, 'coalesced second unload returned same result');
      assertEqual(staleCache.getChunk(-19, -19), null, 'stale ChunkRenderCache invalidated after unload');
      assertEqual(staleCache.readTileSample(-19 * CHUNK_SIZE + 2, -19 * CHUNK_SIZE + 2).generated, false, 'stale sample safely reports not generated');

      // 6D. FAILED state protection & recovery + coalesced concurrent restore
      failChunkRead = true;
      let threw = false;
      try {
        await engine.resolveChunkAsync(-19, -19);
      } catch {
        threw = true;
      }
      assertEqual(threw, true, 'transient IDB failure threw cleanly');
      assertEqual(streaming.getChunkLifecycleState(-19, -19), 'FAILED', 'chunk marked FAILED without generator overwrite');
      assertEqual(cw.hasChunk(-19, -19), false, 'chunk not generated over failed persisted record');

      // Clear transient fault and retry concurrent restores
      failChunkRead = false;
      streaming.clearChunkFailure(-19, -19);
      const [r1, r2, r3] = await Promise.all([
        engine.resolveChunkAsync(-19, -19),
        engine.resolveChunkAsync(-19, -19),
        engine.resolveChunkAsync(-19, -19),
      ]);
      assertEqual(r1.chunk, r2.chunk, 'concurrent restores return identical ChunkData ref');
      assertEqual(r2.chunk, r3.chunk, 'concurrent restores coalesced');
      assertEqual(engine.getTile(-19 * CHUNK_SIZE + 2, -19 * CHUNK_SIZE + 2), TileType.GOLD_ORE, 'recovered chunk retained latest post-mutation tile');
      assertEqual(streaming.getChunkLifecycleState(-19, -19), 'READY', 'recovered to READY');

      // 6E-1. Abort unload if batch save is in-flight (SAVE_IN_FLIGHT)
      cw.createChunk(-22, -22);
      engine.setTile(-22 * CHUNK_SIZE + 3, -22 * CHUNK_SIZE + 3, TileType.OCTARINE_ORE);
      const inFlightBatchSave = engine.saveNowAsync();
      const abortSaveInFlight = await engine.unloadChunkSafelyAsync(-22, -22);
      assertEqual(abortSaveInFlight.unloaded, false, 'unload rejected while saveNowAsync is in flight');
      assertEqual(abortSaveInFlight.abortedReason, 'NOT_ELIGIBLE', 'aborted reason NOT_ELIGIBLE');
      assert(
        Boolean(abortSaveInFlight.blockedReasons?.includes('SAVE_IN_FLIGHT')),
        'blockedReasons includes SAVE_IN_FLIGHT'
      );
      assertEqual(await inFlightBatchSave, true, 'in-flight batch save finished cleanly');

      // 6E-2. Abort unload if revision mutates right after post-save confirmation read (REVISION_CHANGED_AFTER_SAVE)
      onChunkReadHook = (chunkKey) => {
        if (chunkKey === '-22,-22') {
          onChunkReadHook = null;
          engine.setTile(-22 * CHUNK_SIZE + 4, -22 * CHUNK_SIZE + 4, TileType.SCARLET_ORE);
        }
      };
      const abortRevRes = await engine.unloadChunkSafelyAsync(-22, -22);
      onChunkReadHook = null;
      assertEqual(abortRevRes.unloaded, false, 'unload aborted when chunk mutated during read confirmation');
      assertEqual(abortRevRes.abortedReason, 'REVISION_CHANGED_AFTER_SAVE', 'aborted reason REVISION_CHANGED_AFTER_SAVE');
      assertEqual(engine.getTile(-22 * CHUNK_SIZE + 4, -22 * CHUNK_SIZE + 4), TileType.SCARLET_ORE, 'post-mutation edit kept intact');

      // 6E-3. Immediate revisit right after clean unload restores saved edit
      const cleanUnload22 = await engine.unloadChunkSafelyAsync(-22, -22);
      assertEqual(cleanUnload22.unloaded, true, '(-22,-22) cleanly unloaded after mutation saved');
      const immediateRevisit = await engine.resolveChunkAsync(-22, -22);
      assertEqual(immediateRevisit.source, 'INDEXED_DB', 'immediate revisit restored from IndexedDB');
      assertEqual(engine.getTile(-22 * CHUNK_SIZE + 4, -22 * CHUNK_SIZE + 4), TileType.SCARLET_ORE, 'immediate revisit retained latest tile');

      // 6E-4. Abort unload if player returns mid-unload (ACTIVITY_REAPPEARED)
      const uAbortPlayer = engine.unloadChunkSafelyAsync(-19, -19);
      engine.player.x = -19 * CHUNK_SIZE + 2.5;
      engine.player.y = -19 * CHUNK_SIZE + 2.5;
      engine.cameraX = engine.player.x;
      engine.cameraY = engine.player.y;
      const abortPlayerRes = await uAbortPlayer;
      assertEqual(abortPlayerRes.unloaded, false, 'unload aborted when player moved near chunk mid-flight');
      assertEqual(abortPlayerRes.abortedReason, 'ACTIVITY_REAPPEARED', 'aborted reason ACTIVITY_REAPPEARED');
      assert(cw.hasChunk(-19, -19), 'chunk remained in memory on abort');

      // 6E-5. Move back to core, test multi-chunk pendingRestoreKeys drain (>4 chunks)
      engine.player.x = 0.5;
      engine.player.y = 2.5;
      engine.cameraX = 0.5;
      engine.cameraY = 2.5;
      engine.updateChunkStreaming(1280, 720, 64);

      const blockCoords: Array<[number, number]> = [];
      for (let cy = 20; cy <= 21; cy++) {
        for (let cx = 20; cx <= 22; cx++) {
          blockCoords.push([cx, cy]);
          cw.createChunk(cx, cy);
          engine.setTile(cx * CHUNK_SIZE + 4, cy * CHUNK_SIZE + 4, TileType.SOLARITE_ORE);
        }
      }
      assertEqual(await engine.saveNowAsync(), true, 'save 6 outer block chunks');
      for (const [cx, cy] of blockCoords) {
        const ur = await engine.unloadChunkSafelyAsync(cx, cy);
        assertEqual(ur.unloaded, true, `unloaded block chunk (${cx},${cy})`);
      }

      // Teleport back to center of the 6 unloaded persisted chunks and pump ticks + async waits
      engine.player.x = 21 * CHUNK_SIZE + 16;
      engine.player.y = 20 * CHUNK_SIZE + 16;
      engine.cameraX = engine.player.x;
      engine.cameraY = engine.player.y;
      for (let tick = 0; tick < 12; tick++) {
        engine.updateChunkStreaming(1280, 720, 64);
        await new Promise((r) => setTimeout(r, 14));
      }
      for (const [cx, cy] of blockCoords) {
        assertEqual(cw.hasChunk(cx, cy), true, `pendingRestoreKeys restored (${cx},${cy})`);
        assertEqual(
          engine.getTile(cx * CHUNK_SIZE + 4, cy * CHUNK_SIZE + 4),
          TileType.SOLARITE_ORE,
          `restored ore intact in (${cx},${cy})`
        );
      }

      // 6F. Simultaneous queue saturation: single chunk saves + batch saves + flushPendingSaves
      engine.setTile(21 * CHUNK_SIZE + 1, 20 * CHUNK_SIZE + 1, TileType.TORCH);
      const q1 = engine.saveChunkAsync(21, 20);
      const q2 = engine.saveNowAsync();
      engine.setTile(22 * CHUNK_SIZE + 1, 21 * CHUNK_SIZE + 1, TileType.TORCH);
      const q3 = engine.saveNowAsync();
      const [ok1, ok2, ok3, flushed] = await Promise.all([q1, q2, q3, engine.flushPendingSaves()]);
      assert(ok1 && ok2 && ok3 && flushed, 'concurrent save queue drained cleanly without deadlock');
      assertEqual(cw.getDirtyChunks().length, 0, 'all dirty chunks flushed clean');
      const finalM = streaming.getMetrics();
      assertEqual(finalM.queuedCount, 0, 'queuedCount drained cleanly');
      assertEqual(finalM.generatingCount, 0, 'no leaked generating entries');
      assertEqual(finalM.restoringCount, 0, 'no leaked restoring entries');
      assertEqual(finalM.failedCount, 0, 'no lingering failed entries');
    });

    await runTest('7. メモリ上限超過かつアンロード不可チャンクのみ時の毎フレームLRU再スキャン抑制', async () => {
      const driver = createMemoryV3StoreDriver();
      resetStores(driver);

      const engine = createEngine();
      engine.initNewWorld();
      asInternal(engine).openGreatWall();
      assertEqual(await engine.saveNowAsync(), true, 'baseline save');

      const cw = engine.getChunkWorld()!;
      const streaming = engine.getChunkStreamingManager()!;
      const budget = streaming.getMetrics().lastMemoryPolicy.maxLoadedChunks;

      // Fill slightly above budget with chest-protected chunks so 0 chunks are evictable
      let cx = 20;
      while (cw.getLoadedChunkCount() <= budget + 4) {
        const tx = cx * CHUNK_SIZE + 1;
        const ty = 20 * CHUNK_SIZE + 1;
        cw.createChunk(cx, 20);
        engine.setTile(tx, ty, TileType.CHEST);
        const key = `${tx},${ty}`;
        asInternal(engine).placedTilesSet.add(key);
        engine.world.chests[key] = { key, slots: Array(20).fill(null) };
        cx++;
      }

      let evictCalls = 0;
      const origEvict = engine.evictChunksOverBudgetAsync.bind(engine);
      (engine as unknown as { evictChunksOverBudgetAsync: typeof origEvict }).evictChunksOverBudgetAsync = async (
        maxEvictions?: number
      ) => {
        evictCalls++;
        return origEvict(maxEvictions);
      };

      // Simulate 10 consecutive streaming frames within <500ms while over budget with 0 evictable chunks
      for (let f = 0; f < 10; f++) {
        engine.updateChunkStreaming(1280, 720, 64);
        await new Promise((r) => setTimeout(r, 5));
      }
      assertEqual(evictCalls, 1, 'zero-progress auto-evict ran once and cooled down across subsequent ticks');

      // Direct explicit call must never be suppressed by background cooldown
      await engine.evictChunksOverBudgetAsync();
      assertEqual(evictCalls, 2, 'explicit evictChunksOverBudgetAsync call still executes immediately');
    });
  } finally {
    resetStores(null);
  }

  console.log(`\nSummary: ${passed} passed, ${failed} failed.`);
  if (failed > 0) {
    process.exit(1);
  }
}

void main();
