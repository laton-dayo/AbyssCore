import { ChunkWorld } from '../src/game/chunkWorld';
import {
  ChunkMigrationState,
  LegacyWorldAdapter,
  isLegacyCoordInBounds,
  isNewCoordInLegacyBounds,
  legacyToNewCoord,
  migrateLegacyWorldToChunks,
  newToLegacyCoord,
} from '../src/game/legacyWorldAdapter';
import { TileType } from '../src/game/types';
import { CORE_X, CORE_Y, WORLD_HEIGHT, WORLD_WIDTH, generateWorld } from '../src/game/worldGen';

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

// Create one realistic generated 640x640 world and snapshot its raw arrays
const { world: sourceWorld } = generateWorld(20261204);
// Populate non-trivial explored flags across positive/negative relative regions & corners
for (let y = 0; y < sourceWorld.height; y++) {
  for (let x = 0; x < sourceWorld.width; x++) {
    if ((x + y) % 17 === 0 || (Math.abs(x - CORE_X) <= 10 && Math.abs(y - CORE_Y) <= 10)) {
      sourceWorld.explored[y * sourceWorld.width + x] = 1;
    }
  }
}
const snapshotTiles = new Uint8Array(sourceWorld.tiles);
const snapshotBaseFloors = new Uint8Array(sourceWorld.baseFloors);
const snapshotExplored = new Uint8Array(sourceWorld.explored);

runTest('1. 旧座標と新座標の相互変換', () => {
  const cases: Array<[[number, number], [number, number]]> = [
    [[320, 320], [0, 0]],
    [[321, 320], [1, 0]],
    [[319, 320], [-1, 0]],
    [[320, 321], [0, 1]],
    [[320, 319], [0, -1]],
    [[0, 0], [-320, -320]],
    [[639, 639], [319, 319]],
  ];

  for (const [[oldX, oldY], [expX, expY]] of cases) {
    const newPos = legacyToNewCoord(oldX, oldY);
    assertEqual(newPos.x, expX, `legacyToNewCoord(${oldX}, ${oldY}).x`);
    assertEqual(newPos.y, expY, `legacyToNewCoord(${oldX}, ${oldY}).y`);

    const roundTrip = newToLegacyCoord(newPos.x, newPos.y);
    assertEqual(roundTrip.x, oldX, `newToLegacyCoord(${expX}, ${expY}).x`);
    assertEqual(roundTrip.y, oldY, `newToLegacyCoord(${expX}, ${expY}).y`);
  }
});

runTest('2. 負の座標への変換', () => {
  const nw = legacyToNewCoord(0, 0);
  assertEqual(nw.x, -320, 'old (0,0) -> new x=-320');
  assertEqual(nw.y, -320, 'old (0,0) -> new y=-320');

  const malugazOldX = CORE_X - 160; // 160
  const malugazOldY = CORE_Y - 160; // 160
  const malugazNew = legacyToNewCoord(malugazOldX, malugazOldY);
  assertEqual(malugazNew.x, -160, 'Malugaz throne new x');
  assertEqual(malugazNew.y, -160, 'Malugaz throne new y');
  assertEqual(newToLegacyCoord(malugazNew.x, malugazNew.y).x, 160, 'Malugaz back x');
  assertEqual(newToLegacyCoord(malugazNew.x, malugazNew.y).y, 160, 'Malugaz back y');
});

runTest('3. 小数座標の精度維持', () => {
  const playerSpawnOld = { x: 320.5, y: 322.5 };
  const playerSpawnNew = legacyToNewCoord(playerSpawnOld.x, playerSpawnOld.y);
  assertEqual(playerSpawnNew.x, 0.5, 'decimal player x preserved');
  assertEqual(playerSpawnNew.y, 2.5, 'decimal player y preserved');
  const spawnBack = newToLegacyCoord(playerSpawnNew.x, playerSpawnNew.y);
  assertEqual(spawnBack.x, playerSpawnOld.x, 'decimal player x roundtrip');
  assertEqual(spawnBack.y, playerSpawnOld.y, 'decimal player y roundtrip');

  const negDecimalOld = { x: 319.125, y: 318.875 };
  const negDecimalNew = legacyToNewCoord(negDecimalOld.x, negDecimalOld.y);
  assertEqual(negDecimalNew.x, -0.875, 'negative decimal x preserved');
  assertEqual(negDecimalNew.y, -1.125, 'negative decimal y preserved');
  const negBack = newToLegacyCoord(negDecimalNew.x, negDecimalNew.y);
  assertEqual(negBack.x, negDecimalOld.x, 'negative decimal x roundtrip');
  assertEqual(negBack.y, negDecimalOld.y, 'negative decimal y roundtrip');
});

