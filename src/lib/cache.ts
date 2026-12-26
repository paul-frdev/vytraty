import { supabase } from './supabase'

/**
 * Last data loaded from the server, kept on the device so the app still shows
 * the list, summaries and budgets without internet. Cleared on sign-out.
 */
const PREFIX = 'vytraty.cache.'
const MONTHS_KEPT = 24
const SERVICE_WORKER_CACHE = 'supabase-data' // same name as in vite.config.ts

// Off after sign-out, so a request that was still running cannot save its answer on the device.
let writable = true

export function allowCache(): void {
  writable = true
}

export function readCache<T>(key: string): T | undefined {
  try {
    const raw = localStorage.getItem(PREFIX + key)
    return raw === null ? undefined : (JSON.parse(raw) as T)
  } catch {
    return undefined
  }
}

export function writeCache(key: string, value: unknown): void {
  if (!writable) return
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value))
    if (key.startsWith('month.')) pruneMonths()
    if (key.startsWith('week.')) pruneWeeks(key)
  } catch {
    // Storage full or blocked: the cache is only a convenience.
  }
}

/** Keeps only the most recent months so the cache cannot grow without limit. */
function pruneMonths() {
  const months = Object.keys(localStorage).filter((k) => k.startsWith(PREFIX + 'month.')).sort()
  for (const k of months.slice(0, Math.max(0, months.length - MONTHS_KEPT))) localStorage.removeItem(k)
}

/** Only the current week is ever shown. */
function pruneWeeks(current: string) {
  for (const k of Object.keys(localStorage)) if (k.startsWith(PREFIX + 'week.') && k !== PREFIX + current) localStorage.removeItem(k)
}

const OWNER_KEY = 'vytraty.owner'

/** Id of the account whose data is on this device; null after sign-out. */
export function deviceOwner(): string | null {
  try {
    return localStorage.getItem(OWNER_KEY)
  } catch {
    return null
  }
}

export function setDeviceOwner(userId: string): void {
  localStorage.setItem(OWNER_KEY, userId)
}

/** Copies of server answers that the service worker keeps for offline use. */
export function clearServerCopies(): void {
  if (typeof caches !== 'undefined') void caches.delete(SERVICE_WORKER_CACHE).catch(() => undefined)
}

export function clearCache(): void {
  clearServerCopies()
  for (const k of Object.keys(localStorage)) if (k.startsWith(PREFIX)) localStorage.removeItem(k)
}

supabase.auth.onAuthStateChange((event) => {
  if (event !== 'SIGNED_OUT') return
  writable = false
  clearCache()
})
