import { deleteAllPushSubscriptions } from './api'
import { allowCache, clearCache, clearServerCopies, deviceOwner, setDeviceOwner } from './cache'
import { confirmDialog } from './confirm'
import { flushPending, getPending, savesSettled } from './offline'
import { disablePush } from './push'
import { supabase } from './supabase'

/** The word the person types to confirm deleting the account. */
export const DELETE_WORD = 'видалити'

export function deleteConfirmed(typed: string): boolean {
  return typed.trim().toLowerCase() === DELETE_WORD
}

/** Clears everything the app keeps on this device for the account. */
export function clearLocalData(): void {
  clearCache()
  for (const k of Object.keys(localStorage)) if (k.startsWith('vytraty.')) localStorage.removeItem(k)
}

/**
 * Called whenever a session appears, before any data is read: whatever another account
 * left on this device (for example, after its session expired) is removed first.
 */
export function claimDevice(userId: string): void {
  allowCache()
  try {
    const owner = deviceOwner()
    if (owner === userId) return
    clearServerCopies()
    // No owner: a device from before this check, or after a normal sign-out. Unsent changes are kept.
    if (owner) {
      clearLocalData()
      void disablePush().catch(() => undefined)
    }
    setDeviceOwner(userId)
  } catch {
    // Storage blocked: nothing is kept on the device anyway.
  }
}

/** Waits for a request, but not longer than a few seconds: signing out must not hang on a bad connection. */
async function briefly(p: Promise<unknown>): Promise<void> {
  await Promise.race([p.catch(() => undefined), new Promise((r) => setTimeout(r, 5000))])
}

/**
 * Signs out and removes this account's data from the device: saved copies, unsent changes, notifications.
 * Asks first if some changes could not be sent. Returns an error message, or null (also when cancelled).
 */
export async function signOut(scope: 'local' | 'global'): Promise<string | null> {
  // An expense being saved right now either reaches the server or joins the queue, and is then counted below.
  await briefly(savesSettled())
  if (getPending().length > 0) await briefly(flushPending())
  const unsent = getPending().length
  if (unsent > 0 && !(await confirmDialog({
    title: 'Вийти без надсилання змін?',
    text: `Не надіслано змін: ${unsent}. Після виходу вони зникнуть із пристрою.`,
    confirmLabel: 'Вийти',
    danger: true,
  }))) return null
  if (scope === 'global') await briefly(deleteAllPushSubscriptions())
  await briefly(disablePush())
  const { error } = await supabase.auth.signOut({ scope })
  // A local sign-out always ends the session on this device, even if the server did not answer.
  if (error && scope === 'global') return 'Не вдалося вийти на всіх пристроях. Перевірте інтернет і спробуйте ще раз.'
  clearLocalData()
  return null
}

function message(e: { message?: string; code?: string }): string {
  const m = (e.message ?? '').toLowerCase()
  if (e.code === 'PGRST202' || m.includes('could not find the function') || m.includes('delete_my_account')) {
    return 'Видалення ще не налаштовано: виконайте supabase/migrations/0006_delete_account.sql у Supabase → SQL Editor.'
  }
  if (m.includes('failed to fetch') || m.includes('network')) return 'Немає з\'єднання з сервером. Спробуйте, коли буде інтернет.'
  return e.message || 'Не вдалося видалити акаунт.'
}

/**
 * Deletes the signed-in account and all its data on the server (migration 0006),
 * then clears this device and signs out. Returns an error message, or null on success.
 */
export async function deleteAccount(): Promise<string | null> {
  // Stop push on this device while the session still works; the server row goes with the account anyway.
  await disablePush().catch(() => undefined)
  const { error } = await supabase.rpc('delete_my_account')
  if (error) return message(error)
  clearLocalData()
  // The session no longer exists on the server: sign out only here.
  await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined)
  return null
}
