import { getDishRarityBorderColor } from './cooking';
import { ITEMS } from './items';
import { CookedDishData, CropType, EnemyType, InventorySlot, ItemId, TileType } from './types';

function createCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  return [c, ctx];
}

function px(ctx: CanvasRenderingContext2D, x: number, y: number, color: string, w = 1, h = 1) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

function seededNoise(x: number, y: number, seed: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

function drawSpeckled(
  ctx: CanvasRenderingContext2D,
  base: string,
  shades: string[],
  seed: number,
  density = 0.25
) {
  px(ctx, 0, 0, base, 16, 16);
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const r = seededNoise(x, y, seed);
      if (r < density) {
        const idx = Math.floor(seededNoise(x, y, seed + 19) * shades.length);
        px(ctx, x, y, shades[idx]);
      }
    }
  }
}

/**
 * Places `count` items deterministically inside the 16x16 canvas using seeded
 * noise, calling `fn(ctx, x, y, seed, i)` for each. Positions are stable per
 * (seed, variant) so the same world coordinate always draws the same sprite.
 */
function scatter(
  ctx: CanvasRenderingContext2D,
  seed: number,
  count: number,
  fn: (ctx: CanvasRenderingContext2D, x: number, y: number, seed: number, i: number) => void
) {
  for (let i = 0; i < count; i++) {
    const x = Math.floor(seededNoise(i * 17 + 1, seed * 3 + 2, seed + i) * 15);
    const y = Math.floor(seededNoise(seed + 5, i * 13 + 1, seed + i + 100) * 15);
    fn(ctx, x, y, seed, i);
  }
}

/**
 * Draws a small irregular blotch (filled rect) of `color` at (x, y).
 * Sized 1-3px so it reads as a clump of dirt/stone rather than a grid line.
 */
function drawBlotch(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  color: string,
  seed: number,
  i: number
) {
  const w = 1 + (seededNoise(x * 3 + i, y * 5 + i, seed) < 0.5 ? 1 : 2);
  const h = 1 + (seededNoise(x * 7 + i, y * 2 + i, seed + 50) < 0.5 ? 1 : 2);
  px(ctx, x, y, color, w, h);
}

/**
 * Draws a single-pixel stone/pebble of `color` at (x, y).
 */
function drawPebble(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  color: string
) {
  px(ctx, x, y, color, 1, 1);
}

/**
 * Draws a tiny crack (1-2 px line) of `color` starting at (x, y).
 * `dir` is 'h' for horizontal or 'v' for vertical.
 */
function drawCrack(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  dir: 'h' | 'v',
  color: string
) {
  const len = 1 + (seededNoise(x + y, x - y, 77) < 0.5 ? 1 : 0);
  if (dir === 'h') px(ctx, x, y, color, len, 1);
  else px(ctx, x, y, color, 1, len);
}

/**
 * Draws a small irregular grass tuft (2-3 green pixels) at (x, y).
 * Positions are clamped to the 16x16 canvas so it never bleeds out of bounds.
 */
function drawGrassTuft(ctx: CanvasRenderingContext2D, x: number, y: number, seed: number) {
  const greens = ['#4a7c59', '#2d5924', '#63a64b', '#3a5a3c'];
  const g = greens[Math.floor(seededNoise(x + y, seed, seed) * greens.length)];
  px(ctx, Math.min(15, Math.max(0, x)), Math.min(15, Math.max(0, y)), g, 1, 1);
  if (seededNoise(x + 1, y, seed + 10) < 0.6) {
    px(ctx, Math.min(15, Math.max(0, x + 1)), Math.min(15, Math.max(0, y)), g, 1, 1);
  }
  if (seededNoise(x, y + 1, seed + 20) < 0.6) {
    px(ctx, Math.min(15, Math.max(0, x)), Math.min(15, Math.max(0, y + 1)), g, 1, 1);
  }
  if (seededNoise(x + 1, y + 1, seed + 30) < 0.4) {
    px(ctx, Math.min(15, Math.max(0, x + 1)), Math.min(15, Math.max(0, y + 1)), g, 1, 1);
  }
}

/**
 * Core Keeper style 2.5D wall:
 * - Darker top plateau cap (upper 9px) with crisp rim bevel so walls contrast against warm floors
 * - Deep horizontal lip crease at y=9
 * - Tall vertical cliff face (y=10..15) with earthy strata & bottom grounding shadow
 */
function drawWallBlock(
  ctx: CanvasRenderingContext2D,
  topCap: string,
  rimHighlight: string,
  faceColor: string,
  darkCrease: string,
  specks: string[],
  seed: number
) {
  px(ctx, 0, 0, topCap, 16, 9);
  px(ctx, 0, 0, rimHighlight, 16, 1);
  px(ctx, 0, 8, rimHighlight, 16, 1);
  px(ctx, 0, 9, darkCrease, 16, 1);
  px(ctx, 0, 10, faceColor, 16, 5);
  px(ctx, 0, 15, darkCrease, 16, 1);

  for (let y = 1; y < 15; y++) {
    if (y === 9) continue;
    for (let x = 0; x < 16; x++) {
      const r = seededNoise(x, y, seed);
      if (r < 0.24) {
        const col = specks[Math.floor(seededNoise(x, y, seed + 5) * specks.length)];
        px(ctx, x, y, col);
      }
    }
  }
}

/**
 * Draws a crisp 1px dark pixel outline around all opaque pixels of a canvas
 * (excluding translucent shadows) so sprites match Core Keeper's high-contrast pixel silhouette.
 */
function applyPixelOutline(canvas: HTMLCanvasElement, outlineColor = '#120d14') {
  const ctx = canvas.getContext('2d')!;
  const w = canvas.width;
  const h = canvas.height;
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  const isSolid = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return false;
    return d[(y * w + x) * 4 + 3] >= 200;
  };

  const toOutline: Array<[number, number]> = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (d[(y * w + x) * 4 + 3] === 0) {
        if (isSolid(x - 1, y) || isSolid(x + 1, y) || isSolid(x, y - 1) || isSolid(x, y + 1)) {
          toOutline.push([x, y]);
        }
      }
    }
  }

  ctx.fillStyle = outlineColor;
  for (const [x, y] of toOutline) {
    ctx.fillRect(x, y, 1, 1);
  }
}

function drawWorkbench(
  ctx: CanvasRenderingContext2D,
  leg: string,
  top: string,
  trim: string,
  accentA: string,
  accentB: string
) {
  px(ctx, 1, 4, leg, 14, 10);
  px(ctx, 2, 2, top, 12, 6);
  px(ctx, 3, 3, trim, 10, 4);
  px(ctx, 2, 8, '#1e1b18', 2, 6);
  px(ctx, 12, 8, '#1e1b18', 2, 6);
  px(ctx, 4, 4, accentA, 4, 2);
  px(ctx, 10, 4, accentB, 2, 2);
}

function drawAnvil(ctx: CanvasRenderingContext2D, body: string, top: string, base: string) {
  px(ctx, 3, 4, body, 10, 3);
  px(ctx, 2, 5, top, 3, 2);
  px(ctx, 5, 7, body, 6, 4);
  px(ctx, 3, 11, base, 10, 3);
}

function drawSimpleFloor(ctx: CanvasRenderingContext2D, base: string, line: string, hi: string) {
  px(ctx, 0, 0, base, 16, 16);
  px(ctx, 0, 0, line, 16, 1);
  px(ctx, 0, 8, line, 16, 1);
  px(ctx, 8, 0, line, 1, 8);
  px(ctx, 0, 8, line, 1, 8);
  px(ctx, 2, 2, hi, 4, 2);
  px(ctx, 10, 10, hi, 4, 2);
}

function drawBridge(ctx: CanvasRenderingContext2D, rail: string, plank: string, hi: string) {
  px(ctx, 0, 0, rail, 16, 16);
  px(ctx, 0, 0, '#0f172a', 16, 2);
  px(ctx, 0, 14, '#0f172a', 16, 2);
  for (let x = 0; x < 16; x += 4) {
    px(ctx, x, 2, plank, 3, 12);
    px(ctx, x, 3, hi, 2, 10);
    px(ctx, x + 3, 2, rail, 1, 12);
  }
}

function drawDoor(ctx: CanvasRenderingContext2D, frame: string, panel: string, knob: string, open: boolean) {
  if (open) {
    px(ctx, 1, 2, frame, 3, 13);
    px(ctx, 2, 3, panel, 2, 11);
    px(ctx, 12, 2, frame, 3, 13);
    px(ctx, 12, 3, panel, 2, 11);
  } else {
    px(ctx, 1, 2, frame, 14, 13);
    px(ctx, 2, 3, panel, 12, 11);
    px(ctx, 4, 4, frame, 3, 9);
    px(ctx, 9, 4, frame, 3, 9);
    px(ctx, 11, 8, knob, 2, 2);
  }
}

function drawCritterIcon(ctx: CanvasRenderingContext2D, body: string, hi: string, leg: string) {
  px(ctx, 5, 5, body, 6, 7);
  px(ctx, 6, 4, hi, 4, 2);
  px(ctx, 3, 6, leg, 2, 2);
  px(ctx, 11, 6, leg, 2, 2);
  px(ctx, 3, 9, leg, 2, 2);
  px(ctx, 11, 9, leg, 2, 2);
  px(ctx, 6, 6, '#0f172a', 1, 1);
  px(ctx, 9, 6, '#0f172a', 1, 1);
}

function drawDishIcon(ctx: CanvasRenderingContext2D, bowl: string, food: string, garnish: string) {
  px(ctx, 3, 8, bowl, 10, 4);
  px(ctx, 4, 5, food, 8, 4);
  px(ctx, 6, 4, garnish, 4, 2);
}

function drawKeyIcon(ctx: CanvasRenderingContext2D, main: string, hi: string) {
  px(ctx, 3, 5, main, 5, 6);
  px(ctx, 4, 6, '#0f172a', 3, 4);
  px(ctx, 8, 7, main, 6, 2);
  px(ctx, 11, 9, hi, 2, 2);
  px(ctx, 13, 9, hi, 1, 3);
  px(ctx, 4, 5, hi, 2, 1);
}

function drawBrushIcon(ctx: CanvasRenderingContext2D, paint: string) {
  for (let i = 0; i < 6; i++) px(ctx, 3 + i, 12 - i, '#78350f', 2, 2);
  px(ctx, 8, 5, '#cbd5e1', 3, 3);
  px(ctx, 10, 2, paint, 4, 4);
}

function drawPotionBottle(ctx: CanvasRenderingContext2D, cork: string, liquid: string, hi: string) {
  px(ctx, 6, 2, cork, 4, 3);
  px(ctx, 4, 5, liquid, 8, 8);
  px(ctx, 6, 7, hi, 2, 3);
}

const tileCache = new Map<string, HTMLCanvasElement>();
const autoTileCache = new Map<string, HTMLCanvasElement>();

/**
 * Auto-tile variant of getTileSprite for DIRT_FLOOR and STONE_FLOOR.
 * neighborMask bits now mark the sides to decorate: 0=left, 1=right, 2=up, 3=down.
 * The renderer passes only the confirmed outer-boundary sides (neighbor is a
 * different/absent floor type). mask === 0 means no boundary decoration
 * (floor interior or fully enclosed tile), which keeps the base texture
 * intact and avoids the grid pattern that appeared when every interior tile
 * was decorated on all four sides.
 * Keeps the existing 16x16 resolution and 4-variant deterministic generation.
 */
export function getAutoTileSprite(tile: TileType, variant: number, neighborMask: number): HTMLCanvasElement {
  const key = `${tile}_${variant}_${neighborMask}`;
  const existing = autoTileCache.get(key);
  if (existing) return existing;

  const base = getTileSprite(tile, variant);
  const [c, ctx] = createCanvas(16, 16);
  ctx.drawImage(base, 0, 0);

  if (tile === TileType.DIRT_FLOOR || tile === TileType.STONE_FLOOR) {
    const edgeColor = tile === TileType.DIRT_FLOOR ? '#3d2818' : '#161b22';
    const highlightColor = tile === TileType.DIRT_FLOOR ? '#a67c52' : '#545f73';

    const leftEdge = !!(neighborMask & 1);
    const rightEdge = !!(neighborMask & 2);
    const upEdge = !!(neighborMask & 4);
    const downEdge = !!(neighborMask & 8);

    // Decorate only the outer-boundary sides where a same-type neighbor does NOT exist.
    // Interior tiles (no boundary sides) keep the plain base texture.
    if (leftEdge) {
      px(ctx, 0, 5, edgeColor, 1, 2);
      px(ctx, 0, 8, highlightColor, 1, 2);
    }
    if (rightEdge) {
      px(ctx, 15, 5, edgeColor, 1, 2);
      px(ctx, 15, 8, highlightColor, 1, 2);
    }
    if (upEdge) {
      px(ctx, 5, 0, edgeColor, 2, 1);
      px(ctx, 8, 0, highlightColor, 2, 1);
    }
    if (downEdge) {
      px(ctx, 5, 15, edgeColor, 2, 1);
      px(ctx, 8, 15, highlightColor, 2, 1);
    }
  }

  autoTileCache.set(key, c);
  return c;
}

const itemIconUrls = new Map<ItemId, string>();
const dishIconCanvases = new Map<string, HTMLCanvasElement>();
const dishIconUrls = new Map<string, string>();
const enemyCache = new Map<string, HTMLCanvasElement>();

