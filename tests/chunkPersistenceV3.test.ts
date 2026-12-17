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

(globalThis as unknown as { localStorage: typeof mockLocalStorage }).localStorage = mockLocalStorage;
(globalThis as unknown as { window: Record<string, unknown> }).window = {
  localStorage: mockLocalStorage,
  AudioContext: undefined,
  webkitAudioContext: undefined,
  addEventListener: () => {},
  removeEventListener: () => {},
};
(globalThis as unknown as { document: Record<string, unknown> }).document = {
  createElement: () => ({ getContext: () => null }),
};

import { createDeterministicChunkGenerator } from '../src/game/chunkGenerator';
import { CHUNK_SIZE, ChunkWorld, getChunkKey } from '../src/game/chunkWorld';
import { GameEngine } from '../src/game/engine';
import {
  clearInMemoryV2FallbackStore,
  createMemoryV3StoreDriver,
  setCustomV2StoreDriver,
  setCustomV3StoreDriver,
  StoredChunkRecordV3,
  V3ChunkStoreDriver,
} from '../src/game/indexedDbSaveStore';
import { LEGACY_CORE_X, LEGACY_CORE_Y, LegacyWorldAdapter } from '../src/game/legacyWorldAdapter';
import {
  buildSerializedSaveV2,
  ChunkEncodeCache,
  ChunkPersistenceCorruptionError,
  getSaveSummaryAsync,
  resolveChunkV3Async,
  SAVE_KEY,
  saveGameToStorage,
  saveSingleChunkV3Async,
} from '../src/game/storage';
import { CropType, TileType } from '../src/game/types';
import { CORE_X, CORE_Y, generateWorld } from '../src/game/worldGen';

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

function createLegacyWorldAndPlayer() {
  const engine = createEngine();
  engine.initNewWorld();
  const gen = generateWorld();
  const legacyPlayer = {
    ...engine.player,
    x: CORE_X + 0.5,
    y: CORE_Y + 2.5,
  };
  return { player: legacyPlayer, world: gen.world };
}

function resetStores(driver?: V3ChunkStoreDriver | null): void {
  mockLocalStorage.clear();
  clearInMemoryV2FallbackStore();
  setCustomV2StoreDriver(null);
  setCustomV3StoreDriver(driver ?? createMemoryV3StoreDriver());
}

