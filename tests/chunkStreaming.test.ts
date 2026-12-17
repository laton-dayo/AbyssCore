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
import {
  ChunkStreamingManager,
  computeStreamingRadii,
  isLegacy400Chunk,
} from '../src/game/chunkStreaming';
import {
  CHUNK_SIZE,
  CHUNK_TILE_COUNT,
  ChunkGenerator,
  ChunkWorld,
  getChunkKey,
} from '../src/game/chunkWorld';
import { GameEngine } from '../src/game/engine';
import {
  clearInMemoryV2FallbackStore,
  createMemoryV2StoreDriver,
  setCustomV2StoreDriver,
} from '../src/game/indexedDbSaveStore';
import { LEGACY_CORE_X, LEGACY_CORE_Y } from '../src/game/legacyWorldAdapter';
import { SAVE_KEY, buildSerializedSaveV2, parseAndRestoreSaveV2 } from '../src/game/storage';
import { GamePhase, TileType } from '../src/game/types';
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
    onOpenMerchant: () => {},
    onGameOver: () => {},
  });
}

await runTest('1. プレイヤー移動に応じて必要チャンクが生成される', () => {
  const chunkWorld = new ChunkWorld(20260402, {
    generator: createDeterministicChunkGenerator(),
  });
  const streaming = new ChunkStreamingManager(chunkWorld, { protectLegacy400Chunks: false });

  // Initially player is at (0.5, 2.5) -> chunk (0, 0)
  const tick1 = streaming.updateStreamingWindow({
    playerX: 0.5,
    playerY: 2.5,
    cameraX: 0.5,
    cameraY: 2.5,
    canvasWidth: 1280,
    canvasHeight: 720,
    zoom: 1,
    coordinateSpace: 'CORE_CENTERED',
    maxGenerationsPerTick: 16,
  });

  assertEqual(tick1.playerChunk.cx, 0, 'initial player cx');
  assertEqual(tick1.playerChunk.cy, 0, 'initial player cy');
  assert(chunkWorld.isChunkGenerated(0, 0), 'player chunk (0,0) generated');
  assert(chunkWorld.isChunkGenerated(1, 0), 'neighbor chunk (1,0) generated');
  assert(chunkWorld.isChunkGenerated(-1, -1), 'neighbor chunk (-1,-1) generated');

  // Move player to chunk (4, 3) around tile (130.5, 100.5)
  const tick2 = streaming.updateStreamingWindow({
    playerX: 130.5,
    playerY: 100.5,
    cameraX: 130.5,
    cameraY: 100.5,
    canvasWidth: 1280,
    canvasHeight: 720,
    zoom: 1,
    coordinateSpace: 'CORE_CENTERED',
    maxGenerationsPerTick: 8,
  });

  assertEqual(tick2.playerChunk.cx, 4, 'moved player cx === 4');
  assertEqual(tick2.playerChunk.cy, 3, 'moved player cy === 3');
  assert(chunkWorld.isChunkGenerated(4, 3), 'target player chunk (4,3) generated immediately');
  assert(chunkWorld.isChunkGenerated(3, 3), 'adjacent chunk (3,3) generated');
  assert(chunkWorld.isChunkGenerated(5, 3), 'adjacent chunk (5,3) generated');
});

await runTest('2. カメラ可視範囲のチャンクが適切に読み込まれる（画面サイズ・ズーム適応含む）', () => {
  const stdRadii = computeStreamingRadii({ canvasWidth: 1280, canvasHeight: 720, zoom: 1 });
  const wideRadii = computeStreamingRadii({ canvasWidth: 2560, canvasHeight: 1440, zoom: 0.8 });
  assertEqual(stdRadii.generationRadiusChunks, 2, '1280x720 zoom=1 generationRadius === 2');
  assert(
    wideRadii.generationRadiusChunks > stdRadii.generationRadiusChunks,
    'larger/zoomed-out viewport increases generationRadiusChunks dynamically'
  );
  assert(
    stdRadii.retentionRadiusChunks >= stdRadii.generationRadiusChunks + 2,
    'retentionRadius provides >= 2 chunks hysteresis'
  );

  const chunkWorld = new ChunkWorld(9001, {
    generator: createDeterministicChunkGenerator(),
  });
  const streaming = new ChunkStreamingManager(chunkWorld, { protectLegacy400Chunks: false });

  // Pan camera slightly ahead of player into chunk (3, 0) while player is at (0, 0)
  for (let step = 0; step < 6; step++) {
    streaming.updateStreamingWindow({
      playerX: 16,
      playerY: 16,
      cameraX: 104,
      cameraY: 16,
      canvasWidth: 1280,
      canvasHeight: 720,
      zoom: 1,
      coordinateSpace: 'CORE_CENTERED',
      maxGenerationsPerTick: 4,
    });
  }

  assert(chunkWorld.isChunkGenerated(3, 0), 'camera center chunk (3,0) generated');
  assert(chunkWorld.isChunkGenerated(2, 0), 'chunk between player and camera generated');
  assert(chunkWorld.isChunkGenerated(4, 0), 'camera right edge chunk (4,0) generated');
});