export function getTileSprite(tile: TileType, variant = 0): HTMLCanvasElement {
  const isFurnaceTile =
    tile === TileType.FURNACE ||
    tile === TileType.SMELTER ||
    tile === TileType.FURY_FORGE ||
    tile === TileType.GLASS_SMELTER ||
    tile === TileType.COOKING_POT ||
    tile === TileType.FLOOR_FIRE;
  const v = isFurnaceTile
    ? tile === TileType.FLOOR_FIRE
      ? ((variant % 4) + 4) % 4
      : variant <= 0
        ? 0
        : variant === 5
          ? 5
          : 1 + ((variant - 1) % 4)
    : ((variant % 4) + 4) % 4;
  const key = `${tile}_${v}`;
  const existing = tileCache.get(key);
  if (existing) return existing;

  const [c, ctx] = createCanvas(16, 16);

  switch (tile) {
    case TileType.DIRT_FLOOR: {
      const dSeed = 1 + v * 7;
      // Core Keeper dirt cave: warm tan earth as the main subject, with only subtle
      // dirt clumps and rare stones. Low noise so a wide expanse reads as natural
      // soil rather than gravel or mold.
      drawSpeckled(ctx, '#c8a870', ['#b89460', '#a88450', '#987442', '#d8c8b0'], dSeed, 0.18);
      scatter(ctx, dSeed, 2, (c, x, y) => drawBlotch(c, x, y, '#8c6a40', dSeed, 0));
      scatter(ctx, dSeed + 10, 1, (c, x, y) => drawBlotch(c, x, y, '#7a5830', dSeed, 1));
      // Pebbles are minimal: 0-1 per tile, only in some variants, earth-tone colored
      if (seededNoise(dSeed + 500, dSeed + 600, dSeed) < 0.35) {
        scatter(ctx, dSeed + 100, 1, (c, x, y) => drawPebble(c, x, y, '#d8c8b0'));
      }
      // Grass tufts are rare in dirt caves — ~25% chance of a single tuft per tile
      if (seededNoise(dSeed + 510, dSeed + 610, dSeed) < 0.25) {
        scatter(ctx, dSeed + 200, 1, (c, x, y) => drawGrassTuft(c, x, y, dSeed));
      }
      // At most one subtle crack total per tile
      if (seededNoise(dSeed + 520, dSeed + 620, dSeed) < 0.40) {
        scatter(ctx, dSeed + 300, 1, (c, x, y) => drawCrack(c, x, y, 'h', '#7a5830'));
      } else if (seededNoise(dSeed + 521, dSeed + 621, dSeed) < 0.40) {
        scatter(ctx, dSeed + 310, 1, (c, x, y) => drawCrack(c, x, y, 'v', '#7a5830'));
      }
      break;
    }

    case TileType.STONE_FLOOR: {
      const sSeed = 15 + v * 11;
      drawSpeckled(ctx, '#38404d', ['#2e3540', '#444d5e', '#262c36', '#1f2630', '#545f73'], sSeed, 0.35);
      // Darker stone grains & shadow patches
      scatter(ctx, sSeed, 5, (c, x, y) => drawBlotch(c, x, y, '#1f2630', sSeed, 0));
      scatter(ctx, sSeed + 10, 4, (c, x, y) => drawBlotch(c, x, y, '#262c36', sSeed, 1));
      // Light stone pebbles / highlights
      scatter(ctx, sSeed + 100, 7, (c, x, y) => drawPebble(c, x, y, '#545f73'));
      scatter(ctx, sSeed + 110, 4, (c, x, y) => drawPebble(c, x, y, '#6b7484'));
      // Tiny cracks in the stone
      scatter(ctx, sSeed + 200, 2, (c, x, y) => drawCrack(c, x, y, 'h', '#161b22'));
      scatter(ctx, sSeed + 210, 2, (c, x, y) => drawCrack(c, x, y, 'v', '#1f2630'));
      break;
    }

    case TileType.RUIN_FLOOR: {
      const rSeed = 61 + v * 13;
      // 古代遺跡の石板床：スレート基調、モルタル目地、経年変化の染み
      drawSpeckled(ctx, '#464f5e', ['#3d4552', '#545f73', '#2d3440', '#6b7688'], rSeed, 0.14);
      // モルタル目地（2×2 石板の区切り）
      px(ctx, 0, 0, '#2d3440', 16, 1);
      px(ctx, 0, 8, '#2d3440', 16, 1);
      px(ctx, 0, 0, '#2d3440', 1, 8);
      px(ctx, 8, 8, '#2d3440', 1, 8);
      // 経年劣化の染み（控えめ、石材と区別する濃淡）
      scatter(ctx, rSeed, 3, (c, x, y) => drawBlotch(c, x, y, '#2d3440', rSeed, 0));
      scatter(ctx, rSeed + 10, 2, (c, x, y) => drawBlotch(c, x, y, '#6b7688', rSeed, 1));
      // 石板の欠け・削れ（極少）
      scatter(ctx, rSeed + 50, 1, (c, x, y) => drawPebble(c, x, y, '#161b22'));
      // バリエーション：経年の染み / 微かな苔の跡
      if (v === 1) {
        px(ctx, 2, 13, '#386b2e', 2, 1);
        px(ctx, 13, 3, '#445040', 1, 2);
      } else if (v === 2) {
        px(ctx, 11, 3, '#6b7688', 1, 3);
        px(ctx, 3, 13, '#2d3440', 2, 1);
      } else if (v === 3) {
        px(ctx, 12, 12, '#586375', 2, 1);
        px(ctx, 4, 4, '#3d4552', 1, 2);
      }
      break;
    }

    case TileType.ABYSS_FLOOR: {
      const aSeed = 25 + v * 9;
      drawSpeckled(ctx, '#201e38', ['#171529', '#2b284a', '#352b5c'], aSeed, 0.22);
      // 深淵の闇と奥行きのある色ムラ（単なる黒ではない）
      scatter(ctx, aSeed, 3, (c, x, y) => drawBlotch(c, x, y, '#0d0b1a', aSeed, 0));
      scatter(ctx, aSeed + 10, 2, (c, x, y) => drawBlotch(c, x, y, '#2b284a', aSeed, 1));
      // 既存の微光アクセントを維持（深淵らしい特殊質感）
      if (v === 1) {
        px(ctx, 5, 4, '#818cf8', 1, 1);
        px(ctx, 11, 11, '#4338ca', 2, 2);
      } else if (v === 2) {
        px(ctx, 10, 5, '#c084fc', 1, 1);
        px(ctx, 3, 10, '#2c284f', 3, 1);
      } else if (v === 3) {
        px(ctx, 7, 9, '#22d3ee', 1, 1);
      }
      break;
    }

    case TileType.WOOD_FLOOR: {
      const wSeed = 71 + v * 17;
      // 木材床：板の継ぎ目と木目（縦方向の板、4 枚）
      px(ctx, 0, 0, '#8f5830', 16, 16);
      // 板の継ぎ目（縦線、x = 4 / 8 / 12）
      px(ctx, 4, 0, '#593419', 1, 16);
      px(ctx, 8, 0, '#593419', 1, 16);
      px(ctx, 12, 0, '#593419', 1, 16);
      // 板ごとの自然な色の違い
      px(ctx, 0, 0, '#a86b3d', 4, 16);
      px(ctx, 5, 0, '#7a4a20', 3, 16);
      px(ctx, 9, 0, '#9c5f2e', 3, 16);
      px(ctx, 13, 0, '#6e4220', 3, 16);
      // 木目（縦方向の筋、板ごとに位置をずらす）
      const gx1 = 1 + Math.floor(seededNoise(wSeed, wSeed + 1, wSeed) * 3);
      const gx2 = 5 + Math.floor(seededNoise(wSeed + 2, wSeed + 3, wSeed) * 3);
      const gx3 = 9 + Math.floor(seededNoise(wSeed + 4, wSeed + 5, wSeed) * 3);
      const gx4 = 13 + Math.floor(seededNoise(wSeed + 6, wSeed + 7, wSeed) * 2);
      px(ctx, gx1, 0, '#593419', 1, 16);
      px(ctx, gx2, 0, '#7a4a20', 1, 16);
      px(ctx, gx3, 0, '#593419', 1, 16);
      px(ctx, gx4, 0, '#6e4220', 1, 16);
      // 節・色ムラ（控えめ、1 ヶ所）
      const kx = 3 + Math.floor(seededNoise(wSeed + 10, wSeed + 11, wSeed) * 9);
      const ky = Math.floor(seededNoise(wSeed + 20, wSeed + 21, wSeed) * 16);
      px(ctx, kx, ky, '#593419', 2, 1);
      break;
    }

    case TileType.GOLD_FLOOR:
      px(ctx, 0, 0, '#b5871e', 16, 16);
      px(ctx, 1, 1, '#e6bd45', 14, 14);
      px(ctx, 3, 3, '#c89b2b', 10, 10);
      px(ctx, 5, 5, '#f5d76e', 6, 6);
      px(ctx, 2, 2, '#fef08a', 2, 1);
      break;

    case TileType.TILLED_SOIL:
      px(ctx, 0, 0, '#4a2c1a', 16, 16);
      for (let y = 2; y < 15; y += 4) {
        px(ctx, 1, y, '#29170c', 14, 2);
        px(ctx, 2, y - 1, '#663f27', 12, 1);
      }
      break;

    case TileType.WOOD_BRIDGE:
      // Wooden bridge planks with dark side rails & subtle gaps over water/ground
      px(ctx, 0, 0, '#452611', 16, 16);
      px(ctx, 0, 0, '#30190a', 16, 2);
      px(ctx, 0, 14, '#30190a', 16, 2);
      for (let x = 0; x < 16; x += 4) {
        px(ctx, x, 2, '#9a6034', 3, 12);
        px(ctx, x, 3, '#b87642', 2, 10);
        px(ctx, x + 3, 2, '#3a1f0e', 1, 12);
      }
      px(ctx, 0, 1, '#784622', 16, 1);
      px(ctx, 0, 14, '#784622', 16, 1);
      break;

    case TileType.STONE_BRIDGE:
      px(ctx, 0, 0, '#1e293b', 16, 16);
      px(ctx, 0, 0, '#334155', 16, 2);
      px(ctx, 0, 14, '#334155', 16, 2);
      for (let x = 0; x < 16; x += 4) {
        px(ctx, x, 2, '#64748b', 3, 12);
        px(ctx, x, 3, '#94a3b8', 2, 10);
        px(ctx, x + 3, 2, '#1e293b', 1, 12);
      }
      break;

    case TileType.PAINTABLE_FLOOR:
      px(ctx, 0, 0, '#cbd5e1', 16, 16);
      px(ctx, 0, 0, '#94a3b8', 16, 1);
      px(ctx, 0, 0, '#94a3b8', 1, 16);
      px(ctx, 2, 2, '#e2e8f0', 12, 12);
      break;

    case TileType.FREE_FLOORING:
      px(ctx, 0, 0, '#a85a3a', 16, 16);
      px(ctx, 0, 0, '#7c3f26', 16, 1);
      px(ctx, 0, 8, '#7c3f26', 16, 1);
      px(ctx, 8, 0, '#7c3f26', 1, 8);
      px(ctx, 0, 8, '#7c3f26', 1, 8);
      px(ctx, 2, 2, '#c2724f', 5, 5);
      px(ctx, 10, 10, '#c2724f', 5, 5);
      break;

    case TileType.SAND_FLOOR: {
      const sSeed = 111 + v * 5;
      drawSpeckled(ctx, '#d4b475', ['#c29f5f', '#e5c88a', '#b38e4f', '#f3e5ab'], sSeed, 0.18);
      // 砂の自然な色むら（細かい粒状、砂利ではない）
      scatter(ctx, sSeed, 4, (c, x, y) => drawBlotch(c, x, y, '#e5c88a', sSeed, 0));
      scatter(ctx, sSeed + 10, 3, (c, x, y) => drawBlotch(c, x, y, '#b38e4f', sSeed, 1));
      // 浅い風紋（控えめ、バリエーションごとに位置を変える）
      const rx = 4 + Math.floor(seededNoise(sSeed, sSeed + 1, sSeed) * 8);
      const ry = 6 + Math.floor(seededNoise(sSeed + 2, sSeed + 3, sSeed) * 6);
      px(ctx, rx, ry, '#e5c88a', 5, 1);
      const rx2 = 8 + Math.floor(seededNoise(sSeed + 4, sSeed + 5, sSeed) * 6);
      const ry2 = 10 + Math.floor(seededNoise(sSeed + 6, sSeed + 7, sSeed) * 4);
      px(ctx, rx2, ry2, '#c29f5f', 4, 1);
      break;
    }

    case TileType.JUNGLE_FLOOR:
      drawSpeckled(ctx, '#2f6833', ['#225226', '#418244', '#1b401e'], 121 + v * 5, 0.28);
      break;

    case TileType.SEA_FLOOR:
      drawSpeckled(ctx, '#285f70', ['#1e4b59', '#38778a', '#163a45'], 131 + v * 5, 0.28);
      break;

    case TileType.CRYSTAL_FLOOR:
      drawSpeckled(ctx, '#1b3554', ['#12253d', '#2b4f7a', '#38bdf8'], 141 + v * 5, 0.25);
      break;

    case TileType.WATER: {
      px(ctx, 0, 0, '#164e78', 16, 16);
      px(ctx, 0, 0, '#1d6294', 16, 4);
      const shift = (v % 2) * 3;
      const shift2 = ((v + 1) % 2) * 2;
      px(ctx, 2 + shift, 3, '#2b88c4', 5, 1);
      px(ctx, 9 - shift2, 7, '#2b88c4', 4, 1);
      px(ctx, 3 + shift2, 11, '#60a5fa', 4, 1);
      px(ctx, 10 - shift, 14, '#1e6e99', 4, 1);
      break;
    }

    case TileType.LAVA: {
      px(ctx, 0, 0, '#991b1b', 16, 16);
      const shift = (v % 2) * 2;
      px(ctx, 1, 1, '#dc2626', 14, 14);
      px(ctx, 2 + shift, 3, '#f97316', 6, 3);
      px(ctx, 8 - shift, 9, '#f97316', 6, 4);
      px(ctx, 4 + shift, 4, '#facc15', 3, 1);
      px(ctx, 9 - shift, 10, '#fef08a', 2, 2);
      px(ctx, 2, 12, '#7f1d1d', 4, 2);
      break;
    }

    case TileType.DIRT_WALL:
      drawWallBlock(ctx, '#261a12', '#6b472f', '#573925', '#170f0a', ['#472e1d', '#734d33', '#382416'], 30 + v * 3);
      break;

    case TileType.CLAY_WALL:
      drawWallBlock(ctx, '#331d14', '#8a553c', '#73442f', '#1f110b', ['#5e3726', '#945d43'], 35 + v * 3);
      break;

    case TileType.WOOD_ROOT:
      drawWallBlock(ctx, '#26180c', '#704926', '#543519', '#170e06', ['#875b34', '#402814'], 40 + v * 3);
      px(ctx, 3, 1, '#8c5e35', 2, 13);
      px(ctx, 10, 2, '#9e6b3e', 3, 12);
      px(ctx, 6, 4, '#472c15', 2, 8);
      break;

    case TileType.STONE_WALL:
      drawWallBlock(ctx, '#1e232b', '#5d6778', '#444c59', '#13171d', ['#525b6b', '#333945'], 50 + v * 3);
      break;

    case TileType.RUIN_WALL:
      drawWallBlock(ctx, '#1b222b', '#556475', '#3d4854', '#10151c', ['#647380', '#3d525e'], 60 + v * 3);
      px(ctx, 2, 3, '#38bdf8', 2, 2);
      px(ctx, 11, 5, '#38bdf8', 2, 2);
      px(ctx, 5, 11, '#2b333d', 6, 1);
      break;

    case TileType.ABYSS_WALL:
      drawWallBlock(ctx, '#161129', '#4a3d75', '#302752', '#0b0817', ['#524885', '#2f294d'], 70 + v * 3);
      px(ctx, 4, 3, '#a855f7', 2, 2);
      px(ctx, 11, 6, '#c084fc', 1, 2);
      px(ctx, 8, 11, '#818cf8', 2, 2);
      break;

    case TileType.COPPER_ORE:
      drawWallBlock(ctx, '#24201e', '#635c58', '#474340', '#141210', ['#5c5652', '#3b3734'], 80 + v);
      px(ctx, 3, 2, '#ea580c', 4, 3);
      px(ctx, 4, 2, '#fdba74', 2, 1);
      px(ctx, 10, 5, '#f97316', 3, 3);
      px(ctx, 11, 5, '#fed7aa', 1, 1);
      px(ctx, 5, 11, '#f97316', 4, 2);
      px(ctx, 6, 11, '#fdba74', 1, 1);
      break;

    case TileType.TIN_ORE:
      drawWallBlock(ctx, '#2b2520', '#70655c', '#544a42', '#171310', ['#665c52', '#453c34'], 83 + v);
      px(ctx, 3, 2, '#94a3b8', 4, 3);
      px(ctx, 4, 2, '#e0f2fe', 2, 1);
      px(ctx, 10, 5, '#7dd3fc', 3, 3);
      px(ctx, 11, 5, '#f0f9ff', 1, 1);
      px(ctx, 5, 11, '#cbd5e1', 4, 2);
      px(ctx, 6, 11, '#e0f2fe', 1, 1);
      break;

    case TileType.IRON_ORE:
      drawWallBlock(ctx, '#1e2229', '#626c7d', '#444b57', '#11141a', ['#576070', '#373d47'], 85 + v);
      px(ctx, 2, 3, '#cbd5e1', 3, 2);
      px(ctx, 3, 3, '#f8fafc', 1, 1);
      px(ctx, 9, 2, '#94a3b8', 4, 3);
      px(ctx, 10, 2, '#e2e8f0', 2, 1);
      px(ctx, 6, 10, '#cbd5e1', 3, 3);
      px(ctx, 7, 11, '#ffffff', 1, 1);
      break;

    case TileType.GOLD_ORE:
      drawWallBlock(ctx, '#211c2b', '#5e5473', '#423a52', '#120f1a', ['#554c69', '#342e42'], 90 + v);
      px(ctx, 3, 2, '#eab308', 3, 3);
      px(ctx, 3, 2, '#fef08a', 2, 1);
      px(ctx, 10, 4, '#facc15', 3, 3);
      px(ctx, 11, 4, '#fef9c3', 1, 1);
      px(ctx, 5, 11, '#eab308', 4, 2);
      px(ctx, 6, 11, '#fef08a', 2, 1);
      break;

    case TileType.GEM_ORE:
      drawWallBlock(ctx, '#171226', '#46396b', '#2b2245', '#0b0814', ['#3b3159'], 95 + v);
      px(ctx, 3, 2, '#10b981', 3, 4);
      px(ctx, 4, 2, '#a7f3d0', 1, 2);
      px(ctx, 10, 5, '#06b6d4', 3, 3);
      px(ctx, 11, 5, '#cffafe', 1, 1);
      px(ctx, 5, 11, '#ec4899', 3, 2);
      px(ctx, 6, 11, '#fbcfe8', 1, 1);
      break;

    case TileType.BEDROCK:
      drawWallBlock(ctx, '#0d0e14', '#262936', '#161821', '#050608', ['#1f222b'], 99);
      break;

    case TileType.WOOD_WALL:
      drawWallBlock(ctx, '#543218', '#ab6e3f', '#7d4c26', '#331d0c', ['#9c6336'], 102);
      px(ctx, 4, 0, '#472a13', 1, 15);
      px(ctx, 11, 0, '#472a13', 1, 15);
      break;

    case TileType.STONE_BRICK_WALL:
      drawWallBlock(ctx, '#383f4a', '#8b96a8', '#5c6575', '#22272e', ['#788396'], 104);
      px(ctx, 0, 5, '#3b414d', 16, 1);
      px(ctx, 7, 0, '#3b414d', 1, 5);
      px(ctx, 3, 5, '#3b414d', 1, 5);
      px(ctx, 12, 5, '#3b414d', 1, 5);
      break;

    case TileType.PAINTABLE_WALL:
      drawWallBlock(ctx, '#cbd5e1', '#f8fafc', '#94a3b8', '#475569', ['#e2e8f0'], 108);
      break;

    case TileType.WOOD_DOOR_CLOSED:
      px(ctx, 1, 2, '#452611', 14, 13);
      px(ctx, 2, 3, '#8f5830', 12, 11);
      px(ctx, 4, 4, '#a86b3d', 3, 9);
      px(ctx, 9, 4, '#a86b3d', 3, 9);
      px(ctx, 11, 8, '#facc15', 2, 2);
      applyPixelOutline(c);
      break;

    case TileType.WOOD_DOOR_OPEN:
      px(ctx, 1, 2, '#452611', 3, 13);
      px(ctx, 2, 3, '#a86b3d', 2, 11);
      px(ctx, 12, 2, '#452611', 3, 13);
      px(ctx, 12, 3, '#8f5830', 2, 11);
      applyPixelOutline(c);
      break;

    case TileType.STONE_DOOR_CLOSED:
      px(ctx, 1, 2, '#334155', 14, 13);
      px(ctx, 2, 3, '#64748b', 12, 11);
      px(ctx, 4, 4, '#94a3b8', 3, 9);
      px(ctx, 9, 4, '#94a3b8', 3, 9);
      px(ctx, 11, 8, '#38bdf8', 2, 2);
      applyPixelOutline(c);
      break;

    case TileType.STONE_DOOR_OPEN:
      px(ctx, 1, 2, '#334155', 3, 13);
      px(ctx, 2, 3, '#94a3b8', 2, 11);
      px(ctx, 12, 2, '#334155', 3, 13);
      px(ctx, 12, 3, '#64748b', 2, 11);
      applyPixelOutline(c);
      break;

    case TileType.WOOD_FENCE:
      px(ctx, 2, 3, '#6e4220', 3, 11);
      px(ctx, 11, 3, '#6e4220', 3, 11);
      px(ctx, 1, 6, '#9a6034', 14, 2);
      px(ctx, 1, 10, '#9a6034', 14, 2);
      applyPixelOutline(c);
      break;

    case TileType.WOOD_FENCE_GATE_CLOSED:
      px(ctx, 1, 3, '#6e4220', 2, 11);
      px(ctx, 13, 3, '#6e4220', 2, 11);
      px(ctx, 3, 5, '#b87642', 10, 2);
      px(ctx, 3, 9, '#b87642', 10, 2);
      px(ctx, 7, 4, '#facc15', 2, 8);
      applyPixelOutline(c);
      break;

    case TileType.WOOD_FENCE_GATE_OPEN:
      px(ctx, 1, 3, '#6e4220', 3, 11);
      px(ctx, 12, 3, '#6e4220', 3, 11);
      px(ctx, 2, 4, '#b87642', 1, 8);
      px(ctx, 13, 4, '#b87642', 1, 8);
      applyPixelOutline(c);
      break;

    case TileType.STONE_FENCE:
      px(ctx, 2, 3, '#475569', 3, 11);
      px(ctx, 11, 3, '#475569', 3, 11);
      px(ctx, 1, 6, '#94a3b8', 14, 2);
      px(ctx, 1, 10, '#64748b', 14, 2);
      applyPixelOutline(c);
      break;

    case TileType.STONE_FENCE_GATE_CLOSED:
      px(ctx, 1, 3, '#475569', 2, 11);
      px(ctx, 13, 3, '#475569', 2, 11);
      px(ctx, 3, 5, '#cbd5e1', 10, 2);
      px(ctx, 3, 9, '#94a3b8', 10, 2);
      px(ctx, 7, 4, '#38bdf8', 2, 8);
      applyPixelOutline(c);
      break;

    case TileType.STONE_FENCE_GATE_OPEN:
      px(ctx, 1, 3, '#475569', 3, 11);
      px(ctx, 12, 3, '#475569', 3, 11);
      px(ctx, 2, 4, '#cbd5e1', 1, 8);
      px(ctx, 13, 4, '#cbd5e1', 1, 8);
      applyPixelOutline(c);
      break;

    case TileType.SCARLET_FENCE:
      px(ctx, 2, 3, '#7f1d1d', 3, 11);
      px(ctx, 11, 3, '#7f1d1d', 3, 11);
      px(ctx, 1, 6, '#dc2626', 14, 2);
      px(ctx, 1, 10, '#991b1b', 14, 2);
      applyPixelOutline(c);
      break;

    case TileType.SCARLET_FENCE_GATE_CLOSED:
      px(ctx, 1, 3, '#7f1d1d', 2, 11);
      px(ctx, 13, 3, '#7f1d1d', 2, 11);
      px(ctx, 3, 5, '#ef4444', 10, 2);
      px(ctx, 3, 9, '#dc2626', 10, 2);
      px(ctx, 7, 4, '#facc15', 2, 8);
      applyPixelOutline(c);
      break;

    case TileType.SCARLET_FENCE_GATE_OPEN:
      px(ctx, 1, 3, '#7f1d1d', 3, 11);
      px(ctx, 12, 3, '#7f1d1d', 3, 11);
      px(ctx, 2, 4, '#ef4444', 1, 8);
      px(ctx, 13, 4, '#ef4444', 1, 8);
      applyPixelOutline(c);
      break;

    case TileType.CORAL_FENCE:
      px(ctx, 2, 3, '#7a2943', 3, 11);
      px(ctx, 11, 3, '#7a2943', 3, 11);
      px(ctx, 1, 6, '#f472b6', 14, 2);
      px(ctx, 1, 10, '#db6b8e', 14, 2);
      applyPixelOutline(c);
      break;

    case TileType.CORAL_FENCE_GATE_CLOSED:
      px(ctx, 1, 3, '#7a2943', 2, 11);
      px(ctx, 13, 3, '#7a2943', 2, 11);
      px(ctx, 3, 5, '#f9a8d4', 10, 2);
      px(ctx, 3, 9, '#f472b6', 10, 2);
      px(ctx, 7, 4, '#38bdf8', 2, 8);
      applyPixelOutline(c);
      break;

    case TileType.CORAL_FENCE_GATE_OPEN:
      px(ctx, 1, 3, '#7a2943', 3, 11);
      px(ctx, 12, 3, '#7a2943', 3, 11);
      px(ctx, 2, 4, '#f9a8d4', 1, 8);
      px(ctx, 13, 4, '#f9a8d4', 1, 8);
      applyPixelOutline(c);
      break;

    case TileType.GALAXITE_FENCE:
      px(ctx, 2, 3, '#2e1065', 3, 11);
      px(ctx, 11, 3, '#2e1065', 3, 11);
      px(ctx, 1, 6, '#c084fc', 14, 2);
      px(ctx, 1, 10, '#7c3aed', 14, 2);
      applyPixelOutline(c);
      break;

    case TileType.GALAXITE_FENCE_GATE_CLOSED:
      px(ctx, 1, 3, '#2e1065', 2, 11);
      px(ctx, 13, 3, '#2e1065', 2, 11);
      px(ctx, 3, 5, '#e9d5ff', 10, 2);
      px(ctx, 3, 9, '#a855f7', 10, 2);
      px(ctx, 7, 4, '#38bdf8', 2, 8);
      applyPixelOutline(c);
      break;

    case TileType.GALAXITE_FENCE_GATE_OPEN:
      px(ctx, 1, 3, '#2e1065', 3, 11);
      px(ctx, 12, 3, '#2e1065', 3, 11);
      px(ctx, 2, 4, '#e9d5ff', 1, 8);
      px(ctx, 13, 4, '#e9d5ff', 1, 8);
      applyPixelOutline(c);
      break;

    case TileType.GLEAM_FENCE:
      px(ctx, 2, 3, '#075985', 3, 11);
      px(ctx, 11, 3, '#075985', 3, 11);
      px(ctx, 1, 6, '#7dd3fc', 14, 2);
      px(ctx, 1, 10, '#0ea5e9', 14, 2);
      applyPixelOutline(c);
      break;

    case TileType.GLEAM_FENCE_GATE_CLOSED:
      px(ctx, 1, 3, '#075985', 2, 11);
      px(ctx, 13, 3, '#075985', 2, 11);
      px(ctx, 3, 5, '#bae6fd', 10, 2);
      px(ctx, 3, 9, '#38bdf8', 10, 2);
      px(ctx, 7, 4, '#fef08a', 2, 8);
      applyPixelOutline(c);
      break;

    case TileType.GLEAM_FENCE_GATE_OPEN:
      px(ctx, 1, 3, '#075985', 3, 11);
      px(ctx, 12, 3, '#075985', 3, 11);
      px(ctx, 2, 4, '#bae6fd', 1, 8);
      px(ctx, 13, 4, '#bae6fd', 1, 8);
      applyPixelOutline(c);
      break;

    case TileType.TORCH: {
      const flicker = v % 2;
      px(ctx, 7, 7, '#6b4226', 2, 7);
      px(ctx, 6, 7, '#92400e', 4, 1);
      px(ctx, 6, 4 - flicker, '#ea580c', 4, 4);
      px(ctx, 7, 2 - flicker, '#facc15', 2, 4);
      px(ctx, 7, 3, '#fef9c3', 2, 2);
      applyPixelOutline(c, '#1c1008');
      px(ctx, 6, 13, 'rgba(0,0,0,0.35)', 4, 2);
      break;
    }

    case TileType.WORKBENCH:
      px(ctx, 1, 4, '#6b3e1e', 14, 10);
      px(ctx, 2, 2, '#a86736', 12, 6);
      px(ctx, 3, 3, '#c98249', 10, 4);
      px(ctx, 2, 8, '#4a2a13', 2, 6);
      px(ctx, 12, 8, '#4a2a13', 2, 6);
      px(ctx, 4, 4, '#94a3b8', 3, 2);
      px(ctx, 10, 4, '#e2e8f0', 2, 2);
      px(ctx, 7, 5, '#facc15', 2, 1);
      applyPixelOutline(c);
      break;

    case TileType.COPPER_WORKBENCH:
      px(ctx, 1, 4, '#7c3416', 14, 10);
      px(ctx, 2, 2, '#c2410c', 12, 6);
      px(ctx, 3, 3, '#ea580c', 10, 4);
      px(ctx, 2, 8, '#4a2a13', 2, 6);
      px(ctx, 12, 8, '#4a2a13', 2, 6);
      px(ctx, 4, 4, '#fdba74', 4, 2);
      px(ctx, 10, 4, '#f8fafc', 2, 2);
      applyPixelOutline(c);
      break;

    case TileType.TIN_WORKBENCH:
      px(ctx, 1, 4, '#334155', 14, 10);
      px(ctx, 2, 2, '#64748b', 12, 6);
      px(ctx, 3, 3, '#94a3b8', 10, 4);
      px(ctx, 2, 8, '#4a2a13', 2, 6);
      px(ctx, 12, 8, '#4a2a13', 2, 6);
      px(ctx, 4, 4, '#bae6fd', 4, 2);
      px(ctx, 10, 4, '#f0f9ff', 2, 2);
      applyPixelOutline(c);
      break;

    case TileType.IRON_WORKBENCH:
      px(ctx, 1, 4, '#1e293b', 14, 10);
      px(ctx, 2, 2, '#475569', 12, 6);
      px(ctx, 3, 3, '#cbd5e1', 10, 4);
      px(ctx, 2, 8, '#0f172a', 2, 6);
      px(ctx, 12, 8, '#0f172a', 2, 6);
      px(ctx, 4, 4, '#38bdf8', 3, 2);
      px(ctx, 9, 4, '#f8fafc', 3, 2);
      applyPixelOutline(c);
      break;

    case TileType.COPPER_ANVIL:
      px(ctx, 3, 4, '#ea580c', 10, 3);
      px(ctx, 2, 5, '#fdba74', 3, 2);
      px(ctx, 5, 7, '#c2410c', 6, 4);
      px(ctx, 3, 11, '#9a3412', 10, 3);
      applyPixelOutline(c);
      break;

    case TileType.TIN_ANVIL:
      px(ctx, 3, 4, '#94a3b8', 10, 3);
      px(ctx, 2, 5, '#e0f2fe', 3, 2);
      px(ctx, 5, 7, '#64748b', 6, 4);
      px(ctx, 3, 11, '#475569', 10, 3);
      applyPixelOutline(c);
      break;

    case TileType.IRON_ANVIL:
      px(ctx, 3, 4, '#cbd5e1', 10, 3);
      px(ctx, 2, 5, '#f8fafc', 3, 2);
      px(ctx, 5, 7, '#475569', 6, 4);
      px(ctx, 3, 11, '#334155', 10, 3);
      applyPixelOutline(c);
      break;

    case TileType.FURNACE: {
      // Base stone furnace body (preserved silhouette & colors)
      px(ctx, 2, 2, '#475569', 12, 13);
      px(ctx, 3, 1, '#64748b', 10, 3);
      px(ctx, 5, 0, '#334155', 6, 2);
      px(ctx, 3, 3, '#58677a', 10, 1);
      if (v === 0) {
        // Unlit / idle dark firebox chamber
        px(ctx, 5, 8, '#1e293b', 6, 6);
        px(ctx, 6, 9, '#0f172a', 4, 5);
        px(ctx, 6, 13, '#1e293b', 4, 1);
      } else if (v === 5) {
        // Completed with uncollected output: steady weak orange ember afterglow inside dark chamber (no flame)
        px(ctx, 5, 8, '#1e293b', 6, 6);
        px(ctx, 6, 9, '#2a120d', 4, 5);
        px(ctx, 6, 10, '#9a3412', 4, 4);
        px(ctx, 6, 11, '#ea580c', 4, 3);
        px(ctx, 7, 12, '#fb923c', 2, 1);
      } else {
        // Actively smelting: red/orange/yellow flickering flame contained inside firebox
        const f = v - 1;
        px(ctx, 5, 7, '#7c2d12', 6, 1);
        px(ctx, 5, 8, '#450a0a', 6, 6);
        px(ctx, 6, 9, '#dc2626', 4, 5);
        if (f === 0) {
          px(ctx, 6, 9, '#ef4444', 4, 4);
          px(ctx, 6, 10, '#f97316', 4, 3);
          px(ctx, 7, 8, '#f97316', 2, 2);
          px(ctx, 7, 10, '#fde047', 2, 3);
          px(ctx, 7, 12, '#fef9c3', 2, 1);
        } else if (f === 1) {
          px(ctx, 6, 9, '#dc2626', 3, 4);
          px(ctx, 6, 10, '#f97316', 4, 3);
          px(ctx, 6, 9, '#fb923c', 2, 1);
          px(ctx, 7, 11, '#fde047', 2, 2);
          px(ctx, 7, 10, '#fef08a', 1, 1);
        } else if (f === 2) {
          px(ctx, 6, 8, '#ef4444', 4, 5);
          px(ctx, 6, 9, '#f97316', 4, 4);
          px(ctx, 7, 8, '#fb923c', 2, 1);
          px(ctx, 7, 9, '#fde047', 2, 4);
          px(ctx, 7, 11, '#fef9c3', 2, 2);
        } else {
          px(ctx, 7, 9, '#dc2626', 3, 4);
          px(ctx, 6, 10, '#f97316', 4, 3);
          px(ctx, 8, 9, '#fb923c', 2, 1);
          px(ctx, 7, 11, '#fde047', 2, 2);
          px(ctx, 8, 10, '#fde047', 1, 2);
        }
        px(ctx, 6, 13, '#fb923c', 4, 1);
        if (f % 2 === 0) {
          px(ctx, 7, 1, '#c2410c', 2, 1);
        }
      }
      applyPixelOutline(c);
      break;
    }

    case TileType.SMELTER: {
      // Base steel & gold kiln body (preserved silhouette & colors)
      px(ctx, 2, 2, '#334155', 12, 13);
      px(ctx, 3, 1, '#94a3b8', 10, 3);
      px(ctx, 5, 0, '#facc15', 6, 2);
      if (v === 0) {
        // Unlit / idle dark kiln chamber
        px(ctx, 4, 7, '#0f172a', 8, 7);
        px(ctx, 5, 8, '#020617', 6, 6);
        px(ctx, 5, 13, '#1e293b', 6, 1);
      } else if (v === 5) {
        // Completed with uncollected output: steady weak orange ember afterglow inside dark chamber (no flame)
        px(ctx, 4, 7, '#0f172a', 8, 7);
        px(ctx, 5, 8, '#2a100c', 6, 6);
        px(ctx, 5, 10, '#9a3412', 6, 4);
        px(ctx, 5, 11, '#ea580c', 6, 3);
        px(ctx, 6, 12, '#fb923c', 4, 1);
      } else {
        // Actively smelting: stronger orange/red/yellow kiln flame
        const f = v - 1;
        px(ctx, 4, 6, '#9a3412', 8, 1);
        px(ctx, 4, 7, '#450a0a', 8, 7);
        px(ctx, 5, 8, '#dc2626', 6, 6);
        if (f === 0) {
          px(ctx, 5, 8, '#ef4444', 6, 5);
          px(ctx, 5, 9, '#f97316', 6, 4);
          px(ctx, 6, 7, '#f97316', 4, 2);
          px(ctx, 6, 9, '#fde047', 4, 4);
          px(ctx, 7, 11, '#fef9c3', 2, 2);
        } else if (f === 1) {
          px(ctx, 5, 8, '#dc2626', 5, 5);
          px(ctx, 5, 9, '#f97316', 6, 4);
          px(ctx, 5, 8, '#fb923c', 3, 1);
          px(ctx, 6, 10, '#fde047', 4, 3);
          px(ctx, 6, 9, '#fef08a', 2, 2);
        } else if (f === 2) {
          px(ctx, 5, 7, '#ef4444', 6, 6);
          px(ctx, 5, 8, '#f97316', 6, 5);
          px(ctx, 7, 7, '#fb923c', 3, 1);
          px(ctx, 6, 9, '#fef08a', 4, 4);
          px(ctx, 7, 10, '#fef9c3', 2, 3);
        } else {
          px(ctx, 6, 8, '#dc2626', 5, 5);
          px(ctx, 5, 9, '#f97316', 6, 4);
          px(ctx, 8, 8, '#fb923c', 3, 1);
          px(ctx, 7, 10, '#fde047', 3, 3);
          px(ctx, 8, 9, '#fef9c3', 2, 2);
        }
        px(ctx, 5, 13, '#fb923c', 6, 1);
        px(ctx, 7, 1, f % 2 === 0 ? '#ea580c' : '#f97316', 2, 1);
      }
      applyPixelOutline(c);
      break;
    }

    case TileType.COOKING_POT: {
      // Base hearth stones / iron stand
      px(ctx, 2, 11, '#57534e', 12, 3);
      px(ctx, 3, 12, '#292524', 10, 2);
      // Pot body & handles
      px(ctx, 2, 6, '#334155', 12, 5);
      px(ctx, 3, 5, '#475569', 10, 6);
      px(ctx, 1, 7, '#64748b', 2, 2);
      px(ctx, 13, 7, '#64748b', 2, 2);
      px(ctx, 3, 4, '#94a3b8', 10, 2);
      px(ctx, 4, 4, '#cbd5e1', 8, 1);

      if (v === 0) {
        // Idle pot: resting dark coals and calm broth
        px(ctx, 5, 12, '#78350f', 6, 2);
        px(ctx, 6, 12, '#9a3412', 4, 1);
        px(ctx, 4, 5, '#7c2d12', 8, 2);
        px(ctx, 5, 5, '#9a3412', 6, 1);
      } else if (v === 5) {
        // Completed pot: soft glowing embers + finished golden dish shimmer
        px(ctx, 5, 12, '#c2410c', 6, 2);
        px(ctx, 6, 12, '#fb923c', 4, 1);
        px(ctx, 4, 5, '#b91c1c', 8, 2);
        px(ctx, 6, 4, '#fde047', 4, 2);
      } else {
        // Active cooking (variants 1..4): lively flames underneath + bubbling stew + steam
        const f = (v - 1) % 4;
        const fx = f % 2 === 0 ? 5 : 4;
        px(ctx, 4, 11, '#dc2626', 8, 3);
        px(ctx, fx, 11, '#f97316', 6, 3);
        px(ctx, 6, 12, '#fde047', 4, 2);
        px(ctx, 7, 11, '#fef9c3', 2, 1);
        // Bubbling stew inside pot
        px(ctx, 4, 5, '#dc2626', 8, 2);
        px(ctx, 5 + (f % 3) * 2, 5, '#fde047', 2, 1);
        // Rising steam wisps
        px(ctx, 5 + (f % 2), 2 - (f >= 2 ? 1 : 0), '#e2e8f0', 2, 1);
        px(ctx, 9 - (f % 2), 1 + (f % 2), '#cbd5e1', 2, 1);
      }
      applyPixelOutline(c);
      break;
    }

    case TileType.ALCHEMY_TABLE:
      px(ctx, 2, 5, '#6b3e1e', 12, 9);
      px(ctx, 2, 4, '#9a5b2c', 12, 2);
      px(ctx, 4, 2, '#dc2626', 3, 3);
      px(ctx, 8, 1, '#22d3ee', 3, 4);
      px(ctx, 11, 3, '#a855f7', 2, 2);
      applyPixelOutline(c);
      break;

    case TileType.JEWELRY_WORKBENCH:
      px(ctx, 2, 4, '#581c87', 12, 10);
      px(ctx, 2, 3, '#a1622b', 12, 3);
      px(ctx, 4, 4, '#facc15', 3, 2);
      px(ctx, 9, 4, '#10b981', 3, 2);
      px(ctx, 6, 8, '#eab308', 4, 3);
      applyPixelOutline(c);
      break;

    case TileType.POUCH_WORKBENCH:
      px(ctx, 2, 4, '#7c4a21', 12, 10);
      px(ctx, 2, 3, '#b45309', 12, 3);
      px(ctx, 4, 4, '#22c55e', 3, 2);
      px(ctx, 9, 4, '#38bdf8', 3, 2);
      px(ctx, 6, 8, '#fde047', 4, 3);
      applyPixelOutline(c);
      break;

    case TileType.CARPENTER_TABLE:
      px(ctx, 1, 4, '#6b3e1e', 14, 10);
      px(ctx, 2, 2, '#9a5b2c', 12, 5);
      px(ctx, 3, 3, '#c98249', 10, 3);
      px(ctx, 4, 4, '#e2e8f0', 4, 2);
      px(ctx, 10, 3, '#b45309', 2, 3);
      applyPixelOutline(c);
      break;

    case TileType.BED:
      px(ctx, 2, 3, '#6b3e1e', 12, 11);
      px(ctx, 3, 4, '#f8fafc', 10, 4);
      px(ctx, 3, 7, '#dc2626', 10, 6);
      px(ctx, 4, 8, '#ef4444', 8, 4);
      applyPixelOutline(c);
      break;

    case TileType.WOOD_SPIKE_TRAP:
      px(ctx, 2, 4, '#5c3419', 12, 9);
      px(ctx, 3, 3, '#b87642', 2, 4);
      px(ctx, 7, 3, '#b87642', 2, 4);
      px(ctx, 11, 3, '#b87642', 2, 4);
      px(ctx, 5, 8, '#d99b5e', 2, 4);
      px(ctx, 9, 8, '#d99b5e', 2, 4);
      applyPixelOutline(c);
      break;

    case TileType.TIN_SPIKE_TRAP:
      px(ctx, 2, 4, '#334155', 12, 9);
      px(ctx, 3, 3, '#bae6fd', 2, 4);
      px(ctx, 7, 3, '#bae6fd', 2, 4);
      px(ctx, 11, 3, '#bae6fd', 2, 4);
      px(ctx, 5, 8, '#e0f2fe', 2, 4);
      px(ctx, 9, 8, '#e0f2fe', 2, 4);
      applyPixelOutline(c);
      break;

    case TileType.WOOD_STOOL:
      px(ctx, 4, 5, '#a86736', 8, 3);
      px(ctx, 5, 6, '#c98249', 6, 1);
      px(ctx, 5, 8, '#6e4220', 2, 5);
      px(ctx, 9, 8, '#6e4220', 2, 5);
      applyPixelOutline(c);
      break;

    case TileType.WOOD_TABLE:
      px(ctx, 1, 3, '#9a5b2c', 14, 5);
      px(ctx, 2, 4, '#c98249', 12, 3);
      px(ctx, 2, 8, '#6e4220', 2, 6);
      px(ctx, 12, 8, '#6e4220', 2, 6);
      applyPixelOutline(c);
      break;

    case TileType.PEDESTAL:
      px(ctx, 4, 3, '#c98249', 8, 3);
      px(ctx, 5, 6, '#8f5830', 6, 5);
      px(ctx, 3, 11, '#6e4220', 10, 3);
      px(ctx, 7, 2, '#facc15', 2, 2);
      applyPixelOutline(c);
      break;

    case TileType.WOOD_PILLAR:
      px(ctx, 4, 1, '#6e4220', 8, 14);
      px(ctx, 5, 2, '#a86736', 6, 12);
      px(ctx, 3, 2, '#c98249', 10, 2);
      px(ctx, 3, 12, '#8f5830', 10, 2);
      applyPixelOutline(c);
      break;

    case TileType.DRESSER:
      px(ctx, 2, 2, '#784421', 12, 12);
      px(ctx, 3, 3, '#a86736', 10, 4);
      px(ctx, 3, 8, '#9a5b2c', 10, 4);
      px(ctx, 7, 4, '#facc15', 2, 1);
      px(ctx, 7, 9, '#facc15', 2, 1);
      applyPixelOutline(c);
      break;

    case TileType.MANNEQUIN:
      px(ctx, 6, 2, '#d99b5e', 4, 3);
      px(ctx, 4, 5, '#b87642', 8, 5);
      px(ctx, 7, 10, '#784421', 2, 3);
      px(ctx, 5, 13, '#5c3419', 6, 2);
      applyPixelOutline(c);
      break;

    case TileType.MAGIC_MIRROR:
      px(ctx, 3, 1, '#a1622b', 10, 13);
      px(ctx, 5, 3, '#38bdf8', 6, 8);
      px(ctx, 6, 4, '#bae6fd', 2, 5);
      px(ctx, 4, 13, '#78350f', 8, 2);
      applyPixelOutline(c);
      break;

    case TileType.CHEST:
      px(ctx, 2, 4, '#7c4a21', 12, 10);
      px(ctx, 3, 5, '#a1622b', 10, 3);
      px(ctx, 2, 8, '#523014', 12, 1);
      px(ctx, 3, 4, '#c27c38', 10, 1);
      px(ctx, 7, 7, '#facc15', 2, 3);
      applyPixelOutline(c);
      break;

    case TileType.CORE_ALTAR: {
      const pulse = v % 2;
      px(ctx, 1, 1, '#0f172a', 14, 14);
      px(ctx, 2, 2, '#334155', 12, 12);
      px(ctx, 3, 3, '#082f49', 10, 10);
      px(ctx, 4, 4, '#0284c7', 8, 8);
      px(ctx, 5 - pulse, 5 - pulse, '#22d3ee', 6 + pulse * 2, 6 + pulse * 2);
      px(ctx, 6, 6, '#ecfeff', 4, 4);
      break;
    }

    case TileType.GLOW_PLANT:
      px(ctx, 7, 9, '#15803d', 2, 5);
      px(ctx, 5, 7, '#22c55e', 6, 3);
      px(ctx, 6, 5, '#4ade80', 4, 3);
      px(ctx, 7, 6, '#38bdf8', 2, 2);
      applyPixelOutline(c);
      px(ctx, 6, 13, 'rgba(0,0,0,0.35)', 4, 2);
      break;

    case TileType.SCARLET_ORE:
      drawWallBlock(ctx, '#1a2e22', '#395c46', '#254231', '#0f1c14', ['#31523e'], 150 + v);
      px(ctx, 3, 2, '#dc2626', 4, 3);
      px(ctx, 4, 2, '#fca5a5', 2, 1);
      px(ctx, 10, 5, '#ef4444', 3, 3);
      px(ctx, 5, 11, '#b91c1c', 4, 2);
      break;
    case TileType.OCTARINE_ORE:
      drawWallBlock(ctx, '#122638', '#2a5173', '#1c3a54', '#0b1824', ['#254866'], 155 + v);
      px(ctx, 3, 2, '#0284c7', 4, 3);
      px(ctx, 4, 2, '#bae6fd', 2, 1);
      px(ctx, 10, 5, '#38bdf8', 3, 3);
      px(ctx, 5, 11, '#0ea5e9', 4, 2);
      break;
    case TileType.GALAXITE_ORE:
      drawWallBlock(ctx, '#262030', '#584b6e', '#3c324d', '#15101c', ['#4c415e'], 160 + v);
      px(ctx, 3, 2, '#a855f7', 4, 3);
      px(ctx, 4, 2, '#f3e8ff', 2, 1);
      px(ctx, 10, 5, '#c084fc', 3, 3);
      px(ctx, 5, 11, '#9333ea', 4, 2);
      break;
    case TileType.SOLARITE_ORE:
      drawWallBlock(ctx, '#142b38', '#30617a', '#1e4254', '#0a1821', ['#285266'], 165 + v);
      px(ctx, 3, 2, '#eab308', 4, 3);
      px(ctx, 4, 2, '#fef9c3', 2, 1);
      px(ctx, 10, 5, '#facc15', 3, 3);
      px(ctx, 5, 11, '#ca8a04', 4, 2);
      break;
    case TileType.PANDORIUM_ORE:
      drawWallBlock(ctx, '#1f162b', '#4d356b', '#312147', '#0e0914', ['#3e2a57'], 170 + v);
      px(ctx, 3, 2, '#ec4899', 4, 3);
      px(ctx, 4, 2, '#fbcfe8', 2, 1);
      px(ctx, 10, 5, '#22d3ee', 3, 3);
      px(ctx, 5, 11, '#f43f5e', 4, 2);
      break;
    case TileType.SAND_WALL:
      drawWallBlock(ctx, '#9c7e49', '#e5c88a', '#c4a262', '#6b532b', ['#d4b475', '#a88951'], 175 + v);
      break;
    case TileType.GRASS_WALL:
      drawWallBlock(ctx, '#1f4722', '#4a854d', '#336636', '#122b14', ['#2a572c', '#57995b'], 180 + v);
      break;
    case TileType.CORAL_ROOT:
      drawWallBlock(ctx, '#7a2e46', '#e07b9b', '#b84c6d', '#471827', ['#d46889'], 185 + v);
      break;
    case TileType.GLEAM_ROOT:
      drawWallBlock(ctx, '#1f4a5c', '#5bc7e0', '#3489a3', '#102936', ['#7de2f7'], 190 + v);
      break;
    case TileType.CRYSTAL_WALL:
      drawWallBlock(ctx, '#183754', '#58b4e8', '#2a5f8a', '#0c1f33', ['#7dd3fc', '#bae6fd'], 195 + v);
      break;

    case TileType.SCARLET_WORKBENCH:
      drawWorkbench(ctx, '#7f1d1d', '#dc2626', '#ef4444', '#fca5a5', '#facc15');
      applyPixelOutline(c);
      break;
    case TileType.OCTARINE_WORKBENCH:
      drawWorkbench(ctx, '#0c4a6e', '#0284c7', '#38bdf8', '#bae6fd', '#f8fafc');
      applyPixelOutline(c);
      break;
    case TileType.GALAXITE_WORKBENCH:
      drawWorkbench(ctx, '#4c1d95', '#7c3aed', '#a855f7', '#e9d5ff', '#38bdf8');
      applyPixelOutline(c);
      break;
    case TileType.SOLARITE_WORKBENCH:
      drawWorkbench(ctx, '#854d0e', '#ca8a04', '#facc15', '#fef9c3', '#38bdf8');
      applyPixelOutline(c);
      break;
    case TileType.SCARLET_ANVIL:
      drawAnvil(ctx, '#dc2626', '#fca5a5', '#991b1b');
      applyPixelOutline(c);
      break;
    case TileType.OCTARINE_ANVIL:
      drawAnvil(ctx, '#0284c7', '#bae6fd', '#075985');
      applyPixelOutline(c);
      break;
    case TileType.GALAXITE_ANVIL:
      drawAnvil(ctx, '#9333ea', '#e9d5ff', '#581c87');
      applyPixelOutline(c);
      break;
    case TileType.SOLARITE_ANVIL:
      drawAnvil(ctx, '#eab308', '#fef9c3', '#854d0e');
      applyPixelOutline(c);
      break;
    case TileType.FURY_FORGE: {
      // Base crimson forge body (preserved silhouette & colors)
      px(ctx, 2, 2, '#450a0a', 12, 13);
      px(ctx, 3, 1, '#b91c1c', 10, 3);
      if (v === 0) {
        // Unlit / idle dark forge chamber
        px(ctx, 4, 7, '#0f172a', 8, 7);
        px(ctx, 5, 8, '#090305', 6, 6);
        px(ctx, 5, 13, '#270909', 6, 1);
      } else if (v === 5) {
        // Completed with uncollected output: steady weak orange ember afterglow inside dark chamber (no flame)
        px(ctx, 4, 7, '#0f172a', 8, 7);
        px(ctx, 5, 8, '#2a0d0a', 6, 6);
        px(ctx, 5, 10, '#9a3412', 6, 4);
        px(ctx, 5, 11, '#ea580c', 6, 3);
        px(ctx, 6, 12, '#fb923c', 4, 1);
      } else {
        // Actively smelting: most intense roaring molten red/orange/gold flame
        const f = v - 1;
        px(ctx, 4, 6, '#dc2626', 8, 1);
        px(ctx, 4, 7, '#450a0a', 8, 7);
        px(ctx, 5, 8, '#dc2626', 6, 6);
        if (f === 0) {
          px(ctx, 5, 7, '#ef4444', 6, 6);
          px(ctx, 5, 8, '#f97316', 6, 5);
          px(ctx, 6, 7, '#fb923c', 4, 2);
          px(ctx, 6, 9, '#fde047', 4, 4);
          px(ctx, 7, 10, '#fef9c3', 2, 3);
        } else if (f === 1) {
          px(ctx, 5, 7, '#dc2626', 5, 6);
          px(ctx, 5, 8, '#f97316', 6, 5);
          px(ctx, 5, 7, '#fb923c', 3, 2);
          px(ctx, 6, 9, '#fde047', 4, 4);
          px(ctx, 6, 8, '#fef08a', 2, 2);
        } else if (f === 2) {
          px(ctx, 5, 7, '#ef4444', 6, 6);
          px(ctx, 5, 8, '#fb923c', 6, 5);
          px(ctx, 6, 8, '#fef08a', 4, 5);
          px(ctx, 7, 9, '#fef9c3', 2, 4);
        } else {
          px(ctx, 6, 7, '#dc2626', 5, 6);
          px(ctx, 5, 8, '#f97316', 6, 5);
          px(ctx, 8, 7, '#fb923c', 3, 2);
          px(ctx, 6, 9, '#fde047', 4, 4);
          px(ctx, 8, 8, '#fef08a', 2, 2);
        }
        px(ctx, 5, 13, '#fde047', 6, 1);
        px(ctx, 7, 1, f % 2 === 0 ? '#ef4444' : '#fb923c', 2, 1);
      }
      applyPixelOutline(c);
      break;
    }
    case TileType.GLASS_SMELTER: {
      // Base blue/cyan glass kiln body (preserved silhouette & colors)
      px(ctx, 2, 2, '#0c4a6e', 12, 13);
      px(ctx, 3, 1, '#38bdf8', 10, 3);
      if (v === 0) {
        // Unlit / idle dark glass kiln chamber
        px(ctx, 4, 7, '#082f49', 8, 7);
        px(ctx, 5, 8, '#041726', 6, 6);
        px(ctx, 5, 13, '#0c4a6e', 6, 1);
      } else if (v === 5) {
        // Completed with uncollected output: steady weak orange ember afterglow inside blue kiln chamber (no flame)
        px(ctx, 4, 7, '#082f49', 8, 7);
        px(ctx, 5, 8, '#1d161b', 6, 6);
        px(ctx, 5, 10, '#9a3412', 6, 4);
        px(ctx, 5, 11, '#ea580c', 6, 3);
        px(ctx, 6, 12, '#fb923c', 4, 1);
      } else {
        // Actively smelting: warm red/orange/yellow kiln flame inside preserved blue/cyan exterior
        const f = v - 1;
        px(ctx, 4, 6, '#0284c7', 8, 1);
        px(ctx, 4, 7, '#450a0a', 8, 7);
        px(ctx, 5, 8, '#dc2626', 6, 6);
        if (f === 0) {
          px(ctx, 5, 8, '#ef4444', 6, 5);
          px(ctx, 5, 9, '#f97316', 6, 4);
          px(ctx, 6, 7, '#f97316', 4, 2);
          px(ctx, 6, 9, '#fde047', 4, 4);
          px(ctx, 7, 11, '#fef9c3', 2, 2);
        } else if (f === 1) {
          px(ctx, 5, 8, '#dc2626', 5, 5);
          px(ctx, 5, 9, '#f97316', 6, 4);
          px(ctx, 5, 8, '#fb923c', 3, 1);
          px(ctx, 6, 10, '#fde047', 4, 3);
          px(ctx, 6, 9, '#fef08a', 2, 2);
        } else if (f === 2) {
          px(ctx, 5, 7, '#ef4444', 6, 6);
          px(ctx, 5, 8, '#f97316', 6, 5);
          px(ctx, 7, 7, '#fb923c', 3, 1);
          px(ctx, 6, 9, '#fef08a', 4, 4);
          px(ctx, 7, 10, '#fef9c3', 2, 3);
        } else {
          px(ctx, 6, 8, '#dc2626', 5, 5);
          px(ctx, 5, 9, '#f97316', 6, 4);
          px(ctx, 8, 8, '#fb923c', 3, 1);
          px(ctx, 7, 10, '#fde047', 3, 3);
          px(ctx, 8, 9, '#fef9c3', 2, 2);
        }
        px(ctx, 5, 13, '#fb923c', 6, 1);
        px(ctx, 7, 1, f % 2 === 0 ? '#7dd3fc' : '#fb923c', 2, 1);
      }
      applyPixelOutline(c);
      break;
    }
    case TileType.GLASS_WORKBENCH:
      drawWorkbench(ctx, '#6b3e1e', '#9a5b2c', '#cffafe', '#22d3ee', '#ecfeff');
      applyPixelOutline(c);
      break;
    case TileType.TABLE_SAW:
      drawWorkbench(ctx, '#6b3e1e', '#9a5b2c', '#c98249', '#e2e8f0', '#94a3b8');
      px(ctx, 6, 1, '#cbd5e1', 4, 3);
      applyPixelOutline(c);
      break;
    case TileType.LABORATORY_TABLE:
      drawWorkbench(ctx, '#334155', '#64748b', '#94a3b8', '#22d3ee', '#4ade80');
      applyPixelOutline(c);
      break;
    case TileType.DISTILLERY_TABLE:
      drawWorkbench(ctx, '#78350f', '#b45309', '#d97706', '#facc15', '#38bdf8');
      applyPixelOutline(c);
      break;
    case TileType.PROFICIENT_JEWELRY_WORKBENCH:
      drawWorkbench(ctx, '#3b0764', '#6b21a8', '#a855f7', '#38bdf8', '#facc15');
      applyPixelOutline(c);
      break;
    case TileType.PAINTERS_TABLE:
      drawWorkbench(ctx, '#6b3e1e', '#9a5b2c', '#e2e8f0', '#ef4444', '#38bdf8');
      px(ctx, 8, 4, '#facc15', 2, 2);
      applyPixelOutline(c);
      break;
    case TileType.LOOM:
      drawWorkbench(ctx, '#5c3419', '#8f5830', '#cbd5e1', '#f8fafc', '#f43f5e');
      applyPixelOutline(c);
      break;
    case TileType.FISHING_WORKBENCH:
      drawWorkbench(ctx, '#1e3a5f', '#0284c7', '#38bdf8', '#f97316', '#facc15');
      applyPixelOutline(c);
      break;
    case TileType.LIVESTOCK_WORKBENCH:
      drawWorkbench(ctx, '#5c3419', '#8f5830', '#a86b3d', '#fde047', '#4ade80');
      applyPixelOutline(c);
      break;
    case TileType.MUSIC_WORKBENCH:
      drawWorkbench(ctx, '#6b3e1e', '#b45309', '#facc15', '#fef08a', '#38bdf8');
      applyPixelOutline(c);
      break;
    case TileType.ELECTRONICS_TABLE:
      drawWorkbench(ctx, '#1e293b', '#334155', '#475569', '#dc2626', '#22d3ee');
      applyPixelOutline(c);
      break;
    case TileType.AUTOMATION_TABLE:
      drawWorkbench(ctx, '#334155', '#475569', '#94a3b8', '#eab308', '#38bdf8');
      applyPixelOutline(c);
      break;
    case TileType.ADVANCED_AUTOMATION_TABLE:
      drawWorkbench(ctx, '#3b0764', '#581c87', '#9333ea', '#38bdf8', '#facc15');
      applyPixelOutline(c);
      break;
    case TileType.RAILWAY_FORGE:
      drawWorkbench(ctx, '#334155', '#475569', '#64748b', '#ea580c', '#cbd5e1');
      applyPixelOutline(c);
      break;
    case TileType.KEY_CASTING_TABLE:
      drawWorkbench(ctx, '#475569', '#64748b', '#94a3b8', '#facc15', '#38bdf8');
      applyPixelOutline(c);
      break;
    case TileType.BOAT_WORKBENCH:
      drawWorkbench(ctx, '#0c4a6e', '#78350f', '#b45309', '#38bdf8', '#f8fafc');
      applyPixelOutline(c);
      break;
    case TileType.GO_KART_WORKBENCH:
      drawWorkbench(ctx, '#1e293b', '#dc2626', '#94a3b8', '#facc15', '#38bdf8');
      applyPixelOutline(c);
      break;
    case TileType.SALVAGE_STATION:
      drawWorkbench(ctx, '#451a03', '#78350f', '#64748b', '#f97316', '#e2e8f0');
      applyPixelOutline(c);
      break;
    case TileType.UPGRADE_STATION:
      drawWorkbench(ctx, '#1e1b4b', '#4338ca', '#818cf8', '#facc15', '#22d3ee');
      applyPixelOutline(c);
      break;
    case TileType.CARTOGRAPHY_TABLE:
      drawWorkbench(ctx, '#6b3e1e', '#9a5b2c', '#fef3c7', '#38bdf8', '#ef4444');
      applyPixelOutline(c);
      break;
    case TileType.EGG_INCUBATOR:
      px(ctx, 3, 4, '#334155', 10, 10);
      px(ctx, 5, 3, '#38bdf8', 6, 7);
      px(ctx, 6, 5, '#fef08a', 4, 4);
      applyPixelOutline(c);
      break;
    case TileType.VALENTINE_WORKBENCH:
      drawWorkbench(ctx, '#881337', '#e11d48', '#fda4af', '#fff1f2', '#facc15');
      applyPixelOutline(c);
      break;
    case TileType.EASTER_WORKBENCH:
      drawWorkbench(ctx, '#166534', '#22c55e', '#fef08a', '#f472b6', '#38bdf8');
      applyPixelOutline(c);
      break;
    case TileType.FESTIVE_WORKBENCH:
      drawWorkbench(ctx, '#14532d', '#dc2626', '#f8fafc', '#facc15', '#22c55e');
      applyPixelOutline(c);
      break;
    case TileType.SAMHAIN_WORKBENCH:
      drawWorkbench(ctx, '#3b0764', '#ea580c', '#a855f7', '#facc15', '#fb923c');
      applyPixelOutline(c);
      break;
    case TileType.HYDRA_ALTAR:
      drawWorkbench(ctx, '#1e293b', '#334155', '#38bdf8', '#facc15', '#22d3ee');
      px(ctx, 6, 3, '#a855f7', 4, 3);
      px(ctx, 7, 4, '#67e8f9', 2, 2);
      applyPixelOutline(c);
      break;

    case TileType.SCARLET_FLOOR:
      drawSimpleFloor(ctx, '#991b1b', '#5c1010', '#dc2626');
      break;
    case TileType.SCARLET_WALL:
      drawWallBlock(ctx, '#5c1010', '#ef4444', '#991b1b', '#2b0505', ['#b91c1c'], 201);
      break;
    case TileType.SCARLET_BRIDGE:
      drawBridge(ctx, '#450a0a', '#b91c1c', '#ef4444');
      break;
    case TileType.SCARLET_DOOR_CLOSED:
      drawDoor(ctx, '#7f1d1d', '#dc2626', '#facc15', false);
      applyPixelOutline(c);
      break;
    case TileType.SCARLET_DOOR_OPEN:
      drawDoor(ctx, '#7f1d1d', '#dc2626', '#facc15', true);
      applyPixelOutline(c);
      break;
    case TileType.CORAL_FLOOR:
      drawSimpleFloor(ctx, '#be4b6e', '#7a2943', '#e07b9b');
      break;
    case TileType.CORAL_WALL:
      drawWallBlock(ctx, '#7a2943', '#f472b6', '#be4b6e', '#3d101f', ['#db6b8e'], 205);
      break;
    case TileType.CORAL_BRIDGE:
      drawBridge(ctx, '#5c1d31', '#db6b8e', '#f9a8d4');
      break;
    case TileType.CORAL_DOOR_CLOSED:
      drawDoor(ctx, '#7a2943', '#db6b8e', '#bae6fd', false);
      applyPixelOutline(c);
      break;
    case TileType.CORAL_DOOR_OPEN:
      drawDoor(ctx, '#7a2943', '#db6b8e', '#bae6fd', true);
      applyPixelOutline(c);
      break;
    case TileType.GALAXITE_FLOOR:
      drawSimpleFloor(ctx, '#4c1d95', '#2e1065', '#7c3aed');
      break;
    case TileType.GALAXITE_WALL:
      drawWallBlock(ctx, '#2e1065', '#c084fc', '#6b21a8', '#150633', ['#9333ea'], 209);
      break;
    case TileType.GALAXITE_BRIDGE:
      drawBridge(ctx, '#2e1065', '#7c3aed', '#a855f7');
      break;
    case TileType.GALAXITE_DOOR_CLOSED:
      drawDoor(ctx, '#3b0764', '#9333ea', '#38bdf8', false);
      applyPixelOutline(c);
      break;
    case TileType.GALAXITE_DOOR_OPEN:
      drawDoor(ctx, '#3b0764', '#9333ea', '#38bdf8', true);
      applyPixelOutline(c);
      break;
    case TileType.GLEAM_FLOOR:
      drawSimpleFloor(ctx, '#0284c7', '#075985', '#38bdf8');
      break;
    case TileType.GLEAM_WALL:
      drawWallBlock(ctx, '#075985', '#7dd3fc', '#0284c7', '#042f47', ['#38bdf8'], 213);
      break;
    case TileType.GLEAM_BRIDGE:
      drawBridge(ctx, '#0c4a6e', '#0ea5e9', '#7dd3fc');
      break;
    case TileType.GLEAM_DOOR_CLOSED:
      drawDoor(ctx, '#075985', '#38bdf8', '#fef08a', false);
      applyPixelOutline(c);
      break;
    case TileType.GLEAM_DOOR_OPEN:
      drawDoor(ctx, '#075985', '#38bdf8', '#fef08a', true);
      applyPixelOutline(c);
      break;
    case TileType.GLASS_WALL:
      drawWallBlock(ctx, '#67e8f9', '#ecfeff', '#22d3ee', '#0e7490', ['#a5f3fc'], 217);
      break;
    case TileType.GLASS_FLOOR:
      drawSimpleFloor(ctx, '#67e8f9', '#0e7490', '#cffafe');
      break;
    case TileType.GLASS_BRIDGE:
      drawBridge(ctx, '#0e7490', '#67e8f9', '#cffafe');
      break;
    case TileType.DRILL:
      px(ctx, 2, 4, '#334155', 10, 8);
      px(ctx, 12, 6, '#facc15', 3, 4);
      px(ctx, 4, 6, '#38bdf8', 4, 4);
      applyPixelOutline(c);
      break;
    case TileType.CONVEYOR_BELT:
      px(ctx, 1, 2, '#1e293b', 14, 12);
      px(ctx, 3, 4, '#475569', 10, 8);
      px(ctx, 6, 6, '#facc15', 4, 4);
      applyPixelOutline(c);
      break;
    case TileType.ROBOT_ARM:
      px(ctx, 4, 10, '#334155', 8, 4);
      px(ctx, 7, 4, '#eab308', 2, 7);
      px(ctx, 9, 3, '#38bdf8', 4, 3);
      applyPixelOutline(c);
      break;
    case TileType.SPRINKLER:
      px(ctx, 5, 5, '#0284c7', 6, 6);
      px(ctx, 7, 3, '#bae6fd', 2, 10);
      px(ctx, 3, 7, '#bae6fd', 10, 2);
      applyPixelOutline(c);
      break;
    case TileType.GENERATOR:
      px(ctx, 2, 3, '#334155', 12, 10);
      px(ctx, 4, 5, '#22d3ee', 8, 6);
      px(ctx, 6, 6, '#fef08a', 4, 4);
      applyPixelOutline(c);
      break;
    case TileType.ELECTRICAL_WIRE:
      px(ctx, 2, 7, '#dc2626', 12, 2);
      px(ctx, 7, 2, '#ef4444', 2, 12);
      px(ctx, 6, 6, '#facc15', 4, 4);
      break;
    case TileType.LEVER:
      px(ctx, 4, 9, '#475569', 8, 4);
      px(ctx, 7, 3, '#ef4444', 2, 7);
      px(ctx, 6, 2, '#fca5a5', 4, 2);
      applyPixelOutline(c);
      break;
    case TileType.ELECTRICAL_DOOR_CLOSED:
      drawDoor(ctx, '#334155', '#64748b', '#ef4444', false);
      applyPixelOutline(c);
      break;
    case TileType.ELECTRICAL_DOOR_OPEN:
      drawDoor(ctx, '#334155', '#64748b', '#22c55e', true);
      applyPixelOutline(c);
      break;
    case TileType.RAIL:
      px(ctx, 2, 0, '#94a3b8', 2, 16);
      px(ctx, 12, 0, '#94a3b8', 2, 16);
      px(ctx, 1, 3, '#78350f', 14, 2);
      px(ctx, 1, 11, '#78350f', 14, 2);
      break;
    case TileType.PORTAL:
    case TileType.WAYPOINT:
      px(ctx, 2, 2, '#1e293b', 12, 12);
      px(ctx, 4, 4, tile === TileType.PORTAL ? '#a855f7' : '#0284c7', 8, 8);
      px(ctx, 6, 6, tile === TileType.PORTAL ? '#f3e8ff' : '#bae6fd', 4, 4);
      applyPixelOutline(c);
      break;
    case TileType.GALAXITE_TRAP:
      px(ctx, 2, 4, '#3b0764', 12, 9);
      px(ctx, 3, 3, '#e9d5ff', 2, 4);
      px(ctx, 7, 3, '#e9d5ff', 2, 4);
      px(ctx, 11, 3, '#e9d5ff', 2, 4);
      px(ctx, 5, 8, '#c084fc', 2, 4);
      px(ctx, 9, 8, '#c084fc', 2, 4);
      applyPixelOutline(c);
      break;
    case TileType.RUG:
    case TileType.HEART_RUG:
    case TileType.EERIE_RUG:
      px(ctx, 1, 2, tile === TileType.HEART_RUG ? '#e11d48' : tile === TileType.EERIE_RUG ? '#581c87' : '#b91c1c', 14, 12);
      px(ctx, 3, 4, tile === TileType.HEART_RUG ? '#fda4af' : tile === TileType.EERIE_RUG ? '#a855f7' : '#facc15', 10, 8);
      break;
    case TileType.PET_BED:
    case TileType.FLOOR_PILLOW:
      px(ctx, 2, 4, '#b45309', 12, 9);
      px(ctx, 4, 6, '#38bdf8', 8, 5);
      applyPixelOutline(c);
      break;
    case TileType.FEEDING_TRAY:
      px(ctx, 3, 6, '#64748b', 10, 6);
      px(ctx, 4, 7, '#f97316', 8, 3);
      applyPixelOutline(c);
      break;
    case TileType.EASTER_MEADOW_STOOL:
    case TileType.EERIE_STOOL:
      px(ctx, 4, 5, tile === TileType.EASTER_MEADOW_STOOL ? '#4ade80' : '#7c3aed', 8, 3);
      px(ctx, 5, 8, '#78350f', 2, 5);
      px(ctx, 9, 8, '#78350f', 2, 5);
      applyPixelOutline(c);
      break;
    case TileType.EASTER_MEADOW_TABLE:
    case TileType.FESTIVE_TABLE:
    case TileType.EERIE_TABLE:
      px(ctx, 1, 3, tile === TileType.FESTIVE_TABLE ? '#dc2626' : tile === TileType.EERIE_TABLE ? '#581c87' : '#22c55e', 14, 5);
      px(ctx, 2, 8, '#78350f', 2, 6);
      px(ctx, 12, 8, '#78350f', 2, 6);
      applyPixelOutline(c);
      break;
    case TileType.EASTER_PEDESTAL:
      px(ctx, 4, 3, '#fde047', 8, 3);
      px(ctx, 5, 6, '#f472b6', 6, 5);
      px(ctx, 3, 11, '#22c55e', 10, 3);
      applyPixelOutline(c);
      break;
    case TileType.WINTER_TREE:
      px(ctx, 7, 11, '#78350f', 2, 4);
      px(ctx, 3, 8, '#15803d', 10, 4);
      px(ctx, 4, 5, '#16a34a', 8, 4);
      px(ctx, 6, 2, '#22c55e', 4, 4);
      px(ctx, 7, 1, '#facc15', 2, 2);
      applyPixelOutline(c);
      break;
    case TileType.EERIE_DRESSER:
      px(ctx, 2, 2, '#3b0764', 12, 12);
      px(ctx, 3, 3, '#6b21a8', 10, 4);
      px(ctx, 3, 8, '#581c87', 10, 4);
      px(ctx, 7, 4, '#f97316', 2, 1);
      px(ctx, 7, 9, '#f97316', 2, 1);
      applyPixelOutline(c);
      break;
    case TileType.GALAXITE_TURRET:
      px(ctx, 3, 10, '#4c1d95', 10, 4);
      px(ctx, 4, 5, '#7e22ce', 8, 6);
      px(ctx, 5, 3, '#c084fc', 6, 3);
      px(ctx, 7, 4, '#38bdf8', 2, 2);
      px(ctx, 11, 6, '#e9d5ff', 3, 2);
      applyPixelOutline(c);
      break;
    case TileType.CRUDE_DRILL:
      px(ctx, 2, 6, '#78350f', 7, 6);
      px(ctx, 4, 7, '#a1622b', 4, 4);
      px(ctx, 9, 7, '#94a3b8', 3, 4);
      px(ctx, 12, 8, '#e2e8f0', 2, 2);
      applyPixelOutline(c);
      break;
    case TileType.ITEM_COLLECTOR:
      px(ctx, 3, 4, '#075985', 10, 9);
      px(ctx, 4, 5, '#0284c7', 8, 7);
      px(ctx, 6, 3, '#7dd3fc', 4, 2);
      px(ctx, 6, 7, '#facc15', 4, 3);
      applyPixelOutline(c);
      break;
    case TileType.PRESSURE_PLATE:
      drawSimpleFloor(ctx, '#475569', '#334155', '#64748b');
      px(ctx, 3, 4, '#b45309', 10, 8);
      px(ctx, 4, 5, '#f97316', 8, 6);
      px(ctx, 6, 7, '#fef08a', 4, 2);
      break;
    case TileType.LAMP:
      px(ctx, 5, 11, '#334155', 6, 3);
      px(ctx, 7, 7, '#475569', 2, 4);
      px(ctx, 5, 3, '#fef08a', 6, 4);
      px(ctx, 6, 4, '#ffffff', 4, 2);
      applyPixelOutline(c);
      break;
    case TileType.PLANTER_BOX:
      px(ctx, 2, 4, '#78350f', 12, 10);
      px(ctx, 3, 5, '#57361d', 10, 7);
      px(ctx, 5, 6, '#22c55e', 2, 3);
      px(ctx, 9, 7, '#4ade80', 2, 2);
      applyPixelOutline(c);
      break;
    case TileType.STONE_STOOL:
      px(ctx, 4, 5, '#94a3b8', 8, 3);
      px(ctx, 5, 8, '#64748b', 2, 5);
      px(ctx, 9, 8, '#64748b', 2, 5);
      applyPixelOutline(c);
      break;
    case TileType.STONE_TABLE:
      px(ctx, 1, 3, '#94a3b8', 14, 5);
      px(ctx, 2, 4, '#cbd5e1', 12, 2);
      px(ctx, 2, 8, '#64748b', 3, 6);
      px(ctx, 11, 8, '#64748b', 3, 6);
      applyPixelOutline(c);
      break;
    case TileType.MEADOW_FLOOR:
      drawSimpleFloor(ctx, '#4d7c0f', '#3f6212', '#84cc16');
      px(ctx, 3 + (variant % 3) * 3, 4, '#a3e635', 2, 1);
      px(ctx, 10 - (variant % 2) * 3, 11, '#bef264', 1, 2);
      break;
    case TileType.MEADOW_WALL:
      drawWallBlock(ctx, '#4d7c0f', '#84cc16', '#65a30d', '#365314', ['#a3e635', '#78350f'], 221 + variant);
      break;
    case TileType.STRAW_BALE_WALL:
      drawWallBlock(ctx, '#ca8a04', '#fef08a', '#eab308', '#854d0e', ['#fde047', '#a16207'], 225 + variant);
      break;
    case TileType.WOVEN_STRAW_FLOOR:
      drawSimpleFloor(ctx, '#d97706', '#92400e', '#fcd34d');
      px(ctx, 3, 4, '#fde68a', 4, 2);
      px(ctx, 9, 10, '#fde68a', 4, 2);
      break;
    case TileType.LIT_FLOOR:
      drawSimpleFloor(ctx, '#0e7490', '#164e63', '#67e8f9');
      px(ctx, 5, 5, '#fef08a', 6, 6);
      px(ctx, 6, 6, '#ffffff', 4, 4);
      break;
    case TileType.DECORATIVE_TORCH:
      px(ctx, 7, 7, '#92400e', 2, 7);
      px(ctx, 5, 6, '#facc15', 6, 2);
      px(ctx, 6, 2, '#fb923c', 4, 4);
      px(ctx, 7, 3, '#fef08a', 2, 2);
      applyPixelOutline(c);
      break;
    case TileType.DIG_SPOT:
      drawSpeckled(ctx, '#d4b475', ['#c29f5f', '#e5c88a', '#b38e4f'], 119 + v * 3, 0.25);
      // Distinct X-mark digging spot
      for (let k = 3; k <= 12; k++) {
        px(ctx, k, k, '#5c3c16', 2, 2);
        px(ctx, 15 - k - 1, k, '#5c3c16', 2, 2);
      }
      px(ctx, 7, 7, '#a16207', 2, 2);
      break;
    case TileType.SLIME_GROUND:
      drawSpeckled(ctx, '#7d553a', ['#6e4931', '#8b6043'], 301 + v * 5, 0.2);
      px(ctx, 2, 3, '#c2410c', 12, 10);
      px(ctx, 3, 2, '#ea580c', 10, 11);
      px(ctx, 4, 4, '#f97316', 8, 7);
      px(ctx, 5 + (v % 2) * 3, 5, '#fdba74', 2, 2);
      px(ctx, 10 - (v % 2) * 2, 9, '#fb923c', 2, 1);
      break;
    case TileType.FLOOR_FIRE: {
      const f = v % 4;
      px(ctx, 1, 11, '#7f1d1d', 14, 4);
      px(ctx, 2, 8, '#dc2626', 12, 6);
      px(ctx, 3 + (f % 2), 4, '#f97316', 10, 8);
      px(ctx, 5 + ((f + 1) % 2), 2, '#facc15', 6, 7);
      px(ctx, 6, 5, '#fef08a', 4, 5);
      px(ctx, 3, 2 + (f % 2), '#fb923c', 2, 3);
      px(ctx, 11, 3 + ((f + 1) % 2), '#facc15', 2, 3);
      break;
    }
    case TileType.THRONE_WALL:
      drawWallBlock(ctx, '#111827', '#475569', '#1e293b', '#030712', ['#334155', '#64748b'], 311 + v);
      px(ctx, 4, 3, '#38bdf8', 2, 2);
      px(ctx, 10, 3, '#38bdf8', 2, 2);
      px(ctx, 6, 11, '#f59e0b', 4, 2);
      break;
    case TileType.GREAT_WALL:
      drawWallBlock(ctx, '#090d16', '#334155', '#172030', '#020617', ['#1e293b', '#0e7490'], 321 + v);
      px(ctx, 2, 2, '#0284c7', 12, 1);
      px(ctx, 7, 4, '#38bdf8', 2, 4);
      px(ctx, 3, 12, '#0284c7', 10, 1);
      break;
    case TileType.GLURCH_SIGIL:
      drawSimpleFloor(ctx, '#4d3a2c', '#3b2b20', '#634c3a');
      px(ctx, 2, 2, '#9a3412', 12, 12);
      px(ctx, 3, 3, '#c2410c', 10, 10);
      px(ctx, 5, 5, '#f97316', 6, 6);
      px(ctx, 6, 6, '#fdba74', 4, 4);
      break;
    case TileType.GHORM_SIGIL:
      drawSimpleFloor(ctx, '#38404d', '#282f3a', '#4b5563');
      px(ctx, 2, 2, '#7c2d12', 12, 12);
      px(ctx, 4, 4, '#b45309', 8, 8);
      px(ctx, 6, 6, '#0284c7', 4, 4);
      px(ctx, 7, 7, '#7dd3fc', 2, 2);
      break;
    case TileType.THRONE_CREST:
      // Square Forgotten Ruins stone pedestal emblem matching マルガズ.jpg
      px(ctx, 0, 0, '#1e293b', 16, 16);
      px(ctx, 1, 1, '#94a3b8', 14, 14);
      px(ctx, 2, 2, '#475569', 12, 12);
      px(ctx, 3, 3, '#cbd5e1', 10, 10);
      px(ctx, 4, 4, '#64748b', 8, 8);
      px(ctx, 6, 5, '#38bdf8', 4, 1);
      px(ctx, 6, 10, '#38bdf8', 4, 1);
      px(ctx, 7, 7, '#e2e8f0', 2, 2);
      break;
    case TileType.GLURCH_STATUE:
    case TileType.GHORM_STATUE:
    case TileType.MALUGAZ_STATUE:
      ctx.drawImage(getBossStatueSprite(tile, false, 0), 4, 4, 16, 16, 0, 0, 16, 16);
      break;
    case TileType.GLURCH_CHEST:
      px(ctx, 2, 4, '#7c2d12', 12, 10);
      px(ctx, 3, 5, '#ea580c', 10, 8);
      px(ctx, 3, 8, '#9a3412', 10, 1);
      px(ctx, 4, 4, '#fb923c', 3, 2);
      px(ctx, 7, 7, '#facc15', 2, 3);
      applyPixelOutline(c);
      break;
    case TileType.GHORM_CHEST:
      px(ctx, 2, 4, '#451a03', 12, 10);
      px(ctx, 3, 5, '#b45309', 10, 8);
      px(ctx, 3, 8, '#78350f', 10, 1);
      px(ctx, 6, 4, '#38bdf8', 4, 2);
      px(ctx, 7, 7, '#e0f2fe', 2, 3);
      applyPixelOutline(c);
      break;
    case TileType.MALUGAZ_CHEST:
      px(ctx, 2, 4, '#1e293b', 12, 10);
      px(ctx, 3, 5, '#475569', 10, 8);
      px(ctx, 3, 8, '#eab308', 10, 1);
      px(ctx, 6, 5, '#e2e8f0', 4, 2);
      px(ctx, 7, 7, '#ef4444', 2, 3);
      applyPixelOutline(c);
      break;
    case TileType.SLIME_OIL_TILE:
      px(ctx, 6, 2, '#92400e', 4, 2);
      px(ctx, 4, 4, '#cbd5e1', 8, 10);
      px(ctx, 5, 6, '#ea580c', 6, 7);
      px(ctx, 6, 7, '#fdba74', 2, 3);
      applyPixelOutline(c);
      break;
    case TileType.MYSTERIOUS_IDOL_TILE:
      px(ctx, 5, 11, '#78350f', 6, 3);
      px(ctx, 6, 4, '#eab308', 4, 7);
      px(ctx, 5, 5, '#fef08a', 6, 3);
      px(ctx, 7, 6, '#a855f7', 2, 2);
      applyPixelOutline(c);
      break;
    case TileType.GLURCH_FIGURINE_TILE:
      px(ctx, 3, 11, '#475569', 10, 3);
      px(ctx, 4, 5, '#ea580c', 8, 6);
      px(ctx, 5, 4, '#fb923c', 6, 5);
      px(ctx, 7, 8, '#6366f1', 2, 2);
      applyPixelOutline(c);
      break;
    default:
      drawSimpleFloor(ctx, '#475569', '#334155', '#64748b');
      break;
  }

  tileCache.set(key, c);
  return c;
}

