import { ChunkTileAccess } from '../src/game/chunkTileAccess';
import { ChunkWorld } from '../src/game/chunkWorld';
import { migrateLegacyWorldToChunks } from '../src/game/legacyWorldAdapter';
import { TileType } from '../src/game/types';
import { CORE_X, CORE_Y, generateWorld } from '../src/game/worldGen';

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

runTest('1. 通常座標でのタイル読み込み（0値と未生成の区別含む）', () => {
  const chunkWorld = new ChunkWorld(100);
  const access = new ChunkTileAccess(chunkWorld);

  access.ensureChunk(0, 0);
  assertEqual(access.isChunkGenerated(0, 0), true, 'chunk (0, 0) generated');
  assertEqual(access.isChunkUngenerated(0, 0), false, 'chunk (0, 0) not ungenerated');

  const tile = access.getTile(0, 0);
  assertEqual(tile, TileType.DIRT_FLOOR, 'generated DIRT_FLOOR is 0');
  assert(tile !== undefined, 'generated value 0 is distinct from undefined');

  const status = access.readTile(0, 0);
  assertEqual(status.ok, true, 'readTile ok on generated chunk');
  assertEqual(status.value, TileType.DIRT_FLOOR, 'readTile value');
  assertEqual(status.chunkGenerated, true, 'readTile chunkGenerated');
});

runTest('2. 通常座標でのタイル書き込み', () => {
  const chunkWorld = new ChunkWorld(100);
  const access = new ChunkTileAccess(chunkWorld);
  access.ensureChunk(0, 0);

  const res = access.setTile(12, 18, TileType.COPPER_ORE);
  assertEqual(res.ok, true, 'setTile ok on existing chunk');
  assertEqual(res.createdChunk, false, 'chunk already existed');
  assertEqual(access.getTile(12, 18), TileType.COPPER_ORE, 'written tile persisted');
  assertEqual(access.getTile(12, 19), TileType.DIRT_FLOOR, 'neighbor untouched');
});

runTest('3. baseFloors / explored の読み書き', () => {
  const chunkWorld = new ChunkWorld(100);
  const access = new ChunkTileAccess(chunkWorld);
  access.ensureChunk(0, 0);

  assertEqual(access.getBaseFloor(5, 5), TileType.DIRT_FLOOR, 'initial baseFloor is 0');
  assertEqual(access.getExplored(5, 5), 0, 'initial explored is 0');

  const floorWrite = access.setBaseFloor(5, 5, TileType.RUIN_FLOOR);
  const expWrite = access.setExplored(5, 5, true);
  assertEqual(floorWrite.ok, true, 'setBaseFloor ok');
  assertEqual(expWrite.ok, true, 'setExplored ok');

  assertEqual(access.getBaseFloor(5, 5), TileType.RUIN_FLOOR, 'updated baseFloor');
  assertEqual(access.getExplored(5, 5), 1, 'updated explored');
  assertEqual(access.getExplored(5, 6), 0, 'neighbor explored remains 0');
});

runTest('4. チャンク境界の座標処理', () => {
  const chunkWorld = new ChunkWorld(100);
  const access = new ChunkTileAccess(chunkWorld);

  const cases: Array<[number, number, number, number, number, number]> = [
    [0, 0, 0, 0, 0, 0],
    [31, 31, 0, 0, 31, 31],
    [32, 0, 1, 0, 0, 0],
    [-1, 0, -1, 0, 31, 0],
    [-32, -32, -1, -1, 0, 0],
    [-33, -33, -2, -2, 31, 31],
  ];

  for (const [x, y, expCx, expCy, expLx, expLy] of cases) {
    const addr = access.resolveCoord(x, y);
    assertEqual(addr.cx, expCx, `cx for (${x}, ${y})`);
    assertEqual(addr.cy, expCy, `cy for (${x}, ${y})`);
    assertEqual(addr.lx, expLx, `lx for (${x}, ${y})`);
    assertEqual(addr.ly, expLy, `ly for (${x}, ${y})`);
  }
});

runTest('5. 負の座標の処理', () => {
  const chunkWorld = new ChunkWorld(100);
  const access = new ChunkTileAccess(chunkWorld);

  access.ensureChunkAt(-1, 0);
  access.ensureChunkAt(-32, -32);
  access.ensureChunkAt(-33, -33);

  assertEqual(access.setTile(-1, 0, TileType.CLAY_WALL).ok, true, 'write (-1, 0)');
  assertEqual(access.setTile(-32, -32, TileType.IRON_ORE).ok, true, 'write (-32, -32)');
  assertEqual(access.setTile(-33, -33, TileType.GOLD_ORE).ok, true, 'write (-33, -33)');

  assertEqual(access.getTile(-1, 0), TileType.CLAY_WALL, 'read (-1, 0)');
  assertEqual(access.getTile(-32, -32), TileType.IRON_ORE, 'read (-32, -32)');
  assertEqual(access.getTile(-33, -33), TileType.GOLD_ORE, 'read (-33, -33)');
  assertEqual(access.getChunkAt(-1, 0)?.cx, -1, 'chunkAt (-1, 0).cx');
  assertEqual(access.getChunkAt(-33, -33)?.cx, -2, 'chunkAt (-33, -33).cx');
});

