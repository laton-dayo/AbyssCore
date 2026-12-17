import {
  convertBossSigilsToNew,
  convertChestsToNew,
  convertCookingPotsToNew,
  convertCropsToNew,
  convertEnemiesToNew,
  convertFloorFiresToNew,
  convertFurnacesToNew,
  convertLegacyMetadataBundle,
  convertMapPinsToNew,
  convertPlayerStateToNew,
  convertPointToLegacy,
  convertPointToNew,
  convertSalvageStationsToNew,
  convertTileKeyListToNew,
  convertTileKeyToLegacy,
  convertTileKeyToNew,
  convertWorldMetadataToNew,
  getMetadataCoordinateSpace,
  isConvertedWorldMetadata,
  verifyConvertedWorldMetadata,
} from '../src/game/legacyWorldMetadataAdapter';
import { createDefaultPetState, createDefaultSouls } from '../src/game/petAndSouls';
import { createDefaultSkills } from '../src/game/skills';
import { createEmptyEquipment } from '../src/game/storage';
import {
  CropType,
  DroppedItem,
  EnemyEntity,
  EnemyType,
  PlacedBomb,
  PlayerState,
  ProjectileEntity,
  TileDamage,
  TileType,
  WorldData,
} from '../src/game/types';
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

function createSamplePlayer(): PlayerState {
  const inventory = Array(45).fill(null);
  inventory[0] = { itemId: 'copper_pickaxe', count: 1, durability: 40, maxDurability: 50 };
  inventory[1] = {
    itemId: 'heart_berry_pudding' as PlayerState['inventory'][number] extends infer _ ? never : never,
    count: 2,
  } as never;
  inventory[1] = {
    itemId: 'berry_pudding',
    count: 2,
    dishData: {
      dishKey: 'heart_berry+heart_berry',
      recipeKey: 'heart_berry+heart_berry',
      name: 'ベリープリン',
      description: 'HP回復',
      rarity: 'RARE',
      ingredients: ['heart_berry', 'heart_berry'],
      bowlColor: '#aa5533',
      mainColor: '#ff4466',
      accentColor: '#ffffff',
      healAmount: 45,
      foodRestore: 25,
    },
  };

  return {
    x: 320.5,
    y: 322.5,
    vx: 0,
    vy: 0,
    facingX: 0,
    facingY: 1,
    hp: 95,
    maxHp: 100,
    hunger: 88,
    maxHunger: 100,
    invulnTimer: 0,
    attackCooldown: 0,
    swingTimer: 0,
    swingAngle: 0,
    selectedHotbar: 0,
    inventory,
    equipment: createEmptyEquipment(),
    pouches: [null, null, null, null],
    pouchInventories: [[], [], [], []],
    trashedItem: null,
    petState: createDefaultPetState(),
    souls: createDefaultSouls(),
    skills: createDefaultSkills(),
    buffTimer: 0,
    buffAttack: 0,
    buffSpeed: 0,
    spawnX: 318.25,
    spawnY: 321.75,
    unlockedWorkbenches: ['WORKBENCH', 'COPPER_WORKBENCH'],
    discoveredRecipes: ['heart_berry+heart_berry'],
  };
}