/**
 * Iconic Ancient Core Shrine centerpiece (28x28 pixel art rendered ~48px on screen)
 * Inspired by the swirling glowing emerald-cyan Core monument in the reference images.
 */
export function getCoreShrineSprite(frame = 0): HTMLCanvasElement {
  const f = frame % 4;
  const key = `core_shrine_${f}`;
  const existing = tileCache.get(key);
  if (existing) return existing;

  const [c, ctx] = createCanvas(28, 28);
  // Outer carved dark slate monument base
  px(ctx, 2, 2, '#1e293b', 24, 24);
  px(ctx, 3, 3, '#334155', 22, 22);
  px(ctx, 5, 5, '#0f172a', 18, 18);
  // Corner glowing runes
  const runeCol = f % 2 === 0 ? '#38bdf8' : '#22d3ee';
  px(ctx, 3, 3, runeCol, 2, 2);
  px(ctx, 23, 3, runeCol, 2, 2);
  px(ctx, 3, 23, runeCol, 2, 2);
  px(ctx, 23, 23, runeCol, 2, 2);
  // Swirling emerald-cyan basin
  px(ctx, 6, 6, '#065f46', 16, 16);
  px(ctx, 7, 7, '#0d9488', 14, 14);
  px(ctx, 8, 9, '#14b8a6', 12, 11);
  // Rotating spiral energy arms
  const shift = f === 0 ? 0 : f === 1 ? 1 : f === 2 ? 0 : -1;
  px(ctx, 9 + shift, 8, '#22d3ee', 10, 3);
  px(ctx, 8, 11 - shift, '#38bdf8', 3, 7);
  px(ctx, 17, 10 + shift, '#38bdf8', 3, 7);
  // Radiant Core Crystal center
  px(ctx, 10, 11, '#0ea5e9', 8, 8);
  px(ctx, 11, 12, '#67e8f9', 6, 6);
  px(ctx, 12, 13, '#ecfeff', 4, 4);
  applyPixelOutline(c, '#090d16');

  tileCache.set(key, c);
  return c;
}

