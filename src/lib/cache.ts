import { supabase } from './supabase'

/**
 * Last data loaded from the server, kept on the device so the app still shows
 * the list, summaries and budgets without internet. Cleared on sign-out.
 */
const PREFIX = 'vytraty.cache.'
const MONTHS_KEPT = 24

export function readCache<T>(key: string): T | undefined {
  try {
    const raw = localStorage.getItem(PREFIX + key)
    return raw === null ? undefined : (JSON.parse(raw) as T)
  } catch {
    return undefined
  }
}

export function writeCache(key: string, value: unknown): void {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value))
    if (key.startsWith('month.')) pruneMonths()
  } catch {
    // Storage full or blocked: the cache is only a convenience.
  }
}

/** Keeps only the most recent months so the cache cannot grow without limit. */
function pruneMonths() {
  const months = Object.keys(localStorage).filter((k) => k.startsWith(PREFIX + 'month.')).sort()
  for (const k of months.slice(0, Math.max(0, months.length - MONTHS_KEPT))) localStorage.removeItem(k)
}

export function clearCache(): void {
  for (const k of Object.keys(localStorage)) if (k.startsWith(PREFIX)) localStorage.removeItem(k)
}

supabase.auth.onAuthStateChange((event) => {
  if (event === 'SIGNED_OUT') clearCache()
})
