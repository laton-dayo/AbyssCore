import { Backpack, Flame, HelpCircle, Map as MapIcon, Menu, Shield, Skull, Sparkles } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { ITEMS } from '../game/items';
import { formatKeyCode, KeyBindings } from '../game/keybindings';
import { getSlotDurabilityState, ItemDurabilityState } from '../game/salvage';
import { getItemIconUrl, getItemRarityBorder, getSlotIconUrl, getSlotRarityBorder } from '../game/sprites';
import { HudSnapshot } from '../game/types';

function HudDurabilityBar({ dur }: { dur: ItemDurabilityState | null }) {
  if (!dur) return null;
  if (!dur.bonusActive && !dur.isBroken && dur.current >= dur.baseMax) return null;
  const basePct = Math.max(0, Math.min(100, (dur.current / Math.max(1, dur.baseMax)) * 100));
  const overPct = dur.bonusActive
    ? Math.max(0, Math.min(100, ((dur.current - dur.baseMax) / Math.max(1, dur.baseMax)) * 100))
    : 0;
  const fillClass = dur.isBroken
    ? 'bg-rose-600'
    : basePct > 50
      ? 'bg-emerald-400'
      : basePct > 20
        ? 'bg-amber-400'
        : 'bg-rose-500';
  return (
    <span
      data-durability-bar="true"
      className="absolute bottom-[2px] left-[3px] right-[3px] h-[3px] bg-[#140d06]/95 border border-black/70 overflow-hidden pointer-events-none"
    >
      {dur.bonusActive ? (
        <>
          <span className="block h-full w-full bg-emerald-400" />
          <span
            className="block absolute inset-y-0 left-0 bg-fuchsia-400"
            style={{ width: `${overPct}%` }}
          />
        </>
      ) : (
        <span className={`block h-full ${fillClass}`} style={{ width: `${basePct}%` }} />
      )}
    </span>
  );
}

interface GameHUDProps {
  hud: HudSnapshot;
  keyBindings: KeyBindings;
  hideDuringModal?: boolean;
  renderMinimap: (canvas: HTMLCanvasElement) => void;
  onSelectHotbar: (idx: number) => void;
  onUseOffhand: () => void;
  onOpenInventory: (tab?: 'EQUIP' | 'SKILLS') => void;
  onOpenMap: () => void;
  onOpenMenu: () => void;
}