function createSampleWorld(): WorldData {
  return {
    width: 640,
    height: 640,
    seed: 12345,
    chests: {
      '320,320': {
        key: '320,320',
        slots: [{ itemId: 'copper_ore', count: 12 }, null, { itemId: 'torch', count: 8 }],
      },
      '321,320': {
        key: '321,320',
        slots: [{ itemId: 'ancient_coin', count: 50 }],
      },
      '319,320': {
        key: '319,320',
        slots: [{ itemId: 'slime_gel', count: 7 }],
      },
    },
    furnaces: {
      '322,318': {
        key: '322,318',
        station: 'SMELTER',
        input: { itemId: 'iron_ore', count: 5 },
        output: null,
        progress: 1.75,
      },
    },
    cookingPots: {
      '317,323': {
        key: '317,323',
        slot1: { itemId: 'heart_berry', count: 3 },
        slot2: { itemId: 'mushroom', count: 2 },
        output: null,
        progress: 0.9,
      },
    },
    salvageStations: {
      '324,322': {
        key: '324,322',
        slots: [{ itemId: 'iron_sword', count: 1, durability: 20, maxDurability: 80 }, null, null, null, null, null],
      },
    },
    crops: {
      '315,315': {
        tx: 315,
        ty: 315,
        type: CropType.HEART_BERRY,
        progress: 0.65,
        stage: 1,
      },
    },
    pins: [
      { id: 'pin_1', tx: 320, ty: 320, color: '#00ffff', label: 'コア' },
      { id: 'pin_2', tx: 160, ty: 160, color: '#ff5555', label: 'マルガズ' },
    ],
    placedTileKeys: ['320,321', '319,320', '325,318'],
    skylights: ['320,320', '318,319'],
    floorFires: {
      '160,162': 4.5,
      '321,319': 2.0,
    },
    beardedMerchantPos: { x: 316.5, y: 322.5 },
    cloakedMerchantPos: { x: 323.5, y: 322.5 },
    bossSigils: {
      glurch: { tx: CORE_X + 46, ty: CORE_Y - 46 },
      ghorm: { tx: CORE_X + 250, ty: CORE_Y },
      malugaz: { tx: CORE_X - 160, ty: CORE_Y - 160 },
    },
    defeatedBosses: ['boss_glurch'],
    activatedStatues: { glurch: true, ghorm: false, malugaz: true },
    coreAwakened: false,
    greatWallOpened: false,
    scannedBosses: { ghorm: true, malugaz: false },
    cloakedMerchantUnlocked: true,
    ghormOrbitAngle: -Math.PI * 0.25,
  };
}

runTest('1. 整数座標の変換（チェスト・設備・作物・ピン・ボスシジル・キー）', () => {
  assertEqual(convertTileKeyToNew('320,320'), '0,0', '320,320 -> 0,0');
  assertEqual(convertTileKeyToNew('321,320'), '1,0', '321,320 -> 1,0');
  assertEqual(convertTileKeyToNew('319,320'), '-1,0', '319,320 -> -1,0');
  assertEqual(convertTileKeyToLegacy('0,0'), '320,320', '0,0 -> 320,320');
  assertEqual(convertTileKeyToLegacy('-1,0'), '319,320', '-1,0 -> 319,320');

  const world = createSampleWorld();
  const converted = convertWorldMetadataToNew(world);

  assert(Boolean(converted.chests['0,0']), 'chest at (0,0)');
  assertEqual(converted.chests['0,0'].key, '0,0', 'chest key updated');
  assert(Boolean(converted.chests['1,0']), 'chest at (1,0)');
  assert(Boolean(converted.furnaces?.['2,-2']), 'furnace at (2,-2)');
  assert(Boolean(converted.cookingPots?.['-3,3']), 'cookingPot at (-3,3)');
  assert(Boolean(converted.salvageStations?.['4,2']), 'salvageStation at (4,2)');
  assert(Boolean(converted.crops['-5,-5']), 'crop key at (-5,-5)');
  assertEqual(converted.crops['-5,-5'].tx, -5, 'crop.tx converted');
  assertEqual(converted.crops['-5,-5'].ty, -5, 'crop.ty converted');
  assertEqual(converted.bossSigils?.glurch.tx, 46, 'glurch sigil tx');
  assertEqual(converted.bossSigils?.glurch.ty, -46, 'glurch sigil ty');
  assertEqual(converted.bossSigils?.ghorm.tx, 250, 'ghorm sigil tx');
  assertEqual(converted.bossSigils?.ghorm.ty, 0, 'ghorm sigil ty');
});

runTest('2. 負の座標への変換', () => {
  const world = createSampleWorld();
  const converted = convertWorldMetadataToNew(world);

  assert(Boolean(converted.chests['-1,0']), 'chest at (-1,0)');
  assertEqual(converted.pins?.[1].tx, -160, 'malugaz pin tx=-160');
  assertEqual(converted.pins?.[1].ty, -160, 'malugaz pin ty=-160');
  assertEqual(converted.bossSigils?.malugaz.tx, -160, 'malugaz sigil tx=-160');
  assertEqual(converted.bossSigils?.malugaz.ty, -160, 'malugaz sigil ty=-160');
  assertEqual(converted.floorFires?.['-160,-158'], 4.5, 'negative floorFire key');
  assertEqual(convertTileKeyToLegacy('-160,-160'), '160,160', 'inverse negative tile key');
});

