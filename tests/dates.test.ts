import { afterEach, describe, expect, it, vi } from 'vitest'
import { dayTitle, monthEnd, monthRange, monthStart, monthTitle, periodTitle, toIsoDate } from '../src/lib/dates'
import { monthProgress, shiftYM } from '../src/lib/month'
import { parseDate } from '../src/lib/parse'

afterEach(() => { vi.useRealTimers() })

describe('межі місяця', () => {
  it('грудень закінчується 1 січня наступного року (кінець не включно)', () => {
    expect(monthRange(2026, 11)).toEqual(['2026-12-01', '2027-01-01'])
  })
  it('витрата 31 грудня потрапляє в грудень, а 1 січня вже ні', () => {
    const [from, to] = monthRange(2026, 11)
    const inMonth = (d: string) => d >= from && d < to
    expect(inMonth('2026-12-31')).toBe(true)
    expect(inMonth('2027-01-01')).toBe(false)
    expect(inMonth('2026-11-30')).toBe(false)
  })
  it('лютий у звичайний і високосний рік', () => {
    expect(monthEnd('2026-02-10')).toBe('2026-02-28')
    expect(monthEnd('2028-02-10')).toBe('2028-02-29')
    expect(monthStart('2026-02-17')).toBe('2026-02-01')
  })
  it('перехід між роками в перемикачі місяців', () => {
    expect(shiftYM({ y: 2026, m: 11 }, 1)).toEqual({ y: 2027, m: 0 })
    expect(shiftYM({ y: 2027, m: 0 }, -1)).toEqual({ y: 2026, m: 11 })
    expect(shiftYM({ y: 2026, m: 5 }, -18)).toEqual({ y: 2024, m: 11 })
  })
  it('перехід на літній час не зсуває дату', () => {
    expect(toIsoDate(new Date(2026, 2, 29))).toBe('2026-03-29')
    expect(toIsoDate(new Date(2026, 9, 25))).toBe('2026-10-25')
  })
})

describe('назви', () => {
  it('назва місяця з великої літери, без «р.»', () => {
    expect(monthTitle(2026, 11)).toBe('Грудень 2026')
  })
  it('період у межах місяця і через межу', () => {
    expect(periodTitle('2026-12-01', '2026-12-31')).toMatch(/^1–31 груд/)
    expect(periodTitle('2026-12-15', '2027-01-14')).toMatch(/^15 груд\.? – 14 січ/)
  })
  it('сьогодні і вчора', () => {
    vi.useFakeTimers({ now: new Date(2027, 0, 1, 10) })
    expect(dayTitle('2027-01-01')).toBe('Сьогодні, 1 січня')
    expect(dayTitle('2026-12-31')).toBe('Вчора, 31 грудня')
    expect(dayTitle('2026-12-30')).toBe('30 грудня 2026')
  })
})

describe('monthProgress (темп бюджету)', () => {
  it('поточний, минулий і майбутній місяць', () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 17, 12) })
    expect(monthProgress({ y: 2026, m: 11 })).toEqual({ days: 31, passed: 17 })
    expect(monthProgress({ y: 2026, m: 10 })).toEqual({ days: 30, passed: 30 })
    expect(monthProgress({ y: 2027, m: 1 })).toEqual({ days: 28, passed: 0 })
  })
})

describe('parseDate (імпорт CSV)', () => {
  it('ISO і дд.мм.рррр', () => {
    expect(parseDate('2026-12-31')).toBe('2026-12-31')
    expect(parseDate('2026-12-31T10:00:00Z')).toBe('2026-12-31')
    expect(parseDate('31.12.2026')).toBe('2026-12-31')
    expect(parseDate(' 1.2.2026 ')).toBe('2026-02-01')
  })
  it('незрозуміле повертає порожньо', () => {
    for (const s of ['', '31/12/2026', 'вчора', '12.2026']) expect(parseDate(s)).toBe('')
  })
})
