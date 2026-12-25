import { merchantKey, merchantName } from './merchants'
import { mainPart } from './splits'
import type { Category, Expense } from './types'

/** The category Apple Pay purchases get when nothing better is known (same rule as ingest_expense in SQL). */
export const OTHER_NAME = 'Інше'

export function otherCategory(categories: Category[]): Category | undefined {
  return categories.find((c) => c.name === OTHER_NAME && !c.archived)
}

/** Recorded by the Apple Pay automation: «Магазин · Apple Pay…». */
export function isAuto(e: Pick<Expense, 'comment'>): boolean {
  return e.comment?.split(' · ')[1]?.trim() === 'Apple Pay'
}

export interface UnsortedShop { key: string; name: string; total: number; last: string; expenses: Expense[] }

/**
 * Shops with automatic purchases left in «Інше» (or without a category), most purchases first.
 * Each comes with all its purchases there, typed by hand too: they move together.
 * Purchases without a shop name are skipped, since nothing can be remembered for them.
 */
export function unsortedShops(expenses: Expense[], otherId: string | undefined): UnsortedShop[] {
  const shops = new Map<string, UnsortedShop>()
  for (const e of expenses) {
    if (e.recurring_id || (e.category_id !== null && e.category_id !== otherId)) continue
    const key = merchantKey(e.comment)
    if (!key) continue
    const shop = shops.get(key)
    if (shop) {
      shop.expenses.push(e)
      shop.total += mainPart(e)
      if (e.spent_on > shop.last) shop.last = e.spent_on
    } else shops.set(key, { key, name: merchantName(e.comment)!, total: mainPart(e), last: e.spent_on, expenses: [e] })
  }
  return [...shops.values()]
    .filter((s) => s.expenses.some(isAuto))
    .sort((a, b) => b.expenses.length - a.expenses.length || b.total - a.total)
}

const written = (e: Expense) => merchantName(e.comment)?.toLowerCase()

/**
 * Category the next Apple Pay purchase in the shop will get: that of its last recorded purchase, as in ingest_expense.
 * The server compares names as written, so spellings can differ; null when they do not agree or nothing is known.
 */
export function nextCategoryId(shop: UnsortedShop, expenses: Expense[], categories: Category[]): string | null {
  const usable = new Set(categories.filter((c) => !c.archived).map((c) => c.id))
  const next = new Set<string | null>()
  for (const name of new Set(shop.expenses.filter(isAuto).map(written))) {
    let last: Expense | undefined
    for (const e of expenses) {
      if (written(e) === name && e.category_id && usable.has(e.category_id) && (!last || e.created_at > last.created_at)) last = e
    }
    next.add(last?.category_id ?? null)
  }
  return next.size === 1 ? [...next][0] : null
}

/* Shops the person decided to leave in «Інше», kept on this device. */
const KEPT_KEY = 'vytraty.keptInOther'

export function readKept(): string[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(KEPT_KEY) ?? '[]')
    return Array.isArray(list) ? list.filter((k) => typeof k === 'string') : []
  } catch {
    return []
  }
}

export function setKept(key: string, kept: boolean): string[] {
  const list = readKept().filter((k) => k !== key)
  if (kept) list.push(key)
  try { localStorage.setItem(KEPT_KEY, JSON.stringify(list)) } catch { /* storage blocked: nothing to remember */ }
  return list
}
