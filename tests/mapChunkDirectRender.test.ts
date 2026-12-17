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
  op: 'fillRect' | 'drawImage' | 'arc' | 'putImageData';
  args: unknown[];
  fillStyle?: string | CanvasGradient | CanvasPattern;
}

interface ImageDataLike {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

const createdCanvases: Array<ReturnType<typeof createMockCanvas>> = [];

function createMockCanvas(width = 300, height = 150) {
  const calls: RecordedDrawCall[] = [];
  let lastImageData: ImageDataLike | null = null;
  const canvasObj: {
    width: number;
    height: number;
    getContext: (type: string) => unknown;
    _calls: RecordedDrawCall[];
    _getLastImageData: () => ImageDataLike | null;
  } = {
    width,
    height,
    _calls: calls,
    _getLastImageData: () => lastImageData,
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
    strokeRect: () => {},
    drawImage: (...args: unknown[]) => {
      calls.push({ op: 'drawImage', args });
    },
    arc: (x: number, y: number, r: number, s: number, e: number) => {
      calls.push({ op: 'arc', args: [x, y, r, s, e], fillStyle: ctx.fillStyle });
    },
    fillText: () => {},
    createImageData: (w: number, h: number): ImageDataLike => ({
      width: w,
      height: h,
      data: new Uint8ClampedArray(w * h * 4),
    }),
    getImageData: (_x: number, _y: number, w: number, h: number): ImageDataLike => ({
      width: w,
      height: h,
      data: new Uint8ClampedArray(w * h * 4),
    }),
    putImageData: (img: ImageDataLike, dx: number, dy: number) => {
      lastImageData = img;
      calls.push({ op: 'putImageData', args: [img, dx, dy] });
    },
    createRadialGradient: () => ({ addColorStop: () => {} }),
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
      const c = createMockCanvas(16, 16);
      createdCanvases.push(c);
      return c;
    }
    return {};
  },
};

import { CHUNK_SIZE, ChunkWorld } from '../src/game/chunkWorld';
import { GameEngine } from '../src/game/engine';
import { LEGACY_CORE_X, LEGACY_CORE_Y } from '../src/game/legacyWorldAdapter';
import { EnemyType, TileType } from '../src/game/types';
import {
  ChunkRenderCache,
  computeWorldMapVisibleTileRange,
  getMinimapOrigin,
  getWorldBounds,
  worldToWorldMapScreen,
} from '../src/game/viewportCoords';
import { CORE_X, CORE_Y, WORLD_HEIGHT, WORLD_WIDTH, createEnemyInstance } from '../src/game/worldGen';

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

function getPixelRgb(img: ImageDataLike, x: number, y: number): [number, number, number, number] {
  const p = (y * img.width + x) * 4;
  return [img.data[p], img.data[p + 1], img.data[p + 2], img.data[p + 3]];
}

function hexToRgb(hex: string): [number, number, number] {
  return [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ];
}

runTest('1. ミニマップがChunkWorldの地形データを正しく参照し必要チャンクのみ取得する', () => {
  mockLocalStorage.clear();
  const engine = createEngine();
  engine.initNewWorld();
  const access = engine.getChunkTileAccess()!;

  // Set WATER (#1d4ed8) at (4, 4) in ChunkWorld only
  access.setTile(4, 4, TileType.WATER);
  access.setExplored(4, 4, 1);

  const miniW = 160;
  const miniH = 160;
  const miniCanvas = createMockCanvas(miniW, miniH);
  engine.renderMinimap(miniCanvas as unknown as HTMLCanvasElement);

  const img = miniCanvas._getLastImageData()!;
  assert(img !== null, 'renderMinimap wrote ImageData');

  const origin = getMinimapOrigin(engine.player.x, engine.player.y, miniW, miniH);
  const sx = 4 - origin.tx;
  const sy = 4 - origin.ty;
  const [r, g, b, a] = getPixelRgb(img, sx, sy);
  const [expR, expG, expB] = hexToRgb('#1d4ed8');
  assertEqual(r, expR, 'minimap WATER red');
  assertEqual(g, expG, 'minimap WATER green');
  assertEqual(b, expB, 'minimap WATER blue');
  assertEqual(a, 255, 'minimap pixel alpha 255');

  // Verify minimap fetched only its visible chunk subset (~6x6 = 36 chunks), NOT all 400 chunks
  const counts = engine.getLastMapRenderChunkCounts();
  assert(counts.minimap > 0 && counts.minimap <= 36, `minimap fetched ${counts.minimap} chunks (<= 36 out of 400)`);
});

