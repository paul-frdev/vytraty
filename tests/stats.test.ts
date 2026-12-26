import { describe, expect, it } from 'vitest'
import { budgetSpent, budgetStatus, budgetWarnings, byCategory, compareMonths, dailyAllowance, forecastMonth, NO_CATEGORY, plural, spentFor, splitRecurring, totalKop, upToDay } from '../src/lib/stats'
import type { Budget } from '../src/lib/types'

const e = (amount_kop: number, category_id: string | null) => ({ amount_kop, category_id })
const budget = (id: string, category_id: string | null, limit: number, warn = 80): Budget => ({ id, category_id, monthly_limit_kop: limit, warn_at_percent: warn })

const month = [e(10050, 'food'), e(4950, 'food'), e(20000, 'rent'), e(1000, null)]

describe('підсумки місяця', () => {
  it('сума в копійках без похибок', () => {
    expect(totalKop(month)).toBe(36000)
    expect(totalKop([])).toBe(0)
    expect(totalKop([e(10, 'a'), e(20, 'a')])).toBe(30) // 0,10 + 0,20 = 0,30 рівно
  })
  it('розподіл за категоріями, без категорії окремо', () => {
    expect(Object.fromEntries(byCategory(month))).toEqual({ food: 15000, rent: 20000, [NO_CATEGORY]: 1000 })
  })
})

describe('порівняння з минулим місяцем', () => {
  it('береться лише частина місяця до вказаного дня включно', () => {
    const days = ['2026-11-01', '2026-11-23', '2026-11-24', '2026-11-30'].map((spent_on) => ({ spent_on }))
    expect(upToDay(days, 23)).toEqual(days.slice(0, 2))
    expect(upToDay(days, null)).toEqual(days)
  })
  it('більше, менше, стільки ж', () => {
    expect(compareMonths(15000, 10000)).toEqual({ diff: 5000, pct: 50 })
    expect(compareMonths(7500, 10000)).toEqual({ diff: -2500, pct: 25 })
    expect(compareMonths(10000, 10000)).toEqual({ diff: 0, pct: 0 })
  })
  it('без витрат минулого місяця відсотка немає', () => {
    expect(compareMonths(5000, 0)).toEqual({ diff: 5000, pct: null })
  })
  it('відсоток округлюється до цілого', () => {
    expect(compareMonths(10001, 30000).pct).toBe(67)
  })
})

describe('бюджет', () => {
  it('загальний ліміт рахує всі витрати, ліміт категорії лише свою', () => {
    expect(spentFor(month, null)).toBe(36000)
    expect(spentFor(month, 'food')).toBe(15000)
    expect(spentFor(month, 'missing')).toBe(0)
  })
  it('рівні: норма, попередження, перевищено', () => {
    const b = budget('1', null, 100000, 80)
    expect(budgetStatus(50000, b)).toEqual({ pct: 50, level: 'ok', left: 50000 })
    expect(budgetStatus(80000, b)).toEqual({ pct: 80, level: 'warn', left: 20000 })
    expect(budgetStatus(100000, b)).toEqual({ pct: 100, level: 'over', left: 0 })
    expect(budgetStatus(125000, b)).toEqual({ pct: 125, level: 'over', left: -25000 })
  })
  it('поріг попередження можна змінити', () => {
    expect(budgetStatus(50000, budget('1', null, 100000, 50)).level).toBe('warn')
    expect(budgetStatus(99000, budget('1', null, 100000, 100)).level).toBe('ok')
  })
  it('попередження лише для близьких до межі, найповніші першими', () => {
    const budgets = [budget('all', null, 40000), budget('food', 'food', 10000), budget('rent', 'rent', 100000)]
    const w = budgetWarnings(budgets, month, null)
    expect(w.map((x) => [x.b.id, x.pct])).toEqual([['food', 150], ['all', 90]])
  })
})

