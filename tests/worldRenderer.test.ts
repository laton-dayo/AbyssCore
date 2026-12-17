import * as fs from 'node:fs';
import * as path from 'node:path';

// Headless browser & Canvas2D shims for GameEngine and sprites.ts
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

interface RecordedOp {
  target: 'main' | 'light';
  op: string;
  args?: unknown[];
  fillStyle?: unknown;
  strokeStyle?: unknown;
  globalAlpha?: number;
  compositeOp?: string;
  filter?: string;
  lineWidth?: number;
  font?: string;
  textAlign?: string;
  imageSmoothing?: boolean;
}

function createRecordingCanvas(
  width: number,
  height: number,
  target: 'main' | 'light',
  sink: RecordedOp[]
) {
  const canvasObj: {
    width: number;
    height: number;
    _target: 'main' | 'light';
    getContext: (type: string) => CanvasRenderingContext2D | null;
  } = {
    width,
    height,
    _target: target,
    getContext: (type: string) => (type === '2d' ? (ctx as unknown as CanvasRenderingContext2D) : null),
  };

  const stateStack: Array<{
    fillStyle: unknown;
    strokeStyle: unknown;
    lineWidth: number;
    globalAlpha: number;
    globalCompositeOperation: string;
    imageSmoothingEnabled: boolean;
    font: string;
    textAlign: string;
    filter: string;
  }> = [];

  const ctx = {
    canvas: canvasObj,
    fillStyle: '#000000' as unknown,
    strokeStyle: '#000000' as unknown,
    lineWidth: 1,
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    imageSmoothingEnabled: true,
    font: '10px sans-serif',
    textAlign: 'left',
    filter: 'none',
    save: () => {
      stateStack.push({
        fillStyle: ctx.fillStyle,
        strokeStyle: ctx.strokeStyle,
        lineWidth: ctx.lineWidth,
        globalAlpha: ctx.globalAlpha,
        globalCompositeOperation: ctx.globalCompositeOperation,
        imageSmoothingEnabled: ctx.imageSmoothingEnabled,
        font: ctx.font,
        textAlign: ctx.textAlign,
        filter: ctx.filter,
      });
      sink.push({ target, op: 'save' });
    },
    restore: () => {
      const prev = stateStack.pop();
      if (prev) {
        ctx.fillStyle = prev.fillStyle;
        ctx.strokeStyle = prev.strokeStyle;
        ctx.lineWidth = prev.lineWidth;
        ctx.globalAlpha = prev.globalAlpha;
        ctx.globalCompositeOperation = prev.globalCompositeOperation;
        ctx.imageSmoothingEnabled = prev.imageSmoothingEnabled;
        ctx.font = prev.font;
        ctx.textAlign = prev.textAlign;
        ctx.filter = prev.filter;
      }
      sink.push({ target, op: 'restore' });
    },
    scale: (sx: number, sy: number) => sink.push({ target, op: 'scale', args: [sx, sy] }),
    translate: (tx: number, ty: number) => sink.push({ target, op: 'translate', args: [tx, ty] }),
    rotate: (ang: number) => sink.push({ target, op: 'rotate', args: [ang] }),
    beginPath: () => sink.push({ target, op: 'beginPath' }),
    closePath: () => sink.push({ target, op: 'closePath' }),
    moveTo: (x: number, y: number) => sink.push({ target, op: 'moveTo', args: [x, y] }),
    lineTo: (x: number, y: number) => sink.push({ target, op: 'lineTo', args: [x, y] }),
    rect: () => {},
    clip: () => {},
    arcTo: () => {},
    quadraticCurveTo: () => {},
    bezierCurveTo: () => {},
    ellipse: (
      x: number,
      y: number,
      rx: number,
      ry: number,
      rot: number,
      s: number,
      e: number
    ) => sink.push({ target, op: 'ellipse', args: [x, y, rx, ry, rot, s, e] }),
    setLineDash: () => {},
    fill: () =>
      sink.push({
        target,
        op: 'fill',
        fillStyle: ctx.fillStyle,
        compositeOp: ctx.globalCompositeOperation,
      }),
    stroke: () =>
      sink.push({
        target,
        op: 'stroke',
        strokeStyle: ctx.strokeStyle,
        lineWidth: ctx.lineWidth,
      }),
    clearRect: () => {},
    fillRect: (x: number, y: number, w: number, h: number) =>
      sink.push({
        target,
        op: 'fillRect',
        args: [x, y, w, h],
        fillStyle: ctx.fillStyle,
        globalAlpha: ctx.globalAlpha,
        compositeOp: ctx.globalCompositeOperation,
      }),
    strokeRect: (x: number, y: number, w: number, h: number) =>
      sink.push({
        target,
        op: 'strokeRect',
        args: [x, y, w, h],
        strokeStyle: ctx.strokeStyle,
        lineWidth: ctx.lineWidth,
      }),
    drawImage: (...args: unknown[]) => {
      const img = args[0] as { _target?: string; width?: number; height?: number } | undefined;
      sink.push({
        target,
        op: 'drawImage',
        args: [
          img?._target ?? `sprite:${img?.width ?? 0}x${img?.height ?? 0}`,
          ...args.slice(1),
        ],
        globalAlpha: ctx.globalAlpha,
        compositeOp: ctx.globalCompositeOperation,
        filter: ctx.filter,
        imageSmoothing: ctx.imageSmoothingEnabled,
      });
    },
    arc: (x: number, y: number, r: number, s: number, e: number) =>
      sink.push({ target, op: 'arc', args: [x, y, r, s, e] }),
    fillText: (text: string, x: number, y: number) =>
      sink.push({
        target,
        op: 'fillText',
        args: [text, x, y],
        fillStyle: ctx.fillStyle,
        font: ctx.font,
        textAlign: ctx.textAlign,
        globalAlpha: ctx.globalAlpha,
      }),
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
    createRadialGradient: (
      x0: number,
      y0: number,
      r0: number,
      x1: number,
      y1: number,
      r1: number
    ) => {
      const stops: Array<[number, string]> = [];
      const gradObj = {
        _stops: stops,
        addColorStop: (offset: number, color: string) => {
          stops.push([offset, color]);
        },
      };
      sink.push({
        target,
        op: 'createRadialGradient',
        args: [x0, y0, r0, x1, y1, r1, stops],
      });
      return gradObj;
    },
    createLinearGradient: () => ({ addColorStop: () => {} }),
  };

  return {
    canvas: canvasObj,
    ctx: ctx as unknown as CanvasRenderingContext2D,
  };
}