runTest('2. ワールドマップがChunkWorldの地形データを正しく参照する', () => {
  mockLocalStorage.clear();
  const engine = createEngine();
  engine.initNewWorld();
  const access = engine.getChunkTileAccess()!;

  // Place explored LAVA (#f97316) at (8, 6)
  access.setTile(8, 6, TileType.LAVA);
  access.setExplored(8, 6, 1);

  const mapW = 760;
  const mapH = 500;
  const viewCenterX = 0.5;
  const viewCenterY = 2.5;
  const zoom = 2.5;

  const mapCanvas = createMockCanvas(mapW, mapH);
  engine.renderWorldMap(mapCanvas as unknown as HTMLCanvasElement, viewCenterX, viewCenterY, zoom);

  const drawCall = mapCanvas._calls.find((c) => c.op === 'drawImage');
  assert(Boolean(drawCall), 'renderWorldMap drew offscreen map');
  const offscreen = drawCall!.args[0] as ReturnType<typeof createMockCanvas>;
  const offImg = offscreen._getLastImageData()!;

  const bounds = engine.getWorldBounds();
  const visRange = computeWorldMapVisibleTileRange(viewCenterX, viewCenterY, mapW, mapH, zoom, bounds, 1);
  const rx = 8 - visRange.startTx;
  const ry = 6 - visRange.startTy;
  const [r, g, b] = getPixelRgb(offImg, rx, ry);
  const [expR, expG, expB] = hexToRgb('#f97316');
  assertEqual(r, expR, 'worldMap LAVA red');
  assertEqual(g, expG, 'worldMap LAVA green');
  assertEqual(b, expB, 'worldMap LAVA blue');
});

runTest('3. tiles / baseFloors / explored の値がマップ用ChunkRenderCache経由で正しく取得できる', () => {
  mockLocalStorage.clear();
  const engine = createEngine();
  engine.initNewWorld();
  const access = engine.getChunkTileAccess()!;

  access.setTile(3, -2, TileType.CHEST);
  access.setBaseFloor(3, -2, TileType.GOLD_FLOOR);
  access.setExplored(3, -2, 1);

  const miniCache = engine.createMinimapRenderCache(160, 160)!;
  const miniSample = miniCache.readTileSample(3, -2);
  assertEqual(miniSample.generated, true, 'minimap cache generated');
  assertEqual(miniSample.tile, TileType.CHEST, 'minimap cache tile === CHEST');
  assertEqual(miniSample.baseFloor, TileType.GOLD_FLOOR, 'minimap cache baseFloor === GOLD_FLOOR');
  assertEqual(miniSample.explored, true, 'minimap cache explored === true');

  const wm = engine.createWorldMapRenderCache(760, 500, 0, 0, 4)!;
  const wmSample = wm.cache.readTileSample(3, -2);
  assertEqual(wmSample.generated, true, 'worldMap cache generated');
  assertEqual(wmSample.tile, TileType.CHEST, 'worldMap cache tile === CHEST');
  assertEqual(wmSample.baseFloor, TileType.GOLD_FLOOR, 'worldMap cache baseFloor === GOLD_FLOOR');
  assertEqual(wmSample.explored, true, 'worldMap cache explored === true');
});

