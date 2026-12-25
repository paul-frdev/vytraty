/** Colour theme chosen in «Особистий кабінет»; 'system' follows the device setting. */
export type Theme = 'system' | 'light' | 'dark'

// Not a "vytraty." key on purpose: those are erased on sign-out, while the theme belongs to the device, not to the account.
// index.html reads the same key to colour the page before the app loads: keep the two in step.
const KEY = 'vytraty-theme'
const DARK = '(prefers-color-scheme: dark)'

export function readTheme(): Theme {
  try {
    const saved = localStorage.getItem(KEY)
    return saved === 'light' || saved === 'dark' ? saved : 'system'
  } catch {
    return 'system'
  }
}

/** Colours the page; index.css takes the dark colours from data-theme="dark". */
export function applyTheme(theme: Theme): void {
  const dark = theme === 'dark' || (theme === 'system' && window.matchMedia(DARK).matches)
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
}

export function saveTheme(theme: Theme): void {
  try {
    if (theme === 'system') localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, theme)
  } catch {
    // Storage blocked: the theme lasts until the page is closed.
  }
  applyTheme(theme)
}

/** Follows the device when it switches between light and dark while the app is open. */
export function watchSystemTheme(): void {
  window.matchMedia(DARK).addEventListener('change', () => applyTheme(readTheme()))
}
