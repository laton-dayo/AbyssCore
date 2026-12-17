import { Crosshair, MapPin as MapPinIcon, X, ZoomIn, ZoomOut } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { formatKeyCode, KeyBindings } from '../game/keybindings';
import { clampWorldMapCenter, worldMapScreenToWorldTile } from '../game/viewportCoords';

interface MapModalProps {
  playerX: number;
  playerY: number;
  worldWidth?: number;
  worldHeight?: number;
  worldMinX?: number;
  worldMinY?: number;
  worldMaxX?: number;
  worldMaxY?: number;
  dynamicWorldBounds?: boolean;
  scannedBosses?: {
    ghorm: boolean;
    malugaz: boolean;
  };
  keyBindings: KeyBindings;
  renderWorldMap: (canvas: HTMLCanvasElement, cx: number, cy: number, zoom: number) => void;
  onTogglePin: (tx: number, ty: number) => void;
  onClose: () => void;
}

export function MapModal({
  playerX,
  playerY,
  worldWidth = 640,
  worldHeight = 640,
  worldMinX,
  worldMinY,
  worldMaxX,
  worldMaxY,
  dynamicWorldBounds = true,
  scannedBosses,
  keyBindings,
  renderWorldMap,
  onTogglePin,
  onClose,
}: MapModalProps) {
  const effectiveMinX = worldMinX ?? -Math.floor(worldWidth / 2);
  const effectiveMinY = worldMinY ?? -Math.floor(worldHeight / 2);
  const effectiveMaxX = worldMaxX ?? effectiveMinX + worldWidth;
  const effectiveMaxY = worldMaxY ?? effectiveMinY + worldHeight;
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [centerX, setCenterX] = useState(playerX);
  const [centerY, setCenterY] = useState(playerY);
  const [zoom, setZoom] = useState(2.5);
  const [pinTick, setPinTick] = useState(0);

  const draggingRef = useRef<{ active: boolean; lastX: number; lastY: number }>({
    active: false,
    lastX: 0,
    lastY: 0,
  });

  useEffect(() => {
    const c = canvasRef.current;
    if (c) {
      renderWorldMap(c, centerX, centerY, zoom);
    }
  }, [centerX, centerY, zoom, pinTick, renderWorldMap]);

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setZoom((z) => {
      const next = e.deltaY < 0 ? z * 1.25 : z / 1.25;
      return Math.max(0.75, Math.min(18, next));
    });
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (e.button === 1) {
      e.preventDefault();
      e.stopPropagation();
      const rect = e.currentTarget.getBoundingClientRect();
      const scaleX = e.currentTarget.width / rect.width;
      const scaleY = e.currentTarget.height / rect.height;
      const sx = (e.clientX - rect.left) * scaleX;
      const sy = (e.clientY - rect.top) * scaleY;
      const { tx, ty } = worldMapScreenToWorldTile(
        sx,
        sy,
        centerX,
        centerY,
        e.currentTarget.width,
        e.currentTarget.height,
        zoom
      );
      onTogglePin(tx, ty);
      setPinTick((t) => t + 1);
      return;
    }

    if (e.button === 0) {
      draggingRef.current = { active: true, lastX: e.clientX, lastY: e.clientY };
    }
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!draggingRef.current.active) return;
    const dx = e.clientX - draggingRef.current.lastX;
    const dy = e.clientY - draggingRef.current.lastY;
    draggingRef.current.lastX = e.clientX;
    draggingRef.current.lastY = e.clientY;
    const bounds = dynamicWorldBounds
      ? null
      : {
          minX: effectiveMinX,
          maxX: effectiveMaxX,
          minY: effectiveMinY,
          maxY: effectiveMaxY,
        };
    setCenterX((cx) => clampWorldMapCenter(cx - dx / zoom, centerY, bounds).x);
    setCenterY((cy) => clampWorldMapCenter(centerX, cy - dy / zoom, bounds).y);
  };

  const handleMouseUp = () => {
    draggingRef.current.active = false;
  };

  return (
    <div className="fixed inset-0 z-40 bg-black/70 flex items-center justify-center p-4">
      <div className="w-full max-w-4xl ck-map-frame overflow-hidden flex flex-col">
        {/* Header Bar */}
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-[#0c4a6e] bg-[#081526]">
          <div className="flex items-center gap-3">
            <h2 className="font-pixel text-lg text-sky-200">地下世界マップ</h2>
            <span className="text-xs text-sky-300/80 font-mono-num">
              現在地 ({Math.floor(playerX)}, {Math.floor(playerY)})
            </span>
          </div>

          <button
            onClick={onClose}
            className="ck-panel-dark hover:brightness-110 flex items-center gap-1 px-3 py-1 text-[#fef3c7] text-xs font-bold cursor-pointer whitespace-nowrap shrink-0 transition-[filter]"
          >
            <X className="w-4 h-4" />
            <span>閉じる [{formatKeyCode(keyBindings.map)}]</span>
          </button>
        </div>

        {/* Map Canvas + Overlaid Bottom-Left Toolbar (Core Keeper map screen layout) */}
        <div className="relative bg-[#050b14] flex items-center justify-center p-1.5">
          <canvas
            ref={canvasRef}
            width={760}
            height={500}
            onWheel={handleWheel}
            onMouseDown={handleMouseDown}
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUp}
            onMouseLeave={handleMouseUp}
            onContextMenu={(e) => e.preventDefault()}
            className="w-full max-w-[760px] h-[480px] pixelated border border-[#0c4a6e] cursor-grab active:cursor-grabbing block"
          />

          {/* Bottom-Left Overlaid Map Toolbar */}
          <div className="absolute bottom-4 left-4 ck-tooltip px-2 py-1.5 flex items-center gap-1.5">
            <button
              onClick={() => setZoom((z) => Math.min(18, z * 1.25))}
              className="p-1.5 bg-[#122645] hover:bg-[#1e3a8a] border border-sky-500/40 text-sky-200 cursor-pointer transition-colors"
              title="拡大 (ホイール上)"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            <button
              onClick={() => setZoom((z) => Math.max(0.75, z / 1.25))}
              className="p-1.5 bg-[#122645] hover:bg-[#1e3a8a] border border-sky-500/40 text-sky-200 cursor-pointer transition-colors"
              title="縮小 (ホイール下)"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <button
              onClick={() => {
                setCenterX(playerX);
                setCenterY(playerY);
              }}
              className="flex items-center gap-1 px-2 py-1 bg-[#122645] hover:bg-[#1e3a8a] border border-sky-500/40 text-sky-100 text-xs font-bold cursor-pointer whitespace-nowrap transition-colors"
            >
              <Crosshair className="w-3.5 h-3.5 text-emerald-400" />
              <span>現在地へ</span>
            </button>
            <button
              onClick={() => {
                onTogglePin(Math.floor(playerX), Math.floor(playerY));
                setPinTick((t) => t + 1);
              }}
              className="flex items-center gap-1 px-2 py-1 bg-[#122645] hover:bg-[#1e3a8a] border border-sky-500/40 text-sky-100 text-xs font-bold cursor-pointer whitespace-nowrap transition-colors"
              title="現在地にピンを設置/解除"
            >
              <MapPinIcon className="w-3.5 h-3.5 text-rose-400" />
              <span>ピン設置</span>
            </button>
          </div>
        </div>

        {/* Footer Legend */}
        <div className="px-4 py-2 border-t border-[#0c4a6e] bg-[#081526] flex flex-wrap items-center justify-between gap-2 text-xs text-sky-200/80">
          <div className="flex flex-wrap items-center gap-3">
            <span>ホイール上/下: 拡大・縮小</span>
            <span aria-hidden="true">·</span>
            <span>左ドラッグ: マップ移動</span>
            <span aria-hidden="true">·</span>
            <span>中クリック: マップピン設置/解除</span>
          </div>
          <div className="flex flex-wrap items-center gap-3 font-mono-num">
            <span className="text-emerald-300">緑点: 自分</span>
            <span className="text-sky-300">青点: コア</span>
            <span className="text-rose-400">赤点: ボス</span>
            {scannedBosses?.ghorm && (
              <span className="text-cyan-300">水軌道: ゴーム</span>
            )}
            {scannedBosses?.malugaz && (
              <span className="text-purple-300">紫点: マルガズ玉座</span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
