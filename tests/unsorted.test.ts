import { beforeEach, describe, expect, it, vi } from 'vitest'
import { memoryStorage } from './fakeSupabase'
import type { Category, Expense } from '../src/lib/types'

const fake = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import('./fakeSupabase').createFakeSupabase> }))
vi.mock('../src/lib/supabase', async () => {
  const { createFakeSupabase } = await import('./fakeSupabase')
  fake.db = createFakeSupabase()
  return { supabase: fake.db.client, isConfigured: true }
})

const { flushPending, getPending, moveExpenses } = await import('../src/lib/offline')
const { nextCategoryId, otherCategory, readKept, setKept, unsortedShops } = await import('../src/lib/unsorted')

const cat = (id: string, name: string, archived = false): Category => ({ id, name, icon: null, color: null, sort_order: 0, archived })
const CATS = [cat('food', 'Їжа'), cat('other', 'Інше'), cat('old', 'Старе', true)]

let n = 0
const e = (comment: string | null, category_id: string | null = 'other', over: Partial<Expense> = {}): Expense => {
  n++
  return { id: `e${n}`, amount_kop: 1000, category_id, comment, spent_on: '2026-12-10', created_at: `2026-12-10T10:00:${String(n).padStart(2, '0')}Z`, ...over }
}
const net = { onLine: true }

beforeEach(() => {
  n = 0
  net.onLine = true
  fake.db.reset()
  vi.stubGlobal('localStorage', memoryStorage())
  vi.stubGlobal('navigator', net)
})

describe('магазини в «Інше»', () => {
  it('групує автоматичні покупки за магазином, разом із ручними того ж магазину', () => {
    const rows = [
      e('Аврора · Apple Pay', 'other', { spent_on: '2026-11-02' }), e('АВРОРА · Apple Pay · Mono', null, { spent_on: '2026-12-20' }), e('Аврора'),
      e('Rozetka · Apple Pay'),
      e('Сільпо · Apple Pay', 'food'), // already sorted
      e('подарунок'), // typed by hand: «Інше» was the person's own choice
      e('Без назви · Apple Pay'), e(null), // nothing to remember
      e('Rozetka', 'other', { recurring_id: 'r1' }),
    ]
    expect(unsortedShops(rows, 'other').map((s) => [s.name, s.expenses.length, s.total, s.last])).toEqual([
      ['Аврора', 3, 3000, '2026-12-20'],
      ['Rozetka', 1, 1000, '2026-12-10'],
    ])
  })
  it('без категорії «Інше» (перейменована чи в архіві) лишаються покупки без категорії', () => {
    expect(otherCategory([cat('x', 'Інше', true)])).toBeUndefined()
    expect(unsortedShops([e('АТБ · Apple Pay', null), e('WOG · Apple Pay', 'other')], undefined).map((s) => s.name)).toEqual(['АТБ'])
  })
})

describe('куди піде наступна покупка', () => {
  const next = (rows: Expense[]) => nextCategoryId(unsortedShops(rows, 'other')[0], rows, CATS)
  it('туди, де остання записана; архівна категорія не рахується', () => {
    expect(next([e('АТБ · Apple Pay'), e('атб · Apple Pay', 'food'), e('АТБ · Apple Pay', 'old')])).toBe('food')
    expect(next([e('АТБ · Apple Pay', 'food'), e('АТБ · Apple Pay')])).toBe('other')
  })
  it('невідомо, якщо написання назви ведуть у різні категорії', () => {
    expect(next([e('Сільпо · Apple Pay'), e('SILPO · Apple Pay'), e('Silpo', 'food')])).toBeNull()
  })
})

describe('перенесення покупок', () => {
  it('онлайн: один запит, що змінює лише категорію', async () => {
    const rows = [e('АТБ · Apple Pay'), e('АТБ · Apple Pay'), e('WOG · Apple Pay')]
    fake.db.tables.expenses = rows.map((r) => ({ ...r }))
    await moveExpenses(rows.slice(0, 2), 'food')
    expect(fake.db.calls).toEqual([{ table: 'expenses', op: 'update', payload: { category_id: 'food' } }])
    expect(fake.db.tables.expenses.map((r) => r.category_id)).toEqual(['food', 'food', 'other'])
  })
  it('без інтернету й при обриві стає в чергу і надсилається пізніше', async () => {
    const rows = [e('АТБ · Apple Pay'), e('АТБ · Apple Pay')]
    fake.db.tables.expenses = rows.map((r) => ({ ...r }))
    net.onLine = false
    await moveExpenses([rows[0]], 'food')
    expect(getPending().map((p) => [p.op, p.row.category_id])).toEqual([['update', 'food']])
    net.onLine = true
    await flushPending()
    expect(fake.db.tables.expenses[0].category_id).toBe('food')
    fake.db.failNext({ network: true })
    await moveExpenses([rows[1]], 'food')
    await flushPending()
    expect(fake.db.tables.expenses[1].category_id).toBe('food')
    expect(getPending()).toEqual([])
  })
  it('відмову бази показує, а не ховає в чергу', async () => {
    fake.db.failNext({ message: 'відмова' })
    await expect(moveExpenses([e('АТБ · Apple Pay')], 'food')).rejects.toThrow('відмова')
    expect(getPending()).toEqual([])
  })
})

it('рішення «лишити в «Інше»» запам\'ятовується і скасовується', () => {
  setKept('atb', true)
  setKept('atb', true)
  expect(readKept()).toEqual(['atb'])
  expect(setKept('atb', false)).toEqual([])
  localStorage.setItem('vytraty.keptInOther', '{oops')
  expect(readKept()).toEqual([])
})
