import { monthEnd, monthStart, today } from './dates'
import type { PlannedExpense } from './types'

/**
 * One-off purchases planned for this month. A plan whose date has passed still counts until the month ends:
 * it is removed when the purchase is written down, so until then the money is still needed.
 */
export function plannedOnceThisMonth(list: Pick<PlannedExpense, 'amount_kop' | 'due_date'>[], from = today()): number {
  const start = monthStart(from)
  const end = monthEnd(from)
  return list.reduce((s, p) => (p.due_date >= start && p.due_date <= end ? s + p.amount_kop : s), 0)
}