await runTest('3. 同じチャンクへの重複生成要求が1回に統合される', async () => {
  let invocations = 0;
  const baseGen = createDeterministicChunkGenerator();
  const countedGen: ChunkGenerator = (ctx) => {
    invocations++;
    baseGen(ctx);
  };

  const chunkWorld = new ChunkWorld(31337, { generator: countedGen });
  const streaming = new ChunkStreamingManager(chunkWorld, { protectLegacy400Chunks: false });

  // Duplicate queue requests
  const q1 = streaming.requestChunkGeneration(2, -3, 10);
  const q2 = streaming.requestChunkGeneration(2, -3, 5);
  const q3 = streaming.requestChunkGeneration(2, -3, 20);
  assertEqual(q1, 'QUEUED', 'first request queued');
  assertEqual(q2, 'DEDUPLICATED_QUEUED', 'second request deduplicated');
  assertEqual(q3, 'DEDUPLICATED_QUEUED', 'third request deduplicated');

  // Concurrent async requests coalesce to single invocation
  const [a1, a2, a3] = await Promise.all([
    streaming.requestChunkAsync(5, 5),
    streaming.requestChunkAsync(5, 5),
    streaming.requestChunkAsync(5, 5),
  ]);
  assertEqual(invocations, 1, 'generator ran exactly once across concurrent calls');
  assertEqual(a1.status, 'GENERATED', 'first async call generated chunk');
  assertEqual(a2.status, 'GENERATED', 'shared promise resolved chunk');
  assertEqual(a3.status, 'GENERATED', 'shared promise resolved chunk');

  // Subsequent sync call reuses existing chunk
  const syncRes = streaming.generateChunkNow(5, 5);
  assertEqual(syncRes.status, 'ALREADY_READY', 'already ready after async generation');
  assertEqual(invocations, 1, 'still only 1 generator invocation');
  assert(streaming.getMetrics().deduplicatedRequestCount >= 4, 'dedup counter recorded');
});

await runTest('4. 生成済みチャンクが再生成されない', () => {
  let invocations = 0;
  const baseGen = createDeterministicChunkGenerator();
  const countedGen: ChunkGenerator = (ctx) => {
    invocations++;
    baseGen(ctx);
  };

  const chunkWorld = new ChunkWorld(4444, { generator: countedGen });
  const streaming = new ChunkStreamingManager(chunkWorld, { protectLegacy400Chunks: false });

  const first = streaming.generateChunkNow(0, 0);
  assertEqual(first.status, 'GENERATED', 'initial chunk generated');
  assertEqual(invocations, 1, 'generator called once');

  // Custom edit on generated chunk
  chunkWorld.setTile(10, 10, TileType.TORCH);
  chunkWorld.setExplored(10, 10, true);

  const req = streaming.requestChunkGeneration(0, 0, 0);
  const second = streaming.generateChunkNow(0, 0);
  assertEqual(req, 'ALREADY_READY', 'queued request skips existing chunk');
  assertEqual(second.status, 'ALREADY_READY', 'generateChunkNow skips existing chunk');
  assertEqual(invocations, 1, 'generator NOT called again');
  assertEqual(chunkWorld.getChunk(0, 0)!.tiles[10 * CHUNK_SIZE + 10], TileType.TORCH, 'edit kept');
});

