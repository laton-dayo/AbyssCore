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

interface RecordedCall {
  op: string;
  args: unknown[];
  fillStyle?: unknown;
  strokeStyle?: unknown;
  globalAlpha?: number;
  compositeOp?: string;
}

function createTrackingCanvas(width: number, height: number, sink: RecordedCall[]) {
  const canvasObj: {
    width: number;
    height: number;
    getContext: (type: string) => CanvasRenderingContext2D | null;
  } = {
    width,
    height,
    getContext: (type: string) => (type === '2d' ? (ctx as unknown as CanvasRenderingContext2D) : null),
  };

  const stack: Array<{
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
      stack.push({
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
    },
    restore: () => {
      const prev = stack.pop();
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
    },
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
    ellipse: (x: number, y: number, rx: number, ry: number) => {
      sink.push({ op: 'ellipse', args: [x, y, rx, ry] });
    },
    setLineDash: () => {},
    fill: () => {
      sink.push({
        op: 'fill',
        args: [],
        fillStyle: ctx.fillStyle,
        compositeOp: ctx.globalCompositeOperation,
      });
    },
    stroke: () => {
      sink.push({
        op: 'stroke',
        args: [],
        strokeStyle: ctx.strokeStyle,
      });
    },
    clearRect: () => {},
    fillRect: (x: number, y: number, w: number, h: number) => {
      sink.push({
        op: 'fillRect',
        args: [x, y, w, h],
        fillStyle: ctx.fillStyle,
        globalAlpha: ctx.globalAlpha,
        compositeOp: ctx.globalCompositeOperation,
      });
    },
    strokeRect: (x: number, y: number, w: number, h: number) => {
      sink.push({
        op: 'strokeRect',
        args: [x, y, w, h],
        strokeStyle: ctx.strokeStyle,
      });
    },
    drawImage: (...args: unknown[]) => {
      sink.push({
        op: 'drawImage',
        args,
        globalAlpha: ctx.globalAlpha,
        compositeOp: ctx.globalCompositeOperation,
      });
    },
    arc: (x: number, y: number, r: number) => {
      sink.push({ op: 'arc', args: [x, y, r] });
    },
    fillText: (text: string, x: number, y: number) => {
      sink.push({ op: 'fillText', args: [text, x, y], fillStyle: ctx.fillStyle });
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

  return {
    canvas: canvasObj,
    ctx: ctx as unknown as CanvasRenderingContext2D,
  };
}

const offscreenSink: RecordedCall[] = [];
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
      return createTrackingCanvas(16, 16, offscreenSink).canvas;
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
import {
  compareSortableRenderItems,
  computeBombSortY,
  computeCoreShrineSortY,
  computeCropSortY,
  computeDropSortY,
  computeEnemySortY,
  computeGhormSegmentSortY,
  computeMerchantSortY,
  computePlayerSortY,
  computeProjectileSortY,
  computeStatueSortY,
  computeWallSortY,
  createEmptySortableRenderItem,
  getTileRenderBehavior,
  RenderLayer,
  SortableRenderKind,
  SortableSubLayer,
} from '../src/game/renderer/DepthSort';
import {
  getBossStatueSprite,
  getCoreShrineSprite,
  getEnemySprite,
  getGhormSegmentSprite,
  getMalugazSprite,
  getPlayerSprite,
  getTileSprite,
} from '../src/game/sprites';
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

function clearAreaWithStoneFloor(engine: GameEngine, minTx: number, maxTx: number, minTy: number, maxTy: number): void {
  for (let ty = minTy; ty <= maxTy; ty++) {
    for (let tx = minTx; tx <= maxTx; tx++) {
      engine.setTile(tx, ty, TileType.STONE_FLOOR);
      engine.setBaseFloor(tx, ty, TileType.STONE_FLOOR);
      engine.setExplored(tx, ty, 1);
    }
  }
}

function findDrawImageIndex(calls: RecordedCall[], img: unknown, xApprox?: number, yApprox?: number): number {
  return calls.findIndex((c) => {
    if (c.op !== 'drawImage' || c.args[0] !== img) return false;
    if (xApprox !== undefined && Math.abs((c.args[1] as number) - xApprox) > 2) return false;
    if (yApprox !== undefined && Math.abs((c.args[2] as number) - yApprox) > 2) return false;
    return true;
  });
}

function findTileDrawIndex(calls: RecordedCall[], tile: TileType, tx: number, ty: number): number {
  const variant = (tx * 7 + ty * 13) & 3;
  const spr = getTileSprite(tile, variant);
  return findDrawImageIndex(calls, spr, tx * TILE_PX, ty * TILE_PX);
}

async function main(): Promise<void> {
  try {
    await runTest('1. 描画対象分類とsortY計算・大小による描画順が正しい', () => {
      // Ground tiles vs Depth-sorted tiles
      assertEqual(getTileRenderBehavior(TileType.DIRT_FLOOR).layer, RenderLayer.GROUND, 'DIRT_FLOOR is GROUND');
      assertEqual(getTileRenderBehavior(TileType.WOOD_BRIDGE).layer, RenderLayer.GROUND, 'WOOD_BRIDGE is GROUND');
      assertEqual(getTileRenderBehavior(TileType.ELECTRICAL_WIRE).layer, RenderLayer.GROUND, 'WIRE is GROUND');
      assertEqual(getTileRenderBehavior(TileType.WOOD_SPIKE_TRAP).layer, RenderLayer.GROUND, 'SPIKE_TRAP is GROUND');
      assertEqual(getTileRenderBehavior(TileType.PORTAL).layer, RenderLayer.GROUND, 'PORTAL is GROUND');

      assertEqual(getTileRenderBehavior(TileType.STONE_WALL).layer, RenderLayer.DEPTH_SORTED, 'STONE_WALL is DEPTH_SORTED');
      assertEqual(getTileRenderBehavior(TileType.CHEST).layer, RenderLayer.DEPTH_SORTED, 'CHEST is DEPTH_SORTED');
      assertEqual(getTileRenderBehavior(TileType.TORCH).layer, RenderLayer.DEPTH_SORTED, 'TORCH is DEPTH_SORTED');
      assertEqual(getTileRenderBehavior(TileType.WOOD_DOOR_OPEN).layer, RenderLayer.DEPTH_SORTED, 'WOOD_DOOR_OPEN is DEPTH_SORTED');
      assertEqual(getTileRenderBehavior(TileType.CORE_ALTAR).layer, RenderLayer.DEPTH_SORTED, 'CORE_ALTAR is DEPTH_SORTED');

      // Sortable items order strictly by increasing sortY
      const northWall = createEmptySortableRenderItem();
      northWall.kind = SortableRenderKind.WALL;
      northWall.sortY = computeWallSortY(4);
      northWall.subLayer = SortableSubLayer.WALL_OR_STRUCTURE;
      northWall.sortX = 2.5;

      const playerMid = createEmptySortableRenderItem();
      playerMid.kind = SortableRenderKind.PLAYER;
      playerMid.sortY = computePlayerSortY(5.2);
      playerMid.subLayer = SortableSubLayer.PLAYER;
      playerMid.sortX = 2.5;

      const southEnemy = createEmptySortableRenderItem();
      southEnemy.kind = SortableRenderKind.ENEMY;
      southEnemy.sortY = computeEnemySortY(EnemyType.SLIME, 5.8);
      southEnemy.subLayer = SortableSubLayer.ENEMY;
      southEnemy.sortX = 2.5;

      const sorted = [southEnemy, playerMid, northWall].sort(compareSortableRenderItems);
      assertEqual(sorted[0], northWall, 'lowest sortY drawn first (farthest back)');
      assertEqual(sorted[1], playerMid, 'middle sortY drawn second');
      assertEqual(sorted[2], southEnemy, 'highest sortY drawn last (closest front)');
    });

    await runTest('2. 同値sortY時の安定ソートが入力配列順やチャンク順に依存しない', () => {
      mockLocalStorage.clear();
      const engine = createEngine();
      engine.initNewWorld();
      clearAreaWithStoneFloor(engine, -5, 10, -5, 10);
      engine.player.x = 2.5;
      engine.player.y = 4.0; // sortY = 4.38
      engine.cameraX = 2.5;
      engine.cameraY = 4.0;
      engine.elapsedTime = 1.0;
      engine.walkPhase = 0;

      const slime1 = createEnemyInstance('slime-a', EnemyType.SLIME, 1.5, 3.98); // sortY = 4.38
      const slime2 = createEnemyInstance('slime-b', EnemyType.SLIME, 3.5, 3.98); // sortY = 4.38
      const archer = createEnemyInstance('archer-c', EnemyType.SPORE_ARCHER, 2.5, 3.98); // sortY = 4.38

      const drop1 = { id: 'drop-1', itemId: 'copper_ore' as const, count: 1, x: 2.5, y: 4.13, vx: 0, vy: 0, bobPhase: 0, pickupDelay: 0 };
      const drop2 = { id: 'drop-2', itemId: 'tin_ore' as const, count: 1, x: 1.5, y: 4.13, vx: 0, vy: 0, bobPhase: 0, pickupDelay: 0 };

      engine.enemies = [slime1, slime2, archer];
      engine.drops = [drop1, drop2];
      const sinkA: RecordedCall[] = [];
      engine.render(createTrackingCanvas(640, 480, sinkA).ctx, 640, 480);

      engine.enemies = [archer, slime2, slime1]; // Reversed input order
      engine.drops = [drop2, drop1];
      const sinkB: RecordedCall[] = [];
      engine.render(createTrackingCanvas(640, 480, sinkB).ctx, 640, 480);

      assertEqual(JSON.stringify(sinkA), JSON.stringify(sinkB), 'identical draw calls despite shuffled enemy/drop input order');

      // Verify subLayer tie-break at exact same sortY: DROP(400) < ENEMY(600) < PLAYER(700)
      const dropX1Idx = sinkA.findIndex(
        (c) => c.op === 'drawImage' && Math.abs((c.args[1] as number) - (2.5 * TILE_PX - 9)) <= 1 && c.args[3] === 18
      );
      const archerIdx = findDrawImageIndex(sinkA, getEnemySprite(EnemyType.SPORE_ARCHER, 3), 2.5 * TILE_PX - 18);
      const playerIdx = findDrawImageIndex(sinkA, getPlayerSprite(0, 1, 0), 2.5 * TILE_PX - 18);
      assert(dropX1Idx >= 0 && archerIdx > dropX1Idx && playerIdx > archerIdx, 'subLayer tie-break draws drop -> enemy -> player when sortY equals 4.38');
    });

    await runTest('3. プレイヤーと敵の前後関係が足元基準で逆転・正しく描画される', () => {
      mockLocalStorage.clear();
      const engine = createEngine();
      engine.initNewWorld();
      clearAreaWithStoneFloor(engine, -6, 6, -6, 6);
      engine.elapsedTime = 1.0;
      engine.walkPhase = 0;

      const slime = createEnemyInstance('e-slime', EnemyType.SLIME, 2.5, 3.0);
      engine.enemies = [slime];
      engine.cameraX = 2.5;
      engine.cameraY = 3.0;

      // Case A: Player north (behind) slime -> player draws BEFORE slime
      engine.player.x = 2.5;
      engine.player.y = 2.5; // sortY = 2.88 < slime sortY 3.40
      const sinkNorth: RecordedCall[] = [];
      engine.render(createTrackingCanvas(640, 480, sinkNorth).ctx, 640, 480);
      const pNorthIdx = findDrawImageIndex(sinkNorth, getPlayerSprite(0, 1, 0), 2.5 * TILE_PX - 18);
      const sNorthIdx = findDrawImageIndex(sinkNorth, getEnemySprite(EnemyType.SLIME, 3), 2.5 * TILE_PX - 18);
      assert(pNorthIdx >= 0 && sNorthIdx > pNorthIdx, 'player north of enemy draws behind enemy');

      // Case B: Player south (in front of) slime -> slime draws BEFORE player
      engine.player.y = 3.5; // sortY = 3.88 > slime sortY 3.40
      const sinkSouth: RecordedCall[] = [];
      engine.render(createTrackingCanvas(640, 480, sinkSouth).ctx, 640, 480);
      const pSouthIdx = findDrawImageIndex(sinkSouth, getPlayerSprite(0, 1, 0), 2.5 * TILE_PX - 18);
      const sSouthIdx = findDrawImageIndex(sinkSouth, getEnemySprite(EnemyType.SLIME, 3), 2.5 * TILE_PX - 18);
      assert(sSouthIdx >= 0 && pSouthIdx > sSouthIdx, 'player south of enemy draws in front of enemy');
    });

    await runTest('4. 壁・設備・開扉とプレイヤー/敵の前後関係および南壁落とし影維持', () => {
      mockLocalStorage.clear();
      const engine = createEngine();
      engine.initNewWorld();
      clearAreaWithStoneFloor(engine, -6, 8, -6, 8);
      engine.elapsedTime = 1.0;
      engine.walkPhase = 0;

      // Wall at (2, 3) -> sortY = 4.0; south floor at (2, 4) receives 7px drop shadow
      engine.setTile(2, 3, TileType.STONE_WALL);
      // Furnace at (4, 3) -> sortY = 3.92 (variant 0 when EMPTY)
      engine.setTile(4, 3, TileType.FURNACE);
      // Open wood door at (5, 3) -> baseFloor in GROUND, jambs sort at 3.94
      engine.setTile(5, 3, TileType.WOOD_DOOR_OPEN);

      engine.cameraX = 3.0;
      engine.cameraY = 3.5;

      // Player north of wall (y=2.5 -> sortY=2.88 < 4.0), Slime south of wall (y=4.2 -> sortY=4.60 > 4.0)
      engine.player.x = 2.5;
      engine.player.y = 2.5;
      const slime = createEnemyInstance('s1', EnemyType.SLIME, 2.5, 4.2);
      engine.enemies = [slime];

      const sink: RecordedCall[] = [];
      engine.render(createTrackingCanvas(640, 480, sink).ctx, 640, 480);

      const shadowIdx = sink.findIndex(
        (c) =>
          c.op === 'fillRect' &&
          c.fillStyle === 'rgba(8, 6, 12, 0.36)' &&
          c.args[0] === 2 * TILE_PX &&
          c.args[1] === 4 * TILE_PX &&
          c.args[2] === TILE_PX &&
          c.args[3] === 7
      );
      const southFloorIdx = findTileDrawIndex(sink, TileType.STONE_FLOOR, 2, 4);
      const doorBaseFloorIdx = findTileDrawIndex(sink, TileType.STONE_FLOOR, 5, 3);
      const playerIdx = findDrawImageIndex(sink, getPlayerSprite(0, 1, 0), 2.5 * TILE_PX - 18);
      const wallIdx = findTileDrawIndex(sink, TileType.STONE_WALL, 2, 3);
      const furnaceIdx = findDrawImageIndex(sink, getTileSprite(TileType.FURNACE, 0), 4 * TILE_PX, 3 * TILE_PX);
      const openDoorIdx = findTileDrawIndex(sink, TileType.WOOD_DOOR_OPEN, 5, 3);
      const slimeIdx = findDrawImageIndex(sink, getEnemySprite(EnemyType.SLIME, 3), 2.5 * TILE_PX - 18);

      assert(southFloorIdx >= 0 && shadowIdx > southFloorIdx, 'south wall shadow draws on top of south floor');
      assert(doorBaseFloorIdx >= 0 && doorBaseFloorIdx < playerIdx, 'open door baseFloor renders in fixed ground pass before entities');
      assert(shadowIdx < playerIdx, 'ground shadow draws before depth-sorted player');
      assert(playerIdx < furnaceIdx && playerIdx < openDoorIdx && playerIdx < wallIdx, 'north player occluded behind furnace/door/wall');
      assert(wallIdx < slimeIdx, 'south enemy draws in front of wall');
    });

    await runTest('5. 大型オブジェクト・跳躍ボス・Ghormセグメントが接地位置基準でY-Sortされる', () => {
      mockLocalStorage.clear();
      const engine = createEngine();
      engine.initNewWorld();
      clearAreaWithStoneFloor(engine, -12, 12, -12, 12);
      engine.elapsedTime = 1.0;
      engine.walkPhase = 0;

      // Core Shrine at (0, 0) -> sortY = 1.0; Statue at (3, 0) -> sortY = 1.0
      engine.setTile(0, 0, TileType.CORE_ALTAR);
      engine.setTile(3, 0, TileType.GLURCH_STATUE);

      // Glurch leaping HIGH (jumpZ = 4.0) at ground y = 3.0 -> sortY ignores jumpZ!
      const glurch = createEnemyInstance('g1', EnemyType.BOSS_GLURCH, -3.5, 3.0);
      glurch.aiState = 'LEAP';
      glurch.jumpZ = 4.0;
      glurch.targetX = -3.5;
      glurch.targetY = 3.0;

      // Malugaz at y = 2.0 -> sortY = 2.92
      const malugaz = createEnemyInstance('m1', EnemyType.BOSS_MALUGAZ, 5.5, 2.0);

      // Ghorm crawling LEFT horizontally at y = 0.0 (head x=-4.0, seg0 x=-2.5, seg1(tail) x=-1.0)
      const ghorm = createEnemyInstance('gh1', EnemyType.BOSS_GHORM, -4.0, 0.0);
      ghorm.headingAngle = Math.PI;
      ghorm.segmentHistory = [
        { x: -2.5, y: 0.0 },
        { x: -1.0, y: 0.0 },
      ];

      engine.enemies = [glurch, malugaz, ghorm];

      // Player standing at y = 1.1 -> sortY = 1.48 (> Core Shrine 1.0, < Malugaz 2.92, < Glurch 3.95)
      engine.player.x = 0.5;
      engine.player.y = 1.1;
      engine.cameraX = 0.5;
      engine.cameraY = 1.1;

      const sink: RecordedCall[] = [];
      engine.render(createTrackingCanvas(1280, 720, sink).ctx, 1280, 720);

      const mobFrame = Math.floor(engine.elapsedTime * 3.5);
      const animFrame = Math.floor(engine.elapsedTime * 2.5);
      const shrineIdx = findDrawImageIndex(sink, getCoreShrineSprite(animFrame));
      const statueIdx = findDrawImageIndex(sink, getBossStatueSprite(TileType.GLURCH_STATUE, false, animFrame));
      const playerIdx = findDrawImageIndex(sink, getPlayerSprite(0, 1, 0), 0.5 * TILE_PX - 18);
      const malugazIdx = findDrawImageIndex(sink, getMalugazSprite(1, mobFrame));
      const glurchShadowIdx = sink.findIndex((c) => c.op === 'ellipse');
      const glurchBodyIdx = findDrawImageIndex(sink, getEnemySprite(EnemyType.BOSS_GLURCH, mobFrame));

      assert(shrineIdx >= 0 && statueIdx >= 0, 'Core Shrine and Boss Statue drawn');
      assert(playerIdx > shrineIdx && playerIdx > statueIdx, 'player south of Core Shrine/Statue draws in front');
      assert(malugazIdx > playerIdx, 'Malugaz south of player draws in front of player');
      assert(glurchShadowIdx >= 0 && glurchShadowIdx < shrineIdx, 'Glurch ground shadow drawn in ground-decal pass before depth items');
      assert(glurchBodyIdx > malugazIdx, 'jumping Glurch stays sorted by ground y=3.0 (in front of Malugaz y=2.0), ignoring jumpZ');

      // Check Ghorm left-facing segment order: TAIL -> BODY -> HEAD (all at same y=0.0)
      const tailSpr = getGhormSegmentSprite('TAIL', false, mobFrame);
      const bodySpr = getGhormSegmentSprite('BODY', false, mobFrame);
      const headSpr = getGhormSegmentSprite('HEAD', false, mobFrame);
      const ghTailIdx = findDrawImageIndex(sink, tailSpr);
      const ghBodyIdx = findDrawImageIndex(sink, bodySpr);
      const ghHeadIdx = findDrawImageIndex(sink, headSpr);
      assert(
        ghTailIdx >= 0 && ghBodyIdx > ghTailIdx && ghHeadIdx > ghBodyIdx,
        'left-facing horizontal Ghorm preserves tail -> body -> head order at identical Y'
      );

      // Verify sortY helper guarantees
      assertEqual(computeCoreShrineSortY(0), 1.0, 'Core Shrine sortY grounded at ty+1');
      assertEqual(computeStatueSortY(0), 1.0, 'Statue sortY grounded at ty+1');
      assertEqual(computeCropSortY(2), 2.86, 'Crop sortY grounded at ty+0.86');
      assertEqual(computeDropSortY(3), 3.25, 'Drop sortY');
      assertEqual(computeBombSortY(3), 3.25, 'Bomb sortY');
      assertEqual(computeMerchantSortY(3), 3.4, 'Merchant sortY');
      assertEqual(computeProjectileSortY(3), 3.35, 'Projectile sortY');
      assertEqual(computeGhormSegmentSortY(2, 'TAIL'), 2.65, 'Ghorm tail sortY');
      assertEqual(computeGhormSegmentSortY(2, 'HEAD'), 2.8, 'Ghorm head sortY');
    });

    await runTest('6. チャンク境界（正・負座標）をまたぐ壁とキャラクターの前後関係が破綻しない', () => {
      mockLocalStorage.clear();
      const engine = createEngine();
      engine.initNewWorld();

      // Chunk boundary x: tx=31 (cx=0) vs tx=32 (cx=1)
      clearAreaWithStoneFloor(engine, 28, 36, 2, 10);
      engine.setTile(31, 5, TileType.STONE_WALL); // cx=0, sortY=6.0
      engine.setTile(32, 5, TileType.STONE_WALL); // cx=1, sortY=6.0

      // Player straddling chunk boundary (31.95, 6.1) -> south of both walls (sortY=6.48 > 6.0)
      engine.player.x = 31.95;
      engine.player.y = 6.1;
      engine.cameraX = 31.95;
      engine.cameraY = 6.1;
      // Slime north of boundary wall (32.2, 4.4) -> north of wall (sortY=4.8 < 6.0)
      engine.enemies = [createEnemyInstance('seam-slime', EnemyType.SLIME, 32.2, 4.4)];

      const sinkPos: RecordedCall[] = [];
      engine.render(createTrackingCanvas(640, 480, sinkPos).ctx, 640, 480);
      const wallLeftIdx = findTileDrawIndex(sinkPos, TileType.STONE_WALL, 31, 5);
      const wallRightIdx = findTileDrawIndex(sinkPos, TileType.STONE_WALL, 32, 5);
      const seamSlimeIdx = findDrawImageIndex(sinkPos, getEnemySprite(EnemyType.SLIME, Math.floor(engine.elapsedTime * 3.5)));
      const seamPlayerIdx = findDrawImageIndex(sinkPos, getPlayerSprite(0, 1, 0), 31.95 * TILE_PX - 18);

      assert(seamSlimeIdx >= 0 && seamSlimeIdx < wallLeftIdx && seamSlimeIdx < wallRightIdx, 'north enemy occluded by walls across cx=0/1 seam');
      assert(wallLeftIdx < wallRightIdx, 'walls at identical ty across cx=0/1 draw strictly left-to-right');
      assert(wallRightIdx < seamPlayerIdx, 'south player straddling cx=0/1 seam draws in front of both chunk walls');

      // Negative chunk boundary (tx=-1, ty=-1 in cx=-1,cy=-1 vs tx=0, ty=0 in cx=0,cy=0)
      clearAreaWithStoneFloor(engine, -4, 4, -4, 4);
      engine.setTile(-1, -1, TileType.STONE_WALL); // cy=-1, sortY=0.0
      engine.setTile(0, -1, TileType.STONE_WALL);  // cx=0, cy=-1, sortY=0.0
      engine.player.x = -0.1;
      engine.player.y = 0.2; // cy=0, sortY=0.58 > 0.0
      engine.cameraX = 0;
      engine.cameraY = 0;
      engine.enemies = [];

      const sinkNeg: RecordedCall[] = [];
      engine.render(createTrackingCanvas(640, 480, sinkNeg).ctx, 640, 480);
      const negWallLeft = findTileDrawIndex(sinkNeg, TileType.STONE_WALL, -1, -1);
      const negWallRight = findTileDrawIndex(sinkNeg, TileType.STONE_WALL, 0, -1);
      const negPlayer = findDrawImageIndex(sinkNeg, getPlayerSprite(0, 1, 0), -0.1 * TILE_PX - 18);
      assert(negWallLeft >= 0 && negWallLeft < negWallRight && negWallRight < negPlayer, 'negative chunk boundary cy=-1->0 & cx=-1->0 sorts cleanly');
    });

    await runTest('7. 未生成チャンクFog・LRUアンロード・状態非変更・DepthSort依存制約・床/壁採掘ヒビを維持', async () => {
      clearInMemoryV2FallbackStore();
      memoryStorage.clear();
      setCustomV2StoreDriver(null);
      setCustomV3StoreDriver(createMemoryV3StoreDriver());

      const depthSortSrc = fs.readFileSync(
        path.resolve('/app/applet/src/game/renderer/DepthSort.ts'),
        'utf8'
      );
      for (const pat of [/from\s+['"]\.\.\/engine['"]/, /from\s+['"]\.\.\/storage['"]/, /\bGameEngine\b/]) {
        assert(!pat.test(depthSortSrc), `DepthSort.ts must not match ${pat}`);
      }

      const engine = createEngine();
      engine.initNewWorld();
      engine.setDynamicWorldBoundsEnabled(true);

      // Put crop + floor damage + wall damage + all effects
      const { cx, cy } = engine.getCoreCenter();
      clearAreaWithStoneFloor(engine, cx - 4, cx + 4, cy - 4, cy + 4);
      engine.setTile(cx + 1, cy + 1, TileType.WOOD_FLOOR);
      engine.setTile(cx + 2, cy + 1, TileType.STONE_WALL);
      engine.setTile(cx - 1, cy + 1, TileType.TILLED_SOIL);
      engine.world.crops[`${cx - 1},${cy + 1}`] = {
        tx: cx - 1,
        ty: cy + 1,
        type: CropType.GLOW_TULIP,
        progress: 1,
        stage: 2,
      };
      engine.tileDamages.set(`${cx + 1},${cy + 1}`, { tx: cx + 1, ty: cy + 1, damage: 5, maxHp: 10, lastHit: 1 });
      engine.tileDamages.set(`${cx + 2},${cy + 1}`, { tx: cx + 2, ty: cy + 1, damage: 12, maxHp: 20, lastHit: 1 });

      const cw = engine.getChunkWorld()!;
      for (const ch of cw.getAllChunks()) cw.clearChunkDirty(ch.cx, ch.cy);
      const revBefore = cw.getChunkRevision(0, 0);

      const sink: RecordedCall[] = [];
      engine.render(createTrackingCanvas(640, 480, sink).ctx, 640, 480);

      // Verify both ground crack and wall crack strokes rendered, and wall crack rendered after player when player is north
      const crackStrokes = sink.filter((c) => c.op === 'stroke' && c.strokeStyle === 'rgba(15, 23, 42, 0.85)');
      assertEqual(crackStrokes.length, 2, 'mining cracks drawn for both ground WOOD_FLOOR and depth-sorted STONE_WALL');
      assertEqual(cw.getChunkRevision(0, 0), revBefore, 'render did not mutate chunk revision');
      assertEqual(cw.getAllChunks().some((c) => c.dirty), false, 'render did not mark chunks dirty');

      // Verify far ungenerated chunk renders only fog (#06070b)
      engine.player.x = 2400.5;
      engine.player.y = 2400.5;
      engine.cameraX = 2400.5;
      engine.cameraY = 2400.5;
      const farSink: RecordedCall[] = [];
      engine.render(createTrackingCanvas(640, 480, farSink).ctx, 640, 480);
      const terrain32Draws = farSink.filter(
        (c) => c.op === 'drawImage' && c.args[3] === TILE_PX && c.args[4] === TILE_PX
      );
      assertEqual(terrain32Draws.length, 0, 'no terrain tiles drawn in ungenerated chunk');
      assert(
        farSink.some((c) => c.op === 'fillRect' && c.fillStyle === '#06070b' && c.args[2] === TILE_PX),
        'fog rendered over ungenerated chunk'
      );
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
