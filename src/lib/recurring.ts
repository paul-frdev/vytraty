import { monthEnd, monthStart, toIsoDate, today } from './dates'
import type { Expense, Frequency, RecurringPayment } from './types'

export const FREQUENCIES: { id: Frequency; label: string; every: string }[] = [
  { id: 'monthly', label: 'Щомісяця', every: 'щомісяця' },
  { id: 'weekly', label: 'Щотижня', every: 'щотижня' },
  { id: 'yearly', label: 'Щороку', every: 'щороку' },
]

export const frequencyLabel = (f: Frequency) => FREQUENCIES.find((x) => x.id === f)?.label ?? f

const parse = (iso: string) => iso.split('-').map(Number) as [number, number, number]

/**
 * Date of the n-th charge counted from the first one; same rule as public.recurring_date in SQL:
 * a month later keeps the day, or the month's last day when it is shorter (31 Jan → 28 Feb → 31 Mar).
 */
export function recurringDate(start: string, frequency: Frequency, n: number): string {
  const [y, m, d] = parse(start)
  if (frequency === 'weekly') return toIsoDate(new Date(y, m - 1, d + 7 * n))
  const months = frequency === 'yearly' ? 12 * n : n
  const lastDay = new Date(y, m - 1 + months + 1, 0).getDate()
  return toIsoDate(new Date(y, m - 1 + months, Math.min(d, lastDay)))
}

/** How many charges from `start` fall on or before `until` (0 when `start` is later). */
export function chargesUntil(start: string, frequency: Frequency, until: string): number {
  let n = 0
  while (n < 400 && recurringDate(start, frequency, n) <= until) n++
  return n
}

/** Whole days from today to `iso` (negative in the past). */
export function daysUntil(iso: string, from = today()): number {
  const [y1, m1, d1] = parse(from)
  const [y2, m2, d2] = parse(iso)
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86_400_000)
}

const dayFmt = new Intl.DateTimeFormat('uk-UA', { day: 'numeric', month: 'long' })
/** "сьогодні", "завтра", "через 3 дні", or "31 грудня". */
export function dueLabel(iso: string): string {
  const days = daysUntil(iso)
  if (days === 0) return 'сьогодні'
  if (days === 1) return 'завтра'
  if (days > 1 && days < 7) return `через ${days} ${days < 5 ? 'дні' : 'днів'}`
  const [y, m, d] = parse(iso)
  return dayFmt.format(new Date(y, m - 1, d))
}

/** Average cost per month: weekly × 52 / 12, yearly / 12. */
export function monthlyKop(r: Pick<RecurringPayment, 'amount_kop' | 'frequency'>): number {
  if (r.frequency === 'weekly') return Math.round((r.amount_kop * 52) / 12)
  if (r.frequency === 'yearly') return Math.round(r.amount_kop / 12)
  return r.amount_kop
}

/** Active payments whose reminder window has started: due within `remind_days_before` days. */
export function upcoming(list: RecurringPayment[]): RecurringPayment[] {
  return list.filter((r) => {
    if (!r.active || r.remind_days_before === null) return false
    const days = daysUntil(r.next_due)
    return days >= 0 && days <= r.remind_days_before
  })
}

/**
 * What active payments will still take from this month: charges from the month's start to its end that are not
 * in `expenses` yet. An overdue charge counts too: it is written down only when the app reaches the server.
 */
export function plannedThisMonth(list: RecurringPayment[], expenses: Pick<Expense, 'recurring_id' | 'spent_on'>[], from = today()): number {
  const start = monthStart(from)
  const end = monthEnd(from)
  const posted = new Set(expenses.filter((e) => e.recurring_id).map((e) => `${e.recurring_id} ${e.spent_on}`))
  let sum = 0
  for (const r of list) {
    if (!r.active) continue
    for (let n = r.occurrences, due = r.next_due; due <= end; due = recurringDate(r.start_date, r.frequency, ++n)) {
      if (due >= start && !posted.has(`${r.id} ${due}`)) sum += r.amount_kop
    }
  }
  return sum
}

/**
 * The payment whose next charges may need the amount just given to one of its expenses (bills differ month to month),
 * or null when there is nothing to ask: the amount did not change, the payment already has it, is paused or deleted,
 * or the expense is an older charge, which says nothing about the next ones.
 */
export function paymentToUpdate(list: RecurringPayment[], expense: Expense, newKop: number): RecurringPayment | null {
  if (!expense.recurring_id || newKop === expense.amount_kop) return null
  const r = list.find((x) => x.id === expense.recurring_id)
  if (!r || !r.active || r.amount_kop === newKop) return null
  // Compared with the charge before the last one, so a last charge moved a few days earlier still counts as the last.
  return expense.spent_on > recurringDate(r.start_date, r.frequency, r.occurrences - 2) ? r : null
}

/** Resuming a paused payment skips the charges it missed: the next one is today or later. */
export function resumePatch(r: RecurringPayment): Pick<RecurringPayment, 'occurrences' | 'next_due' | 'active'> {
  const n = Math.max(r.occurrences, chargesUntil(r.start_date, r.frequency, toIsoDate(new Date(Date.now() - 86_400_000))))
  return { active: true, occurrences: n, next_due: recurringDate(r.start_date, r.frequency, n) }
}
