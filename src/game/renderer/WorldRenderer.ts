import { getFurnaceStationForTile, ITEMS, TILE_SPECS } from '../items';
import {
  getBossStatueSprite,
  getCloakedMerchantSprite,
  getCookedDishIconCanvas,
  getCoreShrineSprite,
  getCropSprite,
  getEnemySprite,
  getGhormSegmentSprite,
  getItemIconCanvas,
  getMalugazSprite,
  getMerchantSprite,
  getPlayerSprite,
  getAutoTileSprite,
  getTileSprite,
} from '../sprites';
import { CraftingStation, CropType, EnemyType, TileType } from '../types';
import {
  compareSortableRenderItems,
  computeBombSortY,
  computeCropSortY,
  computeDropSortY,
  computeEnemySortY,
  computeGhormSegmentSortY,
  computeMerchantSortY,
  computePlayerSortY,
  computeProjectileSortY,
  computeWallBaseSortY,
  computeWallOverhangSortY,
  createEmptySortableRenderItem,
  getTileRenderBehavior,
  RenderLayer,
  SortableRenderItem,
  SortableRenderKind,
  SortableSubLayer,
} from './DepthSort';
import type {
  CookingPotRenderVisualState,
  FurnaceRenderVisualState,
  ReadonlyChunkData,
  ReadonlyChunkRenderView,
  RenderWorldSnapshot,
} from './RenderWorldSnapshot';

export interface StationLightSpec {
  r: number;
  color: string;
  midColor: string;
  bloomColor: string;
  bloomRadius: number;
}

interface LightSource {
  x: number;
  y: number;
  r: number;
  color: string;
  midColor?: string;
  bloomColor?: string;
  bloomRadius?: number;
}

/**
 * Computes floor neighbor information for auto-tiling.
 * Bits: 0=left, 1=right, 2=up, 3=down.
 * - `same`: bit set when the loaded neighbor chunk's tile equals `baseFloor`.
 * - `checked`: bit set when the neighbor chunk was loaded and generated
 *   (the tile is known). Unloaded/unexplored neighbor chunks are NOT checked,
 *   so their sides are never treated as a confirmed boundary. This prevents
 *   the floor edge from flickering when a neighboring chunk finishes loading.
 * Checks chunk.tiles (not baseFloors) so structures/walls break connections.
 */
interface FloorNeighborInfo {
  same: number;
  checked: number;
}

function getFloorNeighborInfo(
  chunkCache: ReadonlyChunkRenderView,
  chunkSize: number,
  ntx: number,
  nty: number,
  baseFloor: TileType
): FloorNeighborInfo {
  let same = 0;
  let checked = 0;
  const dirs: Array<{ dx: number; dy: number; bit: number }> = [
    { dx: -1, dy: 0, bit: 1 },
    { dx: 1, dy: 0, bit: 2 },
    { dx: 0, dy: -1, bit: 4 },
    { dx: 0, dy: 1, bit: 8 },
  ];
  for (const { dx, dy, bit } of dirs) {
    const ntx2 = ntx + dx;
    const nty2 = nty + dy;
    const cx2 = Math.floor(ntx2 / chunkSize);
    const cy2 = Math.floor(nty2 / chunkSize);
    const chunk = chunkCache.getChunk(cx2, cy2);
    if (!chunk || !chunk.generated) continue;
    checked |= bit;
    const lx2 = ntx2 - cx2 * chunkSize;
    const ly2 = nty2 - cy2 * chunkSize;
    const idx2 = ly2 * chunkSize + lx2;
    if (chunk.tiles[idx2] === baseFloor) same |= bit;
  }
  return { same, checked };
}

export function computeFurnaceLightSpec(
  station: CraftingStation,
  state: FurnaceRenderVisualState,
  furnaceVisualTime: number,
  tx = 0,
  ty = 0
): StationLightSpec | null {
  if (state === 'EMPTY') return null;
  if (state === 'COMPLETED') {
    return {
      r: 2.4,
      color: 'rgba(255, 165, 75, 0.45)',
      midColor: 'rgba(255, 135, 50, 0.16)',
      bloomColor: 'rgba(255, 165, 75, 0.095)',
      bloomRadius: 21,
    };
  }

  const flicker = Math.sin(furnaceVisualTime * 8.5 + tx * 3.1 + ty * 1.9) * 0.18;
  if (station === 'FURY_FORGE') {
    const r = 4.9 + flicker;
    return {
      r,
      color: 'rgba(255, 145, 55, 0.92)',
      midColor: 'rgba(255, 120, 40, 0.40)',
      bloomColor: 'rgba(255, 150, 65, 0.15)',
      bloomRadius: Math.min(36, r * 7.5),
    };
  }
  if (station === 'SMELTER') {
    const r = 4.4 + flicker;
    return {
      r,
      color: 'rgba(255, 162, 70, 0.90)',
      midColor: 'rgba(255, 135, 50, 0.38)',
      bloomColor: 'rgba(255, 175, 80, 0.14)',
      bloomRadius: Math.min(34, r * 7.5),
    };
  }
  if (station === 'GLASS_SMELTER') {
    const r = 4.2 + flicker;
    return {
      r,
      color: 'rgba(255, 168, 78, 0.88)',
      midColor: 'rgba(255, 140, 55, 0.36)',
      bloomColor: 'rgba(255, 175, 85, 0.13)',
      bloomRadius: Math.min(32, r * 7.5),
    };
  }
  const r = 4.0 + flicker;
  return {
    r,
    color: 'rgba(255, 155, 65, 0.88)',
    midColor: 'rgba(255, 130, 45, 0.36)',
    bloomColor: 'rgba(255, 165, 75, 0.13)',
    bloomRadius: Math.min(31, r * 7.5),
  };
}

export function computeCookingPotLightSpec(
  state: CookingPotRenderVisualState,
  furnaceVisualTime: number,
  tx = 0,
  ty = 0
): StationLightSpec {
  if (state === 'COOKING') {
    const flicker = Math.sin(furnaceVisualTime * 7.8 + tx * 2.7 + ty * 1.3) * 0.18;
    const r = 4.1 + flicker;
    return {
      r,
      color: 'rgba(255, 168, 72, 0.90)',
      midColor: 'rgba(255, 136, 48, 0.38)',
      bloomColor: 'rgba(255, 175, 80, 0.14)',
      bloomRadius: Math.min(32, r * 7.5),
    };
  }
  if (state === 'COMPLETED') {
    return {
      r: 2.5,
      color: 'rgba(255, 175, 85, 0.52)',
      midColor: 'rgba(255, 145, 60, 0.20)',
      bloomColor: 'rgba(255, 175, 85, 0.10)',
      bloomRadius: 21,
    };
  }
  return {
    r: 1.7,
    color: 'rgba(255, 160, 75, 0.36)',
    midColor: 'rgba(255, 130, 50, 0.12)',
    bloomColor: 'rgba(255, 165, 80, 0.06)',
    bloomRadius: 15,
  };
}

function isOreTile(t: TileType): boolean {
  return (
    t === TileType.COPPER_ORE ||
    t === TileType.TIN_ORE ||
    t === TileType.IRON_ORE ||
    t === TileType.GOLD_ORE ||
    t === TileType.GEM_ORE ||
    t === TileType.SCARLET_ORE ||
    t === TileType.OCTARINE_ORE ||
    t === TileType.GALAXITE_ORE ||
    t === TileType.SOLARITE_ORE ||
    t === TileType.PANDORIUM_ORE
  );
}