runTest('4-7. 旧ワールド全409,600タイルの移行と tiles / baseFloors / explored の完全一致', () => {
  const { adapter, summary, verification } = migrateLegacyWorldToChunks(sourceWorld);

  assertEqual(summary.width, WORLD_WIDTH, 'migrated width');
  assertEqual(summary.height, WORLD_HEIGHT, 'migrated height');
  assertEqual(summary.migratedChunks, 400, '640x640 covers exactly 20x20 = 400 chunks');
  assertEqual(summary.migratedTiles, 409600, 'all 409,600 tiles migrated');

  assertEqual(verification.expectedTiles, 409600, 'expectedTiles');
  assertEqual(verification.checkedTiles, 409600, 'checkedTiles');
  assertEqual(verification.tileMismatches, 0, 'tileMismatches === 0');
  assertEqual(verification.baseFloorMismatches, 0, 'baseFloorMismatches === 0');
  assertEqual(verification.exploredMismatches, 0, 'exploredMismatches === 0');
  assertEqual(verification.unmigratedChunks, 0, 'unmigratedChunks === 0');
  assertEqual(verification.ok, true, 'full 409,600 tile verification passed');

  // Verify Core Altar & Statues shifted cleanly to core-centered coordinates
  assertEqual(adapter.chunkWorld.getTile(0, 0), TileType.CORE_ALTAR, 'Core Altar at (0, 0)');
  assertEqual(adapter.chunkWorld.getTile(0, -4), TileType.GLURCH_STATUE, 'Glurch Statue at (0, -4)');
  assertEqual(adapter.chunkWorld.getTile(-4, 0), TileType.GHORM_STATUE, 'Ghorm Statue at (-4, 0)');
  assertEqual(adapter.chunkWorld.getTile(4, 0), TileType.MALUGAZ_STATUE, 'Malugaz Statue at (4, 0)');
  assertEqual(adapter.chunkWorld.getTile(-320, -320), TileType.BEDROCK, 'NW Bedrock at (-320, -320)');
  assertEqual(adapter.chunkWorld.getTile(319, 319), TileType.BEDROCK, 'SE Bedrock at (319, 319)');
});

runTest('8. 移行前のWorldDataが変更されていないこと（アダプター経由の読み書き含む）', () => {
  const chunkWorld = new ChunkWorld(sourceWorld.seed);
  const adapter = new LegacyWorldAdapter(sourceWorld, chunkWorld);
  adapter.migrateAll();

  // Perform edits through adapter into ChunkWorld (should never mutate sourceWorld)
  assertEqual(adapter.setTileByLegacyCoord(320, 325, TileType.GOLD_ORE), true, 'write tile via adapter');
  assertEqual(adapter.setBaseFloorByLegacyCoord(320, 325, TileType.RUIN_FLOOR), true, 'write floor via adapter');
  assertEqual(adapter.setExploredByLegacyCoord(10, 10, 0), true, 'write explored via adapter');

  // ChunkWorld sees the updated values
  assertEqual(adapter.getTileByLegacyCoord(320, 325), TileType.GOLD_ORE, 'adapter returns edited tile');
  assertEqual(chunkWorld.getTile(0, 5), TileType.GOLD_ORE, 'chunkWorld has edited tile');
  assertEqual(adapter.getBaseFloorByLegacyCoord(320, 325), TileType.RUIN_FLOOR, 'adapter returns edited floor');

  // sourceWorld arrays remain byte-for-byte identical to pre-test snapshot
  for (let i = 0; i < snapshotTiles.length; i++) {
    assertEqual(sourceWorld.tiles[i], snapshotTiles[i], `sourceWorld.tiles[${i}] unchanged`);
    assertEqual(sourceWorld.baseFloors[i], snapshotBaseFloors[i], `sourceWorld.baseFloors[${i}] unchanged`);
    assertEqual(sourceWorld.explored[i], snapshotExplored[i], `sourceWorld.explored[${i}] unchanged`);
  }
});

runTest('9. 同じデータを再移行しても結果が一致すること（冪等性）', () => {
  const chunkWorld = new ChunkWorld(sourceWorld.seed);
  const adapter = new LegacyWorldAdapter(sourceWorld, chunkWorld);

  const firstSummary = adapter.migrateAll();
  const firstVerify = adapter.verifyMigration();
  assertEqual(firstSummary.migratedChunks, 400, 'first migration chunk count');
  assertEqual(firstSummary.migratedTiles, 409600, 'first migration tile count');
  assertEqual(firstVerify.ok, true, 'first verification ok');

  // Re-run migration on the exact same ChunkWorld
  const secondSummary = adapter.migrateAll();
  const secondVerify = adapter.verifyMigration();
  assertEqual(secondSummary.migratedChunks, 400, 'second migration chunk count');
  assertEqual(secondSummary.migratedTiles, 409600, 'second migration tile count');
  assertEqual(secondVerify.ok, true, 'second verification ok');
  assertEqual(chunkWorld.getLoadedChunkCount(), 400, 'no duplicate chunks created');
});

