import { monthEnd, today } from './dates'
import type { PlannedExpense } from './types'

/**
 * One-off purchases planned for this month or left from earlier. A plan is removed when the purchase is written down
 * or the person drops it, so until then the money is still needed, even after its date or its month has passed.
 */
export function plannedOnceThisMonth(list: Pick<PlannedExpense, 'amount_kop' | 'due_date'>[], from = today()): number {
  const end = monthEnd(from)
  return list.reduce((s, p) => (p.due_date <= end ? s + p.amount_kop : s), 0)
}
