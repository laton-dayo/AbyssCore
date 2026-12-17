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

import { ChunkTileAccess } from '../src/game/chunkTileAccess';
import { CHUNK_SIZE, ChunkWorld } from '../src/game/chunkWorld';
import { GameEngine } from '../src/game/engine';
import {
  LEGACY_CORE_X,
  LEGACY_CORE_Y,
  NEW_CORE_X,
  NEW_CORE_Y,
} from '../src/game/legacyWorldAdapter';
import {
  CoordinateSpace,
  convertLegacyMetadataBundle,
} from '../src/game/legacyWorldMetadataAdapter';
import { EnemyType, LegacyWorldData, TileType } from '../src/game/types';
import {
  CORE_X,
  CORE_Y,
  GHORM_ORBIT_RADIUS,
  GREAT_WALL_INNER,
  GREAT_WALL_OUTER,
  MALUGAZ_THRONE_OFFSET_X,
  MALUGAZ_THRONE_OFFSET_Y,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  createEnemyInstance,
  generateWorld,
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

type EngineInternal = {
  coordinateSpace: CoordinateSpace;
  chunkWorld: ChunkWorld | null;
  chunkTileAccess: ChunkTileAccess | null;
  placedTilesSet: Set<string>;
  revealAroundPlayer: (radius: number) => void;
  clearGreatWallRingTiles: () => number;
  spawnFloorFire: (tx: number, ty: number, duration?: number) => void;
  clearThroneFloorFires: () => void;
  findBossChestTile: (nearX: number, nearY: number) => { tx: number; ty: number };
  useOffhand: () => void;
  updatePlacedStructures: (dt: number) => void;
  destroyWallsAroundGlurch: (cx: number, cy: number, radius?: number) => void;
  placeGlurchLandingSlime: (cx: number, cy: number) => void;
  canGlurchDestroyTile: (tx: number, ty: number, tile: TileType) => boolean;
  updateEnemies: (dt: number) => void;
  spawnAmbientEnemies: (targetCount: number) => void;
  getGhormOrbitRadius: () => number;
  syncPlacedWorkbenches: () => void;
  handleRightClick: () => void;
  isTileInGeneratedChunk: (tx: number, ty: number) => boolean;
  initChunkStorageFromLegacyWorld: (legacyWorld: LegacyWorldData) => void;
};

function asInternal(engine: GameEngine): EngineInternal {
  return engine as unknown as EngineInternal;
}

/**
 * Production GameEngine uses CORE_CENTERED directly on initNewWorld().
 */
function createCoreCenteredTestEngine(): GameEngine {
  const engine = createEngine();
  engine.initNewWorld();
  return engine;
}

/**
 * Helper to create a test-only GameEngine configured in LEGACY_640 coordinateSpace
 * backed by a generated world before CORE_CENTERED conversion.
 */
function createLegacyTestEngine(): GameEngine {
  const engine = createEngine();
  engine.initNewWorld();
  const gen = generateWorld();
  const { tiles: _t, baseFloors: _f, explored: _e, ...runtimeWorld } = gen.world;
  void _t;
  void _f;
  void _e;
  engine.world = runtimeWorld;
  if (!engine.world.furnaces) engine.world.furnaces = {};
  if (!engine.world.cookingPots) engine.world.cookingPots = {};
  if (!engine.world.salvageStations) engine.world.salvageStations = {};
  engine.enemies = gen.enemies;
  engine.player.x = CORE_X + 0.5;
  engine.player.y = CORE_Y + 2.5;
  engine.cameraX = engine.player.x;
  engine.cameraY = engine.player.y;
  const internal = asInternal(engine);
  internal.coordinateSpace = 'LEGACY_640';
  internal.placedTilesSet = new Set(engine.world.placedTileKeys ?? []);
  (engine as unknown as { resetChunkStorage: () => void }).resetChunkStorage();
  internal.initChunkStorageFromLegacyWorld(gen.world);
  return engine;
}

mockLocalStorage.clear();

runTest('1. LEGACY_640の全タイルアクセサ互換性と境界維持', () => {
  const engine = createLegacyTestEngine();

  assertEqual(engine.getCoordinateSpace(), 'LEGACY_640', 'test engine coordinateSpace is LEGACY_640');
  assertEqual(engine.getCoreCenter().cx, CORE_X, 'LEGACY_640 coreX === 320');
  assertEqual(engine.getCoreCenter().cy, CORE_Y, 'LEGACY_640 coreY === 320');

  const bounds = engine.getWorldBounds();
  assertEqual(bounds.minTx, 0, 'LEGACY_640 minTx === 0');
  assertEqual(bounds.maxTx, 639, 'LEGACY_640 maxTx === 639');
  assertEqual(bounds.minTy, 0, 'LEGACY_640 minTy === 0');
  assertEqual(bounds.maxTy, 639, 'LEGACY_640 maxTy === 639');

  assertEqual(engine.isInWorldBounds(0, 0), true, '(0,0) in bounds');
  assertEqual(engine.isInWorldBounds(639, 639), true, '(639,639) in bounds');
  assertEqual(engine.isInWorldBounds(-1, 0), false, '(-1,0) out of bounds');
  assertEqual(engine.isInWorldBounds(640, 0), false, '(640,0) out of bounds');

  assertEqual(engine.getTile(CORE_X, CORE_Y), TileType.CORE_ALTAR, 'core altar at (320,320)');
  assertEqual(engine.getTile(CORE_X - 160, CORE_Y - 160), TileType.THRONE_CREST, 'malugaz crest at (160,160)');

  engine.setTile(315, 316, TileType.GOLD_ORE);
  engine.setBaseFloor(315, 316, TileType.RUIN_FLOOR);
  engine.setExplored(315, 316, true);
  assertEqual(engine.getTile(315, 316), TileType.GOLD_ORE, 'legacy getTile reflects setTile');
  assertEqual(engine.getBaseFloor(315, 316), TileType.RUIN_FLOOR, 'legacy getBaseFloor reflects setBaseFloor');
  assertEqual(engine.isExplored(315, 316), true, 'legacy isExplored reflects setExplored');

  const access = engine.getChunkTileAccess()!;
  assertEqual(access.getTile(-5, -4), TileType.GOLD_ORE, 'chunk tile at (-5,-4) matches');
  assertEqual(access.getBaseFloor(-5, -4), TileType.RUIN_FLOOR, 'chunk baseFloor at (-5,-4) matches');
  assertEqual(access.getExplored(-5, -4), 1, 'chunk explored at (-5,-4) matches');
});

runTest('2. CORE_CENTEREDでの二重変換防止と全タイルアクセサ一致', () => {
  const engine = createCoreCenteredTestEngine();
  const access = engine.getChunkTileAccess()!;

  assertEqual(engine.getCoordinateSpace(), 'CORE_CENTERED', 'test engine coordinateSpace is CORE_CENTERED');
  assertEqual(engine.getCoreCenter().cx, NEW_CORE_X, 'CORE_CENTERED coreX === 0');
  assertEqual(engine.getCoreCenter().cy, NEW_CORE_Y, 'CORE_CENTERED coreY === 0');

  const bounds = engine.getWorldBounds();
  assertEqual(bounds.minTx, -320, 'CORE_CENTERED minTx === -320');
  assertEqual(bounds.maxTx, 319, 'CORE_CENTERED maxTx === 319');
  assertEqual(bounds.minTy, -320, 'CORE_CENTERED minTy === -320');
  assertEqual(bounds.maxTy, 319, 'CORE_CENTERED maxTy === 319');

  // If double conversion occurred, (0, 0) would look up (-320, -320) -> BEDROCK instead of CORE_ALTAR!
  assertEqual(engine.getTile(0, 0), TileType.CORE_ALTAR, 'CORE_CENTERED getTile(0,0) === CORE_ALTAR (no double-offset)');
  assertEqual(engine.getTile(-160, -160), TileType.THRONE_CREST, 'CORE_CENTERED getTile(-160,-160) === THRONE_CREST');
  assertEqual(engine.getTile(-320, -320), TileType.BEDROCK, 'NW corner (-320,-320) in bounds');
  assertEqual(engine.getTile(319, 319), TileType.BEDROCK, 'SE corner (319,319) in bounds');

  // Write via GameEngine at negative & positive coords and confirm exact ChunkWorld placement
  const testPoints: Array<[number, number, TileType, TileType]> = [
    [-25, -40, TileType.OCTARINE_ORE, TileType.CRYSTAL_FLOOR],
    [25, -40, TileType.GOLD_ORE, TileType.SEA_FLOOR],
    [-25, 40, TileType.SCARLET_ORE, TileType.SAND_FLOOR],
    [25, 40, TileType.GALAXITE_ORE, TileType.ABYSS_FLOOR],
    [-320, 0, TileType.TORCH, TileType.STONE_FLOOR],
    [319, 0, TileType.TORCH, TileType.STONE_FLOOR],
  ];
  for (const [tx, ty, tile, floor] of testPoints) {
    engine.setTile(tx, ty, tile);
    engine.setBaseFloor(tx, ty, floor);
    engine.setExplored(tx, ty, true);

    assertEqual(engine.getTile(tx, ty), tile, `CORE_CENTERED getTile(${tx},${ty})`);
    assertEqual(engine.getBaseFloor(tx, ty), floor, `CORE_CENTERED getBaseFloor(${tx},${ty})`);
    assertEqual(engine.isExplored(tx, ty), true, `CORE_CENTERED isExplored(${tx},${ty})`);

    // Must match ChunkTileAccess at the exact same (tx, ty) — no 320 shift
    assertEqual(access.getTile(tx, ty), tile, `access.getTile(${tx},${ty}) matches`);
    assertEqual(access.getBaseFloor(tx, ty), floor, `access.getBaseFloor(${tx},${ty}) matches`);
    assertEqual(access.getExplored(tx, ty), 1, `access.getExplored(${tx},${ty}) matches`);
  }

  // Uninitialized chunkTileAccess must throw explicitly rather than falling back to legacy arrays
  const internal = asInternal(engine);
  const savedAccess = internal.chunkTileAccess;
  internal.chunkTileAccess = null;
  let threwOnUninit = false;
  try {
    engine.getTile(-320, -320);
  } catch {
    threwOnUninit = true;
  }
  assertEqual(threwOnUninit, true, 'getTile throws explicitly when chunkTileAccess is uninitialized');
  internal.chunkTileAccess = savedAccess;
});

runTest('3. 4象限の負座標処理（大壁開放・Rift Lens・種まき・敵スポーン）', () => {
  const engine = createCoreCenteredTestEngine();
  const internal = asInternal(engine);

  // Check Great Wall exists in all 4 quadrants before opening
  const wallR = Math.round((GREAT_WALL_INNER + GREAT_WALL_OUTER) * 0.5); // 282
  assertEqual(engine.getTile(wallR, 0), TileType.GREAT_WALL, 'East Great Wall exists');
  assertEqual(engine.getTile(-wallR, 0), TileType.GREAT_WALL, 'West Great Wall exists');
  assertEqual(engine.getTile(0, wallR), TileType.GREAT_WALL, 'South Great Wall exists');
  assertEqual(engine.getTile(0, -wallR), TileType.GREAT_WALL, 'North Great Wall exists');

  const cleared = internal.clearGreatWallRingTiles();
  assert(cleared > 1000, `Cleared great wall tiles across all quadrants (got ${cleared})`);
  assert(engine.getTile(wallR, 0) !== TileType.GREAT_WALL, 'East Great Wall cleared');
  assert(engine.getTile(-wallR, 0) !== TileType.GREAT_WALL, 'West Great Wall cleared');
  assert(engine.getTile(0, wallR) !== TileType.GREAT_WALL, 'South Great Wall cleared');
  assert(engine.getTile(0, -wallR) !== TileType.GREAT_WALL, 'North Great Wall cleared');

  // Rift Lens blink in negative quadrant
  for (let y = -35; y <= -20; y++) {
    for (let x = -35; x <= -20; x++) {
      engine.setTile(x, y, TileType.DIRT_FLOOR);
      engine.setBaseFloor(x, y, TileType.DIRT_FLOOR);
    }
  }
  engine.player.x = -25.5;
  engine.player.y = -25.5;
  engine.player.equipment.offhand = 'rift_lens';
  engine.player.offhandCooldown = 0;
  engine.mouseWorldX = -32.5;
  engine.mouseWorldY = -25.5;
  internal.useOffhand();
  assert(engine.player.x < -28.0, `Rift Lens blinked into deeper negative X (x=${engine.player.x})`);
  assert(engine.player.offhandCooldown > 0, 'Rift Lens triggered cooldown in negative coords');

  // Garden Trowel 5x5 planting in negative coordinates
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      engine.setTile(-30 + dx, -30 + dy, TileType.TILLED_SOIL);
    }
  }
  engine.player.x = -30.5;
  engine.player.y = -30.5;
  engine.player.inventory[0] = {
    itemId: 'octarine_garden_trowel',
    count: 1,
    durability: 50,
    maxDurability: 50,
  };
  engine.player.inventory[1] = { itemId: 'heart_berry_seed', count: 30 };
  engine.player.selectedHotbar = 0;
  engine.mouseWorldX = -29.5;
  engine.mouseWorldY = -29.5;
  internal.handleRightClick();
  assert(Boolean(engine.world.crops['-30,-30']), 'Garden Trowel planted crop at (-30,-30)');
  assert(Boolean(engine.world.crops['-32,-32']), 'Garden Trowel planted crop at (-32,-32)');

  // Ambient enemy spawning includes negative coordinates
  engine.enemies = [];
  internal.spawnAmbientEnemies(120);
  const negEnemies = engine.enemies.filter((e) => e.x < 0 && e.y < 0);
  assert(engine.enemies.length > 0, 'Ambient enemies spawned');
  assert(negEnemies.length > 0, `Ambient enemies spawned in negative quadrant (count=${negEnemies.length})`);
});