runTest('6. 未生成チャンクへのアクセス（読み書きの明確な区別）', () => {
  const chunkWorld = new ChunkWorld(100);
  const access = new ChunkTileAccess(chunkWorld);

  assertEqual(access.hasChunkAt(100, 100), false, 'chunk does not exist');
  assertEqual(access.isChunkUngeneratedAt(100, 100), true, 'chunk is ungenerated');

  const readRes = access.readTile(100, 100);
  assertEqual(readRes.ok, false, 'readTile fails cleanly on ungenerated chunk');
  assertEqual(readRes.value, undefined, 'readTile value is undefined');
  assertEqual(readRes.chunkExists, false, 'chunkExists false');
  assertEqual(readRes.chunkGenerated, false, 'chunkGenerated false');
  assertEqual(readRes.reason, 'CHUNK_NOT_GENERATED', 'explicit failure reason');

  const writeRejected = access.setTile(100, 100, TileType.STONE_WALL);
  assertEqual(writeRejected.ok, false, 'default write rejected on ungenerated chunk');
  assertEqual(writeRejected.reason, 'CHUNK_NOT_GENERATED', 'write failure reason');
  assertEqual(access.hasChunkAt(100, 100), false, 'rejected write did not create chunk');

  const writeExplicit = access.setTile(100, 100, TileType.STONE_WALL, { createIfMissing: true });
  assertEqual(writeExplicit.ok, true, 'write succeeds when createIfMissing=true');
  assertEqual(writeExplicit.createdChunk, true, 'createdChunk reported');
  assertEqual(access.getTile(100, 100), TileType.STONE_WALL, 'value readable after creation');
});

runTest('7. 存在しないチャンクを読み込み時に勝手に生成しないこと', () => {
  const chunkWorld = new ChunkWorld(100);
  const access = new ChunkTileAccess(chunkWorld);

  assertEqual(chunkWorld.getLoadedChunkCount(), 0, '0 chunks initially');

  assertEqual(access.getTile(0, 0), undefined, 'getTile(0, 0) returns undefined');
  assertEqual(access.getBaseFloor(32, 0), undefined, 'getBaseFloor(32, 0) returns undefined');
  assertEqual(access.getExplored(-1, -1), undefined, 'getExplored(-1, -1) returns undefined');
  assertEqual(access.getChunkAt(500, 500), undefined, 'getChunkAt returns undefined');

  assertEqual(chunkWorld.getLoadedChunkCount(), 0, 'still 0 chunks after multiple reads');
  assertEqual(access.hasChunk(0, 0), false, 'chunk (0, 0) was not created');
});

runTest('8. 書き込み後にdirty状態になること', () => {
  const chunkWorld = new ChunkWorld(100);
  const access = new ChunkTileAccess(chunkWorld);
  access.ensureChunk(0, 0);
  assertEqual(access.isChunkDirty(0, 0), false, 'starts clean');

  // Read-only access keeps chunk clean
  access.getTile(1, 1);
  assertEqual(access.isChunkDirtyAt(1, 1), false, 'read keeps chunk clean');

  // Write marks dirty
  const resTile = access.setTile(1, 1, TileType.TORCH);
  assertEqual(resTile.dirty, true, 'write result reports dirty');
  assertEqual(access.isChunkDirtyAt(1, 1), true, 'chunk is dirty after setTile');

  assertEqual(access.clearChunkDirtyAt(1, 1), true, 'clearChunkDirtyAt returns true');
  assertEqual(access.isChunkDirtyAt(1, 1), false, 'chunk clean after clear');

  access.setBaseFloor(2, 2, TileType.SEA_FLOOR);
  assertEqual(access.isChunkDirty(0, 0), true, 'chunk dirty after setBaseFloor');

  access.clearChunkDirty(0, 0);
  access.setExplored(2, 2, 1);
  assertEqual(access.isChunkDirty(0, 0), true, 'chunk dirty after setExplored');

  access.clearChunkDirty(0, 0);
  assertEqual(access.markChunkDirtyAt(2, 2), true, 'manual markChunkDirtyAt works');
  assertEqual(access.isChunkDirty(0, 0), true, 'chunk dirty after markChunkDirtyAt');
});

