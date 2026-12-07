/**
 * Shared theme & settings synchronization across all Flow Suite keep-alive views.
 */
const listeners = new Set();

export function resolveEffectiveTheme(theme) {
  if (theme === 'system') {
    const prefersDark =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-color-scheme: dark)')?.matches;
    return prefersDark ? 'dark' : 'light';
  }
  return theme === 'dark' ? 'dark' : 'light';
}

export function applyGlobalTheme(theme) {
  document.documentElement.dataset.theme = resolveEffectiveTheme(theme);
}

export function onSharedSettingsChange(fn) {
  if (typeof fn !== 'function') return () => {};
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function broadcastSharedSettingsChange(patch) {
  if (patch?.theme) {
    applyGlobalTheme(patch.theme);
  }
  for (const fn of listeners) {
    try {
      fn(patch);
    } catch {
      // Ignore listener errors
    }
  }
}
