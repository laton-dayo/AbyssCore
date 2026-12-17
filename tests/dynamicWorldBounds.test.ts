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

interface CanvasCall {
  op: string;
  args: unknown[];
  fillStyle?: string | CanvasGradient | CanvasPattern;
}

function createMockCanvas(width: number, height: number) {
  const calls: CanvasCall[] = [];
  const noop = () => {};
  const grad = { addColorStop: noop };
  const ctx: Record<string, unknown> = {
    imageSmoothingEnabled: false,
    fillStyle: '#000',
    strokeStyle: '#000',
    globalAlpha: 1,
    lineWidth: 1,
    font: '12px sans-serif',
    textAlign: 'left',
    textBaseline: 'top',
    save: noop,
    restore: noop,
    scale: noop,
    translate: noop,
    rotate: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    rect: noop,
    clip: noop,
    arcTo: noop,
    quadraticCurveTo: noop,
    bezierCurveTo: noop,
    ellipse: noop,
    setLineDash: noop,
    fill: noop,
    stroke: noop,
    clearRect: noop,
    strokeText: noop,
    measureText: () => ({ width: 10 }),
    fillRect: (x: number, y: number, w: number, h: number) => {
      calls.push({ op: 'fillRect', args: [x, y, w, h], fillStyle: ctx.fillStyle as string });
    },
    strokeRect: (x: number, y: number, w: number, h: number) => {
      calls.push({ op: 'strokeRect', args: [x, y, w, h] });
    },
    drawImage: (...args: unknown[]) => {
      calls.push({ op: 'drawImage', args });
    },
    arc: (x: number, y: number, r: number, s: number, e: number) => {
      calls.push({ op: 'arc', args: [x, y, r, s, e], fillStyle: ctx.fillStyle as string });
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
    putImageData: noop,
    createRadialGradient: () => grad,
    createLinearGradient: () => grad,
  };

  return {
    width,
    height,
    getContext: () => ctx as unknown as CanvasRenderingContext2D,
    _calls: calls,
  };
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
  createElement: () => createMockCanvas(32, 32),
};

import { createDeterministicChunkGenerator } from '../src/game/chunkGenerator';
import { CHUNK_SIZE, ChunkWorld, getChunkKey } from '../src/game/chunkWorld';
import { GameEngine } from '../src/game/engine';
import {
  clearInMemoryV2FallbackStore,
  createMemoryV3StoreDriver,
  setCustomV2StoreDriver,
  setCustomV3StoreDriver,
  V3ChunkStoreDriver,
} from '../src/game/indexedDbSaveStore';
import { LEGACY_CORE_X, LEGACY_CORE_Y, LegacyWorldAdapter } from '../src/game/legacyWorldAdapter';
import {
  buildSerializedSaveV2,
  saveGameToStorage,
} from '../src/game/storage';
import { EnemyType, GamePhase, HudSnapshot, LegacyWorldData, TileType } from '../src/game/types';
import { clampWorldMapCenter, worldToWorldMapScreen } from '../src/game/viewportCoords';
import { CORE_X, CORE_Y, generateWorld, WORLD_WIDTH } from '../src/game/worldGen';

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

function createEngine(onHudUpdate?: (snap: HudSnapshot) => void): GameEngine {
  return new GameEngine({
    onHudUpdate: onHudUpdate ?? (() => {}),
    onOpenChest: () => {},
    onOpenCrafting: () => {},
    onGameOver: () => {},
  });
}

function createSamplePlayer(): GameEngine['player'] {
  const tmp = createEngine();
  tmp.initNewWorld();
  return structuredClone(tmp.player);
}

function resetStores(v3Driver: V3ChunkStoreDriver | null): void {
  clearInMemoryV2FallbackStore();
  memoryStorage.clear();
  setCustomV2StoreDriver(null);
  setCustomV3StoreDriver(v3Driver);
}

type EngineInternal = {
  openGreatWall: () => void;
  clearLegacyWorldBorderBedrock: () => number;
  revealAroundPlayer: (radius: number) => void;
  spawnAmbientEnemies: (targetCount: number) => void;
  updateEnemies: (dt: number) => void;
  updateDrops: (dt: number) => void;
  useOffhand: () => void;
  breakTile: (tx: number, ty: number, tile: TileType) => void;
  tickFurnaces: (dt: number) => void;
  findBossChestTile: (nearX: number, nearY: number) => { tx: number; ty: number };
  isTileInGeneratedChunk: (tx: number, ty: number) => boolean;
  placedTilesSet: Set<string>;
};

function asInternal(engine: GameEngine): EngineInternal {
  return engine as unknown as EngineInternal;
}

async function main(): Promise<void> {
  try {
    await runTest('1. dynamicWorldBounds がデフォルトで有効になりHUDへ通知される', async () => {
      const driver = createMemoryV3StoreDriver();
      resetStores(driver);

      let latestHud: HudSnapshot | undefined;
      const engine = createEngine((hud) => {
        latestHud = hud;
      });
      engine.initNewWorld();

      assertEqual(engine.isDynamicWorldBoundsEnabled(), true, 'dynamicWorldBounds defaults to true');
      assertEqual(latestHud?.dynamicWorldBounds, true, 'HudSnapshot.dynamicWorldBounds === true');
      assertEqual(engine.getCoordinateSpace(), 'CORE_CENTERED', 'coordinateSpace is CORE_CENTERED');
      assertEqual(engine.getCoreCenter().cx, 0, 'core cx === 0');
      assertEqual(engine.getCoreCenter().cy, 0, 'core cy === 0');
      assertEqual(engine.isInWorldBounds(-450, -450), true, 'outer negative coord in bounds');
      assertEqual(engine.isInWorldBounds(450, 450), true, 'outer positive coord in bounds');
    });

    await runTest('2. プレイヤーが(0,0)起点から旧640×640境界の4方向(N/S/E/W)外へ実際に移動できる', async () => {
      const driver = createMemoryV3StoreDriver();
      resetStores(driver);

      const engine = createEngine();
      engine.initNewWorld();
      const internal = asInternal(engine);
      internal.openGreatWall();

      // Test crossing each cardinal boundary (-320, +319) by walking with WASD keys
      const crossings: Array<{
        dir: string;
        startX: number;
        startY: number;
        key: string;
        clearRect: [number, number, number, number];
        check: (x: number, y: number) => boolean;
      }> = [
        {
          dir: 'North (y < -320)',
          startX: 0.5,
          startY: -317.5,
          key: 'KeyW',
          clearRect: [-1, -326, 2, -316],
          check: (_x, y) => y < -321,
        },
        {
          dir: 'South (y >= 320)',
          startX: 0.5,
          startY: 317.5,
          key: 'KeyS',
          clearRect: [-1, 316, 2, 326],
          check: (_x, y) => y > 321,
        },
        {
          dir: 'West (x < -320)',
          startX: -317.5,
          startY: 0.5,
          key: 'KeyA',
          clearRect: [-326, -1, -316, 2],
          check: (x) => x < -321,
        },
        {
          dir: 'East (x >= 320)',
          startX: 317.5,
          startY: 0.5,
          key: 'KeyD',
          clearRect: [316, -1, 326, 2],
          check: (x) => x > 321,
        },
      ];

      for (const c of crossings) {
        engine.player.x = c.startX;
        engine.player.y = c.startY;
        engine.cameraX = c.startX;
        engine.cameraY = c.startY;
        engine.updateChunkStreaming(1280, 720, 64);

        // Verify legacy 2-tile border bedrock is gone after openGreatWall()
        const [x0, y0, x1, y1] = c.clearRect;
        for (let ty = y0; ty <= y1; ty++) {
          for (let tx = x0; tx <= x1; tx++) {
            assert(
              engine.getTile(tx, ty) !== TileType.BEDROCK,
              `${c.dir} border tile (${tx},${ty}) cleared from BEDROCK`
            );
            engine.setTile(tx, ty, TileType.DIRT_FLOOR);
          }
        }

        engine.keys.clear();
        engine.keys.add(c.key);
        for (let step = 0; step < 30; step++) {
          engine.update(0.05, GamePhase.PLAYING, 1280, 720);
        }
        engine.keys.clear();

        assert(
          c.check(engine.player.x, engine.player.y),
          `${c.dir}: player moved past legacy border -> (${engine.player.x.toFixed(2)}, ${engine.player.y.toFixed(2)})`
        );
      }
    });

    await runTest('3. 負方向を含む外縁チャンクが正しく決定論的に生成される', async () => {
      const driver = createMemoryV3StoreDriver();
      resetStores(driver);

      const engine = createEngine();
      engine.initNewWorld();
      const cw = engine.getChunkWorld()!;

      engine.player.x = -380.5;
      engine.player.y = -370.5;
      engine.cameraX = engine.player.x;
      engine.cameraY = engine.player.y;
      engine.updateChunkStreaming(1280, 720, 64);

      assertEqual(cw.hasChunk(-12, -12), true, 'negative outer chunk (-12,-12) streamed in');
      assertEqual(cw.hasChunk(-13, -12), true, 'negative outer chunk (-13,-12) streamed in');
      assertEqual(cw.getChunk(-12, -12)!.generated, true, 'chunk (-12,-12) flagged generated');
      assert(cw.getTile(-380, -370) !== undefined, 'outer negative tile (-380,-370) exists');
    });

    await runTest('4. 境界外でのタイル設置・破壊(設置物・床・壁)が正常動作する', async () => {
      const driver = createMemoryV3StoreDriver();
      resetStores(driver);

      const engine = createEngine();
      engine.initNewWorld();
      const internal = asInternal(engine);

      const targets: Array<[number, number]> = [
        [420, 350],
        [-420, -350],
      ];
      for (const [tx, ty] of targets) {
        engine.player.x = tx + 0.5;
        engine.player.y = ty + 2.5;
        engine.cameraX = engine.player.x;
        engine.cameraY = engine.player.y;
        engine.updateChunkStreaming(1280, 720, 64);

        engine.setBaseFloor(tx, ty, TileType.STONE_FLOOR);
        engine.setTile(tx, ty, TileType.SCARLET_WALL);
        assertEqual(engine.getTile(tx, ty), TileType.SCARLET_WALL, `placed wall at (${tx},${ty})`);

        // Destroy wall with breakTile -> restores baseFloor
        internal.breakTile(tx, ty, TileType.SCARLET_WALL);
        assertEqual(engine.getTile(tx, ty), TileType.STONE_FLOOR, `breakTile restored floor at (${tx},${ty})`);

        // Place torch outside legacy bounds
        engine.setTile(tx, ty, TileType.TORCH);
        assertEqual(engine.getTile(tx, ty), TileType.TORCH, `torch placed at (${tx},${ty})`);
      }
    });

    await runTest('5. 境界外での探索状態(explored)が記録・保持される', async () => {
      const driver = createMemoryV3StoreDriver();
      resetStores(driver);

      const engine = createEngine();
      engine.initNewWorld();
      const internal = asInternal(engine);

      engine.player.x = -410.5;
      engine.player.y = 390.5;
      engine.cameraX = engine.player.x;
      engine.cameraY = engine.player.y;
      engine.updateChunkStreaming(1280, 720, 64);
      internal.revealAroundPlayer(8);

      assertEqual(engine.isExplored(-410, 390), true, 'tile (-410,390) marked explored');
      assertEqual(engine.isExplored(-412, 392), true, 'nearby tile (-412,392) marked explored');
    });

    await runTest('6. 境界外チャンクがIndexedDB v3へ永続化される', async () => {
      const driver = createMemoryV3StoreDriver();
      resetStores(driver);

      const engine = createEngine();
      engine.initNewWorld();
      engine.player.x = 450.5;
      engine.player.y = -450.5;
      engine.cameraX = engine.player.x;
      engine.cameraY = engine.player.y;
      engine.updateChunkStreaming(1280, 720, 64);

      engine.setTile(450, -450, TileType.GALAXITE_ORE);
      engine.setExplored(450, -450, true);
      assertEqual(await engine.saveNowAsync(), true, 'v3 save with outer chunk succeeds');

      const worldId = engine.getWorldId();
      const rawOuter = driver.getChunkRawInternal(worldId, '14,-15');
      assert(rawOuter !== null, 'outer chunk (14,-15) stored in IndexedDB v3');
    });

    await runTest('7. 境界外チャンクのLRUアンロードとIndexedDBからの再読み込みで変更・探索が復元される', async () => {
      const driver = createMemoryV3StoreDriver();
      resetStores(driver);

      const engine = createEngine();
      engine.initNewWorld();
      const cw = engine.getChunkWorld()!;

      // Travel to far NW outer chunk (-15, -15) -> tile (-470, -470)
      engine.player.x = -470.5;
      engine.player.y = -470.5;
      engine.cameraX = engine.player.x;
      engine.cameraY = engine.player.y;
      engine.updateChunkStreaming(1280, 720, 64);

      engine.setTile(-470, -470, TileType.CRYSTAL_WALL);
      engine.setBaseFloor(-470, -470, TileType.LIT_FLOOR);
      engine.setExplored(-470, -470, true);
      assertEqual(await engine.saveNowAsync(), true, 'outer chunk (-15,-15) saved to IDB v3');

      // Move back near core so (-15,-15) becomes unload candidate, then unload safely
      engine.player.x = 0.5;
      engine.player.y = 2.5;
      engine.cameraX = 0.5;
      engine.cameraY = 2.5;
      engine.updateChunkStreaming(1280, 720, 0);

      const unloadRes = await engine.unloadChunkSafelyAsync(-15, -15);
      assertEqual(unloadRes.unloaded, true, 'outer chunk (-15,-15) unloaded safely via LRU');
      assertEqual(cw.hasChunk(-15, -15), false, 'chunk (-15,-15) evicted from RAM');
      // Legacy 400 chunks stay protected
      assertEqual(cw.hasChunk(0, 0), true, 'legacy core chunk (0,0) remains loaded');

      // Reload from IndexedDB
      const resolved = await engine.resolveChunkAsync(-15, -15);
      assertEqual(resolved.chunk.cx, -15, 'chunk (-15,-15) reloaded');
      assertEqual(resolved.chunk.cy, -15, 'chunk (-15,-15) cy matches');
      assertEqual(resolved.source, 'INDEXED_DB', 'reloaded from INDEXED_DB');
      assertEqual(engine.getTile(-470, -470), TileType.CRYSTAL_WALL, 'custom outer tile restored');
      assertEqual(engine.getBaseFloor(-470, -470), TileType.LIT_FLOOR, 'custom outer baseFloor restored');
      assertEqual(engine.isExplored(-470, -470), true, 'outer explored state restored');
    });

    await runTest('8. 未永続化の外縁チャンクが再訪問・別インスタンスで同一シードから決定論的に再生成される', async () => {
      const driverA = createMemoryV3StoreDriver();
      resetStores(driverA);

      const engineA = createEngine();
      engineA.initNewWorld();
      const seed = engineA.world.seed;

      engineA.player.x = 580.5;
      engineA.player.y = 580.5;
      engineA.cameraX = 580.5;
      engineA.cameraY = 580.5;
      engineA.updateChunkStreaming(1280, 720, 64);

      const sampleA: TileType[] = [];
      for (let dy = 0; dy < CHUNK_SIZE; dy++) {
        for (let dx = 0; dx < CHUNK_SIZE; dx++) {
          sampleA.push(engineA.getTile(18 * CHUNK_SIZE + dx, 18 * CHUNK_SIZE + dy));
        }
      }

      // Unload cleanly without persisting chunk (18,18) into driverA (so re-resolve regenerates from seed)
      engineA.player.x = 0.5;
      engineA.player.y = 2.5;
      engineA.cameraX = 0.5;
      engineA.cameraY = 2.5;
      engineA.updateChunkStreaming(1280, 720, 0);
      assert(engineA.getChunkWorld()!.hasChunk(18, 18), 'chunk (18,18) existed before unload');
      const cwA = engineA.getChunkWorld()!;
      cwA.unloadChunk(18, 18);
      assertEqual(cwA.hasChunk(18, 18), false, 'unpersisted chunk (18,18) removed from memory');

      const reGen = await engineA.resolveChunkAsync(18, 18);
      assertEqual(reGen.chunk.cx, 18, 'unpersisted outer chunk (18,18) regenerated');
      assertEqual(reGen.source, 'GENERATOR', 're-resolved via deterministic GENERATOR');
      for (let dy = 0; dy < CHUNK_SIZE; dy++) {
        for (let dx = 0; dx < CHUNK_SIZE; dx++) {
          assertEqual(
            engineA.getTile(18 * CHUNK_SIZE + dx, 18 * CHUNK_SIZE + dy),
            sampleA[dy * CHUNK_SIZE + dx],
            `revisited outer chunk (18,18) identical at (${dx},${dy})`
          );
        }
      }

      // Separate ChunkWorld instance with same seed produces identical chunk (18,18)
      const freshCw = new ChunkWorld(seed, { generator: createDeterministicChunkGenerator() });
      freshCw.createChunk(18, 18);

      for (let dy = 0; dy < CHUNK_SIZE; dy++) {
        for (let dx = 0; dx < CHUNK_SIZE; dx++) {
          assertEqual(
            freshCw.getTile(18 * CHUNK_SIZE + dx, 18 * CHUNK_SIZE + dy),
            sampleA[dy * CHUNK_SIZE + dx],
            `fresh ChunkWorld outer chunk (18,18) identical at (${dx},${dy})`
          );
        }
      }
    });

    await runTest('9. 既存の640×640範囲内の地形・ボス・構造物が破壊されない', async () => {
      const driver = createMemoryV3StoreDriver();
      resetStores(driver);

      const engine = createEngine();
      engine.initNewWorld();

      // Core, initial player pos, Great Wall ring, Glurch/Ghorm/Malugaz positions remain unchanged
      assertEqual(engine.getTile(0, 0), TileType.CORE_ALTAR, 'Core at (0,0)');
      assertEqual(engine.player.x, 0.5, 'Player initial x === 0.5');
      assertEqual(engine.player.y, 2.5, 'Player initial y === 2.5');
      assertEqual(engine.getTile(-281, 0), TileType.GREAT_WALL, 'Great Wall intact at (-281, 0)');
      assertEqual(engine.getTile(281, 0), TileType.GREAT_WALL, 'Great Wall intact at (281, 0)');
      assertEqual(engine.getTile(-320, 0), TileType.BEDROCK, 'Legacy initial rim BEDROCK intact before Great Wall opens');

      const glurch = engine.enemies.find((e) => e.type === EnemyType.BOSS_GLURCH);
      const ghorm = engine.enemies.find((e) => e.type === EnemyType.BOSS_GHORM);
      assert(Boolean(glurch), 'Glurch exists');
      assert(Boolean(ghorm), 'Ghorm exists');
      assertEqual(engine.getTile(-160, -160), TileType.THRONE_CREST, 'Malugaz throne crest intact at (-160,-160)');
      assertEqual(engine.world.bossSigils?.malugaz?.tx, -160, 'Malugaz sigil tx === -160');
      assertEqual(engine.world.bossSigils?.malugaz?.ty, -160, 'Malugaz sigil ty === -160');
      assert(Math.hypot(glurch!.x, glurch!.y) < 100, 'Glurch in inner zone');
      assert(Math.hypot(ghorm!.x, ghorm!.y) > 200 && Math.hypot(ghorm!.x, ghorm!.y) < 270, 'Ghorm on ~249 ring');

      // Check 400 legacy chunks still match worldGen output byte-for-byte
      const gen = generateWorld(engine.world.seed);
      const cw = engine.getChunkWorld()!;
      assertEqual(cw.getLoadedChunkCount(), 400, 'starts with exact 400 chunks');
      for (const sample of [
        [0, 0],
        [-320, -320],
        [319, 319],
        [-160, -160],
        [45, -45],
      ]) {
        const [tx, ty] = sample;
        const lx = tx + LEGACY_CORE_X;
        const ly = ty + LEGACY_CORE_Y;
        assertEqual(
          engine.getTile(tx, ty),
          gen.world.tiles[ly * WORLD_WIDTH + lx] as TileType,
          `legacy tile (${tx},${ty}) matches generateWorld`
        );
      }
    });

    await runTest('10. 大いなる壁(Great Wall)の仕様と開放後の外縁ベッドロック解除が維持される', async () => {
      const driver = createMemoryV3StoreDriver();
      resetStores(driver);

      const engine = createEngine();
      engine.initNewWorld();
      const internal = asInternal(engine);

      assertEqual(engine.world.greatWallOpened, false, 'Great Wall starts closed');
      assertEqual(engine.getTile(0, -281), TileType.GREAT_WALL, 'Great Wall blocks at r=281');
      assertEqual(engine.getTile(-320, 12), TileType.BEDROCK, 'Outer legacy edge is BEDROCK before openGreatWall');

      internal.openGreatWall();
      assertEqual(engine.world.greatWallOpened, true, 'Great Wall opened');
      assert(engine.getTile(0, -281) !== TileType.GREAT_WALL, 'Great Wall ring cleared');
      assert(engine.getTile(-320, 12) !== TileType.BEDROCK, 'West legacy rim BEDROCK cleared after openGreatWall');
      assert(engine.getTile(319, 12) !== TileType.BEDROCK, 'East legacy rim BEDROCK cleared after openGreatWall');
      assert(engine.getTile(12, -320) !== TileType.BEDROCK, 'North legacy rim BEDROCK cleared after openGreatWall');
      assert(engine.getTile(12, 319) !== TileType.BEDROCK, 'South legacy rim BEDROCK cleared after openGreatWall');
    });

    await runTest('11. 既存セーブ(v1 / 旧v2 / v3)が正常にロードされそのまま外側へ拡張できる', async () => {
      // 11A: v1 -> v3 migration + outer expansion
      {
        const driver = createMemoryV3StoreDriver();
        resetStores(driver);

        const gen = generateWorld(5511);
        const player = createSamplePlayer();
        player.x = CORE_X + 0.5;
        player.y = CORE_Y + 2.5;
        saveGameToStorage(player, gen.world, '粘土の洞窟');

        const engine = createEngine();
        assertEqual(await engine.loadSavedWorldAsync(), true, 'v1 save loads and migrates to v3');
        assertEqual(engine.getLastLoadResult()?.status, 'MIGRATED_V1_TO_V3', 'status MIGRATED_V1_TO_V3');
        assertEqual(engine.isDynamicWorldBoundsEnabled(), true, 'dynamicWorldBounds active after v1 migration');

        // Expand outward beyond legacy bounds
        asInternal(engine).openGreatWall();
        engine.player.x = -360.5;
        engine.player.y = -360.5;
        engine.cameraX = engine.player.x;
        engine.cameraY = engine.player.y;
        engine.updateChunkStreaming(1280, 720, 64);
        assertEqual(engine.getChunkWorld()!.hasChunk(-12, -12), true, 'v1 migrated world streams outer chunks');
      }

      // 11B: legacy v2 (LEGACY_640, greatWallOpened=true) -> v3 clears legacy rim bedrock & expands
      {
        const driver = createMemoryV3StoreDriver();
        resetStores(driver);

        const gen = generateWorld(7722);
        gen.world.greatWallOpened = true;
        const legacyWorld: LegacyWorldData = gen.world;
        const legacyCw = new ChunkWorld(legacyWorld.seed);
        new LegacyWorldAdapter(legacyWorld, legacyCw, {
          coreX: LEGACY_CORE_X,
          coreY: LEGACY_CORE_Y,
        }).migrateAll();

        const player = createSamplePlayer();
        player.x = LEGACY_CORE_X + 318.5;
        player.y = LEGACY_CORE_Y + 0.5;

        const v2Built = buildSerializedSaveV2({
          player,
          world: legacyWorld,
          chunkWorld: legacyCw,
          biomeName: '沈んだ海',
          coordinateSpace: 'LEGACY_640',
          legacyCoreX: LEGACY_CORE_X,
          legacyCoreY: LEGACY_CORE_Y,
        });
        driver.seedRawV2(v2Built.payload);

        const engine = createEngine();
        assertEqual(await engine.loadSavedWorldAsync(), true, 'legacy v2 loads and migrates to v3');
        assertEqual(engine.getLastLoadResult()?.status, 'MIGRATED_V2_TO_V3', 'status MIGRATED_V2_TO_V3');
        assert(engine.getTile(319, 0) !== TileType.BEDROCK, 'greatWallOpened=true cleared east rim bedrock on load');
        engine.updateChunkStreaming(1280, 720, 64);
        assertEqual(engine.getChunkWorld()!.hasChunk(10, 0), true, 'loaded near east border auto-streams chunk (10,0)');
      }

      // 11C: existing v3 save at outer coordinates (-450, 410) reloads directly
      {
        const driver = createMemoryV3StoreDriver();
        resetStores(driver);

        const engineA = createEngine();
        engineA.initNewWorld();
        asInternal(engineA).openGreatWall();
        engineA.player.x = -450.5;
        engineA.player.y = 410.5;
        engineA.cameraX = engineA.player.x;
        engineA.cameraY = engineA.player.y;
        engineA.updateChunkStreaming(1280, 720, 64);
        engineA.setTile(-450, 410, TileType.GOLD_FLOOR);
        assertEqual(await engineA.saveNowAsync(), true, 'v3 save at outer coords succeeds');

        const engineB = createEngine();
        assertEqual(await engineB.loadSavedWorldAsync(), true, 'v3 load at outer coords succeeds');
        assertEqual(engineB.getLastLoadResult()?.status, 'OK_V3', 'status OK_V3');
        assertEqual(engineB.player.x, -450.5, 'outer player.x preserved');
        assertEqual(engineB.player.y, 410.5, 'outer player.y preserved');
        assertEqual(engineB.getTile(-450, 410), TileType.GOLD_FLOOR, 'outer tile preserved');
      }
    });

    await runTest('12. 境界外でも敵・ドロップ・設置物が正常に動作する', async () => {
      const driver = createMemoryV3StoreDriver();
      resetStores(driver);

      const engine = createEngine();
      engine.initNewWorld();
      const internal = asInternal(engine);
      internal.openGreatWall();

      // Move far outside legacy bounds to (520, 520)
      engine.player.x = 520.5;
      engine.player.y = 520.5;
      engine.cameraX = engine.player.x;
      engine.cameraY = engine.player.y;
      engine.updateChunkStreaming(1280, 720, 64);

      // Clear a walkable arena & make sure floor allows ambient spawning
      for (let ty = 505; ty <= 535; ty++) {
        for (let tx = 505; tx <= 535; tx++) {
          engine.setTile(tx, ty, TileType.DIRT_FLOOR);
          engine.setBaseFloor(tx, ty, TileType.DIRT_FLOOR);
        }
      }

      // Ambient enemy spawning outside legacy bounds
      const beforeEnemies = engine.enemies.length;
      internal.spawnAmbientEnemies(beforeEnemies + 12);
      const outerEnemy = engine.enemies.find((e) => Math.abs(e.x) > 350 || Math.abs(e.y) > 350);
      assert(Boolean(outerEnemy), 'ambient enemy spawned outside 640x640 bounds');

      // Item drop pickup outside legacy bounds
      engine.drops.push({
        id: 'outer-drop-1',
        x: 520.6,
        y: 520.5,
        vx: 0,
        vy: 0,
        itemId: 'copper_ore',
        count: 3,
        bobPhase: 0,
        pickupDelay: 0,
      });
      internal.updateDrops(0.2);
      assertEqual(engine.drops.length, 0, 'outer drop picked up by player');

      // Crafting / Furnace station outside legacy bounds processes smelting
      const fKey = '522,520';
      engine.setTile(522, 520, TileType.FURNACE);
      internal.placedTilesSet.add(fKey);
      if (!engine.world.furnaces) engine.world.furnaces = {};
      const furnaces = engine.world.furnaces;
      furnaces[fKey] = {
        key: fKey,
        station: 'FURNACE',
        input: { itemId: 'copper_ore', count: 1 },
        output: null,
        progress: 0,
      };
      internal.tickFurnaces(10.0);
      assertEqual(furnaces[fKey].output?.itemId, 'copper_ingot', 'outer furnace smelted copper_ore');
      assertEqual(furnaces[fKey].output?.count, 1, 'outer furnace output count === 1');
    });

    await runTest('13. メインCanvas・ミニマップ・照明・霧・ワールドマップ・Rift Lens・マップピンが境界外で例外なく動作する', async () => {
      const driver = createMemoryV3StoreDriver();
      resetStores(driver);

      const engine = createEngine();
      engine.initNewWorld();
      const internal = asInternal(engine);
      internal.openGreatWall();

      // Equip rift_lens and blink across East border (318.5 -> > 320)
      engine.player.equipment.offhand = 'rift_lens';
      engine.player.offhandCooldown = 0;
      engine.player.x = 318.5;
      engine.player.y = 0.5;
      engine.cameraX = 318.5;
      engine.cameraY = 0.5;
      engine.updateChunkStreaming(1280, 720, 64);
      for (let tx = 317; tx <= 332; tx++) {
        engine.setTile(tx, 0, TileType.DIRT_FLOOR);
        engine.setTile(tx, 1, TileType.DIRT_FLOOR);
      }
      engine.keys.clear();
      engine.keys.add('KeyD');
      internal.useOffhand();
      engine.keys.clear();
      assert(engine.player.x > 320, `rift_lens blinked across East border to x=${engine.player.x.toFixed(2)}`);

      // Move far to (-460, -440) and exercise render(), renderMinimap(), renderWorldMap(), pins, and MapModal clamp helper
      engine.player.x = -460.5;
      engine.player.y = -440.5;
      engine.cameraX = engine.player.x;
      engine.cameraY = engine.player.y;
      engine.setTile(-460, -440, TileType.TORCH);
      engine.update(0.016, GamePhase.PLAYING, 1280, 720);

      const mainCanvas = createMockCanvas(1280, 720);
      engine.render(mainCanvas.getContext(), 1280, 720);
      assert(mainCanvas._calls.some((c) => c.op === 'drawImage'), 'main canvas renders outer terrain without exceptions');
      assert(mainCanvas._calls.some((c) => c.op === 'fillRect'), 'main canvas renders lighting/fog outside 640x640');

      const miniCanvas = createMockCanvas(160, 160);
      engine.renderMinimap(miniCanvas as unknown as HTMLCanvasElement);
      assert(miniCanvas._calls.some((c) => c.op === 'fillRect'), 'minimap renders outside 640x640');

      // Pin placement & World Map panning/rendering at (-460, -440)
      engine.toggleMapPin(-462, -442);
      assertEqual(engine.world.pins?.some((p) => p.tx === -462 && p.ty === -442), true, 'outer map pin placed');

      const mapCanvas = createMockCanvas(760, 500);
      const panCenter = clampWorldMapCenter(-460.5, -440.5, null);
      assertEqual(panCenter.x, -460.5, 'World Map pans unclamped outside [-320,320]');
      assertEqual(panCenter.y, -440.5, 'World Map pans unclamped Y outside [-320,320]');

      engine.renderWorldMap(mapCanvas as unknown as HTMLCanvasElement, panCenter.x, panCenter.y, 2.5);
      const pinScreen = worldToWorldMapScreen(-461.5, -441.5, panCenter.x, panCenter.y, 760, 500, 2.5);
      const pinArc = mapCanvas._calls.find(
        (c) =>
          c.op === 'arc' &&
          c.args[0] === Math.round(pinScreen.x) &&
          c.args[1] === Math.round(pinScreen.y)
      );
      assert(Boolean(pinArc), 'World Map renders outer pin at expected screen coords');
    });

    await runTest('14. 長距離移動後のLRUチャンクアンロードとメモリ上限管理が機能する', async () => {
      const driver = createMemoryV3StoreDriver();
      resetStores(driver);

      const engine = createEngine();
      engine.initNewWorld();
      const cw = engine.getChunkWorld()!;
      const streaming = engine.getChunkStreamingManager()!;
      assertEqual(cw.getLoadedChunkCount(), 400, 'baseline 400 legacy chunks');
      assert(engine.getChunkMemoryPolicy()!.maxLoadedChunks > 400, 'default memory policy reserves headroom above 400');

      streaming.setMemoryBudget({ maxLoadedChunks: 425 });
      let peakLoaded = 400;

      // Simulate long outer expedition exceeding maxLoadedChunks
      for (const [px, py] of [
        [450.5, 450.5],
        [800.5, 800.5],
        [1150.5, 0.5],
        [0.5, 1150.5],
        [-450.5, -450.5],
        [-800.5, -800.5],
      ]) {
        engine.player.x = px;
        engine.player.y = py;
        engine.cameraX = px;
        engine.cameraY = py;
        engine.updateChunkStreaming(1280, 720, 64);
        peakLoaded = Math.max(peakLoaded, cw.getLoadedChunkCount());
        await engine.evictChunksOverBudgetAsync();
      }

      await engine.saveNowAsync();
      const loadedAfter = cw.getLoadedChunkCount();
      const unloadedCount = streaming.getMetrics().totalUnloadedCount;
      assert(peakLoaded > 425, `outer expedition exceeded budget (peak=${peakLoaded})`);
      assert(unloadedCount > 0, `LRU evicted ${unloadedCount} outer chunks`);
      assert(
        loadedAfter < peakLoaded,
        `chunk count dropped from peak ${peakLoaded} to ${loadedAfter}`
      );
      assertEqual(cw.hasChunk(0, 0), true, 'legacy 400 chunks stay protected during eviction');
      assert(
        engine.getChunkMemoryPolicy()!.maxLoadedChunks >= 400,
        'streaming memory policy stays valid'
      );
      // Unused getChunkKey import sanity check
      assertEqual(getChunkKey(10, -11), '10,-11', 'chunk key formatting valid');
    });
  } finally {
    resetStores(null);
  }

  console.log(`\nSummary: ${passed} passed, ${failed} failed.`);
  if (failed > 0) {
    process.exit(1);
  }
}

void main();
