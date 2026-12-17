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

function createMockCanvasContext(): CanvasRenderingContext2D {
  const noop = () => {};
  const grad = { addColorStop: noop };
  return {
    save: noop,
    restore: noop,
    scale: noop,
    translate: noop,
    rotate: noop,
    fillRect: noop,
    strokeRect: noop,
    clearRect: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    arc: noop,
    arcTo: noop,
    ellipse: noop,
    quadraticCurveTo: noop,
    bezierCurveTo: noop,
    rect: noop,
    clip: noop,
    fill: noop,
    stroke: noop,
    drawImage: noop,
    fillText: noop,
    strokeText: noop,
    createRadialGradient: () => grad,
    createLinearGradient: () => grad,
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
    measureText: () => ({ width: 10 }),
    imageSmoothingEnabled: false,
    fillStyle: '#000',
    strokeStyle: '#000',
    globalAlpha: 1,
    lineWidth: 1,
    font: '12px sans-serif',
    textAlign: 'left',
    textBaseline: 'top',
  } as unknown as CanvasRenderingContext2D;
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
  createElement: () => ({
    width: 32,
    height: 32,
    getContext: () => createMockCanvasContext(),
  }),
};

import { createDeterministicChunkGenerator } from '../src/game/chunkGenerator';
import {
  ChunkStreamingManager,
  computeChunkMemoryPolicy,
  computeStreamingRadii,
  isLegacy400Chunk,
} from '../src/game/chunkStreaming';
import { CHUNK_RAW_BYTES, CHUNK_SIZE, ChunkWorld, getChunkKey } from '../src/game/chunkWorld';
import { GameEngine } from '../src/game/engine';
import {
  clearInMemoryV2FallbackStore,
  createMemoryV3StoreDriver,
  setCustomV2StoreDriver,
  setCustomV3StoreDriver,
  StoredChunkRecordV3,
  V3ChunkStoreDriver,
} from '../src/game/indexedDbSaveStore';
import { LEGACY_CORE_X, LEGACY_CORE_Y } from '../src/game/legacyWorldAdapter';
import {
  buildSerializedSaveV2,
  ChunkEncodeCache,
  ChunkPersistenceCorruptionError,
  parseAndRestoreSaveV2,
  SAVE_KEY,
} from '../src/game/storage';
import { EnemyType, TileType } from '../src/game/types';
import { generateWorld } from '../src/game/worldGen';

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

