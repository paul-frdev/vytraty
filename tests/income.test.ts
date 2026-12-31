import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { incomeIn, incomeSource, recordedAtOnce, regularToUpdate } from '../src/lib/income'
import { incomeSchema } from '../src/lib/schemas'
import type { Income, RegularIncome } from '../src/lib/types'

beforeEach(() => { vi.useFakeTimers({ now: new Date('2027-01-19T12:00:00') }) })
afterEach(() => { vi.useRealTimers() })

const entry = (received_on: string, over: Partial<Income> = {}): Income => ({ id: received_on, source: 'Зарплата', amount_kop: 100, comment: null, received_on, regular_id: 'g1', ...over })
const regular: RegularIncome = { id: 'g1', source: 'Зарплата', amount_kop: 100, comment: null, start_date: '2026-11-05', occurrences: 3, next_due: '2027-02-05' }

describe('надходження', () => {
  it('беруться лише за вибраний місяць', () => {
    const list = [entry('2027-01-01'), entry('2027-01-31'), entry('2026-12-31'), entry('2027-02-01'), entry('2026-01-10')]
    expect(incomeIn(list, { y: 2027, m: 0 }).map((i) => i.id)).toEqual(['2027-01-01', '2027-01-31'])
  })

  it('невідоме джерело лишається зі своєю назвою', () => {
    expect(incomeSource('Зарплата').icon).toBe('💼')
    expect(incomeSource('Оренда')).toEqual({ name: 'Оренда', icon: null, color: null })
  })

  it('скільки запише щомісячне одразу: від дати до сьогодні', () => {
    expect(['2027-01-20', '2027-01-19', '2026-12-19', '2026-12-20'].map(recordedAtOnce)).toEqual([0, 1, 2, 1])
  })

  it('питає про наступні лише після зміни суми останнього запису', () => {
    expect(regularToUpdate([regular], entry('2027-01-05'), 200)).toBe(regular)
    expect(regularToUpdate([regular], entry('2027-01-05'), 100)).toBeNull()
    expect(regularToUpdate([regular], entry('2026-12-05'), 200)).toBeNull()
    expect(regularToUpdate([regular], entry('2027-01-05', { regular_id: null }), 200)).toBeNull()
    expect(regularToUpdate([], entry('2027-01-05'), 200)).toBeNull()
  })

  it('майбутня дата можлива лише для щомісячного', () => {
    const form = { amount: '24000', source: 'Зарплата', date: '2027-01-20', monthly: false, comment: '' }
    expect(incomeSchema.safeParse(form).success).toBe(false)
    expect(incomeSchema.safeParse({ ...form, monthly: true }).success).toBe(true)
    expect(incomeSchema.safeParse({ ...form, date: '2027-01-19' }).success).toBe(true)
    expect(incomeSchema.safeParse({ ...form, date: '2027-01-19', amount: '0' }).success).toBe(false)
  })
})
