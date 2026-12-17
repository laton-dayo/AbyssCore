// Headless Canvas2D & localStorage shims for GameEngine and sprites.ts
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

interface RecordedDrawCall {
  op: 'fillRect' | 'strokeRect' | 'drawImage' | 'arc' | 'fillText' | 'radialGradient';
  args: unknown[];
  fillStyle?: string | CanvasGradient | CanvasPattern;
}

function createMockCanvas(width = 300, height = 150) {
  const calls: RecordedDrawCall[] = [];
  const canvasObj: {
    width: number;
    height: number;
    getContext: (type: string) => unknown;
    _calls: RecordedDrawCall[];
  } = {
    width,
    height,
    _calls: calls,
    getContext: (type: string) => {
      if (type !== '2d') return null;
      return ctx;
    },
  };

  const ctx = {
    canvas: canvasObj,
    fillStyle: '#000000' as string | CanvasGradient | CanvasPattern,
    strokeStyle: '#000000',
    lineWidth: 1,
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    imageSmoothingEnabled: true,
    font: '10px sans-serif',
    textAlign: 'left',
    filter: 'none',
    save: () => {},
    restore: () => {},
    scale: () => {},
    translate: () => {},
    rotate: () => {},
    beginPath: () => {},
    closePath: () => {},
    moveTo: () => {},
    lineTo: () => {},
    rect: () => {},
    clip: () => {},
    arcTo: () => {},
    quadraticCurveTo: () => {},
    bezierCurveTo: () => {},
    ellipse: () => {},
    setLineDash: () => {},
    fill: () => {},
    stroke: () => {},
    clearRect: () => {},
    fillRect: (x: number, y: number, w: number, h: number) => {
      calls.push({ op: 'fillRect', args: [x, y, w, h], fillStyle: ctx.fillStyle });
    },
    strokeRect: (x: number, y: number, w: number, h: number) => {
      calls.push({ op: 'strokeRect', args: [x, y, w, h] });
    },
    drawImage: (...args: unknown[]) => {
      calls.push({ op: 'drawImage', args });
    },
    arc: (x: number, y: number, r: number, s: number, e: number) => {
      calls.push({ op: 'arc', args: [x, y, r, s, e], fillStyle: ctx.fillStyle });
    },
    fillText: (text: string, x: number, y: number) => {
      calls.push({ op: 'fillText', args: [text, x, y] });
    },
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
    putImageData: () => {},
    createRadialGradient: (x0: number, y0: number, r0: number, x1: number, y1: number, r1: number) => {
      calls.push({ op: 'radialGradient', args: [x0, y0, r0, x1, y1, r1] });
      return { addColorStop: () => {} };
    },
    createLinearGradient: () => ({ addColorStop: () => {} }),
  };

  return canvasObj;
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
  createElement: (tag: string) => {
    if (tag === 'canvas') {
      return createMockCanvas(16, 16);
    }
    return {};
  },
};

import { CHUNK_SIZE, ChunkWorld } from '../src/game/chunkWorld';
import { GameEngine, TILE_PX } from '../src/game/engine';
import { LEGACY_CORE_X, LEGACY_CORE_Y } from '../src/game/legacyWorldAdapter';
import { getTileSprite } from '../src/game/sprites';
import { TileType } from '../src/game/types';
import { ChunkRenderCache, getWorldBounds } from '../src/game/viewportCoords';
import { CORE_X, CORE_Y, WORLD_HEIGHT, WORLD_WIDTH } from '../src/game/worldGen';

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

mockLocalStorage.clear();
const baseEngine = createEngine();
baseEngine.initNewWorld();

