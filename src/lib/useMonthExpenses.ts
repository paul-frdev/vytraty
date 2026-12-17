import { useEffect, useMemo, useState } from 'react'
import { listExpenses } from './api'
import { readCache, writeCache } from './cache'
import { monthRange } from './dates'
import type { YM } from './month'
import { isNetworkError, onPendingChange, withPending } from './offline'
import type { Expense } from './types'

const cacheKey = ({ y, m }: YM) => `month.${y}-${String(m + 1).padStart(2, '0')}`

/**
 * Loads one month of expenses; bump `reloadKey` to refetch.
 * The last copy saved on the device is shown at once and while offline.
 */
export function useMonthExpenses(ym: YM, reloadKey = 0) {
  const monthKey = cacheKey(ym)
  const [state, setState] = useState<{ month: string; rows: Expense[] | undefined; loaded: string; error: string }>(
    () => ({ month: monthKey, rows: readCache<Expense[]>(monthKey), loaded: '', error: '' }),
  )
  const [pendingTick, setPendingTick] = useState(0)
  const key = `${monthKey}-${reloadKey}`

  // Switching month: show that month's saved copy right away (render-time reset, no flash of the old month).
  if (state.month !== monthKey) setState({ month: monthKey, rows: readCache<Expense[]>(monthKey), loaded: '', error: '' })

  useEffect(() => onPendingChange(() => setPendingTick((t) => t + 1)), [])

  useEffect(() => {
    let cancelled = false
    const [from, to] = monthRange(ym.y, ym.m)
    listExpenses(from, to)
      .then((rows) => {
        writeCache(monthKey, rows)
        if (!cancelled) setState({ month: monthKey, rows, loaded: key, error: '' })
      })
      .catch((e: Error) => {
        if (cancelled) return
        // Offline: keep the saved copy without an error (the app already shows the offline banner).
        const offline = isNetworkError(e)
        setState((s) => ({ ...s, rows: s.rows ?? (offline ? [] : undefined), loaded: key, error: offline ? '' : e.message }))
      })
    return () => { cancelled = true }
  }, [ym.y, ym.m, monthKey, key])

  const server = state.month === monthKey ? state.rows : undefined
  const expenses = useMemo(() => {
    void pendingTick
    const [from, to] = monthRange(ym.y, ym.m)
    return withPending(server ?? [], from, to)
  }, [server, pendingTick, ym.y, ym.m])

  // `loading` is only true when there is nothing to show yet, so the saved copy replaces the skeleton.
  return { expenses, loading: server === undefined && state.loaded !== key, error: state.error }
}
