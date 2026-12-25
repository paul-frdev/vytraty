import { beforeEach, describe, expect, it, vi } from 'vitest'
import { memoryStorage } from './fakeSupabase'
import { expenseMatcher } from '../src/lib/search'
import { mainPart, partsIn, portions } from '../src/lib/splits'
import { byCategory, spentFor, totalKop } from '../src/lib/stats'
import type { Category, Expense } from '../src/lib/types'

const fake = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import('./fakeSupabase').createFakeSupabase> }))
vi.mock('../src/lib/supabase', async () => {
  const { createFakeSupabase } = await import('./fakeSupabase')
  fake.db = createFakeSupabase()
  return { supabase: fake.db.client, isConfigured: true }
})
const { addExpense, flushPending, updateExpense } = await import('../src/lib/offline')
const { unsortedShops } = await import('../src/lib/unsorted')

const cat = (id: string, name: string): Category => ({ id, name, icon: null, color: null, sort_order: 0, archived: false })
const CATS = [cat('food', 'Їжа'), cat('chem', 'Побутова хімія'), cat('other', 'Інше')]
const base = { spent_on: '2026-12-20', created_at: '2026-12-20T10:00:00Z' }
const receipt: Expense = { ...base, id: 'r', amount_kop: 90000, category_id: 'food', comment: 'Сільпо', splits: [{ category_id: 'chem', amount_kop: 18000 }] }
const coffee: Expense = { ...base, id: 'c', amount_kop: 7000, category_id: 'food', comment: 'Кава', splits: null }

describe('поділ чека: підсумки', () => {
  it('900 ₴ в «Їжі», з них 180 ₴ хімія: 720 + 180, загальна сума не змінюється', () => {
    expect(mainPart(receipt)).toBe(72000)
    expect(Object.fromEntries(byCategory([receipt, coffee]))).toEqual({ food: 79000, chem: 18000 })
    expect(totalKop([receipt, coffee])).toBe(97000)
  })
  it('ліміти: загальний рахує весь чек, категорія лише свою частину', () => {
    expect([null, 'food', 'chem', 'other'].map((id) => spentFor([receipt, coffee], id))).toEqual([97000, 79000, 18000, 0])
  })
  it('частина в тій самій категорії, що й чек, зливається з рештою', () => {
    const same = { ...receipt, category_id: 'chem' }
    expect([...portions(same)]).toEqual([['chem', 90000]])
    expect(partsIn([same], 'chem')).toEqual([same])
  })
  it('категорія бачить свою частину, а відкривається весь чек', () => {
    const [part] = partsIn([receipt, coffee], 'chem')
    expect(part).toMatchObject({ id: 'r', amount_kop: 18000, category_id: 'chem' })
    expect(part.whole).toBe(receipt)
    expect(partsIn([receipt, coffee], 'food').map((e) => e.amount_kop)).toEqual([72000, 7000])
    expect(partsIn([receipt], null)).toEqual([])
  })
  it('пошук знаходить чек за назвою категорії та сумою частини', () => {
    expect(['хімія', '180', '900', 'сільпо хімія', 'аптека'].map((q) => expenseMatcher(q, CATS)!(receipt))).toEqual([true, true, true, true, false])
  })
  it('«Розібрати Інше»: рахується лише те, що лишилося в «Інше»', () => {
    const auto = { ...receipt, category_id: 'other', comment: 'Сільпо · Apple Pay' }
    expect(unsortedShops([auto], 'other')[0].total).toBe(72000)
  })
})

describe('поділ чека: збереження', () => {
  const net = { onLine: true }
  beforeEach(() => {
    fake.db.reset()
    net.onLine = true
    vi.stubGlobal('localStorage', memoryStorage())
    vi.stubGlobal('navigator', net)
  })
  const { id: _i, created_at: _c, ...input } = receipt
  const { splits: _s, ...plain } = input

  it('без поділу поле не надсилається, тож застосунок працює й до міграції 0011', async () => {
    await addExpense(plain)
    expect(fake.db.calls[0].payload).not.toHaveProperty('splits')
  })
  it('без інтернету поділ чекає в черзі й надсилається; прибраний поділ стає null', async () => {
    net.onLine = false
    await addExpense(input)
    net.onLine = true
    await flushPending()
    const saved = fake.db.tables.expenses[0] as unknown as Expense
    expect(saved).toMatchObject({ amount_kop: 90000, splits: receipt.splits })
    await updateExpense(saved, { ...input, splits: null })
    expect(fake.db.tables.expenses[0].splits).toBeNull()
  })
})