export function GameHUD({
  hud,
  keyBindings,
  hideDuringModal = false,
  renderMinimap,
  onSelectHotbar,
  onUseOffhand,
  onOpenInventory,
  onOpenMap,
  onOpenMenu,
}: GameHUDProps) {
  const minimapRef = useRef<HTMLCanvasElement | null>(null);
  const [showControls, setShowControls] = useState(true);

  useEffect(() => {
    const c = minimapRef.current;
    if (c) {
      renderMinimap(c);
    }
  }, [hud, renderMinimap]);

  const hpPct = Math.max(0, Math.min(100, (hud.hp / Math.max(1, hud.maxHp)) * 100));
  const hungerPct = Math.max(0, Math.min(100, (hud.hunger / Math.max(1, hud.maxHunger)) * 100));
  const activeSlot = hud.hotbar[hud.selectedHotbar];
  const activeDef = activeSlot ? ITEMS[activeSlot.itemId] : null;
  const offhandId = hud.equipment.offhand;
  const offhandDef = offhandId ? ITEMS[offhandId] : null;
  const offhandDur = offhandId ? getSlotDurabilityState(offhandId, hud.equipmentMeta?.offhand) : null;

  const hotbarKeys = [
    formatKeyCode(keyBindings.hotbar1),
    formatKeyCode(keyBindings.hotbar2),
    formatKeyCode(keyBindings.hotbar3),
    formatKeyCode(keyBindings.hotbar4),
    formatKeyCode(keyBindings.hotbar5),
    formatKeyCode(keyBindings.hotbar6),
    formatKeyCode(keyBindings.hotbar7),
    formatKeyCode(keyBindings.hotbar8),
    formatKeyCode(keyBindings.hotbar9),
    formatKeyCode(keyBindings.hotbar10),
  ];

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-2.5 sm:p-3.5">
      {/* Top Row */}
      <div className="flex items-start justify-between gap-2 sm:gap-4">
        {/* Top-Left: Core Keeper style pixel-framed HP / Hunger Bars + Buff Icons */}
        <div className="pointer-events-auto flex flex-col gap-1.5 min-w-[168px] sm:min-w-[220px] max-w-[260px]">
          <div className="ck-panel rounded-sm px-2 sm:px-2.5 py-1.5 sm:py-2">
            {/* Compact Biome + Coords + Lv header */}
            <div className="flex items-center justify-between text-[11px] mb-1.5 leading-none">
              <span className="font-bold text-[#fef3c7] drop-shadow-[0_1px_0_#2b180a]">
                {hud.biomeName}
              </span>
              <span className="font-mono-num text-[#fde68a] drop-shadow-[0_1px_0_#2b180a]">
                ({hud.playerTileX}, {hud.playerTileY})
              </span>
            </div>

            {/* 体力 (HP) Bar with overlaid white value */}
            <div className="relative h-5 bg-[#23150b] border-2 border-[#352010] shadow-[inset_0_1px_0_#140a04] mb-1 overflow-hidden">
              <div
                className="h-full bg-gradient-to-b from-rose-500 via-red-600 to-red-800 transition-[width] duration-150"
                style={{ width: `${hpPct}%` }}
              />
              <div className="absolute inset-0 flex items-center justify-between px-1.5 text-[11px] font-bold leading-none pointer-events-none">
                <span className="text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.95)]">体力</span>
                <span className="font-mono-num text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.95)]">
                  {Math.ceil(hud.hp)}/{hud.maxHp}
                </span>
              </div>
            </div>

            {/* 食べ物 (Hunger) Bar with overlaid white value */}
            <div className="relative h-4 bg-[#23150b] border-2 border-[#352010] shadow-[inset_0_1px_0_#140a04] mb-1 overflow-hidden">
              <div
                className={`h-full transition-[width] duration-150 ${
                  hud.hunger <= 15
                    ? 'bg-gradient-to-b from-rose-400 to-rose-700'
                    : 'bg-gradient-to-b from-amber-300 via-amber-500 to-orange-700'
                }`}
                style={{ width: `${hungerPct}%` }}
              />
              <div className="absolute inset-0 flex items-center justify-between px-1.5 text-[10px] font-bold leading-none pointer-events-none">
                <span className="text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.95)]">
                  食べ物
                  {hud.hunger >= 70 && (
                    <span className="ml-1 text-emerald-200 font-normal">自然回復</span>
                  )}
                  {hud.hunger <= 15 && (
                    <span className="ml-1 text-rose-200 font-normal">空腹</span>
                  )}
                </span>
                <span className="font-mono-num text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.95)]">
                  {Math.ceil(hud.hunger)}/{hud.maxHunger}
                </span>
              </div>
            </div>

            {/* Combat stats */}
            <div className="flex items-center justify-between text-[10px] font-mono-num text-[#fef3c7] drop-shadow-[0_1px_0_#2b180a]">
              <span>攻 {hud.computedStats.attack}</span>
              <span>防 {hud.computedStats.defense}</span>
              <span>採掘力 {hud.computedStats.miningPower}</span>
            </div>
          </div>

          {/* Square Buff / Status Icons row below bars (Core Keeper style) */}
          <div className="flex items-center gap-1.5 flex-wrap">
            {hud.buffRemaining > 0 && (
              <div
                className="ck-tooltip px-1.5 py-1 flex items-center gap-1 text-[10px] font-mono-num font-bold text-emerald-300"
                title={
                  hud.activeBuffSummary
                    ? `料理バフ効果中: ${hud.activeBuffSummary}`
                    : '料理バフ効果中'
                }
              >
                <Sparkles className="w-3 h-3 text-emerald-400 shrink-0" />
                <span>バフ {hud.buffRemaining}s</span>
                {hud.activeBuffSummary && (
                  <span className="hidden sm:inline text-emerald-200/90 font-normal">
                    ({hud.activeBuffSummary})
                  </span>
                )}
              </div>
            )}
            {hud.torchFocus && (
              <div
                className="ck-tooltip px-1.5 py-1 flex items-center gap-1 text-[10px] font-bold text-amber-300"
                title="松明フォーカス中 (右クリックで松明設置)"
              >
                <Flame className="w-3 h-3 text-amber-400" />
                <span>松明フォーカス</span>
              </div>
            )}
            {hud.guardActive && (
              <div
                className="ck-tooltip px-1.5 py-1 flex items-center gap-1 text-[10px] font-bold text-sky-300"
                title="盾ガード中"
              >
                <Shield className="w-3 h-3 text-sky-400" />
                <span>ガード</span>
              </div>
            )}
            {!hideDuringModal && hud.totalSkillPoints > 0 && (
              <button
                onClick={() => onOpenInventory('SKILLS')}
                className="ck-panel-dark hover:brightness-110 px-2 py-1 flex items-center gap-1 text-[11px] font-bold text-amber-200 cursor-pointer whitespace-nowrap transition-[filter]"
              >
                <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                <span>
                  スキルPt +{hud.totalSkillPoints} [{formatKeyCode(keyBindings.inventory)}]
                </span>
              </button>
            )}
          </div>
        </div>

        {/* Top-Center: Boss HP & Event Banner */}
        <div className="flex-1 flex flex-col items-center gap-2 max-w-md mx-auto">
          {hud.activeBoss && (
            <div className="w-full ck-panel rounded-sm px-3.5 py-2">
              <div className="flex items-center justify-between text-xs mb-1">
                <div className="flex items-center gap-1.5 font-bold text-[#fee2e2] drop-shadow-[0_1px_0_#2b180a]">
                  <Skull className="w-4 h-4 text-rose-300 shrink-0" />
                  <span>{hud.activeBoss.name}</span>
                </div>
                <span className="font-mono-num text-[#fef3c7] drop-shadow-[0_1px_0_#2b180a]">
                  {Math.ceil(hud.activeBoss.hp)} / {hud.activeBoss.maxHp}
                </span>
              </div>
              <div className="w-full h-3 bg-[#23150b] border-2 border-[#352010] overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-rose-700 via-rose-500 to-amber-500 transition-[width] duration-150"
                  style={{
                    width: `${Math.max(0, Math.min(100, (hud.activeBoss.hp / hud.activeBoss.maxHp) * 100))}%`,
                  }}
                />
              </div>
            </div>
          )}

          {hud.bannerText && (
            <div className="ck-tooltip text-sky-100 text-xs sm:text-sm font-bold px-4 py-2 text-center">
              {hud.bannerText}
            </div>
          )}
        </div>

        {/* Top-Right: Glowing Cyan-Framed Minimap & Warm Wood Quick Buttons (hidden while Inventory/Map modal is open) */}
        {!hideDuringModal && (
          <div className="pointer-events-auto flex flex-col items-end gap-2">
            <div
              onClick={onOpenMap}
              title={`マップを開く (${formatKeyCode(keyBindings.map)})`}
              className="ck-map-frame p-1.5 cursor-pointer transition-transform hover:scale-[1.01]"
            >
              <canvas
                ref={minimapRef}
                width={160}
                height={160}
                className="w-[96px] h-[96px] sm:w-[132px] sm:h-[132px] lg:w-[152px] lg:h-[152px] pixelated border border-[#0c4a6e] block"
              />
              <div className="mt-1 flex items-center justify-between text-[9px] sm:text-[10px] text-sky-200 px-0.5 font-mono-num gap-1">
                <span>
                  ボス {hud.defeatedBosses.length}/3
                  {hud.activatedStatues && (
                    <span className="hidden sm:inline text-sky-300/80 ml-1">
                      · 像{' '}
                      {Number(hud.activatedStatues.glurch) +
                        Number(hud.activatedStatues.ghorm) +
                        Number(hud.activatedStatues.malugaz)}
                      /3
                    </span>
                  )}
                </span>
                <span>[{formatKeyCode(keyBindings.map)}]</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-1 sm:gap-1.5">
              <button
                onClick={() => onOpenInventory('EQUIP')}
                className="ck-panel-dark hover:brightness-110 flex items-center gap-1 px-2 sm:px-2.5 py-1 text-[#fef3c7] text-[11px] sm:text-xs font-bold cursor-pointer whitespace-nowrap shrink-0 transition-[filter]"
                title="インベントリ開閉"
              >
                <Backpack className="w-3.5 h-3.5 text-amber-300" />
                <span>バッグ [{formatKeyCode(keyBindings.inventory)}]</span>
              </button>
              <button
                onClick={onOpenMap}
                className="ck-panel-dark hover:brightness-110 flex items-center gap-1 px-2.5 py-1 text-[#fef3c7] text-xs font-bold cursor-pointer whitespace-nowrap shrink-0 transition-[filter]"
                title="マップ開閉"
              >
                <MapIcon className="w-3.5 h-3.5 text-sky-300" />
                <span>マップ [{formatKeyCode(keyBindings.map)}]</span>
              </button>
              <button
                onClick={() => setShowControls((v) => !v)}
                className="ck-panel-dark hover:brightness-110 flex items-center gap-1 px-2 py-1 text-[#fef3c7] text-xs font-bold cursor-pointer whitespace-nowrap shrink-0 transition-[filter]"
                title="操作説明の表示切替"
              >
                <HelpCircle className="w-3.5 h-3.5 text-[#fde68a]" />
                <span>操作</span>
              </button>
              <button
                onClick={onOpenMenu}
                className="ck-panel-dark hover:brightness-110 flex items-center gap-1 px-2 py-1 text-[#fef3c7] text-xs font-bold cursor-pointer whitespace-nowrap shrink-0 transition-[filter]"
                title="ゲームメニュー・キー設定"
              >
                <Menu className="w-3.5 h-3.5 text-[#fde68a]" />
                <span>[{formatKeyCode(keyBindings.menu)}]</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Row (hidden when Inventory/Chest/Map is open to prevent duplicate Hotbar) */}
      {!hideDuringModal && (
        <div className="flex items-end justify-between gap-4">
        {/* Bottom-Left: Controls Help */}
        <div className="hidden md:block w-[270px]">
          {showControls && (
            <div className="pointer-events-auto ck-panel-dark px-3 py-2 text-[11px] text-[#fef3c7] space-y-0.5 leading-snug">
              <div className="font-bold text-amber-200 mb-1 drop-shadow-[0_1px_0_#2b180a]">
                基本操作 (Core Keeper準拠)
              </div>
              <div>
                {formatKeyCode(keyBindings.moveUp)}/{formatKeyCode(keyBindings.moveLeft)}/
                {formatKeyCode(keyBindings.moveDown)}/{formatKeyCode(keyBindings.moveRight)} : 移動
              </div>
              <div>左クリック : 攻撃・採掘</div>
              <div>右クリック : アイテム使用・設置</div>
              <div>{formatKeyCode(keyBindings.interact)} : オブジェクト操作・調べる</div>
              <div>{formatKeyCode(keyBindings.offhand)} : 左手装備使用</div>
              <div>{formatKeyCode(keyBindings.torchFocus)} 長押し : 松明フォーカス</div>
              <div>
                {formatKeyCode(keyBindings.inventory)} : インベントリ /{' '}
                {formatKeyCode(keyBindings.map)} : マップ
              </div>
              <div>1〜9, 0 / ホイール : ホットバー切替</div>
              <div>{formatKeyCode(keyBindings.menu)} : メニュー・キー変更</div>
            </div>
          )}
        </div>

        {/* Bottom-Center: Offhand Slot + Core Keeper Wood-Framed 10-slot Hotbar */}
        <div className="pointer-events-auto mx-auto flex flex-col items-center gap-1.5">
          {activeDef && (
            <div className="ck-tooltip px-3 py-1 text-xs text-slate-100 flex items-center gap-2">
              <span className="font-bold text-sky-300">
                {activeSlot?.dishData?.name ?? activeDef.name}
              </span>
              <span aria-hidden="true" className="text-sky-600">
                ·
              </span>
              <span className="text-slate-300 hidden sm:inline truncate max-w-[280px]">
                {activeSlot?.dishData?.description ?? activeDef.description}
              </span>
            </div>
          )}

          <div className="flex items-center gap-1.5 sm:gap-2 max-w-[98vw] overflow-x-auto">
            {/* Offhand Slot */}
            <button
              onClick={onUseOffhand}
              title={`左手装備 (${formatKeyCode(keyBindings.offhand)}で使用): ${offhandDef ? offhandDef.name : '未装備'}`}
              style={{
                borderColor: hud.guardActive
                  ? '#38bdf8'
                  : offhandId
                    ? getItemRarityBorder(offhandId)
                    : '#3b2613',
              }}
              className={`relative w-10 h-10 sm:w-12 sm:h-12 ck-panel flex items-center justify-center shrink-0 transition-transform cursor-pointer ${
                hud.guardActive ? 'ring-2 ring-sky-300' : 'hover:brightness-110'
              }`}
            >
              <span className="absolute top-0.5 left-1 text-[8px] sm:text-[9px] font-mono-num font-bold text-amber-200 drop-shadow-[0_1px_0_#2b180a]">
                左手
              </span>
              {offhandId ? (
                <>
                  <img
                    src={getItemIconUrl(offhandId)}
                    alt={offhandDef?.name || ''}
                    className={`w-6 h-6 sm:w-7 sm:h-7 pixelated mt-1 ${offhandDur?.isBroken ? 'opacity-50 grayscale' : ''}`}
                  />
                  <HudDurabilityBar dur={offhandDur} />
                </>
              ) : (
                <span className="text-[9px] sm:text-[10px] font-mono-num text-[#fef3c7]/65 mt-1">
                  {formatKeyCode(keyBindings.offhand)}
                </span>
              )}
              {hud.offhandCooldown > 0 && (
                <span className="absolute inset-0 bg-black/65 flex items-center justify-center text-[11px] font-mono-num font-bold text-sky-300">
                  {hud.offhandCooldown}
                </span>
              )}
            </button>

            {/* 10-slot Hotbar */}
            <div className="ck-panel p-1 sm:p-1.5 flex items-center gap-0.5 sm:gap-1">
              {hud.hotbar.map((slot, i) => {
                const selected = hud.selectedHotbar === i;
                const itemDef = slot ? ITEMS[slot.itemId] : null;
                const slotName = slot?.dishData?.name ?? itemDef?.name ?? '';
                const slotDesc = slot?.dishData?.description ?? itemDef?.description ?? '';
                const rarityColor = slot ? getSlotRarityBorder(slot) : '#3b2613';
                const slotDur = slot ? getSlotDurabilityState(slot.itemId, slot) : null;
                return (
                  <button
                    key={i}
                    onClick={() => onSelectHotbar(i)}
                    title={itemDef ? `${slotName}: ${slotDesc}` : `スロット ${i + 1}`}
                    style={{
                      borderColor: slotDur?.isBroken
                        ? '#ef4444'
                        : selected
                          ? '#fef08a'
                          : rarityColor,
                    }}
                    className={`relative w-8 h-8 sm:w-10 sm:h-10 lg:w-11 lg:h-11 ck-slot flex items-center justify-center transition-all cursor-pointer shrink-0 ${
                      selected
                        ? 'ring-2 ring-white/80 bg-[#7c5935] brightness-110 -translate-y-0.5'
                        : 'hover:brightness-110'
                    }`}
                  >
                    <span className="absolute top-0.5 left-0.5 sm:left-1 text-[8px] sm:text-[10px] font-mono-num font-bold text-[#fde68a]/85 drop-shadow-[0_1px_0_#2b180a]">
                      {hotbarKeys[i]}
                    </span>
                    {slot && (
                      <>
                        <img
                          src={getSlotIconUrl(slot)}
                          alt={slotName}
                          className={`w-5 h-5 sm:w-6 sm:h-6 lg:w-7 lg:h-7 pixelated pointer-events-none ${
                            slotDur?.isBroken ? 'opacity-50 grayscale' : ''
                          }`}
                        />
                        {slot.count > 1 && (
                          <span className="absolute bottom-0 right-0.5 sm:right-1 text-[9px] sm:text-[10px] font-mono-num font-bold text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.95)]">
                            {slot.count}
                          </span>
                        )}
                        <HudDurabilityBar dur={slotDur} />
                      </>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="hidden md:block w-[270px]" />
        </div>
      )}
    </div>
  );
}
