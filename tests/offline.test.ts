import { beforeEach, describe, expect, it, vi } from 'vitest'
import { memoryStorage } from './fakeSupabase'
import type { Expense, ExpenseInput } from '../src/lib/types'

const fake = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import('./fakeSupabase').createFakeSupabase> }))
vi.mock('../src/lib/supabase', async () => {
  const { createFakeSupabase } = await import('./fakeSupabase')
  fake.db = createFakeSupabase()
  return { supabase: fake.db.client, isConfigured: true }
})

const offline = await import('../src/lib/offline')
const { addExpense, deleteExpense, flushPending, getPending, isNetworkError, onSynced, errorText, refusedCount, newRow, restoreExpense, savesSettled, updateExpense, withPending } = offline

const net = { onLine: true }
let uuid = 0

beforeEach(() => {
  fake.db.reset()
  net.onLine = true
  uuid = 0
  vi.stubGlobal('localStorage', memoryStorage())
  vi.stubGlobal('navigator', net)
  vi.stubGlobal('crypto', { randomUUID: () => `local-${++uuid}` })
})

const input = (over: Partial<ExpenseInput> = {}): ExpenseInput => ({ amount_kop: 5000, category_id: 'food', spent_on: '2026-12-17', period_end: null, comment: 'кава', ...over })
const onServer = (over: Partial<Expense> = {}): Expense => ({ id: 'srv-1', created_at: '2026-12-10T08:00:00Z', recurring_id: null, ...input({ spent_on: '2026-12-10' }), ...over })
const ops = () => getPending().map((p) => [p.op, p.id, p.error ?? null])

