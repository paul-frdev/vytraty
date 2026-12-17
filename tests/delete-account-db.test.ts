import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { PGlite } from '@electric-sql/pglite'
import { actAs, createUser, freshDb } from './db/pg'

const PAVLO = '00000000-0000-0000-0000-0000000000a1'
const OTHER = '00000000-0000-0000-0000-0000000000b2'

let db: PGlite

const TABLES = ['categories', 'expenses', 'budgets', 'ingest_tokens', 'recurring_payments', 'push_subscriptions']

async function counts(user: string) {
  await actAs(db, null)
  const out: Record<string, number> = {}
  for (const t of TABLES) {
    const { rows } = await db.query<{ n: number }>(`select count(*)::int as n from public.${t} where user_id = $1`, [user])
    out[t] = rows[0].n
  }
  const { rows } = await db.query<{ n: number }>('select count(*)::int as n from auth.users where id = $1', [user])
  out.users = rows[0].n
  return out
}

async function fillData(user: string) {
  await actAs(db, user)
  const { rows } = await db.query<{ id: string }>('select id from public.categories where user_id = $1 limit 1', [user])
  const cat = rows[0].id
  await db.query(`insert into public.expenses (user_id, amount_kop, category_id, spent_on) values ($1, 1000, $2, '2026-12-17')`, [user, cat])
  await db.query('insert into public.budgets (user_id, category_id, monthly_limit_kop) values ($1, $2, 500000)', [user, cat])
  await db.query(`insert into public.recurring_payments (user_id, title, amount_kop, category_id, frequency, start_date, next_due) values ($1, 'Netflix', 29900, $2, 'monthly', '2026-12-20', '2026-12-20')`, [user, cat])
  await db.query(`insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values ($1, $2, 'k', 'a')`, [user, `https://push.example/${user}`])
  await db.query('select public.create_ingest_token()')
}

beforeAll(async () => { db = await freshDb() }, 30_000)

beforeEach(async () => {
  await actAs(db, null)
  await db.exec('delete from auth.users')
  await createUser(db, PAVLO)
  await createUser(db, OTHER)
  await fillData(PAVLO)
  await fillData(OTHER)
})

describe('Видалення акаунта (SQL delete_my_account)', () => {
  it('видаляє користувача і всі його дані', async () => {
    const before = await counts(PAVLO)
    for (const t of TABLES) expect(before[t], t).toBeGreaterThan(0)

    await actAs(db, PAVLO)
    await db.query('select public.delete_my_account()')

    expect(await counts(PAVLO)).toEqual({ categories: 0, expenses: 0, budgets: 0, ingest_tokens: 0, recurring_payments: 0, push_subscriptions: 0, users: 0 })
  })

  it('не чіпає інших користувачів', async () => {
    const before = await counts(OTHER)
    await actAs(db, PAVLO)
    await db.query('select public.delete_my_account()')
    expect(await counts(OTHER)).toEqual(before)
  })

  it('без входу нічого не видаляє', async () => {
    await actAs(db, null)
    await expect(db.query('select public.delete_my_account()')).rejects.toThrow(/Не виконано вхід/)
    expect((await counts(PAVLO)).users).toBe(1)
  })
})