runTest('3. 小数座標の精度維持（商人・プレイヤー・ボス・セグメント・ドロップ）', () => {
  const world = createSampleWorld();
  const convertedMeta = convertWorldMetadataToNew(world);
  assertEqual(convertedMeta.beardedMerchantPos?.x, -3.5, 'beardedMerchantPos.x');
  assertEqual(convertedMeta.beardedMerchantPos?.y, 2.5, 'beardedMerchantPos.y');
  assertEqual(convertedMeta.cloakedMerchantPos?.x, 3.5, 'cloakedMerchantPos.x');
  assertEqual(convertedMeta.cloakedMerchantPos?.y, 2.5, 'cloakedMerchantPos.y');

  const roundTripMerchant = convertPointToLegacy(convertedMeta.beardedMerchantPos);
  assertEqual(roundTripMerchant?.x, 316.5, 'merchant roundtrip x');
  assertEqual(roundTripMerchant?.y, 322.5, 'merchant roundtrip y');

  const player = createSamplePlayer();
  const convertedPlayer = convertPlayerStateToNew(player)!;
  assertEqual(convertedPlayer.x, 0.5, 'player.x decimal precision');
  assertEqual(convertedPlayer.y, 2.5, 'player.y decimal precision');
  assertEqual(convertedPlayer.spawnX, -1.75, 'player.spawnX decimal precision');
  assertEqual(convertedPlayer.spawnY, 1.75, 'player.spawnY decimal precision');

  const { enemies: generatedEnemies } = generateWorld(20261204);
  const ghorm = generatedEnemies.find((e) => e.type === EnemyType.BOSS_GHORM)!;
  const glurch = generatedEnemies.find((e) => e.type === EnemyType.BOSS_GLURCH)!;
  glurch.leapStartX = 366.375;
  glurch.leapStartY = 274.625;
  glurch.targetX = 365.125;
  glurch.targetY = 275.875;

  const convertedEnemies = convertEnemiesToNew([glurch, ghorm])!;
  assertEqual(convertedEnemies[0].x, 46.5, 'glurch x');
  assertEqual(convertedEnemies[0].y, -45.5, 'glurch y');
  assertEqual(convertedEnemies[0].homeX, 46.5, 'glurch homeX');
  assertEqual(convertedEnemies[0].homeY, -45.5, 'glurch homeY');
  assertEqual(convertedEnemies[0].leapStartX, 46.375, 'glurch leapStartX decimal');
  assertEqual(convertedEnemies[0].leapStartY, -45.375, 'glurch leapStartY decimal');
  assertEqual(convertedEnemies[0].targetX, 45.125, 'glurch targetX decimal');
  assertEqual(convertedEnemies[0].targetY, -44.125, 'glurch targetY decimal');

  assert(Array.isArray(convertedEnemies[1].segmentHistory), 'ghorm segmentHistory preserved');
  assertEqual(
    convertedEnemies[1].segmentHistory![0].x,
    ghorm.segmentHistory![0].x - 320,
    'ghorm segment[0].x converted cleanly'
  );
  assertEqual(
    convertedEnemies[1].segmentHistory![0].y,
    ghorm.segmentHistory![0].y - 320,
    'ghorm segment[0].y converted cleanly'
  );
});