describe('errorText', () => {
  it.each(['TypeError: Failed to fetch', 'Load failed', 'The Internet connection appears to be offline.', 'The network connection was lost.'])('«%s» пояснює українською', (m) => {
    expect(errorText(new Error(m))).toMatch(/^Немає зв'язку/)
  })
  it('інші помилки лишає як є, навіть без інтернету', () => {
    net.onLine = false
    expect(errorText(new Error('Це не файл резервної копії «Витрат».'))).toBe('Це не файл резервної копії «Витрат».')
  })
})

describe('онлайн', () => {
  it('нову витрату можна скасувати: вона збережена з відомим наперед id', async () => {
    const row = newRow(input())
    expect(await addExpense(input(), row)).toBe('saved')
    expect(fake.db.tables.expenses.map((e) => e.id)).toEqual([row.id])
    await deleteExpense(row)
    expect(fake.db.tables.expenses).toEqual([])
  })

  it('зберігає одразу, без черги', async () => {
    expect(await addExpense(input())).toBe('saved')
    expect(getPending()).toEqual([])
    expect(fake.db.tables.expenses).toHaveLength(1)
  })
  it('помилку бази (не мережі) показує, а не ховає в чергу', async () => {
    fake.db.failNext({ message: 'check violation', code: '23514' })
    await expect(addExpense(input())).rejects.toThrow('check violation')
    expect(getPending()).toEqual([])
  })
  it('якщо категорію видалили, зберігає без категорії', async () => {
    fake.db.failNext({ message: 'fk', code: '23503' })
    expect(await addExpense(input())).toBe('saved')
    expect(fake.db.tables.expenses[0].category_id).toBeNull()
  })
})

describe('без інтернету', () => {
  it('ставить у чергу і надсилає, коли зв’язок повертається', async () => {
    net.onLine = false
    expect(await addExpense(input())).toBe('queued')
    expect(await flushPending()).toBe(0)
    expect(ops()).toEqual([['add', 'local-1', null]])

    const synced = vi.fn()
    const off = onSynced(synced)
    net.onLine = true
    expect(await flushPending()).toBe(1)
    off()
    expect(getPending()).toEqual([])
    expect(synced).toHaveBeenCalledWith(1)
    expect(fake.db.tables.expenses[0]).toMatchObject({ id: 'local-1', amount_kop: 5000 })
  })

  it('обрив мережі під час збереження теж ставить у чергу', async () => {
    fake.db.failNext({ network: true })
    expect(await addExpense(input())).toBe('queued')
    expect(ops()).toEqual([['add', 'local-1', null]])
  })

  it('повторне надсилання не створює дубль', async () => {
    net.onLine = false
    await addExpense(input())
    fake.db.tables.expenses = [{ id: 'local-1', amount_kop: 5000 }] // reached the server, but the reply was lost
    net.onLine = true
    await flushPending()
    expect(fake.db.tables.expenses).toHaveLength(1)
  })

  it('редагування ще не надісланої витрати зливається з нею в одну операцію', async () => {
    net.onLine = false
    await addExpense(input())
    const [queued] = withPending([], '2026-12-01', '2027-01-01')
    await updateExpense(queued, input({ amount_kop: 7000 }))
    expect(ops()).toEqual([['add', 'local-1', null]])
    expect(getPending()[0].row.amount_kop).toBe(7000)
  })

  it('видалення ще не надісланої витрати просто прибирає її з черги', async () => {
    net.onLine = false
    await addExpense(input())
    const [queued] = withPending([], '2026-12-01', '2027-01-01')
    await deleteExpense(queued)
    expect(getPending()).toEqual([])
  })

  it('«Повернути» після офлайн-видалення скасовує видалення', async () => {
    net.onLine = false
    const e = onServer()
    await deleteExpense(e)
    expect(ops()).toEqual([['delete', 'srv-1', null]])
    await restoreExpense(e)
    expect(getPending()).toEqual([])
  })

  it('черга не застрягає: відхилену зміну позначає, решту надсилає', async () => {
    net.onLine = false
    await addExpense(input({ comment: 'погана' }))
    await addExpense(input({ comment: 'добра' }))
    net.onLine = true
    fake.db.failNext({ message: 'row violates check', code: '23514' })
    expect(await flushPending()).toBe(1)
    expect(ops()).toEqual([['add', 'local-1', 'row violates check']])
    expect(refusedCount()).toBe(1)
    // A refused change is not retried on its own.
    expect(await flushPending()).toBe(0)
    expect(fake.db.tables.expenses.map((r) => r.comment)).toEqual(['добра'])
  })

  it('черга, стерта під час надсилання (вихід з акаунта), далі не надсилається', async () => {
    net.onLine = false
    await addExpense(input())
    await addExpense(input())
    net.onLine = true
    const sending = flushPending()
    localStorage.removeItem('vytraty.pending-expenses')
    await sending
    expect(fake.db.tables.expenses).toHaveLength(1)
  })

  it('відхилене видалення просто відкидається', async () => {
    net.onLine = false
    await deleteExpense(onServer())
    net.onLine = true
    fake.db.failNext({ message: 'nope' })
    await flushPending()
    expect(getPending()).toEqual([])
  })

  it('обрив посеред надсилання зупиняє чергу і зберігає решту', async () => {
    net.onLine = false
    await addExpense(input())
    await addExpense(input())
    net.onLine = true
    fake.db.failNext({ network: true })
    expect(await flushPending()).toBe(0)
    expect(getPending()).toHaveLength(2)
  })

  it('стара черга (до PR 15) з голими рядками читається як додавання', () => {
    localStorage.setItem('vytraty.pending-expenses', JSON.stringify([{ id: 'old-1', ...input(), created_at: '2026-12-01T00:00:00Z' }]))
    expect(ops()).toEqual([['add', 'old-1', null]])
  })
})

describe('withPending: список місяця з офлайн-змінами', () => {
  it('ховає видалені, показує змінені й нові, лише за цей місяць, новіші першими', async () => {
    net.onLine = false
    const a = onServer({ id: 'a', spent_on: '2026-12-05' })
    const b = onServer({ id: 'b', spent_on: '2026-12-06' })
    const c = onServer({ id: 'c', spent_on: '2026-12-07' })
    await deleteExpense(a)
    await updateExpense(b, input({ spent_on: '2026-12-06', amount_kop: 1 }))
    await addExpense(input({ spent_on: '2026-12-31' }))
    await addExpense(input({ spent_on: '2027-01-01' })) // наступний місяць

    const list = withPending([a, b, c], '2026-12-01', '2027-01-01')
    expect(list.map((e) => [e.id, e.amount_kop, e.pending ?? false])).toEqual([
      ['local-1', 5000, true],
      ['c', 5000, false],
      ['b', 1, true],
    ])
  })
})

describe('кілька акаунтів на одному пристрої', () => {
  const as = (user: string | null) => (user ? localStorage.setItem('vytraty.owner', user) : localStorage.removeItem('vytraty.owner'))

  it('чужу чергу не видно, не надсилає і не губить', async () => {
    as('a')
    net.onLine = false
    await addExpense(input({ comment: 'від А' }))
    as('b')
    expect(getPending()).toEqual([])
    await addExpense(input({ comment: 'від Б' }))
    net.onLine = true
    expect(await flushPending()).toBe(1)
    expect(fake.db.tables.expenses.map((r) => r.comment)).toEqual(['від Б'])
    as('a')
    expect(await flushPending()).toBe(1)
    expect(fake.db.tables.expenses.map((r) => r.comment)).toEqual(['від Б', 'від А'])
    expect(localStorage.getItem('vytraty.pending-expenses')).toBe('[]')
  })

  it('збереження, що обірвалося вже після виходу, лишається за своїм акаунтом', async () => {
    as('a')
    fake.db.failNext({ network: true })
    const save = addExpense(input({ comment: 'від А' }))
    as(null) // signed out while saving
    await savesSettled()
    expect(await save).toBe('queued')
    as('b')
    expect(await flushPending()).toBe(0)
    expect(fake.db.tables.expenses ?? []).toEqual([])
    as('a')
    expect(getPending().map((p) => p.row.comment)).toEqual(['від А'])
  })
})

describe('isNetworkError', () => {
  it('розпізнає проблеми зі зв’язком', () => {
    expect(isNetworkError(new TypeError('Failed to fetch'))).toBe(true)
    expect(isNetworkError(new Error('Load failed'))).toBe(true)
    expect(isNetworkError(new Error('duplicate key'))).toBe(false)
    net.onLine = false
    expect(isNetworkError(new Error('anything'))).toBe(true)
  })
})

describe('іконка витрати', () => {
  const sent = () => fake.db.calls.filter((c) => c.table === 'expenses' && c.op !== 'select').map((c) => c.payload as Record<string, unknown>)
  it('без іконки поле icon не надсилається (працює до міграції 0009)', async () => {
    await addExpense(input())
    expect('icon' in sent()[0]).toBe(false)
  })
  it('вибрана іконка зберігається, а прибрана надсилається як null', async () => {
    await addExpense(input({ icon: '☕' }))
    expect(fake.db.tables.expenses[0].icon).toBe('☕')
    const saved = fake.db.tables.expenses[0] as unknown as Expense
    await updateExpense(saved, input({ icon: null }))
    expect(sent().at(-1)).toMatchObject({ icon: null })
  })
})

describe('кілька витрат разом', () => {
  const two = () => [input({ comment: 'Кава' }), input({ comment: 'Таксі' })]
  it('зберігає одним запитом, перша зверху дня', async () => {
    const rows = await offline.addExpenses(two())
    expect(fake.db.calls).toHaveLength(1)
    expect(fake.db.tables.expenses.map((r) => r.comment)).toEqual(['Кава', 'Таксі'])
    expect(rows[0].created_at > rows[1].created_at).toBe(true)
  })
  it('відмова бази не лишає нічого збереженим і нічого в черзі', async () => {
    fake.db.failNext({ message: 'check violation', code: '23514' })
    await expect(offline.addExpenses(two())).rejects.toThrow('check violation')
    expect(fake.db.tables.expenses ?? []).toEqual([])
    expect(getPending()).toEqual([])
  })
  it('без інтернету чекають у черзі, і їх можна скасувати', async () => {
    net.onLine = false
    const rows = await offline.addExpenses(two())
    expect(getPending()).toHaveLength(2)
    for (const e of rows) await deleteExpense(e)
    expect(getPending()).toEqual([])
  })
  it('обірваний запит надсилає повторно без дублів', async () => {
    fake.db.failNext({ network: true })
    await offline.addExpenses(two())
    await flushPending()
    expect(fake.db.tables.expenses).toHaveLength(2)
    expect(getPending()).toEqual([])
  })
  it('видалена категорія зникає лише у своєї витрати', async () => {
    fake.db.failNext({ message: 'fk', code: '23503' }) // the batch
    fake.db.failNext({ message: 'fk', code: '23503' }) // the first one alone
    await offline.addExpenses(two())
    expect(fake.db.tables.expenses.map((r) => r.category_id)).toEqual([null, 'food'])
    expect(getPending()).toEqual([])
  })
})
