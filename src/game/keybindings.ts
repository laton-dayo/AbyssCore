export type KeyAction =
  | 'moveUp'
  | 'moveDown'
  | 'moveLeft'
  | 'moveRight'
  | 'interact'
  | 'inventory'
  | 'map'
  | 'menu'
  | 'offhand'
  | 'torchFocus'
  | 'sortInventory'
  | 'quickStack'
  | 'lockItem'
  | 'deleteItem'
  | 'hotbar1'
  | 'hotbar2'
  | 'hotbar3'
  | 'hotbar4'
  | 'hotbar5'
  | 'hotbar6'
  | 'hotbar7'
  | 'hotbar8'
  | 'hotbar9'
  | 'hotbar10';

export type KeyBindings = Record<KeyAction, string>;

export const DEFAULT_KEYBINDINGS: KeyBindings = {
  moveUp: 'KeyW',
  moveDown: 'KeyS',
  moveLeft: 'KeyA',
  moveRight: 'KeyD',
  interact: 'KeyE',
  inventory: 'Tab',
  map: 'KeyM',
  menu: 'Escape',
  offhand: 'Space',
  torchFocus: 'ShiftLeft',
  sortInventory: 'KeyR',
  quickStack: 'KeyQ',
  lockItem: 'KeyF',
  deleteItem: 'Delete',
  hotbar1: 'Digit1',
  hotbar2: 'Digit2',
  hotbar3: 'Digit3',
  hotbar4: 'Digit4',
  hotbar5: 'Digit5',
  hotbar6: 'Digit6',
  hotbar7: 'Digit7',
  hotbar8: 'Digit8',
  hotbar9: 'Digit9',
  hotbar10: 'Digit0',
};

export const KEY_ACTION_LABELS: Array<{ action: KeyAction; label: string; group: 'basic' | 'inventory' | 'hotbar' }> = [
  { action: 'moveUp', label: '上移動', group: 'basic' },
  { action: 'moveDown', label: '下移動', group: 'basic' },
  { action: 'moveLeft', label: '左移動', group: 'basic' },
  { action: 'moveRight', label: '右移動', group: 'basic' },
  { action: 'interact', label: 'オブジェクト操作・調べる', group: 'basic' },
  { action: 'offhand', label: '左手装備使用', group: 'basic' },
  { action: 'torchFocus', label: '松明フォーカス (長押し)', group: 'basic' },
  { action: 'inventory', label: 'インベントリ開閉', group: 'basic' },
  { action: 'map', label: 'マップ開閉', group: 'basic' },
  { action: 'menu', label: 'ゲームメニュー', group: 'basic' },
  { action: 'sortInventory', label: 'アイテム整理', group: 'inventory' },
  { action: 'quickStack', label: '付近のチェストへクイックスタック', group: 'inventory' },
  { action: 'lockItem', label: 'アイテムロック切替', group: 'inventory' },
  { action: 'deleteItem', label: '選択アイテム削除', group: 'inventory' },
  { action: 'hotbar1', label: 'ホットバー 1', group: 'hotbar' },
  { action: 'hotbar2', label: 'ホットバー 2', group: 'hotbar' },
  { action: 'hotbar3', label: 'ホットバー 3', group: 'hotbar' },
  { action: 'hotbar4', label: 'ホットバー 4', group: 'hotbar' },
  { action: 'hotbar5', label: 'ホットバー 5', group: 'hotbar' },
  { action: 'hotbar6', label: 'ホットバー 6', group: 'hotbar' },
  { action: 'hotbar7', label: 'ホットバー 7', group: 'hotbar' },
  { action: 'hotbar8', label: 'ホットバー 8', group: 'hotbar' },
  { action: 'hotbar9', label: 'ホットバー 9', group: 'hotbar' },
  { action: 'hotbar10', label: 'ホットバー 10', group: 'hotbar' },
];

const KEYBIND_STORAGE_KEY = 'abyssal_core_keybindings_v1';

export function loadKeyBindings(): KeyBindings {
  try {
    const raw = localStorage.getItem(KEYBIND_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_KEYBINDINGS };
    const parsed = JSON.parse(raw) as Partial<KeyBindings>;
    return { ...DEFAULT_KEYBINDINGS, ...parsed };
  } catch {
    return { ...DEFAULT_KEYBINDINGS };
  }
}

export function saveKeyBindings(kb: KeyBindings) {
  try {
    localStorage.setItem(KEYBIND_STORAGE_KEY, JSON.stringify(kb));
  } catch {
    // ignore
  }
}

export function formatKeyCode(code: string): string {
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  switch (code) {
    case 'Space':
      return 'Space';
    case 'ShiftLeft':
      return '左Shift';
    case 'ShiftRight':
      return '右Shift';
    case 'ControlLeft':
      return '左Ctrl';
    case 'ControlRight':
      return '右Ctrl';
    case 'Tab':
      return 'Tab';
    case 'Escape':
      return 'Esc';
    case 'Delete':
      return 'Delete';
    case 'Backspace':
      return 'Backspace';
    case 'Enter':
      return 'Enter';
    case 'ArrowUp':
      return '↑';
    case 'ArrowDown':
      return '↓';
    case 'ArrowLeft':
      return '←';
    case 'ArrowRight':
      return '→';
    default:
      return code;
  }
}
