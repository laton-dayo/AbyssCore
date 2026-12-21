import { TILE_SPECS } from '../items';
import { EnemyType, TileType } from '../types';

export enum RenderLayer {
  GROUND = 0,
  GROUND_DECAL = 1,
  DEPTH_SORTED = 2,
  POST_DEPTH_EFFECTS = 3,
}

export enum SortableRenderKind {
  WALL = 0,
  STRUCTURE = 1,
  SHRINE = 2,
  STATUE = 3,
  TILE_PROP = 4,
  CROP = 5,
  DROP = 6,
  BOMB = 7,
  ENEMY = 8,
  GHORM_SEGMENT = 9,
  MERCHANT = 10,
  PLAYER = 11,
  PROJECTILE = 12,
  DEBUG_CHEST = 13,
  WALL_BASE = 14,
  WALL_OVERHANG = 15,
}

export enum SortableSubLayer {
  OPEN_DOOR_FRAME = 100,
  WALL_OR_STRUCTURE = 200,
  STATUE_OR_SHRINE = 250,
  CROP = 300,
  TILE_PROP = 350,
  DROP = 400,
  BOMB = 450,
  GHORM_SEGMENT = 500,
  ENEMY = 600,
  MERCHANT = 650,
  PLAYER = 700,
  PROJECTILE = 800,
  DEBUG_CHEST = 900,
}

export interface TileRenderBehavior {
  readonly layer: RenderLayer.GROUND | RenderLayer.DEPTH_SORTED;
  readonly isFullOpaqueTile: boolean;
  readonly kind: SortableRenderKind | null;
  readonly sortYOffset: number;
  readonly subLayer: SortableSubLayer;
}

export type GhormSegmentRole = 'HEAD' | 'BODY' | 'TAIL';

export interface SortableRenderItem {
  kind: SortableRenderKind;
  sortY: number;
  subLayer: number;
  sortX: number;
  tieOrder: number;
  tieId: string;
  seq: number;
  tx: number;
  ty: number;
  tile: TileType;
  numericArg: number;
  flagArg: boolean;
  refIndex: number;
  extraX: number;
  extraY: number;
}

const FULL_BLOCK_WALL_TILES = new Set<TileType>([
  TileType.DIRT_WALL,
  TileType.CLAY_WALL,
  TileType.STONE_WALL,
  TileType.RUIN_WALL,
  TileType.ABYSS_WALL,
  TileType.WOOD_ROOT,
  TileType.COPPER_ORE,
  TileType.IRON_ORE,
  TileType.GOLD_ORE,
  TileType.GEM_ORE,
  TileType.BEDROCK,
  TileType.TIN_ORE,
  TileType.PAINTABLE_WALL,
  TileType.WOOD_WALL,
  TileType.STONE_BRICK_WALL,
  TileType.SCARLET_ORE,
  TileType.OCTARINE_ORE,
  TileType.GALAXITE_ORE,
  TileType.SOLARITE_ORE,
  TileType.PANDORIUM_ORE,
  TileType.SAND_WALL,
  TileType.GRASS_WALL,
  TileType.CORAL_ROOT,
  TileType.GLEAM_ROOT,
  TileType.CRYSTAL_WALL,
  TileType.SCARLET_WALL,
  TileType.CORAL_WALL,
  TileType.GALAXITE_WALL,
  TileType.GLEAM_WALL,
  TileType.GLASS_WALL,
  TileType.MEADOW_WALL,
  TileType.STRAW_BALE_WALL,
  TileType.THRONE_WALL,
  TileType.GREAT_WALL,
]);

const OPEN_DOOR_OR_GATE_TILES = new Set<TileType>([
  TileType.WOOD_DOOR_OPEN,
  TileType.STONE_DOOR_OPEN,
  TileType.SCARLET_DOOR_OPEN,
  TileType.CORAL_DOOR_OPEN,
  TileType.GALAXITE_DOOR_OPEN,
  TileType.GLEAM_DOOR_OPEN,
  TileType.ELECTRICAL_DOOR_OPEN,
  TileType.WOOD_FENCE_GATE_OPEN,
  TileType.STONE_FENCE_GATE_OPEN,
  TileType.SCARLET_FENCE_GATE_OPEN,
  TileType.CORAL_FENCE_GATE_OPEN,
  TileType.GALAXITE_FENCE_GATE_OPEN,
  TileType.GLEAM_FENCE_GATE_OPEN,
]);