runTest('4. 負座標での探索範囲更新（revealAroundPlayer）', () => {
  const engine = createCoreCenteredTestEngine();
  const internal = asInternal(engine);

  // Pick a deep unexplored negative spot (-210, -210)
  for (let y = -216; y <= -204; y++) {
    for (let x = -216; x <= -204; x++) {
      engine.setExplored(x, y, false);
    }
  }

  // Tile (-210, -210) spans [-210, -209) so its center is (-209.5, -209.5)
  engine.player.x = -209.5;
  engine.player.y = -209.5;
  internal.revealAroundPlayer(4);

  assertEqual(engine.isExplored(-210, -210), true, 'center (-210,-210) explored');
  assertEqual(engine.isExplored(-214, -210), true, 'west edge (-214,-210) explored');
  assertEqual(engine.isExplored(-210, -214), true, 'north edge (-210,-214) explored');
  assertEqual(engine.isExplored(-206, -210), true, 'east edge (-206,-210) explored');
  assertEqual(engine.isExplored(-210, -206), true, 'south edge (-210,-206) explored');
  assertEqual(engine.isExplored(-215, -215), false, 'outside radius remains unexplored');
});

runTest('5. 負座標での床火生成・削除（spawnFloorFire / clearThroneFloorFires）', () => {
  const engine = createCoreCenteredTestEngine();
  const internal = asInternal(engine);

  const mSigil = engine.world.bossSigils!.malugaz;
  assertEqual(mSigil.tx, -160, 'Malugaz sigil tx === -160');
  assertEqual(mSigil.ty, -160, 'Malugaz sigil ty === -160');

  // Spawn floor fire inside Malugaz throne (negative quadrant)
  engine.setTile(-163, -163, TileType.RUIN_FLOOR);
  engine.setBaseFloor(-163, -163, TileType.RUIN_FLOOR);
  internal.spawnFloorFire(-163, -163, 7.5);
  assertEqual(engine.getTile(-163, -163), TileType.FLOOR_FIRE, 'Floor fire spawned at (-163,-163)');
  assert(Boolean(engine.world.floorFires?.['-163,-163']), 'floorFires key "-163,-163" recorded');

  // Bedrock / out-of-bounds must NOT spawn floor fire
  internal.spawnFloorFire(-320, -320, 7.5);
  assertEqual(engine.getTile(-320, -320), TileType.BEDROCK, 'Bedrock border does not catch floor fire');
  assertEqual(engine.world.floorFires?.['-320,-320'], undefined, 'No floorFires entry on bedrock');

  internal.spawnFloorFire(-321, -160, 7.5);
  assertEqual(engine.world.floorFires?.['-321,-160'], undefined, 'No floorFires entry out of bounds');

  // Clear throne floor fires at (-160, -160)
  internal.clearThroneFloorFires();
  assertEqual(engine.getTile(-163, -163), TileType.RUIN_FLOOR, 'Throne floor fire cleared back to RUIN_FLOOR');
  assertEqual(engine.world.floorFires?.['-163,-163'], undefined, 'floorFires entry deleted on clear');
});