let activeOffscreenSink: RecordedOp[] = [];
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
      return createRecordingCanvas(16, 16, 'light', activeOffscreenSink).canvas;
    }
    return {};
  },
};

import { GameEngine, TILE_PX } from '../src/game/engine';
import {
  clearInMemoryV2FallbackStore,
  createMemoryV3StoreDriver,
  setCustomV2StoreDriver,
  setCustomV3StoreDriver,
} from '../src/game/indexedDbSaveStore';
import { RenderWorldSnapshot } from '../src/game/renderer/RenderWorldSnapshot';
import { WorldRenderer } from '../src/game/renderer/WorldRenderer';
import { CropType, EnemyType, TileType } from '../src/game/types';
import { createEnemyInstance } from '../src/game/worldGen';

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

function populateRichScene(engine: GameEngine): void {
  const { cx, cy } = engine.getCoreCenter();
  engine.player.x = cx + 0.5;
  engine.player.y = cy + 2.5;
  engine.cameraX = engine.player.x;
  engine.cameraY = engine.player.y;
  engine.shakeTime = 0;
  engine.elapsedTime = 1.25;
  engine.walkPhase = 0;
  engine.mouseWorldX = cx + 1.4;
  engine.mouseWorldY = cy + 2.4;

  // Player state: held pickaxe, active swing + guard + lantern
  engine.player.inventory[0] = { itemId: 'iron_pickaxe', count: 1 };
  engine.player.selectedHotbar = 0;
  engine.player.equipment.lantern = 'iron_lantern';
  engine.player.swingTimer = 0.08;
  engine.player.swingAngle = 0.4;
  engine.player.guardTimer = 0.2;
  engine.player.invulnTimer = 0.5;

  // Stations, torches, south-wall shadow, ore glint, table saw + wire + generator, crops, skylights, damage
  engine.setTile(cx + 2, cy + 2, TileType.TORCH);
  engine.setTile(cx + 3, cy + 2, TileType.FURNACE);
  engine.world.furnaces = {
    [`${cx + 3},${cy + 2}`]: {
      key: `${cx + 3},${cy + 2}`,
      station: 'FURNACE',
      input: { itemId: 'copper_ore', count: 3 },
      output: null,
      progress: 0.4,
    },
  };
  engine.setTile(cx + 4, cy + 2, TileType.COOKING_POT);
  engine.world.cookingPots = {
    [`${cx + 4},${cy + 2}`]: {
      key: `${cx + 4},${cy + 2}`,
      slot1: { itemId: 'heart_berry', count: 1 },
      slot2: { itemId: 'mushroom', count: 1 },
      output: null,
      progress: 0.5,
    },
  };
  engine.setTile(cx - 2, cy + 2, TileType.TABLE_SAW);
  engine.setTile(cx - 3, cy + 2, TileType.ELECTRICAL_WIRE);
  engine.setTile(cx - 4, cy + 2, TileType.GENERATOR);

  engine.setTile(cx - 2, cy - 2, TileType.STONE_WALL);
  engine.setTile(cx - 2, cy - 1, TileType.STONE_FLOOR);
  engine.setTile(cx + 5, cy + 1, TileType.IRON_ORE);

  engine.setTile(cx - 1, cy + 4, TileType.TILLED_SOIL);
  engine.world.crops[`${cx - 1},${cy + 4}`] = {
    tx: cx - 1,
    ty: cy + 4,
    type: CropType.GLOW_TULIP,
    progress: 1,
    stage: 2,
  };

  engine.world.coreAwakened = true;
  engine.world.activatedStatues = { glurch: true, ghorm: false, malugaz: false };
  engine.world.cloakedMerchantUnlocked = true;
  engine.setTile(cx + 2, cy - 2, TileType.GLURCH_STATUE);
  engine.tileDamages.set(`${cx + 5},${cy + 1}`, {
    tx: cx + 5,
    ty: cy + 1,
    damage: 8,
    maxHp: 10,
    lastHit: 1,
  });

  // Mark surrounding visible tiles explored
  for (let ty = cy - 12; ty <= cy + 12; ty++) {
    for (let tx = cx - 16; tx <= cx + 16; tx++) {
      engine.setExplored(tx, ty, 1);
    }
  }
  // Leave a tile intentionally unexplored to assert fog drawing
  engine.setExplored(cx + 8, cy + 5, 0);

  // Entities: slime with hitFlash, Glurch in WINDUP, Ghorm with segments, Malugaz, bomb, drop, proj, particle, smoke, text
  const slime = createEnemyInstance('e-slime', EnemyType.SLIME, cx + 1.5, cy + 3.5);
  slime.hp = slime.maxHp * 0.5;
  slime.hitFlash = 0.1;

  const glurch = createEnemyInstance('e-glurch', EnemyType.BOSS_GLURCH, cx - 3.5, cy - 2.5);
  glurch.aiState = 'WINDUP';
  glurch.stateTimer = 0.15;
  glurch.enraged = true;

  const ghorm = createEnemyInstance('e-ghorm', EnemyType.BOSS_GHORM, cx + 5.5, cy + 4.5);
  ghorm.segmentHistory = [
    { x: cx + 6.5, y: cy + 4.5 },
    { x: cx + 7.5, y: cy + 4.5 },
  ];

  const malugaz = createEnemyInstance('e-malugaz', EnemyType.BOSS_MALUGAZ, cx - 5.5, cy + 3.5);
  malugaz.phase = 2;

  engine.enemies = [slime, glurch, ghorm, malugaz];
  engine.placedBombs = [
    { id: 'b1', x: cx + 2.5, y: cy + 3.5, fuse: 0.4, maxFuse: 2.0, radius: 3, damage: 30, miningPower: 3 },
  ];
  engine.drops = [
    { id: 'd1', itemId: 'copper_ore', count: 2, x: cx + 0.5, y: cy + 3.5, vx: 0, vy: 0, bobPhase: 0.5, pickupDelay: 0 },
  ];
  engine.projectiles = [
    { id: 'p1', fromPlayer: true, x: cx + 2.0, y: cy + 2.0, vx: 1, vy: 0, damage: 10, radius: 0.25, life: 1, color: '#38bdf8' },
  ];
  engine.particles = [
    { x: cx + 1.0, y: cy + 1.0, vx: 0, vy: 0, life: 0.3, maxLife: 0.5, size: 4, color: '#facc15' },
  ];
  engine.furnaceSmokeParticles = [
    { x: cx + 3.5, y: cy + 1.8, vx: 0, vy: -0.3, life: 0.4, maxLife: 0.8, size: 4, color: '#cbd5e1' },
  ];
  engine.floatingTexts = [
    { x: cx + 1.5, y: cy + 2.5, vy: -1, text: '-24', color: '#f87171', life: 0.5, maxLife: 0.8 },
  ];
}

