import {
  CHUNK_SIZE,
  CHUNK_TILE_COUNT,
  ChunkGenerator,
  ChunkWorld,
  chunkLocalToWorldCoord,
  deriveChunkSeed,
  getChunkKey,
  worldToChunkCoord,
} from '../src/game/chunkWorld';
import { TileType } from '../src/game/types';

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

runTest('1. (0, 0) のタイルを取得できる', () => {
  const world = new ChunkWorld(12345);
  const coord = worldToChunkCoord(0, 0);
  assertEqual(coord.cx, 0, 'cx at (0, 0)');
  assertEqual(coord.cy, 0, 'cy at (0, 0)');
  assertEqual(coord.lx, 0, 'lx at (0, 0)');
  assertEqual(coord.ly, 0, 'ly at (0, 0)');
  assertEqual(coord.index, 0, 'index at (0, 0)');

  assertEqual(world.isChunkGenerated(0, 0), false, 'chunk (0, 0) should not be generated before access');
  const tile = world.getTile(0, 0);
  assertEqual(tile, TileType.DIRT_FLOOR, 'default tile at (0, 0)');
  assertEqual(world.isChunkGenerated(0, 0), true, 'chunk (0, 0) should be marked generated after access');
  assertEqual(world.getChunk(0, 0)?.tiles.length, CHUNK_TILE_COUNT, 'chunk tile array length');
});

runTest('2. (31, 31) のタイルを取得できる', () => {
  const world = new ChunkWorld(12345);
  const coord = worldToChunkCoord(31, 31);
  assertEqual(coord.cx, 0, 'cx at (31, 31)');
  assertEqual(coord.cy, 0, 'cy at (31, 31)');
  assertEqual(coord.lx, 31, 'lx at (31, 31)');
  assertEqual(coord.ly, 31, 'ly at (31, 31)');
  assertEqual(coord.index, CHUNK_SIZE * 31 + 31, 'index at (31, 31)');

  const tile = world.getTile(31, 31);
  assertEqual(tile, TileType.DIRT_FLOOR, 'default tile at (31, 31)');
  assertEqual(world.getLoadedChunkCount(), 1, 'only chunk (0, 0) loaded');
});

runTest('3. (32, 0) が隣のチャンクとして正しく扱われる', () => {
  const world = new ChunkWorld(12345);
  const coord = worldToChunkCoord(32, 0);
  assertEqual(coord.cx, 1, 'cx at (32, 0)');
  assertEqual(coord.cy, 0, 'cy at (32, 0)');
  assertEqual(coord.lx, 0, 'lx at (32, 0)');
  assertEqual(coord.ly, 0, 'ly at (32, 0)');

  world.setTile(31, 0, TileType.STONE_WALL);
  world.setTile(32, 0, TileType.COPPER_ORE);

  assertEqual(world.getTile(31, 0), TileType.STONE_WALL, 'tile at (31, 0)');
  assertEqual(world.getTile(32, 0), TileType.COPPER_ORE, 'tile at (32, 0)');
  assertEqual(world.isChunkGenerated(0, 0), true, 'chunk (0, 0) generated');
  assertEqual(world.isChunkGenerated(1, 0), true, 'chunk (1, 0) generated');
  assertEqual(world.getLoadedChunkCount(), 2, 'chunks (0, 0) and (1, 0) should be distinct');
});

runTest('4. (0, 32) が下のチャンクとして正しく扱われる', () => {
  const world = new ChunkWorld(12345);
  const coord = worldToChunkCoord(0, 32);
  assertEqual(coord.cx, 0, 'cx at (0, 32)');
  assertEqual(coord.cy, 1, 'cy at (0, 32)');
  assertEqual(coord.lx, 0, 'lx at (0, 32)');
  assertEqual(coord.ly, 0, 'ly at (0, 32)');

  world.setTile(0, 31, TileType.RUIN_WALL);
  world.setTile(0, 32, TileType.TIN_ORE);

  assertEqual(world.getTile(0, 31), TileType.RUIN_WALL, 'tile at (0, 31)');
  assertEqual(world.getTile(0, 32), TileType.TIN_ORE, 'tile at (0, 32)');
  assertEqual(world.isChunkGenerated(0, 1), true, 'chunk (0, 1) generated');
  assertEqual(world.getLoadedChunkCount(), 2, 'chunks (0, 0) and (0, 1) should be distinct');
});