runTest('6. 負座標での設置物処理（タレット・コレクター・作業台同期）', () => {
  const engine = createCoreCenteredTestEngine();
  const internal = asInternal(engine);

  // Clear small arena around (-50, -50)
  for (let y = -56; y <= -44; y++) {
    for (let x = -56; x <= -44; x++) {
      engine.setTile(x, y, TileType.DIRT_FLOOR);
      engine.setBaseFloor(x, y, TileType.DIRT_FLOOR);
    }
  }

  engine.player.x = -50.5;
  engine.player.y = -50.5;
  engine.setTile(-52, -52, TileType.GALAXITE_TURRET);
  engine.setTile(-48, -48, TileType.ITEM_COLLECTOR);
  engine.setTile(-51, -50, TileType.SCARLET_WORKBENCH);
  internal.placedTilesSet.add('-51,-50');
  internal.syncPlacedWorkbenches();
  assert(
    (engine.player.unlockedWorkbenches ?? []).includes('SCARLET_WORKBENCH'),
    'Negative-coord workbench unlocks SCARLET_WORKBENCH via placedTilesSet'
  );

  // Enemy within turret range in negative quadrant
  engine.enemies = [createEnemyInstance('neg_slime', EnemyType.SLIME, -49.5, -52.5)];
  engine.projectiles = [];
  engine.drops = [
    {
      id: 'd_neg',
      itemId: 'copper_ore',
      count: 1,
      x: -45.5,
      y: -47.5,
      vx: 0,
      vy: 0,
      bobPhase: 0,
      pickupDelay: 0,
    },
  ];
  const dropBeforeDist = Math.hypot(-47.5 - engine.drops[0].x, -47.5 - engine.drops[0].y);
  internal.updatePlacedStructures(0.1);
  const dropAfterDist = Math.hypot(-47.5 - engine.drops[0].x, -47.5 - engine.drops[0].y);

  assertEqual(engine.projectiles.length, 1, 'Galaxite turret fired projectile in negative coords');
  assert(dropAfterDist < dropBeforeDist, 'Item collector pulled drop in negative coords');
});