runTest('4. 座標以外の情報が維持されること', () => {
  const world = createSampleWorld();
  const converted = convertWorldMetadataToNew(world);

  assertEqual(converted.chests['0,0'].slots[0]?.itemId, 'copper_ore', 'chest slot itemId');
  assertEqual(converted.chests['0,0'].slots[0]?.count, 12, 'chest slot count');
  assertEqual(converted.chests['0,0'].slots[1], null, 'chest slot null preserved');
  assertEqual(converted.furnaces?.['2,-2'].station, 'SMELTER', 'furnace station');
  assertEqual(converted.furnaces?.['2,-2'].progress, 1.75, 'furnace progress');
  assertEqual(converted.cookingPots?.['-3,3'].slot1?.itemId, 'heart_berry', 'pot slot1');
  assertEqual(converted.cookingPots?.['-3,3'].progress, 0.9, 'pot progress');
  assertEqual(converted.salvageStations?.['4,2'].slots[0]?.durability, 20, 'salvage durability');
  assertEqual(converted.crops['-5,-5'].type, CropType.HEART_BERRY, 'crop type');
  assertEqual(converted.crops['-5,-5'].progress, 0.65, 'crop progress');
  assertEqual(converted.crops['-5,-5'].stage, 1, 'crop stage');
  assertEqual(converted.pins?.[0].color, '#00ffff', 'pin color');
  assertEqual(converted.pins?.[0].label, 'コア', 'pin label');
  assertEqual(converted.defeatedBosses[0], 'boss_glurch', 'defeatedBosses');
  assertEqual(converted.activatedStatues?.glurch, true, 'activatedStatues.glurch');
  assertEqual(converted.activatedStatues?.ghorm, false, 'activatedStatues.ghorm');
  assertEqual(converted.activatedStatues?.malugaz, true, 'activatedStatues.malugaz');
  assertEqual(converted.scannedBosses?.ghorm, true, 'scannedBosses.ghorm');
  assertEqual(converted.cloakedMerchantUnlocked, true, 'cloakedMerchantUnlocked');
  assertEqual(converted.ghormOrbitAngle, -Math.PI * 0.25, 'ghormOrbitAngle unchanged');
});

runTest('5. 元データが変更されないこと（不変性・独立複製）', () => {
  const world = createSampleWorld();
  const player = createSamplePlayer();
  const { enemies } = generateWorld(999);
  const droppedItems: DroppedItem[] = [
    { id: 'd1', itemId: 'copper_ore', count: 3, x: 321.25, y: 319.75, vx: 1, vy: -1, bobPhase: 0.5, pickupDelay: 0 },
  ];

  const snapWorld = JSON.stringify(world);
  const snapPlayer = JSON.stringify(player);
  const snapEnemies = JSON.stringify(enemies);
  const snapDrops = JSON.stringify(droppedItems);

  const bundle = convertLegacyMetadataBundle({
    world,
    player,
    enemies,
    droppedItems,
  });

  // Mutate converted outputs aggressively
  bundle.worldMetadata.chests['0,0'].slots[0]!.count = 999;
  bundle.worldMetadata.defeatedBosses.push('boss_malugaz');
  bundle.worldMetadata.activatedStatues!.ghorm = true;
  bundle.worldMetadata.placedTileKeys!.push('99,99');
  bundle.player!.inventory[0]!.count = 99;
  bundle.player!.inventory[1]!.dishData!.ingredients[0] = 'mushroom';
  bundle.enemies![0].x = 9999;
  bundle.droppedItems![0].x = 8888;

  // Originals remain 100% identical to pre-conversion JSON snapshots
  assertEqual(
    JSON.stringify(world),
    snapWorld,
    'source world metadata unchanged'
  );
  assertEqual(JSON.stringify(player), snapPlayer, 'source player unchanged');
  assertEqual(JSON.stringify(enemies), snapEnemies, 'source enemies unchanged');
  assertEqual(JSON.stringify(droppedItems), snapDrops, 'source droppedItems unchanged');
});

