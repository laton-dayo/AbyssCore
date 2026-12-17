import {
  createDeterministicChunkGenerator,
  deriveChunkSubSeed,
  deriveWorldTileSeed,
  getDeterministicChestsInChunk,
  resolveMacroCellStructure,
  resolveStructuresOverlappingChunk,
} from '../src/game/chunkGenerator';
import { ChunkTileAccess } from '../src/game/chunkTileAccess';
import {
  CHUNK_SIZE,
  CHUNK_TILE_COUNT,
  ChunkGenerator,
  ChunkWorld,
  chunkLocalToWorldCoord,
  deriveChunkSeed,
} from '../src/game/chunkWorld';
import {
  applyConvertedWorldMetadata,
  convertLegacyMetadataBundle,
} from '../src/game/legacyWorldMetadataAdapter';
import { createDefaultPetState, createDefaultSouls } from '../src/game/petAndSouls';
import {
  buildSerializedSaveV2,
  parseAndRestoreSaveV2,
} from '../src/game/storage';
import { TileType } from '../src/game/types';
import { ChunkRenderCache, getWorldBounds } from '../src/game/viewportCoords';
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

function assertUint8ArrayEqual(a: Uint8Array, b: Uint8Array, label: string): void {
  assertEqual(a.length, b.length, `${label} length`);
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) {
      throw new Error(`${label} mismatch at byte ${i}: ${a[i]} vs ${b[i]}`);
    }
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

const VALID_TILE_VALUES = new Set<number>(
  Object.values(TileType).filter((v): v is number => typeof v === 'number')
);

runTest('1. 同じ seed + (cx, cy) で完全に同じチャンクが生成される', () => {
  const gen = createDeterministicChunkGenerator();
  const w1 = new ChunkWorld(20260401, { generator: gen });
  const w2 = new ChunkWorld(20260401, { generator: gen });

  const coords: Array<[number, number]> = [
    [0, 0],
    [1, 0],
    [-1, 0],
    [-5, -5],
    [7, -3],
    [-10, 9],
  ];

  for (const [cx, cy] of coords) {
    const c1 = w1.createChunk(cx, cy);
    const c2 = w2.createChunk(cx, cy);
    assertEqual(c1.seed, c2.seed, `seed for (${cx}, ${cy})`);
    assertEqual(
      deriveChunkSubSeed(20260401, cx, cy, 0x1234),
      deriveChunkSubSeed(20260401, cx, cy, 0x1234),
      `subseed reproducible for (${cx}, ${cy})`
    );
    assertUint8ArrayEqual(c1.tiles, c2.tiles, `tiles (${cx}, ${cy})`);
    assertUint8ArrayEqual(c1.baseFloors, c2.baseFloors, `baseFloors (${cx}, ${cy})`);
    assertUint8ArrayEqual(c1.explored, c2.explored, `explored (${cx}, ${cy})`);
  }
});

runTest('2. 異なる seed でチャンク生成結果が変わる', () => {
  const gen = createDeterministicChunkGenerator();
  const wA = new ChunkWorld(111111, { generator: gen });
  const wB = new ChunkWorld(999999, { generator: gen });

  const coords: Array<[number, number]> = [
    [1, 0],
    [2, 2],
    [-3, 1],
    [-6, -4],
  ];

  let diffCount = 0;
  for (const [cx, cy] of coords) {
    const cA = wA.createChunk(cx, cy);
    const cB = wB.createChunk(cx, cy);
    for (let i = 0; i < CHUNK_TILE_COUNT; i++) {
      if (cA.tiles[i] !== cB.tiles[i] || cA.baseFloors[i] !== cB.baseFloors[i]) {
        diffCount++;
      }
    }
  }
  assert(diffCount > 100, `expected substantial differences across seeds, got ${diffCount}`);
  assert(
    deriveWorldTileSeed(111111, 10, -20, 7) !== deriveWorldTileSeed(999999, 10, -20, 7),
    'world tile seed changes with worldSeed'
  );
});