runTest('7. Glurchの負座標跳躍・壁破壊・着地スライム生成（LEGACY_640 & CORE_CENTERED）', () => {
  // A. LEGACY_640 verification at NE arena (366, 274)
  const legacyEngine = createLegacyTestEngine();
  const legacyInternal = asInternal(legacyEngine);
  const legacyGlurch = legacyEngine.enemies.find((e) => e.type === EnemyType.BOSS_GLURCH)!;
  assert(Boolean(legacyGlurch), 'LEGACY_640 Glurch exists');
  legacyEngine.setTile(368, 274, TileType.DIRT_WALL);
  legacyInternal.destroyWallsAroundGlurch(366.5, 274.5, 3.5);
  assertEqual(
    legacyEngine.getTile(368, 274),
    legacyEngine.getBaseFloor(368, 274),
    'LEGACY_640 Glurch breaks nearby wall down to baseFloor'
  );

  // B. CORE_CENTERED verification: NE arena has negative Y (+46, -46), plus deep negative (-40, -40)
  const coreEngine = createCoreCenteredTestEngine();
  const coreInternal = asInternal(coreEngine);
  const glurch = coreEngine.enemies.find((e) => e.type === EnemyType.BOSS_GLURCH)!;
  assert(glurch.x > 40 && glurch.y < -40, `CORE_CENTERED Glurch spawns at (+46.5, -45.5), got (${glurch.x}, ${glurch.y})`);

  // Move Glurch to negative quadrant (-40.5, -40.5) and trigger WINDUP -> LEAP
  glurch.x = -40.5;
  glurch.y = -40.5;
  glurch.homeX = -40.5;
  glurch.homeY = -40.5;
  glurch.isAggroed = true;
  glurch.aiState = 'WINDUP';
  glurch.stateTimer = 0.01;

  for (let y = -46; y <= -34; y++) {
    for (let x = -46; x <= -34; x++) {
      coreEngine.setTile(x, y, TileType.DIRT_FLOOR);
      coreEngine.setBaseFloor(x, y, TileType.DIRT_FLOOR);
    }
  }
  // Place wall on leap path outside landing slime radius (1.95) but inside break radius (3.5)
  coreEngine.setTile(-39, -39, TileType.DIRT_WALL);
  coreEngine.setTile(-38, -38, TileType.BEDROCK); // unbreakable must remain intact
  coreEngine.player.x = -36.5;
  coreEngine.player.y = -37.5;
  coreEngine.enemies = [glurch];

  coreInternal.updateEnemies(0.02); // WINDUP -> LEAP
  assertEqual(glurch.aiState, 'LEAP', 'Glurch transitioned to LEAP in negative quadrant');
  assert(glurch.targetX! < -35 && glurch.targetY! < -35, `Glurch leap target preserved negative coords (${glurch.targetX}, ${glurch.targetY})`);

  // Complete leap
  glurch.stateTimer = 0.01;
  coreInternal.updateEnemies(0.02);
  assertEqual(glurch.aiState, 'IDLE', 'Glurch completed leap');
  assertEqual(coreEngine.getTile(-39, -39), TileType.DIRT_FLOOR, 'Glurch broke DIRT_WALL in negative coords');
  assertEqual(coreEngine.getTile(-38, -38), TileType.BEDROCK, 'Glurch did NOT break BEDROCK in negative coords');

  // Verify landing slime generated around (-36.5, -37.5)
  coreEngine.setTile(-36, -37, TileType.DIRT_FLOOR);
  coreInternal.placeGlurchLandingSlime(-36.5, -37.5);
  assertEqual(coreEngine.getTile(-36, -37), TileType.SLIME_GROUND, 'Glurch generated landing slime in negative coords');

  // Verify Glurch cannot break out-of-bounds or ungenerated tiles
  assertEqual(coreInternal.canGlurchDestroyTile(-321, -40, TileType.DIRT_WALL), false, 'OOB tile cannot be broken by Glurch');
});

