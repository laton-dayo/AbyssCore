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
  op: 'fillRect' | 'strokeRect' | 'drawImage' | 'arc' | 'fillText';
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
      return createMockCanvas(16, 16);
    }
    return {};
  },
};

import { CHUNK_SIZE, ChunkWorld, worldToChunkCoord } from '../src/game/chunkWorld';
import { ChunkTileAccess } from '../src/game/chunkTileAccess';
import { GameEngine, TILE_PX } from '../src/game/engine';
import { LEGACY_CORE_X, LEGACY_CORE_Y } from '../src/game/legacyWorldAdapter';
import { GamePhase, TileType } from '../src/game/types';
import {
  DEFAULT_TILE_PX,
  canvasToWorldPos,
  chunkPosToWorldPos,
  chunkTileToWorldTile,
  clampWorldMapCenter,
  computeCameraViewport,
  computeVisibleChunkRange,
  computeVisibleTileRange,
  getMinimapOrigin,
  getWorldBounds,
  minimapToWorldPos,
  stepCameraFollow,
  worldMapScreenToWorldPos,
  worldMapScreenToWorldTile,
  worldPosToChunkPos,
  worldTileToChunkTile,
  worldToCanvasPos,
  worldToMinimapPos,
  worldToWorldMapScreen,
} from '../src/game/viewportCoords';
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