describe('тижневий ліміт', () => {
  const weekly: Budget = { ...budget('w', 'food', 10000), period: 'week' }
  const week = [e(9000, 'food'), e(5000, 'rent')]
  it('рахує тиждень, а не місяць; місячні ліміти лишаються на місяці', () => {
    expect(budgetSpent(weekly, month, week)).toBe(9000)
    expect(budgetSpent(budget('m', 'food', 10000), month, week)).toBe(15000)
    expect(budgetWarnings([weekly, budget('all', null, 40000)], month, week).map((x) => [x.b.id, x.pct])).toEqual([['w', 90], ['all', 90]])
  })
  it('без даних тижня (інший місяць або ще завантажується) не попереджає', () => {
    expect(budgetSpent(weekly, month, null)).toBeNull()
    expect(budgetWarnings([weekly], month, null)).toEqual([])
  })
})

describe('скільки можна на день', () => {
  it('залишок мінус майбутні платежі ділиться на дні, що лишилися', () => {
    expect(dailyAllowance(1000000, 560000, 120000, 10)).toEqual({ free: 320000, perDay: 32000 })
    expect(dailyAllowance(1000000, 0, 0, 1)).toEqual({ free: 1000000, perDay: 1000000 })
  })
  it('копійки округлюються вниз', () => {
    expect(dailyAllowance(10000, 0, 0, 3).perDay).toBe(3333)
  })
  it('коли нічого не лишилось, на день нуль', () => {
    expect(dailyAllowance(100000, 90000, 10000, 5)).toEqual({ free: 0, perDay: 0 })
    expect(dailyAllowance(100000, 90000, 30000, 5)).toEqual({ free: -20000, perDay: 0 })
  })
})

describe('plural', () => {
  it.each([[1, 'день'], [2, 'дні'], [4, 'дні'], [5, 'днів'], [11, 'днів'], [12, 'днів'], [14, 'днів'], [21, 'день'], [22, 'дні'], [25, 'днів'], [111, 'днів']])('%i %s', (n, word) => {
    expect(plural(n, 'день', 'дні', 'днів')).toBe(word)
  })
})

describe('регулярні платежі окремо від решти', () => {
  it('рахує записане з платежів і все інше', () => {
    expect(splitRecurring([{ amount_kop: 900000, recurring_id: 'r' }, { amount_kop: 5000 }, { amount_kop: 7000, recurring_id: null }])).toEqual({ recurring: 900000, rest: 12000 })
    expect(splitRecurring([])).toEqual({ recurring: 0, rest: 0 })
  })
})

describe('прогноз на кінець місяця', () => {
  const daily = Array.from({ length: 10 }, () => ({ amount_kop: 10000 }))

  it('продовжує звичайний темп і додає ще не списане', () => {
    expect(forecastMonth(daily, 10, 30, 0)).toBe(300000)
    expect(forecastMonth(daily, 10, 30, 50000)).toBe(350000)
  })
  it('регулярні платежі, оренда за період і велика разова покупка рахуються один раз', () => {
    expect(forecastMonth([...daily, { amount_kop: 900000, recurring_id: 'r' }], 10, 30, 0)).toBe(1200000)
    expect(forecastMonth([...daily, { amount_kop: 900000, period_end: '2027-01-31' }], 10, 30, 0)).toBe(1200000)
    expect(forecastMonth([...daily, { amount_kop: 1400000 }], 10, 30, 0)).toBe(1700000)
  })
  it('мовчить на початку місяця, в останній день і без звичайних витрат', () => {
    expect(forecastMonth(daily, 6, 30, 0)).toBeNull()
    expect(forecastMonth(daily, 7, 30, 0)).not.toBeNull()
    expect(forecastMonth(daily, 30, 30, 0)).toBeNull()
    expect(forecastMonth([{ amount_kop: 900000, recurring_id: 'r' }], 10, 30, 0)).toBeNull()
  })
})