runTest('3. 生成順序が異なっても結果が一切変わらない（Math.random非依存）', () => {
  const originalRandom = Math.random;
  Math.random = () => {
    throw new Error('Math.random() must not be called during deterministic chunk generation');
  };

  try {
    const gen = createDeterministicChunkGenerator();
    const coords: Array<[number, number]> = [
      [-10, -10],
      [-5, -5],
      [-1, -1],
      [-1, 0],
      [0, -1],
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
      [5, -4],
      [9, 9],
    ];

    const forwardWorld = new ChunkWorld(777777, { generator: gen });
    for (const [cx, cy] of coords) {
      forwardWorld.createChunk(cx, cy);
    }

    const reverseWorld = new ChunkWorld(777777, { generator: gen });
    for (let i = coords.length - 1; i >= 0; i--) {
      const [cx, cy] = coords[i];
      reverseWorld.createChunk(cx, cy);
    }

    for (const [cx, cy] of coords) {
      const a = forwardWorld.getChunk(cx, cy)!;
      const b = reverseWorld.getChunk(cx, cy)!;
      assertUint8ArrayEqual(a.tiles, b.tiles, `order-independent tiles (${cx},${cy})`);
      assertUint8ArrayEqual(a.baseFloors, b.baseFloors, `order-independent floors (${cx},${cy})`);
    }
  } finally {
    Math.random = originalRandom;
  }
});

runTest('4. 負のチャンク座標 (-1, -1), (-10, -10), (-15, 7) で正常に生成できる', () => {
  const gen = createDeterministicChunkGenerator();
  const world = new ChunkWorld(424242, { generator: gen });
  const negCoords: Array<[number, number]> = [
    [-1, -1],
    [-1, 0],
    [0, -1],
    [-5, -5],
    [-10, -10],
    [-15, 7],
    [8, -12],
    [-25, -25],
  ];

  for (const [cx, cy] of negCoords) {
    const chunk = world.createChunk(cx, cy);
    assertEqual(chunk.cx, cx, 'chunk.cx');
    assertEqual(chunk.cy, cy, 'chunk.cy');
    assertEqual(chunk.generated, true, 'chunk.generated');
    assertEqual(chunk.dirty, false, 'chunk.dirty');
    assertEqual(chunk.seed, deriveChunkSeed(424242, cx, cy), 'chunk.seed matches deriveChunkSeed');

    let nonZeroCount = 0;
    for (let i = 0; i < CHUNK_TILE_COUNT; i++) {
      assert(VALID_TILE_VALUES.has(chunk.tiles[i]), `valid tile enum at (${cx},${cy})[${i}]`);
      assert(VALID_TILE_VALUES.has(chunk.baseFloors[i]), `valid floor enum at (${cx},${cy})[${i}]`);
      assertEqual(chunk.explored[i], 0, 'freshly generated chunk is unexplored');
      if (chunk.tiles[i] !== TileType.DIRT_FLOOR) nonZeroCount++;
    }
    assert(nonZeroCount > 0, `chunk (${cx},${cy}) should contain generated terrain features`);
  }

  // Malugaz Throne landmark at (-160, -160) lies inside negative chunk (-5, -5)
  const throneChunk = world.getChunk(-5, -5)!;
  const throneOrigin = chunkLocalToWorldCoord(-5, -5, 0, 0);
  const lx = -160 - throneOrigin.tx;
  const ly = -160 - throneOrigin.ty;
  assertEqual(
    throneChunk.tiles[ly * CHUNK_SIZE + lx],
    TileType.THRONE_CREST,
    'Malugaz throne crest generated deterministically in negative chunk (-5, -5)'
  );
});

