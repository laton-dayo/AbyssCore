import { X } from 'lucide-react';
import { useEffect } from 'react';
import { BEARDED_MERCHANT_OFFERS, CLOAKED_MERCHANT_OFFERS, ITEMS } from '../game/items';
import { KeyBindings } from '../game/keybindings';
import { getItemIconUrl, getItemRarityBorder } from '../game/sprites';
import { HudSnapshot } from '../game/types';

interface MerchantModalProps {
  hud: HudSnapshot;
  merchantKind: 'BEARDED' | 'CLOAKED';
  keyBindings: KeyBindings;
  onBuyOffer: (offerId: string) => boolean;
  onClose: () => void;
}

export function MerchantModal({
  hud,
  merchantKind,
  keyBindings,
  onBuyOffer,
  onClose,
}: MerchantModalProps) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.code === 'Escape' ||
        e.code === keyBindings.menu ||
        e.code === keyBindings.interact ||
        e.code === keyBindings.inventory ||
        e.code === 'KeyE' ||
        e.code === 'Tab'
      ) {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [keyBindings, onClose]);

  const coins = hud.ancientCoins ?? 0;
  const isCloaked = merchantKind === 'CLOAKED';
  const offers = isCloaked ? CLOAKED_MERCHANT_OFFERS : BEARDED_MERCHANT_OFFERS;

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/65 p-3"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div className="ck-panel w-full max-w-[540px] max-h-[85vh] flex flex-col p-3 gap-2.5 text-[#fef3c7] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b-2 border-[#352010] pb-2">
          <div className="flex flex-col">
            <h2 className="text-base font-bold tracking-wide text-[#fef3c7] drop-shadow-[0_1px_0_#2b180a]">
              {isCloaked ? '覆面の商人' : 'ヒゲ商人'}
            </h2>
            <p className="text-[11px] text-[#e7cba3]">
              {isCloaked
                ? '古代のコインとスキャナー・希少アイテムを交換できます'
                : '古代のコインと作業台・資源を交換できます'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div className="ck-panel-dark px-2.5 py-1 flex items-center gap-1.5 border-2 border-[#352010]">
              <img
                src={getItemIconUrl('ancient_coin')}
                alt={ITEMS.ancient_coin.name}
                className="w-5 h-5 pixelated shrink-0"
              />
              <span className="text-xs font-mono-num font-bold text-[#fde047]">
                {coins}
              </span>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="閉じる"
              className="min-w-[40px] min-h-[40px] flex items-center justify-center bg-[#7b5835] hover:bg-[#936f47] border-2 border-[#352010] text-[#fef3c7] cursor-pointer transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Offers List */}
        <div className="ck-panel-dark p-2 space-y-2 overflow-y-auto max-h-[60vh]">
          {offers.map((offer) => {
            const def = ITEMS[offer.itemId];
            const costDef = ITEMS[offer.costItemId];
            const affordable = coins >= offer.costCount;
            const rarityBorder = getItemRarityBorder(offer.itemId);

            return (
              <div
                key={offer.id}
                className="flex items-center justify-between gap-3 bg-[#4a321d] border-2 border-[#2d1a0d] p-2"
              >
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <div
                    className={`w-10 h-10 ck-slot flex items-center justify-center shrink-0 relative ${
                      rarityBorder ? `ring-1 ${rarityBorder}` : ''
                    }`}
                  >
                    <img
                      src={getItemIconUrl(offer.itemId)}
                      alt={def.name}
                      className="w-7 h-7 pixelated pointer-events-none"
                    />
                    {offer.count > 1 && (
                      <span className="absolute bottom-0 right-0.5 text-[10px] font-mono-num font-bold text-white drop-shadow-[0_1px_1px_#000]">
                        {offer.count}
                      </span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold text-[#fef3c7] truncate">
                      {def.name}
                      {offer.count > 1 ? ` ×${offer.count}` : ''}
                    </div>
                    <div className="text-[11px] text-[#e7cba3] leading-snug line-clamp-2">
                      {def.description}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <div className="flex items-center gap-1 min-w-[64px] justify-end">
                    <img
                      src={getItemIconUrl(offer.costItemId)}
                      alt={costDef.name}
                      className="w-4 h-4 pixelated shrink-0"
                    />
                    <span
                      className={`text-xs font-mono-num font-bold ${
                        affordable ? 'text-[#fde047]' : 'text-rose-300'
                      }`}
                    >
                      {offer.costCount}
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={!affordable}
                    onClick={() => onBuyOffer(offer.id)}
                    className={`min-h-[40px] px-3 text-xs font-bold border-2 border-[#2d1a0d] transition-colors ${
                      affordable
                        ? 'bg-[#3f7a44] hover:bg-[#4e9554] text-[#fef3c7] cursor-pointer'
                        : 'bg-[#3b2919] text-[#a68c70] opacity-60 cursor-not-allowed'
                    }`}
                  >
                    購入
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer hint */}
        <div className="text-[11px] text-[#e7cba3] text-center">
          Esc / E キーで閉じる
        </div>
      </div>
    </div>
  );
}