runTest('8. Ghormの4象限軌道維持（半径250）と負座標区間での壁破壊', () => {
  // A. Check LEGACY_640 Ghorm orbit radius unchanged
  const legacyEngine = createLegacyTestEngine();
  const legacyRadius = asInternal(legacyEngine).getGhormOrbitRadius();
  assertEqual(legacyRadius, Math.min(GHORM_ORBIT_RADIUS, Math.floor(WORLD_WIDTH * 0.39)), 'LEGACY_640 Ghorm radius preserved');

  // B. Check CORE_CENTERED 4 quadrants orbit & wall crushing
  const engine = createCoreCenteredTestEngine();
  const internal = asInternal(engine);
  assertEqual(internal.getGhormOrbitRadius(), legacyRadius, 'CORE_CENTERED Ghorm radius matches LEGACY_640');

  const ghorm = engine.enemies.find((e) => e.type === EnemyType.BOSS_GHORM)!;
  engine.enemies = [ghorm];
  // Put player far away so Ghorm stays in ORBIT (not enraged CHASE)
  engine.player.x = 0.5;
  engine.player.y = 2.5;
  ghorm.hp = ghorm.maxHp;

  const r = internal.getGhormOrbitRadius();
  const quadrantAngles = [
    0,              // +X, 0 (Q1/East)
    Math.PI * 0.5,  // 0, +Y (Q4/South)
    Math.PI,        // -X, 0 (Q3/West - negative X!)
    -Math.PI * 0.5, // 0, -Y (Q2/North - negative Y!)
    -Math.PI * 0.75 // -X, -Y (Q2/NW - both negative!)
  ];

  for (const ang of quadrantAngles) {
    ghorm.orbitAngle = ang;
    ghorm.x = Math.cos(ang) * r + 0.5;
    ghorm.y = Math.sin(ang) * r + 0.5;
    const tx = Math.floor(ghorm.x);
    const ty = Math.floor(ghorm.y);

    // Place soft wall + Great Wall/Bedrock test at each quadrant point
    engine.setTile(tx, ty, TileType.DIRT_WALL);
    engine.setBaseFloor(tx, ty, TileType.STONE_FLOOR);

    internal.updateEnemies(0.016);

    const distFromCore = Math.hypot(ghorm.x - 0.5, ghorm.y - 0.5);
    assert(Math.abs(distFromCore - r) < 1.0, `Ghorm stays on radius ${r} at angle ${ang.toFixed(2)} (dist=${distFromCore.toFixed(2)})`);
    assertEqual(engine.getTile(tx, ty), TileType.SLIME_GROUND, `Ghorm crushed DIRT_WALL into SLIME_GROUND at (${tx},${ty})`);
  }
});

