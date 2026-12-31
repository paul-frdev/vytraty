import { describe, expect, it } from 'vitest'
import { plannedOnceThisMonth } from '../src/lib/planned'
import { plannedSchema } from '../src/lib/schemas'

describe('заплановані витрати', () => {
  it('відкладаються плани цього місяця і ті, що лишилися з минулих, але не майбутні', () => {
    const plan = (due_date: string) => ({ amount_kop: 100, due_date })
    expect(plannedOnceThisMonth([plan('2026-11-30'), plan('2026-12-01'), plan('2026-12-31'), plan('2027-01-01')], '2026-12-26')).toBe(300)
    expect(plannedOnceThisMonth([], '2026-12-26')).toBe(0)
  })
  it('форма: потрібні назва, сума й дата не в минулому', () => {
    const ok = { title: 'Подарунки', amount: '2 000', categoryId: null, date: '2026-12-31' }
    const schema = plannedSchema('2026-12-26')
    expect(schema.safeParse(ok).success).toBe(true)
    for (const bad of [{ title: ' ' }, { amount: '0' }, { amount: 'сто' }, { date: '2026-12-25' }, { date: '' }]) expect(schema.safeParse({ ...ok, ...bad }).success).toBe(false)
  })
})
