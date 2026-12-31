import { useCallback, useEffect, useMemo, useState } from 'react'
import { listExpenses } from './api'
import { readCache, writeCache } from './cache'
import { monthRange, today, weekRange } from './dates'
import type { YM } from './month'
import { isNetworkError, onPendingChange, withPending } from './offline'
import type { Expense } from './types'

const cacheKey = ({ y, m }: YM) => `month.${y}-${String(m + 1).padStart(2, '0')}`

/** Loads one month of expenses; bump `reloadKey` to refetch. */
export function useMonthExpenses(ym: YM, reloadKey = 0) {
  const [from, to] = monthRange(ym.y, ym.m)
  return useExpenses(cacheKey(ym), from, to, reloadKey, true)
}

/** Said instead of quietly skipping the weekly limits. */
export const WEEK_FAILED = 'Поточний тиждень не завантажився, тому тижневі ліміти можуть бути неточними.'

/** This week, Monday to Sunday: it can begin in the month before or end in the next one. Not requested unless `enabled`. */
export function useWeekExpenses(enabled: boolean, reloadKey = 0) {
  const [from, to] = weekRange(today())
  return useExpenses(`week.${from}`, from, to, reloadKey, enabled)
}

/**
 * Expenses dated from `from` up to, not including, `to`.
 * The last copy saved on the device is shown at once and while offline.
 */
function useExpenses(rangeKey: string, from: string, to: string, reloadKey: number, enabled: boolean) {
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState<{ range: string; rows: Expense[] | undefined; loaded: string; error: string }>(
    () => ({ range: rangeKey, rows: readCache<Expense[]>(rangeKey), loaded: '', error: '' }),
  )
  const [pendingTick, setPendingTick] = useState(0)
  const key = `${rangeKey}-${reloadKey}-${attempt}`

  // Switching month: show that month's saved copy right away (render-time reset, no flash of the old month).
  if (state.range !== rangeKey) setState({ range: rangeKey, rows: readCache<Expense[]>(rangeKey), loaded: '', error: '' })

  const retry = useCallback(() => setAttempt((n) => n + 1), [])
  useEffect(() => {
    window.addEventListener('online', retry)
    return () => window.removeEventListener('online', retry)
  }, [retry])

  useEffect(() => onPendingChange(() => setPendingTick((t) => t + 1)), [])

  useEffect(() => {
    if (!enabled) return
    let cancelled = false
    listExpenses(from, to)
      .then((rows) => {
        writeCache(rangeKey, rows)
        if (!cancelled) setState({ range: rangeKey, rows, loaded: key, error: '' })
      })
      .catch((e: Error) => {
        if (cancelled) return
        // Offline: keep the saved copy without an error. Without a copy `missing` tells the page that nothing is known.
        setState((s) => ({ ...s, loaded: key, error: isNetworkError(e) ? '' : e.message }))
      })
    return () => { cancelled = true }
  }, [from, to, rangeKey, key, enabled])

  const server = state.range === rangeKey ? state.rows : undefined
  const expenses = useMemo(() => {
    void pendingTick
    return withPending(server ?? [], from, to)
  }, [server, pendingTick, from, to])

  // `loading` is only true when there is nothing to show yet, so the saved copy replaces the skeleton.
  // `missing`: the request failed and there is no copy, so `expenses` has only what waits on this device and its sum says nothing.
  const loading = server === undefined && state.loaded !== key
  return { expenses, loading, missing: enabled && server === undefined && !loading, error: state.error, retry }
}