export function getCropSprite(type: CropType, stage: 0 | 1 | 2): HTMLCanvasElement {
  const key = `crop_${type}_${stage}`;
  const existing = tileCache.get(key);
  if (existing) return existing;
  const [c, ctx] = createCanvas(16, 16);

  if (type === CropType.HEART_BERRY) {
    if (stage === 0) {
      px(ctx, 6, 11, '#22c55e', 4, 3);
    } else if (stage === 1) {
      px(ctx, 5, 8, '#16a34a', 6, 5);
      px(ctx, 7, 6, '#4ade80', 2, 3);
    } else {
      px(ctx, 4, 7, '#15803d', 8, 7);
      px(ctx, 5, 5, '#22c55e', 6, 5);
      px(ctx, 5, 7, '#ef4444', 3, 3);
      px(ctx, 9, 8, '#ef4444', 3, 3);
      px(ctx, 6, 7, '#fca5a5', 1, 1);
    }
    applyPixelOutline(c, '#142410');
  } else if (type === CropType.GLOW_TULIP) {
    if (stage === 0) {
      px(ctx, 7, 11, '#22c55e', 2, 3);
      px(ctx, 6, 10, '#38bdf8', 4, 2);
    } else if (stage === 1) {
      px(ctx, 7, 8, '#16a34a', 2, 6);
      px(ctx, 5, 5, '#0ea5e9', 6, 4);
    } else {
      px(ctx, 7, 8, '#16a34a', 2, 6);
      px(ctx, 5, 11, '#22c55e', 6, 2);
      px(ctx, 4, 3, '#0284c7', 8, 5);
      px(ctx, 5, 2, '#38bdf8', 6, 4);
      px(ctx, 6, 3, '#bae6fd', 4, 2);
    }
    applyPixelOutline(c, '#0a1929');
  } else {
    // BOMB_PEPPER & additional Core Keeper crops
    if (stage === 0) {
      px(ctx, 7, 11, '#22c55e', 2, 3);
    } else if (stage === 1) {
      px(ctx, 5, 7, '#16a34a', 6, 6);
      px(ctx, 6, 9, type === CropType.CARROCK ? '#f97316' : type === CropType.PUFFUNGI ? '#a855f7' : type === CropType.PINEGRAPPLE ? '#eab308' : type === CropType.LUNACORN ? '#818cf8' : '#f97316', 3, 3);
    } else {
      if (type === CropType.CARROCK) {
        px(ctx, 5, 3, '#16a34a', 6, 5);
        px(ctx, 6, 7, '#ea580c', 4, 6);
        px(ctx, 7, 8, '#fdba74', 2, 3);
      } else if (type === CropType.PUFFUNGI) {
        px(ctx, 6, 8, '#e2e8f0', 4, 5);
        px(ctx, 3, 4, '#9333ea', 10, 5);
        px(ctx, 5, 5, '#e9d5ff', 2, 2);
      } else if (type === CropType.PEWPAYA) {
        px(ctx, 6, 3, '#16a34a', 4, 3);
        px(ctx, 4, 6, '#f43f5e', 8, 7);
        px(ctx, 6, 8, '#fda4af', 3, 2);
      } else if (type === CropType.PINEGRAPPLE) {
        px(ctx, 5, 2, '#15803d', 6, 4);
        px(ctx, 4, 6, '#eab308', 8, 7);
        px(ctx, 6, 8, '#fef08a', 3, 3);
      } else if (type === CropType.BLOAT_OAT) {
        px(ctx, 5, 4, '#ca8a04', 2, 9);
        px(ctx, 9, 4, '#ca8a04', 2, 9);
        px(ctx, 4, 3, '#fde047', 4, 4);
        px(ctx, 8, 3, '#fde047', 4, 4);
      } else if (type === CropType.GRUMPKIN) {
        px(ctx, 7, 3, '#15803d', 2, 3);
        px(ctx, 3, 6, '#ea580c', 10, 7);
        px(ctx, 6, 7, '#fdba74', 4, 4);
      } else if (type === CropType.SUNRICE) {
        px(ctx, 6, 4, '#eab308', 4, 9);
        px(ctx, 4, 3, '#fef08a', 8, 4);
      } else if (type === CropType.LUNACORN) {
        px(ctx, 6, 4, '#4338ca', 4, 9);
        px(ctx, 5, 3, '#c7d2fe', 6, 5);
      } else {
        px(ctx, 4, 6, '#15803d', 8, 6);
        px(ctx, 5, 8, '#ea580c', 5, 5);
        px(ctx, 6, 9, '#fbbf24', 2, 2);
        px(ctx, 10, 7, '#dc2626', 3, 4);
      }
    }
    applyPixelOutline(c, '#291208');
  }

  tileCache.set(key, c);
  return c;
}

export function getPlayerSprite(facingX: number, facingY: number, walkPhase: number): HTMLCanvasElement {
  const dir = Math.abs(facingX) > Math.abs(facingY) ? (facingX >= 0 ? 'R' : 'L') : facingY >= 0 ? 'D' : 'U';
  const step = Math.floor(walkPhase) % 2;
  const key = `player_${dir}_${step}`;
  const existing = tileCache.get(key);
  if (existing) return existing;

  // 18x18 canvas allows crisp 1px dark outline without clipping helmet/boots
  const [c, ctx] = createCanvas(18, 18);
  // Boots
  px(ctx, 6, step === 0 ? 13 : 12, '#451a03', 2, 3);
  px(ctx, 10, step === 1 ? 13 : 12, '#451a03', 2, 3);
  // Explorer Cloak / Satchel
  if (dir === 'U') {
    px(ctx, 5, 8, '#78350f', 8, 5);
    px(ctx, 6, 9, '#a16207', 6, 3);
  } else if (dir === 'L') {
    px(ctx, 11, 8, '#78350f', 3, 5);
  } else if (dir === 'R') {
    px(ctx, 4, 8, '#78350f', 3, 5);
  }
  // Tunic
  px(ctx, 5, 8, '#0284c7', 8, 5);
  px(ctx, 6, 9, '#38bdf8', 6, 3);
  px(ctx, 6, 8, '#0369a1', 6, 1);
  // Belt & brass buckle
  px(ctx, 5, 12, '#78350f', 8, 1);
  px(ctx, 8, 12, '#facc15', 2, 1);
  // Head (2-head-tall chibi proportions)
  px(ctx, 5, 3, '#fed7aa', 8, 5);
  // Explorer Hood / Mining Helmet
  px(ctx, 4, 2, '#92400e', 10, 3);
  px(ctx, 5, 1, '#b45309', 8, 1);
  if (dir !== 'U') {
    px(ctx, 7, 2, '#fef08a', 4, 2); // headlamp lens
    px(ctx, 8, 2, '#ffffff', 2, 1);
  }
  // Eyes
  if (dir === 'D') {
    px(ctx, 6, 5, '#0f172a', 2, 2);
    px(ctx, 10, 5, '#0f172a', 2, 2);
  } else if (dir === 'L') {
    px(ctx, 5, 5, '#0f172a', 2, 2);
  } else if (dir === 'R') {
    px(ctx, 11, 5, '#0f172a', 2, 2);
  }

  applyPixelOutline(c, '#120d14');
  // Soft shadow underneath feet
  px(ctx, 5, 16, 'rgba(0,0,0,0.45)', 8, 2);

  tileCache.set(key, c);
  return c;
}