runTest('9. Malugazの王座フォールバック・床火処理・宝箱出現座標', () => {
  const engine = createCoreCenteredTestEngine();
  const internal = asInternal(engine);

  // Simulate missing bossSigils on loadSavedWorld fallback logic
  engine.world.bossSigils = undefined;
  const { cx, cy } = engine.getCoreCenter();
  const bounds = engine.getWorldBounds();
  const resolvedSigils = {
    glurch: { tx: cx + 46, ty: cy - 46 },
    ghorm: { tx: Math.min(bounds.maxTx - 5, cx + GHORM_ORBIT_RADIUS), ty: cy },
    malugaz: {
      tx: Math.max(bounds.minTx + 12, cx + MALUGAZ_THRONE_OFFSET_X),
      ty: Math.max(bounds.minTy + 12, cy + MALUGAZ_THRONE_OFFSET_Y),
    },
  };
  assertEqual(resolvedSigils.malugaz.tx, -160, 'Malugaz fallback tx === -160 (not clamped to +12)');
  assertEqual(resolvedSigils.malugaz.ty, -160, 'Malugaz fallback ty === -160 (not clamped to +12)');
  assertEqual(resolvedSigils.ghorm.tx, 250, 'Ghorm fallback tx === 250');

  engine.world.bossSigils = resolvedSigils;

  // Verify chest placement near (-160, -160) avoids THRONE_CREST and lands in negative coords
  const chestPos = internal.findBossChestTile(-160.5, -160.5);
  assert(
    chestPos.tx <= -154 && chestPos.tx >= -166 && chestPos.ty <= -154 && chestPos.ty >= -166,
    `Malugaz boss chest spawned near throne (-160,-160), got (${chestPos.tx}, ${chestPos.ty})`
  );
  assert(
    !(chestPos.tx === -160 && chestPos.ty === -160),
    'Boss chest does not overwrite THRONE_CREST at (-160,-160)'
  );

  // Dynamic default: findBossChestTile outside [-320, 319] works without clamping when outer chunk is generated
  const cw9 = engine.getChunkWorld()!;
  cw9.createChunk(-15, -15);
  engine.setTile(-460, -460, TileType.DIRT_FLOOR);
  const outerChest = internal.findBossChestTile(-460.5, -460.5);
  assert(outerChest.tx < -320 && outerChest.ty < -320, `Outer chest spawns unclamped outside 640x640, got (${outerChest.tx},${outerChest.ty})`);

  // Fixed-bounds mode: near NW edge (-319.5, -319.5) clamps safely inside playable margin (-318, -318) and avoids BEDROCK
  engine.setDynamicWorldBoundsEnabled(false);
  engine.setTile(-317, -318, TileType.DIRT_FLOOR);
  const edgeChest = internal.findBossChestTile(-319.8, -319.8);
  assert(edgeChest.tx >= -318 && edgeChest.ty >= -318, `Edge chest respects minSafe bounds, got (${edgeChest.tx},${edgeChest.ty})`);
  assert(engine.getTile(edgeChest.tx, edgeChest.ty) !== TileType.BEDROCK, 'Edge chest does not replace BEDROCK');
  engine.setDynamicWorldBoundsEnabled(true);
});