runTest('4. チャンク境界をまたぐミニマップ・ワールドマップ表示が正しい', () => {
  mockLocalStorage.clear();
  const engine = createEngine();
  engine.initNewWorld();
  const access = engine.getChunkTileAccess()!;

  // Four tiles meeting at chunk boundary: (-1,-1), (0,-1), (-1,0), (0,0)
  access.setTile(-1, -1, TileType.GOLD_ORE);
  access.setExplored(-1, -1, 1);
  access.setTile(0, -1, TileType.SCARLET_ORE);
  access.setExplored(0, -1, 1);
  access.setTile(-1, 0, TileType.GEM_ORE);
  access.setExplored(-1, 0, 1);
  access.setTile(0, 0, TileType.OCTARINE_ORE);
  access.setExplored(0, 0, 1);

  // Minimap
  const miniW = 160;
  const miniH = 160;
  const miniCanvas = createMockCanvas(miniW, miniH);
  engine.renderMinimap(miniCanvas as unknown as HTMLCanvasElement);
  const miniImg = miniCanvas._getLastImageData()!;
  const origin = getMinimapOrigin(engine.player.x, engine.player.y, miniW, miniH);

  const checkTiles: Array<[number, number, string]> = [
    [-1, -1, '#facc15'],
    [0, -1, '#ef4444'],
    [-1, 0, '#10b981'],
    [0, 0, '#38bdf8'],
  ];
  for (const [tx, ty, hex] of checkTiles) {
    const [r, g, b] = getPixelRgb(miniImg, tx - origin.tx, ty - origin.ty);
    const [er, eg, eb] = hexToRgb(hex);
    assertEqual(r, er, `minimap boundary (${tx},${ty}) r`);
    assertEqual(g, eg, `minimap boundary (${tx},${ty}) g`);
    assertEqual(b, eb, `minimap boundary (${tx},${ty}) b`);
  }

  // WorldMap
  const mapW = 760;
  const mapH = 500;
  const zoom = 4;
  const mapCanvas = createMockCanvas(mapW, mapH);
  engine.renderWorldMap(mapCanvas as unknown as HTMLCanvasElement, 0, 0, zoom);
  const offscreen = mapCanvas._calls.find((c) => c.op === 'drawImage')!.args[0] as ReturnType<
    typeof createMockCanvas
  >;
  const offImg = offscreen._getLastImageData()!;
  const visRange = computeWorldMapVisibleTileRange(0, 0, mapW, mapH, zoom, engine.getWorldBounds(), 1);

  for (const [tx, ty, hex] of checkTiles) {
    const [r, g, b] = getPixelRgb(offImg, tx - visRange.startTx, ty - visRange.startTy);
    const [er, eg, eb] = hexToRgb(hex);
    assertEqual(r, er, `worldMap boundary (${tx},${ty}) r`);
    assertEqual(g, eg, `worldMap boundary (${tx},${ty}) g`);
    assertEqual(b, eb, `worldMap boundary (${tx},${ty}) b`);
  }
});