runTest('9. 範囲外座標・小数座標の安全な処理', () => {
  const chunkWorld = new ChunkWorld(100);
  const boundedAccess = new ChunkTileAccess(chunkWorld, { restrictToLegacyBounds: true });

  // Bounds verification for 640x640 shifted to [-320, 319]
  assertEqual(boundedAccess.isInLegacyBounds(-320, -320), true, '(-320, -320) in bounds');
  assertEqual(boundedAccess.isInLegacyBounds(319, 319), true, '(319, 319) in bounds');
  assertEqual(boundedAccess.isInLegacyBounds(-321, 0), false, '(-321, 0) out of bounds');
  assertEqual(boundedAccess.isInLegacyBounds(320, 0), false, '(320, 0) out of bounds');
  assertEqual(boundedAccess.isInLegacyBounds(0, 320), false, '(0, 320) out of bounds');

  // Out-of-bounds read/write does not wrap or create chunks
  boundedAccess.ensureChunkAt(319, 0); // chunk (9, 0)
  boundedAccess.setTile(319, 0, TileType.GLURCH_STATUE);
  assertEqual(boundedAccess.getTile(320, 0), undefined, 'OOB read returns undefined without wrapping');
  const oobRead = boundedAccess.readTile(320, 0);
  assertEqual(oobRead.ok, false, 'OOB readTile ok=false');
  assertEqual(oobRead.reason, 'OUT_OF_BOUNDS', 'OOB read reason');

  const oobWrite = boundedAccess.setTile(-321, 0, TileType.TORCH, { createIfMissing: true });
  assertEqual(oobWrite.ok, false, 'OOB write rejected even with createIfMissing=true');
  assertEqual(oobWrite.reason, 'OUT_OF_BOUNDS', 'OOB write reason');
  assertEqual(boundedAccess.hasChunk(-11, 0), false, 'OOB chunk was not created');

  // Decimal coordinates are NOT silently truncated/integerized
  let decimalRejected = false;
  try {
    boundedAccess.getTile(0.5, 2.5);
  } catch (err) {
    decimalRejected = err instanceof RangeError;
  }
  assertEqual(decimalRejected, true, 'decimal coordinate throws RangeError instead of silent flooring');
});

runTest('10-11. 旧640×640から移行したデータとの一致と元地形データの非破壊性', () => {
  const { world: legacyWorld } = generateWorld(20261204);
  legacyWorld.explored[CORE_Y * legacyWorld.width + CORE_X] = 1;
  legacyWorld.explored[0] = 1;

  const snapTiles = new Uint8Array(legacyWorld.tiles);
  const snapFloors = new Uint8Array(legacyWorld.baseFloors);
  const snapExplored = new Uint8Array(legacyWorld.explored);

  const { adapter } = migrateLegacyWorldToChunks(legacyWorld);
  const access = new ChunkTileAccess(adapter.chunkWorld, { restrictToLegacyBounds: true });

  // Verify sample landmarks + full 409,600 tiles via ChunkTileAccess
  assertEqual(access.getTile(0, 0), TileType.CORE_ALTAR, 'Core Altar at (0, 0)');
  assertEqual(access.getTile(0, -4), TileType.GLURCH_STATUE, 'Glurch Statue at (0, -4)');
  assertEqual(access.getTile(-4, 0), TileType.GHORM_STATUE, 'Ghorm Statue at (-4, 0)');
  assertEqual(access.getTile(4, 0), TileType.MALUGAZ_STATUE, 'Malugaz Statue at (4, 0)');
  assertEqual(access.getTile(-320, -320), TileType.BEDROCK, 'NW Bedrock at (-320, -320)');
  assertEqual(access.getTile(319, 319), TileType.BEDROCK, 'SE Bedrock at (319, 319)');
  assertEqual(access.getExplored(0, 0), 1, 'Core explored via access');
  assertEqual(access.getExplored(-320, -320), 1, 'NW corner explored via access');

  for (let oldY = 0; oldY < legacyWorld.height; oldY++) {
    const newY = oldY - CORE_Y;
    const rowOff = oldY * legacyWorld.width;
    for (let oldX = 0; oldX < legacyWorld.width; oldX++) {
      const newX = oldX - CORE_X;
      const idx = rowOff + oldX;
      assertEqual(access.getTile(newX, newY), legacyWorld.tiles[idx] as TileType, `tile(${newX},${newY})`);
      assertEqual(
        access.getBaseFloor(newX, newY),
        legacyWorld.baseFloors[idx] as TileType,
        `floor(${newX},${newY})`
      );
      assertEqual(access.getExplored(newX, newY), legacyWorld.explored[idx], `explored(${newX},${newY})`);
    }
  }

  // Write via ChunkTileAccess and confirm legacyWorld remains untouched
  const writeRes = access.setTile(10, 10, TileType.GOLD_ORE);
  assertEqual(writeRes.ok, true, 'write migrated chunk via ChunkTileAccess');
  assertEqual(access.isChunkDirtyAt(10, 10), true, 'migrated chunk marked dirty on edit');
  assertEqual(access.getTile(10, 10), TileType.GOLD_ORE, 'ChunkTileAccess reflects new tile');

  for (let i = 0; i < snapTiles.length; i++) {
    assertEqual(legacyWorld.tiles[i], snapTiles[i], `legacyWorld.tiles[${i}] untouched`);
    assertEqual(legacyWorld.baseFloors[i], snapFloors[i], `legacyWorld.baseFloors[${i}] untouched`);
    assertEqual(legacyWorld.explored[i], snapExplored[i], `legacyWorld.explored[${i}] untouched`);
  }
});

console.log(`\nSummary: ${passed} passed, ${failed} failed.`);
if (failed > 0) {
  throw new Error(`${failed} test(s) failed.`);
}
