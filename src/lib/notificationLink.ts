import { currentYM, shiftYM, type YM } from './month'

export type NotificationTarget = { view: 'recurring' } | { view: 'summary' | 'expenses'; ym: YM }

/**
 * What a tapped notification opens (links are made in api/reminders.ts and public/push-sw.js):
 * /?view=recurring, /?view=summary&month=2026-12 or /?view=expenses&month=2026-12.
 * Without a valid month (not a future one) the summary shows last month, the expenses this month.
 */
export function openedFromNotification(search: string): NotificationTarget | null {
  const params = new URLSearchParams(search)
  const view = params.get('view')
  if (view === 'recurring') return { view }
  if (view !== 'summary' && view !== 'expenses') return null
  const now = currentYM()
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(params.get('month') ?? '')
  const ym = match && { y: Number(match[1]), m: Number(match[2]) - 1 }
  return { view, ym: ym && (ym.y < now.y || (ym.y === now.y && ym.m <= now.m)) ? ym : view === 'summary' ? shiftYM(now, -1) : now }
}
