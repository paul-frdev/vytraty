import { portions } from './splits'
import type { Budget, Expense } from './types'

/** Key used for expenses without a category in per-category totals. */
export const NO_CATEGORY = '__none__'

/** Sum of amounts in kopiyky. */
export function totalKop(expenses: Pick<Expense, 'amount_kop'>[]): number {
  return expenses.reduce((s, e) => s + e.amount_kop, 0)
}

/** Total per category id (expenses without a category go under NO_CATEGORY); a split receipt counts in each of its categories. */
export function byCategory(expenses: Pick<Expense, 'amount_kop' | 'category_id' | 'splits'>[]): Map<string, number> {
  const m = new Map<string, number>()
  for (const e of expenses) for (const [id, kop] of portions(e)) m.set(id ?? NO_CATEGORY, (m.get(id ?? NO_CATEGORY) ?? 0) + kop)
  return m
}

/** Expenses of a month dated up to `day` inclusive; all of them when `day` is null. */
export function upToDay<E extends Pick<Expense, 'spent_on'>>(expenses: E[], day: number | null): E[] {
  return day === null ? expenses : expenses.filter((e) => Number(e.spent_on.slice(8, 10)) <= day)
}

/** This month vs the previous one: difference in kopiyky and in whole percent (null when there is nothing to compare with). */
export function compareMonths(total: number, prevTotal: number): { diff: number; pct: number | null } {
  const diff = total - prevTotal
  return { diff, pct: prevTotal > 0 ? Math.round((Math.abs(diff) / prevTotal) * 100) : null }
}

/** Spent in one category, or in all of them when `categoryId` is null (the overall limit). */
export function spentFor(expenses: Pick<Expense, 'amount_kop' | 'category_id' | 'splits'>[], categoryId: string | null): number {
  if (categoryId === null) return totalKop(expenses)
  return expenses.reduce((s, e) => s + (portions(e).get(categoryId) ?? 0), 0)
}

/**
 * How much can be spent per day until the month ends, today included, after setting aside `plannedKop`
 * for payments still to come. `perDay` is 0 when nothing is left; `free` is then zero or negative.
 */
export function dailyAllowance(limitKop: number, spentKop: number, plannedKop: number, daysLeft: number): { free: number; perDay: number } {
  const free = limitKop - spentKop - plannedKop
  return { free, perDay: free > 0 ? Math.floor(free / Math.max(1, daysLeft)) : 0 }
}

/** Sum of what regular payments recorded, and of everything else. */
export function splitRecurring(expenses: Pick<Expense, 'amount_kop' | 'recurring_id'>[]): { recurring: number; rest: number } {
  const recurring = totalKop(expenses.filter((e) => e.recurring_id))
  return { recurring, rest: totalKop(expenses) - recurring }
}

/** The first days say too little about the whole month. */
export const FORECAST_FROM_DAY = 7

/**
 * Where the month ends at the current pace, or null when it is too early, the month is over, or there is nothing to go by.
 * Only everyday spending is stretched to the whole month. Regular payments, expenses for a period (rent) and single
 * purchases that make up over a third of the rest happen once, so they are added as they are, like `stillDueKop`.
 */
export function forecastMonth(expenses: Pick<Expense, 'amount_kop' | 'recurring_id' | 'period_end'>[], passed: number, days: number, stillDueKop: number): number | null {
  if (passed < FORECAST_FROM_DAY || passed >= days) return null
  const usual = expenses.filter((e) => !e.recurring_id && !e.period_end)
  const usualTotal = totalKop(usual)
  const everyday = totalKop(usual.filter((e) => e.amount_kop * 3 <= usualTotal))
  if (everyday === 0) return null
  return Math.round(totalKop(expenses) - everyday + (everyday * days) / passed + stillDueKop)
}

export type BudgetLevel = 'ok' | 'warn' | 'over'

/** How full a budget is: whole percent, colour level, and what is left (negative when over the limit). */
export function budgetStatus(spent: number, budget: Pick<Budget, 'monthly_limit_kop' | 'warn_at_percent'>): { pct: number; level: BudgetLevel; left: number } {
  const pct = Math.round((spent / budget.monthly_limit_kop) * 100)
  const level: BudgetLevel = pct >= 100 ? 'over' : pct >= budget.warn_at_percent ? 'warn' : 'ok'
  return { pct, level, left: budget.monthly_limit_kop - spent }
}

type Spent = Pick<Expense, 'amount_kop' | 'category_id' | 'splits'>

/**
 * Spent against a limit in its own period: the shown month, or this week for a weekly limit.
 * null for a weekly limit without `week`: another month is shown, or the week is still loading.
 */
export function budgetSpent(budget: Pick<Budget, 'category_id' | 'period'>, month: Spent[], week: Spent[] | null): number | null {
  if (budget.period !== 'week') return spentFor(month, budget.category_id)
  return week && spentFor(week, budget.category_id)
}

/** Budgets at or past their warning threshold, fullest first. */
export function budgetWarnings<B extends Budget>(budgets: B[], month: Spent[], week: Spent[] | null): { b: B; pct: number }[] {
  return budgets
    .flatMap((b) => {
      const spent = budgetSpent(b, month, week)
      return spent === null ? [] : [{ b, pct: budgetStatus(spent, b).pct }]
    })
    .filter(({ b, pct }) => pct >= b.warn_at_percent)
    .sort((a, b) => b.pct - a.pct)
}

/** Ukrainian plural: 1 день, 2 дні, 5 днів, 11 днів, 21 день. */
export function plural(n: number, one: string, few: string, many: string): string {
  const m10 = n % 10, m100 = n % 100
  if (m10 === 1 && m100 !== 11) return one
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few
  return many
}