export function getMerchantSprite(frame: number): HTMLCanvasElement {
  const f = frame % 2;
  const key = `npc_bearded_merchant_${f}`;
  const existing = tileCache.get(key);
  if (existing) return existing;

  const [c, ctx] = createCanvas(18, 18);
  px(ctx, 5, 14, '#451a03', 3, 2);
  px(ctx, 10, 14, '#451a03', 3, 2);
  px(ctx, 3, 7, '#78350f', 3, 6);
  px(ctx, 12, 7, '#78350f', 3, 6);
  px(ctx, 5, 7, '#0f766e', 8, 7);
  px(ctx, 6, 8, '#14b8a6', 6, 4);
  px(ctx, 5, 11, '#92400e', 8, 2);
  px(ctx, 8, 11, '#facc15', 2, 2);
  px(ctx, 5, 3, '#fed7aa', 8, 5);
  px(ctx, 4, 2, '#b45309', 10, 3);
  px(ctx, 6, 1, '#d97706', 6, 1);
  px(ctx, 6, 5, '#0f172a', 2, 1);
  px(ctx, 10, 5, '#0f172a', 2, 1);
  px(ctx, 5, 6, '#e2e8f0', 8, 3 + f * 0);
  px(ctx, 6, 8, '#cbd5e1', 6, 2);
  px(ctx, 7, 10, '#e2e8f0', 4, 1);

  applyPixelOutline(c, '#120d14');
  px(ctx, 5, 16, 'rgba(0,0,0,0.45)', 8, 2);

  tileCache.set(key, c);
  return c;
}

export function getBossStatueSprite(
  tile: TileType.GLURCH_STATUE | TileType.GHORM_STATUE | TileType.MALUGAZ_STATUE,
  active: boolean,
  frame = 0
): HTMLCanvasElement {
  const f = active ? frame % 2 : 0;
  const key = `statue_${tile}_${active ? 1 : 0}_${f}`;
  const existing = tileCache.get(key);
  if (existing) return existing;

  const [c, ctx] = createCanvas(24, 24);
  // Stone altar pedestal
  px(ctx, 4, 14, '#1e293b', 16, 8);
  px(ctx, 5, 15, '#475569', 14, 6);
  px(ctx, 6, 13, '#64748b', 12, 3);
  if (active) {
    px(ctx, 7, 17, '#38bdf8', 10, 2);
    if (f === 1) px(ctx, 9, 17, '#e0f2fe', 6, 2);
  } else {
    px(ctx, 7, 17, '#0f172a', 10, 2);
  }

  if (tile === TileType.GLURCH_STATUE) {
    // Glurch dome sculpture
    px(ctx, 6, 5, active ? '#c2410c' : '#334155', 12, 9);
    px(ctx, 7, 4, active ? '#f97316' : '#475569', 10, 8);
    px(ctx, 9, 6, active ? '#fdba74' : '#64748b', 3, 2);
    px(ctx, 10, 9, active ? '#818cf8' : '#1e293b', 4, 3);
  } else if (tile === TileType.GHORM_STATUE) {
    // Ghorm horned larva bust
    px(ctx, 6, 5, active ? '#9a3412' : '#334155', 12, 9);
    px(ctx, 7, 4, active ? '#ea580c' : '#475569', 10, 7);
    px(ctx, 5, 3, active ? '#facc15' : '#64748b', 3, 4);
    px(ctx, 16, 3, active ? '#facc15' : '#64748b', 3, 4);
    px(ctx, 10, 5, active ? '#38bdf8' : '#1e293b', 4, 3);
  } else {
    // Malugaz crowned skull sculpture
    px(ctx, 7, 3, active ? '#eab308' : '#475569', 10, 3);
    px(ctx, 6, 6, active ? '#78350f' : '#334155', 12, 8);
    px(ctx, 8, 7, active ? '#0f172a' : '#1e293b', 8, 5);
    px(ctx, 9, 9, active ? '#ef4444' : '#475569', 2, 2);
    px(ctx, 13, 9, active ? '#ef4444' : '#475569', 2, 2);
  }

  applyPixelOutline(c, '#090d16');
  tileCache.set(key, c);
  return c;
}

export function getCloakedMerchantSprite(frame: number): HTMLCanvasElement {
  const f = frame % 2;
  const key = `npc_cloaked_merchant_${f}`;
  const existing = tileCache.get(key);
  if (existing) return existing;

  const [c, ctx] = createCanvas(18, 18);
  // Dark shadowed robes
  px(ctx, 4, 7, '#312e81', 10, 8);
  px(ctx, 5, 8, '#4338ca', 8, 6);
  // Purple/gold mysterious hood & scarf
  px(ctx, 4, 2, '#1e1b4b', 10, 6);
  px(ctx, 5, 1, '#3730a3', 8, 2);
  px(ctx, 6, 4, '#09090b', 6, 3);
  // Glowing golden eyes inside hood
  px(ctx, 7, 5, '#facc15', 1, 1);
  px(ctx, 10, 5, '#facc15', 1, 1);
  // Lantern / pouch at side
  px(ctx, 12, 10 + f, '#eab308', 2, 3);
  px(ctx, 5, 12, '#78350f', 8, 1);

  applyPixelOutline(c, '#090714');
  px(ctx, 5, 16, 'rgba(0,0,0,0.45)', 8, 2);
  tileCache.set(key, c);
  return c;
}

export function getGhormSegmentSprite(
  kind: 'HEAD' | 'BODY' | 'TAIL',
  enraged: boolean,
  frame: number
): HTMLCanvasElement {
  const f = frame % 2;
  const key = `ghorm_${kind}_${enraged ? 1 : 0}_${f}`;
  const existing = enemyCache.get(key);
  if (existing) return existing;

  // Facing RIGHT (+X), rotated smoothly along headingAngle in engine
  const [c, ctx] = createCanvas(40, 40);
  const rim = enraged ? '#111812' : '#5a1e0c';
  const shellDark = enraged ? '#1f2920' : '#7c2d12';
  const shellMid = enraged ? '#2e3b2e' : '#b44118';
  const shellHi = enraged ? '#445743' : '#d95b26';
  const spikeCol = enraged ? '#526850' : '#e07a3f';

  // Articulated dark spider-legs extending out to sides on HEAD & BODY
  if (kind !== 'TAIL') {
    const legShift = f === 0 ? 0 : 2;
    for (const lx of [10, 20, 29]) {
      px(ctx, lx - 1, 2 + legShift, '#0f172a', 3, 7);
      px(ctx, lx, 1 + legShift, '#334155', 2, 4);
      px(ctx, lx - 1, 31 - legShift, '#0f172a', 3, 7);
      px(ctx, lx, 35 - legShift, '#334155', 2, 4);
    }
  }

  if (kind === 'TAIL') {
    px(ctx, 4, 11, rim, 26, 18);
    px(ctx, 6, 12, shellDark, 23, 16);
    px(ctx, 8, 14, shellMid, 19, 12);
    px(ctx, 10, 15, shellHi, 12, 6);
    px(ctx, 1, 14, '#d6b89c', 5, 12); // pale tail ring
  } else if (kind === 'BODY') {
    px(ctx, 5, 7, rim, 30, 26);
    px(ctx, 7, 8, shellDark, 26, 24);
    px(ctx, 9, 10, shellMid, 22, 20);
    px(ctx, 12, 12, shellHi, 15, 12);
    // Segmented chitin crease & dorsal spikes
    px(ctx, 18, 9, rim, 2, 22);
    px(ctx, 14, 6, spikeCol, 3, 3);
    px(ctx, 24, 6, spikeCol, 3, 3);
    px(ctx, 14, 31, spikeCol, 3, 3);
    px(ctx, 24, 31, spikeCol, 3, 3);
  } else {
    // HEAD
    px(ctx, 6, 7, rim, 28, 26);
    px(ctx, 8, 8, shellDark, 24, 24);
    px(ctx, 10, 10, shellMid, 20, 20);
    px(ctx, 13, 13, shellHi, 14, 12);
    // Mandibles facing right (+X)
    px(ctx, 32, 11, '#0f172a', 5, 4);
    px(ctx, 32, 25, '#0f172a', 5, 4);
    px(ctx, 35, 13, '#64748b', 3, 2);
    px(ctx, 35, 25, '#64748b', 3, 2);
    // Iconic Glowing Blue Forehead Crystal Crest (ゴーム.jpg / ゴーム(1).jpg)
    px(ctx, 26, 16, '#1d4ed8', 7, 8);
    px(ctx, 27, 17, '#38bdf8', 5, 6);
    px(ctx, 28, 18, '#e0f2fe', 3, 4);
    // Dorsal spikes
    px(ctx, 15, 6, spikeCol, 3, 3);
    px(ctx, 15, 31, spikeCol, 3, 3);
  }

  applyPixelOutline(c, '#0a0709');
  enemyCache.set(key, c);
  return c;
}

export function getMalugazSprite(phase: 1 | 2, frame: number): HTMLCanvasElement {
  const f = frame % 2;
  const key = `malugaz_p${phase}_${f}`;
  const existing = enemyCache.get(key);
  if (existing) return existing;

  const [c, ctx] = createCanvas(40, 40);
  const robeDark = phase === 2 ? '#4c0519' : '#451a03';
  const robeMid = phase === 2 ? '#7e22ce' : '#78350f';
  const robeTrim = phase === 2 ? '#f43f5e' : '#d97706';
  const armCol = phase === 2 ? '#3b0764' : '#1d4ed8';
  const armHi = phase === 2 ? '#a855f7' : '#3b82f6';
  const flameOuter = phase === 2 ? '#c084fc' : '#fb7185';
  const flameInner = phase === 2 ? '#fef08a' : '#fed7aa';

  // Flaming hands & blue arms held wide (matching マルガズ.jpg)
  px(ctx, 3, 14 + f, armCol, 7, 9);
  px(ctx, 4, 15 + f, armHi, 5, 6);
  px(ctx, 30, 14 + (1 - f), armCol, 7, 9);
  px(ctx, 31, 15 + (1 - f), armHi, 5, 6);
  // Hand fireballs
  px(ctx, 1, 16 + f, flameOuter, 5, 6);
  px(ctx, 2, 17 + f, flameInner, 3, 4);
  px(ctx, 34, 16 + (1 - f), flameOuter, 5, 6);
  px(ctx, 35, 17 + (1 - f), flameInner, 3, 4);

  // Horned stone shoulder pauldrons
  px(ctx, 7, 9, '#334155', 8, 7);
  px(ctx, 25, 9, '#334155', 8, 7);
  px(ctx, 9, 10, '#64748b', 4, 4);
  px(ctx, 27, 10, '#64748b', 4, 4);
  // Curved horns
  px(ctx, 6, 4, '#cbd5e1', 3, 6);
  px(ctx, 5, 2, '#f8fafc', 2, 3);
  px(ctx, 31, 4, '#cbd5e1', 3, 6);
  px(ctx, 33, 2, '#f8fafc', 2, 3);

  // Main hooded robe & gold runic front sash
  px(ctx, 11, 12, robeDark, 18, 22);
  px(ctx, 12, 13, robeMid, 16, 20);
  px(ctx, 17, 16, robeTrim, 6, 17);
  px(ctx, 18, 18, '#fef08a', 4, 2);
  px(ctx, 18, 22, '#fef08a', 4, 2);
  px(ctx, 18, 26, '#fef08a', 4, 2);

  // Hood & dark void face with glowing red eyes
  px(ctx, 13, 5, robeDark, 14, 13);
  px(ctx, 14, 6, robeMid, 12, 10);
  px(ctx, 16, 9, '#09090b', 8, 8);
  px(ctx, 17, 12, '#ef4444', 2, 2);
  px(ctx, 21, 12, '#ef4444', 2, 2);
  if (phase === 2) {
    px(ctx, 15, 2 + f, '#f97316', 10, 3);
    px(ctx, 17, 1 + f, '#fef08a', 6, 2);
  }

  applyPixelOutline(c, '#0a070d');
  enemyCache.set(key, c);
  return c;
}

export function getEnemySprite(type: EnemyType, frame: number): HTMLCanvasElement {
  const f = frame % 2;
  if (type === EnemyType.BOSS_MALUGAZ) {
    return getMalugazSprite(1, f);
  }
  if (type === EnemyType.BOSS_GHORM) {
    return getGhormSegmentSprite('HEAD', false, f);
  }
  const key = `${type}_${f}`;
  const existing = enemyCache.get(key);
  if (existing) return existing;

  const size = type === EnemyType.BOSS_GLURCH ? 48 : 18;
  const [c, ctx] = createCanvas(size, size);

  if (type === EnemyType.SLIME) {
    const squash = f === 0 ? 0 : 1;
    px(ctx, 4, 7 + squash, '#15803d', 10, 8 - squash);
    px(ctx, 5, 6 + squash, '#22c55e', 8, 7 - squash);
    px(ctx, 6, 7 + squash, '#86efac', 3, 2);
    px(ctx, 7, 7 + squash, '#dcfce7', 1, 1);
    px(ctx, 6, 10, '#052e16', 2, 2);
    px(ctx, 10, 10, '#052e16', 2, 2);
    applyPixelOutline(c, '#0a1f10');
    px(ctx, 4, 15, 'rgba(0,0,0,0.4)', 10, 2);
  } else if (type === EnemyType.SPORE_ARCHER) {
    px(ctx, 4, 3, '#9333ea', 10, 4);
    px(ctx, 6, 2, '#a855f7', 6, 2);
    px(ctx, 6, 4, '#f3e8ff', 2, 1);
    px(ctx, 6, 7, '#e2e8f0', 6, 4);
    px(ctx, 7, 8, '#ef4444', 1, 2);
    px(ctx, 10, 8, '#ef4444', 1, 2);
    px(ctx, 6, 11, '#64748b', 6, 4);
    px(ctx, 12, 7 + f, '#92400e', 2, 6);
    px(ctx, 11, 8 + f, '#e2e8f0', 1, 4);
    applyPixelOutline(c);
    px(ctx, 5, 15, 'rgba(0,0,0,0.4)', 8, 2);
  } else if (type === EnemyType.CAVELING) {
    // Forgotten Ruins Caveling Shaman with skull mask & blue-tipped staff
    px(ctx, 5, 7, '#581c87', 8, 8);
    px(ctx, 6, 8, '#7e22ce', 6, 6);
    px(ctx, 5, 3, '#e2e8f0', 8, 5);
    px(ctx, 6, 2, '#f8fafc', 6, 2);
    px(ctx, 6, 5, '#0f172a', 2, 2);
    px(ctx, 10, 5, '#0f172a', 2, 2);
    px(ctx, 13, 5 + f, '#78350f', 2, 10);
    px(ctx, 12, 3 + f, '#38bdf8', 4, 3);
    applyPixelOutline(c);
    px(ctx, 5, 15, 'rgba(0,0,0,0.4)', 8, 2);
  } else if (type === EnemyType.STONE_GOLEM) {
    px(ctx, 4, 3, '#64748b', 10, 11);
    px(ctx, 5, 4, '#94a3b8', 8, 3);
    px(ctx, 2, 6 + f, '#475569', 3, 6);
    px(ctx, 13, 6 + (1 - f), '#475569', 3, 6);
    px(ctx, 6, 7, '#f97316', 2, 2);
    px(ctx, 10, 7, '#f97316', 2, 2);
    px(ctx, 6, 14, '#334155', 2, 2);
    px(ctx, 10, 14, '#334155', 2, 2);
    applyPixelOutline(c);
    px(ctx, 4, 16, 'rgba(0,0,0,0.45)', 10, 2);
  } else if (type === EnemyType.CRYSTAL_SENTINEL) {
    px(ctx, 7, 2 + f, '#0891b2', 4, 12);
    px(ctx, 5, 5 + f, '#22d3ee', 8, 6);
    px(ctx, 7, 7 + f, '#fdf4ff', 4, 3);
    px(ctx, 3, 6 + (1 - f), '#a855f7', 2, 4);
    px(ctx, 13, 6 + (1 - f), '#a855f7', 2, 4);
    applyPixelOutline(c);
    px(ctx, 6, 15, 'rgba(0,0,0,0.35)', 6, 2);
  } else if (type === EnemyType.GLOW_BEETLE) {
    px(ctx, 5, 8, '#1e3a8a', 8, 6);
    px(ctx, 6, 7, '#0ea5e9', 6, 6);
    px(ctx, 7, 8, '#67e8f9', 4, 3);
    px(ctx, 8, 9, '#ecfeff', 2, 1);
    px(ctx, 4, 9 + f, '#38bdf8', 1, 2);
    px(ctx, 4, 12 - f, '#38bdf8', 1, 2);
    px(ctx, 13, 9 + (1 - f), '#38bdf8', 1, 2);
    px(ctx, 13, 12 - (1 - f), '#38bdf8', 1, 2);
    px(ctx, 6, 5 + f, '#7dd3fc', 1, 2);
    px(ctx, 11, 5 + f, '#7dd3fc', 1, 2);
    applyPixelOutline(c);
    px(ctx, 5, 15, 'rgba(0,0,0,0.35)', 8, 2);
  } else if (type === EnemyType.BOSS_GLURCH) {
    // 48x48 Giant Orange Translucent Slime with Violet Core (matching グラーチ.jpg)
    const sq = f === 0 ? 0 : 2;
    // Outer translucent orange-red dome
    px(ctx, 5, 12 + sq, '#9a3412', 38, 30 - sq);
    px(ctx, 7, 8 + sq, '#c2410c', 34, 33 - sq);
    px(ctx, 10, 5 + sq, '#ea580c', 28, 35 - sq);
    // Upper spikes / slime tendrils
    px(ctx, 11, 3 + sq, '#f97316', 3, 4);
    px(ctx, 21, 2 + sq, '#fb923c', 4, 4);
    px(ctx, 32, 4 + sq, '#f97316', 3, 4);
    // Warm rippling gelatinous inner dome & bright highlights
    px(ctx, 11, 10 + sq, '#f97316', 26, 26 - sq);
    px(ctx, 14, 12 + sq, '#fb923c', 20, 12);
    px(ctx, 16, 13 + sq, '#fed7aa', 6, 3);
    px(ctx, 31, 16 + sq, '#fef08a', 2, 2);
    // Dark inner cavity & floating violet-blue crystal core cluster (no face!)
    px(ctx, 15, 22 + sq, '#4c0519', 18, 14 - Math.floor(sq / 2));
    px(ctx, 17, 23 + sq, '#581c87', 14, 11 - Math.floor(sq / 2));
    px(ctx, 21, 24 + sq, '#818cf8', 6, 7);
    px(ctx, 22, 25 + sq, '#c4b5fd', 4, 4);
    px(ctx, 23, 26 + sq, '#ede9fe', 2, 2);
    applyPixelOutline(c, '#290d05');
  }

  enemyCache.set(key, c);
  return c;
}

function drawToolIcon(
  ctx: CanvasRenderingContext2D,
  headColor: string,
  style: 'pickaxe' | 'sword' | 'bow' | 'hoe' | 'shovel'
) {
  if (style === 'pickaxe') {
    for (let i = 0; i < 10; i++) {
      px(ctx, 3 + i, 12 - i, '#78350f', 2, 2);
    }
    px(ctx, 5, 2, headColor, 7, 2);
    px(ctx, 11, 3, headColor, 2, 6);
    px(ctx, 4, 3, headColor, 2, 2);
  } else if (style === 'sword') {
    px(ctx, 3, 12, '#78350f', 2, 2);
    px(ctx, 4, 10, '#facc15', 3, 2);
    for (let i = 0; i < 8; i++) {
      px(ctx, 6 + i, 9 - i, headColor, 2, 2);
    }
  } else if (style === 'bow') {
    px(ctx, 5, 2, '#92400e', 2, 2);
    px(ctx, 7, 3, headColor, 3, 2);
    px(ctx, 9, 5, headColor, 2, 6);
    px(ctx, 7, 11, headColor, 3, 2);
    px(ctx, 5, 12, '#92400e', 2, 2);
    px(ctx, 5, 3, '#e2e8f0', 1, 10);
  } else if (style === 'shovel') {
    for (let i = 0; i < 7; i++) {
      px(ctx, 3 + i, 12 - i, '#78350f', 2, 2);
    }
    px(ctx, 9, 3, headColor, 4, 4);
    px(ctx, 10, 2, headColor, 3, 2);
    px(ctx, 11, 4, '#d99b5e', 2, 2);
  } else {
    for (let i = 0; i < 10; i++) {
      px(ctx, 3 + i, 12 - i, '#78350f', 2, 2);
    }
    px(ctx, 8, 2, headColor, 5, 2);
    px(ctx, 11, 4, headColor, 2, 3);
  }
}

function drawOreChunk(ctx: CanvasRenderingContext2D, main: string, shine: string, dark: string) {
  px(ctx, 4, 4, dark, 8, 8);
  px(ctx, 5, 3, main, 6, 8);
  px(ctx, 3, 6, main, 9, 5);
  px(ctx, 6, 5, shine, 3, 2);
  px(ctx, 9, 8, shine, 2, 2);
}

function drawIngot(ctx: CanvasRenderingContext2D, main: string, shine: string, dark: string) {
  px(ctx, 2, 6, dark, 12, 6);
  px(ctx, 3, 5, main, 10, 5);
  px(ctx, 4, 5, shine, 7, 2);
}

function drawArmor(
  ctx: CanvasRenderingContext2D,
  main: string,
  shine: string,
  slot: 'helm' | 'body' | 'pants'
) {
  if (slot === 'helm') {
    px(ctx, 3, 3, main, 10, 9);
    px(ctx, 4, 2, shine, 8, 3);
    px(ctx, 5, 8, '#0f172a', 6, 4);
  } else if (slot === 'body') {
    px(ctx, 3, 3, main, 10, 10);
    px(ctx, 2, 3, shine, 3, 5);
    px(ctx, 11, 3, shine, 3, 5);
    px(ctx, 6, 3, '#0f172a', 4, 2);
    px(ctx, 5, 6, shine, 6, 2);
  } else {
    px(ctx, 3, 2, shine, 10, 2);
    px(ctx, 3, 4, main, 10, 3);
    px(ctx, 3, 7, main, 4, 7);
    px(ctx, 9, 7, main, 4, 7);
    px(ctx, 4, 8, shine, 2, 4);
    px(ctx, 10, 8, shine, 2, 4);
  }
}

function drawRing(ctx: CanvasRenderingContext2D, band: string, gem: string, shine: string) {
  px(ctx, 4, 5, band, 8, 2);
  px(ctx, 3, 7, band, 2, 4);
  px(ctx, 11, 7, band, 2, 4);
  px(ctx, 4, 11, band, 8, 2);
  px(ctx, 6, 3, gem, 4, 3);
  px(ctx, 7, 3, shine, 2, 1);
}