async function main(): Promise<void> {
  try {
    await runTest('1. 遠いクリーンチャンクが安全にアンロードされUNLOADEDへ遷移する', async () => {
      const driver = createMemoryV3StoreDriver();
      resetStores(driver);

      const engine = createEngine();
      engine.initNewWorld();
      engine.setDynamicWorldBoundsEnabled(true);
      assertEqual(await engine.saveNowAsync(), true, 'baseline v3 save succeeds');

      const cw = engine.getChunkWorld()!;
      const streaming = engine.getChunkStreamingManager()!;
      cw.createChunk(15, 15);
      streaming.touchChunkAccess(15, 15);

      engine.updateChunkStreaming(1280, 720, 0);
      assertEqual(streaming.getChunkLifecycleState(15, 15), 'UNLOAD_CANDIDATE', 'chunk (15,15) is UNLOAD_CANDIDATE');

      const res = await engine.unloadChunkSafelyAsync(15, 15);
      assertEqual(res.unloaded, true, 'unload succeeded');
      assertEqual(cw.hasChunk(15, 15), false, 'chunk (15,15) removed from ChunkWorld');
      assertEqual(streaming.getChunkLifecycleState(15, 15), 'UNLOADED', 'state transitioned to UNLOADED');
      assert(driver.getChunkRawInternal(engine.getWorldId(), '15,15') !== null, 'chunk persisted in IndexedDB');
    });

    await runTest('2. dirtyチャンクはsaveChunkAsync()完了とrevision確認後にのみアンロードされる', async () => {
      const driver = createMemoryV3StoreDriver({ delayMs: 4 });
      resetStores(driver);

      const engine = createEngine();
      engine.initNewWorld();
      engine.setDynamicWorldBoundsEnabled(true);
      assertEqual(await engine.saveNowAsync(), true, 'baseline save');

      const cw = engine.getChunkWorld()!;
      const streaming = engine.getChunkStreamingManager()!;
      cw.createChunk(16, 16);
      const tx = 16 * CHUNK_SIZE + 4;
      const ty = 16 * CHUNK_SIZE + 7;
      engine.setTile(tx, ty, TileType.SCARLET_ORE);
      engine.setBaseFloor(tx, ty, TileType.CRYSTAL_FLOOR);
      engine.setExplored(tx, ty, true);
      const expectedRev = cw.getChunkRevision(16, 16);
      assertEqual(cw.isChunkDirty(16, 16), true, 'chunk (16,16) dirty before unload');
      assert(expectedRev >= 1, 'revision incremented on edits');

      engine.updateChunkStreaming(1280, 720, 0);
      const res = await engine.unloadChunkSafelyAsync(16, 16);
      assertEqual(res.unloaded, true, 'dirty chunk flushed & unloaded safely');
      assertEqual(cw.hasChunk(16, 16), false, 'chunk removed from memory');
      assertEqual(streaming.getChunkLifecycleState(16, 16), 'UNLOADED', 'state is UNLOADED');

      const stored = driver.getChunkRawInternal(engine.getWorldId(), '16,16') as StoredChunkRecordV3 | null;
      assert(stored !== null && stored.revision === expectedRev, 'latest revision saved to IndexedDB before delete');
    });

    await runTest('3. 保存中または確認中の変更(revision変化)でアンロードを中止しデータを保持する', async () => {
      let releaseReadCheck: (() => void) | null = null;
      const baseDriver = createMemoryV3StoreDriver();
      const gatedDriver: V3ChunkStoreDriver = {
        ...baseDriver,
        async readChunk(worldId, chunkKey) {
          if (chunkKey === '17,17') {
            await new Promise<void>((resolve) => {
              releaseReadCheck = resolve;
            });
          }
          return baseDriver.readChunk(worldId, chunkKey);
        },
      };
      resetStores(gatedDriver);

      const engine = createEngine();
      engine.initNewWorld();
      engine.setDynamicWorldBoundsEnabled(true);
      assertEqual(await engine.saveNowAsync(), true, 'baseline save');

      const cw = engine.getChunkWorld()!;
      cw.createChunk(17, 17);
      engine.setTile(17 * CHUNK_SIZE + 1, 17 * CHUNK_SIZE + 1, TileType.IRON_ORE);
      engine.updateChunkStreaming(1280, 720, 0);

      const unloadPromise = engine.unloadChunkSafelyAsync(17, 17);
      // Wait until Step 6 readChunk gate is reached
      for (let i = 0; i < 10 && !releaseReadCheck; i++) {
        await new Promise((r) => setTimeout(r, 5));
      }
      assert(releaseReadCheck !== null, 'paused inside Step 6 IndexedDB verification');

      // Mutate chunk AFTER save completed while verification is paused
      engine.setTile(17 * CHUNK_SIZE + 2, 17 * CHUNK_SIZE + 1, TileType.GALAXITE_ORE);
      assertEqual(cw.isChunkDirty(17, 17), true, 'chunk dirty from post-save edit');

      releaseReadCheck!();
      const res = await unloadPromise;
      assertEqual(res.unloaded, false, 'unload aborted when revision changed');
      assertEqual(res.abortedReason, 'REVISION_CHANGED_AFTER_SAVE', 'exact abort reason recorded');
      assertEqual(cw.hasChunk(17, 17), true, 'chunk preserved in memory');
      assertEqual(cw.isChunkDirty(17, 17), true, 'dirty flag preserved');
      assertEqual(engine.getTile(17 * CHUNK_SIZE + 2, 17 * CHUNK_SIZE + 1), TileType.GALAXITE_ORE, 'mutation preserved');
    });

    await runTest('4. 保存失敗時およびIndexedDB未確認時にメモリチャンクを削除しない', async () => {
      let failWrites = false;
      const baseDriver = createMemoryV3StoreDriver({
        simulateWriteError: () => (failWrites ? new Error('QuotaExceededError') : null),
      });
      resetStores(baseDriver);

      const engine = createEngine();
      engine.initNewWorld();
      engine.setDynamicWorldBoundsEnabled(true);
      assertEqual(await engine.saveNowAsync(), true, 'baseline save');

      const cw = engine.getChunkWorld()!;
      cw.createChunk(18, 18);
      engine.setTile(18 * CHUNK_SIZE + 3, 18 * CHUNK_SIZE + 3, TileType.COPPER_ORE);
      engine.updateChunkStreaming(1280, 720, 0);

      // A. Write failure aborts unload & preserves dirty
      failWrites = true;
      const failRes = await engine.unloadChunkSafelyAsync(18, 18);
      assertEqual(failRes.unloaded, false, 'unload aborted on write error');
      assertEqual(failRes.abortedReason, 'SAVE_FAILED', 'abort reason SAVE_FAILED');
      assertEqual(cw.hasChunk(18, 18), true, 'chunk still in ChunkWorld');
      assertEqual(cw.isChunkDirty(18, 18), true, 'dirty still true');

      // B. Write succeeds, but readChunk returns null (IndexedDB verification failure) -> abort
      failWrites = false;
      const missingReadDriver: V3ChunkStoreDriver = {
        ...baseDriver,
        readChunk: async () => null,
      };
      setCustomV3StoreDriver(missingReadDriver);

      const verifyFailRes = await engine.unloadChunkSafelyAsync(18, 18);
      assertEqual(verifyFailRes.unloaded, false, 'unload aborted when IndexedDB record unverified');
      assertEqual(verifyFailRes.abortedReason, 'NOT_CONFIRMED_IN_INDEXEDDB', 'abort reason NOT_CONFIRMED_IN_INDEXEDDB');
      assertEqual(cw.hasChunk(18, 18), true, 'chunk still kept in memory');
    });

    await runTest('5. プレイヤー近傍・カメラ内・エンティティ・永続メタ・ピン留め・生成中チャンクはアンロードされない', async () => {
      const driver = createMemoryV3StoreDriver();
      resetStores(driver);

      const engine = createEngine();
      engine.initNewWorld();
      engine.setDynamicWorldBoundsEnabled(true);
      assertEqual(await engine.saveNowAsync(), true, 'baseline save');

      const cw = engine.getChunkWorld()!;
      const streaming = engine.getChunkStreamingManager()!;

      // Move player to (600, 600) => chunk (18, 18) outside legacy 400
      engine.player.x = 600.5;
      engine.player.y = 600.5;
      engine.cameraX = 600.5;
      engine.cameraY = 600.5;
      engine.updateChunkStreaming(1280, 720, 8);

      // Player's own chunk (18, 18)
      const resNear = await engine.unloadChunkSafelyAsync(18, 18);
      assertEqual(resNear.unloaded, false, 'near-player chunk blocked');
      assert(cw.hasChunk(18, 18), 'player chunk stays loaded');

      // Distant chunk with external pin: (30, 30)
      cw.createChunk(30, 30);
      streaming.pinChunk(30, 30);
      engine.updateChunkStreaming(1280, 720, 0);
      const resPin = await engine.unloadChunkSafelyAsync(30, 30);
      assertEqual(resPin.unloaded, false, 'pinned chunk blocked');
      assert(resPin.blockedReasons?.includes('EXTERNAL_PIN') ?? false, 'blocked by EXTERNAL_PIN');

      // Distant chunk with active enemy: (31, 31)
      cw.createChunk(31, 31);
      engine.enemies.push({
        id: 'test_enemy_31',
        type: EnemyType.SLIME,
        name: 'Test Slime',
        x: 31 * CHUNK_SIZE + 5.5,
        y: 31 * CHUNK_SIZE + 5.5,
        vx: 0,
        vy: 0,
        hp: 20,
        maxHp: 20,
        radius: 0.4,
        attack: 5,
        speed: 2,
        isBoss: false,
        aggroRange: 8,
        attackTimer: 0,
        specialTimer: 0,
        hitFlash: 0,
        patrolAngle: 0,
        patrolTimer: 0,
        aiState: 'IDLE',
        stateTimer: 0,
      });
      engine.updateChunkStreaming(1280, 720, 0);
      const resEntity = await engine.unloadChunkSafelyAsync(31, 31);
      assertEqual(resEntity.unloaded, false, 'active entity chunk blocked');
      assert(resEntity.blockedReasons?.includes('ACTIVE_ENTITY') ?? false, 'blocked by ACTIVE_ENTITY');

      // Distant chunk with persistent chest metadata: (32, 32)
      cw.createChunk(32, 32);
      const chestKey = `${32 * CHUNK_SIZE + 4},${32 * CHUNK_SIZE + 4}`;
      engine.world.chests[chestKey] = { key: chestKey, slots: [] };
      engine.updateChunkStreaming(1280, 720, 0);
      const resChest = await engine.unloadChunkSafelyAsync(32, 32);
      assertEqual(resChest.unloaded, false, 'chest chunk blocked');
      assert(resChest.blockedReasons?.includes('HAS_PERSISTENT_STATE') ?? false, 'blocked by HAS_PERSISTENT_STATE');
    });

    await runTest('6. 既存の640x640内400チャンクは決してアンロードされない', async () => {
      const driver = createMemoryV3StoreDriver();
      resetStores(driver);

      const engine = createEngine();
      engine.initNewWorld();
      engine.setDynamicWorldBoundsEnabled(true);
      assertEqual(await engine.saveNowAsync(), true, 'baseline save');

      const cw = engine.getChunkWorld()!;
      const streaming = engine.getChunkStreamingManager()!;
      const refBefore = cw.getChunk(-10, -10)!.tiles[111];

      // Teleport far away and set tight memory budget
      engine.player.x = -800.5;
      engine.player.y = -800.5;
      engine.cameraX = -800.5;
      engine.cameraY = -800.5;
      streaming.setMemoryBudget({ maxLoadedChunks: 50 });
      engine.updateChunkStreaming(1280, 720, 4);

      const resLegacy = await engine.unloadChunkSafelyAsync(-10, -10);
      assertEqual(resLegacy.unloaded, false, 'legacy chunk (-10,-10) refused unload');
      assert(
        resLegacy.blockedReasons?.includes('PROTECTED_LEGACY_CHUNK') ?? false,
        'blocked by PROTECTED_LEGACY_CHUNK'
      );

      await engine.evictChunksOverBudgetAsync();
      for (let cy = -10; cy <= 9; cy++) {
        for (let cx = -10; cx <= 9; cx++) {
          assert(isLegacy400Chunk(cx, cy), `(${cx},${cy}) is legacy400`);
          assert(cw.hasChunk(cx, cy), `legacy chunk (${cx},${cy}) preserved in memory`);
        }
      }
      assertEqual(cw.getChunk(-10, -10)!.tiles[111], refBefore, 'legacy tile data untouched');
    });

    await runTest('7. アンロード済みチャンクへの再訪問でIndexedDBから変更地形・探索済み状態が復元される', async () => {
      const driver = createMemoryV3StoreDriver();
      resetStores(driver);

      const engine = createEngine();
      engine.initNewWorld();
      engine.setDynamicWorldBoundsEnabled(true);
      assertEqual(await engine.saveNowAsync(), true, 'baseline save');

      const cw = engine.getChunkWorld()!;
      const streaming = engine.getChunkStreamingManager()!;
      cw.createChunk(19, -14);
      const tx = 19 * CHUNK_SIZE + 8;
      const ty = -14 * CHUNK_SIZE + 9;
      engine.setTile(tx, ty, TileType.CRYSTAL_WALL);
      engine.setBaseFloor(tx, ty, TileType.GALAXITE_FLOOR);
      engine.setExplored(tx, ty, true);
      const revBeforeUnload = cw.getChunkRevision(19, -14);

      engine.updateChunkStreaming(1280, 720, 0);
      const unloadRes = await engine.unloadChunkSafelyAsync(19, -14);
      assertEqual(unloadRes.unloaded, true, 'modified explored chunk (19,-14) unloaded safely');
      assertEqual(cw.hasChunk(19, -14), false, 'chunk evicted from RAM');

      // Revisit via resolveChunkAsync (simulating player returning or resolve)
      const genBefore = streaming.getMetrics().totalGeneratedCount;
      const restored = await engine.resolveChunkAsync(19, -14);
      assertEqual(restored.source, 'INDEXED_DB', 'restored from IndexedDB rather than ChunkGenerator');
      assertEqual(streaming.getMetrics().totalGeneratedCount, genBefore, 'ChunkGenerator not invoked for persisted revisit');
      assertEqual(engine.getTile(tx, ty), TileType.CRYSTAL_WALL, 'edited tile restored accurately');
      assertEqual(engine.getBaseFloor(tx, ty), TileType.GALAXITE_FLOOR, 'edited floor restored accurately');
      assertEqual(engine.isExplored(tx, ty), true, 'explored fog restored accurately');
      assertEqual(cw.getChunkRevision(19, -14), revBeforeUnload, 'revision monotonicity preserved across unload/reload');
      assertEqual(streaming.getChunkLifecycleState(19, -14), 'READY', 'lifecycle back to READY');

      // Also verify updateChunkStreaming triggers async IDB restore (never clobbering saved edits!)
      const unloadRes2 = await engine.unloadChunkSafelyAsync(19, -14);
      assertEqual(unloadRes2.unloaded, true, 'unloaded second time');
      engine.player.x = tx + 0.5;
      engine.player.y = ty + 0.5;
      engine.cameraX = tx + 0.5;
      engine.cameraY = ty + 0.5;
      const summary = engine.updateChunkStreaming(1280, 720, 8)!;
      assert(summary.pendingRestoreKeys.some((r) => r.key === '19,-14'), '19,-14 scheduled for async IDB restore instead of sync gen');
      await new Promise((r) => setTimeout(r, 15));
      assertEqual(engine.getTile(tx, ty), TileType.CRYSTAL_WALL, 'streaming revisit preserved IndexedDB edits');
    });

    await runTest('8. 再訪問時の同一チャンク重複復元要求が1回に統合される', async () => {
      let readCalls = 0;
      const baseDriver = createMemoryV3StoreDriver({ delayMs: 5 });
      const countingDriver: V3ChunkStoreDriver = {
        ...baseDriver,
        async readChunk(worldId, chunkKey) {
          if (chunkKey === '20,20') readCalls++;
          return baseDriver.readChunk(worldId, chunkKey);
        },
      };
      resetStores(countingDriver);

      const engine = createEngine();
      engine.initNewWorld();
      engine.setDynamicWorldBoundsEnabled(true);
      assertEqual(await engine.saveNowAsync(), true, 'baseline save');

      const cw = engine.getChunkWorld()!;
      const streaming = engine.getChunkStreamingManager()!;
      cw.createChunk(20, 20);
      engine.updateChunkStreaming(1280, 720, 0);
      assertEqual((await engine.unloadChunkSafelyAsync(20, 20)).unloaded, true, 'chunk (20,20) unloaded');

      readCalls = 0;
      const dedupBefore = streaming.getMetrics().deduplicatedRequestCount;
      const [r1, r2, r3] = await Promise.all([
        engine.resolveChunkAsync(20, 20),
        engine.resolveChunkAsync(20, 20),
        engine.resolveChunkAsync(20, 20),
      ]);
      assertEqual(readCalls, 1, 'only 1 IndexedDB read performed for 3 concurrent restores');
      assert(
        streaming.getMetrics().deduplicatedRequestCount >= dedupBefore + 2,
        'deduplicatedRequestCount incremented for coalesced restores'
      );
      assertEqual(r1.chunk, r2.chunk, 'identical chunk instance returned');
      assertEqual(r2.chunk, r3.chunk, 'identical chunk instance returned');
    });

    await runTest('9. IndexedDBデータ破損時はChunkGeneratorで上書きせずFAILEDを明示する', async () => {
      const driver = createMemoryV3StoreDriver();
      resetStores(driver);

      const engine = createEngine();
      engine.initNewWorld();
      engine.setDynamicWorldBoundsEnabled(true);
      assertEqual(await engine.saveNowAsync(), true, 'baseline save');

      const cw = engine.getChunkWorld()!;
      const streaming = engine.getChunkStreamingManager()!;
      cw.createChunk(21, 21);
      engine.setTile(21 * CHUNK_SIZE + 2, 21 * CHUNK_SIZE + 2, TileType.GOLD_ORE);
      engine.updateChunkStreaming(1280, 720, 0);
      assertEqual((await engine.unloadChunkSafelyAsync(21, 21)).unloaded, true, 'unloaded (21,21)');

      // Corrupt chunk record in IndexedDB
      driver.setCorruptedChunkRaw(engine.getWorldId(), '21,21', {
        version: 3,
        worldId: engine.getWorldId(),
        worldSeed: cw.seed,
        chunkKey: '21,21',
        cx: 21,
        cy: 21,
        generated: true,
        tilesB64: '!!!CORRUPT!!!',
        baseFloorsB64: 'AA==',
        exploredB64: 'AA==',
      });

      let threw = false;
      try {
        await engine.resolveChunkAsync(21, 21);
      } catch (err) {
        threw = err instanceof ChunkPersistenceCorruptionError;
      }
      assert(threw, 'corrupted IndexedDB chunk threw ChunkPersistenceCorruptionError');
      assertEqual(cw.hasChunk(21, 21), false, 'ChunkGenerator did not overwrite corrupted chunk');
      assertEqual(streaming.getChunkLifecycleState(21, 21), 'FAILED', 'streaming state marked FAILED');

      // Even if streaming window moves over (21, 21), sync generation must NOT overwrite FAILED persisted chunk
      engine.player.x = 21 * CHUNK_SIZE + 2.5;
      engine.player.y = 21 * CHUNK_SIZE + 2.5;
      engine.cameraX = engine.player.x;
      engine.cameraY = engine.player.y;
      engine.updateChunkStreaming(1280, 720, 8);
      assertEqual(cw.hasChunk(21, 21), false, 'failed persisted chunk still not overwritten by sync generator');
    });

    await runTest('10. 未保存のアンロード済みチャンクへの再訪問はChunkGeneratorで決定論的に再生成される', async () => {
      const driver = createMemoryV3StoreDriver();
      resetStores(driver);

      const engine = createEngine();
      engine.initNewWorld();
      engine.setDynamicWorldBoundsEnabled(true);
      const seed = engine.getChunkWorld()!.seed;

      // Never persisted chunk (24, -15)
      const res = await engine.resolveChunkAsync(24, -15);
      assertEqual(res.source, 'GENERATOR', 'absent from IDB resolves via GENERATOR');

      // Compare against fresh deterministic generator with same seed
      const referenceWorld = new ChunkWorld(seed, { generator: createDeterministicChunkGenerator() });
      const refChunk = referenceWorld.createChunk(24, -15);
      for (let i = 0; i < res.chunk.tiles.length; i++) {
        assertEqual(res.chunk.tiles[i], refChunk.tiles[i], `tile[${i}] matches deterministic generator`);
        assertEqual(res.chunk.baseFloors[i], refChunk.baseFloors[i], `floor[${i}] matches deterministic generator`);
      }
    });

    await runTest('11. ChunkRenderCache・ChunkEncodeCacheがアンロード時に無効化され古い参照でクラッシュしない', async () => {
      const driver = createMemoryV3StoreDriver();
      resetStores(driver);

      const engine = createEngine();
      engine.initNewWorld();
      engine.setDynamicWorldBoundsEnabled(true);
      assertEqual(await engine.saveNowAsync(), true, 'baseline save');

      const cw = engine.getChunkWorld()!;
      cw.createChunk(22, 22);
      const tx = 22 * CHUNK_SIZE + 3;
      const ty = 22 * CHUNK_SIZE + 3;
      engine.setTile(tx, ty, TileType.IRON_ORE);
      engine.setExplored(tx, ty, true);
      assertEqual(await engine.saveChunkAsync(22, 22), true, 'saved (22,22) populating ChunkEncodeCache');

      // Hold a render cache covering chunk (22, 22) BEFORE unload
      const heldRenderCache = engine.createRenderChunkCache({
        startTx: tx - 2,
        endTx: tx + 2,
        startTy: ty - 2,
        endTy: ty + 2,
      })!;
      assert(heldRenderCache.getChunk(22, 22) !== null, 'render cache holds (22,22) prior to unload');
      assertEqual(heldRenderCache.readTileSample(tx, ty).generated, true, 'sample generated prior to unload');

      // Move view/player away and unload (22, 22)
      engine.updateChunkStreaming(1280, 720, 0);
      const unloadRes = await engine.unloadChunkSafelyAsync(22, 22);
      assertEqual(unloadRes.unloaded, true, 'unloaded (22,22)');

      // Old held ChunkRenderCache MUST NOT return stale unloaded chunk data!
      assertEqual(heldRenderCache.getChunk(22, 22), null, 'held render cache invalidated on unload');
      assertEqual(heldRenderCache.readTileSample(tx, ty).generated, false, 'readTileSample reports not generated');
      assertEqual(heldRenderCache.isExplored(tx, ty), false, 'isExplored reports false safely');

      // Verify render/minimap/worldmap run safely before & after revisit
      const ctx = createMockCanvasContext();
      const minimapCanvas = {
        width: 160,
        height: 160,
        getContext: () => ctx,
      } as unknown as HTMLCanvasElement;
      const worldMapCanvas = {
        width: 800,
        height: 600,
        getContext: () => ctx,
      } as unknown as HTMLCanvasElement;
      engine.render(ctx, 1280, 720);
      engine.renderMinimap(minimapCanvas);
      engine.renderWorldMap(worldMapCanvas, 0, 0, 1);

      const restored = await engine.resolveChunkAsync(22, 22);
      assertEqual(restored.source, 'INDEXED_DB', '(22,22) restored cleanly');
      engine.render(ctx, 1280, 720);
      engine.renderMinimap(minimapCanvas);
      engine.renderWorldMap(worldMapCanvas, 0, 0, 1);
    });

    await runTest('12. LRU順で最も古い未使用チャンクが優先的にアンロードされる', async () => {
      const driver = createMemoryV3StoreDriver();
      resetStores(driver);

      const engine = createEngine();
      engine.initNewWorld();
      engine.setDynamicWorldBoundsEnabled(true);
      assertEqual(await engine.saveNowAsync(), true, 'baseline save');

      const cw = engine.getChunkWorld()!;
      const streaming = engine.getChunkStreamingManager()!;
      // Protect legacy + allow only 2 extra chunks cleanly
      streaming.setMemoryBudget({ maxLoadedChunks: 402 });

      // Create 4 distant chunks in order: oldest (25,25), then (26,26), (27,27), (28,28)
      cw.createChunk(25, 25);
      streaming.touchChunkAccess(25, 25, 1000);
      cw.createChunk(26, 26);
      streaming.touchChunkAccess(26, 26, 2000);
      cw.createChunk(27, 27);
      streaming.touchChunkAccess(27, 27, 3000);
      cw.createChunk(28, 28);
      streaming.touchChunkAccess(28, 28, 4000);

      // Re-touch (25,25) via render -> now (26,26) becomes oldest!
      streaming.touchChunkRendered(25, 25, 5000);

      engine.updateChunkStreaming(1280, 720, 0);
      const selected = streaming.selectLruUnloadCandidates(undefined, {
        persistedChunkKeys: engine.getPersistedChunkKeys(),
      });
      // Excess = 404 - 402 = 2 candidates: should pick (26,26) then (27,27)
      const selectedKeys = selected.map((c) => c.key);
      assertEqual(selectedKeys[0], '26,26', 'oldest non-rendered chunk 26,26 picked first');
      assertEqual(selectedKeys[1], '27,27', 'second oldest chunk 27,27 picked second');

      const evicted = await engine.evictChunksOverBudgetAsync();
      assertEqual(evicted.filter((e) => e.unloaded).length, 2, 'evicted 2 oldest chunks');
      assertEqual(cw.hasChunk(26, 26), false, '26,26 unloaded');
      assertEqual(cw.hasChunk(27, 27), false, '27,27 unloaded');
      assertEqual(cw.hasChunk(25, 25), true, 'recently rendered 25,25 retained');
      assertEqual(cw.hasChunk(28, 28), true, 'most recent 28,28 retained');
    });

    await runTest('13. 負数チャンク座標((-15,-18)等)でもアンロードと再復元が正常に動作する', async () => {
      const driver = createMemoryV3StoreDriver();
      resetStores(driver);

      const engine = createEngine();
      engine.initNewWorld();
      engine.setDynamicWorldBoundsEnabled(true);
      assertEqual(await engine.saveNowAsync(), true, 'baseline save');

      const cw = engine.getChunkWorld()!;
      cw.createChunk(-15, -18);
      const tx = -15 * CHUNK_SIZE + 5;
      const ty = -18 * CHUNK_SIZE + 6;
      engine.setTile(tx, ty, TileType.OCTARINE_ORE);
      engine.setBaseFloor(tx, ty, TileType.CRYSTAL_FLOOR);
      engine.setExplored(tx, ty, true);

      engine.updateChunkStreaming(1280, 720, 0);
      const res = await engine.unloadChunkSafelyAsync(-15, -18);
      assertEqual(res.unloaded, true, 'negative chunk (-15,-18) unloaded');
      assertEqual(cw.hasChunk(-15, -18), false, 'negative chunk removed from RAM');

      const restored = await engine.resolveChunkAsync(-15, -18);
      assertEqual(restored.source, 'INDEXED_DB', 'negative chunk restored from IndexedDB');
      assertEqual(engine.getTile(tx, ty), TileType.OCTARINE_ORE, 'negative chunk tile restored');
      assertEqual(engine.getBaseFloor(tx, ty), TileType.CRYSTAL_FLOOR, 'negative chunk floor restored');
      assertEqual(engine.isExplored(tx, ty), true, 'negative chunk explored restored');
    });

    await runTest('14. 適応的メモリ上限と長距離移動でチャンク数が無制限に増え続けない', async () => {
      const driver = createMemoryV3StoreDriver();
      resetStores(driver);

      const engine = createEngine();
      engine.initNewWorld();
      engine.setDynamicWorldBoundsEnabled(true);
      assertEqual(await engine.saveNowAsync(), true, 'baseline save');

      const cw = engine.getChunkWorld()!;
      const streaming = engine.getChunkStreamingManager()!;
      const radii = computeStreamingRadii({ canvasWidth: 1280, canvasHeight: 720, zoom: 1 });
      const defaultPolicy = computeChunkMemoryPolicy({
        radii,
        protectLegacy400Chunks: true,
        loadedLegacy400Count: 400,
      });
      assert(defaultPolicy.maxLoadedChunks > 400, 'adaptive policy keeps room above 400 legacy chunks');
      assertEqual(
        defaultPolicy.maxMemoryBytes,
        defaultPolicy.maxLoadedChunks * CHUNK_RAW_BYTES,
        'byte budget scales with chunk byte size'
      );

      // Tighten dynamic budget for deterministic long-travel simulation
      const budget = 420;
      streaming.setMemoryBudget({ maxLoadedChunks: budget });

      let peakBeforeEvict = 0;
      // Walk outward across 6 distant stops creating >80 outer chunks
      const stops = [
        { x: 450, y: 0 },
        { x: 750, y: 0 },
        { x: 1050, y: 0 },
        { x: 1350, y: 0 },
        { x: 1650, y: 0 },
        { x: 1950, y: 0 },
      ];
      for (const s of stops) {
        engine.player.x = s.x;
        engine.player.y = s.y;
        engine.cameraX = s.x;
        engine.cameraY = s.y;
        for (let tick = 0; tick < 8; tick++) {
          engine.updateChunkStreaming(1280, 720, 8);
        }
        peakBeforeEvict = Math.max(peakBeforeEvict, cw.getLoadedChunkCount());
        await engine.evictChunksOverBudgetAsync();
      }

      const finalLoaded = cw.getLoadedChunkCount();
      assert(peakBeforeEvict > budget || streaming.getMetrics().totalUnloadedCount > 0, 'outer chunks streamed & triggered budget eviction');
      assert(streaming.getMetrics().totalUnloadedCount >= 20, `evicted outer chunks (totalUnloaded=${streaming.getMetrics().totalUnloadedCount})`);
      assert(
        finalLoaded <= budget + 30,
        `chunk count stayed bounded near budget (${finalLoaded} <= ${budget + 30})`
      );
      assert(
        cw.getEstimatedMemoryBytes() <= (budget + 30) * CHUNK_RAW_BYTES,
        'estimated memory bytes remained bounded'
      );
    });

    await runTest('15. 上限超過時でも全候補がアクティブ/保護/保存失敗なら一時超過を許容し安全性を優先する', async () => {
      const driver = createMemoryV3StoreDriver();
      resetStores(driver);

      const engine = createEngine();
      engine.initNewWorld();
      engine.setDynamicWorldBoundsEnabled(true);
      assertEqual(await engine.saveNowAsync(), true, 'baseline save');

      const cw = engine.getChunkWorld()!;
      const streaming = engine.getChunkStreamingManager()!;
      // Set budget strictly below 400 protected legacy chunks -> 400+ chunks over budget, all protected!
      streaming.setMemoryBudget({ maxLoadedChunks: 10 });

      const evicted = await engine.evictChunksOverBudgetAsync();
      assertEqual(evicted.filter((e) => e.unloaded).length, 0, 'zero unsafe unloads occurred');
      assert(cw.getLoadedChunkCount() >= 400, 'all 400 legacy chunks remained in memory despite over-budget');
    });

    await runTest('16. アンロード処理中の再アクティブ化(近傍移動/ピン留め)でアンロードを中止する', async () => {
      let releaseVerify: (() => void) | null = null;
      const baseDriver = createMemoryV3StoreDriver();
      const gatedDriver: V3ChunkStoreDriver = {
        ...baseDriver,
        async readChunk(worldId, chunkKey) {
          if (chunkKey === '29,-29') {
            await new Promise<void>((resolve) => {
              releaseVerify = resolve;
            });
          }
          return baseDriver.readChunk(worldId, chunkKey);
        },
      };
      resetStores(gatedDriver);

      const engine = createEngine();
      engine.initNewWorld();
      engine.setDynamicWorldBoundsEnabled(true);
      assertEqual(await engine.saveNowAsync(), true, 'baseline save');

      const cw = engine.getChunkWorld()!;
      cw.createChunk(29, -29);
      engine.updateChunkStreaming(1280, 720, 0);

      const unloadPromise = engine.unloadChunkSafelyAsync(29, -29);
      for (let i = 0; i < 10 && !releaseVerify; i++) {
        await new Promise((r) => setTimeout(r, 5));
      }
      assert(releaseVerify !== null, 'paused inside readChunk step');

      // Player teleports close to (29, -29) mid-unload -> becomes active again!
      engine.player.x = 29 * CHUNK_SIZE + 5.5;
      engine.player.y = -29 * CHUNK_SIZE + 5.5;
      engine.cameraX = engine.player.x;
      engine.cameraY = engine.player.y;

      releaseVerify!();
      const res = await unloadPromise;
      assertEqual(res.unloaded, false, 'unload aborted when chunk became active again');
      assertEqual(res.abortedReason, 'ACTIVITY_REAPPEARED', 'abortedReason is ACTIVITY_REAPPEARED');
      assertEqual(cw.hasChunk(29, -29), true, 're-activated chunk kept in memory');
    });

    await runTest('17. v1・v2・v3互換性とアンロード/再ロード混在ワールドのフル保存・ロード整合性', async () => {
      const driver = createMemoryV3StoreDriver();
      resetStores(driver);

      const engine = createEngine();
      engine.initNewWorld();
      engine.setDynamicWorldBoundsEnabled(true);
      assertEqual(await engine.saveNowAsync(), true, 'baseline save');

      const cw = engine.getChunkWorld()!;
      cw.createChunk(-20, 15);
      const tx = -20 * CHUNK_SIZE + 4;
      const ty = 15 * CHUNK_SIZE + 8;
      engine.setTile(tx, ty, TileType.RUIN_WALL);
      engine.setExplored(tx, ty, true);

      engine.updateChunkStreaming(1280, 720, 0);
      const unloadRes = await engine.unloadChunkSafelyAsync(-20, 15);
      assertEqual(unloadRes.unloaded, true, 'outer edited chunk (-20,15) unloaded');
      assert(engine.getPersistedChunkKeys().has('-20,15'), 'unloaded key tracked in persistedChunkKeys');

      // Save full world snapshot AFTER (-20, 15) has already been unloaded from memory!
      assertEqual(await engine.saveNowAsync(), true, 'full saveNowAsync succeeds while (-20,15) unloaded');

      // Reload into fresh GameEngine -> (-20,15) must remain persisted & intact!
      const engineReloaded = createEngine();
      engineReloaded.setDynamicWorldBoundsEnabled(true);
      assertEqual(await engineReloaded.loadSavedWorldAsync(), true, 'loadSavedWorldAsync succeeds');
      assertEqual(engineReloaded.getTile(tx, ty), TileType.RUIN_WALL, 'previously-unloaded chunk tile intact on full reload');
      assertEqual(engineReloaded.isExplored(tx, ty), true, 'previously-unloaded chunk explored intact on full reload');

      // Verify v1 SAVE_KEY & v2 legacy upgrade compatibility still intact
      const gen = generateWorld(54321);
      const legacyCw = new ChunkWorld(gen.world.seed);
      for (let cy = -10; cy <= 9; cy++) {
        for (let cx = -10; cx <= 9; cx++) {
          legacyCw.createChunk(cx, cy);
        }
      }
      const legacyV2 = buildSerializedSaveV2({
        player: { ...engine.player, x: LEGACY_CORE_X + 0.5, y: LEGACY_CORE_Y + 2.5 },
        world: gen.world,
        chunkWorld: legacyCw,
        biomeName: '古代コアの聖域',
        coordinateSpace: 'LEGACY_640',
        legacyCoreX: LEGACY_CORE_X,
        legacyCoreY: LEGACY_CORE_Y,
      });
      const upgraded = parseAndRestoreSaveV2(legacyV2.payload, {
        expectedCoordinateSpace: 'CORE_CENTERED',
      });
      assertEqual(upgraded.coordinateSpace, 'CORE_CENTERED', 'v2 upgrade path intact');
      assertEqual(upgraded.chunkWorld.getLoadedChunkCount(), 400, '400 legacy chunks intact');
      assertEqual(typeof SAVE_KEY, 'string', 'v1 SAVE_KEY intact');
      assert(new ChunkEncodeCache() !== null, 'ChunkEncodeCache export intact');
    });
  } finally {
    resetStores(null);
  }

  console.log(`\nSummary: ${passed} passed, ${failed} failed.`);
  if (failed > 0) {
    throw new Error(`${failed} test(s) failed.`);
  }
}

void main().catch((err) => {
  console.error(err);
  process.exit(1);
});
