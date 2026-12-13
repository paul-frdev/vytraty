import { useEffect, useState } from 'react'
import { listExpenses } from './api'
import { monthRange } from './dates'
import type { YM } from './month'
import type { Expense } from './types'

/** Loads one month of expenses; bump `reloadKey` to refetch. */
export function useMonthExpenses(ym: YM, reloadKey = 0) {
  const [expenses, setExpenses] = useState<Expense[]>([])
  const [loadedKey, setLoadedKey] = useState('')
  const [error, setError] = useState('')
  const key = `${ym.y}-${ym.m}-${reloadKey}`

  useEffect(() => {
    let cancelled = false
    const [from, to] = monthRange(ym.y, ym.m)
    listExpenses(from, to)
      .then((rows) => { if (!cancelled) { setExpenses(rows); setError('') } })
      .catch((e: Error) => { if (!cancelled) { setExpenses([]); setError(e.message) } })
      .finally(() => { if (!cancelled) setLoadedKey(key) })
    return () => { cancelled = true }
  }, [ym.y, ym.m, key])

  return { expenses, loading: loadedKey !== key, error }
}