runTest('10. ワールド境界外の座標判定と未生成/未移行チャンクの区別', () => {
  const chunkWorld = new ChunkWorld(sourceWorld.seed);
  const adapter = new LegacyWorldAdapter(sourceWorld, chunkWorld);

  // Legacy bounds checks
  assertEqual(isLegacyCoordInBounds(0, 0), true, '(0, 0) in bounds');
  assertEqual(isLegacyCoordInBounds(639, 639), true, '(639, 639) in bounds');
  assertEqual(isLegacyCoordInBounds(639.9, 639.9), true, '(639.9, 639.9) in bounds');
  assertEqual(isLegacyCoordInBounds(-1, 0), false, '(-1, 0) out of bounds');
  assertEqual(isLegacyCoordInBounds(-0.01, 0), false, '(-0.01, 0) out of bounds');
  assertEqual(isLegacyCoordInBounds(0, -1), false, '(0, -1) out of bounds');
  assertEqual(isLegacyCoordInBounds(640, 0), false, '(640, 0) out of bounds');
  assertEqual(isLegacyCoordInBounds(0, 640), false, '(0, 640) out of bounds');
  assertEqual(isLegacyCoordInBounds(NaN, 0), false, '(NaN, 0) out of bounds');

  // New core-centered bounds checks
  assertEqual(isNewCoordInLegacyBounds(-320, -320), true, 'new (-320, -320) in legacy bounds');
  assertEqual(isNewCoordInLegacyBounds(319, 319), true, 'new (319, 319) in legacy bounds');
  assertEqual(isNewCoordInLegacyBounds(-321, 0), false, 'new (-321, 0) out of legacy bounds');
  assertEqual(isNewCoordInLegacyBounds(320, 0), false, 'new (320, 0) out of legacy bounds');
  assertEqual(isNewCoordInLegacyBounds(0, 320), false, 'new (0, 320) out of legacy bounds');

  // Out-of-bounds read/write safety
  assertEqual(adapter.getTileByLegacyCoord(640, 0), undefined, 'OOB read returns undefined without wrapping');
  assertEqual(adapter.getTileByLegacyCoord(-1, 320), undefined, 'negative OOB read returns undefined');
  assertEqual(adapter.setTileByLegacyCoord(640, 0, TileType.TORCH), false, 'OOB write rejected cleanly');
  assertEqual(adapter.getTileByNewCoord(320, 0), undefined, 'new OOB read returns undefined');

  // Distinguish uninitialized vs generated-unmigrated vs migrated vs out-of-range
  assertEqual(
    adapter.getChunkMigrationState(0, 0),
    ChunkMigrationState.UNINITIALIZED,
    'chunk (0, 0) is UNINITIALIZED initially'
  );
  assertEqual(
    adapter.getChunkMigrationState(10, 0),
    ChunkMigrationState.OUT_OF_LEGACY_RANGE,
    'chunk (10, 0) is OUT_OF_LEGACY_RANGE'
  );
  assertEqual(
    adapter.getChunkMigrationState(-11, 0),
    ChunkMigrationState.OUT_OF_LEGACY_RANGE,
    'chunk (-11, 0) is OUT_OF_LEGACY_RANGE'
  );

  // Accessing ChunkWorld directly generates chunk (0, 0), which is still UNMIGRATED in adapter
  chunkWorld.getTile(0, 0);
  assertEqual(
    adapter.getChunkMigrationState(0, 0),
    ChunkMigrationState.GENERATED_UNMIGRATED,
    'generated but not yet migrated chunk is distinguished'
  );
  assert(
    adapter.getTileByLegacyCoord(320, 320) === TileType.CORE_ALTAR,
    'unmigrated read still falls back safely to legacyWorld CORE_ALTAR'
  );

  // After migrating chunk (0, 0), state becomes MIGRATED
  adapter.migrateChunk(0, 0);
  assertEqual(
    adapter.getChunkMigrationState(0, 0),
    ChunkMigrationState.MIGRATED,
    'chunk (0, 0) becomes MIGRATED after migrateChunk'
  );
  assertEqual(chunkWorld.getTile(0, 0), TileType.CORE_ALTAR, 'chunkWorld now holds CORE_ALTAR at (0, 0)');
});

console.log(`\nSummary: ${passed} passed, ${failed} failed.`);
if (failed > 0) {
  throw new Error(`${failed} test(s) failed.`);
}