function assertClose(actual: number, expected: number, eps: number, message: string): void {
  if (Math.abs(actual - expected) > eps) {
    throw new Error(`${message}: expected ~${expected}, got ${actual}`);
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

runTest('1. コア(0,0)からチャンク座標(0,0)およびLEGACY_640変換が正しい', () => {
  mockLocalStorage.clear();
  const engine = createEngine();
  engine.initNewWorld();

  assertEqual(engine.getCoordinateSpace(), 'CORE_CENTERED', 'engine uses CORE_CENTERED');
  assertEqual(DEFAULT_TILE_PX, TILE_PX, 'DEFAULT_TILE_PX matches engine TILE_PX (32)');

  const chunkCore = engine.worldToChunkPos(0, 0);
  assertEqual(chunkCore.x, 0, 'CORE_CENTERED (0,0).x -> chunk x=0');
  assertEqual(chunkCore.y, 0, 'CORE_CENTERED (0,0).y -> chunk y=0');

  const backToWorld = engine.chunkToWorldPos(0, 0);
  assertEqual(backToWorld.x, 0, 'chunk (0,0).x -> CORE_CENTERED x=0');
  assertEqual(backToWorld.y, 0, 'chunk (0,0).y -> CORE_CENTERED y=0');

  const playerChunk = engine.worldToChunkPos(0.5, 2.5);
  assertClose(playerChunk.x, 0.5, 1e-9, 'player spawn x relative to chunk core');
  assertClose(playerChunk.y, 2.5, 1e-9, 'player spawn y relative to chunk core');

  // Legacy pure coordinate helpers still translate (320, 320) <-> (0, 0)
  const tileCore = worldTileToChunkTile(320, 320, 'LEGACY_640');
  assertEqual(tileCore.tx, 0, 'worldTileToChunkTile(320,320).tx');
  assertEqual(tileCore.ty, 0, 'worldTileToChunkTile(320,320).ty');
  const tileBack = chunkTileToWorldTile(0, 0, 'LEGACY_640');
  assertEqual(tileBack.tx, 320, 'chunkTileToWorldTile(0,0).tx');
  assertEqual(tileBack.ty, 320, 'chunkTileToWorldTile(0,0).ty');
});

runTest('2. 四隅(0,0)/(639,0)/(0,639)/(639,639)と負座標・チャンク番号の変換が正しい', () => {
  const corners: Array<[[number, number], [number, number], [number, number]]> = [
    [[0, 0], [-320, -320], [-10, -10]],
    [[639, 0], [319, -320], [9, -10]],
    [[0, 639], [-320, 319], [-10, 9]],
    [[639, 639], [319, 319], [9, 9]],
  ];

  for (const [[wx, wy], [ntx, nty], [cx, cy]] of corners) {
    const chunkPos = worldPosToChunkPos(wx, wy, 'LEGACY_640');
    assertEqual(chunkPos.x, ntx, `corner (${wx},${wy}) -> chunkPos.x`);
    assertEqual(chunkPos.y, nty, `corner (${wx},${wy}) -> chunkPos.y`);

    const backPos = chunkPosToWorldPos(chunkPos.x, chunkPos.y, 'LEGACY_640');
    assertEqual(backPos.x, wx, `corner roundtrip (${wx},${wy}).x`);
    assertEqual(backPos.y, wy, `corner roundtrip (${wx},${wy}).y`);

    const chunkTile = worldTileToChunkTile(wx, wy, 'LEGACY_640');
    assertEqual(chunkTile.tx, ntx, `corner tile (${wx},${wy}).tx`);
    assertEqual(chunkTile.ty, nty, `corner tile (${wx},${wy}).ty`);

    const cc = worldToChunkCoord(chunkTile.tx, chunkTile.ty);
    assertEqual(cc.cx, cx, `corner chunkCoord (${wx},${wy}).cx`);
    assertEqual(cc.cy, cy, `corner chunkCoord (${wx},${wy}).cy`);
  }

  // CORE_CENTERED mode preserves negative coordinates cleanly
  const neg = worldPosToChunkPos(-15.25, -320, 'CORE_CENTERED');
  assertEqual(neg.x, -15.25, 'CORE_CENTERED negative x identity');
  assertEqual(neg.y, -320, 'CORE_CENTERED negative y identity');
  const negTile = worldTileToChunkTile(-0.25, -32.1, 'CORE_CENTERED');
  assertEqual(negTile.tx, -1, 'CORE_CENTERED floor(-0.25) === -1');
  assertEqual(negTile.ty, -33, 'CORE_CENTERED floor(-32.1) === -33');
});

runTest('3. ワールド座標↔Canvas画面座標の往復変換が一致する', () => {
  const engine = createEngine();
  engine.initNewWorld();

  const canvasW = 1280;
  const canvasH = 720;

  // Camera center maps exactly to screen center
  const camScreen = engine.worldToCanvasPos(engine.cameraX, engine.cameraY, canvasW, canvasH);
  assertClose(camScreen.x, canvasW / 2, 1e-6, 'cameraX maps to canvasW/2');
  assertClose(camScreen.y, canvasH / 2, 1e-6, 'cameraY maps to canvasH/2');

  const points: Array<[number, number]> = [
    [320.5, 322.5],
    [0, 0],
    [639.75, 639.25],
    [-125.5, -48.25],
  ];
  for (const [wx, wy] of points) {
    const sc = engine.worldToCanvasPos(wx, wy, canvasW, canvasH);
    const back = engine.canvasToWorldPos(sc.x, sc.y, canvasW, canvasH);
    assertClose(back.x, wx, 1e-9, `engine world<->canvas roundtrip x (${wx})`);
    assertClose(back.y, wy, 1e-9, `engine world<->canvas roundtrip y (${wy})`);
  }

  // Pure function roundtrip with negative camera coordinates
  const sNeg = worldToCanvasPos(-310.25, -18.75, -100, -50, 1024, 768, 1.5, 32);
  const wNeg = canvasToWorldPos(sNeg.x, sNeg.y, -100, -50, 1024, 768, 1.5, 32);
  assertClose(wNeg.x, -310.25, 1e-9, 'pure negative world<->canvas x');
  assertClose(wNeg.y, -18.75, 1e-9, 'pure negative world<->canvas y');
});

runTest('4. カメラ中心と追従ロジックが正しく動く', () => {
  const engine = createEngine();
  engine.initNewWorld();

  assertEqual(engine.cameraX, 0.5, 'initial cameraX in CORE_CENTERED');
  assertEqual(engine.cameraY, 2.5, 'initial cameraY in CORE_CENTERED');

  // Smooth camera follow works identically for positive and negative coordinates
  let cam = { x: -10, y: 5 };
  const target = { x: -20, y: -15 };
  for (let i = 0; i < 60; i++) {
    cam = stepCameraFollow(cam.x, cam.y, target.x, target.y, 0.05);
  }
  assertClose(cam.x, target.x, 1e-3, 'camera converges toward negative target x');
  assertClose(cam.y, target.y, 1e-3, 'camera converges toward negative target y');

  // Verify computeCameraViewport centers worldOffset at (-camLeft * 32)
  const vp = computeCameraViewport(320.5, 322.5, 1280, 720, 1.0, 0, 0, 32);
  assertClose(vp.camLeft, 320.5 - 1280 / 64, 1e-9, 'camLeft calculation');
  assertClose(vp.camTop, 322.5 - 720 / 64, 1e-9, 'camTop calculation');
  assertEqual(vp.worldOffsetX, Math.round(-vp.camLeft * 32), 'worldOffsetX matches -camLeft*32');
  assertEqual(vp.worldOffsetY, Math.round(-vp.camTop * 32), 'worldOffsetY matches -camTop*32');
});

runTest('5. 640×640で画面端の描画範囲クランプが壊れない', () => {
  const legacyBounds = getWorldBounds(WORLD_WIDTH, WORLD_HEIGHT, 'LEGACY_640');
  assertEqual(legacyBounds.minTx, 0, 'legacy minTx');
  assertEqual(legacyBounds.maxTx, 639, 'legacy maxTx');
  assertEqual(legacyBounds.minTy, 0, 'legacy minTy');
  assertEqual(legacyBounds.maxTy, 639, 'legacy maxTy');

  // Near NW corner (0, 0)
  const nwRange = computeVisibleTileRange(1.5, 1.5, 1280, 720, 1.0, legacyBounds, 1, 32);
  assertEqual(nwRange.startTx, 0, 'NW corner clamps startTx to 0');
  assertEqual(nwRange.startTy, 0, 'NW corner clamps startTy to 0');
  assert(nwRange.endTx > 10 && nwRange.endTx <= 639, 'NW corner endTx in valid bounds');

  // Near SE corner (639, 639)
  const seRange = computeVisibleTileRange(638.5, 638.5, 1280, 720, 1.0, legacyBounds, 1, 32);
  assertEqual(seRange.endTx, 639, 'SE corner clamps endTx to 639');
  assertEqual(seRange.endTy, 639, 'SE corner clamps endTy to 639');
  assert(seRange.startTx >= 0 && seRange.startTx < 639, 'SE corner startTx in valid bounds');
});

runTest('6. 負座標ワールド設定での描画範囲・チャンク範囲計算が破綻しない', () => {
  const negBounds = getWorldBounds(640, 640, 'CORE_CENTERED', LEGACY_CORE_X, LEGACY_CORE_Y);
  assertEqual(negBounds.minTx, -320, 'CORE_CENTERED minTx === -320');
  assertEqual(negBounds.maxTx, 319, 'CORE_CENTERED maxTx === 319');
  assertEqual(negBounds.minTy, -320, 'CORE_CENTERED minTy === -320');
  assertEqual(negBounds.maxTy, 319, 'CORE_CENTERED maxTy === 319');
  assertEqual(negBounds.minX, -320, 'CORE_CENTERED minX === -320');
  assertEqual(negBounds.maxX, 320, 'CORE_CENTERED maxX === 320');

  // Camera centered at negative core (0, 0)
  const centerTiles = computeVisibleTileRange(0.5, 2.5, 1280, 720, 1.0, negBounds, 1, 32);
  assert(centerTiles.startTx < 0 && centerTiles.endTx > 0, 'tile range spans negative and positive around (0,0)');
  assert(centerTiles.startTy < 0 && centerTiles.endTy > 0, 'tile range spans negative and positive y');
  const centerChunks = computeVisibleChunkRange(centerTiles, 'CORE_CENTERED');
  assert(centerChunks.minCx <= -1 && centerChunks.maxCx >= 0, 'chunk range spans chunk boundary -1..0');
  assert(centerChunks.minCy <= -1 && centerChunks.maxCy >= 0, 'chunk range spans chunk boundary y -1..0');

  // Camera clamped at NW edge (-320, -320)
  const nwNegTiles = computeVisibleTileRange(-319.5, -319.5, 1280, 720, 1.0, negBounds, 1, 32);
  assertEqual(nwNegTiles.startTx, -320, 'CORE_CENTERED NW clamps startTx to -320');
  assertEqual(nwNegTiles.startTy, -320, 'CORE_CENTERED NW clamps startTy to -320');
  const nwNegChunks = computeVisibleChunkRange(nwNegTiles, 'CORE_CENTERED');
  assertEqual(nwNegChunks.minCx, -10, 'CORE_CENTERED NW chunk minCx === -10');
  assertEqual(nwNegChunks.minCy, -10, 'CORE_CENTERED NW chunk minCy === -10');

  // Verify GameEngine.getRenderTileChunkState separates ungenerated chunk from DIRT_FLOOR (0)
  const cw = new ChunkWorld(12345);
  const c00 = cw.createChunk(0, 0);
  c00.tiles[0] = TileType.DIRT_FLOOR; // value 0
  const access = new ChunkTileAccess(cw);
  const generatedDirt = access.readTile(0, 0);
  assertEqual(generatedDirt.ok, true, 'generated chunk tile read ok');
  assertEqual(generatedDirt.value, TileType.DIRT_FLOOR, 'generated DIRT_FLOOR === 0');
  const ungenerated = access.readTile(-CHUNK_SIZE, 0);
  assertEqual(ungenerated.ok, false, 'ungenerated chunk returns ok=false');
  assertEqual(ungenerated.reason, 'CHUNK_NOT_GENERATED', 'distinguishes CHUNK_NOT_GENERATED from DIRT_FLOOR=0');

  const engine = createEngine();
  engine.initNewWorld();
  const stateCore = engine.getRenderTileChunkState(0, 0);
  assertEqual(stateCore.generated, true, 'core chunk tile (0,0) is generated');
  assertEqual(stateCore.tile, TileType.CORE_ALTAR, 'core tile matches CORE_ALTAR');
  const stateDynOuter = engine.getRenderTileChunkState(-321, 0);
  assertEqual(stateDynOuter.generated, false, 'ungenerated outer tile (-321,0) is marked not generated');
  assertEqual(stateDynOuter.reason, 'CHUNK_NOT_GENERATED', 'dynamic mode reports CHUNK_NOT_GENERATED for (-321,0)');

  engine.setDynamicWorldBoundsEnabled(false);
  const stateOob = engine.getRenderTileChunkState(-321, 0);
  assertEqual(stateOob.generated, false, 'out-of-bounds tile (-321,0) is marked not generated');
  assertEqual(stateOob.reason, 'OUT_OF_BOUNDS', 'fixed-bounds outside [-320,319] reports OUT_OF_BOUNDS');
  engine.setDynamicWorldBoundsEnabled(true);
});

runTest('7. ミニマップの原点とプレイヤーマーカー位置が一致する', () => {
  const engine = createEngine();
  engine.initNewWorld();

  const miniW = 160;
  const miniH = 160;
  const origin = getMinimapOrigin(engine.player.x, engine.player.y, miniW, miniH);
  assertEqual(origin.tx, Math.floor(0.5 - 80), 'minimap origin tx');
  assertEqual(origin.ty, Math.floor(2.5 - 80), 'minimap origin ty');

  const playerMini = engine.worldToMinimapPos(
    Math.floor(engine.player.x),
    Math.floor(engine.player.y),
    miniW,
    miniH
  );
  assertEqual(playerMini.x, Math.floor(engine.player.x) - origin.tx, 'player minimap x');
  assertEqual(playerMini.y, Math.floor(engine.player.y) - origin.ty, 'player minimap y');

  const backWorld = engine.minimapToWorldPos(playerMini.x, playerMini.y, miniW, miniH);
  assertEqual(backWorld.x, Math.floor(engine.player.x), 'minimap->world x roundtrip');
  assertEqual(backWorld.y, Math.floor(engine.player.y), 'minimap->world y roundtrip');

  // Negative coordinate minimap origin roundtrip
  const negOrigin = getMinimapOrigin(-10.5, -20.25, miniW, miniH);
  assertEqual(negOrigin.tx, Math.floor(-10.5 - 80), 'negative minimap origin tx');
  const negMini = worldToMinimapPos(-11, -21, negOrigin.tx, negOrigin.ty);
  const negBack = minimapToWorldPos(negMini.x, negMini.y, negOrigin.tx, negOrigin.ty);
  assertEqual(negBack.x, -11, 'negative minimap roundtrip x');
  assertEqual(negBack.y, -21, 'negative minimap roundtrip y');

  // Execute actual renderMinimap and inspect green player marker pixel rect
  const miniCanvas = createMockCanvas(miniW, miniH);
  engine.renderMinimap(miniCanvas as unknown as HTMLCanvasElement);
  const playerRect = miniCanvas._calls.find(
    (c) =>
      c.op === 'fillRect' &&
      c.fillStyle === '#22c55e' &&
      c.args[0] === playerMini.x - 1 &&
      c.args[1] === playerMini.y - 1
  );
  assert(Boolean(playerRect), 'renderMinimap draws green player marker at worldToMinimapPos');
});

runTest('8. ワールドマップのプレイヤー・ボス・ピン表示座標が正しい', () => {
  const engine = createEngine();
  engine.initNewWorld();

  // Enable Ghorm & Malugaz scanned overlays + custom pin in CORE_CENTERED bounds
  engine.world.scannedBosses = { ghorm: true, malugaz: true };
  engine.world.bossSigils = {
    glurch: engine.world.bossSigils?.glurch ?? { tx: 46, ty: -46 },
    ghorm: engine.world.bossSigils?.ghorm ?? { tx: 250, ty: 0 },
    malugaz: { tx: -110, ty: -80 },
  };
  engine.toggleMapPin(-5, 10);
  assertEqual(engine.world.pins?.length ?? 0, 1, 'pin added inside CORE_CENTERED negative bounds');
  assertEqual(engine.world.pins![0].tx, -5, 'pin tx === -5');
  assertEqual(engine.world.pins![0].ty, 10, 'pin ty === 10');

  // Dynamic default allows map pins beyond [-320, 319], and toggling again removes it
  engine.toggleMapPin(-321, 0);
  assertEqual(engine.world.pins?.length ?? 0, 2, 'dynamic mode allows pin (-321,0) beyond 640x640');
  engine.toggleMapPin(-321, 0);
  assertEqual(engine.world.pins?.length ?? 0, 1, 'second toggle removes outer pin (-321,0)');

  // Out-of-bounds pin must be rejected when dynamicWorldBounds is disabled
  engine.setDynamicWorldBoundsEnabled(false);
  engine.toggleMapPin(-321, 0);
  assertEqual(engine.world.pins?.length ?? 0, 1, 'OOB pin (-321,0) rejected when fixed bounds enabled');
  engine.setDynamicWorldBoundsEnabled(true);

  const mapW = 760;
  const mapH = 500;
  const viewCenterX = 0.5;
  const viewCenterY = 2.5;
  const zoom = 2.5;

  const mapCanvas = createMockCanvas(mapW, mapH);
  engine.renderWorldMap(mapCanvas as unknown as HTMLCanvasElement, viewCenterX, viewCenterY, zoom);

  const expectedPlayerScreen = engine.worldToWorldMapPos(
    engine.player.x,
    engine.player.y,
    viewCenterX,
    viewCenterY,
    mapW,
    mapH,
    zoom
  );
  assertClose(expectedPlayerScreen.x, mapW / 2, 1e-6, 'player centered when viewCenter === player');
  assertClose(expectedPlayerScreen.y, mapH / 2, 1e-6, 'player centered y when viewCenter === player');

  const playerArc = mapCanvas._calls.find(
    (c) =>
      c.op === 'arc' &&
      c.fillStyle === '#22c55e' &&
      c.args[0] === Math.round(expectedPlayerScreen.x) &&
      c.args[1] === Math.round(expectedPlayerScreen.y)
  );
  assert(Boolean(playerArc), 'renderWorldMap draws player arc at expected screen pos');

  const expectedCoreScreen = worldToWorldMapScreen(
    0.5,
    0.5,
    viewCenterX,
    viewCenterY,
    mapW,
    mapH,
    zoom
  );
  const coreArc = mapCanvas._calls.find(
    (c) =>
      c.op === 'arc' &&
      c.args[0] === Math.round(expectedCoreScreen.x) &&
      c.args[1] === Math.round(expectedCoreScreen.y)
  );
  assert(Boolean(coreArc), 'renderWorldMap draws Core arc at expected screen pos');

  const expectedMalugaz = worldToWorldMapScreen(
    -109.5,
    -79.5,
    viewCenterX,
    viewCenterY,
    mapW,
    mapH,
    zoom
  );
  const malugazArc = mapCanvas._calls.find(
    (c) =>
      c.op === 'arc' &&
      c.fillStyle === '#a855f7' &&
      c.args[0] === Math.round(expectedMalugaz.x) &&
      c.args[1] === Math.round(expectedMalugaz.y)
  );
  assert(Boolean(malugazArc), 'renderWorldMap draws Malugaz sigil marker at expected screen pos');

  const expectedPin = worldToWorldMapScreen(
    -4.5,
    10.5,
    viewCenterX,
    viewCenterY,
    mapW,
    mapH,
    zoom
  );
  const pinArc = mapCanvas._calls.find(
    (c) =>
      c.op === 'arc' &&
      c.fillStyle === engine.world.pins![0].color &&
      c.args[0] === Math.round(expectedPin.x) &&
      c.args[1] === Math.round(expectedPin.y)
  );
  assert(Boolean(pinArc), 'renderWorldMap draws custom pin at expected screen pos');

  // WorldMap camera clamping works for both LEGACY_640 and CORE_CENTERED
  const clampedLegacy = clampWorldMapCenter(-50, 900, getWorldBounds(640, 640, 'LEGACY_640'));
  assertEqual(clampedLegacy.x, 0, 'legacy world map clamp minX');
  assertEqual(clampedLegacy.y, 640, 'legacy world map clamp maxY');

  const clampedNeg = clampWorldMapCenter(-500, 500, getWorldBounds(640, 640, 'CORE_CENTERED'));
  assertEqual(clampedNeg.x, -320, 'CORE_CENTERED world map clamp minX === -320');
  assertEqual(clampedNeg.y, 320, 'CORE_CENTERED world map clamp maxY === 320');

  const unclampedDyn = clampWorldMapCenter(-500, 500, null);
  assertEqual(unclampedDyn.x, -500, 'Dynamic world map allows x === -500 unclamped');
  assertEqual(unclampedDyn.y, 500, 'Dynamic world map allows y === 500 unclamped');
});

runTest('9. マップクリックのスクリーン座標→ワールド座標変換が一致する', () => {
  const engine = createEngine();
  engine.initNewWorld();

  const mapW = 760;
  const mapH = 500;
  const viewCenterX = 320;
  const viewCenterY = 320;
  const zoom = 4;

  const targetTiles: Array<[number, number]> = [
    [320, 320],
    [345, 298],
    [0, 0],
    [639, 639],
  ];
  for (const [tx, ty] of targetTiles) {
    const screen = worldToWorldMapScreen(tx + 0.5, ty + 0.5, viewCenterX, viewCenterY, mapW, mapH, zoom);
    const hit = engine.worldMapToWorldTile(screen.x, screen.y, viewCenterX, viewCenterY, mapW, mapH, zoom);
    assertEqual(hit.tx, tx, `map click tile tx for (${tx},${ty})`);
    assertEqual(hit.ty, ty, `map click tile ty for (${tx},${ty})`);
  }

  // Verify negative-tile hit detection for future CORE_CENTERED maps
  const negScreen = worldToWorldMapScreen(-15 + 0.5, -42 + 0.5, 0, 0, mapW, mapH, zoom);
  const negHit = worldMapScreenToWorldTile(negScreen.x, negScreen.y, 0, 0, mapW, mapH, zoom);
  assertEqual(negHit.tx, -15, 'negative map click tile tx');
  assertEqual(negHit.ty, -42, 'negative map click tile ty');

  const posRound = worldMapScreenToWorldPos(negScreen.x, negScreen.y, 0, 0, mapW, mapH, zoom);
  assertClose(posRound.x, -14.5, 1e-9, 'worldMapScreenToWorldPos x roundtrip');
  assertClose(posRound.y, -41.5, 1e-9, 'worldMapScreenToWorldPos y roundtrip');
});

runTest('10. ウィンドウサイズ変更時の座標整合性が保たれる', () => {
  const engine = createEngine();
  engine.initNewWorld();

  const sizes: Array<[number, number]> = [
    [1280, 720],
    [800, 600],
    [1920, 1080],
    [640, 360],
  ];

  for (const [w, h] of sizes) {
    // Player/camera stays centered at (w/2, h/2) across canvas resizes
    const centerScreen = engine.worldToCanvasPos(engine.cameraX, engine.cameraY, w, h);
    assertClose(centerScreen.x, w / 2, 1e-6, `resize ${w}x${h} camera center x`);
    assertClose(centerScreen.y, h / 2, 1e-6, `resize ${w}x${h} camera center y`);

    // Mouse screen position updates mouseWorldX/Y consistently with render ranges
    engine.mouseScreenX = Math.floor(w * 0.75);
    engine.mouseScreenY = Math.floor(h * 0.25);
    engine.updateMouseWorldPosition(w, h);

    const backScreen = engine.worldToCanvasPos(engine.mouseWorldX, engine.mouseWorldY, w, h);
    assertClose(backScreen.x, engine.mouseScreenX, 1e-6, `resize ${w}x${h} mouse roundtrip x`);
    assertClose(backScreen.y, engine.mouseScreenY, 1e-6, `resize ${w}x${h} mouse roundtrip y`);

    const { tileRange, bounds } = engine.computeRenderRanges(w, h);
    assert(tileRange.startTx >= bounds.minTx && tileRange.endTx <= bounds.maxTx, `resize ${w}x${h} x bounds`);
    assert(tileRange.startTy >= bounds.minTy && tileRange.endTy <= bounds.maxTy, `resize ${w}x${h} y bounds`);
  }
});

runTest('11. 既存の採掘・設置・敵描画・照明・描画ループに回帰がない', () => {
  const engine = createEngine();
  engine.initNewWorld();

  // Placement & mining state across positive and negative CORE_CENTERED tiles
  engine.setTile(-2, 2, TileType.WOOD_WALL);
  engine.setExplored(-2, 2, true);
  assertEqual(engine.getTile(-2, 2), TileType.WOOD_WALL, 'placed WOOD_WALL at (-2,2)');
  engine.tileDamages.set('-2,2', { tx: -2, ty: 2, damage: 2, maxHp: 4, lastHit: 0 });

  // Place a torch for light source + bloom check
  engine.setTile(-1, 2, TileType.TORCH);
  engine.setExplored(-1, 2, true);

  // Run one update tick + full render pass with mock Canvas2D
  engine.mouseScreenX = 640 + TILE_PX * 1.5;
  engine.mouseScreenY = 360;
  engine.update(0.016, GamePhase.PLAYING, 1280, 720);

  const mainCanvas = createMockCanvas(1280, 720);
  const ctx = mainCanvas.getContext('2d') as CanvasRenderingContext2D;
  engine.render(ctx, 1280, 720);

  // Ensure background clear, terrain drawImage calls, and damage/fog fillRect calls ran cleanly
  assert(mainCanvas._calls.some((c) => c.op === 'fillRect'), 'render executed fillRect calls');
  assert(mainCanvas._calls.some((c) => c.op === 'drawImage'), 'render executed drawImage calls');

  // Verify breakTile breaks the damaged wall and restores baseFloor cleanly
  (engine as unknown as { breakTile: (tx: number, ty: number, tile: TileType) => void }).breakTile(
    -2,
    2,
    TileType.WOOD_WALL
  );
  assertEqual(
    engine.getTile(-2, 2),
    engine.getBaseFloor(-2, 2),
    'breakTile restores baseFloor cleanly in CORE_CENTERED'
  );
});

console.log(`\nSummary: ${passed} passed, ${failed} failed.`);
if (failed > 0) {
  throw new Error(`${failed} test(s) failed.`);
}
