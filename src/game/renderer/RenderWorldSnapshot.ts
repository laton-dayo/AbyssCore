import type {
  CropInstance,
  DroppedItem,
  EnemyEntity,
  FloatingText,
  InventorySlot,
  ItemId,
  Particle,
  PlacedBomb,
  ProjectileEntity,
  TileDamage,
} from '../types';
import type { VisibleTileRange } from '../viewportCoords';

export const RENDER_TILE_PX = 32;

export type FurnaceRenderVisualState = 'EMPTY' | 'SMELTING' | 'COMPLETED';
export type CookingPotRenderVisualState = 'EMPTY' | 'COOKING' | 'COMPLETED';

export interface ReadonlyChunkData {
  readonly cx: number;
  readonly cy: number;
  readonly key: string;
  readonly seed: number;
  readonly tiles: Uint8Array;
  readonly baseFloors: Uint8Array;
  readonly explored: Uint8Array;
  readonly generated: boolean;
  readonly dirty: boolean;
  readonly unloaded?: boolean;
}

export interface ReadonlyChunkRenderView {
  readonly offsetX: number;
  readonly offsetY: number;
  getChunk(cx: number, cy: number): ReadonlyChunkData | null;
  isExplored(tx: number, ty: number): boolean;
}

export interface RenderMerchantView {
  readonly x: number;
  readonly y: number;
}

export interface RenderTileCoord {
  readonly tx: number;
  readonly ty: number;
}

export interface RenderPoint2D {
  readonly x: number;
  readonly y: number;
}

export interface RenderCameraViewport {
  readonly width: number;
  readonly height: number;
  readonly zoom: number;
  readonly worldOffsetX: number;
  readonly worldOffsetY: number;
  readonly tilePx: number;
  readonly visibleTileRange: VisibleTileRange;
  readonly lightTileRange: VisibleTileRange;
  readonly minBoundedTy: number | null;
}

export interface RenderPlayerView {
  readonly x: number;
  readonly y: number;
  readonly facingX: number;
  readonly facingY: number;
  readonly walkPhase: number;
  readonly invulnTimer: number;
  readonly guardTimer?: number;
  readonly swingTimer: number;
  readonly swingAngle: number;
  readonly heldSlot: Readonly<InventorySlot> | null;
  readonly lanternId: ItemId | null;
  readonly torchFocusActive: boolean;
}

export interface RenderWorldStateView {
  readonly coreAwakened: boolean;
  readonly activatedStatues?: {
    readonly glurch?: boolean;
    readonly ghorm?: boolean;
    readonly malugaz?: boolean;
  };
  readonly crops: Readonly<Record<string, Readonly<CropInstance>>>;
  readonly skylights: ReadonlySet<string>;
  readonly tileDamages: ReadonlyMap<string, Readonly<TileDamage>>;
  readonly furnaceVisualStates: ReadonlyMap<string, FurnaceRenderVisualState>;
  readonly cookingPotVisualStates: ReadonlyMap<string, CookingPotRenderVisualState>;
  readonly debugChestTile: RenderTileCoord | null;
  readonly devLightPos: RenderPoint2D | null;
}

export interface RenderEntityListsView {
  readonly enemies: readonly Readonly<EnemyEntity>[];
  readonly drops: readonly Readonly<DroppedItem>[];
  readonly placedBombs: readonly Readonly<PlacedBomb>[];
  readonly projectiles: readonly Readonly<ProjectileEntity>[];
  readonly particles: readonly Readonly<Particle>[];
  readonly furnaceSmokeParticles: readonly Readonly<Particle>[];
  readonly floatingTexts: readonly Readonly<FloatingText>[];
  readonly beardedMerchant: RenderMerchantView;
  readonly cloakedMerchant: RenderMerchantView | null;
}

export interface RenderWorldSnapshot {
  readonly chunkSize: number;
  readonly elapsedTime: number;
  readonly furnaceVisualTime: number;
  readonly mouseWorldX: number;
  readonly mouseWorldY: number;
  readonly camera: RenderCameraViewport;
  readonly chunkCache: ReadonlyChunkRenderView;
  readonly player: RenderPlayerView;
  readonly world: RenderWorldStateView;
  readonly entities: RenderEntityListsView;
  readonly isTilePowered: (tx: number, ty: number) => boolean;
}
