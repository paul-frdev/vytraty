import { normalize, soundKey } from './search'
import type { Expense } from './types'

/** Store of an expense: the comment up to the first « · » («Сільпо · Apple Pay» → «Сільпо»). Null when there is no comment. */
export function merchantName(comment: string | null): string | null {
  return comment?.split(' · ')[0].trim() || null
}

/** Same store, different spelling: «Сільпо», «СІЛЬПО» and «SILPO» share a key. Expenses without a name share ''. */
export function merchantKey(comment: string | null): string {
  const name = merchantName(comment)
  if (!name || name === 'Без назви') return '' // «Без назви» is what Apple Pay records without a store
  const key = soundKey(name)
  // Short sound keys match by chance, so those names are compared as written.
  return key.length >= 4 ? key : `=${normalize(name) || name}`
}

export interface MerchantTotal { key: string; name: string; total: number; count: number }

/** Totals per store, largest first. The name is the spelling of the first (newest) expense. */
export function byMerchant(expenses: Pick<Expense, 'amount_kop' | 'comment'>[]): MerchantTotal[] {
  const m = new Map<string, MerchantTotal>()
  for (const e of expenses) {
    const key = merchantKey(e.comment)
    const row = m.get(key)
    if (row) { row.total += e.amount_kop; row.count++ }
    else m.set(key, { key, name: merchantName(e.comment) ?? 'Без назви', total: e.amount_kop, count: 1 })
  }
  return [...m.values()].sort((a, b) => b.total - a.total)
}