const UPRIGHT_WALKABLE_PROP_TILES = new Set<TileType>([
  TileType.TORCH,
  TileType.DECORATIVE_TORCH,
  TileType.GLOW_PLANT,
  TileType.LEVER,
]);

const BOSS_STATUE_TILES = new Set<TileType>([
  TileType.GLURCH_STATUE,
  TileType.GHORM_STATUE,
  TileType.MALUGAZ_STATUE,
]);

export function computeIsFullOpaqueTile(t: TileType): boolean {
  return (
    t <= TileType.PAINTABLE_FLOOR ||
    (t >= TileType.SAND_FLOOR && t <= TileType.CRYSTAL_FLOOR) ||
    (t >= TileType.DIRT_WALL && t <= TileType.PAINTABLE_WALL) ||
    t === TileType.WOOD_WALL ||
    t === TileType.STONE_BRICK_WALL ||
    (t >= TileType.SCARLET_ORE && t <= TileType.CRYSTAL_WALL) ||
    t === TileType.SCARLET_FLOOR ||
    t === TileType.SCARLET_WALL ||
    t === TileType.SCARLET_BRIDGE ||
    t === TileType.CORAL_FLOOR ||
    t === TileType.CORAL_WALL ||
    t === TileType.CORAL_BRIDGE ||
    t === TileType.GALAXITE_FLOOR ||
    t === TileType.GALAXITE_WALL ||
    t === TileType.GALAXITE_BRIDGE ||
    t === TileType.GLEAM_FLOOR ||
    t === TileType.GLEAM_WALL ||
    t === TileType.GLEAM_BRIDGE ||
    t === TileType.GLASS_WALL ||
    t === TileType.GLASS_FLOOR ||
    t === TileType.GLASS_BRIDGE ||
    t === TileType.MEADOW_FLOOR ||
    t === TileType.MEADOW_WALL ||
    t === TileType.STRAW_BALE_WALL ||
    t === TileType.WOVEN_STRAW_FLOOR ||
    t === TileType.LIT_FLOOR ||
    t === TileType.DIG_SPOT ||
    t === TileType.SLIME_GROUND ||
    t === TileType.THRONE_WALL ||
    t === TileType.GREAT_WALL ||
    t === TileType.GLURCH_SIGIL ||
    t === TileType.GHORM_SIGIL ||
    t === TileType.THRONE_CREST
  );
}

export function isFullBlockWallTile(t: TileType): boolean {
  return FULL_BLOCK_WALL_TILES.has(t);
}

export function classifyTileRenderBehaviorUnchecked(
  t: TileType,
  isWall: boolean
): TileRenderBehavior {
  const isFullOpaqueTile = computeIsFullOpaqueTile(t);

  if (t === TileType.CORE_ALTAR) {
    return {
      layer: RenderLayer.DEPTH_SORTED,
      isFullOpaqueTile,
      kind: SortableRenderKind.SHRINE,
      sortYOffset: 1.0,
      subLayer: SortableSubLayer.STATUE_OR_SHRINE,
    };
  }

  if (BOSS_STATUE_TILES.has(t)) {
    return {
      layer: RenderLayer.DEPTH_SORTED,
      isFullOpaqueTile,
      kind: SortableRenderKind.STATUE,
      sortYOffset: 1.0,
      subLayer: SortableSubLayer.STATUE_OR_SHRINE,
    };
  }

  if (FULL_BLOCK_WALL_TILES.has(t)) {
    return {
      layer: RenderLayer.DEPTH_SORTED,
      isFullOpaqueTile,
      kind: SortableRenderKind.WALL,
      sortYOffset: 1.0,
      subLayer: SortableSubLayer.WALL_OR_STRUCTURE,
    };
  }

  if (OPEN_DOOR_OR_GATE_TILES.has(t)) {
    return {
      layer: RenderLayer.DEPTH_SORTED,
      isFullOpaqueTile,
      kind: SortableRenderKind.STRUCTURE,
      sortYOffset: 0.94,
      subLayer: SortableSubLayer.OPEN_DOOR_FRAME,
    };
  }

  if (UPRIGHT_WALKABLE_PROP_TILES.has(t)) {
    return {
      layer: RenderLayer.DEPTH_SORTED,
      isFullOpaqueTile,
      kind: SortableRenderKind.TILE_PROP,
      sortYOffset: 0.88,
      subLayer: SortableSubLayer.TILE_PROP,
    };
  }

  if (isWall) {
    return {
      layer: RenderLayer.DEPTH_SORTED,
      isFullOpaqueTile,
      kind: SortableRenderKind.STRUCTURE,
      sortYOffset: 0.92,
      subLayer: SortableSubLayer.WALL_OR_STRUCTURE,
    };
  }

  return {
    layer: RenderLayer.GROUND,
    isFullOpaqueTile,
    kind: null,
    sortYOffset: 0,
    subLayer: SortableSubLayer.WALL_OR_STRUCTURE,
  };
}