async function main(): Promise<void> {
  await runTest('1. 1チャンクだけ変更した場合、該当チャンクだけ保存される', async () => {
    const driver = createMemoryV3StoreDriver();
    resetStores(driver);

    const engine = createEngine();
    engine.initNewWorld();
    assertEqual(await engine.saveNowAsync(), true, 'initial baseline save succeeds');
    const historyAfterInit = driver.getWriteHistory();
    assertEqual(historyAfterInit.length, 1, 'initial save wrote once');
    assertEqual(historyAfterInit[0].writtenChunkKeys.length, 400, 'initial baseline wrote 400 chunks');

    driver.clearWriteHistory();
    // Modify a single tile inside chunk (2, -3): world tile (64+3, -96+5) = (67, -91)
    engine.setTile(67, -91, TileType.SCARLET_ORE);
    assertEqual(await engine.saveNowAsync(), true, 'differential save succeeds');

    const historyAfterEdit = driver.getWriteHistory();
    assertEqual(historyAfterEdit.length, 1, 'differential save wrote once');
    assertEqual(historyAfterEdit[0].writtenChunkKeys.length, 1, 'ONLY 1 dirty chunk written');
    assertEqual(historyAfterEdit[0].writtenChunkKeys[0], '2,-3', 'ONLY modified chunk 2,-3 was written');

    // Clean save with only player metadata mutation writes 0 chunk records
    driver.clearWriteHistory();
    engine.player.x += 0.25;
    assertEqual(await engine.saveNowAsync(), true, 'metadata-only save succeeds');
    const historyMetaOnly = driver.getWriteHistory();
    assertEqual(historyMetaOnly[0].writtenChunkKeys.length, 0, '0 chunks written when no chunk is dirty');
  });

  await runTest('2. dirtyでないチャンクは再エンコードされない', async () => {
    const driver = createMemoryV3StoreDriver();
    resetStores(driver);

    const engine = createEngine();
    engine.initNewWorld();
    const cw = engine.getChunkWorld()!;
    const cache = new ChunkEncodeCache();
    const persisted = new Set<string>();

    const pass1 = cache.encodeChunksForV3({
      chunkWorld: cw,
      worldId: engine.getWorldId(),
      saveGeneration: 1,
      snapshotId: 'snap1',
      updatedAt: Date.now(),
      persistedChunkKeys: persisted,
      forceIncludeAllGenerated: true,
    });
    assertEqual(pass1.chunkRecords.length, 400, 'baseline collects 400 chunks');
    assertEqual(pass1.reencodedKeys.length, 400, 'baseline encodes 400 chunks once');
    for (const k of pass1.persistedKeySetAfter) persisted.add(k);

    // Mutate only chunk (0, 0)
    engine.setTile(2, 2, TileType.GOLD_ORE);
    const pass2 = cache.encodeChunksForV3({
      chunkWorld: cw,
      worldId: engine.getWorldId(),
      saveGeneration: 2,
      snapshotId: 'snap2',
      updatedAt: Date.now(),
      persistedChunkKeys: persisted,
      forceIncludeAllGenerated: false,
    });
    assertEqual(pass2.chunkRecords.length, 1, 'pass2 returns only 1 dirty chunk record');
    assertEqual(pass2.reencodedKeys.length, 1, 'pass2 re-encodes only 1 dirty chunk');
    assertEqual(pass2.reencodedKeys[0], '0,0', 're-encoded key is 0,0');
  });

  await runTest('3-5. 保存・復元後に tiles / baseFloors / explored がバイト単位で一致する', async () => {
    const driver = createMemoryV3StoreDriver();
    resetStores(driver);

    const engine = createEngine();
    engine.initNewWorld();
    assertEqual(await engine.saveNowAsync(), true, 'initial save');

    // Edit tiles, baseFloors, explored across positive & negative chunks
    engine.setTile(4, -5, TileType.GALAXITE_ORE);
    engine.setBaseFloor(4, -5, TileType.CRYSTAL_FLOOR);
    engine.setExplored(4, -5, true);

    engine.setTile(-35, 40, TileType.DIRT_FLOOR); // 0 value check
    engine.setBaseFloor(-35, 40, TileType.STONE_FLOOR);
    engine.setExplored(-35, 40, true);

    // Capture full 400 chunk snapshot before reload
    const originalChunks = engine.getChunkWorld()!.getAllChunks().map((c) => ({
      cx: c.cx,
      cy: c.cy,
      key: c.key,
      tiles: new Uint8Array(c.tiles),
      baseFloors: new Uint8Array(c.baseFloors),
      explored: new Uint8Array(c.explored),
    }));

    assertEqual(await engine.saveNowAsync(), true, 'edited save succeeds');

    const reload = createEngine();
    assertEqual(await reload.loadSavedWorldAsync(), true, 'reload v3 succeeds');
    assertEqual(reload.getLastLoadResult()?.status, 'OK_V3', 'load status is OK_V3');
    const rcw = reload.getChunkWorld()!;
    assertEqual(rcw.getLoadedChunkCount(), originalChunks.length, 'all chunks restored');

    for (const exp of originalChunks) {
      const act = rcw.getChunk(exp.cx, exp.cy)!;
      assert(Boolean(act), `chunk ${exp.key} exists`);
      for (let i = 0; i < exp.tiles.length; i++) {
        if (act.tiles[i] !== exp.tiles[i]) {
          throw new Error(`tiles mismatch in ${exp.key} at ${i}`);
        }
        if (act.baseFloors[i] !== exp.baseFloors[i]) {
          throw new Error(`baseFloors mismatch in ${exp.key} at ${i}`);
        }
        if (act.explored[i] !== exp.explored[i]) {
          throw new Error(`explored mismatch in ${exp.key} at ${i}`);
        }
      }
    }
    assertEqual(reload.getTile(-35, 40), TileType.DIRT_FLOOR, 'zero TileType.DIRT_FLOOR preserved');
    assertEqual(reload.getTile(4, -5), TileType.GALAXITE_ORE, 'modified tile preserved');
    assertEqual(reload.getBaseFloor(4, -5), TileType.CRYSTAL_FLOOR, 'modified baseFloor preserved');
    assertEqual(reload.isExplored(-35, 40), true, 'explored preserved');
  });

  await runTest('6. 負のチャンク座標（動的領域含む）を個別に保存・復元できる', async () => {
    const driver = createMemoryV3StoreDriver();
    resetStores(driver);

    const engine = createEngine();
    engine.initNewWorld();
    engine.setDynamicWorldBoundsEnabled(true);
    assertEqual(await engine.saveNowAsync(), true, 'baseline save succeeds');

    // Move to far negative coordinates (-380, -370) -> chunk (-12, -12)
    engine.player.x = -378.5;
    engine.player.y = -368.5;
    engine.cameraX = engine.player.x;
    engine.cameraY = engine.player.y;
    engine.updateChunkStreaming(1280, 720, 12);

    const negChunk = engine.getChunkWorld()!.getChunk(-12, -12);
    assert(Boolean(negChunk && negChunk.generated), 'negative chunk (-12,-12) generated');

    engine.setTile(-380, -370, TileType.CRYSTAL_WALL);
    engine.setBaseFloor(-380, -370, TileType.GALAXITE_FLOOR);
    engine.setExplored(-380, -370, true);

    driver.clearWriteHistory();
    assertEqual(await engine.saveNowAsync(), true, 'save with negative dynamic chunk succeeds');
    const writes = driver.getWriteHistory();
    assert(writes[0].writtenChunkKeys.includes('-12,-12'), 'negative chunk -12,-12 written');

    const reload = createEngine();
    reload.setDynamicWorldBoundsEnabled(true);
    assertEqual(await reload.loadSavedWorldAsync(), true, 'reload succeeds');
    assert(Boolean(reload.getChunkWorld()!.getChunk(-12, -12)), 'negative chunk (-12,-12) restored');
    assertEqual(reload.getTile(-380, -370), TileType.CRYSTAL_WALL, 'negative chunk tile restored');
    assertEqual(reload.getBaseFloor(-380, -370), TileType.GALAXITE_FLOOR, 'negative chunk floor restored');
    assertEqual(reload.isExplored(-380, -370), true, 'negative chunk explored restored');
  });

  await runTest('7. 保存中の変更でdirtyが誤解除されない', async () => {
    let releaseFirstWrite: (() => void) | null = null;
    let writeCount = 0;

    const baseDriver = createMemoryV3StoreDriver();
    const gatedDriver: V3ChunkStoreDriver = {
      ...baseDriver,
      async writeManifestAndChunks(params) {
        writeCount++;
        if (writeCount === 1) {
          // Skip baseline gate check unless second save
          return baseDriver.writeManifestAndChunks(params);
        }
        if (writeCount === 2) {
          await new Promise<void>((resolve) => {
            releaseFirstWrite = resolve;
          });
        }
        return baseDriver.writeManifestAndChunks(params);
      },
    };
    resetStores(gatedDriver);

    const engine = createEngine();
    engine.initNewWorld();
    assertEqual(await engine.saveNowAsync(), true, 'baseline write 1 finishes');

    engine.setTile(35, 35, TileType.IRON_ORE); // chunk (1, 1)
    const pSave = engine.saveNowAsync();
    await new Promise((r) => setTimeout(r, 0));
    assert(releaseFirstWrite !== null, 'write 2 is in-flight');

    // Mutate same chunk (1, 1) DURING in-flight write
    engine.setTile(36, 35, TileType.GOLD_ORE);
    assertEqual(engine.getChunkWorld()!.isChunkDirty(1, 1), true, 'chunk (1,1) stays dirty during write');

    releaseFirstWrite!();
    const ok = await pSave;
    assertEqual(ok, true, 'save resolves after retry');
    assert(writeCount >= 3, 'follow-up retry write executed for mid-save mutation');
    assertEqual(engine.getChunkWorld()!.isChunkDirty(1, 1), false, 'dirty cleared only after latest revision saved');

    const reload = createEngine();
    assertEqual(await reload.loadSavedWorldAsync(), true, 'reload succeeds');
    assertEqual(reload.getTile(35, 35), TileType.IRON_ORE, 'pre-save edit persisted');
    assertEqual(reload.getTile(36, 35), TileType.GOLD_ORE, 'mid-save edit persisted');
  });

  await runTest('8. 保存失敗時にdirtyが維持され既存データが壊れない', async () => {
    let failWrites = false;
    const driver = createMemoryV3StoreDriver({
      simulateWriteError: () => (failWrites ? new Error('QuotaExceededError') : null),
    });
    resetStores(driver);

    const engine = createEngine();
    engine.initNewWorld();
    engine.setTile(1, 1, TileType.IRON_ORE);
    assertEqual(await engine.saveNowAsync(), true, 'initial save succeeds');
    const validManifestSnapshot = JSON.stringify(driver.getManifestRawInternal());
    const validChunkSnapshot = JSON.stringify(driver.getChunkRawInternal(engine.getWorldId(), '0,0'));

    // Mutate chunk (0,0) and fail write
    engine.setTile(2, 2, TileType.GALAXITE_ORE);
    assertEqual(engine.getChunkWorld()!.isChunkDirty(0, 0), true, 'dirty true before failure');

    failWrites = true;
    const failedFull = await engine.saveNowAsync();
    assertEqual(failedFull, false, 'failed saveNowAsync returns false');
    assertEqual(engine.getChunkWorld()!.isChunkDirty(0, 0), true, 'dirty maintained on saveNowAsync failure');

    const failedSingle = await engine.saveChunkAsync(0, 0);
    assertEqual(failedSingle, false, 'failed saveChunkAsync returns false');
    assertEqual(engine.getChunkWorld()!.isChunkDirty(0, 0), true, 'dirty maintained on saveChunkAsync failure');

    assertEqual(JSON.stringify(driver.getManifestRawInternal()), validManifestSnapshot, 'previous valid manifest untouched');
    assertEqual(
      JSON.stringify(driver.getChunkRawInternal(engine.getWorldId(), '0,0')),
      validChunkSnapshot,
      'previous valid chunk untouched'
    );
  });

  await runTest('9. 同一チャンクの重複保存要求が安全に統合され順序逆転で上書きされない', async () => {
    const driver = createMemoryV3StoreDriver({ delayMs: 5 });
    resetStores(driver);

    const engine = createEngine();
    engine.initNewWorld();
    assertEqual(await engine.saveNowAsync(), true, 'baseline save succeeds');
    driver.clearWriteHistory();

    engine.setTile(5, 5, TileType.TORCH);
    const p1 = engine.saveChunkAsync(0, 0);
    // Overlapping duplicate request for same chunk (0, 0) while queued
    const p2 = engine.saveChunkAsync(0, 0);
    assertEqual(p1, p2, 'concurrent saveChunkAsync calls for same chunk coalesce');

    // Mutate same chunk again while p1/p2 is in flight -> mid-save revision retry must capture latest edit
    engine.setTile(6, 5, TileType.FURNACE);
    const ok = await p1;
    assertEqual(ok, true, 'coalesced chunk save succeeds');
    assertEqual(engine.getChunkWorld()!.isChunkDirty(0, 0), false, 'dirty cleared after latest revision persisted');

    // Also verify out-of-order stale revision cannot overwrite newer stored revision at driver level
    const latestRec = driver.getChunkRawInternal(engine.getWorldId(), '0,0') as StoredChunkRecordV3;
    const staleRec: StoredChunkRecordV3 = {
      ...latestRec,
      revision: Math.max(0, latestRec.revision - 1),
      savedGeneration: Math.max(0, latestRec.savedGeneration - 1),
      tilesB64: 'AAAA',
    };
    await driver.writeSingleChunk(staleRec);
    const afterStale = driver.getChunkRawInternal(engine.getWorldId(), '0,0') as StoredChunkRecordV3;
    assertEqual(afterStale.tilesB64, latestRec.tilesB64, 'stale out-of-order revision did not overwrite newer chunk');

    const reload = createEngine();
    assertEqual(await reload.loadSavedWorldAsync(), true, 'reload succeeds');
    assertEqual(reload.getTile(5, 5), TileType.TORCH, 'first edit preserved');
    assertEqual(reload.getTile(6, 5), TileType.FURNACE, 'in-flight second edit preserved');
  });

  await runTest('10. IndexedDB復元がChunkGeneratorより優先され、未保存チャンクのみ決定論的生成される', async () => {
    const driver = createMemoryV3StoreDriver();
    resetStores(driver);

    const engine = createEngine();
    engine.initNewWorld();
    engine.setDynamicWorldBoundsEnabled(true);
    assertEqual(await engine.saveNowAsync(), true, 'baseline save');

    // Persist a custom-modified chunk at (-12, -12)
    const targetCw = engine.getChunkWorld()!;
    targetCw.createChunk(-12, -12);
    targetCw.setTile(-380, -380, TileType.GLASS_WALL);
    targetCw.setExplored(-380, -380, true);
    assertEqual(await engine.saveChunkAsync(-12, -12), true, 'saved custom (-12,-12) to IndexedDB');
    const worldId = engine.getWorldId();
    const seed = targetCw.seed;

    // Fresh ChunkWorld with a spy generator to verify priority:
    // 1. Memory -> 2. IndexedDB (no generator call) -> 3. Generator (when absent from IDB)
    let generatorCalls = 0;
    const realGen = createDeterministicChunkGenerator();
    const freshCw = new ChunkWorld(seed, {
      generator: (ctx) => {
        generatorCalls++;
        realGen(ctx);
      },
    });

    // Step 2: Not in memory, exists in IDB -> must restore from IDB WITHOUT calling generator!
    const fromIdb = await resolveChunkV3Async({
      chunkWorld: freshCw,
      worldId,
      cx: -12,
      cy: -12,
      persistedChunkKeys: new Set(['-12,-12']),
      driver,
    });
    assertEqual(fromIdb.source, 'INDEXED_DB', '(-12,-12) resolved from INDEXED_DB');
    assertEqual(generatorCalls, 0, 'ChunkGenerator NOT called when chunk exists in IndexedDB');
    assertEqual(freshCw.getTile(-380, -380), TileType.GLASS_WALL, 'custom IDB tile preserved over procedural gen');

    // Step 1: Subsequent request resolves directly from MEMORY
    const fromMem = await resolveChunkV3Async({
      chunkWorld: freshCw,
      worldId,
      cx: -12,
      cy: -12,
      persistedChunkKeys: new Set(['-12,-12']),
      driver,
    });
    assertEqual(fromMem.source, 'MEMORY', 'second request resolved from MEMORY');
    assertEqual(generatorCalls, 0, 'ChunkGenerator still not called');

    // Step 3: Truly absent from memory and IDB -> uses ChunkGenerator
    const fromGen = await resolveChunkV3Async({
      chunkWorld: freshCw,
      worldId,
      cx: -14,
      cy: 15,
      persistedChunkKeys: new Set(['-12,-12']),
      driver,
    });
    assertEqual(fromGen.source, 'GENERATOR', 'unpersisted chunk resolved via GENERATOR');
    assertEqual(generatorCalls, 1, 'ChunkGenerator called once for unpersisted chunk');
  });

  await runTest('11. 保存データ破損時に無条件で再生成・上書きされず明示エラーを返す', async () => {
    const driver = createMemoryV3StoreDriver();
    resetStores(driver);

    const engine = createEngine();
    engine.initNewWorld();
    assertEqual(await engine.saveNowAsync(), true, 'baseline save');
    const worldId = engine.getWorldId();

    // Corrupt chunk (0, 0) in IndexedDB
    const rawRec = driver.getChunkRawInternal(worldId, '0,0') as StoredChunkRecordV3;
    const corruptedRec: StoredChunkRecordV3 = { ...rawRec, tilesB64: '!!!corrupt!!!' };
    driver.setCorruptedChunkRaw(worldId, '0,0', corruptedRec);

    // 11a. resolveChunkV3Async on fresh ChunkWorld must throw explicit corruption error and NOT call generator
    let generatorCalled = false;
    const freshCw = new ChunkWorld(engine.getChunkWorld()!.seed, {
      generator: () => {
        generatorCalled = true;
      },
    });
    let threwCorruption = false;
    try {
      await resolveChunkV3Async({
        chunkWorld: freshCw,
        worldId,
        cx: 0,
        cy: 0,
        persistedChunkKeys: new Set(['0,0']),
        driver,
      });
    } catch (err) {
      threwCorruption = err instanceof ChunkPersistenceCorruptionError;
    }
    assertEqual(threwCorruption, true, 'corrupted chunk throws ChunkPersistenceCorruptionError');
    assertEqual(generatorCalled, false, 'ChunkGenerator NEVER called on corrupted chunk');
    assertEqual(freshCw.hasChunk(0, 0), false, 'corrupted chunk not inserted as generated chunk');
    assertEqual(
      (driver.getChunkRawInternal(worldId, '0,0') as StoredChunkRecordV3).tilesB64,
      '!!!corrupt!!!',
      'corrupted record not overwritten'
    );

    // 11b. loadSavedWorldAsync must return CORRUPTED_V3 cleanly
    const reload = createEngine();
    assertEqual(await reload.loadSavedWorldAsync(), false, 'corrupted chunk fails loadSavedWorldAsync');
    assertEqual(reload.getLastLoadResult()?.status, 'CORRUPTED_V3', 'status is CORRUPTED_V3');

    // 11c. Missing chunk that manifest claims persisted must also return CORRUPTED_V3
    driver.setCorruptedChunkRaw(worldId, '0,0', rawRec);
    driver.deleteChunkRawInternal(worldId, '1,1');
    const reloadMissing = createEngine();
    assertEqual(await reloadMissing.loadSavedWorldAsync(), false, 'missing manifested chunk rejected');
    assertEqual(reloadMissing.getLastLoadResult()?.status, 'CORRUPTED_V3', 'missing manifested chunk flags CORRUPTED_V3');
  });

  await runTest('12. メタデータとチャンクデータの整合性が維持される（ずれた保存タイミング含む）', async () => {
    const driver = createMemoryV3StoreDriver();
    resetStores(driver);

    const engine = createEngine();
    engine.initNewWorld();
    engine.player.x = 12.25;
    engine.player.y = -8.75;
    engine.player.spawnX = 5.5;
    engine.player.spawnY = 2.5;
    engine.world.chests['5,5'] = {
      key: '5,5',
      slots: [{ itemId: 'scarlet_ore', count: 11 }, ...Array(19).fill(null)],
    };
    engine.world.crops['-6,4'] = {
      tx: -6,
      ty: 4,
      type: CropType.GLOW_TULIP,
      stage: 2,
      progress: 0.75,
    };
    engine.world.pins = [{ id: 'pin1', tx: -24, ty: 18, label: '前哨基地', color: '#38bdf8' }];
    engine.world.greatWallOpened = true;
    engine.world.floorFires = { '-159,-159': 4.5 };

    assertEqual(await engine.saveNowAsync(), true, 'initial save with rich metadata succeeds');

    // Staggered write: update tile in (-2, 1) and flush ONLY that chunk via saveChunkAsync,
    // then update metadata separately before reload!
    engine.setTile(-40, 40, TileType.WOOD_WALL);
    assertEqual(await engine.saveChunkAsync(-2, 1), true, 'single chunk flush succeeds');
    engine.player.x = 14.5;
    assertEqual(await engine.saveNowAsync(), true, 'subsequent metadata save succeeds');

    const reload = createEngine();
    assertEqual(await reload.loadSavedWorldAsync(), true, 'reload succeeds');
    assertEqual(reload.player.x, 14.5, 'latest player.x preserved');
    assertEqual(reload.player.y, -8.75, 'player.y preserved');
    assertEqual(reload.player.spawnX, 5.5, 'spawnX preserved');
    assertEqual(reload.world.chests['5,5']?.slots[0]?.count, 11, 'chest contents preserved');
    assertEqual(reload.world.crops['-6,4']?.type, CropType.GLOW_TULIP, 'crop metadata preserved');
    assertEqual(reload.world.pins?.[0]?.label, '前哨基地', 'pins preserved');
    assertEqual(reload.world.greatWallOpened, true, 'greatWallOpened preserved');
    assertEqual(reload.world.floorFires?.['-159,-159'], 4.5, 'floorFires preserved');
    assertEqual(reload.getTile(-40, 40), TileType.WOOD_WALL, 'staggered chunk edit preserved');

    // Starting a brand new world cleans up superseded old world chunks cleanly without orphans
    const oldWorldId = reload.getWorldId();
    const newGameEngine = createEngine();
    newGameEngine.initNewWorld();
    assertEqual(await newGameEngine.saveNowAsync(), true, 'new world overwrite save succeeds');
    assertEqual(driver.getStoredChunkCount(oldWorldId), 0, 'superseded old world chunks cleaned up');
    assertEqual(driver.getStoredChunkCount(newGameEngine.getWorldId()), 400, 'new world has 400 chunks');
  });

  await runTest('13 & 15. v1・旧v2(LEGACY_640)・現行v2(CORE_CENTERED)からv3へ移行でき400チャンクが保持される', async () => {
    // 13A: v1 -> v3
    {
      const driver = createMemoryV3StoreDriver();
      resetStores(driver);

      const { player, world } = createLegacyWorldAndPlayer();
      player.x = 326.5;
      player.y = 317.5;
      world.tiles[315 * 640 + 315] = TileType.IRON_ORE;
      world.baseFloors[315 * 640 + 315] = TileType.STONE_FLOOR;
      world.explored[315 * 640 + 315] = 1;
      saveGameToStorage(player, world, '粘土の洞窟');
      const v1Snapshot = mockLocalStorage.getItem(SAVE_KEY);

      const engine = createEngine();
      assertEqual(await engine.loadSavedWorldAsync(), true, 'v1->v3 migration succeeds');
      assertEqual(engine.getLastLoadResult()?.status, 'MIGRATED_V1_TO_V3', 'status MIGRATED_V1_TO_V3');
      assertEqual(engine.getChunkWorld()!.getLoadedChunkCount(), 400, '400 legacy chunks preserved');
      assertEqual(engine.player.x, 6.5, 'v1 player.x converted');
      assertEqual(engine.player.y, -2.5, 'v1 player.y converted');
      assertEqual(engine.getTile(-5, -5), TileType.IRON_ORE, 'v1 tile mapped to (-5,-5)');
      assertEqual(engine.getBaseFloor(-5, -5), TileType.STONE_FLOOR, 'v1 floor mapped to (-5,-5)');
      assertEqual(engine.isExplored(-5, -5), true, 'v1 explored mapped to (-5,-5)');
      assertEqual(mockLocalStorage.getItem(SAVE_KEY), v1Snapshot, 'v1 LocalStorage untouched');

      const summary = await getSaveSummaryAsync();
      assertEqual(summary?.version, 3, 'summary now reports version 3');
      assertEqual(summary?.persistedChunkCount, 400, 'summary counts 400 persisted chunks');

      // Reload directly from v3 without re-migrating
      const reload = createEngine();
      assertEqual(await reload.loadSavedWorldAsync(), true, 'v3 reload after v1->v3 succeeds');
      assertEqual(reload.getLastLoadResult()?.status, 'OK_V3', 'second load is OK_V3');
      assertEqual(reload.player.x, 6.5, 'no double conversion');
    }

    // 13B: legacy v2 (LEGACY_640) -> v3
    {
      const driver = createMemoryV3StoreDriver();
      resetStores(driver);

      const { player, world } = createLegacyWorldAndPlayer();
      player.x = 328.5;
      player.y = 315.5;
      world.tiles[310 * 640 + 312] = TileType.OCTARINE_ORE;
      world.explored[310 * 640 + 312] = 1;

      const legacyChunkWorld = new ChunkWorld(world.seed);
      new LegacyWorldAdapter(world, legacyChunkWorld, {
        coreX: LEGACY_CORE_X,
        coreY: LEGACY_CORE_Y,
      }).migrateAll();

      const legacyV2Built = buildSerializedSaveV2({
        player,
        world,
        chunkWorld: legacyChunkWorld,
        biomeName: '忘れられた遺跡',
        coordinateSpace: 'LEGACY_640',
        legacyCoreX: LEGACY_CORE_X,
        legacyCoreY: LEGACY_CORE_Y,
      });
      driver.seedRawV2(legacyV2Built.payload);
      const v2Snapshot = JSON.stringify(driver.getRawV2Internal());

      const engine = createEngine();
      assertEqual(await engine.loadSavedWorldAsync(), true, 'legacy v2 -> v3 migration succeeds');
      assertEqual(engine.getLastLoadResult()?.status, 'MIGRATED_V2_TO_V3', 'status MIGRATED_V2_TO_V3');
      assertEqual(engine.getChunkWorld()!.getLoadedChunkCount(), 400, 'all 400 chunks migrated');
      assertEqual(engine.player.x, 8.5, 'legacy v2 player.x converted once');
      assertEqual(engine.player.y, -4.5, 'legacy v2 player.y converted once');
      assertEqual(engine.getTile(0, 0), TileType.CORE_ALTAR, 'core unshifted at (0,0)');
      assertEqual(engine.getTile(-8, -10), TileType.OCTARINE_ORE, 'chunk tile (-8,-10) preserved');
      assertEqual(JSON.stringify(driver.getRawV2Internal()), v2Snapshot, 'original v2 save preserved');

      const reload = createEngine();
      assertEqual(await reload.loadSavedWorldAsync(), true, 'v3 reload after legacy v2->v3 succeeds');
      assertEqual(reload.getLastLoadResult()?.status, 'OK_V3', 'reload is OK_V3');
      assertEqual(reload.player.x, 8.5, 'no double conversion on reload');
    }

    // 13C: current v2 (CORE_CENTERED with >400 dynamic chunks) -> v3
    {
      const driver = createMemoryV3StoreDriver();
      resetStores(driver);

      const engine = createEngine();
      engine.initNewWorld();
      engine.setDynamicWorldBoundsEnabled(true);
      const cw = engine.getChunkWorld()!;
      cw.createChunk(-12, -12);
      engine.setTile(-380, -380, TileType.SCARLET_ORE);
      engine.player.x = 4.5;
      engine.player.y = -3.5;

      const builtV2 = buildSerializedSaveV2({
        player: engine.player,
        world: engine.world,
        chunkWorld: cw,
        biomeName: '古代コアの聖域',
        coordinateSpace: 'CORE_CENTERED',
        legacyCoreX: LEGACY_CORE_X,
        legacyCoreY: LEGACY_CORE_Y,
      });
      driver.seedRawV2(builtV2.payload);

      const migrated = createEngine();
      migrated.setDynamicWorldBoundsEnabled(true);
      assertEqual(await migrated.loadSavedWorldAsync(), true, 'CORE_CENTERED v2 -> v3 succeeds');
      assertEqual(migrated.getLastLoadResult()?.status, 'MIGRATED_V2_TO_V3', 'status MIGRATED_V2_TO_V3');
      assertEqual(migrated.getChunkWorld()!.getLoadedChunkCount(), 401, '400 legacy + 1 dynamic chunk preserved');
      assertEqual(migrated.player.x, 4.5, 'CORE_CENTERED player.x unshifted');
      assertEqual(migrated.getTile(-380, -380), TileType.SCARLET_ORE, 'dynamic negative chunk preserved');
    }
  });

  await runTest('14. 移行失敗時に元データ(v1 / v2)が保全され部分的なv3は残らない', async () => {
    let failWrites = true;
    const driver = createMemoryV3StoreDriver({
      simulateWriteError: () => (failWrites ? new Error('Simulated v3 migration write failure') : null),
    });
    resetStores(driver);

    const { player, world } = createLegacyWorldAndPlayer();
    player.x = 327.5;
    player.y = 322.5;
    saveGameToStorage(player, world, '古代コアの聖域');
    const v1Snapshot = mockLocalStorage.getItem(SAVE_KEY);

    const legacyChunkWorld = new ChunkWorld(world.seed);
    new LegacyWorldAdapter(world, legacyChunkWorld, {
      coreX: LEGACY_CORE_X,
      coreY: LEGACY_CORE_Y,
    }).migrateAll();
    const v2Built = buildSerializedSaveV2({
      player,
      world,
      chunkWorld: legacyChunkWorld,
      biomeName: '古代コアの聖域',
      coordinateSpace: 'LEGACY_640',
      legacyCoreX: LEGACY_CORE_X,
      legacyCoreY: LEGACY_CORE_Y,
    });
    driver.seedRawV2(v2Built.payload);
    const v2Snapshot = JSON.stringify(driver.getRawV2Internal());

    const engine = createEngine();
    assertEqual(await engine.loadSavedWorldAsync(), false, 'failed migration returns false');
    assertEqual(engine.getLastLoadResult()?.status, 'MIGRATION_FAILED', 'status is MIGRATION_FAILED');
    assertEqual(mockLocalStorage.getItem(SAVE_KEY), v1Snapshot, 'v1 preserved after failed v3 migration');
    assertEqual(JSON.stringify(driver.getRawV2Internal()), v2Snapshot, 'v2 preserved after failed v3 migration');
    assertEqual(driver.getManifestRawInternal(), null, 'no partial v3 manifest left behind');
    assertEqual(driver.getStoredChunkCount(), 0, 'no partial v3 chunks left behind');

    // Recovery succeeds cleanly once transient error clears
    failWrites = false;
    const retryEngine = createEngine();
    assertEqual(await retryEngine.loadSavedWorldAsync(), true, 'retry migration succeeds after error clears');
    assertEqual(retryEngine.player.x, 7.5, 'retried migration restored player.x correctly');
    assertEqual(retryEngine.getChunkWorld()!.getLoadedChunkCount(), 400, 'all 400 chunks intact after retry');
  });

  console.log(`\nSummary: ${passed} passed, ${failed} failed.`);
  if (failed > 0) {
    throw new Error(`${failed} test(s) failed.`);
  }
}

void main();