runTest('5. ワールド四隅・境界付近のミニマップとワールドマップ表示・範囲外処理が正しい', () => {
  mockLocalStorage.clear();
  const engine = createEngine();
  engine.initNewWorld();
  const access = engine.getChunkTileAccess()!;

  // Mark NW corner (-320, -320) and SE corner (319, 319) explored with distinct tiles
  access.setTile(-320, -320, TileType.PANDORIUM_ORE); // #ec4899
  access.setExplored(-320, -320, 1);
  access.setTile(319, 319, TileType.SOLARITE_ORE); // #fde047
  access.setExplored(319, 319, 1);

  // Move player near NW corner (-318, -318) -> minimap spans OOB < -320 and in-bounds [-320..]
  engine.player.x = -317.5;
  engine.player.y = -317.5;
  const miniCanvasNW = createMockCanvas(160, 160);
  engine.renderMinimap(miniCanvasNW as unknown as HTMLCanvasElement);
  const miniImgNW = miniCanvasNW._getLastImageData()!;
  const originNW = getMinimapOrigin(engine.player.x, engine.player.y, 160, 160);

  // Pixel corresponding to (-321, -321) is out-of-bounds dark (7, 9, 15)
  const [oobR, oobG, oobB] = getPixelRgb(miniImgNW, -321 - originNW.tx, -321 - originNW.ty);
  assertEqual(oobR, 7, 'minimap NW OOB r');
  assertEqual(oobG, 9, 'minimap NW OOB g');
  assertEqual(oobB, 15, 'minimap NW OOB b');

  // Pixel corresponding to (-320, -320) shows PANDORIUM_ORE (#ec4899)
  const [nwR, nwG, nwB] = getPixelRgb(miniImgNW, -320 - originNW.tx, -320 - originNW.ty);
  const [expNwR, expNwG, expNwB] = hexToRgb('#ec4899');
  assertEqual(nwR, expNwR, 'minimap NW corner (-320,-320) r');
  assertEqual(nwG, expNwG, 'minimap NW corner (-320,-320) g');
  assertEqual(nwB, expNwB, 'minimap NW corner (-320,-320) b');

  // WorldMap scrolled to SE corner (319, 319)
  const mapCanvasSE = createMockCanvas(760, 500);
  engine.renderWorldMap(mapCanvasSE as unknown as HTMLCanvasElement, 319, 319, 4);
  const offSE = mapCanvasSE._calls.find((c) => c.op === 'drawImage')!.args[0] as ReturnType<
    typeof createMockCanvas
  >;
  const offImgSE = offSE._getLastImageData()!;
  const visSE = computeWorldMapVisibleTileRange(319, 319, 760, 500, 4, engine.getWorldBounds(), 1);
  assertEqual(visSE.endTx, 319, 'SE scroll clamps endTx to 319');
  assertEqual(visSE.endTy, 319, 'SE scroll clamps endTy to 319');

  const [seR, seG, seB] = getPixelRgb(offImgSE, 319 - visSE.startTx, 319 - visSE.startTy);
  const [expSeR, expSeG, expSeB] = hexToRgb('#fde047');
  assertEqual(seR, expSeR, 'worldMap SE corner (319,319) r');
  assertEqual(seG, expSeG, 'worldMap SE corner (319,319) g');
  assertEqual(seB, expSeB, 'worldMap SE corner (319,319) b');
});