function drawMiningDamageCracks(
  ctx: CanvasRenderingContext2D,
  snapshot: RenderWorldSnapshot,
  tx: number,
  ty: number,
  pxX: number,
  pxY: number
): void {
  if (snapshot.world.tileDamages.size === 0) return;
  const td = snapshot.world.tileDamages.get(`${tx},${ty}`);
  if (!td) return;
  const ratio = Math.min(1, td.damage / td.maxHp);
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.85)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(pxX + 8, pxY + 8);
  ctx.lineTo(pxX + 16, pxY + 16);
  if (ratio > 0.35) {
    ctx.lineTo(pxX + 24, pxY + 10);
    ctx.moveTo(pxX + 16, pxY + 16);
    ctx.lineTo(pxX + 10, pxY + 25);
  }
  if (ratio > 0.7) {
    ctx.moveTo(pxX + 6, pxY + 18);
    ctx.lineTo(pxX + 26, pxY + 24);
  }
  ctx.stroke();
}

export class WorldRenderer {
  private lightCanvas: HTMLCanvasElement | null = null;
  private lightCtx: CanvasRenderingContext2D | null = null;
  private sortPool: SortableRenderItem[] = [];
  private activeSortItems: SortableRenderItem[] = [];
  private sortPoolCursor = 0;
  private nextSortSeq = 0;
  private lightSources: LightSource[] = [];

  public onChunkInvalidated(_cx: number, _cy: number): void {
    // Lifecycle hook reserved for future per-chunk 2.5D render caches.
  }

  public dispose(): void {
    this.lightCanvas = null;
    this.lightCtx = null;
    this.sortPool.length = 0;
    this.activeSortItems.length = 0;
    this.sortPoolCursor = 0;
    this.nextSortSeq = 0;
    this.lightSources.length = 0;
  }

  private resetSortQueue(): void {
    this.sortPoolCursor = 0;
    this.nextSortSeq = 0;
    this.activeSortItems.length = 0;
  }

  private allocSortItem(): SortableRenderItem {
    let item: SortableRenderItem;
    if (this.sortPoolCursor < this.sortPool.length) {
      item = this.sortPool[this.sortPoolCursor];
    } else {
      item = createEmptySortableRenderItem();
      this.sortPool.push(item);
    }
    this.sortPoolCursor++;
    item.seq = this.nextSortSeq++;
    this.activeSortItems.push(item);
    return item;
  }