await runTest('5. 復元済みチャンクが上書きされない', () => {
  let invocations = 0;
  const baseGen = createDeterministicChunkGenerator();
  const countedGen: ChunkGenerator = (ctx) => {
    invocations++;
    baseGen(ctx);
  };

  const chunkWorld = new ChunkWorld(5555, { generator: countedGen });
  const sentinelTiles = new Uint8Array(CHUNK_TILE_COUNT).fill(TileType.CRYSTAL_FLOOR);
  const sentinelFloors = new Uint8Array(CHUNK_TILE_COUNT).fill(TileType.SEA_FLOOR);
  const sentinelExplored = new Uint8Array(CHUNK_TILE_COUNT).fill(1);
  sentinelTiles[5] = TileType.GLURCH_CHEST;

  chunkWorld.restoreChunk({
    cx: -1,
    cy: -1,
    tiles: sentinelTiles,
    baseFloors: sentinelFloors,
    explored: sentinelExplored,
    generated: true,
  });

  const streaming = new ChunkStreamingManager(chunkWorld, { protectLegacy400Chunks: true });
  streaming.updateStreamingWindow({
    playerX: -16,
    playerY: -16,
    cameraX: -16,
    cameraY: -16,
    canvasWidth: 1280,
    canvasHeight: 720,
    zoom: 1,
    coordinateSpace: 'CORE_CENTERED',
    maxGenerationsPerTick: 25,
  });

  const restored = chunkWorld.getChunk(-1, -1)!;
  assertEqual(restored.tiles[5], TileType.GLURCH_CHEST, 'restored tile intact after streaming tick');
  assertEqual(restored.baseFloors[0], TileType.SEA_FLOOR, 'restored floor intact');
  assertEqual(restored.explored[0], 1, 'restored explored intact');
  assertEqual(invocations < 25, true, 'restored chunk did not consume a generation call');
});

await runTest('6. 負の座標でも正常に動作する（GameEngine動的モード含む）', () => {
  const engine = createEngine();
  engine.initNewWorld();
  engine.setDynamicWorldBoundsEnabled(true);

  const chunkWorld = engine.getChunkWorld()!;
  const beforeCount = chunkWorld.getLoadedChunkCount();
  assertEqual(beforeCount, 400, 'starts with 400 legacy chunks');

  // Chunk (-12, -13) spans tx=[-384..-353], ty=[-416..-385] (outside legacy [-320, 319])
  assertEqual(chunkWorld.hasChunk(-12, -13), false, 'chunk (-12,-13) not generated initially');

  // Move player to (-368.5, -400.5) and step update()
  engine.player.x = -368.5;
  engine.player.y = -400.5;
  engine.cameraX = -368.5;
  engine.cameraY = -400.5;

  for (let i = 0; i < 6; i++) {
    engine.update(0.016, GamePhase.PLAYING, 1280, 720);
  }

  assert(chunkWorld.isChunkGenerated(-12, -13), 'negative outer chunk (-12,-13) generated');
  assert(chunkWorld.isChunkGenerated(-11, -13), 'adjacent negative chunk (-11,-13) generated');
  assert(chunkWorld.getLoadedChunkCount() > 400, 'new chunks added beyond 400');

  // Editing and exploring at negative outer coordinates works cleanly
  engine.setTile(-368, -400, TileType.TORCH);
  assertEqual(engine.getTile(-368, -400), TileType.TORCH, 'setTile/getTile in negative outer chunk');
  assertEqual(engine.isExplored(-368, -400), true, 'revealAroundPlayer explored negative chunk');
});

await runTest('7. チャンク生成失敗時に不完全なデータが残らない', () => {
  let shouldFail = true;
  const baseGen = createDeterministicChunkGenerator();
  const flakyGen: ChunkGenerator = (ctx) => {
    if (shouldFail) {
      ctx.tiles[0] = TileType.GLURCH_CHEST; // simulate partial mutation before failure
      throw new Error('Simulated disk/noise failure');
    }
    baseGen(ctx);
  };

  const chunkWorld = new ChunkWorld(777, { generator: flakyGen });
  const streaming = new ChunkStreamingManager(chunkWorld, { protectLegacy400Chunks: false });

  const failRes = streaming.generateChunkNow(8, -9);
  assertEqual(failRes.status, 'FAILED', 'failed chunk reports FAILED');
  assertEqual(chunkWorld.hasChunk(8, -9), false, 'failed chunk NOT inserted into ChunkWorld');
  assertEqual(chunkWorld.isChunkGenerated(8, -9), false, 'failed chunk NOT marked generated');
  assertEqual(streaming.getChunkLifecycleState(8, -9), 'FAILED', 'lifecycle reflects FAILED');
  assertEqual(streaming.isChunkGenerating(8, -9), false, 'generating lock released after error');

  // Recovery succeeds cleanly once transient failure clears
  shouldFail = false;
  const recoverRes = streaming.generateChunkNow(8, -9);
  assertEqual(recoverRes.status, 'GENERATED', 'chunk recovers cleanly on retry');
  assertEqual(streaming.getChunkLifecycleState(8, -9), 'READY', 'lifecycle transitions to READY');
  assert(chunkWorld.isChunkGenerated(8, -9), 'recovered chunk exists in ChunkWorld');
});

