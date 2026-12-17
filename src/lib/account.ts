import { clearCache } from './cache'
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
