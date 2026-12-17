import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { PGlite } from '@electric-sql/pglite'
import { actAs, createUser, freshDb } from './db/pg'

const PAVLO = '00000000-0000-0000-0000-0000000000a1'
const OTHER = '00000000-0000-0000-0000-0000000000b2'

let db: PGlite
let token: string

async function ingest(args: { token?: string; amount?: number; merchant?: string | null; date?: string; note?: string | null; hint?: string | null }) {
  await actAs(db, null) // /api/ingest calls the function with the anon key, not as a signed-in user
  const { rows } = await db.query<{ r: { status: string; id: string; category: string | null } }>(
    'select public.ingest_expense($1, $2, $3, $4, $5, $6) as r',
    [args.token ?? token, args.amount ?? 10000, args.merchant ?? null, args.date ?? '2026-12-17', args.note ?? null, args.hint ?? null],
  )
  return rows[0].r
}

async function categoryId(user: string, name: string) {
  const { rows } = await db.query<{ id: string }>('select id from public.categories where user_id = $1 and name = $2', [user, name])
  return rows[0].id
}

beforeAll(async () => { db = await freshDb() }, 30_000)

beforeEach(async () => {
  await actAs(db, null)
  await db.exec('delete from auth.users') // cascades to categories, expenses and keys
  await createUser(db, PAVLO)
  await actAs(db, PAVLO)
  const { rows } = await db.query<{ t: string }>('select public.create_ingest_token() as t')
  token = rows[0].t
})

describe('Apple Pay: вибір категорії (SQL ingest_expense)', () => {
  it('новий магазин без підказки потрапляє в «Інше», коментар «Магазин · Apple Pay»', async () => {
    const r = await ingest({ merchant: 'Сільпо', amount: 12345 })
    expect(r).toMatchObject({ status: 'created', category: 'Інше' })
    const { rows } = await db.query<{ amount_kop: string; comment: string; spent_on: string }>(`select amount_kop::text, comment, spent_on::text from public.expenses where id = $1`, [r.id])
    expect(rows[0]).toEqual({ amount_kop: '12345', comment: 'Сільпо · Apple Pay', spent_on: '2026-12-17' })
  })

  it('підказка від Apple обирає категорію за назвою', async () => {
    expect(await ingest({ merchant: 'WOG', hint: 'Транспорт' })).toMatchObject({ category: 'Транспорт' })
  })

  it('магазин отримує категорію, яку ви ставили минулого разу (вона важливіша за підказку)', async () => {
    const first = await ingest({ merchant: 'Сільпо', amount: 5000, date: '2026-12-10' })
    // Pavlo changes that purchase to «Їжа» in the app
    await actAs(db, PAVLO)
    await db.query('update public.expenses set category_id = $1 where id = $2', [await categoryId(PAVLO, 'Їжа'), first.id])

    expect(await ingest({ merchant: 'сільпо', amount: 7000, hint: 'Розваги' })).toMatchObject({ status: 'created', category: 'Їжа' })
  })

  it('архівна категорія не використовується повторно', async () => {
    const first = await ingest({ merchant: 'Rozetka', date: '2026-12-01' })
    await actAs(db, PAVLO)
    const fun = await categoryId(PAVLO, 'Розваги')
    await db.query('update public.expenses set category_id = $1 where id = $2', [fun, first.id])
    await db.query('update public.categories set archived = true where id = $1', [fun])
    expect(await ingest({ merchant: 'Rozetka', amount: 999 })).toMatchObject({ category: 'Інше' })
  })

  it('та сама покупка двічі не записується', async () => {
    const a = await ingest({ merchant: 'АТБ', amount: 4250 })
    const b = await ingest({ merchant: 'АТБ', amount: 4250 })
    expect(b).toMatchObject({ status: 'duplicate', id: a.id })
    const { rows } = await db.query<{ n: number }>('select count(*)::int as n from public.expenses')
    expect(rows[0].n).toBe(1)
  })

  it('невірний ключ відхиляється, і витрата не потрапляє до іншої людини', async () => {
    await createUser(db, OTHER)
    await expect(ingest({ token: 'wrong', merchant: 'АТБ' })).rejects.toThrow()
    const { rows } = await db.query<{ n: number }>('select count(*)::int as n from public.expenses')
    expect(rows[0].n).toBe(0)
  })
})