runTest('10. 境界外・未生成チャンクアクセスの安全性（LEGACY_640 & CORE_CENTERED）', () => {
  const legacyEngine = createLegacyTestEngine();
  legacyEngine.setDynamicWorldBoundsEnabled(false);
  const legacyChunkCount = legacyEngine.getChunkWorld()!.getLoadedChunkCount();

  for (const [ox, oy] of [
    [-1, -1],
    [-320, -320],
    [640, 640],
    [10.5, 20],
    [Number.NaN, 0],
  ]) {
    assertEqual(legacyEngine.isInWorldBounds(ox, oy), false, `LEGACY OOB (${ox},${oy})`);
    assertEqual(legacyEngine.getTile(ox, oy), TileType.BEDROCK, `LEGACY OOB getTile (${ox},${oy})`);
    assertEqual(legacyEngine.getBaseFloor(ox, oy), TileType.DIRT_FLOOR, `LEGACY OOB getBaseFloor (${ox},${oy})`);
    assertEqual(legacyEngine.isExplored(ox, oy), false, `LEGACY OOB isExplored (${ox},${oy})`);
    legacyEngine.setTile(ox, oy, TileType.TORCH);
    legacyEngine.setBaseFloor(ox, oy, TileType.SEA_FLOOR);
    legacyEngine.setExplored(ox, oy, true);
  }
  assertEqual(legacyEngine.getChunkWorld()!.getLoadedChunkCount(), legacyChunkCount, 'LEGACY OOB created 0 chunks');

  const coreEngine = createCoreCenteredTestEngine();
  const coreInternal = asInternal(coreEngine);
  const coreChunkWorld = coreEngine.getChunkWorld()!;
  const coreChunkCount = coreChunkWorld.getLoadedChunkCount();

  // Dynamic default: integer outer coords are in bounds, yet ungenerated chunks remain safe & do not auto-create on read/write
  for (const [ox, oy] of [
    [-321, 0],
    [0, -321],
    [320, 0],
    [0, 320],
  ]) {
    assertEqual(coreEngine.isInWorldBounds(ox, oy), true, `CORE_CENTERED dynamic outer inBounds (${ox},${oy})`);
    assertEqual(coreInternal.isTileInGeneratedChunk(ox, oy), false, `CORE_CENTERED dynamic ungenerated=false (${ox},${oy})`);
    assertEqual(coreEngine.getTile(ox, oy), TileType.BEDROCK, `CORE_CENTERED dynamic ungenerated getTile (${ox},${oy})`);
    assertEqual(coreEngine.getBaseFloor(ox, oy), TileType.DIRT_FLOOR, `CORE_CENTERED dynamic ungenerated getBaseFloor (${ox},${oy})`);
    assertEqual(coreEngine.isExplored(ox, oy), false, `CORE_CENTERED dynamic ungenerated isExplored (${ox},${oy})`);
    coreEngine.setTile(ox, oy, TileType.TORCH);
    coreEngine.setBaseFloor(ox, oy, TileType.SEA_FLOOR);
    coreEngine.setExplored(ox, oy, true);
    coreInternal.spawnFloorFire(ox, oy, 5);
  }
  assertEqual(coreChunkWorld.getLoadedChunkCount(), coreChunkCount, 'CORE_CENTERED dynamic ungenerated writes created 0 chunks');
  assertEqual(coreChunkWorld.getDirtyChunks().length, 0, 'CORE_CENTERED dynamic ungenerated writes dirtied 0 chunks');

  // Fixed-bounds legacy mode: [-320, 319] outside is rejected as OOB
  coreEngine.setDynamicWorldBoundsEnabled(false);
  for (const [ox, oy] of [
    [-321, 0],
    [0, -321],
    [320, 0],
    [0, 320],
    [-10.2, -10],
    [Number.POSITIVE_INFINITY, 0],
  ]) {
    assertEqual(coreEngine.isInWorldBounds(ox, oy), false, `CORE_CENTERED OOB (${ox},${oy})`);
    assertEqual(coreInternal.isTileInGeneratedChunk(ox, oy), false, `CORE_CENTERED OOB generated=false (${ox},${oy})`);
    assertEqual(coreEngine.getTile(ox, oy), TileType.BEDROCK, `CORE_CENTERED OOB getTile (${ox},${oy})`);
    assertEqual(coreEngine.getBaseFloor(ox, oy), TileType.DIRT_FLOOR, `CORE_CENTERED OOB getBaseFloor (${ox},${oy})`);
    assertEqual(coreEngine.isExplored(ox, oy), false, `CORE_CENTERED OOB isExplored (${ox},${oy})`);
    coreEngine.setTile(ox, oy, TileType.TORCH);
    coreEngine.setBaseFloor(ox, oy, TileType.SEA_FLOOR);
    coreEngine.setExplored(ox, oy, true);
    coreInternal.spawnFloorFire(ox, oy, 5);
  }
  assertEqual(coreChunkWorld.getLoadedChunkCount(), coreChunkCount, 'CORE_CENTERED OOB created 0 chunks');
  assertEqual(coreChunkWorld.getDirtyChunks().length, 0, 'CORE_CENTERED OOB dirtied 0 chunks');
});

console.log(`\nSummary: ${passed} passed, ${failed} failed.`);
if (failed > 0) {
  process.exit(1);
}