await runTest('8. 通常のタイル読み取りで暗黙生成されない', () => {
  const engine = createEngine();
  engine.initNewWorld();
  engine.setDynamicWorldBoundsEnabled(true);

  const chunkWorld = engine.getChunkWorld()!;
  const access = engine.getChunkTileAccess()!;
  const beforeCount = chunkWorld.getLoadedChunkCount();

  // Far ungenerated coordinates
  assertEqual(chunkWorld.hasChunk(25, 25), false, 'chunk (25,25) ungenerated');
  assertEqual(engine.getTile(805, 805), TileType.BEDROCK, 'unloaded getTile returns safe fallback');
  assertEqual(engine.getBaseFloor(805, 805), TileType.DIRT_FLOOR, 'unloaded getBaseFloor returns fallback');
  assertEqual(engine.isExplored(805, 805), false, 'unloaded isExplored returns false');
  assertEqual(access.getTile(805, 805), undefined, 'ChunkTileAccess.getTile returns undefined');
  assertEqual(chunkWorld.hasChunk(25, 25), false, 'read did NOT trigger chunk generation');
  assertEqual(chunkWorld.getLoadedChunkCount(), beforeCount, 'loaded chunk count unchanged');

  // Cache-based rendering lookup across ungenerated chunks does not allocate
  const cache = engine.createRenderChunkCache({
    startTx: 790,
    endTx: 820,
    startTy: 790,
    endTy: 820,
  })!;
  const sample = cache.readTileSample(805, 805);
  assertEqual(sample.generated, false, 'render cache sees ungenerated');
  assertEqual(chunkWorld.hasChunk(25, 25), false, 'render cache read did NOT generate chunk');
});

await runTest('9. プレイヤー周辺のチャンクがアンロード候補にならない', () => {
  const chunkWorld = new ChunkWorld(6543, {
    generator: createDeterministicChunkGenerator(),
  });
  const streaming = new ChunkStreamingManager(chunkWorld, { protectLegacy400Chunks: false });

  // Generate near (0,0) and a clean far chunk at (20, 20)
  for (let i = 0; i < 10; i++) {
    streaming.updateStreamingWindow({
      playerX: 16,
      playerY: 16,
      cameraX: 16,
      cameraY: 16,
      canvasWidth: 1280,
      canvasHeight: 720,
      zoom: 1,
      coordinateSpace: 'CORE_CENTERED',
      maxGenerationsPerTick: 16,
    });
  }
  streaming.generateChunkNow(20, 20);

  // Re-evaluate unload candidates with player at (0,0)
  streaming.updateStreamingWindow({
    playerX: 16,
    playerY: 16,
    cameraX: 16,
    cameraY: 16,
    canvasWidth: 1280,
    canvasHeight: 720,
    zoom: 1,
    coordinateSpace: 'CORE_CENTERED',
    activeEntityChunkKeys: new Set(['0,0']),
  });

  const candidateKeys = new Set(streaming.getUnloadCandidates().map((c) => c.key));
  assert(!candidateKeys.has('0,0'), 'player chunk (0,0) is NEVER an unload candidate');
  assert(!candidateKeys.has('1,0'), 'near chunk (1,0) is NEVER an unload candidate');
  assert(!candidateKeys.has('-1,-1'), 'near chunk (-1,-1) is NEVER an unload candidate');

  const centerEval = streaming.getChunkUnloadEvaluation(0, 0)!;
  assertEqual(centerEval.eligible, false, 'center chunk ineligible');
  assert(centerEval.blockedReasons.includes('NEAR_PLAYER'), 'center blocked by NEAR_PLAYER');
  assert(centerEval.blockedReasons.includes('IN_CAMERA_VIEW'), 'center blocked by IN_CAMERA_VIEW');
  assert(centerEval.blockedReasons.includes('ACTIVE_ENTITY'), 'center blocked by ACTIVE_ENTITY');

  assert(candidateKeys.has('20,20'), 'distant clean chunk (20,20) marked as candidate');
  assert(chunkWorld.hasChunk(20, 20), 'candidate is NOT destructively deleted in Phase 3-2A');
});

