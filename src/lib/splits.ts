import type { Expense, Split } from './types'

// A receipt can be split between categories: `splits` are the parts taken out of it, and what remains
// (the whole amount minus the parts) belongs to the expense's own category. The amount is always the whole receipt.

type Divided = Pick<Expense, 'amount_kop' | 'category_id' | 'splits'>

export const MAX_SPLITS = 20 // same limit as in migration 0011

const sum = (splits: Split[]) => splits.reduce((s, p) => s + p.amount_kop, 0)

/** What stays in the expense's own category. */
export function mainPart(e: Pick<Expense, 'amount_kop' | 'splits'>): number {
  return e.amount_kop - sum(e.splits ?? [])
}

/** The expense by category; every category appears once and the amounts add up to the whole receipt. */
export function portions(e: Divided): Map<string | null, number> {
  const m = new Map<string | null, number>([[e.category_id, mainPart(e)]])
  for (const p of e.splits ?? []) m.set(p.category_id, (m.get(p.category_id) ?? 0) + p.amount_kop)
  return m
}

/** An expense as one category sees it: `amount_kop` is only that category's part, `whole` is the real expense (to open or edit). */
export type ExpensePart = Expense & { whole?: Expense }

/** Expenses that have something in the category (null = without one), each with only its part there. */
export function partsIn(expenses: Expense[], categoryId: string | null): ExpensePart[] {
  return expenses.flatMap((e): ExpensePart[] => {
    const kop = portions(e).get(categoryId)
    if (kop === undefined) return []
    return kop === e.amount_kop ? [e] : [{ ...e, amount_kop: kop, category_id: categoryId, splits: null, whole: e }]
  })
}
