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

import { CHUNK_SIZE, CHUNK_TILE_COUNT, ChunkWorld, getChunkKey } from '../src/game/chunkWorld';
import { GameEngine } from '../src/game/engine';
import {
  clearInMemoryV2FallbackStore,
  createMemoryV2StoreDriver,
  setCustomV2StoreDriver,
  V2SaveStoreDriver,
} from '../src/game/indexedDbSaveStore';
import { LEGACY_CORE_X, LEGACY_CORE_Y } from '../src/game/legacyWorldAdapter';
import {
  buildSerializedSaveV2,
  ChunkEncodeCache,
  getSaveSummaryAsync,
  loadGameFromStorage,
  loadGameFromStorageAsync,
  parseAndRestoreSaveV2,
  SAVE_KEY,
  saveGameToStorage,
  SerializedSaveV2,
} from '../src/game/storage';
import { CropType, GamePhase, TileType } from '../src/game/types';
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

function resetStores(driver?: V2SaveStoreDriver | null): void {
  mockLocalStorage.clear();
  clearInMemoryV2FallbackStore();
  setCustomV2StoreDriver(driver ?? createMemoryV2StoreDriver());
}

async function main(): Promise<void> {
  await runTest('1. 既存v1セーブをLocalStorageから正常に読み込める', () => {
    resetStores();
    const { player, world } = createLegacyWorldAndPlayer();
    world.tiles[322 * 640 + 322] = TileType.IRON_ORE;
    world.baseFloors[322 * 640 + 322] = TileType.STONE_FLOOR;
    world.explored[160 * 640 + 150] = 1;
    player.x = 321.5;
    player.y = 323.5;

    const ok = saveGameToStorage(player, world, '古代コアの聖域');
    assertEqual(ok, true, 'v1 saveGameToStorage succeeds');
    const rawV1 = mockLocalStorage.getItem(SAVE_KEY);
    assert(rawV1 !== null && rawV1.length > 0, 'abyssal_core_save_v1 is populated');

    const loaded = loadGameFromStorage();
    assert(loaded !== null, 'loadGameFromStorage returns parsed v1 save');
    assertEqual(loaded!.world.tiles[322 * 640 + 322], TileType.IRON_ORE, 'v1 tile preserved');
    assertEqual(loaded!.world.baseFloors[322 * 640 + 322], TileType.STONE_FLOOR, 'v1 baseFloor preserved');
    assertEqual(loaded!.world.explored[160 * 640 + 150], 1, 'v1 explored preserved');
    assertEqual(loaded!.player.x, 321.5, 'v1 player.x preserved');
  });

  await runTest('2. v1セーブからv2(CORE_CENTERED)へ非破壊移行でき、v1データが保全される', async () => {
    const driver = createMemoryV2StoreDriver();
    resetStores(driver);

    const { player, world } = createLegacyWorldAndPlayer();
    world.greatWallOpened = true;

    const tilesIdx = 315 * 640 + 315;
    world.tiles[tilesIdx] = TileType.GOLD_ORE;
    world.baseFloors[tilesIdx] = TileType.RUIN_FLOOR;
    world.explored[60 * 640 + 50] = 1;
    player.x = 321.5;
    player.y = 323.5;

    saveGameToStorage(player, world, '粘土の洞窟');
    const originalV1Snapshot = mockLocalStorage.getItem(SAVE_KEY);
    assert(originalV1Snapshot !== null, 'original v1 string exists');

    const loadEngine = createEngine();
    const ok = await loadEngine.loadSavedWorldAsync();
    assertEqual(ok, true, 'loadSavedWorldAsync succeeds via v1->v2 migration');
    const loadRes = loadEngine.getLastLoadResult();
    assert(loadRes !== null && loadRes.status === 'MIGRATED_V1_TO_V2', 'status is MIGRATED_V1_TO_V2');
    if (loadRes && loadRes.status === 'MIGRATED_V1_TO_V2') {
      assertEqual(loadRes.coordinateSpace, 'CORE_CENTERED', 'migrated to CORE_CENTERED');
    }
    assertEqual(loadEngine.getChunkWorld()!.getLoadedChunkCount(), 400, '400 chunks migrated');
    assertEqual(loadEngine.getTile(0, 0), TileType.CORE_ALTAR, 'ChunkWorld core stays at (0,0)');
    assertEqual(loadEngine.getTile(-5, -5), TileType.GOLD_ORE, 'legacy (315,315) tile maps to (-5,-5)');
    assertEqual(loadEngine.getBaseFloor(-5, -5), TileType.RUIN_FLOOR, 'legacy (315,315) baseFloor maps to (-5,-5)');
    assertEqual(loadEngine.isExplored(-270, -260), true, 'legacy (50,60) explored maps to (-270,-260)');
    assertEqual(loadEngine.player.x, 1.5, 'legacy player.x 321.5 -> 1.5');
    assertEqual(loadEngine.player.y, 3.5, 'legacy player.y 323.5 -> 3.5');
    assertEqual('tiles' in loadEngine.world, false, 'migrated runtime WorldData omits tiles');
    assertEqual('baseFloors' in loadEngine.world, false, 'migrated runtime WorldData omits baseFloors');
    assertEqual('explored' in loadEngine.world, false, 'migrated runtime WorldData omits explored');

    // v1 in LocalStorage must NEVER be deleted or overwritten
    assertEqual(mockLocalStorage.getItem(SAVE_KEY), originalV1Snapshot, 'v1 LocalStorage untouched after migration');

    // Subsequent load uses OK_V2 directly from v2 store with ZERO double conversion
    const reloadEngine = createEngine();
    const reloadOk = await reloadEngine.loadSavedWorldAsync();
    assertEqual(reloadOk, true, 'reload after migration succeeds');
    assertEqual(reloadEngine.getLastLoadResult()?.status, 'OK_V2', 'second load reads v2 directly');
    assertEqual(reloadEngine.player.x, 1.5, 'no double conversion on reload x');
    assertEqual(reloadEngine.player.y, 3.5, 'no double conversion on reload y');
    assertEqual(reloadEngine.getTile(-5, -5), TileType.GOLD_ORE, 'tile stays at (-5,-5)');
    assertEqual(mockLocalStorage.getItem(SAVE_KEY), originalV1Snapshot, 'v1 still untouched on v2 reload');
  });

  await runTest('3. v2保存→再読込ラウンドトリップでChunkWorldがCORE_CENTEREDで直接復元される', async () => {
    const driver = createMemoryV2StoreDriver();
    resetStores(driver);

    const engineA = createEngine();
    engineA.initNewWorld();
    engineA.setTile(8, 9, TileType.CRYSTAL_WALL);
    engineA.setBaseFloor(8, 9, TileType.LIT_FLOOR);
    engineA.setExplored(-300, -295, true);

    const saved = await engineA.saveNowAsync();
    assertEqual(saved, true, 'saveNowAsync returns true');
    assertEqual(engineA.getChunkWorld()!.getDirtyChunks().length, 0, 'dirty cleared after saveNowAsync');

    const rawSaved = driver.getRawInternal() as SerializedSaveV2;
    assertEqual(rawSaved.version, 2, 'saved payload version is 2');
    assertEqual(rawSaved.coordinateSpace, 'CORE_CENTERED', 'saved coordinateSpace is CORE_CENTERED');
    assertEqual(rawSaved.chunks.length, 400, 'all 400 generated chunks saved');

    const engineB = createEngine();
    const loaded = await engineB.loadSavedWorldAsync();
    assertEqual(loaded, true, 'loadSavedWorldAsync succeeds');
    const loadRes = engineB.getLastLoadResult();
    assert(loadRes !== null && loadRes.status === 'OK_V2', 'status is OK_V2');
    if (loadRes && loadRes.status === 'OK_V2') {
      assertEqual(loadRes.coordinateSpace, 'CORE_CENTERED', 'restored coordinateSpace is CORE_CENTERED');
    }
    assertEqual(engineB.getChunkWorld()!.getLoadedChunkCount(), 400, '400 chunks restored');
    assertEqual(engineB.getTile(8, 9), TileType.CRYSTAL_WALL, 'tile restored');
    assertEqual(engineB.getBaseFloor(8, 9), TileType.LIT_FLOOR, 'baseFloor restored');
    assertEqual(engineB.isExplored(-300, -295), true, 'explored restored');
    assertEqual(engineB.player.x, 0.5, 'player.x preserved on reload');
    assertEqual(engineB.player.y, 2.5, 'player.y preserved on reload');
    assertEqual('tiles' in engineB.world, false, 'restored v2 WorldData omits tiles');
    assertEqual('baseFloors' in engineB.world, false, 'restored v2 WorldData omits baseFloors');
    assertEqual('explored' in engineB.world, false, 'restored v2 WorldData omits explored');
  });

  await runTest('4 & 5. 負チャンク座標・4象限チャンク座標が正しく保存・復元される', async () => {
    const driver = createMemoryV2StoreDriver();
    resetStores(driver);

    const engineA = createEngine();
    engineA.initNewWorld();

    // 4 quadrants in CORE_CENTERED coordinates:
    // NW: (-319,-319) -> chunk (-10,-10)
    // NE: (310,-315) -> chunk (9,-10)
    // SW: (-315,310) -> chunk (-10,9)
    // SE: (310,310) -> chunk (9,9)
    const quadrantPoints: Array<[number, number, number, number, TileType]> = [
      [-319, -319, -10, -10, TileType.GOLD_ORE],
      [310, -315, 9, -10, TileType.SCARLET_ORE],
      [-315, 310, -10, 9, TileType.GALAXITE_ORE],
      [310, 310, 9, 9, TileType.SOLARITE_ORE],
    ];

    for (const [tx, ty, cx, cy, tile] of quadrantPoints) {
      engineA.setTile(tx, ty, tile);
      assert(engineA.getChunkWorld()!.isChunkDirty(cx, cy), `quadrant chunk (${cx},${cy}) dirty`);
    }

    assertEqual(await engineA.saveNowAsync(), true, 'save with 4 quadrants edits succeeds');

    const engineB = createEngine();
    assertEqual(await engineB.loadSavedWorldAsync(), true, 'reload 4 quadrants succeeds');
    const chunkWorldB = engineB.getChunkWorld()!;

    for (const [tx, ty, cx, cy, tile] of quadrantPoints) {
      const chunk = chunkWorldB.getChunk(cx, cy);
      assert(chunk !== undefined && chunk.generated, `chunk (${cx},${cy}) restored`);
      assertEqual(chunk!.key, getChunkKey(cx, cy), `chunk key matches (${cx},${cy})`);
      assertEqual(engineB.getTile(tx, ty), tile, `quadrant tile (${tx},${ty}) restored`);
    }
  });

  await runTest('6. 全400チャンクのtiles/baseFloors/exploredが1バイト単位で一致しDIRT_FLOOR(0)も保持される', async () => {
    const driver = createMemoryV2StoreDriver();
    resetStores(driver);

    const engineA = createEngine();
    engineA.initNewWorld();
    // Explicit DIRT_FLOOR (0) tile write in chunk (-1, -1)
    engineA.setTile(-20, -20, TileType.DIRT_FLOOR);
    engineA.setBaseFloor(-20, -20, TileType.DIRT_FLOOR);
    engineA.setExplored(-20, -20, 1);

    assertEqual(await engineA.saveNowAsync(), true, 'save succeeds');

    const engineB = createEngine();
    assertEqual(await engineB.loadSavedWorldAsync(), true, 'load succeeds');

    const cwA = engineA.getChunkWorld()!;
    const cwB = engineB.getChunkWorld()!;
    assertEqual(cwB.getLoadedChunkCount(), cwA.getLoadedChunkCount(), 'chunk count matches');

    for (const chunkA of cwA.getAllChunks()) {
      const chunkB = cwB.getChunk(chunkA.cx, chunkA.cy)!;
      assert(chunkB !== undefined && chunkB.generated === true, `chunk ${chunkA.key} exists`);
      for (let i = 0; i < CHUNK_TILE_COUNT; i++) {
        if (chunkA.tiles[i] !== chunkB.tiles[i]) {
          throw new Error(`tiles mismatch in ${chunkA.key}[${i}]`);
        }
        if (chunkA.baseFloors[i] !== chunkB.baseFloors[i]) {
          throw new Error(`baseFloors mismatch in ${chunkA.key}[${i}]`);
        }
        if (chunkA.explored[i] !== chunkB.explored[i]) {
          throw new Error(`explored mismatch in ${chunkA.key}[${i}]`);
        }
      }
    }
    assertEqual(engineB.getTile(-20, -20), TileType.DIRT_FLOOR, 'DIRT_FLOOR (0) preserved');
    assertEqual(engineB.isExplored(-20, -20), true, 'explored on DIRT_FLOOR preserved');
  });

  await runTest('7. playerとworldMetadata全フィールドがCORE_CENTEREDで正確に保存・復元される', async () => {
    const driver = createMemoryV2StoreDriver();
    resetStores(driver);

    const engineA = createEngine();
    engineA.initNewWorld();
    engineA.player.x = 15.25;
    engineA.player.y = -8.25;
    engineA.player.hp = 88;
    engineA.player.spawnX = 10.5;
    engineA.player.spawnY = 5.5;
    engineA.player.permanentHpBonus = 25;
    engineA.player.consumedGoldenLarvaMeat = true;
    engineA.player.discoveredRecipes = ['heart_berry+mushroom'];
    engineA.player.unlockedWorkbenches = ['WORKBENCH', 'COPPER_WORKBENCH'];

    engineA.world.chests['5,5'] = {
      key: '5,5',
      slots: [{ itemId: 'gold_ore', count: 12 }, ...Array(19).fill(null)],
    };
    engineA.world.furnaces = engineA.world.furnaces ?? {};
    engineA.world.furnaces['6,5'] = {
      key: '6,5',
      station: 'SMELTER',
      input: { itemId: 'iron_ore', count: 5 },
      output: { itemId: 'iron_ingot', count: 2 },
      progress: 1.5,
    };
    engineA.world.cookingPots = engineA.world.cookingPots ?? {};
    engineA.world.cookingPots['7,5'] = {
      key: '7,5',
      slot1: { itemId: 'heart_berry', count: 3 },
      slot2: { itemId: 'mushroom', count: 3 },
      output: null,
      progress: 0.8,
    };
    engineA.world.salvageStations = engineA.world.salvageStations ?? {};
    engineA.world.salvageStations['8,5'] = {
      key: '8,5',
      slots: [{ itemId: 'copper_sword', count: 1, durability: 20, maxDurability: 100 }, null, null, null, null, null],
    };
    engineA.world.crops['-9,-5'] = {
      tx: -9,
      ty: -5,
      type: CropType.GLOW_TULIP,
      stage: 2,
      progress: 0.75,
    };
    engineA.world.pins = [{ id: 'p1', tx: -20, ty: 10, label: '鉱脈', color: '#f59e0b' }];
    engineA.world.floorFires = { '-11,5': 7.5 };
    engineA.world.defeatedBosses = ['boss_glurch'];
    engineA.world.activatedStatues = { glurch: true, ghorm: false, malugaz: false };
    engineA.world.coreAwakened = true;
    engineA.world.greatWallOpened = true;
    engineA.world.cloakedMerchantUnlocked = true;
    engineA.world.scannedBosses = { ghorm: true, malugaz: true };
    engineA.world.ghormOrbitAngle = 1.25;
    engineA.world.beardedMerchantPos = { x: -3.5, y: 2.5 };
    engineA.world.cloakedMerchantPos = { x: 3.5, y: 2.5 };
    engineA.world.bossSigils = {
      glurch: { tx: 46, ty: -46 },
      ghorm: { tx: 250, ty: 0 },
      malugaz: { tx: -160, ty: -160 },
    };

    assertEqual(await engineA.saveNowAsync(), true, 'save with rich metadata succeeds');

    const engineB = createEngine();
    assertEqual(await engineB.loadSavedWorldAsync(), true, 'load with rich metadata succeeds');

    assertEqual(engineB.player.x, 15.25, 'player.x');
    assertEqual(engineB.player.y, -8.25, 'player.y');
    assertEqual(engineB.player.spawnX, 10.5, 'player.spawnX');
    assertEqual(engineB.player.spawnY, 5.5, 'player.spawnY');
    assertEqual(engineB.player.permanentHpBonus, 25, 'permanentHpBonus');
    assertEqual(engineB.player.consumedGoldenLarvaMeat, true, 'consumedGoldenLarvaMeat');
    assertEqual(engineB.world.chests['5,5']?.slots[0]?.count, 12, 'chest item count');
    assertEqual(engineB.world.furnaces?.['6,5']?.station, 'SMELTER', 'furnace station');
    assertEqual(engineB.world.furnaces?.['6,5']?.output?.itemId, 'iron_ingot', 'furnace output');
    assertEqual(engineB.world.cookingPots?.['7,5']?.slot1?.itemId, 'heart_berry', 'cookingPot slot1');
    assertEqual(engineB.world.salvageStations?.['8,5']?.slots[0]?.durability, 20, 'salvage durability');
    assertEqual(engineB.world.crops['-9,-5']?.type, CropType.GLOW_TULIP, 'crop type');
    assertEqual(engineB.world.pins?.length, 1, 'pins restored');
    assertEqual(engineB.world.pins?.[0]?.tx, -20, 'negative pin tx restored');
    assertEqual(engineB.world.floorFires?.['-11,5'], 7.5, 'floorFires restored');
    assertEqual(engineB.world.coreAwakened, true, 'coreAwakened restored');
    assertEqual(engineB.world.greatWallOpened, true, 'greatWallOpened restored');
    assertEqual(engineB.world.cloakedMerchantUnlocked, true, 'cloakedMerchantUnlocked restored');
    assertEqual(engineB.world.ghormOrbitAngle, 1.25, 'ghormOrbitAngle restored');
    assertEqual(engineB.world.bossSigils?.malugaz.tx, -160, 'malugaz sigil tx restored');
  });

  await runTest('8. 破損チャンク・不正メタ・不正Base64・重複key・ダウングレードを厳密検知して拒否する', () => {
    const engine = createEngine();
    engine.initNewWorld();
    const { payload } = buildSerializedSaveV2({
      player: engine.player,
      world: engine.world,
      chunkWorld: engine.getChunkWorld()!,
      biomeName: '古代コアの聖域',
      coordinateSpace: 'CORE_CENTERED',
      legacyCoreX: LEGACY_CORE_X,
      legacyCoreY: LEGACY_CORE_Y,
    });

    const clonePayload = () => JSON.parse(JSON.stringify(payload)) as SerializedSaveV2;

    const assertThrows = (fn: () => void, label: string) => {
      let threw = false;
      try {
        fn();
      } catch {
        threw = true;
      }
      assert(threw, `${label} throws`);
    };

    // chunkKey mismatch
    const badKey = clonePayload();
    badKey.chunks[0].chunkKey = '999,999';
    assertThrows(() => parseAndRestoreSaveV2(badKey), 'chunkKey mismatch');

    // decoded byte length != 1024
    const badLen = clonePayload();
    badLen.chunks[0].tilesB64 = btoa('abc');
    assertThrows(() => parseAndRestoreSaveV2(badLen), 'short tiles buffer');

    // generated !== true
    const badGen = clonePayload();
    badGen.chunks[0].generated = false;
    assertThrows(() => parseAndRestoreSaveV2(badGen), 'generated !== true');

    // duplicate chunkKey
    const dupKey = clonePayload();
    dupKey.chunks.push({ ...dupKey.chunks[0] });
    assertThrows(() => parseAndRestoreSaveV2(dupKey), 'duplicate chunkKey');

    // invalid Base64
    const badB64 = clonePayload();
    badB64.chunks[0].exploredB64 = 'not-valid-base64!!!';
    assertThrows(() => parseAndRestoreSaveV2(badB64), 'invalid Base64');

    // invalid coordinateSpace
    const badSpace = clonePayload() as unknown as Record<string, unknown>;
    badSpace.coordinateSpace = 'UNKNOWN_SPACE';
    assertThrows(() => parseAndRestoreSaveV2(badSpace), 'invalid coordinateSpace');

    // CORE_CENTERED -> LEGACY_640 downgrade must be rejected
    assertThrows(
      () => parseAndRestoreSaveV2(clonePayload(), { expectedCoordinateSpace: 'LEGACY_640' }),
      'downgrade CORE_CENTERED -> LEGACY_640 rejected'
    );
  });

  await runTest('9. IndexedDB書き込み失敗時に既存のv1および直前の正常なv2が破壊されずdirtyも維持される', async () => {
    let failWrites = false;
    const driver = createMemoryV2StoreDriver({
      simulateWriteError: () => (failWrites ? new Error('QuotaExceededError') : null),
    });
    resetStores(driver);

    // Prepare v1 backup
    const { player, world } = createLegacyWorldAndPlayer();
    saveGameToStorage(player, world, '古代コアの聖域');
    const v1Snapshot = mockLocalStorage.getItem(SAVE_KEY);

    // Write valid v2 first
    const engine = createEngine();
    engine.initNewWorld();
    engine.setTile(1, 1, TileType.IRON_ORE);
    assertEqual(await engine.saveNowAsync(), true, 'initial v2 save succeeds');
    const validV2Snapshot = JSON.stringify(driver.getRawInternal());

    // Mutate and simulate IndexedDB QuotaExceededError
    engine.setTile(2, 2, TileType.GOLD_ORE);
    assert(engine.getChunkWorld()!.isChunkDirty(0, 0), 'chunk (0,0) dirty before failed save');
    failWrites = true;
    const failedSave = await engine.saveNowAsync();
    assertEqual(failedSave, false, 'failed v2 write returns false');

    // Both v1 and previous valid v2 remain intact, dirty remains true
    assertEqual(mockLocalStorage.getItem(SAVE_KEY), v1Snapshot, 'v1 preserved on v2 failure');
    assertEqual(JSON.stringify(driver.getRawInternal()), validV2Snapshot, 'previous valid v2 preserved');
    assertEqual(engine.getChunkWorld()!.isChunkDirty(0, 0), true, 'dirty preserved when save fails');
  });

  await runTest('10. v2が破損している場合はv1へ無条件フォールバックせず明示エラーを返し、明示復旧でv1からCORE_CENTEREDへ復元できる', async () => {
    const driver = createMemoryV2StoreDriver();
    resetStores(driver);

    // Seed valid v1 backup in LocalStorage (legacy coords)
    const { player, world } = createLegacyWorldAndPlayer();
    player.x = 324.5;
    player.y = 322.5;
    world.tiles[324 * 640 + 324] = TileType.COPPER_WORKBENCH;
    saveGameToStorage(player, world, '古代コアの聖域');
    const v1Snapshot = mockLocalStorage.getItem(SAVE_KEY);

    // Put corrupted v2 payload in IndexedDB
    driver.setCorruptedRawInternal({ version: 2, broken: true });

    const summary = await getSaveSummaryAsync();
    assertEqual(summary?.corruptedV2, true, 'getSaveSummaryAsync flags corruptedV2');
    assertEqual(summary?.hasV1Backup, true, 'hasV1Backup is true');

    const loadEngine = createEngine();
    const ok = await loadEngine.loadSavedWorldAsync();
    assertEqual(ok, false, 'loadSavedWorldAsync rejects corrupted v2 without falling back to v1');
    const res = loadEngine.getLastLoadResult();
    assertEqual(res?.status, 'CORRUPTED_V2', 'status is CORRUPTED_V2');
    if (res?.status === 'CORRUPTED_V2') {
      assertEqual(res.hasV1Backup, true, 'CORRUPTED_V2 exposes hasV1Backup');
    }

    // Explicit recovery restores from v1 into CORE_CENTERED without deleting v1
    const recovered = await loadEngine.recoverFromCorruptedV2Async();
    assertEqual(recovered, true, 'recoverFromCorruptedV2Async succeeds');
    assertEqual(loadEngine.player.x, 4.5, 'recovered player.x converted from 324.5 -> 4.5');
    assertEqual(loadEngine.getTile(4, 4), TileType.COPPER_WORKBENCH, 'recovered tile at (4,4) from legacy (324,324)');
    assertEqual(mockLocalStorage.getItem(SAVE_KEY), v1Snapshot, 'v1 still intact after recovery');
  });

  await runTest('11. ChunkEncodeCacheはdirtyのみ再エンコードしつつ全400生成チャンクを常に保存する', () => {
    const driver = createMemoryV2StoreDriver();
    resetStores(driver);

    const engine = createEngine();
    engine.initNewWorld();
    const chunkWorld = engine.getChunkWorld()!;
    const cache = new ChunkEncodeCache();

    const pass1 = cache.encodeAllGeneratedChunks(chunkWorld);
    assertEqual(pass1.chunks.length, 400, 'pass1 saves all 400 chunks');
    assertEqual(pass1.reencodedKeys.length, 400, 'pass1 encodes 400 chunks initially');

    // Mutate only chunk (0,0) -> only that 1 chunk should be re-encoded, yet ALL 400 saved
    engine.setTile(1, 1, TileType.SCARLET_ORE);
    const pass2 = cache.encodeAllGeneratedChunks(chunkWorld);
    assertEqual(pass2.chunks.length, 400, 'pass2 still outputs ALL 400 generated chunks (not dirty-only)');
    assertEqual(pass2.reencodedKeys.length, 1, 'pass2 re-encodes only the 1 dirty chunk');
    assertEqual(pass2.reencodedKeys[0], '0,0', 're-encoded key is 0,0');
  });

  await runTest('12. 非同期保存中の変更はrevision不一致として検知されdirty維持＆再保存される', async () => {
    let releaseFirstWrite: (() => void) | null = null;
    let writeCount = 0;
    let storedSave: unknown | null = null;
    let storedSummary: unknown | null = null;

    const customAsyncDriver: V2SaveStoreDriver = {
      isAsync: true,
      async readRawSave() {
        return storedSave;
      },
      async readSummary() {
        return storedSummary;
      },
      async clearV2() {
        storedSave = null;
        storedSummary = null;
      },
      async writeSaveAndSummary(save, summary) {
        writeCount++;
        if (writeCount === 1) {
          await new Promise<void>((resolve) => {
            releaseFirstWrite = resolve;
          });
        }
        storedSave = structuredClone(save);
        storedSummary = { ...summary };
      },
    };
    resetStores(customAsyncDriver);

    const engine = createEngine();
    engine.initNewWorld();
    engine.setTile(1, 1, TileType.IRON_ORE);

    const savePromise = engine.saveNowAsync();
    assert(releaseFirstWrite !== null, 'first write is in flight');

    // Mutate same chunk (0,0) WHILE Save 1 is in flight!
    engine.setTile(2, 1, TileType.GOLD_ORE);
    assertEqual(engine.getChunkWorld()!.isChunkDirty(0, 0), true, 'chunk (0,0) dirty during write');

    releaseFirstWrite!();
    const ok = await savePromise;
    assertEqual(ok, true, 'savePromise resolves true');
    assertEqual(writeCount, 2, 'follow-up save ran automatically for mid-save mutation');
    assertEqual(engine.getChunkWorld()!.isChunkDirty(0, 0), false, 'dirty cleared only after follow-up save');

    const reloadEngine = createEngine();
    assertEqual(await reloadEngine.loadSavedWorldAsync(), true, 'reload succeeds');
    assertEqual(reloadEngine.getTile(1, 1), TileType.IRON_ORE, 'pre-save edit persisted');
    assertEqual(reloadEngine.getTile(2, 1), TileType.GOLD_ORE, 'mid-save edit persisted');
  });

  await runTest('13. 連続・重複saveNowAsync呼び出しが直列化され順序逆転で上書きされない', async () => {
    const gateResolvers: Array<() => void> = [];
    let storedSave: unknown | null = null;
    let storedSummary: unknown | null = null;

    const queuedDriver: V2SaveStoreDriver = {
      isAsync: true,
      async readRawSave() {
        return storedSave;
      },
      async readSummary() {
        return storedSummary;
      },
      async clearV2() {
        storedSave = null;
        storedSummary = null;
      },
      async writeSaveAndSummary(save, summary) {
        await new Promise<void>((resolve) => {
          gateResolvers.push(resolve);
        });
        storedSave = structuredClone(save);
        storedSummary = { ...summary };
      },
    };
    resetStores(queuedDriver);

    const engine = createEngine();
    engine.initNewWorld();
    engine.setTile(5, 5, TileType.TORCH);
    const p1 = engine.saveNowAsync();
    assertEqual(gateResolvers.length, 1, 'Save 1 started immediately');

    engine.setTile(6, 5, TileType.FURNACE);
    const p2 = engine.saveNowAsync();
    engine.setTile(7, 5, TileType.COPPER_ANVIL);
    const p3 = engine.saveNowAsync();
    assertEqual(p2, p3, 'overlapping queued saves coalesce cleanly');
    assertEqual(gateResolvers.length, 1, 'Save 2 waits until Save 1 finishes');

    gateResolvers[0]();
    await p1;
    await Promise.resolve();
    await Promise.resolve();
    assertEqual(gateResolvers.length, 2, 'Save 2 started after Save 1 resolved');

    gateResolvers[1]();
    const [res2, res3] = await Promise.all([p2, p3]);
    assertEqual(res2, true, 'p2 succeeded');
    assertEqual(res3, true, 'p3 succeeded');

    const reloadEngine = createEngine();
    assertEqual(await reloadEngine.loadSavedWorldAsync(), true, 'reload after serialized saves succeeds');
    assertEqual(reloadEngine.getTile(5, 5), TileType.TORCH, 'Save 1 edit present');
    assertEqual(reloadEngine.getTile(6, 5), TileType.FURNACE, 'Save 2 edit present');
    assertEqual(reloadEngine.getTile(7, 5), TileType.COPPER_ANVIL, 'Save 3 edit present');
  });

  await runTest('14. 自動保存・手動保存・デバッグアイテム保護の挙動が正しい', async () => {
    const driver = createMemoryV2StoreDriver();
    resetStores(driver);

    const engine = createEngine();
    engine.initNewWorld();

    engine.debugItemsGrantedInSession = true;
    assertEqual(engine.saveNow(), false, 'saveNow blocked when debugItemsGrantedInSession=true');
    assertEqual(await engine.saveNowAsync(), false, 'saveNowAsync blocked when debugItemsGrantedInSession=true');
    assertEqual(driver.getRawInternal(), null, 'nothing written while debug protected');

    engine.debugItemsGrantedInSession = false;
    engine.setTile(3, 3, TileType.SMELTER);
    for (let i = 0; i < 320; i++) {
      engine.update(0.05, GamePhase.PLAYING, 800, 600);
    }
    await engine.flushPendingSaves();

    assert(driver.getRawInternal() !== null, '15s auto-save wrote v2 save to store');
    assertEqual(engine.getChunkWorld()!.isChunkDirty(0, 0), false, 'dirty cleared after auto-save flush');

    const reloadEngine = createEngine();
    assertEqual(await reloadEngine.loadSavedWorldAsync(), true, 'auto-saved world reloads cleanly');
    assertEqual(reloadEngine.getTile(3, 3), TileType.SMELTER, 'auto-saved tile persisted');

    setCustomV2StoreDriver(null);
    clearInMemoryV2FallbackStore();
    const syncEngine = createEngine();
    syncEngine.initNewWorld();
    syncEngine.setTile(4, 4, TileType.FURNACE);
    assertEqual(syncEngine.saveNow(), true, 'sync fallback saveNow works without native IndexedDB');
    const syncReload = createEngine();
    assertEqual(syncReload.loadSavedWorld(), true, 'sync fallback loadSavedWorld works');
    assertEqual(syncReload.getTile(4, 4), TileType.FURNACE, 'sync fallback tile preserved');
    assertEqual(mockLocalStorage.getItem(SAVE_KEY), null, 'sync fallback never overwrites abyssal_core_save_v1');
  });

  await runTest('15. リッチなメタデータを持つv1セーブがCORE_CENTEREDへ1回のみ移行される', async () => {
    const driver = createMemoryV2StoreDriver();
    resetStores(driver);

    const { player, world } = createLegacyWorldAndPlayer();
    player.x = 330.25;
    player.y = 310.75;
    player.spawnX = 325.5;
    player.spawnY = 322.5;
    world.chests['325,325'] = {
      key: '325,325',
      slots: [{ itemId: 'scarlet_ore', count: 7 }, ...Array(19).fill(null)],
    };
    world.furnaces = {
      '318,320': {
        key: '318,320',
        station: 'FURNACE',
        input: { itemId: 'copper_ore', count: 4 },
        output: null,
        progress: 0.4,
      },
    };
    world.cookingPots = {
      '319,321': {
        key: '319,321',
        slot1: { itemId: 'heart_berry', count: 2 },
        slot2: null,
        output: null,
        progress: 0.2,
      },
    };
    world.salvageStations = {
      '322,318': {
        key: '322,318',
        slots: [null, null, null, null, null, null],
      },
    };
    world.crops['312,328'] = {
      tx: 312,
      ty: 328,
      type: CropType.HEART_BERRY,
      stage: 1,
      progress: 0.5,
    };
    world.pins = [{ id: 'p_v1', tx: 300, ty: 290, label: '拠点', color: '#38bdf8' }];
    world.placedTileKeys = ['325,325', '318,320'];
    world.skylights = ['310,315'];
    world.floorFires = { '161,161': 6.0 };
    world.beardedMerchantPos = { x: 316.5, y: 322.5 };
    world.cloakedMerchantPos = { x: 323.5, y: 322.5 };
    world.bossSigils = {
      glurch: { tx: 366, ty: 274 },
      ghorm: { tx: 570, ty: 320 },
      malugaz: { tx: 160, ty: 160 },
    };

    saveGameToStorage(player, world, '忘れられた遺跡');
    const v1Snapshot = mockLocalStorage.getItem(SAVE_KEY);

    const engine = createEngine();
    assertEqual(await engine.loadSavedWorldAsync(), true, 'v1 rich migration succeeds');
    assertEqual(engine.getLastLoadResult()?.status, 'MIGRATED_V1_TO_V2', 'status MIGRATED_V1_TO_V2');
    assertEqual(engine.player.x, 10.25, 'player.x migrated (-320)');
    assertEqual(engine.player.y, -9.25, 'player.y migrated (-320)');
    assertEqual(engine.player.spawnX, 5.5, 'player.spawnX migrated (-320)');
    assertEqual(engine.player.spawnY, 2.5, 'player.spawnY migrated (-320)');
    assertEqual(engine.world.chests['5,5']?.slots[0]?.count, 7, 'chest key converted to 5,5');
    assertEqual(engine.world.furnaces?.['-2,0']?.station, 'FURNACE', 'furnace key converted to -2,0');
    assertEqual(engine.world.cookingPots?.['-1,1']?.slot1?.count, 2, 'cookingPot key converted to -1,1');
    assert(Boolean(engine.world.salvageStations?.['2,-2']), 'salvage key converted to 2,-2');
    assertEqual(engine.world.crops['-8,8']?.tx, -8, 'crop tx converted to -8');
    assertEqual(engine.world.crops['-8,8']?.ty, 8, 'crop ty converted to 8');
    assertEqual(engine.world.pins?.[0]?.tx, -20, 'pin tx converted to -20');
    assertEqual(engine.world.pins?.[0]?.ty, -30, 'pin ty converted to -30');
    assert(Boolean(engine.world.placedTileKeys?.includes('5,5')), 'placedTileKeys converted');
    assert(Boolean(engine.world.skylights?.includes('-10,-5')), 'skylights converted');
    assertEqual(engine.world.floorFires?.['-159,-159'], 6.0, 'floorFires converted');
    assertEqual(engine.world.beardedMerchantPos?.x, -3.5, 'beardedMerchantPos converted');
    assertEqual(engine.world.cloakedMerchantPos?.x, 3.5, 'cloakedMerchantPos converted');
    assertEqual(engine.world.bossSigils?.glurch.tx, 46, 'glurch sigil converted');
    assertEqual(engine.world.bossSigils?.malugaz.tx, -160, 'malugaz sigil converted');
    assertEqual(mockLocalStorage.getItem(SAVE_KEY), v1Snapshot, 'v1 untouched');
  });

  await runTest('16. 旧v2(LEGACY_640)セーブをCORE_CENTEREDへ自動移行しチャンク非変換・二重変換なしを保証する', async () => {
    const driver = createMemoryV2StoreDriver();
    resetStores(driver);

    const { player, world } = createLegacyWorldAndPlayer();
    player.x = 328.5;
    player.y = 315.5;
    player.spawnX = 322.5;
    player.spawnY = 321.5;
    world.tiles[310 * 640 + 312] = TileType.OCTARINE_ORE;
    world.explored[310 * 640 + 312] = 1;
    world.chests['324,326'] = {
      key: '324,326',
      slots: [{ itemId: 'gem', count: 3 }, ...Array(19).fill(null)],
    };
    world.crops['315,322'] = {
      tx: 315,
      ty: 322,
      type: CropType.GLOW_TULIP,
      stage: 2,
      progress: 0.9,
    };
    world.pins = [{ id: 'p_old_v2', tx: 290, ty: 340, label: '旧v2ピン', color: '#ef4444' }];
    world.placedTileKeys = ['324,326'];
    world.skylights = ['319,319'];
    world.floorFires = { '160,162': 5.5 };
    world.beardedMerchantPos = { x: 316.5, y: 322.5 };
    world.cloakedMerchantPos = { x: 323.5, y: 322.5 };
    world.bossSigils = {
      glurch: { tx: 366, ty: 274 },
      ghorm: { tx: 570, ty: 320 },
      malugaz: { tx: 160, ty: 160 },
    };

    const tempEngine = createEngine();
    tempEngine.initNewWorld();
    const legacyChunkWorld = new ChunkWorld(world.seed);
    const { LegacyWorldAdapter } = await import('../src/game/legacyWorldAdapter');
    const adapter = new LegacyWorldAdapter(world, legacyChunkWorld, {
      coreX: LEGACY_CORE_X,
      coreY: LEGACY_CORE_Y,
    });
    adapter.migrateAll();

    // Seed old v2 with coordinateSpace: 'LEGACY_640' into IndexedDB
    const legacyV2Built = buildSerializedSaveV2({
      player,
      world,
      chunkWorld: legacyChunkWorld,
      biomeName: 'アゼオスの原生地域',
      coordinateSpace: 'LEGACY_640',
      legacyCoreX: LEGACY_CORE_X,
      legacyCoreY: LEGACY_CORE_Y,
    });
    await driver.writeSaveAndSummary(legacyV2Built.payload, legacyV2Built.summary);

    const engine = createEngine();
    assertEqual(await engine.loadSavedWorldAsync(), true, 'old v2 (LEGACY_640) upgrade succeeds');
    const loadRes = engine.getLastLoadResult();
    assert(loadRes !== null && loadRes.status === 'OK_V2', 'old v2 returns OK_V2');
    if (loadRes && loadRes.status === 'OK_V2') {
      assertEqual(loadRes.coordinateSpace, 'CORE_CENTERED', 'upgraded result is CORE_CENTERED');
    }

    // Chunks must NOT be shifted; (-8, -10) stays at (-8, -10) and core at (0, 0)
    assertEqual(engine.getTile(0, 0), TileType.CORE_ALTAR, 'ChunkWorld core unaltered at (0,0)');
    assertEqual(engine.getTile(-8, -10), TileType.OCTARINE_ORE, 'ChunkWorld (-8,-10) unaltered');
    assertEqual(engine.isExplored(-8, -10), true, 'ChunkWorld explored (-8,-10) unaltered');

    // Player and metadata shifted by (-320, -320) once
    assertEqual(engine.player.x, 8.5, 'player.x upgraded 328.5 -> 8.5');
    assertEqual(engine.player.y, -4.5, 'player.y upgraded 315.5 -> -4.5');
    assertEqual(engine.player.spawnX, 2.5, 'player.spawnX upgraded 322.5 -> 2.5');
    assertEqual(engine.player.spawnY, 1.5, 'player.spawnY upgraded 321.5 -> 1.5');
    assertEqual(engine.world.chests['4,6']?.slots[0]?.count, 3, 'chest key upgraded 324,326 -> 4,6');
    assertEqual(engine.world.crops['-5,2']?.tx, -5, 'crop tx upgraded 315 -> -5');
    assertEqual(engine.world.pins?.[0]?.tx, -30, 'pin tx upgraded 290 -> -30');
    assertEqual(engine.world.pins?.[0]?.ty, 20, 'pin ty upgraded 340 -> 20');
    assert(Boolean(engine.world.skylights?.includes('-1,-1')), 'skylights upgraded 319,319 -> -1,-1');
    assertEqual(engine.world.floorFires?.['-160,-158'], 5.5, 'floorFires upgraded');

    // Persisted store was rewritten as CORE_CENTERED
    const storedAfter = driver.getRawInternal() as SerializedSaveV2;
    assertEqual(storedAfter.coordinateSpace, 'CORE_CENTERED', 'stored v2 upgraded to CORE_CENTERED');
    assertEqual(storedAfter.chunks.length, 400, 'all 400 chunks preserved');
    assertEqual('tiles' in engine.world, false, 'upgraded v2 WorldData omits tiles');
    assertEqual('baseFloors' in engine.world, false, 'upgraded v2 WorldData omits baseFloors');
    assertEqual('explored' in engine.world, false, 'upgraded v2 WorldData omits explored');

    const summaryAfter = await getSaveSummaryAsync();
    assertEqual(summaryAfter?.coordinateSpace, 'CORE_CENTERED', 'summary updated to CORE_CENTERED');

    // Second reload must NOT double-convert!
    const engineReload = createEngine();
    assertEqual(await engineReload.loadSavedWorldAsync(), true, 'second reload after upgrade succeeds');
    assertEqual(engineReload.player.x, 8.5, 'no double conversion on player.x');
    assertEqual(engineReload.player.y, -4.5, 'no double conversion on player.y');
    assertEqual(engineReload.world.chests['4,6']?.slots[0]?.count, 3, 'no double conversion on chest');
    assertEqual(engineReload.world.bossSigils?.malugaz.tx, -160, 'no double conversion on malugaz sigil');
  });

  await runTest('17. 旧v2->CORE_CENTERED移行書き込み失敗時に元のLEGACY_640 v2とv1が保全される', async () => {
    let failWrites = false;
    const driver = createMemoryV2StoreDriver({
      simulateWriteError: () => (failWrites ? new Error('Simulated IDB upgrade failure') : null),
    });
    resetStores(driver);

    const { player, world } = createLegacyWorldAndPlayer();
    player.x = 325.5;
    player.y = 324.5;
    saveGameToStorage(player, world, '古代コアの聖域');
    const v1Snapshot = mockLocalStorage.getItem(SAVE_KEY);

    const legacyChunkWorld = new ChunkWorld(world.seed);
    const { LegacyWorldAdapter } = await import('../src/game/legacyWorldAdapter');
    new LegacyWorldAdapter(world, legacyChunkWorld, {
      coreX: LEGACY_CORE_X,
      coreY: LEGACY_CORE_Y,
    }).migrateAll();

    const legacyV2Built = buildSerializedSaveV2({
      player,
      world,
      chunkWorld: legacyChunkWorld,
      biomeName: '古代コアの聖域',
      coordinateSpace: 'LEGACY_640',
      legacyCoreX: LEGACY_CORE_X,
      legacyCoreY: LEGACY_CORE_Y,
    });
    await driver.writeSaveAndSummary(legacyV2Built.payload, legacyV2Built.summary);
    const legacyV2Snapshot = JSON.stringify(driver.getRawInternal());

    // Fail upgrade write
    failWrites = true;
    const engine = createEngine();
    const ok = await engine.loadSavedWorldAsync();
    assertEqual(ok, false, 'failed upgrade load returns false');
    assertEqual(engine.getLastLoadResult()?.status, 'MIGRATION_FAILED', 'status is MIGRATION_FAILED');

    // Original LEGACY_640 v2 AND LocalStorage v1 must stay completely intact!
    assertEqual(JSON.stringify(driver.getRawInternal()), legacyV2Snapshot, 'existing LEGACY_640 v2 intact after failed upgrade');
    assertEqual(mockLocalStorage.getItem(SAVE_KEY), v1Snapshot, 'v1 LocalStorage intact after failed upgrade');

    // Once transient error clears, retry upgrade succeeds cleanly!
    failWrites = false;
    const retryEngine = createEngine();
    assertEqual(await retryEngine.loadSavedWorldAsync(), true, 'retry upgrade succeeds once write error clears');
    assertEqual(retryEngine.player.x, 5.5, 'retry upgraded player.x to 5.5');
  });

  await runTest('18. 破損した旧v2(LEGACY_640)セーブは正常な移行対象と誤認せずCORRUPTED_V2を返す', async () => {
    const driver = createMemoryV2StoreDriver();
    resetStores(driver);

    const { player, world } = createLegacyWorldAndPlayer();
    const legacyChunkWorld = new ChunkWorld(world.seed);
    const { LegacyWorldAdapter } = await import('../src/game/legacyWorldAdapter');
    new LegacyWorldAdapter(world, legacyChunkWorld, {
      coreX: LEGACY_CORE_X,
      coreY: LEGACY_CORE_Y,
    }).migrateAll();

    const legacyV2Built = buildSerializedSaveV2({
      player,
      world,
      chunkWorld: legacyChunkWorld,
      biomeName: '古代コアの聖域',
      coordinateSpace: 'LEGACY_640',
      legacyCoreX: LEGACY_CORE_X,
      legacyCoreY: LEGACY_CORE_Y,
    });
    const broken = JSON.parse(JSON.stringify(legacyV2Built.payload)) as SerializedSaveV2;
    broken.chunks[0].tilesB64 = 'corrupted-base64!!!';
    driver.setCorruptedRawInternal(broken);

    const engine = createEngine();
    const ok = await engine.loadSavedWorldAsync();
    assertEqual(ok, false, 'corrupted LEGACY_640 v2 rejected');
    assertEqual(engine.getLastLoadResult()?.status, 'CORRUPTED_V2', 'status is CORRUPTED_V2 (never MIGRATION_FAILED/OK_V2)');
  });

  console.log(`\nSummary: ${passed} passed, ${failed} failed.`);
  if (failed > 0) {
    throw new Error(`${failed} test(s) failed.`);
  }
}

void main();