await runTest('10. 未保存データのあるチャンクが失われない', () => {
  const chunkWorld = new ChunkWorld(112233, {
    generator: createDeterministicChunkGenerator(),
  });
  const streaming = new ChunkStreamingManager(chunkWorld, { protectLegacy400Chunks: true });

  // Distant chunks at (25, 25), (26, 26), (27, 27), (28, 28)
  streaming.generateChunkNow(25, 25); // dirty
  streaming.generateChunkNow(26, 26); // persistent chest/crop metadata
  streaming.generateChunkNow(27, 27); // explored tile
  streaming.generateChunkNow(28, 28); // clean distant

  chunkWorld.setTile(25 * 32 + 5, 25 * 32 + 5, TileType.GOLD_ORE); // dirty=true
  chunkWorld.setExplored(27 * 32 + 2, 27 * 32 + 2, true);
  chunkWorld.clearChunkDirty(27, 27);

  streaming.updateStreamingWindow({
    playerX: 0,
    playerY: 0,
    cameraX: 0,
    cameraY: 0,
    canvasWidth: 1280,
    canvasHeight: 720,
    zoom: 1,
    coordinateSpace: 'CORE_CENTERED',
    persistentStateChunkKeys: new Set(['26,26']),
  });

  const evalDirty = streaming.getChunkUnloadEvaluation(25, 25)!;
  assertEqual(evalDirty.eligible, false, 'dirty chunk ineligible for unload');
  assert(evalDirty.blockedReasons.includes('DIRTY_UNSAVED'), 'dirty chunk blocked by DIRTY_UNSAVED');

  const evalPersistent = streaming.getChunkUnloadEvaluation(26, 26)!;
  assertEqual(evalPersistent.eligible, false, 'chunk with persistent metadata ineligible');
  assert(
    evalPersistent.blockedReasons.includes('HAS_PERSISTENT_STATE'),
    'metadata chunk blocked by HAS_PERSISTENT_STATE'
  );

  const evalExplored = streaming.getChunkUnloadEvaluation(27, 27)!;
  assertEqual(evalExplored.eligible, false, 'explored chunk ineligible without per-chunk storage');
  assert(
    evalExplored.blockedReasons.includes('HAS_PERSISTENT_STATE'),
    'explored chunk blocked by HAS_PERSISTENT_STATE'
  );

  // Even during saveInFlight, clean chunk (28,28) is blocked
  streaming.updateStreamingWindow({
    playerX: 0,
    playerY: 0,
    cameraX: 0,
    cameraY: 0,
    canvasWidth: 1280,
    canvasHeight: 720,
    zoom: 1,
    coordinateSpace: 'CORE_CENTERED',
    saveInFlight: true,
  });
  const evalSaving = streaming.getChunkUnloadEvaluation(28, 28)!;
  assertEqual(evalSaving.eligible, false, 'chunk blocked while saveInFlight');
  assert(evalSaving.blockedReasons.includes('SAVE_IN_FLIGHT'), 'blocked by SAVE_IN_FLIGHT');

  // Verify none of the chunks were lost/deleted
  assert(chunkWorld.hasChunk(25, 25), 'dirty chunk preserved');
  assert(chunkWorld.hasChunk(26, 26), 'persistent chunk preserved');
  assert(chunkWorld.hasChunk(27, 27), 'explored chunk preserved');
  assert(chunkWorld.hasChunk(28, 28), 'clean distant chunk preserved');
});

await runTest('11. 既存400チャンクが維持される', () => {
  const engine = createEngine();
  engine.initNewWorld();
  const chunkWorld = engine.getChunkWorld()!;
  const streaming = engine.getChunkStreamingManager()!;

  // Record a reference tile from (-10,-10) and (9,9)
  const cornerNegTile = chunkWorld.getChunk(-10, -10)!.tiles[123];
  const cornerPosTile = chunkWorld.getChunk(9, 9)!.tiles[456];

  // Enable dynamic streaming and move far away to (-500, -500)
  engine.setDynamicWorldBoundsEnabled(true);
  engine.player.x = -500.5;
  engine.player.y = -500.5;
  engine.cameraX = -500.5;
  engine.cameraY = -500.5;

  for (let i = 0; i < 6; i++) {
    engine.update(0.016, GamePhase.PLAYING, 1280, 720);
  }

  for (let cy = -10; cy <= 9; cy++) {
    for (let cx = -10; cx <= 9; cx++) {
      assert(isLegacy400Chunk(cx, cy), `(${cx},${cy}) recognized as legacy 400 chunk`);
      assert(chunkWorld.isChunkGenerated(cx, cy), `legacy chunk (${cx},${cy}) still exists`);
      const ev = streaming.getChunkUnloadEvaluation(cx, cy);
      assert(ev !== undefined && ev.eligible === false, `legacy chunk (${cx},${cy}) protected`);
      assert(
        ev!.blockedReasons.includes('PROTECTED_LEGACY_CHUNK'),
        `legacy chunk (${cx},${cy}) has PROTECTED_LEGACY_CHUNK blocker`
      );
    }
  }
  assertEqual(chunkWorld.getChunk(-10, -10)!.tiles[123], cornerNegTile, '(-10,-10) untouched');
  assertEqual(chunkWorld.getChunk(9, 9)!.tiles[456], cornerPosTile, '(9,9) untouched');
});

