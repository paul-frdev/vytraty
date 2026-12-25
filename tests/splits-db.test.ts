import { beforeAll, describe, expect, it } from 'vitest'
import type { PGlite } from '@electric-sql/pglite'
import { actAs, createUser, freshDb } from './db/pg'

const PAVLO = '00000000-0000-0000-0000-0000000000a1'
const CAT = '00000000-0000-0000-0000-0000000000c1'
let db: PGlite

beforeAll(async () => {
  db = await freshDb()
  await createUser(db, PAVLO)
  await actAs(db, PAVLO)
}, 30_000)

const add = (splits: unknown, total = 90000) =>
  db.query<{ id: string }>('insert into public.expenses (amount_kop, splits) values ($1, $2::jsonb) returning id', [total, splits === null ? null : JSON.stringify(splits)])
const part = (amount_kop: unknown, category_id: unknown = CAT) => ({ category_id, amount_kop })

describe('міграція 0011: поділ чека', () => {
  it('приймає витрату без поділу і з правильними частинами', async () => {
    await add(null)
    await add([part(18000), part(71999)])
  })

  it.each([
    ['частини дорівнюють сумі чека', [part(45000), part(45000)]],
    ['частини більші за чек', [part(90001)]],
    ['нуль', [part(0)]],
    ["від'ємна", [part(-5)]],
    ['дробова', [part(1.5)]],
    ['сума текстом', [part('100')]],
    ['без категорії', [{ amount_kop: 100 }]],
    ['не id категорії', [part(100, 'food')]],
    ['порожній список', []],
    ['не список', { a: 1 }],
    ['список не з частин', [1]],
    ['забагато частин', Array.from({ length: 21 }, () => part(1))],
  ])('відхиляє: %s', async (_name, splits) => {
    await expect(add(splits)).rejects.toThrow(/expenses_splits_valid/)
  })

  it('суму чека не можна зробити меншою за частини', async () => {
    const { rows } = await add([part(18000)])
    await expect(db.query('update public.expenses set amount_kop = 18000 where id = $1', [rows[0].id])).rejects.toThrow(/expenses_splits_valid/)
    await db.query('update public.expenses set amount_kop = 18001 where id = $1', [rows[0].id])
  })
})
