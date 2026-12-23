import { beforeEach, describe, expect, it, vi } from 'vitest'

const fake = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import('./fakeSupabase').createFakeSupabase> }))
vi.mock('../src/lib/supabase', async () => {
  const { createFakeSupabase } = await import('./fakeSupabase')
  fake.db = createFakeSupabase()
  return { supabase: fake.db.client, isConfigured: true }
})

const { listAllExpenses } = await import('../src/lib/api')

const fill = (n: number) => { fake.db.tables.expenses = Array.from({ length: n }, (_, i) => ({ id: `e${String(i).padStart(5, '0')}` })) }

beforeEach(() => fake.db.reset())

describe('усі витрати для пошуку за весь час', () => {
  it.each([[1000, 2500, 3], [1000, 1000, 1], [500, 1200, 3], [1000, 0, 1]])('ліміт сервера %i рядків, витрат %i: запитів %i, нічого не губиться', async (limit, total, requests) => {
    fill(total)
    fake.db.limitRows(limit)
    const rows = await listAllExpenses()
    expect(rows).toHaveLength(total)
    expect(new Set(rows.map((r) => r.id)).size).toBe(total)
    expect(fake.db.calls).toHaveLength(requests)
  })
  it('помилка на другій сторінці не видається за повний список', async () => {
    fill(1500)
    fake.db.limitRows(1000)
    fake.db.passNext()
    fake.db.failNext({ message: 'відмова' })
    await expect(listAllExpenses()).rejects.toThrow('відмова')
  })
})
