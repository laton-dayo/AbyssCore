import { useCallback, useEffect, useRef, useState } from 'react';
import { GameHUD } from './components/GameHUD';
import { InventoryModal } from './components/InventoryModal';
import { MapModal } from './components/MapModal';
import { MerchantModal } from './components/MerchantModal';
import { PauseMenu } from './components/PauseMenu';
import { TitleScreen } from './components/TitleScreen';
import { cloneInventorySlot } from './game/cooking';
import { DEBUG_CHEST_KEY } from './game/debugChest';
import { canUseDevMode, isDevModeEnabled, setDevModeEnabled } from './game/devMode';
import { GameEngine } from './game/engine';
import { KeyBindings, loadKeyBindings, saveKeyBindings } from './game/keybindings';
import { sound } from './game/sound';
import { getSaveSummary, getSaveSummaryAsync, SaveSummary } from './game/storage';
import {
  ChestData,
  CraftingStation,
  CraftRecipe,
  EquipItemMeta,
  EquipmentSlotKey,
  GamePhase,
  HudSnapshot,
  InventorySlot,
  ItemId,
  PetSkillId,
  PouchIndex,
  SoulId,
} from './game/types';

export default function App() {
  const [phase, setPhase] = useState<GamePhase>(GamePhase.TITLE);
  const [saveSummary, setSaveSummary] = useState<SaveSummary | null>(() => getSaveSummary());
  const [isLoadingSave, setIsLoadingSave] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [inventoryOpen, setInventoryOpen] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  const [merchantKind, setMerchantKind] = useState<'BEARDED' | 'CLOAKED' | null>(null);
  const [activeChestKey, setActiveChestKey] = useState<string | null>(null);
  const [activeCraftingStation, setActiveCraftingStation] = useState<CraftingStation | null>(null);
  const [initialRightTab, setInitialRightTab] = useState<'EQUIP' | 'SKILLS'>('EQUIP');
  const [isMuted, setIsMuted] = useState(false);
  const [keyBindings, setKeyBindings] = useState<KeyBindings>(() => loadKeyBindings());
  const [devModeEnabled, setDevModeState] = useState<boolean>(() => isDevModeEnabled());

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const phaseRef = useRef<GamePhase>(phase);
  const inventoryOpenRef = useRef<boolean>(inventoryOpen);
  const mapOpenRef = useRef<boolean>(mapOpen);
  const merchantOpenRef = useRef<boolean>(merchantKind !== null);
  const keyBindingsRef = useRef<KeyBindings>(keyBindings);

  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  useEffect(() => {
    inventoryOpenRef.current = inventoryOpen;
  }, [inventoryOpen]);

  useEffect(() => {
    mapOpenRef.current = mapOpen;
  }, [mapOpen]);

  useEffect(() => {
    merchantOpenRef.current = merchantKind !== null;
  }, [merchantKind]);

  useEffect(() => {
    keyBindingsRef.current = keyBindings;
    if (engineRef.current) {
      engineRef.current.keyBindings = keyBindings;
    }
  }, [keyBindings]);

  useEffect(() => {
    let active = true;
    void getSaveSummaryAsync().then((summary) => {
      if (active) {
        setSaveSummary(summary);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // Initialize engine instance once
  if (!engineRef.current) {
    engineRef.current = new GameEngine({
      onHudUpdate: (snapshot) => setHud(snapshot),
      onOpenChest: (chestKey) => {
        if (chestKey === DEBUG_CHEST_KEY && !isDevModeEnabled()) {
          return;
        }
        engineRef.current?.keys.clear();
        if (engineRef.current) {
          engineRef.current.mouseLeftDown = false;
          engineRef.current.torchFocusActive = false;
        }
        setMapOpen(false);
        setMerchantKind(null);
        setActiveCraftingStation(null);
        setActiveChestKey(chestKey);
        setInitialRightTab('EQUIP');
        setInventoryOpen(true);
      },
      onOpenCrafting: (station) => {
        engineRef.current?.keys.clear();
        if (engineRef.current) {
          engineRef.current.mouseLeftDown = false;
          engineRef.current.torchFocusActive = false;
        }
        setMapOpen(false);
        setMerchantKind(null);
        setActiveChestKey(null);
        setActiveCraftingStation(station);
        setInitialRightTab('EQUIP');
        setInventoryOpen(true);
      },
      onOpenMerchant: (kind) => {
        engineRef.current?.keys.clear();
        if (engineRef.current) {
          engineRef.current.mouseLeftDown = false;
          engineRef.current.torchFocusActive = false;
        }
        setInventoryOpen(false);
        setMapOpen(false);
        setActiveChestKey(null);
        setActiveCraftingStation(null);
        setMerchantKind(kind);
      },
      onGameOver: () => {
        setInventoryOpen(false);
        setMapOpen(false);
        setMerchantKind(null);
        setActiveChestKey(null);
        setActiveCraftingStation(null);
        setPhase(GamePhase.GAME_OVER);
      },
    });
    engineRef.current.keyBindings = keyBindings;
    if (import.meta.env.DEV) {
      (window as unknown as { __GAME_ENGINE__?: GameEngine }).__GAME_ENGINE__ = engineRef.current;
    }
  }

  const clearInputs = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.keys.clear();
    engine.mouseLeftDown = false;
    engine.mouseRightJustPressed = false;
    engine.torchFocusActive = false;
  }, []);

  const startNewGame = useCallback(async () => {
    const engine = engineRef.current!;
    setLoadError(null);
    setIsLoadingSave(true);
    try {
      engine.initNewWorld();
      await engine.saveNowAsync();
      setSaveSummary(await getSaveSummaryAsync());
      setInventoryOpen(false);
      setMapOpen(false);
      setMerchantKind(null);
      setActiveChestKey(null);
      setActiveCraftingStation(null);
      setPhase(GamePhase.PLAYING);
    } finally {
      setIsLoadingSave(false);
    }
  }, []);

  const continueGame = useCallback(async () => {
    const engine = engineRef.current!;
    if (isLoadingSave) return;
    setLoadError(null);
    setIsLoadingSave(true);
    try {
      const ok = await engine.loadSavedWorldAsync();
      if (!ok) {
        const res = engine.getLastLoadResult();
        setSaveSummary(await getSaveSummaryAsync());
        if (res?.status === 'CORRUPTED_V3') {
          setLoadError(
            `IndexedDB上のv3セーブデータが破損しているため読み込めません（${res.error}）。元のセーブへ自動フォールバックしません。`
          );
          return;
        }
        if (res?.status === 'CORRUPTED_V2') {
          setLoadError(
            `IndexedDB上のv2セーブデータが破損しているため読み込めません（${res.error}）。元のv1セーブへ自動フォールバックしません。`
          );
          return;
        }
        if (res?.status === 'MIGRATION_FAILED') {
          setLoadError(
            `旧セーブから新形式への移行に失敗しました（${res.error}）。元のセーブデータは保持されています。`
          );
          return;
        }
        engine.initNewWorld();
        await engine.saveNowAsync();
      }
      setInventoryOpen(false);
      setMapOpen(false);
      setMerchantKind(null);
      setActiveChestKey(null);
      setActiveCraftingStation(null);
      setPhase(GamePhase.PLAYING);
    } finally {
      setIsLoadingSave(false);
    }
  }, [isLoadingSave]);

  const handleRecoverFromV1 = useCallback(async () => {
    const engine = engineRef.current!;
    if (isLoadingSave) return;
    setLoadError(null);
    setIsLoadingSave(true);
    try {
      const ok = saveSummary?.corruptedV3
        ? await engine.recoverFromCorruptedV3Async()
        : await engine.recoverFromCorruptedV2Async();
      setSaveSummary(await getSaveSummaryAsync());
      if (ok) {
        setInventoryOpen(false);
        setMapOpen(false);
        setMerchantKind(null);
        setActiveChestKey(null);
        setActiveCraftingStation(null);
        setPhase(GamePhase.PLAYING);
      } else {
        const res = engine.getLastLoadResult();
        setLoadError(
          res && 'error' in res
            ? `バックアップからの復旧に失敗しました（${res.error}）。`
            : '復旧可能なバックアップが見つかりませんでした。'
        );
      }
    } finally {
      setIsLoadingSave(false);
    }
  }, [isLoadingSave, saveSummary?.corruptedV3]);

  const handleDiscardCorruptedV2 = useCallback(async () => {
    const engine = engineRef.current!;
    if (isLoadingSave) return;
    setLoadError(null);
    setIsLoadingSave(true);
    try {
      if (saveSummary?.corruptedV3) {
        await engine.discardCorruptedV3Async();
      } else {
        await engine.discardCorruptedV2Async();
      }
      setSaveSummary(await getSaveSummaryAsync());
    } finally {
      setIsLoadingSave(false);
    }
  }, [isLoadingSave, saveSummary?.corruptedV3]);

  // Main animation loop & canvas resize
  useEffect(() => {
    if (phase === GamePhase.TITLE) return;

    const canvas = canvasRef.current;
    const engine = engineRef.current!;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener('resize', resize);

    let lastTime = performance.now();
    let rafId = 0;

    const loop = (now: number) => {
      const dt = (now - lastTime) / 1000;
      lastTime = now;

      const effectivePhase =
        phaseRef.current === GamePhase.PLAYING &&
        !inventoryOpenRef.current &&
        !mapOpenRef.current &&
        !merchantOpenRef.current
          ? GamePhase.PLAYING
          : GamePhase.PAUSED;

      engine.update(dt, effectivePhase, canvas.width, canvas.height);
      if (phaseRef.current === GamePhase.PLAYING && effectivePhase === GamePhase.PAUSED) {
        engine.tickBackgroundFurnaces(dt);
      }
      engine.render(ctx, canvas.width, canvas.height);
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [phase]);

  // Save on page hide/unload/visibility hidden
  useEffect(() => {
    const handleLifecycleSave = () => {
      if (phaseRef.current !== GamePhase.TITLE && engineRef.current) {
        engineRef.current.saveNow();
      }
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        handleLifecycleSave();
      }
    };
    window.addEventListener('beforeunload', handleLifecycleSave);
    window.addEventListener('pagehide', handleLifecycleSave);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.removeEventListener('beforeunload', handleLifecycleSave);
      window.removeEventListener('pagehide', handleLifecycleSave);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  // Global Keyboard Shortcuts (respecting custom KeyBindings & modal isolation)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const engine = engineRef.current!;
      const kb = keyBindingsRef.current;
      if (phaseRef.current === GamePhase.TITLE) return;

      // Always prevent browser focus shifting on Tab during gameplay
      if (e.code === 'Tab' || e.code === kb.inventory) {
        e.preventDefault();
      }

      // If InventoryModal or MerchantModal is open, its own capture listener handles shortcuts
      if (inventoryOpenRef.current || merchantOpenRef.current) return;

      // Map open: M or Esc closes map
      if (mapOpenRef.current) {
        if (e.code === kb.map || e.code === kb.menu || e.code === 'Escape') {
          e.preventDefault();
          setMapOpen(false);
        } else if (e.code === kb.inventory) {
          e.preventDefault();
          setMapOpen(false);
          clearInputs();
          setActiveChestKey(null);
          setActiveCraftingStation(null);
          setInitialRightTab('EQUIP');
          setInventoryOpen(true);
        }
        return;
      }

      // Game Menu (Esc)
      if (e.code === kb.menu || e.code === 'Escape') {
        e.preventDefault();
        if (phaseRef.current === GamePhase.PLAYING) {
          clearInputs();
          setPhase(GamePhase.PAUSED);
        } else if (phaseRef.current === GamePhase.PAUSED) {
          setPhase(GamePhase.PLAYING);
        }
        return;
      }

      // Wall verification scene (dev-mode only): switch patterns with number keys
      if (devModeEnabled && canUseDevMode()) {
        const patternMap: Record<string, 'none' | 'single' | 'horizontal' | 'vertical' | 'l-shape' | 'chunk-boundary'> = {
          Digit1: 'single',
          Digit2: 'horizontal',
          Digit3: 'vertical',
          Digit4: 'l-shape',
          Digit5: 'chunk-boundary',
          Digit0: 'none',
        };
        const target = patternMap[e.code];
        if (target !== undefined) {
          e.preventDefault();
          engine.setupWallVerification(target);
          return;
        }
      }

      if (phaseRef.current !== GamePhase.PLAYING) return;

      // Inventory toggle (Tab)
      if (e.code === kb.inventory) {
        e.preventDefault();
        clearInputs();
        setActiveChestKey(null);
        setActiveCraftingStation(null);
        setInitialRightTab('EQUIP');
        setInventoryOpen(true);
        return;
      }

      // Map toggle (M)
      if (e.code === kb.map) {
        e.preventDefault();
        clearInputs();
        setMapOpen(true);
        return;
      }

      // Interact with object / crop (E)
      if (e.code === kb.interact && !e.repeat) {
        e.preventDefault();
        engine.interactAtCursorOrNearby();
        return;
      }

      // Offhand use (Space)
      if (e.code === kb.offhand && !e.repeat) {
        e.preventDefault();
        engine.useOffhand();
        return;
      }

      // Torch Focus hold (Left Shift)
      if (e.code === kb.torchFocus) {
        e.preventDefault();
        engine.torchFocusActive = true;
        return;
      }

      // Hotbar 1..9, 0
      const hotbarCodes = [
        kb.hotbar1,
        kb.hotbar2,
        kb.hotbar3,
        kb.hotbar4,
        kb.hotbar5,
        kb.hotbar6,
        kb.hotbar7,
        kb.hotbar8,
        kb.hotbar9,
        kb.hotbar10,
      ];
      const hbIdx = hotbarCodes.indexOf(e.code);
      if (hbIdx >= 0) {
        e.preventDefault();
        engine.player.selectedHotbar = hbIdx;
        engine.emitHud();
        return;
      }

      // Movement keys
      engine.keys.add(e.code);
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const engine = engineRef.current;
      if (!engine) return;
      engine.keys.delete(e.code);
      if (e.code === keyBindingsRef.current.torchFocus) {
        engine.torchFocusActive = false;
      }
    };

    const onBlur = () => {
      clearInputs();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [clearInputs]);

  const renderMinimap = useCallback((minimapCanvas: HTMLCanvasElement) => {
    engineRef.current?.renderMinimap(minimapCanvas);
  }, []);

  const renderWorldMap = useCallback(
    (mapCanvas: HTMLCanvasElement, cx: number, cy: number, zoom: number) => {
      engineRef.current?.renderWorldMap(mapCanvas, cx, cy, zoom);
    },
    []
  );

  const handleSelectHotbar = useCallback((idx: number) => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.player.selectedHotbar = idx;
    engine.emitHud();
  }, []);

  const handleManualSave = useCallback(async (): Promise<boolean | 'DEBUG_PROTECTED'> => {
    const engine = engineRef.current;
    if (!engine) return false;
    if (engine.debugItemsGrantedInSession) {
      return 'DEBUG_PROTECTED';
    }
    const ok = await engine.saveNowAsync();
    setSaveSummary(await getSaveSummaryAsync());
    return ok;
  }, []);

  const handleToggleDevMode = useCallback(() => {
    if (!canUseDevMode()) return;
    setDevModeState((prev) => {
      const next = !prev;
      setDevModeEnabled(next);
      if (!next) {
        setActiveChestKey((curr) => {
          if (curr === DEBUG_CHEST_KEY) {
            setInventoryOpen(false);
            return null;
          }
          return curr;
        });
        engineRef.current?.purgeDebugItemsFromSession();
      } else {
        engineRef.current?.emitHud();
      }
      return next;
    });
  }, []);

  const handleToggleMute = useCallback(() => {
    sound.muted = !sound.muted;
    setIsMuted(sound.muted);
  }, []);

  const handleUpdateKeyBindings = useCallback((next: KeyBindings) => {
    setKeyBindings(next);
    saveKeyBindings(next);
  }, []);

  const handleReturnToTitle = useCallback(() => {
    setInventoryOpen(false);
    setMapOpen(false);
    setMerchantKind(null);
    setActiveChestKey(null);
    setActiveCraftingStation(null);
    engineRef.current?.setActiveStationTile(null);
    setLoadError(null);
    setPhase(GamePhase.TITLE);
    void getSaveSummaryAsync().then((summary) => setSaveSummary(summary));
  }, []);

  if (phase === GamePhase.TITLE) {
    return (
      <TitleScreen
        saveSummary={saveSummary}
        isLoadingSave={isLoadingSave}
        loadError={loadError}
        onContinue={() => {
          void continueGame();
        }}
        onNewGame={() => {
          void startNewGame();
        }}
        onRecoverFromV1={() => {
          void handleRecoverFromV1();
        }}
        onDiscardCorruptedV2={() => {
          void handleDiscardCorruptedV2();
        }}
        canToggleDevMode={canUseDevMode()}
        devModeEnabled={devModeEnabled}
        onToggleDevMode={handleToggleDevMode}
      />
    );
  }

  const engine = engineRef.current!;
  const isDebugChestOpen =
    activeChestKey === DEBUG_CHEST_KEY && devModeEnabled && canUseDevMode();
  const rawChest =
    !isDebugChestOpen && activeChestKey && engine.world?.chests[activeChestKey]
      ? engine.world.chests[activeChestKey]
      : null;
  const activeChest: ChestData | null = rawChest
    ? { key: rawChest.key, slots: [...rawChest.slots] }
    : null;

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#06070b]">
      <canvas
        ref={canvasRef}
        className="block w-full h-full cursor-crosshair"
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          engine.mouseScreenX = e.clientX - rect.left;
          engine.mouseScreenY = e.clientY - rect.top;
        }}
        onMouseDown={(e) => {
          if (phase !== GamePhase.PLAYING || inventoryOpen || mapOpen || merchantKind !== null) return;
          const rect = e.currentTarget.getBoundingClientRect();
          engine.mouseScreenX = e.clientX - rect.left;
          engine.mouseScreenY = e.clientY - rect.top;
          if (e.button === 0) {
            engine.mouseLeftDown = true;
          } else if (e.button === 2) {
            engine.mouseRightJustPressed = true;
          }
        }}
        onMouseUp={(e) => {
          if (e.button === 0) {
            engine.mouseLeftDown = false;
          }
        }}
        onMouseLeave={() => {
          engine.mouseLeftDown = false;
        }}
        onWheel={(e) => {
          if (phase !== GamePhase.PLAYING || inventoryOpen || mapOpen || merchantKind !== null) return;
          // Mouse wheel down -> next item, mouse wheel up -> previous item
          const dir = e.deltaY > 0 ? 1 : -1;
          engine.player.selectedHotbar = (engine.player.selectedHotbar + dir + 10) % 10;
          engine.emitHud();
        }}
        onContextMenu={(e) => e.preventDefault()}
      />

      {hud && (
        <GameHUD
          hud={hud}
          keyBindings={keyBindings}
          hideDuringModal={inventoryOpen || mapOpen || merchantKind !== null}
          renderMinimap={renderMinimap}
          onSelectHotbar={handleSelectHotbar}
          onUseOffhand={() => engine.useOffhand()}
          onOpenInventory={(tab?: 'EQUIP' | 'SKILLS') => {
            clearInputs();
            setMapOpen(false);
            setMerchantKind(null);
            setActiveChestKey(null);
            setActiveCraftingStation(null);
            engine.setActiveStationTile(null);
            setInitialRightTab(tab ?? 'EQUIP');
            setInventoryOpen(true);
          }}
          onOpenMap={() => {
            clearInputs();
            setInventoryOpen(false);
            setMerchantKind(null);
            engine.setActiveStationTile(null);
            setMapOpen(true);
          }}
          onOpenMenu={() => {
            clearInputs();
            setInventoryOpen(false);
            setMapOpen(false);
            setMerchantKind(null);
            engine.setActiveStationTile(null);
            setPhase(GamePhase.PAUSED);
          }}
        />
      )}

      {inventoryOpen && hud && (
        <InventoryModal
          hud={hud}
          chestData={activeChest}
          isDebugChestOpen={isDebugChestOpen}
          onGrantDebugItem={(itemId, count) => engine.grantDebugChestItem(itemId, count)}
          craftingStation={activeCraftingStation}
          initialRightTab={initialRightTab}
          keyBindings={keyBindings}
          onClose={() => {
            setInventoryOpen(false);
            setActiveChestKey(null);
            setActiveCraftingStation(null);
            engine.setActiveStationTile(null);
          }}
          onSetSlot={(idx, slot) => engine.setSlot(idx, slot)}
          onShiftMove={(idx, chestKey, furnaceKey, cookingPotKey, salvageKey) =>
            engine.shiftMoveSlot(idx, chestKey, furnaceKey, cookingPotKey, salvageKey)
          }
          onSetFurnaceInputSlot={(key, slot) => engine.setFurnaceInputSlot(key, slot)}
          onSetFurnaceOutputSlot={(key, slot) => engine.setFurnaceOutputSlot(key, slot)}
          onShiftCollectFurnaceOutput={(key) => engine.shiftCollectFurnaceOutput(key)}
          onShiftCollectFurnaceInput={(key) => engine.shiftCollectFurnaceInput(key)}
          onSetCookingPotInputSlot={(key, slotIdx, slot) =>
            engine.setCookingPotInputSlot(key, slotIdx, slot)
          }
          onSetCookingPotOutputSlot={(key, slot) => engine.setCookingPotOutputSlot(key, slot)}
          onShiftCollectCookingPotOutput={(key) => engine.shiftCollectCookingPotOutput(key)}
          onShiftCollectCookingPotInput={(key, slotIdx) =>
            engine.shiftCollectCookingPotInput(key, slotIdx)
          }
          onInsertCookingRecipe={(key, recipeKey) =>
            engine.insertRecipeToCookingPot(key, recipeKey)
          }
          onSetSalvageSlot={(key, slotIdx, slot) => engine.setSalvageSlot(key, slotIdx, slot)}
          onShiftCollectSalvageSlot={(key, slotIdx) =>
            engine.shiftCollectSalvageSlot(key, slotIdx)
          }
          onExecuteSalvage={(key) => engine.executeSalvage(key)}
          onRepairItem={(target) => engine.repairItemAtStation(target)}
          onReinforceItem={(target) => engine.reinforceItemAtStation(target)}
          onToggleLock={(idx) => engine.toggleSlotLock(idx)}
          onDeleteSlot={(idx) => engine.trashSlotItem(idx)}
          onSetTrashedItem={(slot) => engine.setTrashedItem(slot)}
          onSortInventory={() => engine.sortInventory()}
          onQuickStack={() => engine.quickStackToNearbyChests()}
          onUseSlot={(idx) => engine.useInventorySlot(idx)}
          onUnequip={(slotKey: EquipmentSlotKey) => engine.unequipSlot(slotKey)}
          onSetEquipmentSlot={(
            slotKey: EquipmentSlotKey,
            itemId: ItemId | null,
            meta?: EquipItemMeta
          ) => engine.setEquipmentSlot(slotKey, itemId, meta)}
          onSetPouchSlot={(pouchIdx: PouchIndex, itemId: ItemId | null) =>
            engine.setPouchSlot(pouchIdx, itemId)
          }
          onUnequipPouchSlot={(pouchIdx: PouchIndex) => engine.unequipPouchSlot(pouchIdx)}
          onSetPouchInventorySlot={(pouchIdx: PouchIndex, slotIdx: number, slot: InventorySlot | null) =>
            engine.setPouchInventorySlot(pouchIdx, slotIdx, slot)
          }
          onShiftMoveToPouch={(invIdx: number, pouchIdx: PouchIndex) =>
            engine.shiftMoveToPouch(invIdx, pouchIdx)
          }
          onShiftMoveFromPouch={(pouchIdx: PouchIndex, slotIdx: number) =>
            engine.shiftMoveFromPouch(pouchIdx, slotIdx)
          }
          onSwitchLoadout={(idx: 0 | 1 | 2) => engine.switchLoadout(idx)}
          onCraft={(r: CraftRecipe) => engine.craftRecipe(r)}
          onActivateBossStatue={(station, source, cursorItemId) =>
            engine.activateBossStatue(station, source, cursorItemId)
          }
          onUnlockTalent={(skillId, nodeId) => engine.unlockTalentNode(skillId, nodeId)}
          onResetSkill={(skillId) => engine.resetSkillTalents(skillId)}
          onUnlockPetSkill={(skillId: PetSkillId) => engine.unlockPetSkill(skillId)}
          onResetPetSkills={() => engine.resetPetSkills()}
          onRenamePet={(name: string) => engine.renamePet(name)}
          onToggleSoul={(soulId: SoulId) => engine.toggleSoulActive(soulId)}
          onTransferFromChest={(key, chestIdx) => engine.transferFromChest(key, chestIdx)}
          onSortChest={(key) => engine.sortChest(key)}
          onQuickStackToChest={(key) => engine.quickStackToSpecificChest(key)}
          onSetChestSlot={(chestKey, chestIdx, slot: InventorySlot | null) => {
            const chest = engine.world.chests[chestKey];
            if (chest) {
              chest.slots[chestIdx] = slot ? cloneInventorySlot(slot) : null;
              engine.emitHud();
            }
          }}
          onReturnCursorItem={(slot: InventorySlot) => {
            engine.returnOrDropItem(slot);
          }}
        />
      )}

      {mapOpen && hud && (
        <MapModal
          playerX={engine.player.x}
          playerY={engine.player.y}
          worldWidth={hud.worldWidth ?? 640}
          worldHeight={hud.worldHeight ?? 640}
          worldMinX={hud.worldMinX}
          worldMinY={hud.worldMinY}
          worldMaxX={hud.worldMaxX}
          worldMaxY={hud.worldMaxY}
          dynamicWorldBounds={hud.dynamicWorldBounds}
          scannedBosses={hud.scannedBosses}
          keyBindings={keyBindings}
          renderWorldMap={renderWorldMap}
          onTogglePin={(tx, ty) => {
            engine.toggleMapPin(tx, ty);
            engine.emitHud();
          }}
          onClose={() => setMapOpen(false)}
        />
      )}

      {merchantKind !== null && hud && (
        <MerchantModal
          hud={hud}
          merchantKind={merchantKind}
          keyBindings={keyBindings}
          onBuyOffer={(offerId) => engine.buyMerchantOffer(offerId, merchantKind)}
          onClose={() => setMerchantKind(null)}
        />
      )}

      {(phase === GamePhase.PAUSED || phase === GamePhase.GAME_OVER) && (
        <PauseMenu
          isGameOver={phase === GamePhase.GAME_OVER}
          isMuted={isMuted}
          keyBindings={keyBindings}
          onUpdateKeyBindings={handleUpdateKeyBindings}
          onResume={() => setPhase(GamePhase.PLAYING)}
          onRespawn={() => {
            engine.respawnPlayer();
            setPhase(GamePhase.PLAYING);
          }}
          onManualSave={handleManualSave}
          onToggleMute={handleToggleMute}
          onReturnToTitle={handleReturnToTitle}
          canToggleDevMode={canUseDevMode()}
          devModeEnabled={devModeEnabled}
          onToggleDevMode={handleToggleDevMode}
        />
      )}
    </div>
  );
}