export function getItemIconCanvas(id: ItemId): HTMLCanvasElement {
  const key = `item_${id}`;
  const existing = tileCache.get(key);
  if (existing) return existing;

  const [c, ctx] = createCanvas(16, 16);

  switch (id) {
    case 'dirt':
      drawSpeckled(ctx, '#7d553a', ['#5c3c27', '#946748'], 201, 0.3);
      break;
    case 'clay_block':
      drawSpeckled(ctx, '#8a553c', ['#73442f', '#a66d50'], 209, 0.3);
      break;
    case 'stone':
      drawOreChunk(ctx, '#64748b', '#94a3b8', '#334155');
      break;
    case 'wood':
      px(ctx, 3, 4, '#6e4220', 10, 8);
      px(ctx, 4, 5, '#945d32', 8, 6);
      px(ctx, 5, 6, '#b87642', 6, 1);
      break;
    case 'fiber':
      px(ctx, 4, 5, '#4d7c0f', 2, 7);
      px(ctx, 7, 3, '#84cc16', 2, 10);
      px(ctx, 10, 5, '#65a30d', 2, 7);
      px(ctx, 5, 8, '#bef264', 6, 2);
      break;
    case 'slime_gel':
      px(ctx, 4, 5, '#22c55e', 8, 7);
      px(ctx, 5, 4, '#4ade80', 6, 6);
      px(ctx, 6, 5, '#dcfce7', 2, 2);
      break;
    case 'copper_ore':
      drawOreChunk(ctx, '#ea580c', '#fdba74', '#7c2d12');
      break;
    case 'tin_ore':
      drawOreChunk(ctx, '#94a3b8', '#bae6fd', '#475569');
      break;
    case 'iron_ore':
      drawOreChunk(ctx, '#64748b', '#f1f5f9', '#334155');
      break;
    case 'gold_ore':
      drawOreChunk(ctx, '#eab308', '#fef08a', '#854d0e');
      break;
    case 'gem':
      px(ctx, 6, 2, '#10b981', 4, 12);
      px(ctx, 4, 5, '#34d399', 8, 6);
      px(ctx, 6, 4, '#d1fae5', 2, 4);
      break;
    case 'copper_ingot':
      drawIngot(ctx, '#ea580c', '#fdba74', '#9a3412');
      break;
    case 'tin_ingot':
      drawIngot(ctx, '#94a3b8', '#e0f2fe', '#475569');
      break;
    case 'iron_ingot':
      drawIngot(ctx, '#cbd5e1', '#f8fafc', '#64748b');
      break;
    case 'gold_ingot':
      drawIngot(ctx, '#facc15', '#fef9c3', '#a16207');
      break;
    case 'ancient_coin':
      px(ctx, 5, 2, '#ca8a04', 6, 12);
      px(ctx, 3, 4, '#ca8a04', 10, 8);
      px(ctx, 5, 3, '#facc15', 6, 10);
      px(ctx, 4, 5, '#facc15', 8, 6);
      px(ctx, 6, 4, '#fef08a', 4, 2);
      px(ctx, 7, 6, '#a16207', 2, 4);
      break;
    case 'sand_block':
      drawSpeckled(ctx, '#d4b475', ['#c29f5f', '#e5c88a'], 211, 0.3);
      break;
    case 'glass_piece':
      px(ctx, 4, 4, '#67e8f9', 8, 8);
      px(ctx, 5, 5, '#ecfeff', 4, 4);
      break;
    case 'plank':
      px(ctx, 2, 5, '#a86736', 12, 6);
      px(ctx, 3, 6, '#c98249', 10, 2);
      break;
    case 'coral_wood':
      px(ctx, 3, 4, '#9f1239', 10, 8);
      px(ctx, 4, 5, '#e11d48', 8, 6);
      break;
    case 'coral_plank':
      px(ctx, 2, 5, '#be4b6e', 12, 6);
      px(ctx, 3, 6, '#f472b6', 10, 2);
      break;
    case 'gleam_wood':
      px(ctx, 3, 4, '#075985', 10, 8);
      px(ctx, 4, 5, '#38bdf8', 8, 6);
      break;
    case 'gleam_plank':
      px(ctx, 2, 5, '#0284c7', 12, 6);
      px(ctx, 3, 6, '#7dd3fc', 10, 2);
      break;
    case 'wool':
      px(ctx, 4, 5, '#e2e8f0', 8, 7);
      px(ctx, 5, 4, '#f8fafc', 6, 6);
      break;
    case 'poison_slime_gel':
      px(ctx, 4, 5, '#7e22ce', 8, 7);
      px(ctx, 5, 4, '#c084fc', 6, 6);
      break;
    case 'slippery_slime_gel':
      px(ctx, 4, 5, '#0284c7', 8, 7);
      px(ctx, 5, 4, '#7dd3fc', 6, 6);
      break;
    case 'magma_slime_gel':
      px(ctx, 4, 5, '#dc2626', 8, 7);
      px(ctx, 5, 4, '#fb923c', 6, 6);
      break;
    case 'scarlet_ore':
      drawOreChunk(ctx, '#dc2626', '#fca5a5', '#7f1d1d');
      break;
    case 'octarine_ore':
      drawOreChunk(ctx, '#0284c7', '#bae6fd', '#0c4a6e');
      break;
    case 'galaxite_ore':
      drawOreChunk(ctx, '#9333ea', '#e9d5ff', '#3b0764');
      break;
    case 'solarite_ore':
      drawOreChunk(ctx, '#eab308', '#fef9c3', '#713f12');
      break;
    case 'pandorium_ore':
      drawOreChunk(ctx, '#ec4899', '#fbcfe8', '#831843');
      break;
    case 'relucite_ore':
      drawOreChunk(ctx, '#8b5cf6', '#fde047', '#4c1d95');
      break;
    case 'scarlet_ingot':
      drawIngot(ctx, '#dc2626', '#fca5a5', '#7f1d1d');
      break;
    case 'octarine_ingot':
      drawIngot(ctx, '#0284c7', '#bae6fd', '#0c4a6e');
      break;
    case 'galaxite_ingot':
      drawIngot(ctx, '#a855f7', '#f3e8ff', '#581c87');
      break;
    case 'solarite_ingot':
      drawIngot(ctx, '#eab308', '#fef9c3', '#854d0e');
      break;
    case 'pandorium_ingot':
      drawIngot(ctx, '#ec4899', '#fdf2f8', '#9d174d');
      break;
    case 'relucite_ingot':
      drawIngot(ctx, '#8b5cf6', '#fef08a', '#4c1d95');
      break;
    case 'mechanical_part':
      px(ctx, 5, 5, '#64748b', 6, 6);
      px(ctx, 4, 7, '#94a3b8', 8, 2);
      px(ctx, 7, 4, '#94a3b8', 2, 8);
      px(ctx, 7, 7, '#0f172a', 2, 2);
      break;
    case 'scrap_part':
      px(ctx, 4, 6, '#78350f', 8, 5);
      px(ctx, 6, 4, '#94a3b8', 4, 4);
      break;
    case 'strolly_poly_plate':
      px(ctx, 4, 4, '#475569', 8, 8);
      px(ctx, 5, 5, '#94a3b8', 6, 3);
      break;
    case 'blasting_dung':
      px(ctx, 5, 6, '#78350f', 6, 6);
      px(ctx, 6, 4, '#ea580c', 4, 3);
      break;
    case 'sulfur_bud':
      px(ctx, 5, 4, '#eab308', 6, 8);
      px(ctx, 6, 5, '#fef08a', 4, 4);
      break;
    case 'love_letter':
      px(ctx, 3, 5, '#f8fafc', 10, 7);
      px(ctx, 7, 7, '#e11d48', 2, 2);
      break;
    case 'brown_easter_egg':
      px(ctx, 5, 4, '#92400e', 6, 9);
      px(ctx, 6, 5, '#d97706', 4, 3);
      break;
    case 'rose_easter_egg':
      px(ctx, 5, 4, '#e11d48', 6, 9);
      px(ctx, 6, 5, '#fda4af', 4, 3);
      break;
    case 'gray_easter_egg':
      px(ctx, 5, 4, '#64748b', 6, 9);
      px(ctx, 6, 5, '#cbd5e1', 4, 3);
      break;
    case 'green_easter_egg':
      px(ctx, 5, 4, '#16a34a', 6, 9);
      px(ctx, 6, 5, '#86efac', 4, 3);
      break;
    case 'cookies_and_milk':
      px(ctx, 4, 5, '#f8fafc', 4, 8);
      px(ctx, 9, 8, '#b45309', 4, 4);
      break;
    case 'pumpkin_coin':
      px(ctx, 4, 4, '#ea580c', 8, 8);
      px(ctx, 6, 6, '#fef08a', 4, 4);
      break;

    // Tools
    case 'wood_pickaxe':
      drawToolIcon(ctx, '#a1622b', 'pickaxe');
      break;
    case 'copper_pickaxe':
      drawToolIcon(ctx, '#f97316', 'pickaxe');
      break;
    case 'tin_pickaxe':
      drawToolIcon(ctx, '#7dd3fc', 'pickaxe');
      break;
    case 'iron_pickaxe':
      drawToolIcon(ctx, '#e2e8f0', 'pickaxe');
      break;
    case 'wood_shovel':
      drawToolIcon(ctx, '#a1622b', 'shovel');
      break;
    case 'copper_shovel':
      drawToolIcon(ctx, '#f97316', 'shovel');
      break;
    case 'tin_shovel':
      drawToolIcon(ctx, '#7dd3fc', 'shovel');
      break;
    case 'iron_shovel':
      drawToolIcon(ctx, '#e2e8f0', 'shovel');
      break;
    case 'wood_hoe':
      drawToolIcon(ctx, '#a1622b', 'hoe');
      break;
    case 'copper_hoe':
      drawToolIcon(ctx, '#f97316', 'hoe');
      break;
    case 'tin_hoe':
      drawToolIcon(ctx, '#7dd3fc', 'hoe');
      break;
    case 'iron_hoe':
      drawToolIcon(ctx, '#e2e8f0', 'hoe');
      break;
    case 'watering_can':
      px(ctx, 5, 6, '#ea580c', 6, 7);
      px(ctx, 6, 7, '#fdba74', 3, 2);
      px(ctx, 3, 7, '#ea580c', 2, 2);
      px(ctx, 11, 5, '#f97316', 2, 5);
      px(ctx, 11, 8, '#c2410c', 2, 3);
      px(ctx, 6, 4, '#9a3412', 4, 2);
      break;
    case 'large_watering_can':
      px(ctx, 4, 5, '#64748b', 8, 8);
      px(ctx, 6, 6, '#e2e8f0', 4, 2);
      px(ctx, 2, 6, '#94a3b8', 2, 3);
      px(ctx, 12, 5, '#cbd5e1', 2, 6);
      px(ctx, 5, 3, '#475569', 6, 2);
      break;
    case 'bug_net':
      for (let i = 0; i < 7; i++) {
        px(ctx, 3 + i, 12 - i, '#78350f', 2, 2);
      }
      px(ctx, 8, 2, '#e2e8f0', 5, 5);
      px(ctx, 9, 3, '#f8fafc', 3, 3);
      break;
    case 'bucket':
      px(ctx, 4, 5, '#64748b', 8, 8);
      px(ctx, 5, 6, '#94a3b8', 6, 6);
      px(ctx, 5, 3, '#cbd5e1', 6, 2);
      px(ctx, 6, 5, '#334155', 4, 2);
      break;
    case 'water_bucket':
      px(ctx, 4, 5, '#64748b', 8, 8);
      px(ctx, 5, 6, '#94a3b8', 6, 6);
      px(ctx, 5, 3, '#cbd5e1', 6, 2);
      px(ctx, 5, 5, '#38bdf8', 6, 3);
      px(ctx, 6, 6, '#bae6fd', 4, 1);
      break;
    case 'wood_fishing_rod':
      for (let i = 0; i < 8; i++) px(ctx, 3 + i, 12 - i, '#a1622b', 2, 2);
      px(ctx, 11, 4, '#e2e8f0', 1, 7);
      px(ctx, 10, 11, '#ef4444', 2, 2);
      break;
    case 'tin_fishing_rod':
      for (let i = 0; i < 8; i++) px(ctx, 3 + i, 12 - i, '#7dd3fc', 2, 2);
      px(ctx, 11, 4, '#e2e8f0', 1, 7);
      px(ctx, 10, 11, '#ef4444', 2, 2);
      break;
    case 'iron_fishing_rod':
      for (let i = 0; i < 8; i++) px(ctx, 3 + i, 12 - i, '#cbd5e1', 2, 2);
      px(ctx, 11, 4, '#e2e8f0', 1, 7);
      px(ctx, 10, 11, '#facc15', 2, 2);
      break;
    case 'scarlet_pickaxe':
      drawToolIcon(ctx, '#ef4444', 'pickaxe');
      break;
    case 'octarine_pickaxe':
      drawToolIcon(ctx, '#38bdf8', 'pickaxe');
      break;
    case 'galaxite_pickaxe':
      drawToolIcon(ctx, '#a855f7', 'pickaxe');
      break;
    case 'solarite_pickaxe':
      drawToolIcon(ctx, '#facc15', 'pickaxe');
      break;
    case 'scarlet_shovel':
      drawToolIcon(ctx, '#ef4444', 'shovel');
      break;
    case 'octarine_shovel':
      drawToolIcon(ctx, '#38bdf8', 'shovel');
      break;
    case 'galaxite_shovel':
      drawToolIcon(ctx, '#a855f7', 'shovel');
      break;
    case 'scarlet_hoe':
      drawToolIcon(ctx, '#ef4444', 'hoe');
      break;
    case 'octarine_garden_trowel':
      px(ctx, 3, 10, '#9a5b2c', 3, 3);
      px(ctx, 5, 8, '#c27a45', 3, 3);
      px(ctx, 7, 5, '#0284c7', 5, 5);
      px(ctx, 9, 3, '#38bdf8', 4, 4);
      px(ctx, 10, 4, '#bae6fd', 2, 2);
      break;
    case 'roofing_gadget':
      px(ctx, 3, 10, '#78350f', 4, 4);
      px(ctx, 5, 7, '#ef4444', 5, 5);
      px(ctx, 8, 3, '#facc15', 5, 5);
      px(ctx, 9, 4, '#bae6fd', 3, 3);
      break;
    case 'scarlet_fishing_rod':
      for (let i = 0; i < 8; i++) px(ctx, 3 + i, 12 - i, '#ef4444', 2, 2);
      px(ctx, 11, 4, '#e2e8f0', 1, 7);
      px(ctx, 10, 11, '#facc15', 2, 2);
      break;
    case 'octarine_fishing_rod':
      for (let i = 0; i < 8; i++) px(ctx, 3 + i, 12 - i, '#38bdf8', 2, 2);
      px(ctx, 11, 4, '#e2e8f0', 1, 7);
      px(ctx, 10, 11, '#22d3ee', 2, 2);
      break;
    case 'galaxite_fishing_rod':
      for (let i = 0; i < 8; i++) px(ctx, 3 + i, 12 - i, '#a855f7', 2, 2);
      px(ctx, 11, 4, '#e2e8f0', 1, 7);
      px(ctx, 10, 11, '#e9d5ff', 2, 2);
      break;
    case 'solarite_fishing_rod':
      for (let i = 0; i < 8; i++) px(ctx, 3 + i, 12 - i, '#facc15', 2, 2);
      px(ctx, 11, 4, '#fef9c3', 1, 7);
      px(ctx, 10, 11, '#38bdf8', 2, 2);
      break;
    case 'glowing_lure':
      px(ctx, 5, 5, '#38bdf8', 6, 5);
      px(ctx, 7, 10, '#94a3b8', 2, 3);
      break;
    case 'spicy_lure':
      px(ctx, 5, 5, '#ef4444', 6, 5);
      px(ctx, 7, 10, '#facc15', 2, 3);
      break;
    case 'sticky_lure':
      px(ctx, 5, 5, '#22c55e', 6, 5);
      px(ctx, 7, 10, '#94a3b8', 2, 3);
      break;
    case 'sweet_lure':
      px(ctx, 5, 5, '#f472b6', 6, 5);
      px(ctx, 7, 10, '#fef08a', 2, 3);
      break;
    case 'leash':
      px(ctx, 4, 4, '#a1622b', 6, 2);
      px(ctx, 9, 6, '#d97706', 2, 6);
      px(ctx, 6, 10, '#facc15', 4, 2);
      break;
    case 'flute':
      for (let i = 0; i < 8; i++) px(ctx, 3 + i, 11 - i, '#d97706', 2, 2);
      px(ctx, 6, 8, '#fef08a', 1, 1);
      px(ctx, 8, 6, '#fef08a', 1, 1);
      break;
    case 'harp':
      px(ctx, 4, 3, '#eab308', 2, 10);
      px(ctx, 5, 3, '#facc15', 6, 2);
      px(ctx, 5, 11, '#ca8a04', 6, 2);
      px(ctx, 7, 5, '#f8fafc', 1, 6);
      px(ctx, 9, 5, '#f8fafc', 1, 6);
      break;
    case 'cello':
      px(ctx, 5, 6, '#92400e', 6, 7);
      px(ctx, 7, 2, '#78350f', 2, 5);
      px(ctx, 7, 7, '#d97706', 2, 4);
      break;
    case 'drum':
      px(ctx, 3, 5, '#92400e', 10, 7);
      px(ctx, 4, 4, '#fef3c7', 8, 3);
      px(ctx, 4, 7, '#b45309', 8, 4);
      px(ctx, 5, 10, '#facc15', 6, 1);
      break;
    case 'ocarina':
      px(ctx, 4, 5, '#0284c7', 8, 6);
      px(ctx, 5, 6, '#38bdf8', 6, 4);
      px(ctx, 11, 7, '#0ea5e9', 2, 2);
      px(ctx, 6, 7, '#0f172a', 1, 1);
      px(ctx, 8, 7, '#0f172a', 1, 1);
      break;
    case 'red_paint_brush':
      drawBrushIcon(ctx, '#ef4444');
      break;
    case 'blue_paint_brush':
      drawBrushIcon(ctx, '#38bdf8');
      break;
    case 'green_paint_brush':
      drawBrushIcon(ctx, '#22c55e');
      break;
    case 'yellow_paint_brush':
      drawBrushIcon(ctx, '#facc15');
      break;
    case 'white_paint_brush':
      drawBrushIcon(ctx, '#f8fafc');
      break;
    case 'purple_paint_brush':
      drawBrushIcon(ctx, '#a855f7');
      break;
    case 'copper_key':
      drawKeyIcon(ctx, '#ea580c', '#fdba74');
      break;
    case 'iron_key':
      drawKeyIcon(ctx, '#94a3b8', '#f8fafc');
      break;
    case 'scarlet_key':
      drawKeyIcon(ctx, '#dc2626', '#fca5a5');
      break;
    case 'octarine_key':
      drawKeyIcon(ctx, '#0284c7', '#bae6fd');
      break;
    case 'galaxite_key':
      drawKeyIcon(ctx, '#9333ea', '#e9d5ff');
      break;
    case 'solarite_key':
      drawKeyIcon(ctx, '#eab308', '#fef9c3');
      break;
    case 'wonky_minecart':
    case 'minecart':
      px(ctx, 3, 5, '#475569', 10, 6);
      px(ctx, 4, 6, id === 'minecart' ? '#94a3b8' : '#78350f', 8, 4);
      px(ctx, 4, 11, '#cbd5e1', 2, 2);
      px(ctx, 10, 11, '#cbd5e1', 2, 2);
      break;
    case 'boat':
    case 'speeder':
      px(ctx, 2, 7, id === 'speeder' ? '#0284c7' : '#92400e', 12, 5);
      px(ctx, 4, 5, id === 'speeder' ? '#7dd3fc' : '#d97706', 8, 3);
      break;
    case 'primitive_go_kart':
    case 'speeder_go_kart':
      px(ctx, 3, 7, id === 'speeder_go_kart' ? '#dc2626' : '#64748b', 10, 4);
      px(ctx, 5, 5, '#38bdf8', 5, 3);
      px(ctx, 3, 11, '#0f172a', 3, 2);
      px(ctx, 10, 11, '#0f172a', 3, 2);
      break;

    // Weapons
    case 'wood_sword':
      drawToolIcon(ctx, '#a1622b', 'sword');
      break;
    case 'copper_sword':
      drawToolIcon(ctx, '#f97316', 'sword');
      break;
    case 'tin_sword':
      drawToolIcon(ctx, '#7dd3fc', 'sword');
      break;
    case 'tin_axe':
      for (let i = 0; i < 9; i++) px(ctx, 3 + i, 12 - i, '#78350f', 2, 2);
      px(ctx, 8, 2, '#7dd3fc', 5, 5);
      px(ctx, 11, 4, '#bae6fd', 3, 4);
      break;
    case 'tin_dagger':
      px(ctx, 4, 11, '#78350f', 2, 2);
      px(ctx, 5, 9, '#facc15', 2, 2);
      for (let i = 0; i < 5; i++) px(ctx, 6 + i, 8 - i, '#7dd3fc', 2, 2);
      break;
    case 'iron_sword':
      drawToolIcon(ctx, '#e2e8f0', 'sword');
      break;
    case 'iron_halberd':
      for (let i = 0; i < 10; i++) px(ctx, 2 + i, 13 - i, '#78350f', 2, 2);
      px(ctx, 9, 2, '#e2e8f0', 5, 4);
      px(ctx, 11, 1, '#f8fafc', 3, 3);
      break;
    case 'scarlet_sword':
      drawToolIcon(ctx, '#ef4444', 'sword');
      break;
    case 'scarlet_dagger':
      px(ctx, 4, 11, '#78350f', 2, 2);
      px(ctx, 5, 9, '#facc15', 2, 2);
      for (let i = 0; i < 5; i++) px(ctx, 6 + i, 8 - i, '#ef4444', 2, 2);
      break;
    case 'scarlet_axe':
      for (let i = 0; i < 9; i++) px(ctx, 3 + i, 12 - i, '#78350f', 2, 2);
      px(ctx, 8, 2, '#ef4444', 5, 5);
      px(ctx, 11, 4, '#fca5a5', 3, 4);
      break;
    case 'octarine_sword':
      drawToolIcon(ctx, '#38bdf8', 'sword');
      break;
    case 'octarine_axe':
      for (let i = 0; i < 9; i++) px(ctx, 3 + i, 12 - i, '#075985', 2, 2);
      px(ctx, 8, 2, '#38bdf8', 5, 5);
      px(ctx, 11, 4, '#bae6fd', 3, 4);
      break;
    case 'octarine_dagger':
      px(ctx, 4, 11, '#075985', 2, 2);
      px(ctx, 5, 9, '#facc15', 2, 2);
      for (let i = 0; i < 5; i++) px(ctx, 6 + i, 8 - i, '#38bdf8', 2, 2);
      break;
    case 'galaxite_sword':
      drawToolIcon(ctx, '#a855f7', 'sword');
      break;
    case 'galaxite_dagger':
      px(ctx, 4, 11, '#4c1d95', 2, 2);
      px(ctx, 5, 9, '#38bdf8', 2, 2);
      for (let i = 0; i < 5; i++) px(ctx, 6 + i, 8 - i, '#c084fc', 2, 2);
      break;
    case 'galaxite_chakram':
      px(ctx, 4, 4, '#9333ea', 8, 8);
      px(ctx, 6, 6, '#0f172a', 4, 4);
      px(ctx, 5, 3, '#e9d5ff', 6, 2);
      break;
    case 'solarite_sword':
      drawToolIcon(ctx, '#facc15', 'sword');
      break;
    case 'solarite_dagger':
      px(ctx, 4, 11, '#854d0e', 2, 2);
      px(ctx, 5, 9, '#38bdf8', 2, 2);
      for (let i = 0; i < 5; i++) px(ctx, 6 + i, 8 - i, '#facc15', 2, 2);
      break;
    case 'solarite_axe':
      for (let i = 0; i < 9; i++) px(ctx, 3 + i, 12 - i, '#854d0e', 2, 2);
      px(ctx, 8, 2, '#eab308', 5, 5);
      px(ctx, 11, 4, '#fef08a', 3, 4);
      break;
    case 'wood_bow':
      drawToolIcon(ctx, '#a1622b', 'bow');
      break;
    case 'slingshot':
      px(ctx, 7, 9, '#92400e', 2, 5);
      px(ctx, 4, 4, '#b45309', 2, 5);
      px(ctx, 10, 4, '#b45309', 2, 5);
      px(ctx, 5, 8, '#92400e', 6, 2);
      px(ctx, 5, 5, '#38bdf8', 6, 1);
      break;
    case 'iron_bow':
      drawToolIcon(ctx, '#cbd5e1', 'bow');
      break;
    case 'scarlet_crossbow':
      drawToolIcon(ctx, '#ef4444', 'bow');
      break;
    case 'octarine_bow':
      drawToolIcon(ctx, '#38bdf8', 'bow');
      break;
    case 'galaxite_bow':
      drawToolIcon(ctx, '#a855f7', 'bow');
      break;
    case 'solarite_crossbow':
      drawToolIcon(ctx, '#facc15', 'bow');
      break;

    // Armor
    case 'wood_helm':
      drawArmor(ctx, '#92400e', '#c27c38', 'helm');
      break;
    case 'wood_armor':
      drawArmor(ctx, '#92400e', '#c27c38', 'body');
      break;
    case 'wood_pants':
      drawArmor(ctx, '#92400e', '#c27c38', 'pants');
      break;
    case 'copper_helm':
      drawArmor(ctx, '#ea580c', '#fdba74', 'helm');
      break;
    case 'copper_armor':
      drawArmor(ctx, '#ea580c', '#fdba74', 'body');
      break;
    case 'copper_pants':
      drawArmor(ctx, '#ea580c', '#fdba74', 'pants');
      break;
    case 'rain_coat':
      drawArmor(ctx, '#ca8a04', '#fef08a', 'body');
      break;
    case 'rain_boots':
      drawArmor(ctx, '#a16207', '#facc15', 'pants');
      break;
    case 'farmer_hat':
      px(ctx, 2, 9, '#ca8a04', 12, 3);
      px(ctx, 4, 4, '#eab308', 8, 5);
      px(ctx, 4, 8, '#16a34a', 8, 1);
      break;
    case 'bronze_helm':
      drawArmor(ctx, '#b45309', '#fbbf24', 'helm');
      break;
    case 'bronze_armor':
      drawArmor(ctx, '#b45309', '#fbbf24', 'body');
      break;
    case 'bronze_pants':
      drawArmor(ctx, '#b45309', '#fbbf24', 'pants');
      break;
    case 'iron_helm':
      drawArmor(ctx, '#94a3b8', '#e2e8f0', 'helm');
      break;
    case 'iron_armor':
      drawArmor(ctx, '#94a3b8', '#e2e8f0', 'body');
      break;
    case 'iron_pants':
      drawArmor(ctx, '#94a3b8', '#e2e8f0', 'pants');
      break;
    case 'scarlet_helm':
      drawArmor(ctx, '#dc2626', '#fca5a5', 'helm');
      break;
    case 'scarlet_armor':
      drawArmor(ctx, '#dc2626', '#fca5a5', 'body');
      break;
    case 'scarlet_pants':
      drawArmor(ctx, '#dc2626', '#fca5a5', 'pants');
      break;
    case 'octarine_helm':
      drawArmor(ctx, '#0284c7', '#bae6fd', 'helm');
      break;
    case 'octarine_armor':
      drawArmor(ctx, '#0284c7', '#bae6fd', 'body');
      break;
    case 'octarine_pants':
      drawArmor(ctx, '#0284c7', '#bae6fd', 'pants');
      break;
    case 'galaxite_helm':
      drawArmor(ctx, '#9333ea', '#e9d5ff', 'helm');
      break;
    case 'galaxite_armor':
      drawArmor(ctx, '#9333ea', '#e9d5ff', 'body');
      break;
    case 'galaxite_pants':
      drawArmor(ctx, '#9333ea', '#e9d5ff', 'pants');
      break;
    case 'solarite_helm':
      drawArmor(ctx, '#eab308', '#fef9c3', 'helm');
      break;
    case 'solarite_armor':
      drawArmor(ctx, '#eab308', '#fef9c3', 'body');
      break;
    case 'solarite_pants':
      drawArmor(ctx, '#eab308', '#fef9c3', 'pants');
      break;

    // Accessories
    case 'copper_necklace':
      px(ctx, 4, 2, '#ea580c', 2, 3);
      px(ctx, 10, 2, '#ea580c', 2, 3);
      px(ctx, 5, 4, '#fdba74', 6, 2);
      px(ctx, 7, 6, '#ea580c', 2, 7);
      px(ctx, 5, 8, '#fdba74', 6, 2);
      break;
    case 'iron_necklace':
      px(ctx, 4, 2, '#94a3b8', 2, 3);
      px(ctx, 10, 2, '#94a3b8', 2, 3);
      px(ctx, 5, 4, '#cbd5e1', 6, 2);
      px(ctx, 5, 6, '#64748b', 6, 6);
      px(ctx, 6, 7, '#e2e8f0', 4, 4);
      break;
    case 'gem_necklace':
      px(ctx, 4, 2, '#eab308', 2, 3);
      px(ctx, 10, 2, '#eab308', 2, 3);
      px(ctx, 5, 4, '#facc15', 6, 2);
      px(ctx, 5, 6, '#10b981', 6, 6);
      px(ctx, 7, 7, '#a7f3d0', 2, 3);
      break;
    case 'octarine_necklace':
      px(ctx, 4, 2, '#0284c7', 2, 3);
      px(ctx, 10, 2, '#0284c7', 2, 3);
      px(ctx, 5, 4, '#7dd3fc', 6, 2);
      px(ctx, 5, 6, '#38bdf8', 6, 6);
      px(ctx, 7, 7, '#ecfeff', 2, 3);
      break;
    case 'stone_ring':
      drawRing(ctx, '#64748b', '#94a3b8', '#cbd5e1');
      break;
    case 'gold_ring':
      drawRing(ctx, '#eab308', '#10b981', '#a7f3d0');
      break;
    case 'tulip_ring':
      drawRing(ctx, '#94a3b8', '#38bdf8', '#e0f2fe');
      break;
    case 'speed_ring':
      drawRing(ctx, '#cbd5e1', '#22d3ee', '#ecfeff');
      break;
    case 'octarine_ring':
      drawRing(ctx, '#0284c7', '#38bdf8', '#ecfeff');
      break;

    // Offhand & Utility
    case 'wood_shield':
      px(ctx, 3, 3, '#78350f', 10, 9);
      px(ctx, 4, 4, '#a1622b', 8, 7);
      px(ctx, 5, 11, '#78350f', 6, 2);
      px(ctx, 7, 6, '#facc15', 2, 3);
      break;
    case 'iron_shield':
      px(ctx, 3, 3, '#475569', 10, 10);
      px(ctx, 4, 4, '#cbd5e1', 8, 8);
      px(ctx, 6, 6, '#38bdf8', 4, 4);
      break;
    case 'scarlet_shield':
      px(ctx, 3, 3, '#7f1d1d', 10, 10);
      px(ctx, 4, 4, '#dc2626', 8, 8);
      px(ctx, 6, 6, '#fca5a5', 4, 4);
      break;
    case 'octarine_shield':
      px(ctx, 3, 3, '#075985', 10, 10);
      px(ctx, 4, 4, '#38bdf8', 8, 8);
      px(ctx, 6, 6, '#ecfeff', 4, 4);
      break;
    case 'swift_feather':
      px(ctx, 4, 11, '#f8fafc', 2, 2);
      px(ctx, 5, 9, '#38bdf8', 4, 3);
      px(ctx, 7, 6, '#7dd3fc', 5, 4);
      px(ctx, 9, 3, '#e0f2fe', 4, 4);
      break;
    case 'copper_lantern':
      px(ctx, 6, 2, '#b45309', 4, 2);
      px(ctx, 4, 4, '#ea580c', 8, 2);
      px(ctx, 5, 6, '#fef08a', 6, 6);
      px(ctx, 6, 7, '#ffffff', 4, 3);
      px(ctx, 4, 12, '#9a3412', 8, 2);
      break;
    case 'iron_lantern':
      px(ctx, 6, 2, '#64748b', 4, 2);
      px(ctx, 4, 4, '#475569', 8, 2);
      px(ctx, 5, 6, '#22d3ee', 6, 6);
      px(ctx, 6, 7, '#ecfeff', 4, 3);
      px(ctx, 4, 12, '#334155', 8, 2);
      break;
    case 'orb_lantern':
      px(ctx, 6, 2, '#0284c7', 4, 2);
      px(ctx, 4, 4, '#38bdf8', 8, 8);
      px(ctx, 6, 6, '#ecfeff', 4, 4);
      break;
    case 'pearl_lantern':
      px(ctx, 6, 2, '#eab308', 4, 2);
      px(ctx, 4, 4, '#f8fafc', 8, 8);
      px(ctx, 6, 6, '#fef08a', 4, 4);
      break;
    case 'explorer_bag':
      px(ctx, 5, 2, '#78350f', 6, 2);
      px(ctx, 3, 4, '#92400e', 10, 9);
      px(ctx, 4, 5, '#b45309', 8, 5);
      px(ctx, 7, 8, '#facc15', 2, 2);
      break;
    case 'tin_bag':
      px(ctx, 5, 2, '#475569', 6, 2);
      px(ctx, 3, 4, '#334155', 10, 9);
      px(ctx, 4, 5, '#64748b', 8, 5);
      px(ctx, 7, 8, '#7dd3fc', 2, 2);
      break;
    case 'scarlet_bag':
      px(ctx, 5, 2, '#7f1d1d', 6, 2);
      px(ctx, 3, 4, '#991b1b', 10, 9);
      px(ctx, 4, 5, '#ef4444', 8, 5);
      px(ctx, 7, 8, '#fef08a', 2, 2);
      break;
    case 'octarine_backpack':
      px(ctx, 5, 2, '#075985', 6, 2);
      px(ctx, 3, 4, '#0284c7', 10, 9);
      px(ctx, 4, 5, '#38bdf8', 8, 5);
      px(ctx, 7, 8, '#fef08a', 2, 2);
      break;
    case 'ore_pouch':
      px(ctx, 6, 2, '#facc15', 4, 2);
      px(ctx, 4, 4, '#78350f', 8, 9);
      px(ctx, 5, 5, '#a16207', 6, 7);
      px(ctx, 6, 6, '#f97316', 4, 2);
      break;
    case 'seed_pouch':
      px(ctx, 6, 2, '#86efac', 4, 2);
      px(ctx, 4, 4, '#166534', 8, 9);
      px(ctx, 5, 5, '#22c55e', 6, 7);
      px(ctx, 6, 7, '#fde047', 4, 2);
      break;
    case 'valuable_pouch':
      px(ctx, 6, 2, '#fef08a', 4, 2);
      px(ctx, 4, 4, '#1e3a8a', 8, 9);
      px(ctx, 5, 5, '#2563eb', 6, 7);
      px(ctx, 7, 6, '#facc15', 2, 3);
      break;
    case 'potion_pouch':
      px(ctx, 6, 2, '#f9a8d4', 4, 2);
      px(ctx, 4, 4, '#7f1d1d', 8, 9);
      px(ctx, 5, 5, '#dc2626', 6, 7);
      px(ctx, 7, 6, '#fca5a5', 2, 3);
      break;
    case 'fish_pouch':
      px(ctx, 6, 2, '#7dd3fc', 4, 2);
      px(ctx, 4, 4, '#0c4a6e', 8, 9);
      px(ctx, 5, 5, '#0284c7', 6, 7);
      px(ctx, 6, 7, '#bae6fd', 4, 2);
      break;
    case 'critter_pouch':
      px(ctx, 6, 2, '#bef264', 4, 2);
      px(ctx, 4, 4, '#365314', 8, 9);
      px(ctx, 5, 5, '#65a30d', 6, 7);
      px(ctx, 6, 7, '#fef08a', 4, 2);
      break;
    case 'medium_ore_pouch':
      px(ctx, 5, 2, '#fef08a', 6, 2);
      px(ctx, 3, 4, '#78350f', 10, 9);
      px(ctx, 4, 5, '#b45309', 8, 7);
      px(ctx, 6, 6, '#f97316', 4, 3);
      break;
    case 'medium_seed_pouch':
      px(ctx, 5, 2, '#bbf7d0', 6, 2);
      px(ctx, 3, 4, '#14532d', 10, 9);
      px(ctx, 4, 5, '#16a34a', 8, 7);
      px(ctx, 6, 7, '#fde047', 4, 3);
      break;
    case 'medium_valuable_pouch':
      px(ctx, 5, 2, '#fef08a', 6, 2);
      px(ctx, 3, 4, '#312e81', 10, 9);
      px(ctx, 4, 5, '#4f46e5', 8, 7);
      px(ctx, 7, 6, '#facc15', 2, 4);
      break;
    case 'medium_potion_pouch':
      px(ctx, 5, 2, '#fbcfe8', 6, 2);
      px(ctx, 3, 4, '#881337', 10, 9);
      px(ctx, 4, 5, '#e11d48', 8, 7);
      px(ctx, 7, 6, '#fecdd3', 2, 4);
      break;
    case 'medium_fish_pouch':
      px(ctx, 5, 2, '#bae6fd', 6, 2);
      px(ctx, 3, 4, '#075985', 10, 9);
      px(ctx, 4, 5, '#0ea5e9', 8, 7);
      px(ctx, 6, 7, '#e0f2fe', 4, 3);
      break;
    case 'medium_critter_pouch':
      px(ctx, 5, 2, '#d9f99d', 6, 2);
      px(ctx, 3, 4, '#3f6212', 10, 9);
      px(ctx, 4, 5, '#84cc16', 8, 7);
      px(ctx, 6, 7, '#fef08a', 4, 3);
      break;
    case 'large_ore_pouch':
      px(ctx, 4, 2, '#facc15', 8, 2);
      px(ctx, 2, 4, '#78350f', 12, 10);
      px(ctx, 3, 5, '#d97706', 10, 7);
      px(ctx, 6, 6, '#fef08a', 4, 4);
      break;
    case 'large_seed_pouch':
      px(ctx, 4, 2, '#86efac', 8, 2);
      px(ctx, 2, 4, '#14532d', 12, 10);
      px(ctx, 3, 5, '#22c55e', 10, 7);
      px(ctx, 6, 6, '#fef08a', 4, 4);
      break;
    case 'large_valuable_pouch':
      px(ctx, 4, 2, '#facc15', 8, 2);
      px(ctx, 2, 4, '#3b0764', 12, 10);
      px(ctx, 3, 5, '#7c3aed', 10, 7);
      px(ctx, 6, 6, '#fef08a', 4, 4);
      break;
    case 'large_potion_pouch':
      px(ctx, 4, 2, '#fbcfe8', 8, 2);
      px(ctx, 2, 4, '#881337', 12, 10);
      px(ctx, 3, 5, '#f43f5e', 10, 7);
      px(ctx, 6, 6, '#fff1f2', 4, 4);
      break;
    case 'large_fish_pouch':
      px(ctx, 4, 2, '#bae6fd', 8, 2);
      px(ctx, 2, 4, '#0c4a6e', 12, 10);
      px(ctx, 3, 5, '#38bdf8', 10, 7);
      px(ctx, 6, 6, '#ecfeff', 4, 4);
      break;
    case 'large_critter_pouch':
      px(ctx, 4, 2, '#d9f99d', 8, 2);
      px(ctx, 2, 4, '#365314', 12, 10);
      px(ctx, 3, 5, '#84cc16', 10, 7);
      px(ctx, 6, 6, '#fef9c3', 4, 4);
      break;
    case 'slime_pet':
      px(ctx, 4, 6, '#15803d', 8, 7);
      px(ctx, 5, 5, '#22c55e', 6, 6);
      px(ctx, 6, 6, '#bbf7d0', 2, 2);
      px(ctx, 6, 9, '#052e16', 1, 2);
      px(ctx, 9, 9, '#052e16', 1, 2);
      px(ctx, 6, 3, '#facc15', 4, 2);
      break;

    // Seeds & Crops & Food & Potions
    case 'heart_berry_seed':
      px(ctx, 4, 8, '#dc2626', 2, 3);
      px(ctx, 8, 5, '#ef4444', 2, 3);
      px(ctx, 10, 10, '#f87171', 2, 3);
      break;
    case 'glow_tulip_seed':
      px(ctx, 4, 8, '#0284c7', 2, 3);
      px(ctx, 8, 5, '#38bdf8', 2, 3);
      px(ctx, 10, 10, '#bae6fd', 2, 3);
      break;
    case 'bomb_pepper_seed':
      px(ctx, 4, 8, '#ea580c', 2, 3);
      px(ctx, 8, 5, '#f97316', 2, 3);
      px(ctx, 10, 10, '#fbbf24', 2, 3);
      break;
    case 'heart_berry':
      px(ctx, 6, 3, '#16a34a', 4, 2);
      px(ctx, 4, 5, '#ef4444', 8, 7);
      px(ctx, 6, 6, '#fca5a5', 2, 2);
      break;
    case 'glow_tulip':
      px(ctx, 7, 8, '#16a34a', 2, 6);
      px(ctx, 4, 3, '#0284c7', 8, 5);
      px(ctx, 6, 4, '#7dd3fc', 4, 2);
      break;
    case 'bomb_pepper':
      px(ctx, 7, 3, '#15803d', 2, 2);
      px(ctx, 5, 5, '#dc2626', 6, 8);
      px(ctx, 6, 6, '#f97316', 4, 5);
      px(ctx, 7, 7, '#fde047', 2, 2);
      break;
    case 'mushroom':
      px(ctx, 7, 8, '#d6d3d1', 2, 6);
      px(ctx, 4, 4, '#a855f7', 8, 5);
      px(ctx, 6, 5, '#f3e8ff', 2, 2);
      break;
    case 'berry_pudding':
      px(ctx, 3, 8, '#94a3b8', 10, 4);
      px(ctx, 5, 5, '#dc2626', 6, 4);
      px(ctx, 6, 4, '#fca5a5', 4, 2);
      break;
    case 'mushroom_pudding':
      px(ctx, 3, 8, '#94a3b8', 10, 4);
      px(ctx, 5, 5, '#9333ea', 6, 4);
      px(ctx, 6, 4, '#e9d5ff', 4, 2);
      break;
    case 'glow_berry_pudding':
      px(ctx, 3, 8, '#94a3b8', 10, 4);
      px(ctx, 5, 5, '#0ea5e9', 6, 4);
      px(ctx, 6, 4, '#bae6fd', 4, 2);
      break;
    case 'pepper_wrap':
      px(ctx, 3, 6, '#eab308', 10, 5);
      px(ctx, 4, 5, '#fde047', 8, 4);
      px(ctx, 6, 6, '#dc2626', 4, 3);
      break;
    case 'orange_cave_guppy':
      px(ctx, 4, 6, '#ea580c', 7, 4);
      px(ctx, 11, 5, '#f97316', 2, 6);
      px(ctx, 5, 7, '#fdba74', 2, 1);
      px(ctx, 5, 7, '#0f172a', 1, 1);
      break;
    case 'blue_cave_guppy':
      px(ctx, 4, 6, '#0284c7', 7, 4);
      px(ctx, 11, 5, '#38bdf8', 2, 6);
      px(ctx, 5, 7, '#bae6fd', 2, 1);
      break;
    case 'rock_jaw':
      px(ctx, 3, 5, '#475569', 8, 6);
      px(ctx, 11, 6, '#64748b', 2, 4);
      px(ctx, 4, 8, '#cbd5e1', 3, 2);
      break;
    case 'jewel_crab':
      px(ctx, 4, 6, '#10b981', 8, 5);
      px(ctx, 6, 5, '#a7f3d0', 4, 2);
      px(ctx, 3, 5, '#ef4444', 2, 3);
      px(ctx, 11, 5, '#ef4444', 2, 3);
      break;
    case 'yellow_blister_head':
      px(ctx, 3, 5, '#eab308', 8, 6);
      px(ctx, 11, 6, '#facc15', 2, 4);
      px(ctx, 5, 6, '#fef08a', 3, 2);
      break;
    case 'green_blister_head':
      px(ctx, 3, 5, '#16a34a', 8, 6);
      px(ctx, 11, 6, '#4ade80', 2, 4);
      px(ctx, 5, 6, '#bbf7d0', 3, 2);
      break;
    case 'devil_worm':
      px(ctx, 3, 6, '#991b1b', 9, 4);
      px(ctx, 5, 5, '#ef4444', 5, 3);
      px(ctx, 3, 5, '#fef08a', 2, 2);
      break;
    case 'vampire_eel':
      px(ctx, 2, 7, '#581c87', 11, 3);
      px(ctx, 4, 6, '#a855f7', 5, 2);
      px(ctx, 3, 8, '#ef4444', 2, 1);
      break;
    case 'healing_potion':
      px(ctx, 6, 2, '#94a3b8', 4, 3);
      px(ctx, 4, 5, '#dc2626', 8, 8);
      px(ctx, 6, 7, '#fca5a5', 2, 3);
      break;
    case 'greater_potion':
      px(ctx, 6, 2, '#facc15', 4, 3);
      px(ctx, 4, 5, '#db2777', 8, 8);
      px(ctx, 6, 7, '#fbcfe8', 2, 3);
      break;
    case 'enrage_potion':
      px(ctx, 6, 2, '#facc15', 4, 3);
      px(ctx, 4, 5, '#ea580c', 8, 8);
      px(ctx, 6, 7, '#fde047', 2, 3);
      break;
    case 'keen_potion':
      px(ctx, 6, 2, '#cbd5e1', 4, 3);
      px(ctx, 4, 5, '#0284c7', 8, 8);
      px(ctx, 6, 7, '#7dd3fc', 2, 3);
      break;
    case 'crude_bomb':
      px(ctx, 7, 3, '#f97316', 2, 2);
      px(ctx, 4, 5, '#334155', 8, 8);
      px(ctx, 6, 6, '#64748b', 3, 3);
      break;
    case 'bomb':
      px(ctx, 7, 2, '#facc15', 2, 3);
      px(ctx, 3, 5, '#1e293b', 10, 9);
      px(ctx, 5, 6, '#ef4444', 6, 4);
      px(ctx, 6, 7, '#94a3b8', 2, 2);
      break;
    case 'carrock_seed':
      px(ctx, 4, 8, '#ea580c', 2, 3);
      px(ctx, 8, 5, '#f97316', 2, 3);
      px(ctx, 10, 10, '#22c55e', 2, 3);
      break;
    case 'puffungi_seed':
      px(ctx, 4, 8, '#9333ea', 2, 3);
      px(ctx, 8, 5, '#c084fc', 2, 3);
      px(ctx, 10, 10, '#e9d5ff', 2, 3);
      break;
    case 'pewpaya_seed':
      px(ctx, 4, 8, '#e11d48', 2, 3);
      px(ctx, 8, 5, '#fb7185', 2, 3);
      px(ctx, 10, 10, '#4ade80', 2, 3);
      break;
    case 'pinegrapple_seed':
      px(ctx, 4, 8, '#ca8a04', 2, 3);
      px(ctx, 8, 5, '#facc15', 2, 3);
      px(ctx, 10, 10, '#22c55e', 2, 3);
      break;
    case 'bloat_oat_seed':
      px(ctx, 4, 8, '#a16207', 2, 3);
      px(ctx, 8, 5, '#eab308', 2, 3);
      px(ctx, 10, 10, '#fef08a', 2, 3);
      break;
    case 'grumpkin_seed':
      px(ctx, 4, 8, '#c2410c', 2, 3);
      px(ctx, 8, 5, '#fb923c', 2, 3);
      px(ctx, 10, 10, '#16a34a', 2, 3);
      break;
    case 'sunrice_seed':
      px(ctx, 4, 8, '#eab308', 2, 3);
      px(ctx, 8, 5, '#fef08a', 2, 3);
      px(ctx, 10, 10, '#facc15', 2, 3);
      break;
    case 'lunacorn_seed':
      px(ctx, 4, 8, '#4338ca', 2, 3);
      px(ctx, 8, 5, '#818cf8', 2, 3);
      px(ctx, 10, 10, '#e0e7ff', 2, 3);
      break;
    case 'carrock':
      px(ctx, 5, 3, '#16a34a', 6, 4);
      px(ctx, 6, 7, '#ea580c', 4, 6);
      break;
    case 'puffungi':
      px(ctx, 6, 8, '#e2e8f0', 4, 5);
      px(ctx, 3, 4, '#9333ea', 10, 5);
      break;
    case 'pewpaya':
      px(ctx, 6, 3, '#16a34a', 4, 3);
      px(ctx, 4, 6, '#f43f5e', 8, 7);
      break;
    case 'pinegrapple':
      px(ctx, 5, 2, '#15803d', 6, 4);
      px(ctx, 4, 6, '#eab308', 8, 7);
      break;
    case 'bloat_oat':
      px(ctx, 5, 4, '#ca8a04', 2, 9);
      px(ctx, 9, 4, '#ca8a04', 2, 9);
      px(ctx, 4, 3, '#fde047', 8, 4);
      break;
    case 'grumpkin':
      px(ctx, 7, 3, '#15803d', 2, 3);
      px(ctx, 3, 6, '#ea580c', 10, 7);
      break;
    case 'sunrice':
      px(ctx, 6, 4, '#eab308', 4, 9);
      px(ctx, 4, 3, '#fef08a', 8, 4);
      break;
    case 'lunacorn':
      px(ctx, 6, 4, '#4338ca', 4, 9);
      px(ctx, 5, 3, '#c7d2fe', 6, 5);
      break;
    case 'crunchy_salad':
      drawDishIcon(ctx, '#94a3b8', '#22c55e', '#f97316');
      break;
    case 'tropical_smoothie':
      drawDishIcon(ctx, '#e2e8f0', '#fb7185', '#fef08a');
      break;
    case 'hearty_oatmeal':
      drawDishIcon(ctx, '#78350f', '#fde047', '#ef4444');
      break;
    case 'puffy_risotto':
      drawDishIcon(ctx, '#cbd5e1', '#fef9c3', '#a855f7');
      break;
    case 'grumpkin_pie':
      drawDishIcon(ctx, '#94a3b8', '#ea580c', '#fef08a');
      break;
    case 'lunacorn_pudding':
      drawDishIcon(ctx, '#94a3b8', '#6366f1', '#e0e7ff');
      break;
    case 'sea_sashimi':
      drawDishIcon(ctx, '#334155', '#fb7185', '#38bdf8');
      break;
    case 'fillet_fillet':
      drawDishIcon(ctx, '#78350f', '#f97316', '#fde047');
      break;
    case 'cave_guppy_soup':
      drawDishIcon(ctx, '#94a3b8', '#f97316', '#fde047');
      break;
    case 'blue_guppy_stew':
      drawDishIcon(ctx, '#94a3b8', '#0ea5e9', '#bae6fd');
      break;
    case 'mold_shark_steak':
      drawDishIcon(ctx, '#475569', '#65a30d', '#bef264');
      break;
    case 'golden_oat_bread':
      drawDishIcon(ctx, '#78350f', '#eab308', '#fef08a');
      break;
    case 'cooked_dish':
      drawDishIcon(ctx, '#94a3b8', '#f59e0b', '#fef08a');
      break;
    case 'mold_shark':
      px(ctx, 3, 5, '#4d7c0f', 9, 6);
      px(ctx, 11, 6, '#84cc16', 2, 4);
      px(ctx, 6, 3, '#65a30d', 3, 3);
      break;
    case 'starlight_nautilus':
      px(ctx, 4, 4, '#0284c7', 8, 8);
      px(ctx, 6, 6, '#fef08a', 4, 4);
      break;
    case 'elder_dragonfish':
      px(ctx, 3, 5, '#dc2626', 9, 5);
      px(ctx, 11, 5, '#facc15', 3, 5);
      break;
    case 'emerald_ribbon_eel':
      px(ctx, 2, 7, '#059669', 12, 3);
      px(ctx, 4, 6, '#34d399', 5, 2);
      break;
    case 'tornis_kingfish':
      px(ctx, 3, 5, '#eab308', 9, 6);
      px(ctx, 6, 3, '#fef08a', 4, 2);
      break;
    case 'amber_larva':
      drawCritterIcon(ctx, '#d97706', '#fef08a', '#78350f');
      break;
    case 'blackbug':
      drawCritterIcon(ctx, '#334155', '#64748b', '#0f172a');
      break;
    case 'larvlet':
      drawCritterIcon(ctx, '#65a30d', '#bef264', '#365314');
      break;
    case 'earthworm':
      px(ctx, 3, 7, '#fb7185', 10, 3);
      px(ctx, 5, 6, '#fda4af', 4, 2);
      break;
    case 'glow_bug':
      drawCritterIcon(ctx, '#0284c7', '#7dd3fc', '#075985');
      break;
    case 'mana_potion':
      drawPotionBottle(ctx, '#cbd5e1', '#2563eb', '#93c5fd');
      break;
    case 'greater_mana_potion':
      drawPotionBottle(ctx, '#facc15', '#1d4ed8', '#60a5fa');
      break;
    case 'swiftness_potion':
      drawPotionBottle(ctx, '#cbd5e1', '#06b6d4', '#a5f3fc');
      break;
    case 'stoneskin_potion':
      drawPotionBottle(ctx, '#cbd5e1', '#64748b', '#e2e8f0');
      break;
    case 'poison_aid':
      drawPotionBottle(ctx, '#cbd5e1', '#16a34a', '#86efac');
      break;
    case 'guardian_potion':
      drawPotionBottle(ctx, '#facc15', '#9333ea', '#e9d5ff');
      break;
    case 'blunder_bomb':
      px(ctx, 7, 3, '#f97316', 2, 2);
      px(ctx, 4, 5, '#7c2d12', 8, 8);
      px(ctx, 6, 7, '#facc15', 4, 3);
      break;
    case 'dynamite_pack':
      px(ctx, 4, 5, '#dc2626', 2, 8);
      px(ctx, 7, 5, '#ef4444', 2, 8);
      px(ctx, 10, 5, '#dc2626', 2, 8);
      px(ctx, 3, 8, '#334155', 10, 2);
      px(ctx, 7, 2, '#facc15', 2, 3);
      break;
    case 'large_bomb':
      px(ctx, 7, 1, '#facc15', 2, 3);
      px(ctx, 2, 4, '#1e293b', 12, 10);
      px(ctx, 4, 6, '#f97316', 8, 4);
      px(ctx, 5, 7, '#fef08a', 3, 2);
      break;
    case 'proximity_bomb':
      px(ctx, 4, 5, '#334155', 8, 8);
      px(ctx, 6, 7, '#ef4444', 4, 3);
      break;
    case 'sulfur_bomb':
      px(ctx, 7, 3, '#facc15', 2, 2);
      px(ctx, 4, 5, '#854d0e', 8, 8);
      px(ctx, 6, 7, '#fef08a', 4, 3);
      break;
    case 'void_bomb':
      px(ctx, 7, 3, '#38bdf8', 2, 2);
      px(ctx, 4, 5, '#3b0764', 8, 8);
      px(ctx, 6, 7, '#c084fc', 4, 3);
      break;

    // Placeables & Stations
    case 'torch':
      ctx.drawImage(getTileSprite(TileType.TORCH), 0, 0);
      break;
    case 'workbench':
      ctx.drawImage(getTileSprite(TileType.WORKBENCH), 0, 0);
      break;
    case 'copper_workbench':
      ctx.drawImage(getTileSprite(TileType.COPPER_WORKBENCH), 0, 0);
      break;
    case 'tin_workbench':
      ctx.drawImage(getTileSprite(TileType.TIN_WORKBENCH), 0, 0);
      break;
    case 'iron_workbench':
      ctx.drawImage(getTileSprite(TileType.IRON_WORKBENCH), 0, 0);
      break;
    case 'copper_anvil':
      ctx.drawImage(getTileSprite(TileType.COPPER_ANVIL), 0, 0);
      break;
    case 'tin_anvil':
      ctx.drawImage(getTileSprite(TileType.TIN_ANVIL), 0, 0);
      break;
    case 'iron_anvil':
      ctx.drawImage(getTileSprite(TileType.IRON_ANVIL), 0, 0);
      break;
    case 'furnace':
      ctx.drawImage(getTileSprite(TileType.FURNACE), 0, 0);
      break;
    case 'smelter':
      ctx.drawImage(getTileSprite(TileType.SMELTER), 0, 0);
      break;
    case 'cooking_pot':
      ctx.drawImage(getTileSprite(TileType.COOKING_POT), 0, 0);
      break;
    case 'alchemy_table':
      ctx.drawImage(getTileSprite(TileType.ALCHEMY_TABLE), 0, 0);
      break;
    case 'jewelry_workbench':
      ctx.drawImage(getTileSprite(TileType.JEWELRY_WORKBENCH), 0, 0);
      break;
    case 'pouch_workbench':
      ctx.drawImage(getTileSprite(TileType.POUCH_WORKBENCH), 0, 0);
      break;
    case 'carpenter_table':
      ctx.drawImage(getTileSprite(TileType.CARPENTER_TABLE), 0, 0);
      break;
    case 'chest':
      ctx.drawImage(getTileSprite(TileType.CHEST), 0, 0);
      break;
    case 'bed':
      ctx.drawImage(getTileSprite(TileType.BED), 0, 0);
      break;
    case 'wood_floor':
      ctx.drawImage(getTileSprite(TileType.WOOD_FLOOR), 0, 0);
      break;
    case 'wood_bridge':
      ctx.drawImage(getTileSprite(TileType.WOOD_BRIDGE), 0, 0);
      break;
    case 'stone_floor':
      ctx.drawImage(getTileSprite(TileType.RUIN_FLOOR), 0, 0);
      break;
    case 'stone_bridge':
      ctx.drawImage(getTileSprite(TileType.STONE_BRIDGE), 0, 0);
      break;
    case 'paintable_floor':
      ctx.drawImage(getTileSprite(TileType.PAINTABLE_FLOOR), 0, 0);
      break;
    case 'free_flooring':
      ctx.drawImage(getTileSprite(TileType.FREE_FLOORING), 0, 0);
      break;
    case 'wood_wall':
      ctx.drawImage(getTileSprite(TileType.WOOD_WALL), 0, 0);
      break;
    case 'stone_wall_item':
      ctx.drawImage(getTileSprite(TileType.STONE_BRICK_WALL), 0, 0);
      break;
    case 'paintable_wall':
      ctx.drawImage(getTileSprite(TileType.PAINTABLE_WALL), 0, 0);
      break;
    case 'wood_door':
      ctx.drawImage(getTileSprite(TileType.WOOD_DOOR_CLOSED), 0, 0);
      break;
    case 'stone_door':
      ctx.drawImage(getTileSprite(TileType.STONE_DOOR_CLOSED), 0, 0);
      break;
    case 'wood_fence':
      ctx.drawImage(getTileSprite(TileType.WOOD_FENCE), 0, 0);
      break;
    case 'wood_fence_gate':
      ctx.drawImage(getTileSprite(TileType.WOOD_FENCE_GATE_CLOSED), 0, 0);
      break;
    case 'stone_fence':
      ctx.drawImage(getTileSprite(TileType.STONE_FENCE), 0, 0);
      break;
    case 'stone_fence_gate':
      ctx.drawImage(getTileSprite(TileType.STONE_FENCE_GATE_CLOSED), 0, 0);
      break;
    case 'wood_spike_trap':
      ctx.drawImage(getTileSprite(TileType.WOOD_SPIKE_TRAP), 0, 0);
      break;
    case 'tin_spike_trap':
      ctx.drawImage(getTileSprite(TileType.TIN_SPIKE_TRAP), 0, 0);
      break;
    case 'galaxite_trap':
      ctx.drawImage(getTileSprite(TileType.GALAXITE_TRAP), 0, 0);
      break;
    case 'wood_stool':
      ctx.drawImage(getTileSprite(TileType.WOOD_STOOL), 0, 0);
      break;
    case 'wood_table':
      ctx.drawImage(getTileSprite(TileType.WOOD_TABLE), 0, 0);
      break;
    case 'pedestal':
      ctx.drawImage(getTileSprite(TileType.PEDESTAL), 0, 0);
      break;
    case 'wood_pillar':
      ctx.drawImage(getTileSprite(TileType.WOOD_PILLAR), 0, 0);
      break;
    case 'dresser':
      ctx.drawImage(getTileSprite(TileType.DRESSER), 0, 0);
      break;
    case 'mannequin':
      ctx.drawImage(getTileSprite(TileType.MANNEQUIN), 0, 0);
      break;
    case 'magic_mirror':
      ctx.drawImage(getTileSprite(TileType.MAGIC_MIRROR), 0, 0);
      break;
    // Three Titans Bosses Items
    case 'glurch_eye':
      px(ctx, 4, 4, '#c2410c', 8, 8);
      px(ctx, 5, 5, '#f97316', 6, 6);
      px(ctx, 6, 6, '#6366f1', 4, 4);
      px(ctx, 7, 7, '#c4b5fd', 2, 2);
      break;
    case 'slime_oil':
      ctx.drawImage(getTileSprite(TileType.SLIME_OIL_TILE), 0, 0);
      break;
    case 'jumbo_slime_summon_idol':
      px(ctx, 4, 3, '#ea580c', 8, 10);
      px(ctx, 5, 4, '#fb923c', 6, 7);
      px(ctx, 6, 6, '#fef08a', 4, 3);
      break;
    case 'slimy_wand':
      for (let i = 0; i < 8; i++) px(ctx, 3 + i, 12 - i, '#78350f', 2, 2);
      px(ctx, 9, 2, '#ea580c', 5, 5);
      px(ctx, 10, 3, '#fed7aa', 2, 2);
      break;
    case 'melted_crystal_ring':
      drawRing(ctx, '#f97316', '#38bdf8', '#e0f2fe');
      break;
    case 'wiggly_rosary_necklace':
      px(ctx, 4, 3, '#eab308', 8, 2);
      px(ctx, 3, 5, '#eab308', 2, 4);
      px(ctx, 11, 5, '#eab308', 2, 4);
      px(ctx, 5, 9, '#f97316', 6, 4);
      px(ctx, 7, 10, '#fef08a', 2, 2);
      break;
    case 'crescent_ring':
      drawRing(ctx, '#94a3b8', '#fde047', '#fef9c3');
      break;
    case 'rusty_dagger':
      px(ctx, 3, 11, '#78350f', 2, 2);
      for (let i = 0; i < 6; i++) px(ctx, 5 + i, 9 - i, '#9a3412', 2, 2);
      break;
    case 'glurch_figurine':
      ctx.drawImage(getTileSprite(TileType.GLURCH_FIGURINE_TILE), 0, 0);
      break;
    case 'glurch_chest_item':
      ctx.drawImage(getTileSprite(TileType.GLURCH_CHEST), 0, 0);
      break;
    case 'ghorm_horn':
      px(ctx, 4, 10, '#7c2d12', 4, 3);
      px(ctx, 6, 7, '#b45309', 4, 4);
      px(ctx, 8, 4, '#f59e0b', 4, 4);
      px(ctx, 10, 2, '#fef08a', 3, 3);
      break;
    case 'mysterious_idol':
      ctx.drawImage(getTileSprite(TileType.MYSTERIOUS_IDOL_TILE), 0, 0);
      break;
    case 'ghorm_stomach_bag':
      px(ctx, 3, 4, '#7c2d12', 10, 9);
      px(ctx, 4, 5, '#c2410c', 8, 7);
      px(ctx, 6, 3, '#38bdf8', 4, 2);
      break;
    case 'larva_meat':
      px(ctx, 3, 5, '#991b1b', 10, 6);
      px(ctx, 5, 6, '#f87171', 6, 4);
      px(ctx, 7, 7, '#fecaca', 2, 2);
      break;
    case 'golden_larva_meat':
      px(ctx, 3, 5, '#b45309', 10, 6);
      px(ctx, 5, 6, '#facc15', 6, 4);
      px(ctx, 7, 7, '#fef9c3', 2, 2);
      break;
    case 'larva_ring':
      drawRing(ctx, '#b45309', '#f97316', '#fef08a');
      break;
    case 'larva_chestplate':
      drawArmor(ctx, '#b45309', '#f59e0b', 'body');
      break;
    case 'musket':
      for (let i = 0; i < 8; i++) px(ctx, 3 + i, 10 - Math.floor(i / 2), '#475569', 3, 2);
      px(ctx, 2, 10, '#78350f', 4, 3);
      break;
    case 'arcane_staff':
      for (let i = 0; i < 9; i++) px(ctx, 3 + i, 12 - i, '#4338ca', 2, 2);
      px(ctx, 10, 2, '#c084fc', 4, 4);
      px(ctx, 11, 3, '#f3e8ff', 2, 2);
      break;
    case 'hand_drill':
      px(ctx, 2, 6, '#475569', 5, 5);
      px(ctx, 7, 7, '#f59e0b', 4, 3);
      px(ctx, 11, 8, '#cbd5e1', 3, 1);
      break;
    case 'cooking_pot_lid':
      px(ctx, 3, 4, '#64748b', 10, 9);
      px(ctx, 4, 5, '#94a3b8', 8, 7);
      px(ctx, 7, 7, '#cbd5e1', 2, 3);
      break;
    case 'ghorm_summon_idol':
      px(ctx, 4, 4, '#9a3412', 8, 9);
      px(ctx, 6, 3, '#38bdf8', 4, 3);
      px(ctx, 5, 7, '#f59e0b', 6, 4);
      break;
    case 'ghorm_scanner':
      px(ctx, 4, 4, '#334155', 8, 9);
      px(ctx, 5, 5, '#ea580c', 6, 5);
      px(ctx, 7, 2, '#38bdf8', 2, 2);
      break;
    case 'ghorm_chest_item':
      ctx.drawImage(getTileSprite(TileType.GHORM_CHEST), 0, 0);
      break;
    case 'crystal_skull_shard':
      px(ctx, 5, 4, '#cbd5e1', 6, 7);
      px(ctx, 6, 5, '#e2e8f0', 4, 4);
      px(ctx, 7, 6, '#38bdf8', 2, 2);
      break;
    case 'corrupted_shaman_skull':
      px(ctx, 4, 3, '#e2e8f0', 8, 8);
      px(ctx, 5, 11, '#cbd5e1', 6, 2);
      px(ctx, 5, 6, '#ef4444', 2, 2);
      px(ctx, 9, 6, '#ef4444', 2, 2);
      px(ctx, 6, 2, '#a855f7', 4, 2);
      break;
    case 'stolen_crystal_heart':
      px(ctx, 4, 4, '#0284c7', 8, 7);
      px(ctx, 5, 3, '#38bdf8', 3, 2);
      px(ctx, 8, 3, '#38bdf8', 3, 2);
      px(ctx, 6, 11, '#0284c7', 4, 2);
      px(ctx, 6, 6, '#e0f2fe', 4, 3);
      break;
    case 'malugaz_scanner':
      px(ctx, 4, 4, '#334155', 8, 9);
      px(ctx, 5, 5, '#9333ea', 6, 5);
      px(ctx, 7, 2, '#ef4444', 2, 2);
      break;
    case 'malugaz_chest_item':
      ctx.drawImage(getTileSprite(TileType.MALUGAZ_CHEST), 0, 0);
      break;
    case 'battle_axe':
      for (let i = 0; i < 10; i++) px(ctx, 3 + i, 12 - i, '#78350f', 2, 2);
      px(ctx, 8, 2, '#cbd5e1', 6, 5);
      px(ctx, 11, 3, '#ef4444', 2, 3);
      break;
    case 'fireball_staff':
      for (let i = 0; i < 9; i++) px(ctx, 3 + i, 12 - i, '#78350f', 2, 2);
      px(ctx, 10, 2, '#f97316', 4, 4);
      px(ctx, 11, 3, '#fef08a', 2, 2);
      break;
    case 'hand_mortar':
      px(ctx, 2, 8, '#78350f', 5, 4);
      px(ctx, 6, 5, '#475569', 7, 5);
      px(ctx, 11, 4, '#ef4444', 3, 3);
      break;
    case 'sky_hat':
      drawArmor(ctx, '#475569', '#eab308', 'helm');
      break;
    case 'sky_poncho':
      drawArmor(ctx, '#78350f', '#f59e0b', 'body');
      break;
    case 'sky_pants':
      drawArmor(ctx, '#334155', '#eab308', 'pants');
      break;
    case 'skull_ring':
      drawRing(ctx, '#475569', '#f8fafc', '#ef4444');
      break;
    case 'skull_necklace':
      px(ctx, 4, 3, '#94a3b8', 8, 2);
      px(ctx, 3, 5, '#94a3b8', 2, 4);
      px(ctx, 11, 5, '#94a3b8', 2, 4);
      px(ctx, 6, 9, '#f8fafc', 4, 4);
      px(ctx, 7, 10, '#ef4444', 2, 1);
      break;
    case 'hourglass_ring':
      drawRing(ctx, '#eab308', '#38bdf8', '#fef08a');
      break;
    case 'rift_lens':
      px(ctx, 5, 3, '#eab308', 6, 10);
      px(ctx, 4, 5, '#7e22ce', 8, 6);
      px(ctx, 6, 6, '#38bdf8', 4, 4);
      break;
    default: {
      const def = ITEMS[id];
      if (def?.placesTile !== undefined) {
        ctx.drawImage(getTileSprite(def.placesTile), 0, 0);
      } else {
        px(ctx, 4, 4, '#64748b', 8, 8);
      }
      break;
    }
  }

  tileCache.set(key, c);
  return c;
}