runTest('1-2. 640×640全409,600タイルでChunkWorld直接参照と生成元tiles/baseFloorsが一致し旧配列を持たない', () => {
  assertEqual('tiles' in baseEngine.world, false, 'runtime WorldData has no tiles property');
  assertEqual('baseFloors' in baseEngine.world, false, 'runtime WorldData has no baseFloors property');
  assertEqual('explored' in baseEngine.world, false, 'runtime WorldData has no explored property');

  const bounds = baseEngine.getWorldBounds();
  const cache = baseEngine.createRenderChunkCache({
    startTx: bounds.minTx,
    endTx: bounds.maxTx,
    startTy: bounds.minTy,
    endTy: bounds.maxTy,
  })!;

  assert(cache !== null, 'ChunkRenderCache created');
  // Pre-fetch must touch only the 400 chunks, not 409,600 chunk lookups
  assertEqual(cache.chunkLookupCount, 400, 'pre-fetched exactly 20x20 = 400 chunks once');

  const { width, tiles, baseFloors } = baseEngine.getLegacyWorldAdapter()!.legacyWorld;
  for (let ty = bounds.minTy; ty <= bounds.maxTy; ty++) {
    const rowOff = (ty - bounds.minTy) * width;
    for (let tx = bounds.minTx; tx <= bounds.maxTx; tx++) {
      const idx = rowOff + (tx - bounds.minTx);
      const sample = cache.readTileSample(tx, ty);
      assertEqual(sample.generated, true, `(${tx},${ty}) generated`);
      assertEqual(sample.tile, tiles[idx] as TileType, `tiles[${tx},${ty}] matches`);
      assertEqual(sample.baseFloor, baseFloors[idx] as TileType, `baseFloors[${tx},${ty}] matches`);
      assertEqual(sample.explored, baseEngine.isExplored(tx, ty), `explored[${tx},${ty}] matches`);
    }
  }

  // Subsequent sample reads across all 409,600 tiles must not trigger any additional ChunkWorld lookups
  assertEqual(cache.chunkLookupCount, 400, 'zero extra chunk lookups after pre-fetch');
});

runTest('3. チャンク境界のタイルと2.5D南壁落とし影の境界跨ぎが正しく取得・描画される', () => {
  const engine = createEngine();
  engine.initNewWorld();
  const access = engine.getChunkTileAccess()!;

  // Chunk (0, -1) ends at y=-1; Chunk (0, 0) starts at y=0
  access.setTile(1, -1, TileType.STONE_WALL);
  access.setBaseFloor(1, -1, TileType.STONE_FLOOR);
  access.setExplored(1, -1, 1);

  access.setTile(1, 0, TileType.GOLD_FLOOR);
  access.setBaseFloor(1, 0, TileType.GOLD_FLOOR);
  access.setExplored(1, 0, 1);

  const cache = engine.createRenderChunkCache({
    startTx: -2,
    endTx: 3,
    startTy: -2,
    endTy: 2,
  })!;
  assertEqual(cache.chunkLookupCount, 4, 'only 2x2 = 4 chunks looked up at core chunk corner');

  const northSample = cache.readTileSample(1, -1);
  assertEqual(northSample.cx, 0, 'north tile in cx=0');
  assertEqual(northSample.cy, -1, 'north tile in cy=-1');
  assertEqual(northSample.tile, TileType.STONE_WALL, 'north wall across chunk boundary');

  const southSample = cache.readTileSample(1, 0);
  assertEqual(southSample.cx, 0, 'south tile in cx=0');
  assertEqual(southSample.cy, 0, 'south tile in cy=0');
  assertEqual(southSample.tile, TileType.GOLD_FLOOR, 'south floor across chunk boundary');

  // Render near (1, 0) and check 2.5D drop shadow rect drawn at top of (1, 0)
  engine.cameraX = 1.5;
  engine.cameraY = 0.5;
  const canvas = createMockCanvas(640, 480);
  engine.render(canvas.getContext('2d') as CanvasRenderingContext2D, 640, 480);

  const dropShadowCall = canvas._calls.find(
    (c) =>
      c.op === 'fillRect' &&
      c.fillStyle === 'rgba(8, 6, 12, 0.36)' &&
      c.args[0] === 1 * TILE_PX &&
      c.args[1] === 0 * TILE_PX &&
      c.args[2] === TILE_PX &&
      c.args[3] === 7
  );
  assert(Boolean(dropShadowCall), '2.5D south wall drop shadow rendered accurately across chunk cy -1 -> 0 boundary');
});