runTest('6-7. タイルID 0(DIRT_FLOOR)と未生成チャンクを区別でき、未生成チャンクを勝手に生成しない', () => {
  mockLocalStorage.clear();
  const engine = createEngine();
  engine.initNewWorld();
  const cw = engine.getChunkWorld()!;
  const access = engine.getChunkTileAccess()!;

  // Ensure (1, 1) is explored DIRT_FLOOR (0)
  access.setTile(1, 1, TileType.DIRT_FLOOR);
  access.setExplored(1, 1, 1);

  // Simulate an ungenerated chunk at chunk (1, 0) (tiles x: [32..63], y: [0..31]) by marking generated=false
  const chunk10 = cw.getChunk(1, 0)!;
  const prevGenerated = chunk10.generated;
  assertEqual(prevGenerated, true, 'chunk (1,0) initially generated');
  chunk10.generated = false;
  chunk10.tiles[0] = TileType.DIRT_FLOOR;
  chunk10.explored[0] = 1; // even if byte is 1, generated=false must prevent drawing!

  const loadedBefore = cw.getLoadedChunkCount();

  // Render minimap covering both chunk (0,0) [tile 1,1] and chunk (1,0) [tile 32,0]
  const miniCanvas = createMockCanvas(160, 160);
  engine.renderMinimap(miniCanvas as unknown as HTMLCanvasElement);
  const miniImg = miniCanvas._getLastImageData()!;
  const origin = getMinimapOrigin(engine.player.x, engine.player.y, 160, 160);

  // Generated DIRT_FLOOR (0) at (1, 1) renders as DIRT_FLOOR map color (#8c6244)
  const [dfR, dfG, dfB] = getPixelRgb(miniImg, 1 - origin.tx, 1 - origin.ty);
  const [expDfR, expDfG, expDfB] = hexToRgb('#8c6244');
  assertEqual(dfR, expDfR, 'minimap generated DIRT_FLOOR(0) r');
  assertEqual(dfG, expDfG, 'minimap generated DIRT_FLOOR(0) g');
  assertEqual(dfB, expDfB, 'minimap generated DIRT_FLOOR(0) b');

  // Ungenerated chunk (1, 0) at (32, 0) renders as dark unexplored (7, 9, 15) — NOT DIRT_FLOOR!
  const [ugR, ugG, ugB] = getPixelRgb(miniImg, 32 - origin.tx, 0 - origin.ty);
  assertEqual(ugR, 7, 'minimap ungenerated chunk not treated as DIRT_FLOOR(0) r');
  assertEqual(ugG, 9, 'minimap ungenerated chunk not treated as DIRT_FLOOR(0) g');
  assertEqual(ugB, 15, 'minimap ungenerated chunk not treated as DIRT_FLOOR(0) b');

  // Render worldMap covering same region
  const mapCanvas = createMockCanvas(760, 500);
  engine.renderWorldMap(mapCanvas as unknown as HTMLCanvasElement, 20, 0, 4);
  const offMap = mapCanvas._calls.find((c) => c.op === 'drawImage')!.args[0] as ReturnType<
    typeof createMockCanvas
  >;
  const offImg = offMap._getLastImageData()!;
  const visRange = computeWorldMapVisibleTileRange(20, 0, 760, 500, 4, engine.getWorldBounds(), 1);

  const [wDfR, wDfG, wDfB] = getPixelRgb(offImg, 1 - visRange.startTx, 1 - visRange.startTy);
  assertEqual(wDfR, expDfR, 'worldMap generated DIRT_FLOOR(0) r');
  assertEqual(wDfG, expDfG, 'worldMap generated DIRT_FLOOR(0) g');
  assertEqual(wDfB, expDfB, 'worldMap generated DIRT_FLOOR(0) b');

  const [wUgR, wUgG, wUgB] = getPixelRgb(offImg, 32 - visRange.startTx, 0 - visRange.startTy);
  assertEqual(wUgR, 6, 'worldMap ungenerated chunk not treated as DIRT_FLOOR(0) r');
  assertEqual(wUgG, 7, 'worldMap ungenerated chunk not treated as DIRT_FLOOR(0) g');
  assertEqual(wUgB, 11, 'worldMap ungenerated chunk not treated as DIRT_FLOOR(0) b');

  // Verify neither renderMinimap nor renderWorldMap generated chunk (1, 0) or created extra chunks
  assertEqual(chunk10.generated, false, 'chunk (1,0) remained ungenerated after map renders');
  assertEqual(cw.getLoadedChunkCount(), loadedBefore, 'loaded chunk count unchanged');

  // Also test truly absent chunk in an isolated ChunkRenderCache
  const cwMissing = new ChunkWorld(999);
  cwMissing.createChunk(0, 0);
  const negBounds = getWorldBounds(640, 640, 'CORE_CENTERED', LEGACY_CORE_X, LEGACY_CORE_Y);
  const cache = new ChunkRenderCache(
    cwMissing,
    { startTx: -CHUNK_SIZE, endTx: CHUNK_SIZE - 1, startTy: 0, endTy: CHUNK_SIZE - 1 },
    { bounds: negBounds, space: 'CORE_CENTERED' }
  );
  assertEqual(cache.readTileSample(-1, 0).reason, 'CHUNK_NOT_GENERATED', 'missing chunk sample reason');
  assertEqual(cwMissing.hasChunk(-1, 0), false, 'missing chunk NOT created by map render cache');
});