runTest('5. 隣接チャンク境界・構造物またぎが整合し、重複や未生成抜けによる不整合がない', () => {
  const seed = 31415926;
  const gen = createDeterministicChunkGenerator();

  // Locate a macro-cell structure that actually straddles a chunk boundary
  let straddlingFound: {
    id: string;
    chunkA: [number, number];
    chunkB: [number, number];
  } | null = null;

  for (let ry = -6; ry <= 6 && !straddlingFound; ry++) {
    for (let rx = -6; rx <= 6 && !straddlingFound; rx++) {
      const spec = resolveMacroCellStructure(seed, rx, ry);
      if (!spec) continue;
      const minCx = Math.floor(spec.minTx / CHUNK_SIZE);
      const maxCx = Math.floor(spec.maxTx / CHUNK_SIZE);
      const minCy = Math.floor(spec.minTy / CHUNK_SIZE);
      const maxCy = Math.floor(spec.maxTy / CHUNK_SIZE);
      if (minCx !== maxCx || minCy !== maxCy) {
        straddlingFound = {
          id: spec.id,
          chunkA: [minCx, minCy],
          chunkB: [maxCx, maxCy],
        };
      }
    }
  }
  assert(straddlingFound !== null, 'expected at least one cross-chunk structure around origin');
  const { id: crossId, chunkA, chunkB } = straddlingFound!;

  // Case A: Only chunkA is generated
  const isolatedWorldA = new ChunkWorld(seed, { generator: gen });
  const isolatedA = isolatedWorldA.createChunk(chunkA[0], chunkA[1]);

  // Case B: chunkB is generated first, then chunkA
  const pairedWorld = new ChunkWorld(seed, { generator: gen });
  pairedWorld.createChunk(chunkB[0], chunkB[1]);
  const pairedA = pairedWorld.createChunk(chunkA[0], chunkA[1]);

  assertUint8ArrayEqual(
    isolatedA.tiles,
    pairedA.tiles,
    `cross-chunk tiles in (${chunkA[0]},${chunkA[1]}) unaffected by neighbor (${chunkB[0]},${chunkB[1]})`
  );
  assertUint8ArrayEqual(
    isolatedA.baseFloors,
    pairedA.baseFloors,
    `cross-chunk floors in (${chunkA[0]},${chunkA[1]}) unaffected by neighbor`
  );

  // Verify chest belongs strictly to ONE chunk (zero duplication across straddling chunks)
  const allChunkCoords: Array<[number, number]> = [];
  for (let cy = -6; cy <= 6; cy++) {
    for (let cx = -6; cx <= 6; cx++) {
      allChunkCoords.push([cx, cy]);
    }
  }
  const seenChestKeys = new Set<string>();
  for (const [cx, cy] of allChunkCoords) {
    const overlapping = resolveStructuresOverlappingChunk(seed, cx, cy);
    const seenIdsInChunk = new Set<string>();
    for (const s of overlapping) {
      assert(!seenIdsInChunk.has(s.id), `duplicate structure id ${s.id} in chunk (${cx},${cy})`);
      seenIdsInChunk.add(s.id);
    }
    const chests = getDeterministicChestsInChunk(seed, cx, cy);
    for (const ch of chests) {
      assert(!seenChestKeys.has(ch.key), `chest ${ch.key} duplicated across chunks`);
      seenChestKeys.add(ch.key);
    }
  }
  assert(crossId.length > 0, 'cross-chunk structure ID non-empty');
});

runTest('6. すでに生成済みのチャンクが再生成で上書きされない', () => {
  let invocations = 0;
  const baseGen = createDeterministicChunkGenerator();
  const countedGen: ChunkGenerator = (ctx) => {
    invocations++;
    baseGen(ctx);
  };

  const world = new ChunkWorld(55555, { generator: countedGen });
  const c0 = world.createChunk(-1, 0);
  assertEqual(invocations, 1, 'generator called once on initial creation');

  const beforeTile = world.getTile(-5, 3);
  world.setTile(-5, 3, TileType.TORCH);
  world.setBaseFloor(-5, 3, TileType.RUIN_FLOOR);
  world.setExplored(-5, 3, true);

  const cAgain1 = world.createChunk(-1, 0);
  const cAgain2 = world.getOrCreateChunk(-1, 0);
  const res = world.generateChunkIfMissing(-1, 0);

  assertEqual(invocations, 1, 'generator NOT re-invoked for existing chunk');
  assertEqual(cAgain1, c0, 'createChunk returns existing instance');
  assertEqual(cAgain2, c0, 'getOrCreateChunk returns existing instance');
  assertEqual(res.created, false, 'generateChunkIfMissing reports created=false');
  assertEqual(world.getTile(-5, 3), TileType.TORCH, 'modified tile preserved');
  assertEqual(world.getBaseFloor(-5, 3), TileType.RUIN_FLOOR, 'modified floor preserved');
  assertEqual(world.isExplored(-5, 3), true, 'explored state preserved');
  assert(beforeTile !== TileType.CORE_ALTAR, 'sanity check');
});

