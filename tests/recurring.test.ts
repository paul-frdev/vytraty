import { afterEach, describe, expect, it, vi } from 'vitest'
import { chargesUntil, daysUntil, dueLabel, monthlyKop, plannedThisMonth, recurringDate, resumePatch, upcoming } from '../src/lib/recurring'
import type { RecurringPayment } from '../src/lib/types'

afterEach(() => { vi.useRealTimers() })

const payment = (over: Partial<RecurringPayment> = {}): RecurringPayment => ({
  id: 'r1', title: 'Netflix', amount_kop: 29900, category_id: null, frequency: 'monthly',
  start_date: '2026-01-31', occurrences: 0, next_due: '2026-01-31', remind_days_before: 2, active: true, ...over,
})

describe('дати регулярних платежів', () => {
  it('31 число в коротших місяцях переходить на останній день', () => {
    const dates = [0, 1, 2, 3, 12, 13].map((n) => recurringDate('2026-01-31', 'monthly', n))
    expect(dates).toEqual(['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30', '2027-01-31', '2027-02-28'])
  })
  it('щотижня і щороку, зокрема 29 лютого', () => {
    expect(recurringDate('2026-12-28', 'weekly', 1)).toBe('2027-01-04')
    expect(recurringDate('2028-02-29', 'yearly', 1)).toBe('2029-02-28')
    expect(recurringDate('2028-02-29', 'yearly', 4)).toBe('2032-02-29')
  })
  it('скільки списань минуло до дати', () => {
    expect(chargesUntil('2026-01-15', 'monthly', '2026-01-14')).toBe(0)
    expect(chargesUntil('2026-01-15', 'monthly', '2026-01-15')).toBe(1)
    expect(chargesUntil('2026-01-15', 'monthly', '2026-12-17')).toBe(12)
  })
  it('середня сума на місяць', () => {
    expect(monthlyKop({ amount_kop: 12000, frequency: 'weekly' })).toBe(52000)
    expect(monthlyKop({ amount_kop: 120000, frequency: 'yearly' })).toBe(10000)
    expect(monthlyKop({ amount_kop: 29900, frequency: 'monthly' })).toBe(29900)
  })
})

describe('ще спишеться цього місяця', () => {
  const day = '2026-12-10'
  it('лише до кінця місяця і лише активні', () => {
    const list = [
      payment({ id: 'a', amount_kop: 100, start_date: '2026-12-31', next_due: '2026-12-31' }),
      payment({ id: 'b', amount_kop: 1000, start_date: '2027-01-01', next_due: '2027-01-01' }),
      payment({ id: 'c', amount_kop: 10000, start_date: '2026-12-20', next_due: '2026-12-20', active: false }),
    ]
    expect(plannedThisMonth(list, [], day)).toBe(100)
    expect(plannedThisMonth([], [], day)).toBe(0)
  })
  it('щотижневий платіж рахується стільки разів, скільки спишеться', () => {
    const r = payment({ amount_kop: 100, frequency: 'weekly', start_date: '2026-12-01', occurrences: 2, next_due: '2026-12-15' })
    expect(plannedThisMonth([r], [], day)).toBe(300) // 15, 22, 29
  })
  it('сьогоднішнє й прострочене враховано, але не двічі, якщо витрата вже записана', () => {
    const r = payment({ amount_kop: 100, start_date: day, next_due: day })
    expect(plannedThisMonth([r], [], day)).toBe(100)
    expect(plannedThisMonth([r], [{ recurring_id: 'r1', spent_on: day }], day)).toBe(0)
    expect(plannedThisMonth([r], [{ recurring_id: 'other', spent_on: day }], day)).toBe(100)
    expect(plannedThisMonth([r], [], '2026-12-15')).toBe(100)
  })
  it('списання минулого місяця не входить у цей', () => {
    const r = payment({ amount_kop: 100, start_date: '2026-11-20', next_due: '2026-11-20' })
    expect(plannedThisMonth([r], [], day)).toBe(100) // лише 20 грудня
  })
})

describe('нагадування', () => {
  it('днів до дати і підписи', () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 30, 9) })
    expect(daysUntil('2027-01-02')).toBe(3)
    expect(dueLabel('2026-12-30')).toBe('сьогодні')
    expect(dueLabel('2026-12-31')).toBe('завтра')
    expect(dueLabel('2027-01-02')).toBe('через 3 дні')
    expect(dueLabel('2027-01-04')).toBe('через 5 днів')
    expect(dueLabel('2027-01-20')).toBe('20 січня')
  })
  it('показує лише активні платежі у вікні нагадування', () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 17, 9) })
    const list = [
      payment({ id: 'soon', next_due: '2026-12-19' }),
      payment({ id: 'later', next_due: '2026-12-25' }),
      payment({ id: 'paused', next_due: '2026-12-18', active: false }),
      payment({ id: 'silent', next_due: '2026-12-18', remind_days_before: null }),
      payment({ id: 'past', next_due: '2026-12-16' }),
    ]
    expect(upcoming(list).map((r) => r.id)).toEqual(['soon'])
  })
  it('після паузи пропущені списання не записуються', () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 17, 9) })
    const r = payment({ start_date: '2026-06-10', occurrences: 2, next_due: '2026-08-10', active: false })
    expect(resumePatch(r)).toEqual({ active: true, occurrences: 7, next_due: '2027-01-10' })
  })
})
