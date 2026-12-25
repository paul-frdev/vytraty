import type { User } from '@supabase/supabase-js'
import { supabase } from './supabase'

/**
 * Date of the newest list in «Що нового» (NEWS in components/Guide.tsx). Whoever has not seen this date gets the popup once,
 * so change it together with the list, and only for changes a person would notice.
 */
export const NEWS_DATE = '2026-12-25'

export type GuideView = 'welcome' | 'tour' | 'news'

// Kept in the account, so another device does not repeat what was already shown. The copy on the device covers a failed save.
const FIELD = 'guide_seen'
const LOCAL_KEY = 'vytraty.guide_seen'

/** What to show at start: the welcome for an account without expenses, the news for the others, or nothing. */
export function guideFor(seen: string | null, hasExpenses: boolean): GuideView | null {
  if (seen !== null) return seen < NEWS_DATE ? 'news' : null
  return hasExpenses ? 'news' : 'welcome'
}

function seenIn(user: User | null | undefined): string | null {
  const value: unknown = user?.user_metadata?.[FIELD]
  return typeof value === 'string' ? value : null
}

function seenHere(): string | null {
  try { return localStorage.getItem(LOCAL_KEY) } catch { return null }
}

/** Decides what to show; nothing without internet, it then waits for the next start. */
export async function pickGuide(user: User): Promise<GuideView | null> {
  const known = [seenIn(user), seenHere()]
  if (known.some((d) => d !== null && d >= NEWS_DATE)) return null
  // The saved session can be older than what another device has marked, so ask the server before showing anything.
  const { data, error } = await supabase.auth.getUser()
  if (error) return null
  const seen = seenIn(data.user) ?? seenHere()
  if (seen !== null) return guideFor(seen, true)
  const { count, error: countError } = await supabase.from('expenses').select('id', { count: 'exact', head: true })
  if (countError || count === null) return null
  return guideFor(null, count > 0)
}

/** Closing either popup marks it: a new person does not need the news of the app they have just met. */
export async function markGuideSeen(): Promise<void> {
  try { localStorage.setItem(LOCAL_KEY, NEWS_DATE) } catch { /* storage blocked: the account still remembers */ }
  await supabase.auth.updateUser({ data: { [FIELD]: NEWS_DATE } }).catch(() => undefined)
}