export function getItemIconUrl(id: ItemId): string {
  const existing = itemIconUrls.get(id);
  if (existing) return existing;
  const url = getItemIconCanvas(id).toDataURL();
  itemIconUrls.set(id, url);
  return url;
}

export function getCookedDishIconCanvas(dishData: CookedDishData): HTMLCanvasElement {
  const key = `${dishData.bowlColor}|${dishData.mainColor}|${dishData.accentColor}|${dishData.rarity}`;
  const existing = dishIconCanvases.get(key);
  if (existing) return existing;
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 16;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  drawDishIcon(ctx, dishData.bowlColor, dishData.mainColor, dishData.accentColor);
  if (dishData.rarity === 'RARE') {
    px(ctx, 12, 2, '#38bdf8', 2, 2);
    px(ctx, 13, 1, '#e0f2fe', 1, 1);
  } else if (dishData.rarity === 'EPIC') {
    px(ctx, 12, 2, '#c084fc', 2, 2);
    px(ctx, 13, 1, '#f3e8ff', 1, 1);
    px(ctx, 2, 2, '#facc15', 1, 1);
  }
  dishIconCanvases.set(key, c);
  return c;
}

export function getCookedDishIconUrl(dishData: CookedDishData): string {
  const key = `${dishData.bowlColor}|${dishData.mainColor}|${dishData.accentColor}|${dishData.rarity}`;
  const existing = dishIconUrls.get(key);
  if (existing) return existing;
  const url = getCookedDishIconCanvas(dishData).toDataURL();
  dishIconUrls.set(key, url);
  return url;
}