runTest('8. ズーム・スクロール後も表示範囲が正しく、不要な全チャンク走査をしない', () => {
  mockLocalStorage.clear();
  const engine = createEngine();
  engine.initNewWorld();

  const mapW = 760;
  const mapH = 500;

  // High zoom = 10 -> ~76x50 visible tiles -> only ~9 chunks (<= 16 out of 400)!
  const mapCanvasZoomIn = createMockCanvas(mapW, mapH);
  engine.renderWorldMap(mapCanvasZoomIn as unknown as HTMLCanvasElement, 0, 0, 10);
  const zoomedInLookups = engine.getLastMapRenderChunkCounts().worldMap;
  assert(zoomedInLookups > 0 && zoomedInLookups <= 16, `zoom=10 fetched only ${zoomedInLookups} chunks (<= 16)`);

  // Check drawImage target rect aligns with visRange start tile
  const visZoomIn = computeWorldMapVisibleTileRange(0, 0, mapW, mapH, 10, engine.getWorldBounds(), 1);
  const drawIn = mapCanvasZoomIn._calls.find((c) => c.op === 'drawImage')!;
  const expTopLeftIn = worldToWorldMapScreen(visZoomIn.startTx, visZoomIn.startTy, 0, 0, mapW, mapH, 10);
  assertEqual(drawIn.args[1], Math.round(expTopLeftIn.x), 'zoom=10 drawImage x matches visRange start');
  assertEqual(drawIn.args[2], Math.round(expTopLeftIn.y), 'zoom=10 drawImage y matches visRange start');

  // Scroll to (-140, 100) at zoom = 5 -> visible tile range shifts & updates chunk lookup region
  const access = engine.getChunkTileAccess()!;
  access.setTile(-140, 100, TileType.CRYSTAL_WALL); // #1e163b
  access.setExplored(-140, 100, 1);

  const mapCanvasScrolled = createMockCanvas(mapW, mapH);
  engine.renderWorldMap(mapCanvasScrolled as unknown as HTMLCanvasElement, -140, 100, 5);
  const scrolledLookups = engine.getLastMapRenderChunkCounts().worldMap;
  assert(
    scrolledLookups > 0 && scrolledLookups <= 36,
    `zoom=5 scrolled fetched only ${scrolledLookups} chunks (<= 36)`
  );

  const offScrolled = mapCanvasScrolled._calls.find((c) => c.op === 'drawImage')!.args[0] as ReturnType<
    typeof createMockCanvas
  >;
  const visScrolled = computeWorldMapVisibleTileRange(-140, 100, mapW, mapH, 5, engine.getWorldBounds(), 1);
  const [sr, sg, sb] = getPixelRgb(
    offScrolled._getLastImageData()!,
    -140 - visScrolled.startTx,
    100 - visScrolled.startTy
  );
  const [expSr, expSg, expSb] = hexToRgb('#1e163b');
  assertEqual(sr, expSr, 'scrolled worldMap CRYSTAL_WALL r');
  assertEqual(sg, expSg, 'scrolled worldMap CRYSTAL_WALL g');
  assertEqual(sb, expSb, 'scrolled worldMap CRYSTAL_WALL b');
});