runTest('6. 複数種類のメタデータをまとめて変換できること（実generateWorld含む）', () => {
  const { world: realWorld, enemies: realEnemies } = generateWorld(20261204);
  realWorld.placedTileKeys = ['320,322', '321,322'];
  realWorld.skylights = ['320,320'];
  realWorld.pins = [{ id: 'p1', tx: 320, ty: 316, color: '#fff', label: 'グラーチ像' }];
  const player = createSamplePlayer();
  const bombs: PlacedBomb[] = [
    { id: 'b1', x: 325.5, y: 318.5, fuse: 1.5, maxFuse: 2.0, radius: 3, damage: 60, miningPower: 40 },
  ];
  const projectiles: ProjectileEntity[] = [
    { id: 'pr1', fromPlayer: true, x: 319.25, y: 320.75, vx: 8, vy: 0, damage: 20, radius: 0.25, life: 1, color: '#0ff' },
  ];
  const tileDamages: TileDamage[] = [
    { tx: 329, ty: 320, damage: 15, maxHp: 45, lastHit: 10 },
  ];

  const bundle = convertLegacyMetadataBundle({
    world: realWorld,
    player,
    enemies: realEnemies,
    placedBombs: bombs,
    projectiles,
    tileDamages,
  });

  assertEqual(bundle.coordinateSpace, 'CORE_CENTERED', 'bundle coordinateSpace');
  assertEqual(bundle.sourceCoordinateSpace, 'LEGACY_640', 'bundle sourceCoordinateSpace');
  assertEqual(bundle.placedBombs?.[0].x, 5.5, 'bomb x');
  assertEqual(bundle.placedBombs?.[0].y, -1.5, 'bomb y');
  assertEqual(bundle.projectiles?.[0].x, -0.75, 'projectile x');
  assertEqual(bundle.projectiles?.[0].y, 0.75, 'projectile y');
  assertEqual(bundle.tileDamages?.[0].tx, 9, 'tileDamage tx');
  assertEqual(bundle.tileDamages?.[0].ty, 0, 'tileDamage ty');
  assertEqual(bundle.worldMetadata.skippedKeys.length, 0, 'no skipped keys in valid world');

  const verify = verifyConvertedWorldMetadata(realWorld, bundle.worldMetadata, {
    sourcePlayer: player,
    convertedPlayer: bundle.player,
    sourceEnemies: realEnemies,
    convertedEnemies: bundle.enemies,
  });
  assertEqual(verify.ok, true, `real world bundle verification ok: ${JSON.stringify(verify.mismatches)}`);
});

runTest('7. null / undefined の安全な処理と不正キーの検出', () => {
  assertEqual(convertPointToNew(undefined), undefined, 'undefined point preserved');
  assertEqual(convertFurnacesToNew(undefined), undefined, 'undefined furnaces preserved');
  assertEqual(convertCookingPotsToNew(undefined), undefined, 'undefined cookingPots preserved');
  assertEqual(convertSalvageStationsToNew(undefined), undefined, 'undefined salvageStations preserved');
  assertEqual(convertMapPinsToNew(undefined), undefined, 'undefined pins preserved');
  assertEqual(convertTileKeyListToNew(undefined, 'placedTileKeys'), undefined, 'undefined key list preserved');
  assertEqual(convertFloorFiresToNew(undefined), undefined, 'undefined floorFires preserved');
  assertEqual(convertBossSigilsToNew(undefined), undefined, 'undefined bossSigils preserved');
  assertEqual(convertPlayerStateToNew(undefined), undefined, 'undefined player preserved');
  assertEqual(convertEnemiesToNew(undefined), undefined, 'undefined enemies preserved');

  // Player without spawnX / spawnY must keep them undefined (NOT -320!)
  const minimalPlayer = createSamplePlayer();
  delete minimalPlayer.spawnX;
  delete minimalPlayer.spawnY;
  const convMinPlayer = convertPlayerStateToNew(minimalPlayer)!;
  assertEqual(convMinPlayer.spawnX, undefined, 'unset spawnX stays undefined');
  assertEqual(convMinPlayer.spawnY, undefined, 'unset spawnY stays undefined');

  // Enemy without optional coords keeps them undefined
  const simpleEnemy: EnemyEntity = {
    id: 'e_1',
    type: EnemyType.SLIME,
    name: '洞窟スライム',
    x: 325,
    y: 315,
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
    patrolAngle: 1.2,
    patrolTimer: 1.5,
  };
  const convSimpleEnemy = convertEnemiesToNew([simpleEnemy])![0];
  assertEqual(convSimpleEnemy.homeX, undefined, 'unset homeX stays undefined');
  assertEqual(convSimpleEnemy.targetX, undefined, 'unset targetX stays undefined');
  assertEqual(convSimpleEnemy.leapStartX, undefined, 'unset leapStartX stays undefined');
  assertEqual(convSimpleEnemy.segmentHistory, undefined, 'unset segmentHistory stays undefined');

  // Minimal WorldData with undefined optional fields + invalid keys
  const sparseWorld: WorldData = {
    width: 640,
    height: 640,
    seed: 1,
    crops: {},
    chests: {
      'invalid_key': { key: 'invalid_key', slots: [null] },
      '320,320': { key: '320,320', slots: [null] },
    },
    placedTileKeys: ['320,321', 'bad,key'],
    defeatedBosses: [],
  };
  const convSparse = convertWorldMetadataToNew(sparseWorld);
  assertEqual(convSparse.furnaces, undefined, 'undefined furnaces preserved on sparse world');
  assertEqual(convSparse.pins, undefined, 'undefined pins preserved on sparse world');
  assertEqual(convSparse.bossSigils, undefined, 'undefined bossSigils preserved on sparse world');
  assertEqual(convSparse.skippedKeys.length, 2, 'invalid keys recorded cleanly without crash');
  assert(Boolean(convSparse.chests['0,0']), 'valid chest converted even alongside invalid key');
  assertEqual(convSparse.placedTileKeys?.length, 1, 'only valid placedTileKey kept');
});