  public render(ctx: CanvasRenderingContext2D, snapshot: RenderWorldSnapshot): void {
    const { camera, chunkCache, chunkSize, player, world, entities } = snapshot;
    const { width, height, zoom, worldOffsetX, worldOffsetY, tilePx, minBoundedTy } = camera;
    const { startTx, endTx, startTy, endTy } = camera.visibleTileRange;
    const {
      startTx: lightStartTx,
      endTx: lightEndTx,
      startTy: lightStartTy,
      endTy: lightEndTy,
    } = camera.lightTileRange;

    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#06070b';
    ctx.fillRect(0, 0, width, height);

    ctx.save();
    ctx.scale(zoom, zoom);
    ctx.translate(worldOffsetX, worldOffsetY);

    const lanternBonus = player.lanternId ? ITEMS[player.lanternId]?.lightRadius ?? 0 : 0;

    // Pass 0: Gather colored light sources in/near view directly from ChunkWorld cache
    const lightSources = this.lightSources;
    lightSources.length = 0;
    lightSources.push({
      x: player.x,
      y: player.y,
      r: (player.torchFocusActive ? 9.6 : 7.0) + lanternBonus,
      color: player.torchFocusActive ? 'rgba(255, 224, 150, 1)' : 'rgba(255, 210, 140, 0.92)',
    });

    for (let ty = lightStartTy; ty <= lightEndTy; ty++) {
      const nty = ty + chunkCache.offsetY;
      const cy = Math.floor(nty / chunkSize);
      const chunkRowOffset = (nty - cy * chunkSize) * chunkSize;
      let cachedCx = Number.NaN;
      let cachedChunk: ReadonlyChunkData | null = null;
      for (let tx = lightStartTx; tx <= lightEndTx; tx++) {
        const ntx = tx + chunkCache.offsetX;
        const cx = Math.floor(ntx / chunkSize);
        if (cx !== cachedCx) {
          cachedCx = cx;
          cachedChunk = chunkCache.getChunk(cx, cy);
        }
        if (!cachedChunk) continue;
        const t = cachedChunk.tiles[chunkRowOffset + (ntx - cx * chunkSize)] as TileType;
        const fSt = getFurnaceStationForTile(t);
        if (fSt) {
          const fState = world.furnaceVisualStates.get(`${tx},${ty}`) ?? 'EMPTY';
          const fLight = computeFurnaceLightSpec(fSt, fState, snapshot.furnaceVisualTime, tx, ty);
          if (fLight) {
            lightSources.push({
              x: tx + 0.5,
              y: ty + 0.5,
              r: fLight.r,
              color: fLight.color,
              midColor: fLight.midColor,
              bloomColor: fLight.bloomColor,
              bloomRadius: fLight.bloomRadius,
            });
          }
          continue;
        }

        if (t === TileType.COOKING_POT) {
          const potState = world.cookingPotVisualStates.get(`${tx},${ty}`) ?? 'EMPTY';
          const potLight = computeCookingPotLightSpec(potState, snapshot.furnaceVisualTime, tx, ty);
          lightSources.push({
            x: tx + 0.5,
            y: ty + 0.5,
            r: potLight.r,
            color: potLight.color,
            midColor: potLight.midColor,
            bloomColor: potLight.bloomColor,
            bloomRadius: potLight.bloomRadius,
          });
          continue;
        }

        const spec = TILE_SPECS[t];
        let lr = spec?.lightRadius ?? 0;
        let lColor = spec?.lightColor ?? 'rgba(255, 195, 110, 0.95)';
        if (t === TileType.CORE_ALTAR && world.coreAwakened) {
          lr = (lr || 7) + 4.5;
          lColor = 'rgba(103, 232, 249, 1)';
        } else if (
          (t === TileType.GLURCH_STATUE && world.activatedStatues?.glurch) ||
          (t === TileType.GHORM_STATUE && world.activatedStatues?.ghorm) ||
          (t === TileType.MALUGAZ_STATUE && world.activatedStatues?.malugaz)
        ) {
          lr = Math.max(lr, 4.5);
          lColor = 'rgba(56, 189, 248, 0.95)';
        }
        if (lr > 0) {
          const flicker =
            t === TileType.TORCH || t === TileType.LAVA || t === TileType.FLOOR_FIRE
              ? Math.sin(snapshot.elapsedTime * 8 + tx * 3 + ty) * 0.25
              : 0;
          lightSources.push({
            x: tx + 0.5,
            y: ty + 0.5,
            r: lr + flicker,
            color: lColor,
          });
        }
      }
    }

    if (world.devLightPos) {
      lightSources.push({
        x: world.devLightPos.x,
        y: world.devLightPos.y,
        r: 2.0,
        color: 'rgba(125, 211, 252, 0.92)',
      });
    }

    for (const e of entities.enemies) {
      if (e.type === EnemyType.GLOW_BEETLE) {
        lightSources.push({ x: e.x, y: e.y, r: 3.1, color: '#22d3ee' });
      } else if (e.type === EnemyType.BOSS_GLURCH) {
        lightSources.push({
          x: e.x,
          y: e.y,
          r: e.enraged ? 4.6 : 3.4,
          color: e.enraged ? 'rgba(251, 146, 60, 0.88)' : 'rgba(249, 115, 22, 0.65)',
        });
      }
    }

    for (const crop of Object.values(world.crops)) {
      if (
        crop.type === CropType.GLOW_TULIP &&
        crop.stage >= 1 &&
        crop.tx >= startTx - 4 &&
        crop.tx <= endTx + 4 &&
        crop.ty >= startTy - 4 &&
        crop.ty <= endTy + 4
      ) {
        lightSources.push({
          x: crop.tx + 0.5,
          y: crop.ty + 0.5,
          r: crop.stage === 2 ? 2.8 : 1.7,
          color: '#38bdf8',
        });
      }
    }

    for (const skyKey of world.skylights) {
      const [sxStr, syStr] = skyKey.split(',');
      const stx = Number(sxStr);
      const sty = Number(syStr);
      if (
        stx >= startTx - 7 &&
        stx <= endTx + 7 &&
        sty >= startTy - 7 &&
        sty <= endTy + 7 &&
        chunkCache.isExplored(stx, sty)
      ) {
        lightSources.push({
          x: stx + 0.5,
          y: sty + 0.5,
          r: 4.8,
          color: 'rgba(215, 245, 255, 0.96)',
        });
      }
    }

    const animFrame = Math.floor(snapshot.elapsedTime * 2.5);
    const hasCrops = Object.keys(world.crops).length > 0;
    const hasSkylights = world.skylights.size > 0;
    const debugChest = world.debugChestTile;

    this.resetSortQueue();

    // Pass 1A: Fixed Ground Pass (base floors, ground tiles, skylights, south-wall floor shadows)
    // Upright walls, structures, doors, props, statues, shrines, and crops are enqueued into the Y-sorted buffer.
    for (let ty = startTy; ty <= endTy; ty++) {
      const nty = ty + chunkCache.offsetY;
      const cy = Math.floor(nty / chunkSize);
      const chunkRowOffset = (nty - cy * chunkSize) * chunkSize;
      const hasAboveRow = minBoundedTy !== null ? ty > minBoundedTy : true;
      const aboveNty = nty - 1;
      const aboveCy = Math.floor(aboveNty / chunkSize);
      const aboveChunkRowOffset = (aboveNty - aboveCy * chunkSize) * chunkSize;

      let cachedCx = Number.NaN;
      let cachedChunk: ReadonlyChunkData | null = null;
      let cachedAboveChunk: ReadonlyChunkData | null = null;

      for (let tx = startTx; tx <= endTx; tx++) {
        const ntx = tx + chunkCache.offsetX;
        const cx = Math.floor(ntx / chunkSize);
        if (cx !== cachedCx) {
          cachedCx = cx;
          cachedChunk = chunkCache.getChunk(cx, cy);
          cachedAboveChunk = hasAboveRow ? chunkCache.getChunk(cx, aboveCy) : null;
        }
        if (!cachedChunk) continue;
        const lx = ntx - cx * chunkSize;
        const localIdx = chunkRowOffset + lx;
        if (!cachedChunk.explored[localIdx]) continue;

        const t = cachedChunk.tiles[localIdx] as TileType;
        const baseFloor = cachedChunk.baseFloors[localIdx] as TileType;
        const pxX = tx * tilePx;
        const pxY = ty * tilePx;
        const behavior = getTileRenderBehavior(t);

        if (!behavior.isFullOpaqueTile) {
          const floorVar = (tx * 7 + ty * 13) & 3;
          let floorSprite = getTileSprite(baseFloor, floorVar);
          if (baseFloor === TileType.DIRT_FLOOR || baseFloor === TileType.STONE_FLOOR) {
            const { same, checked } = getFloorNeighborInfo(
              chunkCache,
              chunkSize,
              ntx,
              nty,
              baseFloor
            );
            if (same === 15) {
              // 床の内部：境界装飾を付けず既存テクスチャを維持（格子模様を防ぐ）
              floorSprite = getTileSprite(baseFloor, floorVar);
            } else {
              // 床の外周：同種ではない（確定済み）方向にのみ境界装飾を付ける。
              // 読込済みでない隣は boundary に含めず、チャンク境界での点滅を防ぐ。
              const boundary = checked & ~same;
              floorSprite = getAutoTileSprite(baseFloor, floorVar, boundary);
            }
          }
          ctx.drawImage(floorSprite, pxX, pxY, tilePx, tilePx);
        }

        if (behavior.layer === RenderLayer.GROUND) {
          const isAnimatedGround =
            t === TileType.WATER || t === TileType.LAVA || t === TileType.FLOOR_FIRE;
          const variant = isAnimatedGround ? animFrame % 4 : (tx * 7 + ty * 13) & 3;
          ctx.drawImage(getTileSprite(t, variant), pxX, pxY, tilePx, tilePx);
          drawMiningDamageCracks(ctx, snapshot, tx, ty, pxX, pxY);
        } else if (behavior.kind === SortableRenderKind.WALL) {
          const baseItem = this.allocSortItem();
          baseItem.kind = SortableRenderKind.WALL_BASE;
          baseItem.sortY = computeWallBaseSortY(ty);
          baseItem.subLayer = behavior.subLayer;
          baseItem.sortX = tx + 0.5;
          baseItem.tieOrder = 0;
          baseItem.tieId = '';
          baseItem.tx = tx;
          baseItem.ty = ty;
          baseItem.tile = t;
          baseItem.numericArg = 0;
          baseItem.flagArg = false;
          baseItem.refIndex = -1;
          baseItem.extraX = 0;
          baseItem.extraY = 0;

          const overhangItem = this.allocSortItem();
          overhangItem.kind = SortableRenderKind.WALL_OVERHANG;
          overhangItem.sortY = computeWallOverhangSortY(ty);
          overhangItem.subLayer = behavior.subLayer;
          overhangItem.sortX = tx + 0.5;
          overhangItem.tieOrder = 0;
          overhangItem.tieId = '';
          overhangItem.tx = tx;
          overhangItem.ty = ty;
          overhangItem.tile = t;
          overhangItem.numericArg = 0;
          overhangItem.flagArg = false;
          overhangItem.refIndex = -1;
          overhangItem.extraX = 0;
          overhangItem.extraY = 0;
        } else {
          const item = this.allocSortItem();
          item.kind = behavior.kind!;
          item.sortY = ty + behavior.sortYOffset;
          item.subLayer = behavior.subLayer;
          item.sortX = tx + 0.5;
          item.tieOrder = 0;
          item.tieId = '';
          item.tx = tx;
          item.ty = ty;
          item.tile = t;
          item.numericArg = 0;
          item.flagArg = false;
          item.refIndex = -1;
          item.extraX = 0;
          item.extraY = 0;
        }

        if (debugChest && tx === debugChest.tx && ty === debugChest.ty) {
          const item = this.allocSortItem();
          item.kind = SortableRenderKind.DEBUG_CHEST;
          item.sortY = ty + 0.92;
          item.subLayer = SortableSubLayer.DEBUG_CHEST;
          item.sortX = tx + 0.5;
          item.tieOrder = 0;
          item.tieId = 'debug-chest';
          item.tx = tx;
          item.ty = ty;
          item.tile = TileType.CHEST;
          item.numericArg = 0;
          item.flagArg = false;
          item.refIndex = -1;
          item.extraX = 0;
          item.extraY = 0;
        }

        if (hasSkylights && world.skylights.has(`${tx},${ty}`)) {
          ctx.fillStyle = 'rgba(186, 230, 253, 0.2)';
          ctx.fillRect(pxX + 2, pxY + 2, tilePx - 4, tilePx - 4);
          ctx.strokeStyle = 'rgba(224, 242, 254, 0.5)';
          ctx.lineWidth = 1;
          ctx.strokeRect(pxX + 2.5, pxY + 2.5, tilePx - 5, tilePx - 5);
        }

        // 2.5D drop shadow cast southward onto floors from wall tiles above
        if (!TILE_SPECS[t]?.isWall && cachedAboveChunk) {
          const above = cachedAboveChunk.tiles[aboveChunkRowOffset + lx] as TileType;
          if (TILE_SPECS[above]?.isWall) {
            ctx.fillStyle = 'rgba(8, 6, 12, 0.36)';
            ctx.fillRect(pxX, pxY, tilePx, 7);
          }
        }

        if (hasCrops) {
          const cropKey = `${tx},${ty}`;
          if (world.crops[cropKey]) {
            const item = this.allocSortItem();
            item.kind = SortableRenderKind.CROP;
            item.sortY = computeCropSortY(ty);
            item.subLayer = SortableSubLayer.CROP;
            item.sortX = tx + 0.5;
            item.tieOrder = 0;
            item.tieId = cropKey;
            item.tx = tx;
            item.ty = ty;
            item.tile = t;
            item.numericArg = 0;
            item.flagArg = false;
            item.refIndex = -1;
            item.extraX = 0;
            item.extraY = 0;
          }
        }
      }
    }

    // Pass 1B: Ground Action Preview & Boss Ground Telegraphs / Shadows
    const hoverTx = Math.floor(snapshot.mouseWorldX);
    const hoverTy = Math.floor(snapshot.mouseWorldY);
    const hoverDist = Math.hypot(hoverTx + 0.5 - player.x, hoverTy + 0.5 - player.y);
    const heldSlot = player.heldSlot;
    const heldDef = heldSlot ? ITEMS[heldSlot.itemId] : null;

    if (hoverDist <= 3.2 && chunkCache.isExplored(hoverTx, hoverTy)) {
      const isPlaceOrTool =
        heldDef?.placesTile !== undefined ||
        heldDef?.isHoe ||
        heldDef?.isShovel ||
        heldDef?.isRoofingGadget ||
        heldDef?.plantsCrop ||
        heldDef?.miningPower;
      if (isPlaceOrTool) {
        ctx.strokeStyle =
          heldDef?.placesTile !== undefined || heldDef?.isRoofingGadget
            ? 'rgba(56, 189, 248, 0.85)'
            : 'rgba(250, 204, 21, 0.65)';
        ctx.lineWidth = 2;
        ctx.strokeRect(hoverTx * tilePx + 1, hoverTy * tilePx + 1, tilePx - 2, tilePx - 2);
      }
    }

    // Enqueue Depth-Sorted Entities while drawing boss ground shadows & telegraphs in Pass 1B
    for (let i = 0; i < entities.placedBombs.length; i++) {
      const b = entities.placedBombs[i];
      const item = this.allocSortItem();
      item.kind = SortableRenderKind.BOMB;
      item.sortY = computeBombSortY(b.y);
      item.subLayer = SortableSubLayer.BOMB;
      item.sortX = b.x;
      item.tieOrder = 0;
      item.tieId = b.id;
      item.tx = 0;
      item.ty = 0;
      item.tile = TileType.DIRT_FLOOR;
      item.numericArg = 0;
      item.flagArg = false;
      item.refIndex = i;
      item.extraX = 0;
      item.extraY = 0;
    }

    for (let i = 0; i < entities.drops.length; i++) {
      const d = entities.drops[i];
      const item = this.allocSortItem();
      item.kind = SortableRenderKind.DROP;
      item.sortY = computeDropSortY(d.y);
      item.subLayer = SortableSubLayer.DROP;
      item.sortX = d.x;
      item.tieOrder = 0;
      item.tieId = d.id;
      item.tx = 0;
      item.ty = 0;
      item.tile = TileType.DIRT_FLOOR;
      item.numericArg = 0;
      item.flagArg = false;
      item.refIndex = i;
      item.extraX = 0;
      item.extraY = 0;
    }

    for (let enemyIdx = 0; enemyIdx < entities.enemies.length; enemyIdx++) {
      const e = entities.enemies[enemyIdx];
      const etx = Math.floor(e.x);
      const ety = Math.floor(e.y);
      const margin = e.type === EnemyType.BOSS_GHORM ? 22 : 2;
      if (
        etx < startTx - margin ||
        etx > endTx + margin ||
        ety < startTy - margin ||
        ety > endTy + margin
      ) {
        continue;
      }

      const headExplored = chunkCache.isExplored(etx, ety);
      if (e.type === EnemyType.BOSS_GHORM) {
        const segExplored =
          headExplored ||
          Boolean(
            e.segmentHistory?.some((seg) => {
              const stx = Math.floor(seg.x);
              const sty = Math.floor(seg.y);
              return chunkCache.isExplored(stx, sty);
            })
          );
        if (!segExplored) continue;

        const segs = e.segmentHistory ?? [];
        for (let i = segs.length - 1; i >= 0; i--) {
          const seg = segs[i];
          const prev = i === 0 ? { x: e.x, y: e.y } : segs[i - 1];
          const stx = Math.floor(seg.x);
          const sty = Math.floor(seg.y);
          if (
            stx < startTx - 3 ||
            stx > endTx + 3 ||
            sty < startTy - 3 ||
            sty > endTy + 3
          ) {
            continue;
          }
          const isTail = i === segs.length - 1;
          const segOrder = Math.min(98, segs.length - 1 - i);
          const item = this.allocSortItem();
          item.kind = SortableRenderKind.GHORM_SEGMENT;
          item.sortY = computeGhormSegmentSortY(seg.y, isTail ? 'TAIL' : 'BODY');
          item.subLayer = SortableSubLayer.GHORM_SEGMENT + segOrder;
          item.sortX = seg.x;
          item.tieOrder = segs.length - 1 - i;
          item.tieId = e.id;
          item.tx = 0;
          item.ty = 0;
          item.tile = TileType.DIRT_FLOOR;
          item.numericArg = i;
          item.flagArg = isTail;
          item.refIndex = enemyIdx;
          item.extraX = prev.x;
          item.extraY = prev.y;
        }

        const headItem = this.allocSortItem();
        headItem.kind = SortableRenderKind.GHORM_SEGMENT;
        headItem.sortY = computeGhormSegmentSortY(e.y, 'HEAD');
        headItem.subLayer = SortableSubLayer.GHORM_SEGMENT + 99;
        headItem.sortX = e.x;
        headItem.tieOrder = segs.length;
        headItem.tieId = e.id;
        headItem.tx = 0;
        headItem.ty = 0;
        headItem.tile = TileType.DIRT_FLOOR;
        headItem.numericArg = -1;
        headItem.flagArg = false;
        headItem.refIndex = enemyIdx;
        headItem.extraX = 0;
        headItem.extraY = 0;
        continue;
      }

      if (!headExplored) continue;

      if (e.isBoss) {
        const sizePx =
          e.type === EnemyType.BOSS_GLURCH
            ? tilePx * (e.enraged ? 2.8 : 2.5)
            : tilePx * 2.3;

        if (e.aiState === 'LEAP' && e.targetX !== undefined && e.targetY !== undefined) {
          ctx.strokeStyle = 'rgba(239, 68, 68, 0.78)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(e.targetX * tilePx, e.targetY * tilePx, 2.2 * tilePx, 0, Math.PI * 2);
          ctx.stroke();
        }
        if (e.type === EnemyType.BOSS_GLURCH && (e.landFlashTimer ?? 0) > 0) {
          const lRatio = 1 - (e.landFlashTimer ?? 0) / 0.24;
          ctx.strokeStyle = `rgba(251, 146, 60, ${(1 - lRatio) * 0.85})`;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(e.x * tilePx, e.y * tilePx, (0.9 + lRatio * 1.55) * tilePx, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        ctx.beginPath();
        const shadowScale = Math.max(0.45, 1 - (e.jumpZ ?? 0) * 0.18);
        ctx.ellipse(
          e.x * tilePx,
          e.y * tilePx + sizePx * 0.36,
          sizePx * 0.38 * shadowScale,
          sizePx * 0.16 * shadowScale,
          0,
          0,
          Math.PI * 2
        );
        ctx.fill();

        if (e.type === EnemyType.BOSS_GLURCH && e.enraged) {
          ctx.strokeStyle = 'rgba(249, 115, 22, 0.7)';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.arc(
            e.x * tilePx,
            e.y * tilePx,
            sizePx * 0.56 + Math.sin(snapshot.elapsedTime * 14) * 3,
            0,
            Math.PI * 2
          );
          ctx.stroke();
        } else if (e.type === EnemyType.BOSS_MALUGAZ && e.phase === 2) {
          ctx.strokeStyle = 'rgba(239, 68, 68, 0.75)';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.arc(
            e.x * tilePx,
            e.y * tilePx,
            sizePx * 0.54 + Math.sin(snapshot.elapsedTime * 16) * 3,
            0,
            Math.PI * 2
          );
          ctx.stroke();
        }

        if (e.aiState === 'WINDUP') {
          ctx.strokeStyle =
            e.type === EnemyType.BOSS_GLURCH
              ? 'rgba(251, 146, 60, 0.85)'
              : e.type === EnemyType.BOSS_MALUGAZ
                ? 'rgba(249, 115, 22, 0.85)'
                : 'rgba(56, 189, 248, 0.85)';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(
            e.x * tilePx,
            e.y * tilePx,
            sizePx * 0.58 + Math.sin(snapshot.elapsedTime * 22) * 4,
            0,
            Math.PI * 2
          );
          ctx.stroke();
        }
      }

      const item = this.allocSortItem();
      item.kind = SortableRenderKind.ENEMY;
      item.sortY = computeEnemySortY(e.type, e.y, Boolean(e.enraged));
      item.subLayer = SortableSubLayer.ENEMY;
      item.sortX = e.x;
      item.tieOrder = 0;
      item.tieId = e.id;
      item.tx = 0;
      item.ty = 0;
      item.tile = TileType.DIRT_FLOOR;
      item.numericArg = 0;
      item.flagArg = false;
      item.refIndex = enemyIdx;
      item.extraX = 0;
      item.extraY = 0;
    }

    const bearded = entities.beardedMerchant;
    const mtx = Math.floor(bearded.x);
    const mty = Math.floor(bearded.y);
    if (
      mtx >= startTx - 2 &&
      mtx <= endTx + 2 &&
      mty >= startTy - 2 &&
      mty <= endTy + 2 &&
      chunkCache.isExplored(mtx, mty)
    ) {
      const item = this.allocSortItem();
      item.kind = SortableRenderKind.MERCHANT;
      item.sortY = computeMerchantSortY(bearded.y);
      item.subLayer = SortableSubLayer.MERCHANT;
      item.sortX = bearded.x;
      item.tieOrder = 0;
      item.tieId = 'merchant:bearded';
      item.tx = 0;
      item.ty = 0;
      item.tile = TileType.DIRT_FLOOR;
      item.numericArg = 0;
      item.flagArg = false;
      item.refIndex = 0;
      item.extraX = 0;
      item.extraY = 0;
    }

    if (entities.cloakedMerchant) {
      const cloaked = entities.cloakedMerchant;
      const ctxTileX = Math.floor(cloaked.x);
      const ctxTileY = Math.floor(cloaked.y);
      if (
        ctxTileX >= startTx - 2 &&
        ctxTileX <= endTx + 2 &&
        ctxTileY >= startTy - 2 &&
        ctxTileY <= endTy + 2 &&
        chunkCache.isExplored(ctxTileX, ctxTileY)
      ) {
        const item = this.allocSortItem();
        item.kind = SortableRenderKind.MERCHANT;
        item.sortY = computeMerchantSortY(cloaked.y);
        item.subLayer = SortableSubLayer.MERCHANT;
        item.sortX = cloaked.x;
        item.tieOrder = 1;
        item.tieId = 'merchant:cloaked';
        item.tx = 0;
        item.ty = 0;
        item.tile = TileType.DIRT_FLOOR;
        item.numericArg = 1;
        item.flagArg = false;
        item.refIndex = 1;
        item.extraX = 0;
        item.extraY = 0;
      }
    }

    // Player item
    {
      const item = this.allocSortItem();
      item.kind = SortableRenderKind.PLAYER;
      item.sortY = computePlayerSortY(player.y);
      item.subLayer = SortableSubLayer.PLAYER;
      item.sortX = player.x;
      item.tieOrder = 0;
      item.tieId = 'player';
      item.tx = 0;
      item.ty = 0;
      item.tile = TileType.DIRT_FLOOR;
      item.numericArg = 0;
      item.flagArg = false;
      item.refIndex = -1;
      item.extraX = 0;
      item.extraY = 0;
    }

    // Projectiles
    for (let i = 0; i < entities.projectiles.length; i++) {
      const p = entities.projectiles[i];
      const item = this.allocSortItem();
      item.kind = SortableRenderKind.PROJECTILE;
      item.sortY = computeProjectileSortY(p.y);
      item.subLayer = SortableSubLayer.PROJECTILE;
      item.sortX = p.x;
      item.tieOrder = 0;
      item.tieId = p.id;
      item.tx = 0;
      item.ty = 0;
      item.tile = TileType.DIRT_FLOOR;
      item.numericArg = 0;
      item.flagArg = false;
      item.refIndex = i;
      item.extraX = 0;
      item.extraY = 0;
    }

    // Pass 2: Deterministic Y-Sort & Render
    this.activeSortItems.sort(compareSortableRenderItems);
    const mobFrame = Math.floor(snapshot.elapsedTime * 3.5);

    for (let i = 0; i < this.activeSortItems.length; i++) {
      const item = this.activeSortItems[i];
      switch (item.kind) {
        case SortableRenderKind.WALL_BASE: {
          const tx = item.tx;
          const ty = item.ty;
          const t = item.tile;
          const pxX = tx * tilePx;
          const pxY = ty * tilePx;
          const variant = (tx * 7 + ty * 13) & 3;
          ctx.drawImage(getTileSprite(t, variant), 0, 9, 16, 7, pxX, pxY + 18, tilePx, 14);
          break;
        }

        case SortableRenderKind.WALL_OVERHANG: {
          const tx = item.tx;
          const ty = item.ty;
          const t = item.tile;
          const pxX = tx * tilePx;
          const pxY = ty * tilePx;
          const variant = (tx * 7 + ty * 13) & 3;
          ctx.drawImage(getTileSprite(t, variant), 0, 0, 16, 9, pxX, pxY, tilePx, 18);

          if (isOreTile(t)) {
            const pulse = Math.sin(snapshot.elapsedTime * 4 + tx * 2.1 + ty * 1.7);
            if (pulse > 0.65) {
              ctx.fillStyle = '#ffffff';
              ctx.fillRect(pxX + 16, pxY + 16, 6, 6);
              ctx.fillRect(pxX + 40, pxY + 28, 4, 4);
            }
          }

          drawMiningDamageCracks(ctx, snapshot, tx, ty, pxX, pxY);
          break;
        }

        case SortableRenderKind.STRUCTURE:
        case SortableRenderKind.TILE_PROP: {
          const tx = item.tx;
          const ty = item.ty;
          const t = item.tile;
          const pxX = tx * tilePx;
          const pxY = ty * tilePx;
          const fSt = getFurnaceStationForTile(t);
          if (fSt) {
            const fState = world.furnaceVisualStates.get(`${tx},${ty}`) ?? 'EMPTY';
            const variant =
              fState === 'SMELTING'
                ? 1 + (Math.floor(snapshot.furnaceVisualTime * 8.5 + tx * 1.7 + ty * 2.3) % 4)
                : fState === 'COMPLETED'
                  ? 5
                  : 0;
            ctx.drawImage(getTileSprite(t, variant), pxX, pxY, tilePx, tilePx);
          } else if (t === TileType.COOKING_POT) {
            const potState = world.cookingPotVisualStates.get(`${tx},${ty}`) ?? 'EMPTY';
            const variant =
              potState === 'COOKING'
                ? 1 + (Math.floor(snapshot.furnaceVisualTime * 7.5 + tx * 1.7 + ty * 2.3) % 4)
                : potState === 'COMPLETED'
                  ? 5
                  : 0;
            ctx.drawImage(getTileSprite(t, variant), pxX, pxY, tilePx, tilePx);
          } else {
            const isAnimatedTile =
              t === TileType.TORCH || t === TileType.DECORATIVE_TORCH;
            const variant = isAnimatedTile
              ? animFrame % 4
              : (tx * 7 + ty * 13) & 3;
            ctx.drawImage(getTileSprite(t, variant), pxX, pxY, tilePx, tilePx);
          }

          if (t === TileType.TABLE_SAW) {
            const powered = snapshot.isTilePowered(tx, ty);
            ctx.fillStyle = powered ? '#22d3ee' : '#ef4444';
            ctx.fillRect(pxX + tilePx - 7, pxY + 3, 4, 4);
          }

          if (isOreTile(t)) {
            const pulse = Math.sin(snapshot.elapsedTime * 4 + tx * 2.1 + ty * 1.7);
            if (pulse > 0.65) {
              ctx.fillStyle = '#ffffff';
              ctx.fillRect(pxX + 8, pxY + 8, 3, 3);
              ctx.fillRect(pxX + 20, pxY + 14, 2, 2);
            }
          }

          drawMiningDamageCracks(ctx, snapshot, tx, ty, pxX, pxY);
          break;
        }

        case SortableRenderKind.STATUE: {
          const tx = item.tx;
          const ty = item.ty;
          const t = item.tile;
          if (
            t !== TileType.GLURCH_STATUE &&
            t !== TileType.GHORM_STATUE &&
            t !== TileType.MALUGAZ_STATUE
          ) {
            break;
          }
          const pxX = tx * tilePx;
          const pxY = ty * tilePx;
          const active =
            t === TileType.GLURCH_STATUE
              ? Boolean(world.activatedStatues?.glurch)
              : t === TileType.GHORM_STATUE
                ? Boolean(world.activatedStatues?.ghorm)
                : Boolean(world.activatedStatues?.malugaz);
          ctx.drawImage(
            getBossStatueSprite(t, active, animFrame),
            pxX - 4,
            pxY - 6,
            40,
            40
          );
          drawMiningDamageCracks(ctx, snapshot, tx, ty, pxX, pxY);
          break;
        }

        case SortableRenderKind.SHRINE: {
          const pxX = item.tx * tilePx;
          const pxY = item.ty * tilePx;
          if (world.coreAwakened) {
            const pulse = 26 + Math.sin(snapshot.elapsedTime * 4) * 4;
            ctx.save();
            ctx.strokeStyle = 'rgba(103, 232, 249, 0.55)';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(pxX + 16, pxY + 12, pulse, 0, Math.PI * 2);
            ctx.stroke();
            ctx.strokeStyle = 'rgba(56, 189, 248, 0.32)';
            ctx.beginPath();
            ctx.arc(pxX + 16, pxY + 12, pulse + 8, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
          }
          const shrine = getCoreShrineSprite(animFrame);
          ctx.drawImage(shrine, pxX - 10, pxY - 14, 52, 52);
          break;
        }

        case SortableRenderKind.DEBUG_CHEST: {
          const pxX = item.tx * tilePx;
          const pxY = item.ty * tilePx;
          ctx.drawImage(getTileSprite(TileType.CHEST, 0), pxX, pxY, tilePx, tilePx);
          ctx.save();
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
          ctx.lineWidth = 1.5;
          ctx.strokeRect(pxX + 2.5, pxY + 2.5, tilePx - 5, tilePx - 5);
          ctx.fillStyle = '#0c4a6e';
          ctx.fillRect(pxX + 2, pxY + 1, 16, 8);
          ctx.fillStyle = '#7dd3fc';
          ctx.font = 'bold 7px monospace';
          ctx.fillText('DEV', pxX + 3, pxY + 7);
          ctx.restore();
          break;
        }

        case SortableRenderKind.CROP: {
          const crop = world.crops[item.tieId];
          if (!crop) break;
          const pxX = item.tx * tilePx;
          const pxY = item.ty * tilePx;
          const sway =
            crop.stage === 2
              ? Math.sin(snapshot.elapsedTime * 2.4 + item.tx * 0.7) * 0.9
              : 0;
          ctx.drawImage(getCropSprite(crop.type, crop.stage), pxX + sway, pxY, tilePx, tilePx);
          if (crop.stage === 2 && Math.sin(snapshot.elapsedTime * 5 + item.tx) > 0.3) {
            ctx.fillStyle =
              crop.type === CropType.GLOW_TULIP || crop.type === CropType.LUNACORN
                ? '#a5f3fc'
                : crop.type === CropType.BOMB_PEPPER || crop.type === CropType.CARROCK
                  ? '#fdba74'
                  : crop.type === CropType.PUFFUNGI
                    ? '#d8b4fe'
                    : crop.type === CropType.PINEGRAPPLE || crop.type === CropType.SUNRICE
                      ? '#fde047'
                      : '#fca5a5';
            ctx.fillRect(pxX + 14, pxY + 4, 3, 3);
          }
          break;
        }

        case SortableRenderKind.BOMB: {
          const b = entities.placedBombs[item.refIndex];
          const icon = getItemIconCanvas(b.miningPower >= 3 ? 'bomb' : 'crude_bomb');
          const flash = Math.sin((1 - b.fuse / b.maxFuse) * Math.PI * 16) > 0;
          const scalePulse = flash ? 1.16 : 1.0;
          const sz = Math.round(22 * scalePulse);
          ctx.fillStyle = flash ? 'rgba(239, 68, 68, 0.35)' : 'rgba(0,0,0,0.4)';
          ctx.beginPath();
          ctx.arc(b.x * tilePx, b.y * tilePx + 4, 10, 0, Math.PI * 2);
          ctx.fill();
          ctx.drawImage(icon, b.x * tilePx - sz / 2, b.y * tilePx - sz / 2, sz, sz);
          break;
        }

        case SortableRenderKind.DROP: {
          const d = entities.drops[item.refIndex];
          const bob = Math.sin(d.bobPhase) * 3;
          const icon = d.dishData ? getCookedDishIconCanvas(d.dishData) : getItemIconCanvas(d.itemId);
          ctx.fillStyle = 'rgba(0,0,0,0.4)';
          ctx.fillRect(d.x * tilePx - 7, d.y * tilePx + 5, 14, 4);
          ctx.drawImage(icon, d.x * tilePx - 9, d.y * tilePx - 11 + bob, 18, 18);
          break;
        }

        case SortableRenderKind.GHORM_SEGMENT: {
          const e = entities.enemies[item.refIndex];
          if (item.numericArg === -1) {
            const headSize = tilePx * 2.8;
            const headSpr = getGhormSegmentSprite('HEAD', Boolean(e.enraged), mobFrame);
            ctx.save();
            if (e.hitFlash > 0) ctx.filter = 'brightness(2.2)';
            ctx.translate(e.x * tilePx, e.y * tilePx);
            ctx.rotate(e.headingAngle ?? 0);
            ctx.drawImage(headSpr, -headSize / 2, -headSize / 2, headSize, headSize);
            ctx.restore();
          } else {
            const seg = e.segmentHistory![item.numericArg];
            const segSize = tilePx * 2.3;
            const ang = Math.atan2(item.extraY - seg.y, item.extraX - seg.x);
            const segSpr = getGhormSegmentSprite(
              item.flagArg ? 'TAIL' : 'BODY',
              Boolean(e.enraged),
              mobFrame
            );
            ctx.save();
            if (e.hitFlash > 0) ctx.filter = 'brightness(2.2)';
            ctx.translate(seg.x * tilePx, seg.y * tilePx);
            ctx.rotate(ang);
            ctx.drawImage(segSpr, -segSize / 2, -segSize / 2, segSize, segSize);
            ctx.restore();
          }
          break;
        }

        case SortableRenderKind.ENEMY: {
          const e = entities.enemies[item.refIndex];
          const sizePx =
            e.type === EnemyType.BOSS_GLURCH
              ? tilePx * (e.enraged ? 2.8 : 2.5)
              : e.type === EnemyType.BOSS_MALUGAZ
                ? tilePx * 2.3
                : 36;
          const jumpOffsetPx = (e.jumpZ ?? 0) * tilePx;
          const spr =
            e.type === EnemyType.BOSS_MALUGAZ
              ? getMalugazSprite(e.phase ?? 1, mobFrame)
              : getEnemySprite(e.type, mobFrame);

          ctx.save();
          if (e.type === EnemyType.BOSS_GLURCH) {
            const preJumpFlash =
              e.aiState === 'WINDUP' &&
              ((e.stateTimer ?? 1) < 0.25 || Math.floor(snapshot.elapsedTime * 18) % 2 === 0);
            if (e.hitFlash > 0 || preJumpFlash) {
              ctx.filter = preJumpFlash ? 'brightness(2.5)' : 'brightness(2.2)';
            }
            let scaleX = 1;
            let scaleY = 1;
            if (e.aiState === 'WINDUP') {
              scaleX = 1.18;
              scaleY = 0.8;
            } else if (e.aiState === 'LEAP') {
              scaleX = 0.84;
              scaleY = 1.2;
            } else if ((e.landFlashTimer ?? 0) > 0) {
              scaleX = 1.24;
              scaleY = 0.78;
            } else {
              const wobble = Math.sin(snapshot.elapsedTime * 4) * 0.04;
              scaleX = 1 + wobble;
              scaleY = 1 - wobble;
            }
            const dirSign = Math.cos(e.headingAngle ?? 0) < 0 ? -1 : 1;
            ctx.translate(e.x * tilePx, e.y * tilePx + sizePx * 0.38 - jumpOffsetPx);
            ctx.scale(dirSign * scaleX, scaleY);
            ctx.drawImage(spr, -sizePx / 2, -sizePx * 0.88, sizePx, sizePx);
          } else {
            if (e.hitFlash > 0) {
              ctx.filter = 'brightness(2.2)';
            }
            ctx.drawImage(
              spr,
              e.x * tilePx - sizePx / 2,
              e.y * tilePx - sizePx / 2 - jumpOffsetPx,
              sizePx,
              sizePx
            );
          }
          ctx.restore();

          if (!e.isBoss && e.hp < e.maxHp) {
            const bw = 26;
            const bx = e.x * tilePx - bw / 2;
            const by = e.y * tilePx - sizePx / 2 - 6 - jumpOffsetPx;
            ctx.fillStyle = 'rgba(0,0,0,0.75)';
            ctx.fillRect(bx - 1, by - 1, bw + 2, 5);
            ctx.fillStyle = '#ef4444';
            ctx.fillRect(bx, by, bw * Math.max(0, e.hp / e.maxHp), 3);
          }
          break;
        }

        case SortableRenderKind.MERCHANT: {
          if (item.numericArg === 0) {
            const mSpr = getMerchantSprite(mobFrame);
            const mBob = Math.sin(snapshot.elapsedTime * 2.2) * 0.8;
            const mxPx = bearded.x * tilePx;
            const myPx = bearded.y * tilePx;
            ctx.drawImage(mSpr, mxPx - 18, myPx - 20 + mBob, 36, 36);
            if (Math.hypot(player.x - bearded.x, player.y - bearded.y) <= 7.5) {
              ctx.font = 'bold 10px "JetBrains Mono", monospace';
              ctx.textAlign = 'center';
              ctx.fillStyle = 'rgba(0,0,0,0.75)';
              ctx.fillText('ヒゲ商人 [E]', mxPx + 1, myPx - 23);
              ctx.fillStyle = '#fef08a';
              ctx.fillText('ヒゲ商人 [E]', mxPx, myPx - 24);
            }
          } else if (entities.cloakedMerchant) {
            const cloaked = entities.cloakedMerchant;
            const cSpr = getCloakedMerchantSprite(mobFrame);
            const cBob = Math.sin(snapshot.elapsedTime * 2.0 + 1.2) * 0.8;
            const cxPx = cloaked.x * tilePx;
            const cyPx = cloaked.y * tilePx;
            ctx.drawImage(cSpr, cxPx - 18, cyPx - 20 + cBob, 36, 36);
            if (Math.hypot(player.x - cloaked.x, player.y - cloaked.y) <= 7.5) {
              ctx.font = 'bold 10px "JetBrains Mono", monospace';
              ctx.textAlign = 'center';
              ctx.fillStyle = 'rgba(0,0,0,0.75)';
              ctx.fillText('覆面の商人 [E]', cxPx + 1, cyPx - 23);
              ctx.fillStyle = '#bae6fd';
              ctx.fillText('覆面の商人 [E]', cxPx, cyPx - 24);
            }
          }
          break;
        }

        case SortableRenderKind.PLAYER: {
          ctx.save();
          if (player.invulnTimer > 0 && Math.floor(snapshot.elapsedTime * 16) % 2 === 0) {
            ctx.globalAlpha = 0.5;
          }
          const idleBob = player.walkPhase === 0 ? Math.sin(snapshot.elapsedTime * 3.2) * 1.1 : 0;
          const pxCenter = player.x * tilePx;
          const pyCenter = player.y * tilePx;
          const pSpr = getPlayerSprite(player.facingX, player.facingY, player.walkPhase);
          ctx.drawImage(pSpr, pxCenter - 18, pyCenter - 20 + idleBob, 36, 36);

          if ((player.guardTimer ?? 0) > 0) {
            ctx.strokeStyle = 'rgba(56, 189, 248, 0.8)';
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.arc(pxCenter, pyCenter, 20, 0, Math.PI * 2);
            ctx.stroke();
          }

          if (heldSlot) {
            const icon = heldSlot.dishData
              ? getCookedDishIconCanvas(heldSlot.dishData)
              : getItemIconCanvas(heldSlot.itemId);
            const aimAng = Math.atan2(player.facingY, player.facingX);
            const isSwinging = player.swingTimer > 0;
            const swingProg = isSwinging ? 1 - player.swingTimer / 0.16 : 0;
            const itemAngle = isSwinging
              ? player.swingAngle - 0.9 + swingProg * 1.8
              : aimAng;
            ctx.save();
            ctx.translate(
              pxCenter + Math.cos(itemAngle) * 10,
              pyCenter + Math.sin(itemAngle) * 10 + idleBob
            );
            ctx.rotate(itemAngle + Math.PI * 0.25);
            ctx.drawImage(icon, -8, -8, 16, 16);
            ctx.restore();
          }

          if (player.swingTimer > 0) {
            const progress = 1 - player.swingTimer / 0.16;
            ctx.strokeStyle = 'rgba(248, 250, 252, 0.85)';
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.arc(
              pxCenter,
              pyCenter,
              24,
              player.swingAngle - 0.8 + progress * 0.3,
              player.swingAngle + 0.8 + progress * 0.3
            );
            ctx.stroke();
          }
          ctx.restore();
          break;
        }

        case SortableRenderKind.PROJECTILE: {
          const p = entities.projectiles[item.refIndex];
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x * tilePx, p.y * tilePx, p.radius * tilePx, 0, Math.PI * 2);
          ctx.fill();
          break;
        }
      }
    }

    // Pass 3: Fixed Post-Depth Effects (Particles, Lightmap, Bloom, Chimney Smoke, Fog of War, Floating Texts)
    for (const pt of entities.particles) {
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.fillStyle = pt.color;
      ctx.fillRect(pt.x * tilePx - pt.size / 2, pt.y * tilePx - pt.size / 2, pt.size, pt.size);
    }
    ctx.globalAlpha = 1;

    // Smooth Offscreen Colored Lightmap + Unexplored Fog + Additive Bloom
    const scale = 0.25;
    const lw = Math.max(1, Math.ceil(width * scale));
    const lh = Math.max(1, Math.ceil(height * scale));
    if (!this.lightCanvas) {
      this.lightCanvas = document.createElement('canvas');
      this.lightCtx = this.lightCanvas.getContext('2d');
    }
    if (this.lightCanvas.width !== lw || this.lightCanvas.height !== lh) {
      this.lightCanvas.width = lw;
      this.lightCanvas.height = lh;
    }

    const lCtx = this.lightCtx;
    if (lCtx) {
      lCtx.globalCompositeOperation = 'source-over';
      lCtx.fillStyle = 'rgb(20, 22, 38)';
      lCtx.fillRect(0, 0, lw, lh);

      lCtx.globalCompositeOperation = 'lighter';
      for (let k = 0; k < lightSources.length; k++) {
        const ls = lightSources[k];
        const sx = (ls.x * tilePx + worldOffsetX) * zoom * scale;
        const sy = (ls.y * tilePx + worldOffsetY) * zoom * scale;
        const sr = ls.r * tilePx * zoom * scale;
        const midColor =
          ls.midColor ??
          ls.color.replace(/,\s*([\d.]+)\)$/, (_m, aStr) => {
            const a = parseFloat(aStr);
            return `, ${(Number.isFinite(a) ? a * 0.45 : 0.45).toFixed(2)})`;
          });
        const grad = lCtx.createRadialGradient(sx, sy, sr * 0.08, sx, sy, sr);
        grad.addColorStop(0, ls.color);
        grad.addColorStop(0.5, midColor);
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        lCtx.fillStyle = grad;
        lCtx.beginPath();
        lCtx.arc(sx, sy, sr, 0, Math.PI * 2);
        lCtx.fill();
      }

      ctx.restore();
      ctx.save();
      ctx.globalCompositeOperation = 'multiply';
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(this.lightCanvas, 0, 0, width, height);
      ctx.restore();
      ctx.save();
      ctx.scale(zoom, zoom);
      ctx.translate(worldOffsetX, worldOffsetY);
    }

    // Additive subtle bloom halos
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let k = 1; k < lightSources.length; k++) {
      const ls = lightSources[k];
      if (ls.bloomColor === 'none') continue;
      const gx = ls.x * tilePx;
      const gy = ls.y * tilePx;
      const gr = ls.bloomRadius ?? Math.min(44, ls.r * 9);
      const bloom = ctx.createRadialGradient(gx, gy, 2, gx, gy, gr);
      bloom.addColorStop(0, ls.bloomColor ?? 'rgba(255, 210, 130, 0.16)');
      bloom.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = bloom;
      ctx.beginPath();
      ctx.arc(gx, gy, gr, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Soft pixel-art furnace chimney smoke above lighting multiply
    for (const pt of entities.furnaceSmokeParticles) {
      const lifeRatio = Math.max(0, pt.life / pt.maxLife);
      const px0 = Math.round((pt.x * tilePx - pt.size / 2) / 2) * 2;
      const py0 = Math.round((pt.y * tilePx - pt.size / 2) / 2) * 2;
      ctx.fillStyle = pt.color;
      ctx.globalAlpha = lifeRatio * 0.42;
      ctx.fillRect(px0 - 2, py0, pt.size + 4, pt.size);
      ctx.fillRect(px0, py0 - 2, pt.size, pt.size + 4);
      ctx.globalAlpha = lifeRatio * 0.62;
      ctx.fillRect(px0, py0, pt.size, pt.size);
    }
    ctx.globalAlpha = 1;

    // Unexplored / ungenerated solid black fog-of-war directly from ChunkWorld cache
    ctx.fillStyle = '#06070b';
    for (let ty = startTy; ty <= endTy; ty++) {
      const nty = ty + chunkCache.offsetY;
      const cy = Math.floor(nty / chunkSize);
      const chunkRowOffset = (nty - cy * chunkSize) * chunkSize;
      let cachedCx = Number.NaN;
      let cachedChunk: ReadonlyChunkData | null = null;
      for (let tx = startTx; tx <= endTx; tx++) {
        const ntx = tx + chunkCache.offsetX;
        const cx = Math.floor(ntx / chunkSize);
        if (cx !== cachedCx) {
          cachedCx = cx;
          cachedChunk = chunkCache.getChunk(cx, cy);
        }
        if (!cachedChunk || !cachedChunk.explored[chunkRowOffset + (ntx - cx * chunkSize)]) {
          ctx.fillRect(tx * tilePx, ty * tilePx, tilePx, tilePx);
        }
      }
    }

    // Floating Damage & Pickup Texts (rendered above darkness so always readable)
    ctx.font = 'bold 13px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    for (const ft of entities.floatingTexts) {
      ctx.globalAlpha = Math.max(0, ft.life / ft.maxLife);
      ctx.fillStyle = 'rgba(0,0,0,0.75)';
      ctx.fillText(ft.text, ft.x * tilePx + 1, ft.y * tilePx + 1);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x * tilePx, ft.y * tilePx);
    }
    ctx.globalAlpha = 1;

    ctx.restore();
  }
}
