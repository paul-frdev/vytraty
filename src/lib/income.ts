import { chargesUntil, recurringDate } from './recurring'
import { today } from './dates'
import type { YM } from './month'
import type { Category, Income, RegularIncome } from './types'

type Source = Pick<Category, 'name' | 'icon' | 'color'>

/** Where money comes from. Stored by name, so a renamed one would leave older entries without its icon. */
export const INCOME_SOURCES: Source[] = [
  { name: 'Зарплата', icon: '💼', color: '#0f766e' },
  { name: 'Підробіток', icon: '🛠️', color: '#1d4ed8' },
  { name: 'Переказ', icon: '💳', color: '#7c3aed' },
  { name: 'Подарунок', icon: '🎁', color: '#be123c' },
  { name: 'Продаж', icon: '📦', color: '#a16207' },
  { name: 'Інше', icon: '💰', color: '#475569' },
]

export const incomeSource = (name: string): Source => INCOME_SOURCES.find((s) => s.name === name) ?? { name, icon: null, color: null }

/** Entries received in one month. */
export function incomeIn(list: Income[], { y, m }: YM): Income[] {
  const month = `${y}-${String(m + 1).padStart(2, '0')}-`
  return list.filter((i) => i.received_on.startsWith(month))
}

/** How many entries a monthly income starting on `date` records at once: 0 when it is still ahead. */
export const recordedAtOnce = (date: string) => chargesUntil(date, 'monthly', today())

/**
 * The monthly income whose next entries may need the amount just given to one of its entries, or null when there is
 * nothing to ask. Same rule as paymentToUpdate in lib/recurring.ts: only the last entry says something about the next.
 */
export function regularToUpdate(list: RegularIncome[], entry: Income, newKop: number): RegularIncome | null {
  if (!entry.regular_id || newKop === entry.amount_kop) return null
  const r = list.find((x) => x.id === entry.regular_id)
  if (!r || r.amount_kop === newKop) return null
  return entry.received_on > recurringDate(r.start_date, 'monthly', r.occurrences - 2) ? r : null
}