runTest('4. ワールド端座標および境界外座標を正しく判定・取得できる', () => {
  const bounds = baseEngine.getWorldBounds();
  const cache = baseEngine.createRenderChunkCache({
    startTx: bounds.minTx,
    endTx: bounds.maxTx,
    startTy: bounds.minTy,
    endTy: bounds.maxTy,
  })!;

  const corners: Array<[number, number, number, number]> = [
    [-320, -320, -10, -10],
    [319, -320, 9, -10],
    [-320, 319, -10, 9],
    [319, 319, 9, 9],
  ];

  for (const [tx, ty, expCx, expCy] of corners) {
    const sample = cache.readTileSample(tx, ty);
    assertEqual(sample.generated, true, `corner (${tx},${ty}) generated`);
    assertEqual(sample.inBounds, true, `corner (${tx},${ty}) inBounds`);
    assertEqual(sample.cx, expCx, `corner (${tx},${ty}) cx`);
    assertEqual(sample.cy, expCy, `corner (${tx},${ty}) cy`);
    const ly = ty - bounds.minTy;
    const lx = tx - bounds.minTx;
    assertEqual(
      sample.tile,
      baseEngine.getLegacyWorldAdapter()!.legacyWorld.tiles[ly * WORLD_WIDTH + lx] as TileType,
      `corner (${tx},${ty}) tile matches`
    );
  }

  const oobCoords: Array<[number, number]> = [
    [-321, 0],
    [0, -321],
    [320, 0],
    [0, 320],
  ];
  for (const [ox, oy] of oobCoords) {
    const sample = cache.readTileSample(ox, oy);
    assertEqual(sample.generated, false, `Dynamic outer (${ox},${oy}) not generated`);
    assertEqual(sample.reason, 'CHUNK_NOT_GENERATED', `Dynamic outer (${ox},${oy}) reason`);
    assertEqual(cache.isExplored(ox, oy), false, `Dynamic outer (${ox},${oy}) explored === false`);
  }

  baseEngine.setDynamicWorldBoundsEnabled(false);
  try {
    const fixedCache = baseEngine.createRenderChunkCache({
      startTx: bounds.minTx,
      endTx: bounds.maxTx,
      startTy: bounds.minTy,
      endTy: bounds.maxTy,
    })!;
    for (const [ox, oy] of oobCoords) {
      const sample = fixedCache.readTileSample(ox, oy);
      assertEqual(sample.generated, false, `OOB (${ox},${oy}) not generated`);
      assertEqual(sample.inBounds, false, `OOB (${ox},${oy}) not inBounds`);
      assertEqual(sample.reason, 'OUT_OF_BOUNDS', `OOB (${ox},${oy}) reason`);
      assertEqual(fixedCache.isExplored(ox, oy), false, `OOB (${ox},${oy}) explored === false`);
    }
  } finally {
    baseEngine.setDynamicWorldBoundsEnabled(true);
  }
});

runTest('5-6. タイルID 0(DIRT_FLOOR)と未生成チャンクを区別でき、読み込みで勝手にチャンク生成しない', () => {
  const cw = new ChunkWorld(777);
  // Generate only chunk (0, 0) where tile (0, 0) has TileType.DIRT_FLOOR (value 0) and is explored
  const c00 = cw.createChunk(0, 0);
  c00.tiles[0] = TileType.DIRT_FLOOR;
  c00.baseFloors[0] = TileType.DIRT_FLOOR;
  c00.explored[0] = 1;

  assertEqual(TileType.DIRT_FLOOR, 0, 'DIRT_FLOOR is 0');
  assertEqual(cw.getLoadedChunkCount(), 1, 'only 1 chunk exists initially');

  const negBounds = getWorldBounds(640, 640, 'CORE_CENTERED', LEGACY_CORE_X, LEGACY_CORE_Y);
  const cache = new ChunkRenderCache(
    cw,
    { startTx: -CHUNK_SIZE, endTx: CHUNK_SIZE - 1, startTy: 0, endTy: CHUNK_SIZE - 1 },
    {
      bounds: negBounds,
      space: 'CORE_CENTERED',
      legacyCoreX: LEGACY_CORE_X,
      legacyCoreY: LEGACY_CORE_Y,
      restrictToBounds: true,
    }
  );

  // Tile (0, 0) in generated chunk (0, 0) -> DIRT_FLOOR (0)
  const dirtSample = cache.readTileSample(0, 0);
  assertEqual(dirtSample.generated, true, 'tile (0,0) generated');
  assertEqual(dirtSample.tile, TileType.DIRT_FLOOR, 'tile (0,0) === DIRT_FLOOR (0)');
  assertEqual(dirtSample.explored, true, 'tile (0,0) explored');

  // Tile (-1, 0) in ungenerated chunk (-1, 0) -> undefined & CHUNK_NOT_GENERATED
  const missingSample = cache.readTileSample(-1, 0);
  assertEqual(missingSample.generated, false, 'ungenerated tile (-1,0) generated === false');
  assertEqual(missingSample.tile, undefined, 'ungenerated tile (-1,0) tile === undefined (not 0)');
  assertEqual(missingSample.baseFloor, undefined, 'ungenerated tile (-1,0) baseFloor === undefined');
  assertEqual(missingSample.explored, false, 'ungenerated tile (-1,0) explored === false');
  assertEqual(missingSample.reason, 'CHUNK_NOT_GENERATED', 'distinguishes CHUNK_NOT_GENERATED from DIRT_FLOOR=0');

  // Verify zero chunks were created by pre-fetch or read queries
  assertEqual(cw.hasChunk(-1, 0), false, 'chunk (-1,0) was NOT auto-generated on read');
  assertEqual(cw.getLoadedChunkCount(), 1, 'loaded chunk count remains 1');
});