runTest('7. restoreChunk で復元したチャンクが再生成で上書きされない', () => {
  let invocations = 0;
  const baseGen = createDeterministicChunkGenerator();
  const countedGen: ChunkGenerator = (ctx) => {
    invocations++;
    baseGen(ctx);
  };

  const world = new ChunkWorld(88888, { generator: countedGen });
  const sentinelTiles = new Uint8Array(CHUNK_TILE_COUNT).fill(TileType.CRYSTAL_FLOOR);
  const sentinelFloors = new Uint8Array(CHUNK_TILE_COUNT).fill(TileType.SEA_FLOOR);
  const sentinelExplored = new Uint8Array(CHUNK_TILE_COUNT).fill(1);
  sentinelTiles[17] = TileType.CORE_ALTAR;

  world.restoreChunk({
    cx: -2,
    cy: 1,
    tiles: sentinelTiles,
    baseFloors: sentinelFloors,
    explored: sentinelExplored,
    generated: true,
  });

  const c1 = world.createChunk(-2, 1);
  const c2 = world.getOrCreateChunk(-2, 1);
  const missingRes = world.generateChunkIfMissing(-2, 1);

  assertEqual(invocations, 0, 'generator NOT invoked for restored chunk');
  assertEqual(missingRes.created, false, 'generateChunkIfMissing does not recreate restored chunk');
  assertEqual(c1.tiles[17], TileType.CORE_ALTAR, 'restored sentinel tile preserved');
  assertEqual(c2.baseFloors[0], TileType.SEA_FLOOR, 'restored floor preserved');
  assertEqual(c2.explored[0], 1, 'restored explored preserved');
  assertEqual(c2.dirty, false, 'restored clean chunk stays non-dirty');

  // Unrestored chunk CAN still generate deterministically
  const freshRes = world.generateChunkIfMissing(-3, 1);
  assertEqual(freshRes.created, true, 'unrestored chunk generates when requested');
  assertEqual(invocations, 1, 'generator called once for newly generated chunk');
});

runTest('8. 未生成チャンクの読み取り・描画キャッシュ参照で暗黙生成されない', () => {
  let invocations = 0;
  const baseGen = createDeterministicChunkGenerator();
  const countedGen: ChunkGenerator = (ctx) => {
    invocations++;
    baseGen(ctx);
  };

  const chunkWorld = new ChunkWorld(13579, { generator: countedGen });
  const access = new ChunkTileAccess(chunkWorld, {
    coreX: 0,
    coreY: 0,
    restrictToLegacyBounds: false,
    allowCreateChunkOnWrite: false,
  });

  const tileRead = access.readTile(-100, 100);
  const floorRead = access.readBaseFloor(-100, 100);
  const expRead = access.readExplored(-100, 100);

  assertEqual(tileRead.ok, false, 'readTile reports ungenerated');
  assertEqual(tileRead.reason, 'CHUNK_NOT_GENERATED', 'readTile reason');
  assertEqual(floorRead.reason, 'CHUNK_NOT_GENERATED', 'readBaseFloor reason');
  assertEqual(expRead.reason, 'CHUNK_NOT_GENERATED', 'readExplored reason');
  assertEqual(access.getTile(-100, 100), undefined, 'non-allocating getTile returns undefined');
  assertEqual(access.getBaseFloor(-100, 100), undefined, 'non-allocating getBaseFloor returns undefined');
  assertEqual(access.getExplored(-100, 100), undefined, 'non-allocating getExplored returns undefined');

  const bounds = getWorldBounds(640, 640, 'CORE_CENTERED', 320, 320);
  const renderCache = new ChunkRenderCache(
    chunkWorld,
    { startTx: -64, endTx: 64, startTy: -64, endTy: 64 },
    { bounds, space: 'CORE_CENTERED' }
  );
  const sample = renderCache.readTileSample(-40, 20);
  assertEqual(sample.generated, false, 'ChunkRenderCache sample ungenerated');
  assertEqual(sample.reason, 'CHUNK_NOT_GENERATED', 'ChunkRenderCache reason');
  assertEqual(renderCache.isExplored(-40, 20), false, 'ChunkRenderCache isExplored false');

  assertEqual(invocations, 0, 'zero generator invocations from read/render paths');
  assertEqual(chunkWorld.getLoadedChunkCount(), 0, 'zero chunks allocated in ChunkWorld');
});