runTest('5. (-1, 0) が負のチャンク座標として正しく扱われる', () => {
  const world = new ChunkWorld(12345);
  const coord = worldToChunkCoord(-1, 0);
  assertEqual(coord.cx, -1, 'cx at (-1, 0)');
  assertEqual(coord.cy, 0, 'cy at (-1, 0)');
  assertEqual(coord.lx, 31, 'lx at (-1, 0)');
  assertEqual(coord.ly, 0, 'ly at (-1, 0)');

  world.setTile(-1, 0, TileType.CLAY_WALL);
  assertEqual(world.getTile(-1, 0), TileType.CLAY_WALL, 'tile at (-1, 0)');
  assertEqual(world.isChunkGenerated(-1, 0), true, 'chunk (-1, 0) generated');
  assertEqual(world.getTile(0, 0), TileType.DIRT_FLOOR, 'tile at (0, 0) remains unaffected');
});

runTest('6. (-32, -32) が正しく扱われる', () => {
  const world = new ChunkWorld(12345);
  const coord = worldToChunkCoord(-32, -32);
  assertEqual(coord.cx, -1, 'cx at (-32, -32)');
  assertEqual(coord.cy, -1, 'cy at (-32, -32)');
  assertEqual(coord.lx, 0, 'lx at (-32, -32)');
  assertEqual(coord.ly, 0, 'ly at (-32, -32)');

  const prevCoord = worldToChunkCoord(-33, -33);
  assertEqual(prevCoord.cx, -2, 'cx at (-33, -33)');
  assertEqual(prevCoord.cy, -2, 'cy at (-33, -33)');
  assertEqual(prevCoord.lx, 31, 'lx at (-33, -33)');
  assertEqual(prevCoord.ly, 31, 'ly at (-33, -33)');

  world.setTile(-32, -32, TileType.IRON_ORE);
  world.setTile(-33, -33, TileType.GOLD_ORE);
  assertEqual(world.getTile(-32, -32), TileType.IRON_ORE, 'tile at (-32, -32)');
  assertEqual(world.getTile(-33, -33), TileType.GOLD_ORE, 'tile at (-33, -33)');
});

runTest('7. タイル・baseFloors・explored を書き換えた後、再取得すると変更が保持されている', () => {
  const world = new ChunkWorld(999);
  world.setBaseFloor(-10, 45, TileType.RUIN_FLOOR);
  world.setTile(-10, 45, TileType.CHEST);
  world.setExplored(-10, 45, true);

  assertEqual(world.getBaseFloor(-10, 45), TileType.RUIN_FLOOR, 'persisted baseFloor');
  assertEqual(world.getTile(-10, 45), TileType.CHEST, 'persisted tile');
  assertEqual(world.getExplored(-10, 45), 1, 'persisted explored numeric');
  assertEqual(world.isExplored(-10, 45), true, 'persisted explored boolean');
  assertEqual(world.isExplored(-10, 46), false, 'neighbor unexplored tile');
});

runTest('8. 隣接チャンクの境界をまたいでも座標がずれない', () => {
  const world = new ChunkWorld(777);
  const seamPairs: Array<[number, number, TileType]> = [
    [-33, 0, TileType.DIRT_WALL],
    [-32, 0, TileType.CLAY_WALL],
    [-1, -1, TileType.STONE_WALL],
    [0, -1, TileType.RUIN_WALL],
    [-1, 0, TileType.ABYSS_WALL],
    [0, 0, TileType.SAND_FLOOR],
    [31, 31, TileType.WOOD_BRIDGE],
    [32, 31, TileType.STONE_BRIDGE],
    [31, 32, TileType.WATER],
    [32, 32, TileType.LAVA],
  ];

  for (const [tx, ty, tile] of seamPairs) {
    world.setTile(tx, ty, tile);
    const conv = worldToChunkCoord(tx, ty);
    const back = chunkLocalToWorldCoord(conv.cx, conv.cy, conv.lx, conv.ly);
    assertEqual(back.tx, tx, `roundtrip tx for (${tx}, ${ty})`);
    assertEqual(back.ty, ty, `roundtrip ty for (${tx}, ${ty})`);
  }

  for (const [tx, ty, tile] of seamPairs) {
    assertEqual(world.getTile(tx, ty), tile, `boundary tile at (${tx}, ${ty})`);
  }

  // Verify exact continuity along x from -35 to +35
  for (let tx = -35; tx <= 35; tx++) {
    const cur = worldToChunkCoord(tx, 0);
    const next = worldToChunkCoord(tx + 1, 0);
    if (cur.lx < CHUNK_SIZE - 1) {
      assertEqual(next.cx, cur.cx, `same chunk cx across (${tx} -> ${tx + 1})`);
      assertEqual(next.lx, cur.lx + 1, `lx increment across (${tx} -> ${tx + 1})`);
    } else {
      assertEqual(next.cx, cur.cx + 1, `next chunk cx across boundary (${tx} -> ${tx + 1})`);
      assertEqual(next.lx, 0, `lx wraps to 0 at boundary (${tx} -> ${tx + 1})`);
    }
  }
});