runTest('9. ミニマップとワールドマップが旧WorldData配列を持たずChunkWorldを直接参照している', () => {
  mockLocalStorage.clear();
  const engine = createEngine();
  engine.initNewWorld();
  const access = engine.getChunkTileAccess()!;

  assertEqual('tiles' in engine.world, false, 'engine.world has no tiles property');
  assertEqual('baseFloors' in engine.world, false, 'engine.world has no baseFloors property');
  assertEqual('explored' in engine.world, false, 'engine.world has no explored property');

  const targetTx = 5;
  const targetTy = 5;

  // Step A: Write TIN_ORE (#7dd3fc) + explored=1 to ChunkWorld
  access.setTile(5, 5, TileType.TIN_ORE);
  access.setExplored(5, 5, 1);

  // Also add an explored boss in ChunkWorld
  const bossTx = 6;
  const bossTy = 6;
  access.setExplored(6, 6, 1);
  engine.enemies.push(createEnemyInstance('test_boss', EnemyType.BOSS_GLURCH, bossTx + 0.5, bossTy + 0.5));

  // Render minimap & worldMap
  const miniCanvas = createMockCanvas(160, 160);
  engine.renderMinimap(miniCanvas as unknown as HTMLCanvasElement);
  const mapCanvas = createMockCanvas(760, 500);
  engine.renderWorldMap(mapCanvas as unknown as HTMLCanvasElement, 0, 0, 4);

  // Verify minimap drew TIN_ORE (#7dd3fc)
  const origin = getMinimapOrigin(engine.player.x, engine.player.y, 160, 160);
  const [mr, mg, mb] = getPixelRgb(miniCanvas._getLastImageData()!, targetTx - origin.tx, targetTy - origin.ty);
  const [expR, expG, expB] = hexToRgb('#7dd3fc');
  assertEqual(mr, expR, 'minimap read TIN_ORE from ChunkWorld r');
  assertEqual(mg, expG, 'minimap read TIN_ORE from ChunkWorld g');
  assertEqual(mb, expB, 'minimap read TIN_ORE from ChunkWorld b');

  // Verify minimap drew red boss square (#ef4444) using ChunkWorld explored=1
  const miniBossRect = miniCanvas._calls.some(
    (c) =>
      c.op === 'fillRect' &&
      c.fillStyle === '#ef4444' &&
      c.args[0] === bossTx - origin.tx - 2 &&
      c.args[1] === bossTy - origin.ty - 2
  );
  assert(miniBossRect, 'minimap boss marker read ChunkWorld explored=1');

  // Verify worldMap drew TIN_ORE (#7dd3fc) and red boss arc (#ef4444)
  const offMap = mapCanvas._calls.find((c) => c.op === 'drawImage')!.args[0] as ReturnType<
    typeof createMockCanvas
  >;
  const visRange = computeWorldMapVisibleTileRange(0, 0, 760, 500, 4, engine.getWorldBounds(), 1);
  const [wr, wg, wb] = getPixelRgb(offMap._getLastImageData()!, targetTx - visRange.startTx, targetTy - visRange.startTy);
  assertEqual(wr, expR, 'worldMap read TIN_ORE from ChunkWorld r');
  assertEqual(wg, expG, 'worldMap read TIN_ORE from ChunkWorld g');
  assertEqual(wb, expB, 'worldMap read TIN_ORE from ChunkWorld b');

  const worldBossScreen = worldToWorldMapScreen(bossTx + 0.5, bossTy + 0.5, 0, 0, 760, 500, 4);
  const worldBossArc = mapCanvas._calls.some(
    (c) =>
      c.op === 'arc' &&
      c.fillStyle === '#ef4444' &&
      c.args[0] === Math.round(worldBossScreen.x) &&
      c.args[1] === Math.round(worldBossScreen.y)
  );
  assert(worldBossArc, 'worldMap boss marker read ChunkWorld explored=1');

  // Step B: Flip explored=0 in ChunkWorld -> both maps must render dark unexplored
  access.setExplored(5, 5, 0);
  engine.renderMinimap(miniCanvas as unknown as HTMLCanvasElement);
  engine.renderWorldMap(mapCanvas as unknown as HTMLCanvasElement, 0, 0, 4);

  const [umr, umg, umb] = getPixelRgb(miniCanvas._getLastImageData()!, targetTx - origin.tx, targetTy - origin.ty);
  assertEqual(umr, 7, 'minimap hides tile when ChunkWorld explored=0 r');
  assertEqual(umg, 9, 'minimap hides tile when ChunkWorld explored=0 g');
  assertEqual(umb, 15, 'minimap hides tile when ChunkWorld explored=0 b');

  const offMap2 = mapCanvas._calls.filter((c) => c.op === 'drawImage').pop()!.args[0] as ReturnType<
    typeof createMockCanvas
  >;
  const [uwr, uwg, uwb] = getPixelRgb(offMap2._getLastImageData()!, targetTx - visRange.startTx, targetTy - visRange.startTy);
  assertEqual(uwr, 6, 'worldMap hides tile when ChunkWorld explored=0 r');
  assertEqual(uwg, 7, 'worldMap hides tile when ChunkWorld explored=0 g');
  assertEqual(uwb, 11, 'worldMap hides tile when ChunkWorld explored=0 b');
});

console.log(`\nSummary: ${passed} passed, ${failed} failed.`);
if (failed > 0) {
  throw new Error(`${failed} test(s) failed.`);
}