runTest('8. placedTileKeys / skylights / floorFires の変換', () => {
  const world = createSampleWorld();
  const converted = convertWorldMetadataToNew(world);

  assertEqual(converted.placedTileKeys?.[0], '0,1', 'placedTileKeys[0]');
  assertEqual(converted.placedTileKeys?.[1], '-1,0', 'placedTileKeys[1]');
  assertEqual(converted.placedTileKeys?.[2], '5,-2', 'placedTileKeys[2]');
  assertEqual(converted.skylights?.[0], '0,0', 'skylights[0]');
  assertEqual(converted.skylights?.[1], '-2,-1', 'skylights[1]');
  assertEqual(converted.floorFires?.['1,-1'], 2.0, 'floorFires positive');
  assertEqual(converted.floorFires?.['-160,-158'], 4.5, 'floorFires negative');
});

runTest('9. 変換前後の区別・二重変換防止・再検証・冪等性', () => {
  const world = createSampleWorld();
  const player = createSamplePlayer();

  assertEqual(getMetadataCoordinateSpace(world as never), 'LEGACY_640', 'raw world detected as LEGACY_640');
  assertEqual(isConvertedWorldMetadata(world), false, 'raw world is not ConvertedWorldMetadata');

  const conv1 = convertWorldMetadataToNew(world);
  const conv2 = convertWorldMetadataToNew(world);
  assertEqual(getMetadataCoordinateSpace(conv1), 'CORE_CENTERED', 'converted detected as CORE_CENTERED');
  assertEqual(isConvertedWorldMetadata(conv1), true, 'converted passes type guard');
  assertEqual(JSON.stringify(conv1), JSON.stringify(conv2), 'repeated conversion from source is identical');

  // Double conversion guard
  let doubleConvertedError = false;
  try {
    convertWorldMetadataToNew(conv1 as unknown as WorldData);
  } catch {
    doubleConvertedError = true;
  }
  assertEqual(doubleConvertedError, true, 'double conversion throws guard error');

  const convPlayer = convertPlayerStateToNew(player)!;
  const verifyOk = verifyConvertedWorldMetadata(world, conv1, {
    sourcePlayer: player,
    convertedPlayer: convPlayer,
  });
  assertEqual(verifyOk.ok, true, 'verification succeeds on valid converted metadata');
  assert(verifyOk.checkedItems > 10, 'verification checked all metadata items');

  // Corrupt one field and confirm verification catches it
  conv1.chests['0,0'].key = 'wrong';
  const verifyFail = verifyConvertedWorldMetadata(world, conv1);
  assertEqual(verifyFail.ok, false, 'verification detects tampered metadata');
  assertEqual(verifyFail.mismatches[0].category, 'chests', 'mismatch category identified');
});

// Keep unused TileType reference clean if needed
void TileType.CORE_ALTAR;

console.log(`\nSummary: ${passed} passed, ${failed} failed.`);
if (failed > 0) {
  throw new Error(`${failed} test(s) failed.`);
}