export function getSlotIconUrl(slot: InventorySlot): string {
  if (slot.dishData) {
    return getCookedDishIconUrl(slot.dishData);
  }
  return getItemIconUrl(slot.itemId);
}

export function getSlotRarityBorder(slot: InventorySlot): string {
  if (slot.dishData) {
    return getDishRarityBorderColor(slot.dishData.rarity);
  }
  return getItemRarityBorder(slot.itemId);
}

export function getItemRarityBorder(id: ItemId): string {
  if (
    id === 'solarite_ore' ||
    id === 'solarite_ingot' ||
    id === 'pandorium_ore' ||
    id === 'pandorium_ingot' ||
    id === 'relucite_ore' ||
    id === 'relucite_ingot' ||
    id === 'solarite_pickaxe' ||
    id === 'solarite_fishing_rod' ||
    id === 'solarite_sword' ||
    id === 'solarite_dagger' ||
    id === 'solarite_axe' ||
    id === 'solarite_crossbow' ||
    id === 'solarite_helm' ||
    id === 'solarite_armor' ||
    id === 'solarite_pants' ||
    id === 'solarite_key' ||
    id === 'solarite_workbench' ||
    id === 'solarite_anvil' ||
    id === 'octarine_backpack' ||
    id === 'pearl_lantern' ||
    id === 'void_bomb' ||
    id === 'elder_dragonfish' ||
    id === 'tornis_kingfish' ||
    id === 'large_ore_pouch' ||
    id === 'large_seed_pouch' ||
    id === 'large_valuable_pouch' ||
    id === 'large_potion_pouch' ||
    id === 'large_fish_pouch' ||
    id === 'large_critter_pouch' ||
    id === 'glurch_eye' ||
    id === 'ghorm_horn' ||
    id === 'stolen_crystal_heart' ||
    id === 'golden_larva_meat' ||
    id === 'corrupted_shaman_skull' ||
    id === 'rift_lens' ||
    id === 'malugaz_chest_item'
  ) {
    return '#eab308'; // Legendary Gold
  }
  if (
    id === 'gem' ||
    id === 'gem_necklace' ||
    id === 'gold_ring' ||
    id === 'speed_ring' ||
    id === 'pouch_workbench' ||
    id === 'galaxite_ore' ||
    id === 'galaxite_ingot' ||
    id === 'galaxite_pickaxe' ||
    id === 'galaxite_shovel' ||
    id === 'galaxite_fishing_rod' ||
    id === 'galaxite_sword' ||
    id === 'galaxite_dagger' ||
    id === 'galaxite_chakram' ||
    id === 'galaxite_bow' ||
    id === 'galaxite_helm' ||
    id === 'galaxite_armor' ||
    id === 'galaxite_pants' ||
    id === 'galaxite_key' ||
    id === 'galaxite_workbench' ||
    id === 'galaxite_anvil' ||
    id === 'galaxite_trap' ||
    id === 'galaxite_turret' ||
    id === 'galaxite_fence' ||
    id === 'galaxite_fence_gate' ||
    id === 'gleam_fence' ||
    id === 'gleam_fence_gate' ||
    id === 'octarine_necklace' ||
    id === 'octarine_ring' ||
    id === 'octarine_shield' ||
    id === 'orb_lantern' ||
    id === 'guardian_potion' ||
    id === 'large_bomb' ||
    id === 'item_collector' ||
    id === 'mold_shark' ||
    id === 'starlight_nautilus' ||
    id === 'emerald_ribbon_eel' ||
    id === 'medium_fish_pouch' ||
    id === 'medium_critter_pouch' ||
    id === 'advanced_automation_table' ||
    id === 'upgrade_station' ||
    id === 'portal' ||
    id === 'ghorm_stomach_bag' ||
    id === 'ghorm_chest_item' ||
    id === 'ghorm_summon_idol' ||
    id === 'mysterious_idol' ||
    id === 'battle_axe' ||
    id === 'fireball_staff' ||
    id === 'hand_mortar' ||
    id === 'sky_hat' ||
    id === 'sky_poncho' ||
    id === 'sky_pants' ||
    id === 'skull_ring' ||
    id === 'skull_necklace' ||
    id === 'hourglass_ring' ||
    id === 'musket' ||
    id === 'arcane_staff' ||
    id === 'hand_drill'
  ) {
    return '#a855f7'; // Epic Purple
  }
  if (
    id === 'iron_pickaxe' ||
    id === 'iron_shovel' ||
    id === 'iron_hoe' ||
    id === 'iron_sword' ||
    id === 'iron_halberd' ||
    id === 'iron_bow' ||
    id === 'iron_helm' ||
    id === 'iron_armor' ||
    id === 'iron_pants' ||
    id === 'iron_necklace' ||
    id === 'tulip_ring' ||
    id === 'iron_shield' ||
    id === 'iron_lantern' ||
    id === 'slime_oil' ||
    id === 'jumbo_slime_summon_idol' ||
    id === 'slimy_wand' ||
    id === 'melted_crystal_ring' ||
    id === 'wiggly_rosary_necklace' ||
    id === 'crescent_ring' ||
    id === 'glurch_figurine' ||
    id === 'glurch_chest_item' ||
    id === 'larva_ring' ||
    id === 'larva_chestplate' ||
    id === 'cooking_pot_lid' ||
    id === 'ghorm_scanner' ||
    id === 'malugaz_scanner' ||
    id === 'crystal_skull_shard' ||
    id === 'slime_pet' ||
    id === 'swift_feather' ||
    id === 'greater_potion' ||
    id === 'greater_mana_potion' ||
    id === 'swiftness_potion' ||
    id === 'enrage_potion' ||
    id === 'keen_potion' ||
    id === 'valuable_pouch' ||
    id === 'medium_ore_pouch' ||
    id === 'medium_seed_pouch' ||
    id === 'medium_valuable_pouch' ||
    id === 'medium_potion_pouch' ||
    id === 'large_watering_can' ||
    id === 'iron_fishing_rod' ||
    id === 'bucket' ||
    id === 'water_bucket' ||
    id === 'devil_worm' ||
    id === 'vampire_eel' ||
    id === 'iron_workbench' ||
    id === 'iron_anvil' ||
    id === 'smelter' ||
    id === 'jewelry_workbench' ||
    id === 'magic_mirror' ||
    id === 'glow_berry_pudding' ||
    id === 'pepper_wrap' ||
    id === 'scarlet_ore' ||
    id === 'scarlet_ingot' ||
    id === 'octarine_ore' ||
    id === 'octarine_ingot' ||
    id === 'scarlet_pickaxe' ||
    id === 'octarine_pickaxe' ||
    id === 'scarlet_shovel' ||
    id === 'octarine_shovel' ||
    id === 'scarlet_hoe' ||
    id === 'octarine_garden_trowel' ||
    id === 'roofing_gadget' ||
    id === 'hydra_altar' ||
    id === 'lit_floor' ||
    id === 'scarlet_fishing_rod' ||
    id === 'octarine_fishing_rod' ||
    id === 'scarlet_sword' ||
    id === 'scarlet_dagger' ||
    id === 'scarlet_axe' ||
    id === 'scarlet_shield' ||
    id === 'scarlet_bag' ||
    id === 'octarine_sword' ||
    id === 'octarine_axe' ||
    id === 'octarine_dagger' ||
    id === 'scarlet_crossbow' ||
    id === 'octarine_bow' ||
    id === 'scarlet_helm' ||
    id === 'scarlet_armor' ||
    id === 'scarlet_pants' ||
    id === 'octarine_helm' ||
    id === 'octarine_armor' ||
    id === 'octarine_pants' ||
    id === 'scarlet_key' ||
    id === 'octarine_key' ||
    id === 'scarlet_workbench' ||
    id === 'octarine_workbench' ||
    id === 'scarlet_anvil' ||
    id === 'octarine_anvil' ||
    id === 'fury_forge' ||
    id === 'glass_smelter' ||
    id === 'scarlet_fence' ||
    id === 'scarlet_fence_gate' ||
    id === 'coral_fence' ||
    id === 'coral_fence_gate' ||
    id === 'proficient_jewelry_workbench' ||
    id === 'laboratory_table' ||
    id === 'distillery_table' ||
    id === 'automation_table' ||
    id === 'electronics_table' ||
    id === 'pressure_plate' ||
    id === 'lamp' ||
    id === 'fish_pouch' ||
    id === 'critter_pouch' ||
    id === 'speeder' ||
    id === 'speeder_go_kart' ||
    id === 'minecart' ||
    id === 'spicy_lure' ||
    id === 'sweet_lure' ||
    id === 'stoneskin_potion' ||
    id === 'proximity_bomb' ||
    id === 'sulfur_bomb' ||
    id === 'grumpkin_pie' ||
    id === 'lunacorn_pudding' ||
    id === 'sea_sashimi' ||
    id === 'mold_shark_steak' ||
    id === 'golden_oat_bread' ||
    id === 'waypoint'
  ) {
    return '#38bdf8'; // Rare Cyan/Blue
  }
  if (
    id === 'copper_pickaxe' ||
    id === 'copper_shovel' ||
    id === 'copper_hoe' ||
    id === 'copper_sword' ||
    id === 'copper_helm' ||
    id === 'copper_armor' ||
    id === 'copper_pants' ||
    id === 'rain_coat' ||
    id === 'rain_boots' ||
    id === 'farmer_hat' ||
    id === 'copper_necklace' ||
    id === 'tin_pickaxe' ||
    id === 'tin_shovel' ||
    id === 'tin_hoe' ||
    id === 'tin_sword' ||
    id === 'tin_axe' ||
    id === 'tin_dagger' ||
    id === 'slingshot' ||
    id === 'bronze_helm' ||
    id === 'bronze_armor' ||
    id === 'bronze_pants' ||
    id === 'stone_ring' ||
    id === 'copper_lantern' ||
    id === 'explorer_bag' ||
    id === 'tin_bag' ||
    id === 'ore_pouch' ||
    id === 'seed_pouch' ||
    id === 'potion_pouch' ||
    id === 'bug_net' ||
    id === 'tin_fishing_rod' ||
    id === 'rock_jaw' ||
    id === 'jewel_crab' ||
    id === 'yellow_blister_head' ||
    id === 'green_blister_head' ||
    id === 'bomb' ||
    id === 'dynamite_pack' ||
    id === 'ancient_coin' ||
    id === 'healing_potion' ||
    id === 'berry_pudding' ||
    id === 'mushroom_pudding' ||
    id === 'copper_workbench' ||
    id === 'tin_workbench' ||
    id === 'copper_anvil' ||
    id === 'tin_anvil' ||
    id === 'alchemy_table' ||
    id === 'carpenter_table' ||
    id === 'copper_key' ||
    id === 'iron_key' ||
    id === 'glowing_lure' ||
    id === 'sticky_lure' ||
    id === 'flute' ||
    id === 'harp' ||
    id === 'cello' ||
    id === 'drum' ||
    id === 'ocarina' ||
    id === 'white_paint_brush' ||
    id === 'purple_paint_brush' ||
    id === 'boat' ||
    id === 'wonky_minecart' ||
    id === 'primitive_go_kart' ||
    id === 'mana_potion' ||
    id === 'poison_aid' ||
    id === 'blunder_bomb' ||
    id === 'crude_drill' ||
    id === 'planter_box' ||
    id === 'stone_stool' ||
    id === 'stone_table' ||
    id === 'crunchy_salad' ||
    id === 'tropical_smoothie' ||
    id === 'hearty_oatmeal' ||
    id === 'puffy_risotto' ||
    id === 'fillet_fillet' ||
    id === 'cave_guppy_soup' ||
    id === 'blue_guppy_stew'
  ) {
    return '#22c55e'; // Uncommon Emerald
  }
  return '#3b2613'; // Common Earthy Brown
}
