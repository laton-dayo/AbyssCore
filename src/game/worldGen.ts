import { BiomeType, ChestData, EnemyEntity, EnemyType, LegacyWorldData, TileType } from './types';

export const WORLD_WIDTH = 640;
export const WORLD_HEIGHT = 640;
export const CORE_X = 320;
export const CORE_Y = 320;
export const GHORM_ORBIT_RADIUS = 250;
export const GREAT_WALL_INNER = 279.5;
export const GREAT_WALL_OUTER = 283.5;
export const MALUGAZ_THRONE_OFFSET_X = -160;
export const MALUGAZ_THRONE_OFFSET_Y = -160;
export const MALUGAZ_THRONE_X = CORE_X + MALUGAZ_THRONE_OFFSET_X;
export const MALUGAZ_THRONE_Y = CORE_Y + MALUGAZ_THRONE_OFFSET_Y;
export const MALUGAZ_THRONE_HALF = 10;

// Deterministic PRNG (Mulberry32)
export function createRng(seed: number) {
  let a = seed >>> 0;
  return function rand(): number {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hash2D(x: number, y: number, seed: number): number {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function valueNoise(x: number, y: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);

  const a = hash2D(xi, yi, seed);
  const b = hash2D(xi + 1, yi, seed);
  const c = hash2D(xi, yi + 1, seed);
  const d = hash2D(xi + 1, yi + 1, seed);

  return a * (1 - u) * (1 - v) + b * u * (1 - v) + c * (1 - u) * v + d * u * v;
}

export function fbm(x: number, y: number, seed: number): number {
  return (
    valueNoise(x, y, seed) * 0.6 +
    valueNoise(x * 2.1, y * 2.1, seed + 17) * 0.28 +
    valueNoise(x * 4.3, y * 4.3, seed + 53) * 0.12
  );
}

export function isSunkenSeaSector(tx: number, ty: number, coreX = CORE_X, coreY = CORE_Y): boolean {
  const dx = tx - coreX;
  const dy = ty - coreY;
  const rawDist = Math.hypot(dx, dy);
  if (rawDist <= GREAT_WALL_OUTER) return false;
  const angle = Math.atan2(dy, dx);
  return angle >= -0.45 * Math.PI && angle <= 0.45 * Math.PI;
}

export function getBiomeAt(tx: number, ty: number, coreX = CORE_X, coreY = CORE_Y): BiomeType {
  const dx = tx - coreX;
  const dy = ty - coreY;
  const dist = Math.hypot(dx, dy);
  if (dist <= 16) return BiomeType.CORE_SANCTUARY;
  if (dist <= 185) return BiomeType.CLAY_CAVERN;
  if (dist <= GREAT_WALL_OUTER) return BiomeType.STONE_RUINS;
  if (isSunkenSeaSector(tx, ty, coreX, coreY)) return BiomeType.SUNKEN_SEA;
  return BiomeType.CRYSTAL_ABYSS;
}

export function getBiomeLabel(biome: BiomeType): string {
  switch (biome) {
    case BiomeType.CORE_SANCTUARY:
      return '古代コアの聖域';
    case BiomeType.CLAY_CAVERN:
      return '粘土と銅の洞窟';
    case BiomeType.STONE_RUINS:
      return '忘却の遺跡';
    case BiomeType.SUNKEN_SEA:
      return '沈んだ海';
    case BiomeType.CRYSTAL_ABYSS:
      return '黄金と水晶の深淵';
  }
}

export function createEnemyInstance(
  id: string,
  type: EnemyType,
  x: number,
  y: number,
  bossId?: string,
  coreX: number = CORE_X,
  coreY: number = CORE_Y
): EnemyEntity {
  switch (type) {
    case EnemyType.SLIME:
      return {
        id,
        type,
        name: '洞窟スライム',
        x,
        y,
        vx: 0,
        vy: 0,
        hp: 26,
        maxHp: 26,
        attack: 7,
        speed: 2.1,
        radius: 0.36,
        isBoss: false,
        aggroRange: 7,
        attackTimer: 0,
        specialTimer: 0,
        hitFlash: 0,
        patrolAngle: Math.random() * Math.PI * 2,
        patrolTimer: 1 + Math.random() * 2,
      };
    case EnemyType.SPORE_ARCHER:
      return {
        id,
        type,
        name: '胞子スケルトン',
        x,
        y,
        vx: 0,
        vy: 0,
        hp: 45,
        maxHp: 45,
        attack: 12,
        speed: 2.3,
        radius: 0.38,
        isBoss: false,
        aggroRange: 9.5,
        attackTimer: 0.8,
        specialTimer: 0,
        hitFlash: 0,
        patrolAngle: Math.random() * Math.PI * 2,
        patrolTimer: 1.5,
      };
    case EnemyType.CAVELING:
      return {
        id,
        type,
        name: 'ケイヴリングのシャーマン',
        x,
        y,
        vx: 0,
        vy: 0,
        hp: 75,
        maxHp: 75,
        attack: 22,
        speed: 2.45,
        radius: 0.38,
        isBoss: false,
        aggroRange: 10.5,
        attackTimer: 0.9,
        specialTimer: 0,
        hitFlash: 0,
        patrolAngle: Math.random() * Math.PI * 2,
        patrolTimer: 1.6,
      };
    case EnemyType.STONE_GOLEM:
      return {
        id,
        type,
        name: '岩殻ゴーレム',
        x,
        y,
        vx: 0,
        vy: 0,
        hp: 110,
        maxHp: 110,
        attack: 20,
        speed: 1.45,
        radius: 0.45,
        isBoss: false,
        aggroRange: 7.5,
        attackTimer: 0,
        specialTimer: 0,
        hitFlash: 0,
        patrolAngle: Math.random() * Math.PI * 2,
        patrolTimer: 2,
      };
    case EnemyType.CRYSTAL_SENTINEL:
      return {
        id,
        type,
        name: '水晶の哨兵',
        x,
        y,
        vx: 0,
        vy: 0,
        hp: 145,
        maxHp: 145,
        attack: 24,
        speed: 2.5,
        radius: 0.42,
        isBoss: false,
        aggroRange: 10,
        attackTimer: 0.5,
        specialTimer: 0,
        hitFlash: 0,
        patrolAngle: Math.random() * Math.PI * 2,
        patrolTimer: 1.4,
      };
    case EnemyType.GLOW_BEETLE:
      return {
        id,
        type,
        name: '発光カブトムシ',
        x,
        y,
        vx: 0,
        vy: 0,
        hp: 18,
        maxHp: 18,
        attack: 0,
        speed: 1.5,
        radius: 0.3,
        isBoss: false,
        isPassive: true,
        aggroRange: 5,
        attackTimer: 0,
        specialTimer: 0,
        hitFlash: 0,
        patrolAngle: Math.random() * Math.PI * 2,
        patrolTimer: 1.5 + Math.random() * 2,
        jumpZ: 0,
        aiState: 'IDLE',
      };
    case EnemyType.BOSS_GLURCH:
      return {
        id,
        type,
        name: '奇怪生命体グラーチ',
        x,
        y,
        vx: 0,
        vy: 0,
        hp: 2389,
        maxHp: 2389,
        attack: 60,
        speed: 0,
        radius: 1.55,
        isBoss: true,
        aggroRange: 4,
        attackTimer: 0.6,
        specialTimer: 0.45,
        hitFlash: 0,
        patrolAngle: 0,
        patrolTimer: 2,
        bossId: bossId ?? 'boss_glurch',
        jumpZ: 0,
        jumpVel: 0,
        aiState: 'IDLE',
        stateTimer: 0,
        homeX: x,
        homeY: y,
        enraged: false,
        enrageChain: 0,
        landFlashTimer: 0,
        isAggroed: false,
      };
    case EnemyType.BOSS_GHORM: {
      const orbitAngle = Math.atan2(y - coreY, x - coreX);
      const heading = orbitAngle + Math.PI * 0.5;
      const segHistory: Array<{ x: number; y: number }> = [];
      for (let s = 0; s < 16; s++) {
        segHistory.push({
          x: x - Math.cos(heading) * s * 1.15,
          y: y - Math.sin(heading) * s * 1.15,
        });
      }
      return {
        id,
        type,
        name: '大喰らいのゴーム',
        x,
        y,
        vx: 0,
        vy: 0,
        hp: 7600,
        maxHp: 7600,
        attack: 100,
        speed: 5.5,
        radius: 2.1,
        isBoss: true,
        aggroRange: 16,
        attackTimer: 1.0,
        specialTimer: 2.5,
        hitFlash: 0,
        patrolAngle: 0,
        patrolTimer: 2,
        bossId: bossId ?? 'boss_ghorm',
        jumpZ: 0,
        aiState: 'ORBIT',
        stateTimer: 0,
        orbitAngle,
        headingAngle: heading,
        enraged: false,
        segmentHistory: segHistory,
      };
    }
    case EnemyType.BOSS_MALUGAZ:
      return {
        id,
        type,
        name: '頽廃の王マルガズ',
        x,
        y,
        vx: 0,
        vy: 0,
        hp: 27162,
        maxHp: 27162,
        attack: 152,
        speed: 3.1,
        radius: 1.15,
        isBoss: true,
        aggroRange: 22,
        attackTimer: 1.0,
        specialTimer: 2.5,
        hitFlash: 0,
        patrolAngle: 0,
        patrolTimer: 2,
        bossId: bossId ?? 'boss_malugaz',
        jumpZ: 0,
        aiState: 'IDLE',
        stateTimer: 0,
        phase: 1,
        homeX: x,
        homeY: y,
        enraged: false,
      };
  }
}

export function generateWorld(seed = Math.floor(Math.random() * 999999)): {
  world: LegacyWorldData;
  enemies: EnemyEntity[];
} {
  const rng = createRng(seed);
  const w = WORLD_WIDTH;
  const h = WORLD_HEIGHT;
  const tiles = new Uint8Array(w * h);
  const baseFloors = new Uint8Array(w * h);
  const explored = new Uint8Array(w * h);
  const chests: Record<string, ChestData> = {};
  const enemies: EnemyEntity[] = [];

  const idx = (x: number, y: number) => y * w + x;

  // 1. Base terrain & biome walls/caves (640x640)
  for (let y = 0; y < h; y++) {
    const dy = y - CORE_Y;
    for (let x = 0; x < w; x++) {
      const i = idx(x, y);
      if (x <= 1 || x >= w - 2 || y <= 1 || y >= h - 2) {
        baseFloors[i] = TileType.ABYSS_FLOOR;
        tiles[i] = TileType.BEDROCK;
        continue;
      }

      const dx = x - CORE_X;
      const rawDist = Math.hypot(dx, dy);

      // Unbreakable Great Wall ring (opens only after activating all 3 Boss Statues & awakening the Core)
      if (rawDist > GREAT_WALL_INNER && rawDist <= GREAT_WALL_OUTER) {
        baseFloors[i] = TileType.STONE_FLOOR;
        tiles[i] = TileType.GREAT_WALL;
        continue;
      }

      const dist = rawDist + (fbm(x * 0.055, y * 0.055, seed + 3) - 0.5) * 14;

      if (rawDist > GREAT_WALL_OUTER) {
        const angle = Math.atan2(dy, dx);
        const inSunkenSector = angle >= -0.45 * Math.PI && angle <= 0.45 * Math.PI;
        if (inSunkenSector) {
          const islandN = fbm(x * 0.07, y * 0.07, seed + 211);
          const reefN = valueNoise(x * 0.14, y * 0.14, seed + 313);
          if (islandN > 0.56) {
            const isInnerIsland = islandN > 0.65;
            baseFloors[i] = isInnerIsland ? TileType.SEA_FLOOR : TileType.SAND_FLOOR;
            if (isInnerIsland && reefN > 0.76) {
              tiles[i] = TileType.CORAL_WALL;
            } else if (!isInnerIsland && reefN > 0.84) {
              tiles[i] = TileType.SAND_WALL;
            } else {
              tiles[i] = baseFloors[i];
            }
          } else {
            baseFloors[i] = TileType.WATER;
            tiles[i] = TileType.WATER;
          }
          continue;
        }
      }

      let floor: TileType = TileType.DIRT_FLOOR;
      let wall: TileType = TileType.DIRT_WALL;

      if (dist <= 95) {
        const slimePatch = valueNoise(x * 0.09, y * 0.09, seed + 41);
        floor = slimePatch > 0.72 && rawDist > 16 ? TileType.SLIME_GROUND : TileType.DIRT_FLOOR;
        wall = TileType.DIRT_WALL;
      } else if (dist <= 185) {
        floor = TileType.DIRT_FLOOR;
        wall = valueNoise(x * 0.11, y * 0.11, seed + 11) > 0.46 ? TileType.CLAY_WALL : TileType.DIRT_WALL;
      } else if (rawDist <= GREAT_WALL_INNER) {
        floor = TileType.STONE_FLOOR;
        wall = TileType.STONE_WALL;
      } else {
        floor = TileType.ABYSS_FLOOR;
        wall = TileType.ABYSS_WALL;
      }

      baseFloors[i] = floor;

      const caveN = fbm(x * 0.075, y * 0.075, seed + 7);
      const tunnelN = Math.abs(fbm(x * 0.055, y * 0.055, seed + 91) - 0.5);

      if (caveN > 0.54 || tunnelN < 0.06) {
        tiles[i] = floor;
        if (rawDist > 290 && caveN > 0.71 && tunnelN > 0.095) {
          tiles[i] = TileType.LAVA;
          baseFloors[i] = TileType.LAVA;
        } else if (rawDist > 130 && caveN > 0.70 && tunnelN > 0.09) {
          tiles[i] = TileType.WATER;
          baseFloors[i] = TileType.WATER;
        }
      } else {
        tiles[i] = wall;
      }
    }
  }

  // 2. Scatter ore veins, wood roots, coral roots, and gleam roots
  for (let y = 3; y < h - 3; y++) {
    for (let x = 3; x < w - 3; x++) {
      const i = idx(x, y);
      const t = tiles[i];
      const oreRoll = rng();

      if (t === TileType.CORAL_WALL || t === TileType.SAND_WALL) {
        if (oreRoll < 0.24) tiles[i] = TileType.CORAL_ROOT;
        else if (oreRoll < 0.36) tiles[i] = TileType.OCTARINE_ORE;
        continue;
      }

      if (
        t !== TileType.DIRT_WALL &&
        t !== TileType.CLAY_WALL &&
        t !== TileType.STONE_WALL &&
        t !== TileType.ABYSS_WALL
      ) {
        continue;
      }
      const dist = Math.hypot(x - CORE_X, y - CORE_Y);

      if (dist <= 95) {
        if (oreRoll < 0.075) tiles[i] = TileType.COPPER_ORE;
        else if (oreRoll < 0.125) tiles[i] = TileType.WOOD_ROOT;
      } else if (dist <= 185) {
        if (oreRoll < 0.035) tiles[i] = TileType.COPPER_ORE;
        else if (oreRoll < 0.092) tiles[i] = TileType.TIN_ORE;
        else if (oreRoll < 0.128) tiles[i] = TileType.WOOD_ROOT;
      } else if (dist <= GREAT_WALL_INNER) {
        if (oreRoll < 0.025) tiles[i] = TileType.TIN_ORE;
        else if (oreRoll < 0.085) tiles[i] = TileType.IRON_ORE;
        else if (oreRoll < 0.112) tiles[i] = TileType.SCARLET_ORE;
        else if (oreRoll < 0.13) tiles[i] = TileType.WOOD_ROOT;
      } else {
        if (oreRoll < 0.028) tiles[i] = TileType.IRON_ORE;
        else if (oreRoll < 0.064) tiles[i] = TileType.GOLD_ORE;
        else if (oreRoll < 0.095) tiles[i] = TileType.SCARLET_ORE;
        else if (oreRoll < 0.116) tiles[i] = TileType.OCTARINE_ORE;
        else if (oreRoll < 0.13) tiles[i] = TileType.GEM_ORE;
        else if (dist > 292 && oreRoll < 0.156) tiles[i] = TileType.GLEAM_ROOT;
        else if (dist > 296 && oreRoll < 0.178) tiles[i] = TileType.GALAXITE_ORE;
        else if (dist > 304 && oreRoll < 0.19) tiles[i] = TileType.SOLARITE_ORE;
      }
    }
  }

  // 2.5. Scatter Meadow sub-biome pockets in Dirt/Clay ring
  const meadowCount = 12;
  for (let m = 0; m < meadowCount; m++) {
    const angle = (m / meadowCount) * Math.PI * 2 + 0.35 + rng() * 0.35;
    const dist = 34 + rng() * 75;
    const mx = Math.round(CORE_X + Math.cos(angle) * dist);
    const my = Math.round(CORE_Y + Math.sin(angle) * dist);
    const rad = 4.2 + rng() * 2.0;
    for (let y = my - 7; y <= my + 7; y++) {
      for (let x = mx - 7; x <= mx + 7; x++) {
        if (x <= 3 || x >= w - 4 || y <= 3 || y >= h - 4) continue;
        const d = Math.hypot(x - mx, y - my);
        if (d > rad) continue;
        const coreDist = Math.hypot(x - CORE_X, y - CORE_Y);
        if (coreDist <= 14) continue;
        const i = idx(x, y);
        baseFloors[i] = TileType.MEADOW_FLOOR;
        if (tiles[i] === TileType.DIRT_WALL || tiles[i] === TileType.CLAY_WALL) {
          tiles[i] = TileType.MEADOW_WALL;
        } else if (tiles[i] === TileType.DIRT_FLOOR || tiles[i] === TileType.SLIME_GROUND) {
          tiles[i] = rng() < 0.22 && d > 1.8 ? TileType.MEADOW_WALL : TileType.MEADOW_FLOOR;
        }
      }
    }
  }

  // 2.6. Guaranteed Sunken Sea Coral Islands & Shoreline outside East Great Wall
  for (let px = CORE_X + 284; px <= CORE_X + 288; px++) {
    const i = idx(px, CORE_Y);
    baseFloors[i] = TileType.WATER;
    tiles[i] = TileType.WOOD_BRIDGE;
  }
  const coralIslandSpecs = [
    { cx: CORE_X + 291, cy: CORE_Y, r: 4.5, hasChest: true, giveBoat: true },
    { cx: CORE_X + 296, cy: CORE_Y - 26, r: 5.0, hasChest: true, giveBoat: false },
    { cx: CORE_X + 296, cy: CORE_Y + 26, r: 5.0, hasChest: true, giveBoat: false },
    { cx: CORE_X + 288, cy: CORE_Y - 56, r: 4.5, hasChest: false, giveBoat: false },
    { cx: CORE_X + 288, cy: CORE_Y + 56, r: 4.5, hasChest: true, giveBoat: false },
    { cx: CORE_X + 305, cy: CORE_Y + 8, r: 5.2, hasChest: true, giveBoat: false },
  ];
  for (const isl of coralIslandSpecs) {
    for (let y = Math.floor(isl.cy - isl.r - 1); y <= Math.ceil(isl.cy + isl.r + 1); y++) {
      for (let x = Math.floor(isl.cx - isl.r - 1); x <= Math.ceil(isl.cx + isl.r + 1); x++) {
        if (x <= 3 || x >= w - 4 || y <= 3 || y >= h - 4) continue;
        const d = Math.hypot(x - isl.cx, y - isl.cy);
        if (d > isl.r) continue;
        const i = idx(x, y);
        const floorTile = d <= isl.r - 1.5 ? TileType.SEA_FLOOR : TileType.SAND_FLOOR;
        baseFloors[i] = floorTile;
        tiles[i] = floorTile;
      }
    }
    const coralOffsets = [
      [-2, -1],
      [-2, 0],
      [-1, -2],
      [2, 1],
      [2, 2],
    ];
    for (const [ox, oy] of coralOffsets) {
      const tx = isl.cx + ox;
      const ty = isl.cy + oy;
      if (tx > 3 && tx < w - 4 && ty > 3 && ty < h - 4) {
        tiles[idx(tx, ty)] = TileType.CORAL_ROOT;
      }
    }
    if (isl.cx + 1 < w - 4 && isl.cy - 2 > 3) {
      tiles[idx(isl.cx + 1, isl.cy - 2)] = TileType.OCTARINE_ORE;
    }
    if (isl.cx + 2 < w - 4 && isl.cy - 2 > 3) {
      tiles[idx(isl.cx + 2, isl.cy - 2)] = TileType.OCTARINE_ORE;
    }
    for (const [ox, oy] of [
      [-1, 2],
      [1, -1],
    ]) {
      const tx = isl.cx + ox;
      const ty = isl.cy + oy;
      if (tx > 3 && tx < w - 4 && ty > 3 && ty < h - 4) {
        baseFloors[idx(tx, ty)] = TileType.SAND_FLOOR;
        tiles[idx(tx, ty)] = TileType.DIG_SPOT;
      }
    }
    if (isl.cx - 1 > 3 && isl.cy - 1 > 3) {
      tiles[idx(isl.cx - 1, isl.cy - 1)] = TileType.TORCH;
    }
    if (isl.hasChest) {
      tiles[idx(isl.cx, isl.cy)] = TileType.CHEST;
      const slots = Array(18).fill(null);
      slots[0] = { itemId: 'coral_wood', count: 8 + Math.floor(rng() * 5) };
      slots[1] = { itemId: 'octarine_ore', count: 4 + Math.floor(rng() * 4) };
      slots[2] = { itemId: 'ancient_coin', count: 35 + Math.floor(rng() * 30) };
      slots[3] = { itemId: 'greater_potion', count: 2 };
      if (isl.giveBoat) {
        slots[4] = { itemId: 'boat', count: 1 };
        slots[5] = { itemId: 'wood_bridge', count: 16 };
      } else if (rng() < 0.5) {
        slots[4] = { itemId: 'octarine_ingot', count: 2 + Math.floor(rng() * 3) };
      }
      chests[`${isl.cx},${isl.cy}`] = { key: `${isl.cx},${isl.cy}`, slots };
    }
  }

  for (let y = 4; y < h - 4; y++) {
    for (let x = 4; x < w - 4; x++) {
      const i = idx(x, y);
      if (
        (tiles[i] === TileType.SAND_FLOOR || tiles[i] === TileType.SEA_FLOOR) &&
        isSunkenSeaSector(x, y) &&
        rng() < 0.025
      ) {
        tiles[i] = TileType.DIG_SPOT;
      }
    }
  }

  // 2.7. Guaranteed Gleam Root & Galaxite/Solarite pockets in Crystal Abyss (outside Great Wall)
  const gleamSpots = [
    [CORE_X - 294, CORE_Y - 12],
    [CORE_X - 298, CORE_Y + 14],
    [CORE_X - 12, CORE_Y - 296],
  ];
  for (const [gx, gy] of gleamSpots) {
    if (gx <= 4 || gx >= w - 5 || gy <= 4 || gy >= h - 5) continue;
    for (let oy = -1; oy <= 1; oy++) {
      for (let ox = -1; ox <= 1; ox++) {
        const i = idx(gx + ox, gy + oy);
        baseFloors[i] = TileType.CRYSTAL_FLOOR;
        tiles[i] = ox === 0 || oy === 0 ? TileType.GLEAM_ROOT : TileType.CRYSTAL_FLOOR;
      }
    }
  }

  // 3. Carve Core Sanctuary (Center Spawn Zone + 3 Core Boss Statues)
  for (let y = CORE_Y - 8; y <= CORE_Y + 8; y++) {
    for (let x = CORE_X - 8; x <= CORE_X + 8; x++) {
      const d = Math.hypot(x - CORE_X, y - CORE_Y);
      if (d <= 7.5) {
        const i = idx(x, y);
        baseFloors[i] = d <= 4.6 ? TileType.RUIN_FLOOR : TileType.DIRT_FLOOR;
        tiles[i] = baseFloors[i];
      }
    }
  }
  tiles[idx(CORE_X, CORE_Y)] = TileType.CORE_ALTAR;
  tiles[idx(CORE_X, CORE_Y - 4)] = TileType.GLURCH_STATUE;
  tiles[idx(CORE_X - 4, CORE_Y)] = TileType.GHORM_STATUE;
  tiles[idx(CORE_X + 4, CORE_Y)] = TileType.MALUGAZ_STATUE;

  tiles[idx(CORE_X - 2, CORE_Y - 2)] = TileType.TORCH;
  tiles[idx(CORE_X + 2, CORE_Y - 2)] = TileType.TORCH;
  tiles[idx(CORE_X - 2, CORE_Y + 2)] = TileType.TORCH;
  tiles[idx(CORE_X + 2, CORE_Y + 2)] = TileType.TORCH;

  const guaranteedSpots = [
    [CORE_X - 9, CORE_Y, TileType.WOOD_ROOT],
    [CORE_X - 9, CORE_Y + 1, TileType.WOOD_ROOT],
    [CORE_X + 9, CORE_Y - 1, TileType.COPPER_ORE],
    [CORE_X + 9, CORE_Y, TileType.COPPER_ORE],
    [CORE_X, CORE_Y - 9, TileType.COPPER_ORE],
    [CORE_X + 1, CORE_Y - 9, TileType.WOOD_ROOT],
    [CORE_X + 32, CORE_Y, TileType.TIN_ORE],
    [CORE_X + 32, CORE_Y + 1, TileType.TIN_ORE],
  ] as const;
  for (const [gx, gy, gtile] of guaranteedSpots) {
    tiles[idx(gx, gy)] = gtile;
  }

  // Boss coordinates (declared before Ruin Chambers so chambers do not overwrite boss landmarks)
  const glurchX = CORE_X + 46;
  const glurchY = CORE_Y - 46;
  const ghormSigilX = CORE_X + GHORM_ORBIT_RADIUS;
  const ghormSigilY = CORE_Y;
  const malugazX = MALUGAZ_THRONE_X;
  const malugazY = MALUGAZ_THRONE_Y;

  // 4. Generate Ancient Ruin Chambers with Treasure Chests
  const ruinCount = 38;
  for (let r = 0; r < ruinCount; r++) {
    const angle = (r / ruinCount) * Math.PI * 2 + rng() * 0.25;
    const dist = r < 28 ? 28 + rng() * 210 : 288 + rng() * 22;
    const cx = Math.round(CORE_X + Math.cos(angle) * dist);
    const cy = Math.round(CORE_Y + Math.sin(angle) * dist);
    const rw = 4 + Math.floor(rng() * 3);
    const rh = 4 + Math.floor(rng() * 3);

    if (cx - rw < 4 || cx + rw >= w - 4 || cy - rh < 4 || cy + rh >= h - 4) continue;
    const rawD = Math.hypot(cx - CORE_X, cy - CORE_Y);
    if (rawD > GREAT_WALL_INNER - 8 && rawD < GREAT_WALL_OUTER + 8) continue;
    if (Math.abs(rawD - GHORM_ORBIT_RADIUS) < 10) continue;
    if (Math.hypot(cx - glurchX, cy - glurchY) < 18) continue;
    if (Math.abs(cx - malugazX) < 18 && Math.abs(cy - malugazY) < 18) continue;
    if (rawD > GREAT_WALL_OUTER && isSunkenSeaSector(cx, cy)) continue;

    for (let y = cy - rh; y <= cy + rh; y++) {
      for (let x = cx - rw; x <= cx + rw; x++) {
        const i = idx(x, y);
        const isBorder = x === cx - rw || x === cx + rw || y === cy - rh || y === cy + rh;
        baseFloors[i] = TileType.RUIN_FLOOR;
        if (isBorder) {
          if (x === cx || y === cy) {
            tiles[i] = TileType.RUIN_FLOOR;
          } else {
            tiles[i] = rawD > GREAT_WALL_OUTER ? TileType.ABYSS_WALL : TileType.RUIN_WALL;
          }
        } else {
          tiles[i] = TileType.RUIN_FLOOR;
        }
      }
    }

    tiles[idx(cx, cy)] = TileType.CHEST;
    const tier = rawD > 185 ? 3 : rawD > 95 ? 2 : 1;
    const slots = Array(18).fill(null);
    if (tier === 1) {
      slots[0] = { itemId: 'copper_ingot', count: 3 + Math.floor(rng() * 4) };
      slots[1] = { itemId: 'healing_potion', count: 1 + Math.floor(rng() * 2) };
      slots[2] = { itemId: 'heart_berry_seed', count: 2 + Math.floor(rng() * 3) };
      slots[3] = { itemId: 'ancient_coin', count: 15 + Math.floor(rng() * 16) };
      if (r === 0) {
        slots[4] = { itemId: 'pouch_workbench', count: 1 };
      } else if (rng() < 0.35) {
        slots[4] = { itemId: 'wood_bow', count: 1 };
      } else if (rng() < 0.3) {
        slots[4] = { itemId: 'copper_key', count: 1 };
      }
      if (rng() < 0.4) {
        slots[5] = { itemId: 'carrock_seed', count: 2 };
      }
    } else if (tier === 2) {
      slots[0] = { itemId: 'tin_ingot', count: 3 + Math.floor(rng() * 3) };
      slots[1] = { itemId: 'iron_ingot', count: 2 + Math.floor(rng() * 3) };
      slots[2] = { itemId: 'healing_potion', count: 2 };
      slots[3] = { itemId: rng() < 0.5 ? 'glow_tulip_seed' : 'puffungi_seed', count: 2 };
      slots[4] = { itemId: 'ancient_coin', count: 30 + Math.floor(rng() * 25) };
      if (r <= 4) {
        slots[5] = { itemId: 'pouch_workbench', count: 1 };
      } else if (rng() < 0.35) {
        slots[5] = { itemId: 'iron_lantern', count: 1 };
      } else if (rng() < 0.3) {
        slots[5] = { itemId: 'ore_pouch', count: 1 };
      } else if (rng() < 0.3) {
        slots[5] = { itemId: 'iron_key', count: 1 };
      }
    } else {
      slots[0] = { itemId: rng() < 0.5 ? 'gold_ingot' : 'scarlet_ingot', count: 3 + Math.floor(rng() * 4) };
      slots[1] = { itemId: 'gem', count: 1 + Math.floor(rng() * 3) };
      slots[2] = { itemId: 'greater_potion', count: 2 };
      slots[3] = { itemId: rng() < 0.5 ? 'bomb_pepper_seed' : 'grumpkin_seed', count: 2 };
      slots[4] = { itemId: 'ancient_coin', count: 55 + Math.floor(rng() * 35) };
      if (rng() < 0.35) {
        slots[5] = { itemId: 'valuable_pouch', count: 1 };
      } else if (rng() < 0.3) {
        slots[5] = { itemId: 'swift_feather', count: 1 };
      } else if (rng() < 0.3) {
        slots[5] = { itemId: 'scarlet_key', count: 1 };
      }
    }
    chests[`${cx},${cy}`] = { key: `${cx},${cy}`, slots };
    tiles[idx(cx - 1, cy - 1)] = TileType.TORCH;
  }

  // 5. Boss 1 Arena: Glurch the Abominous Mass (~65 tiles NE)
  for (let y = glurchY - 11; y <= glurchY + 11; y++) {
    for (let x = glurchX - 11; x <= glurchX + 11; x++) {
      const d = Math.hypot(x - glurchX, y - glurchY);
      if (d <= 10.6) {
        const i = idx(x, y);
        const floor = d <= 7.5 && rng() < 0.72 ? TileType.SLIME_GROUND : TileType.DIRT_FLOOR;
        baseFloors[i] = floor;
        tiles[i] = floor;
      }
    }
  }
  tiles[idx(glurchX, glurchY)] = TileType.GLURCH_SIGIL;
  tiles[idx(glurchX - 5, glurchY - 5)] = TileType.TORCH;
  tiles[idx(glurchX + 5, glurchY - 5)] = TileType.TORCH;
  tiles[idx(glurchX - 5, glurchY + 5)] = TileType.TORCH;
  tiles[idx(glurchX + 5, glurchY + 5)] = TileType.TORCH;
  enemies.push(
    createEnemyInstance('boss_glurch', EnemyType.BOSS_GLURCH, glurchX + 0.5, glurchY + 0.5, 'boss_glurch')
  );

  // 6. Boss 2 Ring: Ghorm the Devourer (Circular Orbit Ring R = 250)
  const ringMin = CORE_X - GHORM_ORBIT_RADIUS - 4;
  const ringMax = CORE_X + GHORM_ORBIT_RADIUS + 4;
  for (let y = ringMin; y <= ringMax; y++) {
    const dy = y - CORE_Y;
    for (let x = ringMin; x <= ringMax; x++) {
      const dx = x - CORE_X;
      const d = Math.hypot(dx, dy);
      if (Math.abs(d - GHORM_ORBIT_RADIUS) <= 2.6) {
        const i = idx(x, y);
        const isSlimeTrail = Math.abs(d - GHORM_ORBIT_RADIUS) <= 1.5;
        const floor = isSlimeTrail ? TileType.SLIME_GROUND : TileType.STONE_FLOOR;
        baseFloors[i] = floor;
        tiles[i] = floor;
      }
    }
  }
  tiles[idx(ghormSigilX, ghormSigilY)] = TileType.GHORM_SIGIL;
  const initialGhormAngle = -Math.PI * 0.25;
  const ghormStartX = CORE_X + Math.cos(initialGhormAngle) * GHORM_ORBIT_RADIUS + 0.5;
  const ghormStartY = CORE_Y + Math.sin(initialGhormAngle) * GHORM_ORBIT_RADIUS + 0.5;
  enemies.push(
    createEnemyInstance('boss_ghorm', EnemyType.BOSS_GHORM, ghormStartX, ghormStartY, 'boss_ghorm')
  );

  // 7. Boss 3 Throne Room: Malugaz the Corrupted (Forgotten Ruins, NW ~226 blocks, dormant until summoned)
  for (let y = malugazY - MALUGAZ_THRONE_HALF; y <= malugazY + MALUGAZ_THRONE_HALF; y++) {
    for (let x = malugazX - MALUGAZ_THRONE_HALF; x <= malugazX + MALUGAZ_THRONE_HALF; x++) {
      const i = idx(x, y);
      const isBorder =
        x === malugazX - MALUGAZ_THRONE_HALF ||
        x === malugazX + MALUGAZ_THRONE_HALF ||
        y === malugazY - MALUGAZ_THRONE_HALF ||
        y === malugazY + MALUGAZ_THRONE_HALF;
      baseFloors[i] = TileType.RUIN_FLOOR;
      if (isBorder) {
        const isSouthDoor = y === malugazY + MALUGAZ_THRONE_HALF && Math.abs(x - malugazX) <= 1;
        tiles[i] = isSouthDoor ? TileType.RUIN_FLOOR : TileType.THRONE_WALL;
      } else {
        tiles[i] = TileType.RUIN_FLOOR;
      }
    }
  }
  // Entrance corridor outside South door so players can enter easily from Forgotten Ruins
  for (let y = malugazY + MALUGAZ_THRONE_HALF + 1; y <= malugazY + MALUGAZ_THRONE_HALF + 3; y++) {
    for (let x = malugazX - 1; x <= malugazX + 1; x++) {
      const i = idx(x, y);
      baseFloors[i] = TileType.RUIN_FLOOR;
      tiles[i] = TileType.RUIN_FLOOR;
    }
  }
  tiles[idx(malugazX, malugazY)] = TileType.THRONE_CREST;
  tiles[idx(malugazX - 5, malugazY - 5)] = TileType.TORCH;
  tiles[idx(malugazX + 5, malugazY - 5)] = TileType.TORCH;
  tiles[idx(malugazX - 5, malugazY + 5)] = TileType.TORCH;
  tiles[idx(malugazX + 5, malugazY + 5)] = TileType.TORCH;
  tiles[idx(malugazX - 3, malugazY)] = TileType.TORCH;
  tiles[idx(malugazX + 3, malugazY)] = TileType.TORCH;

  // 8. Place Glow Plants & Regular Enemies on open floors (balanced density for 640x640)
  let enemyCounter = 0;
  for (let y = 4; y < h - 4; y++) {
    for (let x = 4; x < w - 4; x++) {
      const i = idx(x, y);
      const t = tiles[i];
      if (
        t !== TileType.DIRT_FLOOR &&
        t !== TileType.SLIME_GROUND &&
        t !== TileType.STONE_FLOOR &&
        t !== TileType.ABYSS_FLOOR &&
        t !== TileType.SAND_FLOOR &&
        t !== TileType.SEA_FLOOR
      ) {
        continue;
      }
      const dist = Math.hypot(x - CORE_X, y - CORE_Y);
      if (dist < 14) continue;
      if (Math.abs(dist - GHORM_ORBIT_RADIUS) <= 4) continue;
      if (Math.hypot(x - glurchX, y - glurchY) < 12) continue;
      if (Math.abs(x - malugazX) <= MALUGAZ_THRONE_HALF + 2 && Math.abs(y - malugazY) <= MALUGAZ_THRONE_HALF + 2) {
        continue;
      }

      if (rng() < 0.008) {
        tiles[i] = TileType.GLOW_PLANT;
        continue;
      }

      if (rng() < 0.0042) {
        enemyCounter++;
        let eType = EnemyType.SLIME;
        if (dist > GREAT_WALL_OUTER) {
          const r = rng();
          eType = r < 0.45 ? EnemyType.CRYSTAL_SENTINEL : r < 0.85 ? EnemyType.STONE_GOLEM : EnemyType.GLOW_BEETLE;
        } else if (dist > 185) {
          const r = rng();
          eType =
            r < 0.52
              ? EnemyType.CAVELING
              : r < 0.72
                ? EnemyType.SPORE_ARCHER
                : r < 0.9
                  ? EnemyType.STONE_GOLEM
                  : EnemyType.GLOW_BEETLE;
        } else if (dist > 95) {
          const r = rng();
          eType =
            r < 0.4
              ? EnemyType.SPORE_ARCHER
              : r < 0.72
                ? EnemyType.STONE_GOLEM
                : r < 0.88
                  ? EnemyType.SLIME
                  : EnemyType.GLOW_BEETLE;
        } else {
          const r = rng();
          eType = r < 0.72 ? EnemyType.SLIME : r < 0.86 ? EnemyType.SPORE_ARCHER : EnemyType.GLOW_BEETLE;
        }
        enemies.push(createEnemyInstance(`e_${enemyCounter}`, eType, x + 0.5, y + 0.5));
      }
    }
  }

  // Ensure a few Cavelings patrol near the Forgotten Ruins outside the Throne Room
  const guaranteedCavelingOffsets = [
    [-16, 16],
    [16, 16],
    [0, 22],
    [-18, -12],
    [18, -12],
  ];
  for (const [ox, oy] of guaranteedCavelingOffsets) {
    const cx = malugazX + ox;
    const cy = malugazY + oy;
    const i = idx(cx, cy);
    baseFloors[i] = TileType.STONE_FLOOR;
    tiles[i] = TileType.STONE_FLOOR;
    enemyCounter++;
    enemies.push(createEnemyInstance(`e_${enemyCounter}`, EnemyType.CAVELING, cx + 0.5, cy + 0.5));
  }

  return {
    world: {
      width: w,
      height: h,
      seed,
      tiles,
      baseFloors,
      explored,
      crops: {},
      chests,
      furnaces: {},
      defeatedBosses: [],
      skylights: [],
      activatedStatues: {
        glurch: false,
        ghorm: false,
        malugaz: false,
      },
      coreAwakened: false,
      greatWallOpened: false,
      scannedBosses: {
        ghorm: false,
        malugaz: false,
      },
      cloakedMerchantUnlocked: false,
      beardedMerchantPos: { x: CORE_X - 3.5, y: CORE_Y + 2.5 },
      cloakedMerchantPos: { x: CORE_X + 3.5, y: CORE_Y + 2.5 },
      bossSigils: {
        glurch: { tx: glurchX, ty: glurchY },
        ghorm: { tx: ghormSigilX, ty: ghormSigilY },
        malugaz: { tx: malugazX, ty: malugazY },
      },
      ghormOrbitAngle: initialGhormAngle,
      floorFires: {},
    },
    enemies,
  };
}