runTest('9. dirty状態が変更時に正しく更新される', () => {
  const world = new ChunkWorld(42);
  world.createChunk(0, 0);
  assertEqual(world.isChunkDirty(0, 0), false, 'newly created chunk starts clean');
  assertEqual(world.getDirtyChunks().length, 0, 'no dirty chunks initially');

  // Read-only access should keep chunk clean
  world.getTile(32, 0);
  assertEqual(world.isChunkDirty(1, 0), false, 'read access keeps chunk clean');

  // Modifying tile marks chunk dirty
  world.setTile(5, 5, TileType.TORCH);
  assertEqual(world.isChunkDirty(0, 0), true, 'setTile marks chunk dirty');
  assertEqual(world.getDirtyChunks().length, 1, 'one dirty chunk after setTile');

  world.clearChunkDirty(0, 0);
  assertEqual(world.isChunkDirty(0, 0), false, 'clearChunkDirty clears dirty flag');

  // Modifying baseFloor marks chunk dirty
  world.setBaseFloor(33, 0, TileType.SEA_FLOOR);
  assertEqual(world.isChunkDirty(1, 0), true, 'setBaseFloor marks chunk dirty');

  world.clearChunkDirty(1, 0);
  // Modifying explored marks chunk dirty
  world.setExplored(33, 0, true);
  assertEqual(world.isChunkDirty(1, 0), true, 'setExplored marks chunk dirty');

  // Manual dirty marking
  world.clearChunkDirty(1, 0);
  world.markChunkDirty(1, 0);
  assertEqual(world.isChunkDirty(1, 0), true, 'markChunkDirty marks chunk dirty');
});

runTest('10. 決定論的シードとチャンク生成順序の非依存性', () => {
  const generator: ChunkGenerator = ({ tiles, baseFloors, rng }) => {
    for (let i = 0; i < tiles.length; i++) {
      const r = rng();
      baseFloors[i] = r < 0.5 ? TileType.DIRT_FLOOR : TileType.STONE_FLOOR;
      tiles[i] = r < 0.2 ? TileType.COPPER_ORE : r < 0.4 ? TileType.DIRT_WALL : baseFloors[i];
    }
  };

  const worldA = new ChunkWorld(20261203, { generator });
  const worldB = new ChunkWorld(20261203, { generator });

  // Generate in completely different orders
  const cA1 = worldA.getOrCreateChunk(0, 0);
  const cA2 = worldA.getOrCreateChunk(-1, -1);
  const cA3 = worldA.getOrCreateChunk(3, -2);

  const cB3 = worldB.getOrCreateChunk(3, -2);
  const cB2 = worldB.getOrCreateChunk(-1, -1);
  const cB1 = worldB.getOrCreateChunk(0, 0);

  assertEqual(cA1.seed, cB1.seed, 'chunk (0, 0) seed matches regardless of order');
  assertEqual(cA2.seed, cB2.seed, 'chunk (-1, -1) seed matches regardless of order');
  assertEqual(cA3.seed, cB3.seed, 'chunk (3, -2) seed matches regardless of order');
  assert(deriveChunkSeed(20261203, 0, 0) !== deriveChunkSeed(20261203, -1, 0), 'distinct coords get distinct seeds');
  assertEqual(getChunkKey(-0, 0), '0,0', 'negative zero key normalized');

  for (let i = 0; i < CHUNK_TILE_COUNT; i++) {
    assertEqual(cA1.tiles[i], cB1.tiles[i], `chunk (0,0) tile[${i}] identical`);
    assertEqual(cA2.tiles[i], cB2.tiles[i], `chunk (-1,-1) tile[${i}] identical`);
    assertEqual(cA3.tiles[i], cB3.tiles[i], `chunk (3,-2) tile[${i}] identical`);
  }
});

console.log(`\nSummary: ${passed} passed, ${failed} failed.`);
if (failed > 0) {
  throw new Error(`${failed} test(s) failed.`);
}
