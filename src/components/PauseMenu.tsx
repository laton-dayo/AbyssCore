import {
  ArrowLeft,
  Home,
  Keyboard,
  Play,
  RotateCcw,
  Save,
  Volume2,
  VolumeX,
  Wrench,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  DEFAULT_KEYBINDINGS,
  formatKeyCode,
  KEY_ACTION_LABELS,
  KeyAction,
  KeyBindings,
} from '../game/keybindings';

interface PauseMenuProps {
  isGameOver: boolean;
  isMuted: boolean;
  keyBindings: KeyBindings;
  onUpdateKeyBindings: (next: KeyBindings) => void;
  onResume: () => void;
  onRespawn: () => void;
  onManualSave: () => boolean | 'DEBUG_PROTECTED' | Promise<boolean | 'DEBUG_PROTECTED'>;
  onToggleMute: () => void;
  onReturnToTitle: () => void;
  canToggleDevMode?: boolean;
  devModeEnabled?: boolean;
  onToggleDevMode?: () => void;
}

export function PauseMenu({
  isGameOver,
  isMuted,
  keyBindings,
  onUpdateKeyBindings,
  onResume,
  onRespawn,
  onManualSave,
  onToggleMute,
  onReturnToTitle,
  canToggleDevMode = false,
  devModeEnabled = false,
  onToggleDevMode,
}: PauseMenuProps) {
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);
  const [showKeyConfig, setShowKeyConfig] = useState(false);
  const [listeningAction, setListeningAction] = useState<KeyAction | null>(null);

  useEffect(() => {
    if (!listeningAction) return;
    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === 'Escape' && listeningAction !== 'menu') {
        setListeningAction(null);
        return;
      }
      onUpdateKeyBindings({
        ...keyBindings,
        [listeningAction]: e.code,
      });
      setListeningAction(null);
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [listeningAction, keyBindings, onUpdateKeyBindings]);

  const handleSave = async () => {
    const res = await onManualSave();
    if (res === 'DEBUG_PROTECTED') {
      setSaveFeedback('デバッグアイテム取得後のため通常セーブは更新されません');
    } else {
      setSaveFeedback(res ? 'セーブしました！' : 'セーブに失敗しました');
    }
    setTimeout(() => setSaveFeedback(null), 2600);
  };

  if (isGameOver) {
    return (
      <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
        <div className="w-full max-w-md ck-panel p-6 text-center">
          <h2 className="font-pixel text-3xl text-rose-200 drop-shadow-[0_2px_0_#2b180a] mb-2">
            力尽きた…
          </h2>
          <p className="text-sm text-[#fef3c7] mb-6">
            アイテムとマップ記録を保ったまま、古代コアの聖域で蘇生できます。
          </p>
          <div className="flex flex-col gap-2.5">
            <button
              onClick={onRespawn}
              className="ck-tooltip hover:brightness-110 flex items-center justify-center gap-2 w-full py-3 text-sky-200 font-bold transition-[filter] cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-4 h-4" />
              <span>コアの聖域で蘇生する</span>
            </button>
            <button
              onClick={onReturnToTitle}
              className="ck-panel-dark hover:brightness-110 flex items-center justify-center gap-2 w-full py-2.5 text-[#fef3c7] text-sm font-bold transition-[filter] cursor-pointer whitespace-nowrap"
            >
              <Home className="w-4 h-4" />
              <span>タイトルへ戻る</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (showKeyConfig) {
    return (
      <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
        <div className="w-full max-w-2xl max-h-[90vh] ck-panel p-5 flex flex-col overflow-hidden">
          <div className="flex items-center justify-between border-b-2 border-[#4a3119] pb-3 mb-3">
            <div className="flex items-center gap-2">
              <Keyboard className="w-5 h-5 text-amber-200" />
              <h2 className="font-pixel text-xl text-[#fef3c7] drop-shadow-[0_1px_0_#2b180a]">
                操作・キー設定
              </h2>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => {
                  onUpdateKeyBindings({ ...DEFAULT_KEYBINDINGS });
                  setListeningAction(null);
                }}
                className="ck-panel-dark hover:brightness-110 px-3 py-1.5 text-[#fef3c7] text-xs font-bold cursor-pointer whitespace-nowrap transition-[filter]"
              >
                初期設定に戻す
              </button>
              <button
                onClick={() => {
                  setListeningAction(null);
                  setShowKeyConfig(false);
                }}
                className="ck-tooltip hover:brightness-110 flex items-center gap-1 px-3 py-1.5 text-sky-200 text-xs font-bold cursor-pointer whitespace-nowrap transition-[filter]"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>戻る</span>
              </button>
            </div>
          </div>

          <p className="text-xs text-[#fde68a] mb-3">
            変更したい操作のボタンをクリックして、割り当てたいキーを押してください。
          </p>

          <div className="flex-1 overflow-y-auto space-y-4 pr-1">
            {(
              [
                ['basic', '基本操作'],
                ['inventory', 'インベントリ操作'],
                ['hotbar', 'ホットバー'],
              ] as const
            ).map(([groupKey, groupTitle]) => (
              <div key={groupKey}>
                <div className="text-xs font-bold text-[#fef3c7] drop-shadow-[0_1px_0_#2b180a] mb-2">
                  {groupTitle}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {KEY_ACTION_LABELS.filter((item) => item.group === groupKey).map((item) => {
                    const isListening = listeningAction === item.action;
                    return (
                      <div
                        key={item.action}
                        className="flex items-center justify-between gap-2 ck-panel-dark px-3 py-2"
                      >
                        <span className="text-xs text-[#fef3c7] truncate">{item.label}</span>
                        <button
                          onClick={() => setListeningAction(item.action)}
                          className={`min-w-[82px] px-2.5 py-1 text-xs font-mono-num font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 border-2 ${
                            isListening
                              ? 'bg-amber-400 border-amber-200 text-[#2b180a]'
                              : 'ck-slot hover:brightness-110 text-sky-200'
                          }`}
                        >
                          {isListening ? 'キー入力待ち' : formatKeyCode(keyBindings[item.action])}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}

            {/* Fixed Mouse Controls Reference */}
            <div className="ck-tooltip p-3">
              <div className="text-xs font-bold text-sky-200 mb-1.5">マウス操作 (固定)</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs text-slate-300">
                <div>左クリック: 攻撃・採掘 / まとめて移動</div>
                <div>右クリック: アイテム使用・設置 / 1個移動</div>
                <div>ホイール上/下: ホットバー切替 / マップ拡大縮小</div>
                <div>Shift+右 / Ctrl+右: 半分移動 / 10個移動</div>
                <div>Shift+左: 移動・装備 / 中クリック: マップピン</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
      <div className="w-full max-w-md ck-panel p-6">
        <h2 className="font-pixel text-2xl text-[#fef3c7] drop-shadow-[0_2px_0_#2b180a] text-center mb-5">
          ポーズメニュー
        </h2>

        <div className="flex flex-col gap-2.5 mb-5">
          <button
            onClick={onResume}
            className="ck-tooltip hover:brightness-110 flex items-center justify-center gap-2 w-full py-2.5 text-sky-200 font-bold transition-[filter] cursor-pointer whitespace-nowrap"
          >
            <Play className="w-4 h-4" />
            <span>ゲームに戻る [{formatKeyCode(keyBindings.menu)}]</span>
          </button>

          <button
            onClick={() => setShowKeyConfig(true)}
            className="ck-panel-dark hover:brightness-110 flex items-center justify-center gap-2 w-full py-2.5 text-[#fef3c7] text-sm font-bold transition-[filter] cursor-pointer whitespace-nowrap"
          >
            <Keyboard className="w-4 h-4 text-amber-300" />
            <span>キー設定を変更する</span>
          </button>

          <button
            onClick={handleSave}
            className="ck-panel-dark hover:brightness-110 flex items-center justify-center gap-2 w-full py-2.5 text-emerald-200 font-bold transition-[filter] cursor-pointer whitespace-nowrap"
          >
            <Save className="w-4 h-4 text-emerald-300" />
            <span>今すぐセーブする</span>
          </button>

          {saveFeedback && (
            <div
              className={`text-center text-xs font-bold drop-shadow-[0_1px_0_#2b180a] ${
                saveFeedback.includes('通常セーブ') ? 'text-amber-300' : 'text-emerald-200'
              }`}
            >
              {saveFeedback}
            </div>
          )}

          <button
            onClick={onToggleMute}
            className="ck-panel-dark hover:brightness-110 flex items-center justify-center gap-2 w-full py-2.5 text-[#fef3c7] text-sm font-bold transition-[filter] cursor-pointer whitespace-nowrap"
          >
            {isMuted ? (
              <VolumeX className="w-4 h-4 text-rose-300" />
            ) : (
              <Volume2 className="w-4 h-4 text-sky-300" />
            )}
            <span>効果音: {isMuted ? 'オフ' : 'オン'}</span>
          </button>

          {canToggleDevMode && onToggleDevMode && (
            <button
              type="button"
              data-dev-mode-toggle="true"
              onClick={onToggleDevMode}
              className={`ck-panel-dark hover:brightness-110 flex items-center justify-center gap-2 w-full py-2.5 text-sm font-bold transition-[filter] cursor-pointer whitespace-nowrap ${
                devModeEnabled ? 'text-sky-200' : 'text-slate-300'
              }`}
            >
              <Wrench className="w-4 h-4 text-sky-300" />
              <span>開発モード: {devModeEnabled ? 'ON（デバッグチェスト有効）' : 'OFF'}</span>
            </button>
          )}

          <button
            onClick={async () => {
              await onManualSave();
              onReturnToTitle();
            }}
            className="ck-panel-dark hover:brightness-110 flex items-center justify-center gap-2 w-full py-2.5 text-[#fde68a] text-sm font-bold transition-[filter] cursor-pointer whitespace-nowrap"
          >
            <Home className="w-4 h-4" />
            <span>セーブしてタイトルへ戻る</span>
          </button>
        </div>

        <div className="ck-tooltip p-3 text-xs text-slate-300 space-y-1">
          <div className="font-bold text-sky-200 mb-1.5">基本操作 (Core Keeper準拠)</div>
          <div className="flex justify-between">
            <span>移動</span>
            <span className="text-white font-mono-num">
              {formatKeyCode(keyBindings.moveUp)}/{formatKeyCode(keyBindings.moveLeft)}/
              {formatKeyCode(keyBindings.moveDown)}/{formatKeyCode(keyBindings.moveRight)}
            </span>
          </div>
          <div className="flex justify-between">
            <span>攻撃・採掘 / 使用・設置</span>
            <span className="text-white">左クリック / 右クリック</span>
          </div>
          <div className="flex justify-between">
            <span>調べる / 左手使用 / 松明フォーカス</span>
            <span className="text-white font-mono-num">
              {formatKeyCode(keyBindings.interact)} / {formatKeyCode(keyBindings.offhand)} /{' '}
              {formatKeyCode(keyBindings.torchFocus)}
            </span>
          </div>
          <div className="flex justify-between">
            <span>インベントリ / マップ</span>
            <span className="text-white font-mono-num">
              {formatKeyCode(keyBindings.inventory)} / {formatKeyCode(keyBindings.map)}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