runTest('8. render()は旧WorldData配列を持たずChunkWorldから直接地形・床・探索・照明を描画する', () => {
  const engine = createEngine();
  engine.initNewWorld();
  const access = engine.getChunkTileAccess()!;

  assertEqual('tiles' in engine.world, false, 'engine.world has no tiles property');
  assertEqual('baseFloors' in engine.world, false, 'engine.world has no baseFloors property');
  assertEqual('explored' in engine.world, false, 'engine.world has no explored property');

  const targetTx = 2;
  const targetTy = 2;

  // Step A: Write TORCH + WOOD_FLOOR + explored=1 directly into ChunkWorld
  access.setTile(2, 2, TileType.TORCH);
  access.setBaseFloor(2, 2, TileType.WOOD_FLOOR);
  access.setExplored(2, 2, 1);

  engine.cameraX = targetTx + 0.5;
  engine.cameraY = targetTy + 0.5;
  const canvas = createMockCanvas(640, 480);
  engine.render(canvas.getContext('2d') as CanvasRenderingContext2D, 640, 480);

  // Verify render() drew WOOD_FLOOR base floor sprite & TORCH sprite from ChunkWorld
  const floorVar = ((targetTx * 7 + targetTy * 13) % 4 + 4) % 4;
  const expectedWoodFloorSprite = getTileSprite(TileType.WOOD_FLOOR, floorVar);
  const expectedTorchSprite = getTileSprite(TileType.TORCH, 0);

  const drewWoodFloor = canvas._calls.some(
    (c) =>
      c.op === 'drawImage' &&
      c.args[0] === expectedWoodFloorSprite &&
      c.args[1] === targetTx * TILE_PX &&
      c.args[2] === targetTy * TILE_PX
  );
  const drewTorch = canvas._calls.some(
    (c) =>
      c.op === 'drawImage' &&
      c.args[0] === expectedTorchSprite &&
      c.args[1] === targetTx * TILE_PX &&
      c.args[2] === targetTy * TILE_PX
  );

  assert(drewWoodFloor, 'render() drew WOOD_FLOOR from ChunkWorld');
  assert(drewTorch, 'render() drew TORCH from ChunkWorld');

  // Verify torch bloom gradient was added at (targetTx + 0.5, targetTy + 0.5) from ChunkWorld light scan
  const torchBloom = canvas._calls.find(
    (c) =>
      c.op === 'radialGradient' &&
      c.args[0] === (targetTx + 0.5) * TILE_PX &&
      c.args[1] === (targetTy + 0.5) * TILE_PX
  );
  assert(Boolean(torchBloom), 'render() light scan read TORCH from ChunkWorld');

  // Verify fog-of-war did NOT cover (targetTx, targetTy) because ChunkWorld.explored === 1
  const fogOnTarget = canvas._calls.some(
    (c) =>
      c.op === 'fillRect' &&
      c.fillStyle === '#06070b' &&
      c.args[0] === targetTx * TILE_PX &&
      c.args[1] === targetTy * TILE_PX &&
      c.args[2] === TILE_PX &&
      c.args[3] === TILE_PX
  );
  assert(!fogOnTarget, 'render() fog-of-war read ChunkWorld explored=1');

  // Step B: Flip explored=0 in ChunkWorld -> fog-of-war must cover it!
  access.setExplored(2, 2, 0);
  const canvas2 = createMockCanvas(640, 480);
  engine.render(canvas2.getContext('2d') as CanvasRenderingContext2D, 640, 480);

  const fogAfterUnexplore = canvas2._calls.some(
    (c) =>
      c.op === 'fillRect' &&
      c.fillStyle === '#06070b' &&
      c.args[0] === targetTx * TILE_PX &&
      c.args[1] === targetTy * TILE_PX &&
      c.args[2] === TILE_PX &&
      c.args[3] === TILE_PX
  );
  assert(fogAfterUnexplore, 'render() fog-of-war covered tile when ChunkWorld explored=0');

  const drewTorchWhenUnexplored = canvas2._calls.some(
    (c) =>
      c.op === 'drawImage' &&
      c.args[0] === expectedTorchSprite &&
      c.args[1] === targetTx * TILE_PX &&
      c.args[2] === targetTy * TILE_PX
  );
  assert(!drewTorchWhenUnexplored, 'render() skipped unexplored tile from ChunkWorld');
});

console.log(`\nSummary: ${passed} passed, ${failed} failed.`);
if (failed > 0) {
  throw new Error(`${failed} test(s) failed.`);
}
