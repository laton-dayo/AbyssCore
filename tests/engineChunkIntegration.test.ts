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

import { CHUNK_SIZE } from '../src/game/chunkWorld';
import { GameEngine } from '../src/game/engine';
import {
  LEGACY_CORE_X,
  LEGACY_CORE_Y,
  NEW_CORE_X,
  NEW_CORE_Y,
  getLegacyCoreCenter,
  legacyTileToNewTile,
  legacyToNewCoord,
  newTileToLegacyTile,
  newToLegacyCoord,
} from '../src/game/legacyWorldAdapter';
import { TileType } from '../src/game/types';
import {
  CORE_X,
  CORE_Y,
  GREAT_WALL_INNER,
  GREAT_WALL_OUTER,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from '../src/game/worldGen';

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

function runTest(name: string, fn: () => void): void {
  try {
    fn();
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

// Create one initialized engine to inspect full 409,600-tile migration
mockLocalStorage.clear();
const baseEngine = createEngine();
baseEngine.initNewWorld();

runTest('1. 旧640×640ワールドの全409,600タイルを移行でき、ランタイムWorldDataに旧配列を持たない', () => {
  const chunkWorld = baseEngine.getChunkWorld();
  const adapter = baseEngine.getLegacyWorldAdapter();
  const access = baseEngine.getChunkTileAccess();

  assert(chunkWorld !== null, 'ChunkWorld is initialized');
  assert(adapter !== null, 'LegacyWorldAdapter is initialized');
  assert(access !== null, 'ChunkTileAccess is initialized');

  assertEqual('tiles' in baseEngine.world, false, 'runtime WorldData omits tiles');
  assertEqual('baseFloors' in baseEngine.world, false, 'runtime WorldData omits baseFloors');
  assertEqual('explored' in baseEngine.world, false, 'runtime WorldData omits explored');

  assertEqual(baseEngine.world.width, WORLD_WIDTH, 'world width stays 640');
  assertEqual(baseEngine.world.height, WORLD_HEIGHT, 'world height stays 640');
  assertEqual(chunkWorld!.getLoadedChunkCount(), 400, '20x20 = 400 chunks loaded');

  // Verify tiles & baseFloors match generated source 100%, and initial revealAroundPlayer(8) wrote explored directly into ChunkWorld
  const { tiles, baseFloors, explored } = adapter!.legacyWorld;
  for (let y = 0; y < WORLD_HEIGHT; y++) {
    const newY = y - LEGACY_CORE_Y;
    const rowOff = y * WORLD_WIDTH;
    for (let x = 0; x < WORLD_WIDTH; x++) {
      const newX = x - LEGACY_CORE_X;
      const idx = rowOff + x;
      assertEqual(access!.getTile(newX, newY), tiles[idx] as TileType, `chunk tile(${newX},${newY})`);
      assertEqual(access!.getBaseFloor(newX, newY), baseFloors[idx] as TileType, `chunk baseFloor(${newX},${newY})`);
    }
  }
  // Source legacyWorld.explored remained 0 while ChunkWorld received initial revealAroundPlayer(8)
  assertEqual(explored[LEGACY_CORE_Y * WORLD_WIDTH + LEGACY_CORE_X], 0, 'source legacyWorld.explored untouched at core');
  assertEqual(access!.getExplored(0, 0), 1, 'initial revealAroundPlayer(8) wrote (0,0) directly to ChunkWorld');
  assertEqual(access!.getExplored(0, 2), 1, 'initial revealAroundPlayer(8) wrote (0,2) directly to ChunkWorld');
});

runTest('2. タイル値が移行前後で一致する（全409,600タイル＆CORE_CENTERED座標）', () => {
  const access = baseEngine.getChunkTileAccess()!;
  const { width, height, tiles } = baseEngine.getLegacyWorldAdapter()!.legacyWorld;

  // Core at (0, 0) matches legacy buffer (320, 320)
  assertEqual(baseEngine.getTile(0, 0), TileType.CORE_ALTAR, 'CORE_CENTERED core altar at (0, 0)');
  assertEqual(access.getTile(0, 0), TileType.CORE_ALTAR, 'chunk core altar at (0, 0)');
  assertEqual(baseEngine.getTile(-320, -320), TileType.BEDROCK, 'NW corner at (-320, -320)');
  assertEqual(baseEngine.getTile(319, 319), TileType.BEDROCK, 'SE corner at (319, 319)');

  for (let y = 0; y < height; y++) {
    const newY = y - LEGACY_CORE_Y;
    const rowOff = y * width;
    for (let x = 0; x < width; x++) {
      const newX = x - LEGACY_CORE_X;
      const idx = rowOff + x;
      const expected = tiles[idx] as TileType;
      assertEqual(baseEngine.getTile(newX, newY), expected, `engine.getTile(${newX},${newY})`);
      assertEqual(access.getTile(newX, newY), expected, `access.getTile(${newX},${newY})`);
    }
  }
});

runTest('3. baseFloorsが移行前後で一致する（全409,600タイル）', () => {
  const access = baseEngine.getChunkTileAccess()!;
  const { width, height, baseFloors } = baseEngine.getLegacyWorldAdapter()!.legacyWorld;

  for (let y = 0; y < height; y++) {
    const newY = y - LEGACY_CORE_Y;
    const rowOff = y * width;
    for (let x = 0; x < width; x++) {
      const newX = x - LEGACY_CORE_X;
      const idx = rowOff + x;
      const expected = baseFloors[idx] as TileType;
      assertEqual(baseEngine.getBaseFloor(newX, newY), expected, `engine.getBaseFloor(${newX},${newY})`);
      assertEqual(access.getBaseFloor(newX, newY), expected, `access.getBaseFloor(${newX},${newY})`);
    }
  }
});

runTest('4. exploredがChunkWorldで正本管理され初期探索が反映される（全409,600タイル）', () => {
  const access = baseEngine.getChunkTileAccess()!;

  assertEqual(baseEngine.isExplored(0, 0), true, 'spawn core tile (0,0) explored');
  assertEqual(access.getExplored(0, 0), 1, 'chunk core (0,0) explored');
  assertEqual(baseEngine.isExplored(0, 2), true, 'player spawn tile (0,2) explored');
  assertEqual(baseEngine.isExplored(-310, -310), false, 'far tile unexplored');
  assertEqual(access.getExplored(-310, -310), 0, 'far chunk tile unexplored');

  for (let y = -320; y < 320; y++) {
    for (let x = -320; x < 320; x++) {
      const expectedBool = Math.hypot(x - 0, y - 2) <= 8;
      assertEqual(baseEngine.isExplored(x, y), expectedBool, `engine.isExplored(${x},${y})`);
      assertEqual(access.getExplored(x, y) === 1, expectedBool, `access.getExplored(${x},${y})`);
    }
  }
});

runTest('5. 既存のgetTile/setTileがCORE_CENTEREDで動きChunkWorldを正本とすること', () => {
  const engine = createEngine();
  engine.initNewWorld();
  const access = engine.getChunkTileAccess()!;

  engine.setTile(5, 6, TileType.GOLD_ORE);
  assertEqual(engine.getTile(5, 6), TileType.GOLD_ORE, 'engine.getTile reflects setTile');
  assertEqual(access.getTile(5, 6), TileType.GOLD_ORE, 'ChunkTileAccess reflects setTile at (5, 6)');

  // Negative coords directly (-10, -10)
  engine.setTile(-10, -10, TileType.TORCH);
  assertEqual(engine.getTile(-10, -10), TileType.TORCH, 'engine.getTile at (-10,-10)');
  assertEqual(access.getTile(-10, -10), TileType.TORCH, 'ChunkTileAccess at (-10,-10)');

  // Verify ChunkWorld is the single source of truth
  access.setTile(6, 7, TileType.CRYSTAL_WALL);
  assertEqual(engine.getTile(6, 7), TileType.CRYSTAL_WALL, 'engine.getTile reads authoritative ChunkTileAccess');
});

runTest('6. getBaseFloor/setBaseFloorがCORE_CENTEREDで正しく動く', () => {
  const engine = createEngine();
  engine.initNewWorld();
  const access = engine.getChunkTileAccess()!;

  engine.setBaseFloor(-2, 2, TileType.SEA_FLOOR);
  assertEqual(engine.getBaseFloor(-2, 2), TileType.SEA_FLOOR, 'engine.getBaseFloor updated');
  assertEqual(access.getBaseFloor(-2, 2), TileType.SEA_FLOOR, 'ChunkTileAccess baseFloor updated at (-2,2)');
});

runTest('7. isExplored/setExploredがCORE_CENTEREDで正しく動く', () => {
  const engine = createEngine();
  engine.initNewWorld();
  const access = engine.getChunkTileAccess()!;

  assertEqual(engine.isExplored(80, 80), false, 'initially unexplored');
  engine.setExplored(80, 80, true);
  assertEqual(engine.isExplored(80, 80), true, 'explored after boolean true');
  assertEqual(access.getExplored(80, 80), 1, 'ChunkTileAccess explored=1');

  engine.setExplored(80, 80, 0);
  assertEqual(engine.isExplored(80, 80), false, 'unexplored after numeric 0');
  assertEqual(access.getExplored(80, 80), 0, 'ChunkTileAccess explored=0');
});

runTest('8. 範囲外アクセス([-320, 319]外)の仕様が変わらない', () => {
  const engine = createEngine();
  engine.initNewWorld();
  const chunkWorld = engine.getChunkWorld()!;
  const beforeChunkCount = chunkWorld.getLoadedChunkCount();

  const oobCoords: Array<[number, number]> = [
    [-321, 0],
    [0, -321],
    [320, 0],
    [0, 320],
    [10.5, 10],
    [Number.NaN, 10],
  ];

  for (const [ox, oy] of oobCoords) {
    assertEqual(engine.getTile(ox, oy), TileType.BEDROCK, `getTile(${ox},${oy}) === BEDROCK`);
    assertEqual(engine.getBaseFloor(ox, oy), TileType.DIRT_FLOOR, `getBaseFloor(${ox},${oy}) === DIRT_FLOOR`);
    assertEqual(engine.isExplored(ox, oy), false, `isExplored(${ox},${oy}) === false`);

    engine.setTile(ox, oy, TileType.TORCH);
    engine.setBaseFloor(ox, oy, TileType.SEA_FLOOR);
    engine.setExplored(ox, oy, true);
  }

  assertEqual(chunkWorld.getLoadedChunkCount(), beforeChunkCount, 'no extra chunks created on OOB');
  assertEqual(chunkWorld.getDirtyChunks().length, 0, 'no dirty chunks caused by OOB writes');
});

runTest('9. チャンクのdirty管理が正しく動く', () => {
  const engine = createEngine();
  engine.initNewWorld();
  const chunkWorld = engine.getChunkWorld()!;
  const access = engine.getChunkTileAccess()!;

  assertEqual(chunkWorld.getDirtyChunks().length, 0, 'all chunks start clean after initNewWorld');

  // No-op write (writing identical value) keeps chunk clean
  const existingTile = engine.getTile(0, 0);
  engine.setTile(0, 0, existingTile);
  assertEqual(access.isChunkDirtyAt(0, 0), false, 'no-op setTile does not dirty chunk');

  // Actual tile write marks only target chunk dirty
  engine.setTile(1, 1, TileType.GOLD_ORE);
  assertEqual(access.isChunkDirtyAt(1, 1), true, 'target chunk (0,0) marked dirty after setTile');
  assertEqual(access.isChunkDirty(1, 0), false, 'neighbor chunk (1,0) remains clean');

  // Write across chunk boundary (32, 0)
  engine.setBaseFloor(32, 0, TileType.RUIN_FLOOR);
  assertEqual(access.isChunkDirty(1, 0), true, 'chunk (1,0) marked dirty after setBaseFloor');
  assertEqual(chunkWorld.getDirtyChunks().length, 2, 'exactly 2 dirty chunks');

  // renderMinimap() reads ChunkWorld directly without touching legacy buffer or clearing dirty state
  engine.renderMinimap({ getContext: () => null } as unknown as HTMLCanvasElement);
  assertEqual(chunkWorld.getDirtyChunks().length, 2, 'dirty state preserved across renderMinimap until saveNow');

  // saveNow() persists dirty chunks to v2 storage and clears dirty state without touching legacy arrays
  const saved = engine.saveNow();
  assertEqual(saved, true, 'saveNow succeeds');
  assertEqual('tiles' in engine.world, false, 'runtime WorldData still has no tiles after saveNow');
  assertEqual(chunkWorld.getDirtyChunks().length, 0, 'dirty chunks cleared after successful saveNow');

  // New explored change marks only that chunk dirty again
  engine.setExplored(-CHUNK_SIZE, 0, true); // chunk (-1, 0)
  assertEqual(access.isChunkDirty(-1, 0), true, 'chunk (-1,0) dirty after setExplored');
  assertEqual(chunkWorld.getDirtyChunks().length, 1, '1 dirty chunk after subsequent edit');
});

runTest('10. 既存セーブのロードと保存に影響がない（CORE_CENTERED）', () => {
  mockLocalStorage.clear();
  const engineA = createEngine();
  engineA.initNewWorld();

  // Perform tile, floor, and explored edits across positive and negative coords
  engineA.setTile(5, 5, TileType.COPPER_WORKBENCH);
  engineA.setBaseFloor(5, 5, TileType.GOLD_FLOOR);
  engineA.setExplored(-220, -200, true);
  engineA.setTile(-220, -200, TileType.TORCH);

  engineA.world.greatWallOpened = true;
  assertEqual(engineA.saveNow(), true, 'engineA saveNow succeeds');

  const engineB = createEngine();
  const loaded = engineB.loadSavedWorld();
  assertEqual(loaded, true, 'engineB loadSavedWorld succeeds');

  const accessB = engineB.getChunkTileAccess()!;
  assertEqual(engineB.getCoordinateSpace(), 'CORE_CENTERED', 'loaded coordinateSpace === CORE_CENTERED');
  assertEqual(engineB.getChunkWorld()!.getLoadedChunkCount(), 400, 'loaded world has 400 chunks');
  assertEqual(engineB.getTile(5, 5), TileType.COPPER_WORKBENCH, 'loaded tile (5,5)');
  assertEqual(accessB.getTile(5, 5), TileType.COPPER_WORKBENCH, 'loaded chunk tile (5,5)');
  assertEqual(engineB.getBaseFloor(5, 5), TileType.GOLD_FLOOR, 'loaded baseFloor (5,5)');
  assertEqual(accessB.getBaseFloor(5, 5), TileType.GOLD_FLOOR, 'loaded chunk baseFloor (5,5)');
  assertEqual(engineB.isExplored(-220, -200), true, 'loaded explored (-220,-200)');
  assertEqual(engineB.getTile(-220, -200), TileType.TORCH, 'loaded negative tile (-220,-200)');
  assertEqual(accessB.getTile(-220, -200), TileType.TORCH, 'loaded chunk tile (-220,-200)');

  engineB.setTile(6, 5, TileType.FURNACE);
  engineB.saveNow();
  const engineC = createEngine();
  assertEqual(engineC.loadSavedWorld(), true, 'engineC reload after second save succeeds');
  assertEqual(engineC.getTile(6, 5), TileType.FURNACE, 'second save persisted chunk write cleanly');
});

runTest('11. ゲーム内コア中心(0,0)とLegacyWorldAdapter用旧コア中心(320,320)が分離されている', () => {
  const engine = createEngine();
  engine.initNewWorld();

  // 1. Game core center is now (0, 0) in CORE_CENTERED
  assertEqual(engine.getCoordinateSpace(), 'CORE_CENTERED', 'active coordinateSpace is CORE_CENTERED');
  const gameCore = engine.getCoreCenter();
  assertEqual(gameCore.cx, 0, 'game core center cx === 0');
  assertEqual(gameCore.cy, 0, 'game core center cy === 0');

  // 2. LegacyWorldAdapter core center remains (320, 320) for internal WorldData buffer mapping
  assertEqual(LEGACY_CORE_X, 320, 'LEGACY_CORE_X === 320');
  assertEqual(LEGACY_CORE_Y, 320, 'LEGACY_CORE_Y === 320');
  const helperLegacyCore = getLegacyCoreCenter();
  assertEqual(helperLegacyCore.cx, 320, 'getLegacyCoreCenter().cx === 320');
  assertEqual(helperLegacyCore.cy, 320, 'getLegacyCoreCenter().cy === 320');

  const engineLegacyCore = engine.getLegacyCoreCenter();
  assertEqual(engineLegacyCore.cx, 320, 'engine.getLegacyCoreCenter().cx === 320');
  assertEqual(engineLegacyCore.cy, 320, 'engine.getLegacyCoreCenter().cy === 320');

  const adapter = engine.getLegacyWorldAdapter()!;
  const access = engine.getChunkTileAccess()!;
  assertEqual(adapter.coreX, LEGACY_CORE_X, 'adapter.coreX === LEGACY_CORE_X');
  assertEqual(adapter.coreY, LEGACY_CORE_Y, 'adapter.coreY === LEGACY_CORE_Y');
  assertEqual(access.coreX, LEGACY_CORE_X, 'access.coreX === LEGACY_CORE_X');
  assertEqual(access.coreY, LEGACY_CORE_Y, 'access.coreY === LEGACY_CORE_Y');

  // 3. Space resolvers remain distinct
  assertEqual(NEW_CORE_X, 0, 'NEW_CORE_X === 0');
  assertEqual(NEW_CORE_Y, 0, 'NEW_CORE_Y === 0');
  const coreCentered = engine.resolveCoreCenterForSpace('CORE_CENTERED');
  assertEqual(coreCentered.cx, 0, 'CORE_CENTERED resolves to cx === 0');
  assertEqual(coreCentered.cy, 0, 'CORE_CENTERED resolves to cy === 0');
  const legacyCentered = engine.resolveCoreCenterForSpace('LEGACY_640');
  assertEqual(legacyCentered.cx, 320, 'LEGACY_640 resolves to cx === 320');
  assertEqual(legacyCentered.cy, 320, 'LEGACY_640 resolves to cy === 320');
});

runTest('12. 旧座標と新座標の共通変換・四隅・逆変換が正しい', () => {
  const coreNewCoord = legacyToNewCoord(320, 320);
  assertEqual(coreNewCoord.x, 0, 'old (320,320) -> new x=0');
  assertEqual(coreNewCoord.y, 0, 'old (320,320) -> new y=0');
  const coreNewTile = legacyTileToNewTile(320, 320);
  assertEqual(coreNewTile.tx, 0, 'old tile (320,320) -> new tx=0');
  assertEqual(coreNewTile.ty, 0, 'old tile (320,320) -> new ty=0');

  const coreBackCoord = newToLegacyCoord(0, 0);
  assertEqual(coreBackCoord.x, 320, 'new (0,0) -> old x=320');
  assertEqual(coreBackCoord.y, 320, 'new (0,0) -> old y=320');
  const coreBackTile = newTileToLegacyTile(0, 0);
  assertEqual(coreBackTile.tx, 320, 'new tile (0,0) -> old tx=320');
  assertEqual(coreBackTile.ty, 320, 'new tile (0,0) -> old ty=320');

  const corners: Array<[[number, number], [number, number]]> = [
    [[0, 0], [-320, -320]],
    [[639, 0], [319, -320]],
    [[0, 639], [-320, 319]],
    [[639, 639], [319, 319]],
  ];
  for (const [[oldX, oldY], [expNewX, expNewY]] of corners) {
    const newC = legacyToNewCoord(oldX, oldY);
    assertEqual(newC.x, expNewX, `corner (${oldX},${oldY}) -> new x`);
    assertEqual(newC.y, expNewY, `corner (${oldX},${oldY}) -> new y`);

    const backC = newToLegacyCoord(newC.x, newC.y);
    assertEqual(backC.x, oldX, `corner roundtrip (${oldX},${oldY}).x`);
    assertEqual(backC.y, oldY, `corner roundtrip (${oldX},${oldY}).y`);

    const newT = legacyTileToNewTile(oldX, oldY);
    assertEqual(newT.tx, expNewX, `corner tile (${oldX},${oldY}) -> new tx`);
    assertEqual(newT.ty, expNewY, `corner tile (${oldX},${oldY}) -> new ty`);

    const backT = newTileToLegacyTile(newT.tx, newT.ty);
    assertEqual(backT.tx, oldX, `corner tile roundtrip (${oldX},${oldY}).tx`);
    assertEqual(backT.ty, oldY, `corner tile roundtrip (${oldX},${oldY}).ty`);
  }
});

runTest('13. プレイヤー初期位置(0.5,2.5)・コア周辺判定・大壁の位置([-282..282])が正しい', () => {
  const engine = createEngine();
  engine.initNewWorld();

  assertEqual(engine.player.x, 0.5, 'player.x === 0.5');
  assertEqual(engine.player.y, 2.5, 'player.y === 2.5');
  assertEqual(engine.cameraX, 0.5, 'cameraX === 0.5');
  assertEqual(engine.cameraY, 2.5, 'cameraY === 2.5');

  const isNearCore = (
    engine as unknown as { isNearCore: (tx: number, ty: number, radius?: number) => boolean }
  ).isNearCore.bind(engine);
  assertEqual(isNearCore(0, 0), true, 'core (0,0) is near core');
  assertEqual(isNearCore(4, 0), true, '(4,0) is within core radius 4');
  assertEqual(isNearCore(-320, -320), false, 'NW corner (-320,-320) is NOT near core');

  // Great Wall ring at [-282..282] around core (0, 0)
  const wallRadius = Math.round((GREAT_WALL_INNER + GREAT_WALL_OUTER) / 2); // 282
  assertEqual(engine.getTile(wallRadius, 0), TileType.GREAT_WALL, 'east Great Wall at +282');
  assertEqual(engine.getTile(-wallRadius, 0), TileType.GREAT_WALL, 'west Great Wall at -282');
  assertEqual(engine.getTile(0, wallRadius), TileType.GREAT_WALL, 'south Great Wall at +282');
  assertEqual(engine.getTile(0, -wallRadius), TileType.GREAT_WALL, 'north Great Wall at -282');

  const clearRing = (
    engine as unknown as { clearGreatWallRingTiles: () => number }
  ).clearGreatWallRingTiles.bind(engine);
  const cleared = clearRing();
  assert(cleared > 0, 'clearGreatWallRingTiles cleared Great Wall ring around (0,0)');
  assert(engine.getTile(wallRadius, 0) !== TileType.GREAT_WALL, 'east Great Wall cleared');
  assert(engine.getTile(-wallRadius, 0) !== TileType.GREAT_WALL, 'west Great Wall cleared');
});

runTest('14. 新規ワールド生成時の敵・ボス・商人・チェスト・HUD座標がCORE_CENTEREDに変換される', () => {
  let latestHud: {
    playerTileX: number;
    playerTileY: number;
    worldMinX?: number;
    worldMaxX?: number;
    worldMinY?: number;
    worldMaxY?: number;
  } | null = null;
  const engine = new GameEngine({
    onHudUpdate: (hud) => {
      latestHud = hud;
    },
    onOpenChest: () => {},
    onOpenCrafting: () => {},
    onGameOver: () => {},
  });
  engine.initNewWorld();

  // HUD snapshot check
  assert(latestHud !== null, 'onHudUpdate emitted');
  assertEqual(latestHud!.playerTileX, 0, 'HUD playerTileX === 0');
  assertEqual(latestHud!.playerTileY, 2, 'HUD playerTileY === 2');
  assertEqual(latestHud!.worldMinX, -320, 'HUD worldMinX === -320');
  assertEqual(latestHud!.worldMaxX, 320, 'HUD worldMaxX === 320');
  assertEqual(latestHud!.worldMinY, -320, 'HUD worldMinY === -320');
  assertEqual(latestHud!.worldMaxY, 320, 'HUD worldMaxY === 320');

  // Merchants near core (0, 0)
  const bearded = engine.getBeardedMerchantPos();
  const cloaked = engine.getCloakedMerchantPos();
  assertEqual(bearded.x, -3.5, 'beardedMerchantPos.x === -3.5');
  assertEqual(bearded.y, 2.5, 'beardedMerchantPos.y === 2.5');
  assertEqual(cloaked.x, 3.5, 'cloakedMerchantPos.x === 3.5');
  assertEqual(cloaked.y, 2.5, 'cloakedMerchantPos.y === 2.5');

  // Boss sigils in CORE_CENTERED space
  assertEqual(engine.world.bossSigils?.glurch.tx, 46, 'Glurch sigil tx === 46');
  assertEqual(engine.world.bossSigils?.glurch.ty, -46, 'Glurch sigil ty === -46');
  assertEqual(engine.world.bossSigils?.ghorm.tx, 250, 'Ghorm sigil tx === 250');
  assertEqual(engine.world.bossSigils?.ghorm.ty, 0, 'Ghorm sigil ty === 0');
  assertEqual(engine.world.bossSigils?.malugaz.tx, -160, 'Malugaz sigil tx === -160');
  assertEqual(engine.world.bossSigils?.malugaz.ty, -160, 'Malugaz sigil ty === -160');

  // Statues around (0, 0)
  assertEqual(engine.getTile(0, -4), TileType.GLURCH_STATUE, 'Glurch statue at (0,-4)');
  assertEqual(engine.getTile(-4, 0), TileType.GHORM_STATUE, 'Ghorm statue at (-4,0)');
  assertEqual(engine.getTile(4, 0), TileType.MALUGAZ_STATUE, 'Malugaz statue at (4,0)');

  // Malugaz throne at (-160, -160) & chest keys all converted to [-320, 319]
  assertEqual(engine.getTile(-160, -160), TileType.THRONE_CREST, 'Malugaz throne crest at (-160, -160)');
  assertEqual(engine.getTile(-165, -165), TileType.TORCH, 'Malugaz throne NW torch at (-165, -165)');
  assertEqual(Object.keys(engine.world.floorFires ?? {}).length, 0, 'Initial floorFires starts empty');
  const chestKeys = Object.keys(engine.world.chests);
  assert(chestKeys.length > 0, 'Generated chests exist');
  assert(
    chestKeys.every((k) => {
      const [cx, cy] = k.split(',').map(Number);
      return cx >= -320 && cx <= 319 && cy >= -320 && cy <= 319;
    }),
    'All chest keys are within [-320, 319]'
  );

  // Enemies converted cleanly including Glurch & Ghorm with segmentHistory around radius 250
  const glurch = engine.enemies.find((e) => e.id === 'boss_glurch')!;
  assert(Boolean(glurch), 'Glurch spawned in new world');
  assert(Math.hypot(glurch.x - 46.5, glurch.y - (-45.5)) < 1.0, `Glurch near (46.5, -45.5), got (${glurch.x}, ${glurch.y})`);

  const ghorm = engine.enemies.find((e) => e.id === 'boss_ghorm')!;
  assert(Boolean(ghorm), 'Ghorm spawned in new world');
  const ghormDistFromCore = Math.hypot(ghorm.x - 0.5, ghorm.y - 0.5);
  assert(
    Math.abs(ghormDistFromCore - 250) < 2.0,
    `Ghorm distance from (0,0) core ~250, got ${ghormDistFromCore}`
  );
  assert(
    Array.isArray(ghorm.segmentHistory) && ghorm.segmentHistory.length === 16,
    'Ghorm has 16 segmentHistory points'
  );
  for (const seg of ghorm.segmentHistory!) {
    assert(
      seg.x >= -320 && seg.x < 320 && seg.y >= -320 && seg.y < 320,
      `Ghorm segmentHistory (${seg.x},${seg.y}) inside [-320,320)`
    );
    assert(
      Math.hypot(seg.x - ghorm.x, seg.y - ghorm.y) < 30,
      'Ghorm segmentHistory attached near Ghorm head (no 320-tile stretch!)'
    );
  }
  assert(
    engine.enemies.every((e) => e.x >= -320 && e.x < 320 && e.y >= -320 && e.y < 320),
    'All generated enemies lie within [-320, 320)'
  );
  assert(
    engine.enemies.some((e) => e.x < 0 || e.y < 0),
    'Some generated enemies lie in negative quadrants'
  );
});

runTest('15. 初期化前タイルアクセスは安全値で隠さず明示的エラーを投げる', () => {
  const uninitEngine = createEngine();
  const expectThrows = (fn: () => void, label: string) => {
    let threw = false;
    try {
      fn();
    } catch (err) {
      threw = true;
      assert(err instanceof Error && err.message.includes('not initialized'), `${label} error message explains uninitialized state`);
    }
    assertEqual(threw, true, `${label} throws when uninitialized`);
  };

  expectThrows(() => uninitEngine.getTile(0, 0), 'getTile');
  expectThrows(() => uninitEngine.setTile(0, 0, TileType.TORCH), 'setTile');
  expectThrows(() => uninitEngine.getBaseFloor(0, 0), 'getBaseFloor');
  expectThrows(() => uninitEngine.setBaseFloor(0, 0, TileType.WOOD_FLOOR), 'setBaseFloor');
  expectThrows(() => uninitEngine.isExplored(0, 0), 'isExplored');
  expectThrows(() => uninitEngine.setExplored(0, 0, true), 'setExplored');
  expectThrows(() => uninitEngine.getRenderTileChunkState(0, 0), 'getRenderTileChunkState');
});

runTest('16. backfillLegacyPlacedWorkbenchesOnLoadがChunkWorldの生成済みチャンク走査のみで作業台を補完しdirtyや新規チャンク生成を起こさない', () => {
  mockLocalStorage.clear();
  const engine = createEngine();
  engine.initNewWorld();

  // Place a Copper Workbench at negative coords (-12, -8) and Scarlet Workbench at (18, 5)
  engine.setTile(-12, -8, TileType.COPPER_WORKBENCH);
  engine.setTile(18, 5, TileType.SCARLET_WORKBENCH);
  engine.saveNow();

  const reloadEngine = createEngine();
  assertEqual(reloadEngine.loadSavedWorld(), true, 'reload succeeds');
  const internalReload = reloadEngine as unknown as {
    placedTilesSet: Set<string>;
    backfillLegacyPlacedWorkbenchesOnLoad: () => void;
    syncPlacedWorkbenches: () => void;
    chunkWorld: import('../src/game/chunkWorld').ChunkWorld;
  };

  // Clear placedTilesSet while keeping unlockedWorkbenches higher tier to force backfill scan
  internalReload.placedTilesSet.clear();
  reloadEngine.world.placedTileKeys = [];
  reloadEngine.player.unlockedWorkbenches = ['WORKBENCH', 'COPPER_WORKBENCH', 'SCARLET_WORKBENCH'];

  // Mark one chunk ungenerated in ChunkWorld to verify backfill skips ungenerated chunks & does not create them
  const cw = internalReload.chunkWorld;
  const skippedChunk = cw.getChunk(2, 2)!;
  skippedChunk.generated = false;
  skippedChunk.tiles[0] = TileType.IRON_WORKBENCH;
  const beforeChunkCount = cw.getLoadedChunkCount();

  internalReload.backfillLegacyPlacedWorkbenchesOnLoad();
  internalReload.syncPlacedWorkbenches();

  assert(internalReload.placedTilesSet.has('-12,-8'), 'backfill found negative-coord COPPER_WORKBENCH in ChunkWorld');
  assert(internalReload.placedTilesSet.has('18,5'), 'backfill found positive-coord SCARLET_WORKBENCH in ChunkWorld');
  assertEqual(internalReload.placedTilesSet.has('64,64'), false, 'backfill skipped ungenerated chunk (2,2)');
  assertEqual(cw.getLoadedChunkCount(), beforeChunkCount, 'backfill did not create extra chunks');
  assertEqual(cw.getDirtyChunks().length, 0, 'backfill did not mark any chunk dirty');
  assert(reloadEngine.player.unlockedWorkbenches.includes('SCARLET_WORKBENCH'), 'unlockedWorkbenches restored via ChunkWorld scan');
});

console.log(`\nSummary: ${passed} passed, ${failed} failed.`);
if (failed > 0) {
  throw new Error(`${failed} test(s) failed.`);
}