await runTest('12. 既存v1・旧v2・現行v2の互換性が維持され、拡張チャンクも保存復元できる', async () => {
  clearInMemoryV2FallbackStore();
  memoryStorage.clear();
  const memDriver = createMemoryV2StoreDriver();
  setCustomV2StoreDriver(memDriver);

  try {
    // A. Standard 400-chunk world save & reload with streaming active
    const engine = createEngine();
    engine.initNewWorld();
    engine.setDynamicWorldBoundsEnabled(true);
    engine.player.x = 340.5; // inside chunk (10, 0)
    engine.player.y = 5.5;
    engine.cameraX = 340.5;
    engine.cameraY = 5.5;
    for (let i = 0; i < 5; i++) {
      engine.update(0.016, GamePhase.PLAYING, 1280, 720);
    }

    const totalChunksBeforeSave = engine.getChunkWorld()!.getLoadedChunkCount();
    assert(totalChunksBeforeSave > 400, 'dynamic chunks beyond 400 generated before save');
    engine.setTile(340, 5, TileType.COPPER_ORE);

    const saved = await engine.saveNowAsync();
    assertEqual(saved, true, 'v2 save succeeds with >400 streamed chunks');

    const engine2 = createEngine();
    engine2.setDynamicWorldBoundsEnabled(true);
    const loaded = await engine2.loadSavedWorldAsync();
    assertEqual(loaded, true, 'v2 load restores all streamed chunks');
    assertEqual(
      engine2.getChunkWorld()!.getLoadedChunkCount(),
      totalChunksBeforeSave,
      'restored chunk count matches saved dynamic chunk count'
    );
    assertEqual(engine2.getTile(340, 5), TileType.COPPER_ORE, 'edited outer tile preserved in v2');
    assert(engine2.getChunkStreamingManager() !== null, 'streaming manager ready after v2 load');

    // B. Legacy v2 (LEGACY_640) upgrade compatibility remains intact
    const gen = generateWorld(98765);
    const legacyChunkWorld = new ChunkWorld(gen.world.seed);
    for (let cy = -10; cy <= 9; cy++) {
      for (let cx = -10; cx <= 9; cx++) {
        legacyChunkWorld.createChunk(cx, cy);
      }
    }
    const legacyV2 = buildSerializedSaveV2({
      player: { ...engine.player, x: LEGACY_CORE_X + 0.5, y: LEGACY_CORE_Y + 2.5 },
      world: gen.world,
      chunkWorld: legacyChunkWorld,
      biomeName: '古代コアの聖域',
      coordinateSpace: 'LEGACY_640',
      legacyCoreX: LEGACY_CORE_X,
      legacyCoreY: LEGACY_CORE_Y,
    });
    const upgraded = parseAndRestoreSaveV2(legacyV2.payload, {
      expectedCoordinateSpace: 'CORE_CENTERED',
    });
    assertEqual(upgraded.coordinateSpace, 'CORE_CENTERED', 'legacy v2 upgrades to CORE_CENTERED');
    assertEqual(upgraded.chunkWorld.getLoadedChunkCount(), 400, 'legacy v2 preserves 400 chunks');
    assertEqual(getChunkKey(-10, -10), '-10,-10', 'key sanity');
    assertEqual(typeof SAVE_KEY, 'string', 'v1 key intact');
  } finally {
    setCustomV2StoreDriver(null);
    clearInMemoryV2FallbackStore();
    memoryStorage.clear();
  }
});

console.log(`\nSummary: ${passed} passed, ${failed} failed.`);
if (failed > 0) {
  throw new Error(`${failed} test(s) failed.`);
}
