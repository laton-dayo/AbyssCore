import {
  AlertTriangle,
  Compass,
  Hammer,
  Pickaxe,
  Play,
  RotateCcw,
  Shield,
  Sparkles,
  Trash2,
  Wrench,
} from 'lucide-react';
import { SaveSummary } from '../game/storage';

interface TitleScreenProps {
  saveSummary: SaveSummary | null;
  isLoadingSave?: boolean;
  loadError?: string | null;
  onContinue: () => void;
  onNewGame: () => void;
  onRecoverFromV1?: () => void;
  onDiscardCorruptedV2?: () => void;
  canToggleDevMode?: boolean;
  devModeEnabled?: boolean;
  onToggleDevMode?: () => void;
}

export function TitleScreen({
  saveSummary,
  isLoadingSave = false,
  loadError = null,
  onContinue,
  onNewGame,
  onRecoverFromV1,
  onDiscardCorruptedV2,
  canToggleDevMode = false,
  devModeEnabled = false,
  onToggleDevMode,
}: TitleScreenProps) {
  const isCorruptedV2 = Boolean(saveSummary?.corruptedV2 || saveSummary?.corruptedV3);
  const hasRecoverableBackup = Boolean(saveSummary?.hasV1Backup || saveSummary?.hasV2Backup);

  return (
    <div className="relative w-full h-full flex items-center justify-center bg-[#07090f] overflow-hidden p-6">
      {/* Subtle subterranean cavern backdrop glow */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 35%, rgba(14, 116, 144, 0.22) 0%, rgba(15, 23, 42, 0.4) 40%, rgba(5, 7, 12, 0.98) 78%)',
        }}
      />

      <div className="relative z-10 w-full max-w-2xl bg-slate-900/90 border border-slate-700/70 rounded-xl p-8 shadow-2xl">
        <div className="flex flex-col items-center text-center">
          <div className="w-12 h-12 rounded-lg bg-sky-950/80 border border-sky-500/40 flex items-center justify-center mb-4">
            <Sparkles className="w-6 h-6 text-sky-400" />
          </div>

          <h1 className="font-pixel text-4xl sm:text-5xl tracking-wide text-slate-50 mb-2">
            アビスコア
          </h1>
          <p className="text-sm text-slate-400 mb-6">
            2D見下ろし型 地下採掘・拠点建築サバイバル
          </p>

          {(isCorruptedV2 || loadError) && (
            <div
              data-save-corruption-banner="true"
              className="w-full mb-5 rounded-lg border border-rose-500/60 bg-rose-950/50 p-4 text-left"
            >
              <div className="flex items-start gap-2.5 text-rose-200 font-bold text-sm mb-1.5">
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span>
                  セーブデータ (v{saveSummary?.version ?? 2}) の破損または読み込みエラーを検出しました
                </span>
              </div>
              <p className="text-xs text-rose-200/90 leading-relaxed mb-3">
                {loadError ??
                  saveSummary?.corruptReason ??
                  'IndexedDB上のセーブデータが破損しているため、自動的な旧バックアップへのフォールバックを停止しています。'}
              </p>
              <div className="flex flex-wrap gap-2">
                {hasRecoverableBackup && onRecoverFromV1 && (
                  <button
                    type="button"
                    disabled={isLoadingSave}
                    onClick={onRecoverFromV1}
                    className="flex items-center gap-1.5 px-3.5 py-2 rounded bg-amber-600 hover:bg-amber-500 disabled:opacity-60 text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>バックアップから復旧する</span>
                  </button>
                )}
                {isCorruptedV2 && onDiscardCorruptedV2 && (
                  <button
                    type="button"
                    disabled={isLoadingSave}
                    onClick={onDiscardCorruptedV2}
                    className="flex items-center gap-1.5 px-3.5 py-2 rounded bg-rose-800 hover:bg-rose-700 disabled:opacity-60 text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>破損したセーブを削除する</span>
                  </button>
                )}
              </div>
            </div>
          )}

          <div className="w-full flex flex-col sm:flex-row gap-3 justify-center mb-7">
            {saveSummary && !isCorruptedV2 && (
              <button
                onClick={onContinue}
                disabled={isLoadingSave}
                className="flex items-center justify-center gap-2 px-6 py-3 bg-sky-600 hover:bg-sky-500 disabled:opacity-60 text-white font-bold rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Play className="w-4 h-4" />
                <span>{isLoadingSave ? '読み込み中...' : 'つづきから遊ぶ'}</span>
              </button>
            )}
            <button
              onClick={onNewGame}
              disabled={isLoadingSave}
              className={`flex items-center justify-center gap-2 px-6 py-3 font-bold rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60 ${
                saveSummary && !isCorruptedV2
                  ? 'bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-600'
                  : 'bg-sky-600 hover:bg-sky-500 text-white'
              }`}
            >
              {saveSummary && !isCorruptedV2 ? (
                <RotateCcw className="w-4 h-4" />
              ) : (
                <Play className="w-4 h-4" />
              )}
              <span>{saveSummary && !isCorruptedV2 ? '新しい世界で始める' : 'ゲームを始める'}</span>
            </button>
          </div>

          {saveSummary && !isCorruptedV2 && (
            <div className="text-xs text-slate-400 font-mono-num mb-6 flex flex-wrap items-center justify-center gap-2">
              <span>セーブデータ (v{saveSummary.version ?? 1})</span>
              <span aria-hidden="true">·</span>
              <span>{saveSummary.biomeName}</span>
              <span aria-hidden="true">·</span>
              <span>ボス撃破 {saveSummary.defeatedBossCount}/2</span>
            </div>
          )}

          {/* Core Gameplay Loop & Controls */}
          <div className="w-full grid grid-cols-1 sm:grid-cols-2 gap-4 text-left border-t border-slate-800 pt-6">
            <div className="space-y-2.5">
              <h2 className="text-xs font-bold text-slate-300 tracking-wider">冒険の流れ</h2>
              <ul className="text-xs text-slate-400 space-y-1.5 leading-relaxed">
                <li className="flex items-start gap-2">
                  <Pickaxe className="w-3.5 h-3.5 text-amber-400 mt-0.5 shrink-0" />
                  <span>壁や鉱石を掘り、銅・鉄・金・宝石を集める</span>
                </li>
                <li className="flex items-start gap-2">
                  <Hammer className="w-3.5 h-3.5 text-sky-400 mt-0.5 shrink-0" />
                  <span>作業台とかまどで装備を強化し拠点を築く</span>
                </li>
                <li className="flex items-start gap-2">
                  <Shield className="w-3.5 h-3.5 text-emerald-400 mt-0.5 shrink-0" />
                  <span>奥地に潜む2体の強大なボスに挑戦する</span>
                </li>
              </ul>
            </div>

            <div className="space-y-2.5">
              <h2 className="text-xs font-bold text-slate-300 tracking-wider">基本操作 (Core Keeper準拠)</h2>
              <div className="text-xs text-slate-400 space-y-1 font-mono-num">
                <div className="flex justify-between gap-2">
                  <span className="text-slate-300">WASD</span>
                  <span>移動</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-300">左 / 右クリック</span>
                  <span>採掘・攻撃 / 使用・設置</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-300">E / Space / 左Shift</span>
                  <span>調べる / 左手 / 松明フォーカス</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-300">Tab / M / 1-9,0</span>
                  <span>バッグ / マップ / ホットバー</span>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-5 flex items-center gap-2 text-xs text-slate-500">
            <Compass className="w-3.5 h-3.5" />
            <span>自動セーブ対応（ブラウザのIndexedDBに保存されます / v1セーブ互換）</span>
          </div>

          {canToggleDevMode && onToggleDevMode && (
            <div className="mt-4 pt-3 border-t border-slate-800/80 w-full flex items-center justify-center">
              <button
                type="button"
                data-dev-mode-toggle="true"
                onClick={onToggleDevMode}
                className={`flex items-center gap-2 px-3.5 py-1.5 rounded border text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  devModeEnabled
                    ? 'bg-sky-950/90 border-sky-500/60 text-sky-200 hover:bg-sky-900/90'
                    : 'bg-slate-800/80 border-slate-600/70 text-slate-300 hover:bg-slate-700/80'
                }`}
              >
                <Wrench className="w-3.5 h-3.5" />
                <span>
                  開発モード: {devModeEnabled ? 'ON（デバッグチェスト有効）' : 'OFF（通常プレイ）'}
                </span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