runTest('9. 既存 640x640 generateWorld() 出力と配置が変わっていない', () => {
  const g1 = generateWorld(20260301);
  const g2 = generateWorld(20260301);

  assertEqual(g1.world.width, 640, 'world width stays 640');
  assertEqual(g1.world.height, 640, 'world height stays 640');
  assertUint8ArrayEqual(g1.world.tiles, g2.world.tiles, 'generateWorld tiles deterministic');
  assertUint8ArrayEqual(g1.world.baseFloors, g2.world.baseFloors, 'generateWorld baseFloors deterministic');

  const centerIdx = CORE_Y * 640 + CORE_X;
  assertEqual(g1.world.tiles[centerIdx], TileType.CORE_ALTAR, 'legacy core altar stays at (320, 320)');
  assertEqual(g1.world.bossSigils?.glurch.tx, CORE_X + 46, 'Glurch sigil unchanged');
  assertEqual(g1.world.bossSigils?.ghorm.tx, CORE_X + 250, 'Ghorm sigil unchanged');
  assertEqual(g1.world.bossSigils?.malugaz.tx, CORE_X - 160, 'Malugaz sigil unchanged');
  assertEqual(
    g1.enemies.some((e) => e.id === 'boss_glurch'),
    true,
    'Glurch boss present'
  );
  assertEqual(
    g1.enemies.some((e) => e.id === 'boss_ghorm'),
    true,
    'Ghorm boss present'
  );
});

runTest('10. 既存 v2 セーブデータのロード後も復元チャンクが維持され generator が安全に付与される', () => {
  const gen = generateWorld(24680);
  const bundle = convertLegacyMetadataBundle(
    {
      world: gen.world,
      player: {
        x: CORE_X + 0.5,
        y: CORE_Y + 2.5,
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
        inventory: Array(45).fill(null),
        equipment: {
          helm: null,
          breast: null,
          pants: null,
          necklace: null,
          ring1: null,
          ring2: null,
          offhand: null,
          bag: null,
          lantern: null,
          pet: null,
        },
        equipmentMeta: {},
        pouches: [null, null, null, null],
        pouchInventories: [[], [], [], []],
        trashedItem: null,
        petState: createDefaultPetState(),
        souls: createDefaultSouls(),
        skills: {} as never,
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
      },
      enemies: gen.enemies,
    },
    { coreX: CORE_X, coreY: CORE_Y }
  );

  const worldMeta = applyConvertedWorldMetadata(gen.world, bundle.worldMetadata);
  const srcChunkWorld = new ChunkWorld(gen.world.seed, {
    generator: createDeterministicChunkGenerator(),
  });
  for (let cy = -10; cy <= 9; cy++) {
    for (let cx = -10; cx <= 9; cx++) {
      srcChunkWorld.createChunk(cx, cy);
    }
  }
  // Custom sentinel edit on saved chunk
  srcChunkWorld.setTile(-1, -1, TileType.SCARLET_ORE);
  srcChunkWorld.setExplored(-1, -1, true);

  const serialized = buildSerializedSaveV2({
    player: bundle.player!,
    world: worldMeta,
    chunkWorld: srcChunkWorld,
    biomeName: '古代コアの聖域',
    coordinateSpace: 'CORE_CENTERED',
    legacyCoreX: CORE_X,
    legacyCoreY: CORE_Y,
  });

  const restored = parseAndRestoreSaveV2(serialized.payload, {
    expectedCoordinateSpace: 'CORE_CENTERED',
  });

  assertEqual(restored.chunkWorld.getLoadedChunkCount(), 400, 'all 400 chunks restored');
  assertEqual(restored.chunkWorld.hasGenerator(), true, 'generator attached after v2 restore');
  assertEqual(restored.chunkWorld.getTile(-1, -1), TileType.SCARLET_ORE, 'restored tile preserved');
  assertEqual(restored.chunkWorld.isExplored(-1, -1), true, 'restored explored preserved');

  // Re-calling generateChunkIfMissing on restored chunk must NOT overwrite sentinel edit
  const res = restored.chunkWorld.generateChunkIfMissing(-1, -1);
  assertEqual(res.created, false, 'restored chunk not regenerated');
  assertEqual(restored.chunkWorld.getTile(-1, -1), TileType.SCARLET_ORE, 'restored sentinel intact');
});

console.log(`\nSummary: ${passed} passed, ${failed} failed.`);
if (failed > 0) {
  throw new Error(`${failed} test(s) failed.`);
}