async function main(): Promise<void> {
  try {
    await runTest('1. WorldRenderer単体描画とGameEngine.render()の描画命令列が完全一致する', () => {
      mockLocalStorage.clear();
      const engine = createEngine();
      engine.initNewWorld();
      populateRichScene(engine);

      // Warm up lazy sprite caches once so only actual render draw calls are recorded
      const warmupSink: RecordedOp[] = [];
      activeOffscreenSink = warmupSink;
      const warmupCanvas = createRecordingCanvas(960, 540, 'main', warmupSink);
      engine.render(warmupCanvas.ctx, 960, 540);
      engine.getWorldRenderer().dispose();

      const sinkA: RecordedOp[] = [];
      activeOffscreenSink = sinkA;
      const mainCanvasA = createRecordingCanvas(960, 540, 'main', sinkA);
      engine.render(mainCanvasA.ctx, 960, 540);

      const snapshot = engine.buildRenderWorldSnapshot(960, 540);
      assert(snapshot !== null, 'snapshot should not be null');

      const sinkB: RecordedOp[] = [];
      activeOffscreenSink = sinkB;
      const standaloneRenderer = new WorldRenderer();
      const mainCanvasB = createRecordingCanvas(960, 540, 'main', sinkB);
      standaloneRenderer.render(mainCanvasB.ctx, snapshot!);

      assertEqual(
        sinkA.length,
        sinkB.length,
        `identical operation count (mainA=${sinkA.filter((x) => x.target === 'main').length}, mainB=${sinkB.filter((x) => x.target === 'main').length}, lightA=${sinkA.filter((x) => x.target === 'light').length}, lightB=${sinkB.filter((x) => x.target === 'light').length})`
      );
      assertEqual(JSON.stringify(sinkA), JSON.stringify(sinkB), 'exact Canvas2D op-by-op parity');
    });

    await runTest('2. GameEngine.render()がWorldRendererへ委譲される', () => {
      mockLocalStorage.clear();
      const engine = createEngine();
      engine.initNewWorld();

      const renderer = engine.getWorldRenderer();
      const originalRender = renderer.render.bind(renderer);
      let delegatedCount = 0;
      let capturedSnapshot: RenderWorldSnapshot | null = null;
      renderer.render = (ctx, snapshot) => {
        delegatedCount++;
        capturedSnapshot = snapshot;
        originalRender(ctx, snapshot);
      };

      const sink: RecordedOp[] = [];
      activeOffscreenSink = sink;
      const mainCanvas = createRecordingCanvas(800, 600, 'main', sink);
      engine.render(mainCanvas.ctx, 800, 600);

      assertEqual(delegatedCount, 1, 'WorldRenderer.render invoked once');
      assert(capturedSnapshot !== null, 'snapshot forwarded to WorldRenderer');
      assertEqual(capturedSnapshot!.camera.tilePx, TILE_PX, 'snapshot preserves TILE_PX=32');
      assert(sink.length > 50, 'canvas received delegated draw calls');
    });

    await runTest('3. WorldRendererとRenderWorldSnapshotがGameEngineおよび書込・永続化系へ依存しない', () => {
      const worldRendererSrc = fs.readFileSync(
        path.resolve('/app/applet/src/game/renderer/WorldRenderer.ts'),
        'utf8'
      );
      const snapshotSrc = fs.readFileSync(
        path.resolve('/app/applet/src/game/renderer/RenderWorldSnapshot.ts'),
        'utf8'
      );
      const depthSortSrc = fs.readFileSync(
        path.resolve('/app/applet/src/game/renderer/DepthSort.ts'),
        'utf8'
      );

      const forbiddenModules = [
        /from\s+['"]\.\.\/engine['"]/,
        /from\s+['"]\.\.\/chunkStreaming['"]/,
        /from\s+['"]\.\.\/chunkTileAccess['"]/,
        /from\s+['"]\.\.\/storage['"]/,
        /from\s+['"]\.\.\/indexedDbSaveStore['"]/,
        /from\s+['"]\.\.\/worldGen['"]/,
      ];

      for (const pattern of forbiddenModules) {
        assert(!pattern.test(worldRendererSrc), `WorldRenderer must not match ${pattern}`);
        assert(!pattern.test(snapshotSrc), `RenderWorldSnapshot must not match ${pattern}`);
        assert(!pattern.test(depthSortSrc), `DepthSort must not match ${pattern}`);
      }
      assert(!/\bGameEngine\b/.test(worldRendererSrc), 'WorldRenderer must not reference GameEngine');
      assert(!/\bGameEngine\b/.test(snapshotSrc), 'RenderWorldSnapshot must not reference GameEngine');
      assert(!/\bGameEngine\b/.test(depthSortSrc), 'DepthSort must not reference GameEngine');
    });

    await runTest('4. 描画処理がゲーム状態(dirty/revision/LRU/座標/エンティティ)を変更しない', () => {
      mockLocalStorage.clear();
      const engine = createEngine();
      engine.initNewWorld();
      populateRichScene(engine);

      const cw = engine.getChunkWorld()!;
      const streaming = engine.getChunkStreamingManager()!;
      for (const chunk of cw.getAllChunks()) {
        cw.clearChunkDirty(chunk.cx, chunk.cy);
      }

      const dirtyBefore = cw.getAllChunks().filter((c) => c.dirty).map((c) => c.key);
      const revBefore = cw.getAllChunks().map((c) => [c.key, cw.getChunkRevision(c.cx, c.cy)]);
      const lruBefore = streaming.getLruOrderedChunks().map((m) => ({ ...m }));
      const playerBefore = { x: engine.player.x, y: engine.player.y, swingTimer: engine.player.swingTimer };
      const enemiesBefore = engine.enemies.map((e) => ({ id: e.id, x: e.x, y: e.y, hp: e.hp }));

      const sink: RecordedOp[] = [];
      activeOffscreenSink = sink;
      const canvas = createRecordingCanvas(1024, 640, 'main', sink);
      engine.render(canvas.ctx, 1024, 640);

      const dirtyAfter = cw.getAllChunks().filter((c) => c.dirty).map((c) => c.key);
      const revAfter = cw.getAllChunks().map((c) => [c.key, cw.getChunkRevision(c.cx, c.cy)]);
      const lruAfter = streaming.getLruOrderedChunks().map((m) => ({ ...m }));

      assertEqual(JSON.stringify(dirtyAfter), JSON.stringify(dirtyBefore), 'dirty flags unchanged');
      assertEqual(JSON.stringify(revAfter), JSON.stringify(revBefore), 'chunk revisions unchanged');
      assertEqual(
        lruAfter.map((m) => `${m.key}:${m.lastAccessSeq}`).join('|'),
        lruBefore.map((m) => `${m.key}:${m.lastAccessSeq}`).join('|'),
        'lastAccessSeq LRU access sequence unchanged'
      );
      assertEqual(engine.player.x, playerBefore.x, 'player.x unchanged');
      assertEqual(engine.player.y, playerBefore.y, 'player.y unchanged');
      assertEqual(engine.player.swingTimer, playerBefore.swingTimer, 'player.swingTimer unchanged');
      assertEqual(
        JSON.stringify(engine.enemies.map((e) => ({ id: e.id, x: e.x, y: e.y, hp: e.hp }))),
        JSON.stringify(enemiesBefore),
        'enemies unchanged'
      );
    });

    await runTest('5. 描画処理がチャンク生成を起こさない', () => {
      mockLocalStorage.clear();
      const engine = createEngine();
      engine.initNewWorld();

      const cw = engine.getChunkWorld()!;
      const streaming = engine.getChunkStreamingManager()!;
      const farTx = 1280;
      const farTy = -1280;
      engine.player.x = farTx + 0.5;
      engine.player.y = farTy + 0.5;
      engine.cameraX = engine.player.x;
      engine.cameraY = engine.player.y;

      const generatedBefore = streaming.getMetrics().totalGeneratedCount;
      const chunkCountBefore = cw.getLoadedChunkCount();

      const sink: RecordedOp[] = [];
      activeOffscreenSink = sink;
      const canvas = createRecordingCanvas(1280, 720, 'main', sink);
      engine.render(canvas.ctx, 1280, 720);

      assertEqual(streaming.getMetrics().totalGeneratedCount, generatedBefore, 'totalGeneratedCount unchanged');
      assertEqual(cw.getLoadedChunkCount(), chunkCountBefore, 'chunk count unchanged after render over ungenerated region');
    });

    await runTest('6. 未生成チャンクが通常地形として描画されない(fog描画のみ)', () => {
      mockLocalStorage.clear();
      const engine = createEngine();
      engine.initNewWorld();

      // Move camera/player far outside generated chunks (e.g. +2000 tiles)
      engine.player.x = 2000.5;
      engine.player.y = 2000.5;
      engine.cameraX = 2000.5;
      engine.cameraY = 2000.5;

      const sink: RecordedOp[] = [];
      activeOffscreenSink = sink;
      const canvas = createRecordingCanvas(640, 480, 'main', sink);
      engine.render(canvas.ctx, 640, 480);

      // Only player sprite + lightmap composite should invoke drawImage; ZERO 32x32 terrain tile sprites drawn
      const terrainTileDraws = sink.filter(
        (op) =>
          op.target === 'main' &&
          op.op === 'drawImage' &&
          op.args?.[0] !== 'light' &&
          op.args?.[3] === TILE_PX &&
          op.args?.[4] === TILE_PX
      );
      assertEqual(terrainTileDraws.length, 0, 'no terrain tiles drawn for ungenerated chunks');

      const fogFills = sink.filter(
        (op) =>
          op.target === 'main' &&
          op.op === 'fillRect' &&
          op.fillStyle === '#06070b' &&
          op.args?.[2] === TILE_PX &&
          op.args?.[3] === TILE_PX
      );
      assert(fogFills.length > 0, 'ungenerated tiles covered with #06070b fog');
    });

    await runTest('7. カメラ・ズーム・可視範囲(7タイル光パディング含む)が維持される', () => {
      mockLocalStorage.clear();
      const engine = createEngine();
      engine.initNewWorld();
      engine.cameraX = 12.25;
      engine.cameraY = -8.75;

      const snapSmall = engine.buildRenderWorldSnapshot(800, 600)!;
      const snapLarge = engine.buildRenderWorldSnapshot(1920, 1080)!;

      assertEqual(snapSmall.camera.zoom, engine.getCameraScale(800, 600), 'zoom matches 800x600 scale');
      assertEqual(snapLarge.camera.zoom, engine.getCameraScale(1920, 1080), 'zoom matches 1920x1080 scale');
      assert(
        snapLarge.camera.visibleTileRange.endTx - snapLarge.camera.visibleTileRange.startTx >
          snapSmall.camera.visibleTileRange.endTx - snapSmall.camera.visibleTileRange.startTx,
        'wider viewport covers more horizontal tiles'
      );
      assertEqual(
        snapSmall.camera.lightTileRange.startTx,
        snapSmall.camera.visibleTileRange.startTx - 7,
        'lightTileRange has 7-tile padding left'
      );
      assertEqual(
        snapSmall.camera.lightTileRange.endTy,
        snapSmall.camera.visibleTileRange.endTy + 7,
        'lightTileRange has 7-tile padding bottom'
      );
    });

    await runTest('8. ライティング・南壁影・Fog of Warが維持される', () => {
      mockLocalStorage.clear();
      const engine = createEngine();
      engine.initNewWorld();
      populateRichScene(engine);

      const sink: RecordedOp[] = [];
      activeOffscreenSink = sink;
      const canvas = createRecordingCanvas(960, 540, 'main', sink);
      engine.render(canvas.ctx, 960, 540);

      const ambientDarkFill = sink.find(
        (op) => op.target === 'light' && op.op === 'fillRect' && op.fillStyle === 'rgb(20, 22, 38)'
      );
      assert(Boolean(ambientDarkFill), 'lightCanvas fills subterranean ambient darkness');

      const lightRadialGrad = sink.find(
        (op) => op.target === 'light' && op.op === 'createRadialGradient'
      );
      assert(Boolean(lightRadialGrad), 'lightCanvas draws radial light gradients');

      const multiplyComposite = sink.find(
        (op) =>
          op.target === 'main' &&
          op.op === 'drawImage' &&
          op.args?.[0] === 'light' &&
          op.compositeOp === 'multiply'
      );
      assert(Boolean(multiplyComposite), 'main ctx composites lightCanvas with multiply');

      const bloomComposite = sink.find(
        (op) =>
          op.target === 'main' &&
          op.op === 'fill' &&
          op.compositeOp === 'lighter'
      );
      assert(Boolean(bloomComposite), 'main ctx renders additive bloom halos with lighter');

      const southShadow = sink.find(
        (op) =>
          op.target === 'main' &&
          op.op === 'fillRect' &&
          op.fillStyle === 'rgba(8, 6, 12, 0.36)' &&
          op.args?.[2] === TILE_PX &&
          op.args?.[3] === 7
      );
      assert(Boolean(southShadow), '2.5D south wall drop shadow rendered');

      const fogRect = sink.find(
        (op) =>
          op.target === 'main' &&
          op.op === 'fillRect' &&
          op.fillStyle === '#06070b' &&
          op.args?.[2] === TILE_PX &&
          op.args?.[3] === TILE_PX
      );
      assert(Boolean(fogRect), 'unexplored fog rect rendered');
    });

    await runTest('9. プレイヤー・敵・ボス・設備・商人・エフェクトが描画される', () => {
      mockLocalStorage.clear();
      const engine = createEngine();
      engine.initNewWorld();
      populateRichScene(engine);

      const sink: RecordedOp[] = [];
      activeOffscreenSink = sink;
      const canvas = createRecordingCanvas(960, 540, 'main', sink);
      engine.render(canvas.ctx, 960, 540);

      const hasFloatingDamageText = sink.some(
        (op) => op.target === 'main' && op.op === 'fillText' && op.args?.[0] === '-24'
      );
      const hasBeardedMerchantLabel = sink.some(
        (op) => op.target === 'main' && op.op === 'fillText' && op.args?.[0] === 'ヒゲ商人 [E]'
      );
      const hasCloakedMerchantLabel = sink.some(
        (op) => op.target === 'main' && op.op === 'fillText' && op.args?.[0] === '覆面の商人 [E]'
      );
      const hasHitFlashFilter = sink.some(
        (op) => op.target === 'main' && op.op === 'drawImage' && String(op.filter).includes('brightness(')
      );
      const hasBossWindupOrShrineArc = sink.some(
        (op) => op.target === 'main' && op.op === 'stroke' && op.strokeStyle === 'rgba(103, 232, 249, 0.55)'
      );
      const hasTableSawIndicator = sink.some(
        (op) =>
          op.target === 'main' &&
          op.op === 'fillRect' &&
          op.fillStyle === '#22d3ee' &&
          op.args?.[2] === 4 &&
          op.args?.[3] === 4
      );
      const hasMiningCrackStroke = sink.some(
        (op) => op.target === 'main' && op.op === 'stroke' && op.strokeStyle === 'rgba(15, 23, 42, 0.85)'
      );
      const hasHoverPreviewStroke = sink.some(
        (op) => op.target === 'main' && op.op === 'strokeRect' && op.strokeStyle === 'rgba(250, 204, 21, 0.65)'
      );

      assert(hasFloatingDamageText, 'floating damage text rendered');
      assert(hasBeardedMerchantLabel, 'bearded merchant rendered');
      assert(hasCloakedMerchantLabel, 'cloaked merchant rendered');
      assert(hasHitFlashFilter, 'enemy/boss hitFlash filter applied');
      assert(hasBossWindupOrShrineArc, 'Core Shrine awakened aura rendered');
      assert(hasTableSawIndicator, 'powered TABLE_SAW cyan indicator rendered');
      assert(hasMiningCrackStroke, 'mining damage cracks rendered');
      assert(hasHoverPreviewStroke, 'hover tool action grid preview rendered');
    });

    await runTest('10. ミニマップ・ワールドマップが独立して正常に動作する', () => {
      mockLocalStorage.clear();
      const engine = createEngine();
      engine.initNewWorld();

      const minimapSink: RecordedOp[] = [];
      activeOffscreenSink = minimapSink;
      const minimapCanvas = createRecordingCanvas(160, 160, 'main', minimapSink);
      engine.renderMinimap(minimapCanvas.canvas as unknown as HTMLCanvasElement);
      assert(
        minimapSink.some((op) => op.op === 'drawImage' || op.op === 'fillRect'),
        'renderMinimap rendered normally'
      );

      const mapSink: RecordedOp[] = [];
      activeOffscreenSink = mapSink;
      const worldMapCanvas = createRecordingCanvas(600, 420, 'main', mapSink);
      engine.renderWorldMap(worldMapCanvas.canvas as unknown as HTMLCanvasElement, 0, 0, 1);
      assert(
        mapSink.some((op) => op.op === 'fillRect' || op.op === 'drawImage'),
        'renderWorldMap rendered normally'
      );
    });

    await runTest('11. LRUアンロード後に古いChunkRenderCache参照を使わず通知フックが呼ばれる', async () => {
      clearInMemoryV2FallbackStore();
      memoryStorage.clear();
      setCustomV2StoreDriver(null);
      const v3Driver = createMemoryV3StoreDriver();
      setCustomV3StoreDriver(v3Driver);

      const engine = createEngine();
      engine.initNewWorld();
      engine.setDynamicWorldBoundsEnabled(true);
      assertEqual(await engine.saveNowAsync(), true, 'baseline v3 save succeeds');

      const cw = engine.getChunkWorld()!;
      const streaming = engine.getChunkStreamingManager()!;
      const targetCx = 18;
      const targetCy = 18;
      cw.createChunk(targetCx, targetCy);
      streaming.touchChunkAccess(targetCx, targetCy);

      const snap = engine.buildRenderWorldSnapshot(640, 480)!;
      const cacheRef = snap.chunkCache;
      assert(cacheRef.getChunk(targetCx, targetCy) !== null, 'chunk initially accessible in cache');

      const renderer = engine.getWorldRenderer();
      const invalidated: Array<[number, number]> = [];
      const origInvalidate = renderer.onChunkInvalidated.bind(renderer);
      renderer.onChunkInvalidated = (cx, cy) => {
        invalidated.push([cx, cy]);
        origInvalidate(cx, cy);
      };

      let disposedCount = 0;
      const origDispose = renderer.dispose.bind(renderer);
      renderer.dispose = () => {
        disposedCount++;
        origDispose();
      };

      // Move streaming far away so (18,18) becomes UNLOAD_CANDIDATE and allow GC / unload
      engine.updateChunkStreaming(1280, 720, 0);
      const unloadRes = await engine.unloadChunkSafelyAsync(targetCx, targetCy);
      assertEqual(unloadRes.unloaded, true, 'far chunk unloaded cleanly');
      assertEqual(cacheRef.getChunk(targetCx, targetCy), null, 'stale ChunkRenderCache does not return unloaded chunk');
      assert(
        invalidated.some(([cx, cy]) => cx === targetCx && cy === targetCy),
        'worldRenderer.onChunkInvalidated notified on chunk invalidation/unload'
      );

      engine.invalidateAllRenderCaches();
      assertEqual(disposedCount, 1, 'worldRenderer.dispose invoked on invalidateAllRenderCaches');
    });
  } finally {
    setCustomV2StoreDriver(null);
    setCustomV3StoreDriver(null);
    clearInMemoryV2FallbackStore();
  }

  console.log(`\nSummary: ${passed} passed, ${failed} failed`);
  if (failed > 0) {
    process.exitCode = 1;
  }
}

void main();