const TILE_BEHAVIOR_CACHE: TileRenderBehavior[] = [];
const DEFAULT_GROUND_BEHAVIOR: TileRenderBehavior = {
  layer: RenderLayer.GROUND,
  isFullOpaqueTile: false,
  kind: null,
  sortYOffset: 0,
  subLayer: SortableSubLayer.WALL_OR_STRUCTURE,
};

for (let id = 0; id <= 255; id++) {
  const tile = id as TileType;
  const spec = TILE_SPECS[tile];
  TILE_BEHAVIOR_CACHE[id] = classifyTileRenderBehaviorUnchecked(tile, Boolean(spec?.isWall));
}

export function getTileRenderBehavior(tile: TileType): TileRenderBehavior {
  return TILE_BEHAVIOR_CACHE[tile] ?? DEFAULT_GROUND_BEHAVIOR;
}

export function computeWallSortY(ty: number): number {
  return ty + 1.0;
}

export function computeWallBaseSortY(ty: number): number {
  return ty + 0.5;
}

export function computeWallOverhangSortY(ty: number): number {
  return ty + 1.0;
}

export function computeStructureSortY(ty: number, tile: TileType): number {
  const behavior = getTileRenderBehavior(tile);
  return ty + (behavior.layer === RenderLayer.DEPTH_SORTED ? behavior.sortYOffset : 0.92);
}

export function computeCoreShrineSortY(ty: number): number {
  return ty + 1.0;
}

export function computeStatueSortY(ty: number): number {
  return ty + 1.0;
}

export function computeCropSortY(ty: number): number {
  return ty + 0.86;
}

export function computeDropSortY(y: number): number {
  return y + 0.25;
}

export function computeBombSortY(y: number): number {
  return y + 0.25;
}

export function computePlayerSortY(y: number): number {
  return y + 0.38;
}

export function computeMerchantSortY(y: number): number {
  return y + 0.4;
}

export function computeEnemySortY(type: EnemyType, y: number, enraged = false): number {
  if (type === EnemyType.BOSS_GLURCH) {
    // Anchored to ground contact shadow (ignoring jumpZ so jumping stays sorted at ground lane)
    return y + (enraged ? 2.8 : 2.5) * 0.38;
  }
  if (type === EnemyType.BOSS_MALUGAZ) {
    return y + 2.3 * 0.4;
  }
  if (type === EnemyType.BOSS_GHORM) {
    return y + 0.8;
  }
  return y + 0.4;
}

export function computeGhormSegmentSortY(y: number, role: GhormSegmentRole): number {
  return role === 'HEAD' ? y + 0.8 : y + 0.65;
}

export function computeProjectileSortY(y: number): number {
  return y + 0.35;
}

export function compareSortableRenderItems(
  a: Readonly<SortableRenderItem>,
  b: Readonly<SortableRenderItem>
): number {
  const dy = a.sortY - b.sortY;
  if (dy !== 0) return dy;

  const dSub = a.subLayer - b.subLayer;
  if (dSub !== 0) return dSub;

  const dx = a.sortX - b.sortX;
  if (dx !== 0) return dx;

  const dOrder = a.tieOrder - b.tieOrder;
  if (dOrder !== 0) return dOrder;

  if (a.tieId < b.tieId) return -1;
  if (a.tieId > b.tieId) return 1;

  return a.seq - b.seq;
}

export function createEmptySortableRenderItem(): SortableRenderItem {
  return {
    kind: SortableRenderKind.WALL,
    sortY: 0,
    subLayer: 0,
    sortX: 0,
    tieOrder: 0,
    tieId: '',
    seq: 0,
    tx: 0,
    ty: 0,
    tile: TileType.DIRT_FLOOR,
    numericArg: 0,
    flagArg: false,
    refIndex: -1,
    extraX: 0,
    extraY: 0,
  };
}
