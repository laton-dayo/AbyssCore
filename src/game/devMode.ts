const DEV_MODE_STORAGE_KEY = 'abyssal_core_dev_mode_v1';

export function canUseDevMode(): boolean {
  return Boolean(import.meta.env?.DEV);
}

export function isDevModeEnabled(): boolean {
  if (!canUseDevMode()) return false;
  try {
    const raw = localStorage.getItem(DEV_MODE_STORAGE_KEY);
    return raw !== 'false';
  } catch {
    return true;
  }
}

export function setDevModeEnabled(enabled: boolean): boolean {
  if (!canUseDevMode()) return false;
  try {
    localStorage.setItem(DEV_MODE_STORAGE_KEY, enabled ? 'true' : 'false');
    return true;
  } catch {
    return false;
  }
}
