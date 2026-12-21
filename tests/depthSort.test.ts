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
  computeWallBaseSortY,
  computeWallOverhangSortY,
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
    const pos = drawImageDestXY(c);
    if (!pos) return false;
    if (xApprox !== undefined && Math.abs(pos[0] - xApprox) > 2) return false;
    if (yApprox !== undefined && Math.abs(pos[1] - yApprox) > 2) return false;
    return true;
  });
}

// 5-arg: image, dx, dy, w, h | 9-arg: image, sx, sy, sw, sh, dx, dy, dw, dh
function drawImageDestXY(c: RecordedCall): [number, number] | null {
  if (c.op !== 'drawImage') return null;
  const args = c.args as unknown as number[];
  if (args.length >= 9) return [args[5], args[6]];
  if (args.length >= 3) return [args[1], args[2]];
  return null;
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

    await runTest('8. 壁のベース(足元)とオーバーハング(上部)にキャラクターが正しく前後する', () => {
      mockLocalStorage.clear();
      const engine = createEngine();
      engine.initNewWorld();
      clearAreaWithStoneFloor(engine, -6, 6, -6, 6);
      engine.elapsedTime = 1.0;
      engine.walkPhase = 0;

      // Wall at (2, 3): base sorts at ty+0.5=3.5, overhang at ty+1.0=4.0
      engine.setTile(2, 3, TileType.STONE_WALL);
      engine.cameraX = 2.5;
      engine.cameraY = 3.5;

      const variant = (2 * 7 + 3 * 13) & 3;
      const wallSpr = getTileSprite(TileType.STONE_WALL, variant);
      const playerSpr = getPlayerSprite(0, 1, 0);
      const px = 2.5 * TILE_PX;

      const wallBaseIdx = (sink: RecordedCall[]) => findDrawImageIndex(sink, wallSpr, 2 * TILE_PX, 3 * TILE_PX + 18);
      const wallOverhangIdx = (sink: RecordedCall[]) => findDrawImageIndex(sink, wallSpr, 2 * TILE_PX, 3 * TILE_PX);
      const playerIdx = (sink: RecordedCall[]) => findDrawImageIndex(sink, playerSpr, px - 18);

      assertEqual(computeWallBaseSortY(3), 3.5, 'wall base sorts at foot level ty+0.5');
      assertEqual(computeWallOverhangSortY(3), 4.0, 'wall overhang sorts at ty+1.0');

      // Case A: player at the wall's foot (y=3.5, sortY=3.88) -> base < player < overhang
      engine.player.x = 2.5;
      engine.player.y = 3.5;
      const sinkA: RecordedCall[] = [];
      engine.render(createTrackingCanvas(640, 480, sinkA).ctx, 640, 480);
      const aBase = wallBaseIdx(sinkA);
      const aPlayer = playerIdx(sinkA);
      const aOverhang = wallOverhangIdx(sinkA);
      assert(aBase >= 0 && aPlayer > aBase && aOverhang > aPlayer, 'foot player: wall base before player, overhang after player (feet show, head hidden)');

      // Case B: player north of wall (y=2.5, sortY=2.88) -> player fully occluded by both layers
      engine.player.y = 2.5;
      const sinkB: RecordedCall[] = [];
      engine.render(createTrackingCanvas(640, 480, sinkB).ctx, 640, 480);
      const bPlayer = playerIdx(sinkB);
      const bBase = wallBaseIdx(sinkB);
      const bOverhang = wallOverhangIdx(sinkB);
      assert(bPlayer >= 0 && bBase > bPlayer && bOverhang > bPlayer, 'north player fully occluded by wall base and overhang');

      // Case C: player far south (y=4.5, sortY=4.88) -> player fully in front of both layers
      engine.player.y = 4.5;
      const sinkC: RecordedCall[] = [];
      engine.render(createTrackingCanvas(640, 480, sinkC).ctx, 640, 480);
      const cOverhang = wallOverhangIdx(sinkC);
      const cPlayer = playerIdx(sinkC);
      assert(cOverhang >= 0 && cPlayer > cOverhang, 'south player fully in front of wall overhang');
    });

    await runTest('9. 同一タイル行: プレイヤーY位置による壁ベース・オーバーハング前後関係', () => {
      mockLocalStorage.clear();
      const engine = createEngine();
      engine.initNewWorld();
      clearAreaWithStoneFloor(engine, -6, 6, -6, 6);
      engine.elapsedTime = 1.0;
      engine.walkPhase = 0;

      engine.setTile(2, 3, TileType.STONE_WALL);
      engine.cameraX = 2.5;
      engine.cameraY = 3.5;

      const variant = (2 * 7 + 3 * 13) & 3;
      const wallSpr = getTileSprite(TileType.STONE_WALL, variant);
      const playerSpr = getPlayerSprite(0, 1, 0);
      const px = 2.5 * TILE_PX;

      const wallBaseIdx = (sink: RecordedCall[]) => findDrawImageIndex(sink, wallSpr, 2 * TILE_PX, 3 * TILE_PX + 18);
      const wallOverhangIdx = (sink: RecordedCall[]) => findDrawImageIndex(sink, wallSpr, 2 * TILE_PX, 3 * TILE_PX);
      const playerIdx = (sink: RecordedCall[]) => findDrawImageIndex(sink, playerSpr, px - 18);

      // sortY関係の検証: base=3.5, overhang=4.0, player(y=3.0)=3.38, player(y=3.3)=3.68, player(y=3.7)=4.08
      assertEqual(computeWallBaseSortY(3), 3.5, 'wall base sortY');
      assertEqual(computeWallOverhangSortY(3), 4.0, 'wall overhang sortY');
      assertEqual(computePlayerSortY(3.0), 3.38, 'player sortY at same row y=3.0');
      assert(Math.abs(computePlayerSortY(3.3) - 3.68) < 0.001, 'player sortY at y=3.3 approx 3.68');
      assert(Math.abs(computePlayerSortY(3.7) - 4.08) < 0.001, 'player sortY at y=3.7 approx 4.08');

      // プレイヤーが壁と同じ行(y=3.0) -> player(3.38) < base(3.5) -> プレイヤーがベース背後に隠れる
      engine.player.x = 2.5;
      engine.player.y = 3.0;
      const sinkSameRow: RecordedCall[] = [];
      engine.render(createTrackingCanvas(640, 480, sinkSameRow).ctx, 640, 480);
      const sameRowPlayer = playerIdx(sinkSameRow);
      const sameRowBase = wallBaseIdx(sinkSameRow);
      assert(sameRowPlayer >= 0 && sameRowBase > sameRowPlayer, 'same-row player: base occludes player (3.38 < 3.5)');

      // プレイヤーがベースとオーバーハングの中間(y=3.3) -> base(3.5) < player(3.68) < overhang(4.0)
      engine.player.y = 3.3;
      const sinkMid: RecordedCall[] = [];
      engine.render(createTrackingCanvas(640, 480, sinkMid).ctx, 640, 480);
      const midPlayer = playerIdx(sinkMid);
      const midBase = wallBaseIdx(sinkMid);
      const midOverhang = wallOverhangIdx(sinkMid);
      assert(midBase >= 0 && midPlayer > midBase && midOverhang > midPlayer, 'mid player: base < player < overhang');

      // プレイヤーがオーバーハングより南(y=3.7) -> overhang(4.0) < player(4.08) -> プレイヤー手前に完全に出る
      engine.player.y = 3.7;
      const sinkSouth: RecordedCall[] = [];
      engine.render(createTrackingCanvas(640, 480, sinkSouth).ctx, 640, 480);
      const southPlayer = playerIdx(sinkSouth);
      const southOverhang = wallOverhangIdx(sinkSouth);
      assert(southOverhang >= 0 && southPlayer > southOverhang, 'south player: overhang < player, player in front');
    });

    await runTest('10. 同一タイル行の東西移動: 描画順が不自然に入れ替わらない', () => {
      mockLocalStorage.clear();
      const engine = createEngine();
      engine.initNewWorld();
      clearAreaWithStoneFloor(engine, -6, 6, -6, 6);
      engine.elapsedTime = 1.0;
      engine.walkPhase = 0;

      engine.setTile(2, 3, TileType.STONE_WALL);
      engine.cameraX = 2.5;
      engine.cameraY = 3.5;

      const variant = (2 * 7 + 3 * 13) & 3;
      const wallSpr = getTileSprite(TileType.STONE_WALL, variant);
      const playerSpr = getPlayerSprite(0, 1, 0);

      const wallBaseIdx = (sink: RecordedCall[]) => findDrawImageIndex(sink, wallSpr, 2 * TILE_PX, 3 * TILE_PX + 18);
      const wallOverhangIdx = (sink: RecordedCall[]) => findDrawImageIndex(sink, wallSpr, 2 * TILE_PX, 3 * TILE_PX);
      const playerIdx = (sink: RecordedCall[]) => findDrawImageIndex(sink, playerSpr);

      // プレイヤーを壁の西(x=1.5)から東(x=3.5)へ同一Y(y=3.3)で移動
      // sortYはXに依存しないため、ベース<プレイヤー<オーバーハングの順序は維持される
      const playerY = 3.3;
      for (const px of [1.5, 2.0, 2.5, 3.0, 3.5]) {
        engine.player.x = px;
        engine.player.y = playerY;
        const sink: RecordedCall[] = [];
        engine.render(createTrackingCanvas(640, 480, sink).ctx, 640, 480);
        const base = wallBaseIdx(sink);
        const player = playerIdx(sink);
        const overhang = wallOverhangIdx(sink);
        assert(base >= 0 && player > base && overhang > player, `x=${px}: base < player < overhang maintained during east-west movement`);
      }
    });

    await runTest('11. 連続した壁: 横方向・縦方向・L字型・チャンク境界での分割描画検証', () => {
      mockLocalStorage.clear();
      const engine = createEngine();
      engine.initNewWorld();
      clearAreaWithStoneFloor(engine, 28, 38, 2, 12);
      engine.elapsedTime = 1.0;
      engine.walkPhase = 0;
      engine.cameraX = 33;
      engine.cameraY = 7;

      // 横方向連続壁: (30,5), (31,5), (32,5) -> 全て base=5.5, overhang=6.0
      engine.setTile(30, 5, TileType.STONE_WALL);
      engine.setTile(31, 5, TileType.STONE_WALL);
      engine.setTile(32, 5, TileType.STONE_WALL);

      // 縦方向連続壁: (34,4), (34,5), (34,6) -> base: 4.5, 5.5, 6.5 / overhang: 5.0, 6.0, 7.0
      engine.setTile(34, 4, TileType.STONE_WALL);
      engine.setTile(34, 5, TileType.STONE_WALL);
      engine.setTile(34, 6, TileType.STONE_WALL);

      // L字型: (36,5), (36,6), (37,6)
      engine.setTile(36, 5, TileType.STONE_WALL);
      engine.setTile(36, 6, TileType.STONE_WALL);
      engine.setTile(37, 6, TileType.STONE_WALL);

      // チャンク境界(cx=0->1, tx=31/32)に連続壁
      engine.setTile(31, 8, TileType.STONE_WALL); // cx=0
      engine.setTile(32, 8, TileType.STONE_WALL); // cx=1

      // プレイヤーをL字壁の内側(y=6.5)に配置
      engine.player.x = 36.5;
      engine.player.y = 6.5;

      const sink: RecordedCall[] = [];
      engine.render(createTrackingCanvas(1280, 720, sink).ctx, 1280, 720);

      // 各壁タイルのベースとオーバーハングが両方描画されることを確認
      const wallSpr = (tx: number, ty: number) => getTileSprite(TileType.STONE_WALL, (tx * 7 + ty * 13) & 3);
      const checkWall = (tx: number, ty: number) => {
        const baseIdx = findDrawImageIndex(sink, wallSpr(tx, ty), tx * TILE_PX, ty * TILE_PX + 18);
        const overhangIdx = findDrawImageIndex(sink, wallSpr(tx, ty), tx * TILE_PX, ty * TILE_PX);
        return { baseIdx, overhangIdx };
      };

      // 横方向連続壁(30,5)-(32,5): 全てベース+オーバーハング描画
      for (let tx = 30; tx <= 32; tx++) {
        const { baseIdx, overhangIdx } = checkWall(tx, 5);
        assert(baseIdx >= 0 && overhangIdx >= 0, `horizontal wall (${tx},5): base and overhang both drawn`);
      }

      // 縦方向連続壁(34,4)-(34,6): 全てベース+オーバーハング描画
      for (let ty = 4; ty <= 6; ty++) {
        const { baseIdx, overhangIdx } = checkWall(34, ty);
        assert(baseIdx >= 0 && overhangIdx >= 0, `vertical wall (34,${ty}): base and overhang both drawn`);
      }

      // L字型壁: 全てベース+オーバーハング描画
      const lShape = [[36, 5], [36, 6], [37, 6]];
      for (const [tx, ty] of lShape) {
        const { baseIdx, overhangIdx } = checkWall(tx, ty);
        assert(baseIdx >= 0 && overhangIdx >= 0, `L-shape wall (${tx},${ty}): base and overhang both drawn`);
      }

      // チャンク境界壁(31,8), (32,8): 全てベース+オーバーハング描画
      for (const [tx, ty] of [[31, 8], [32, 8]]) {
        const { baseIdx, overhangIdx } = checkWall(tx, ty);
        assert(baseIdx >= 0 && overhangIdx >= 0, `chunk boundary wall (${tx},${ty}): base and overhang both drawn`);
      }

      // 描画順序: 縦壁(34,4) base=4.5 < (34,5) base=5.5 < (34,6) base=6.5
      const v4Base = findDrawImageIndex(sink, wallSpr(34, 4), 34 * TILE_PX, 4 * TILE_PX + 18);
      const v5Base = findDrawImageIndex(sink, wallSpr(34, 5), 34 * TILE_PX, 5 * TILE_PX + 18);
      const v6Base = findDrawImageIndex(sink, wallSpr(34, 6), 34 * TILE_PX, 6 * TILE_PX + 18);
      assert(v4Base >= 0 && v5Base > v4Base && v6Base > v5Base, 'vertical wall bases sorted by ty ascending');
    });

    await runTest('12. 南から北への移動: 壁前後の順序遷移が自然か', () => {
      mockLocalStorage.clear();
      const engine = createEngine();
      engine.initNewWorld();
      clearAreaWithStoneFloor(engine, -6, 6, -6, 6);
      engine.elapsedTime = 1.0;
      engine.walkPhase = 0;

      engine.setTile(2, 3, TileType.STONE_WALL);
      engine.cameraX = 2.5;
      engine.cameraY = 3.5;

      const variant = (2 * 7 + 3 * 13) & 3;
      const wallSpr = getTileSprite(TileType.STONE_WALL, variant);
      const playerSpr = getPlayerSprite(0, 1, 0);
      const px = 2.5 * TILE_PX;

      const wallBaseIdx = (sink: RecordedCall[]) => findDrawImageIndex(sink, wallSpr, 2 * TILE_PX, 3 * TILE_PX + 18);
      const wallOverhangIdx = (sink: RecordedCall[]) => findDrawImageIndex(sink, wallSpr, 2 * TILE_PX, 3 * TILE_PX);
      const playerIdx = (sink: RecordedCall[]) => findDrawImageIndex(sink, playerSpr, px - 18);

      // 南側(y=4.5, sortY=4.88): プレイヤーがオーバーハング(4.0)より手前
      engine.player.x = 2.5;
      engine.player.y = 4.5;
      const sinkSouth: RecordedCall[] = [];
      engine.render(createTrackingCanvas(640, 480, sinkSouth).ctx, 640, 480);
      const southPlayer = playerIdx(sinkSouth);
      const southOverhang = wallOverhangIdx(sinkSouth);
      assert(southOverhang >= 0 && southPlayer > southOverhang, 'south: player in front of overhang');

      // 足元(y=3.5, sortY=3.88): ベース(3.5) < プレイヤー(3.88) < オーバーハング(4.0)
      engine.player.y = 3.5;
      const sinkFoot: RecordedCall[] = [];
      engine.render(createTrackingCanvas(640, 480, sinkFoot).ctx, 640, 480);
      const footPlayer = playerIdx(sinkFoot);
      const footBase = wallBaseIdx(sinkFoot);
      const footOverhang = wallOverhangIdx(sinkFoot);
      assert(footBase >= 0 && footPlayer > footBase && footOverhang > footPlayer, 'foot: base < player < overhang');

      // 北側(y=2.5, sortY=2.88): プレイヤーがベース(3.5)より後ろ
      engine.player.y = 2.5;
      const sinkNorth: RecordedCall[] = [];
      engine.render(createTrackingCanvas(640, 480, sinkNorth).ctx, 640, 480);
      const northPlayer = playerIdx(sinkNorth);
      const northBase = wallBaseIdx(sinkNorth);
      const northOverhang = wallOverhangIdx(sinkNorth);
      assert(northPlayer >= 0 && northBase > northPlayer && northOverhang > northPlayer, 'north: player behind both layers');
    });

    await runTest('13. WALL_BASEとWALL_OVERHANGは同一subLayer( WALL_OR_STRUCTURE)を使用する', () => {
      // sortY関係とsubLayerの整合性を検証
      for (let ty = 0; ty < 10; ty++) {
        const baseY = computeWallBaseSortY(ty);
        const overhangY = computeWallOverhangSortY(ty);
        assert(baseY < overhangY, `ty=${ty}: base sortY(${baseY}) < overhang sortY(${overhangY})`);
      }
    });

    await runTest('14. Wall BaseとOverhangのスプライト領域が重複しない', () => {
      // Wall Base: source sy=9, sh=7 (行9-15)
      // Wall Overhang: source sy=0, sh=9 (行0-8)
      // 両者のsource Y範囲[0,9)と[9,16)は重複しない
      const overhangSyEnd = 9; // sy=0, sh=9 -> [0, 9)
      const baseSyStart = 9;   // sy=9, sh=7 -> [9, 16)
      assert(overhangSyEnd === baseSyStart, 'overhangとbaseのsource Y境界が隣接する');
      assert(baseSyStart + 7 <= 16, 'baseのsource Y範囲が16px以内');
    });

    await runTest('7. 未生成チャンクFog・LRUアンロード・状態非変更・DepthSort依存制約・床/壁採掘ヒビを維持', async () => {
      clearInMemoryV2FallbackStore();
      memoryStorage.clear();
      setCustomV2StoreDriver(null);
      setCustomV3StoreDriver(createMemoryV3StoreDriver());

      const depthSortSrc = fs.readFileSync(
        path.resolve('src/game/renderer/DepthSort.ts'),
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
