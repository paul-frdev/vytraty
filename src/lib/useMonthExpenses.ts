import { useEffect, useMemo, useState } from 'react'
import { listExpenses } from './api'
import { monthRange } from './dates'
import type { YM } from './month'
import { onPendingChange, pendingAsExpenses } from './offline'
import type { Expense } from './types'

/** Loads one month of expenses; bump `reloadKey` to refetch. */
export function useMonthExpenses(ym: YM, reloadKey = 0) {
  const [expenses, setExpenses] = useState<Expense[]>([])
  const [loadedKey, setLoadedKey] = useState('')
  const [error, setError] = useState('')
  const [pendingTick, setPendingTick] = useState(0)
  const key = `${ym.y}-${ym.m}-${reloadKey}`

  useEffect(() => onPendingChange(() => setPendingTick((t) => t + 1)), [])

  useEffect(() => {
    let cancelled = false
    const [from, to] = monthRange(ym.y, ym.m)
    listExpenses(from, to)
      .then((rows) => { if (!cancelled) { setExpenses(rows); setError('') } })
      .catch((e: Error) => { if (!cancelled) { setExpenses([]); setError(e.message) } })
      .finally(() => { if (!cancelled) setLoadedKey(key) })
    return () => { cancelled = true }
  }, [ym.y, ym.m, key])

  // Queued offline expenses count too, shown first.
  const merged = useMemo(() => {
    void pendingTick
    const [from, to] = monthRange(ym.y, ym.m)
    const pending = pendingAsExpenses(from, to).filter((p) => !expenses.some((e) => e.id === p.id))
    if (pending.length === 0) return expenses
    return [...pending, ...expenses].sort((a, b) => b.spent_on.localeCompare(a.spent_on) || b.created_at.localeCompare(a.created_at))
  }, [expenses, pendingTick, ym.y, ym.m])

  return { expenses: merged, loading: loadedKey !== key, error }
}
