import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { PGlite } from '@electric-sql/pglite'
import { actAs, createUser, freshDb } from './db/pg'

const PAVLO = '00000000-0000-0000-0000-0000000000a1'
const OTHER = '00000000-0000-0000-0000-0000000000b2'
let db: PGlite

const id = async (sql: string, params: unknown[] = []) => (await db.query<{ id: string }>(sql, params)).rows[0].id
const category = (user: string) => id(`select id from public.categories where user_id = $1 and name = 'Їжа'`, [user])
const recurring = (user: string) =>
  id(`insert into public.recurring_payments (user_id, title, amount_kop, frequency, start_date, next_due) values ($1, 'Оренда', 1, 'monthly', '2027-01-01', '2027-01-01') returning id`, [user])

beforeAll(async () => { db = await freshDb() }, 30_000)
beforeEach(async () => {
  await db.exec('delete from auth.users')
  await createUser(db, PAVLO)
  await createUser(db, OTHER)
  await actAs(db, PAVLO)
})

describe('міграція 0012: записи посилаються лише на свій акаунт', () => {
  it('чужа категорія чи регулярний платіж відхиляються, свої приймаються', async () => {
    const [mine, theirs] = [await category(PAVLO), await category(OTHER)]
    const [myRent, theirRent] = [await recurring(PAVLO), await recurring(OTHER)]
    const expense = 'insert into public.expenses (amount_kop, category_id, recurring_id) values (100, $1, $2)'
    await db.query(expense, [mine, myRent])
    await expect(db.query(expense, [theirs, null])).rejects.toMatchObject({ code: '23503' }) // the app then saves without a category
    await expect(db.query(expense, [null, theirRent])).rejects.toMatchObject({ code: '23503' })
    await expect(db.query('update public.expenses set category_id = $1', [theirs])).rejects.toMatchObject({ code: '23503' })
    await expect(db.query('insert into public.budgets (category_id, monthly_limit_kop) values ($1, 1)', [theirs])).rejects.toMatchObject({ code: '23503' })
    await expect(db.query('update public.recurring_payments set category_id = $1 where id = $2', [theirs, myRent])).rejects.toMatchObject({ code: '23503' })
  })

  it('поділ чека: чужа категорія ні, своя або вже видалена так', async () => {
    const [mine, theirs] = [await category(PAVLO), await category(OTHER)]
    const split = (c: string) => db.query('insert into public.expenses (amount_kop, splits) values (100, $1::jsonb)', [JSON.stringify([{ category_id: c, amount_kop: 1 }])])
    await split(mine)
    await split('00000000-0000-0000-0000-0000000000c1')
    await expect(split(theirs)).rejects.toThrow('Категорії з поділу')
  })

  it('видалення категорії й платежу лишає витрату з її власником, бюджет категорії зникає', async () => {
    const [c, r] = [await category(PAVLO), await recurring(PAVLO)]
    await db.query('update public.recurring_payments set category_id = $1', [c])
    await db.query('insert into public.expenses (amount_kop, category_id, recurring_id) values (100, $1, $2)', [c, r])
    await db.query('insert into public.budgets (category_id, monthly_limit_kop) values ($1, 1)', [c])
    await db.query('delete from public.categories where id = $1', [c])
    expect((await db.query('select user_id, category_id from public.recurring_payments where id = $1', [r])).rows).toEqual([{ user_id: PAVLO, category_id: null }])
    await db.query('delete from public.recurring_payments where id = $1', [r])
    expect((await db.query('select user_id, category_id, recurring_id from public.expenses')).rows).toEqual([{ user_id: PAVLO, category_id: null, recurring_id: null }])
    expect((await db.query('select 1 from public.budgets')).rows).toEqual([])
  })
})

describe('міграція 0012: межі', () => {
  it.each([
    ['товари для акцій', 20, `insert into public.watch_items (user_id, query) select $1, 'товар ' || gen_random_uuid() from generate_series(1, $2::int)`],
    ['пристрої', 20, `insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) select $1, 'https://web.push.apple.com/' || gen_random_uuid(), 'k', 'a' from generate_series(1, $2::int)`],
    ['категорії', 191, `insert into public.categories (user_id, name) select $1, gen_random_uuid()::text from generate_series(1, $2::int)`], // 9 default ones
    ['витрати', 50000, `insert into public.expenses (user_id, amount_kop) select $1, 1 from generate_series(1, $2::int)`],
  ])('%s: до межі можна, більше ні, в іншого акаунта свій лік', async (_name, free, sql) => {
    await db.query(sql, [PAVLO, free])
    await expect(db.query(sql, [PAVLO, 1])).rejects.toMatchObject({ code: '23514' })
    await db.query(sql, [OTHER, 1])
  }, 30_000)

  it('задовгі тексти відхиляються, звичайні ні', async () => {
    const comment = (n: number) => db.query('insert into public.expenses (amount_kop, comment) values (1, $1)', ['x'.repeat(n)])
    await comment(1000)
    await expect(comment(1001)).rejects.toThrow('expenses_comment_length')
    await expect(db.query('insert into public.categories (name) values ($1)', ['x'.repeat(101)])).rejects.toThrow('categories_text_length')
    await expect(db.query(`insert into public.push_subscriptions (endpoint, p256dh, auth) values ('http://x', 'k', 'a')`)).rejects.toThrow('push_subscriptions_text_length')
    const extra = JSON.stringify([{ category_id: await category(PAVLO), amount_kop: 1, x: 'x'.repeat(5000) }])
    await expect(db.query('insert into public.expenses (amount_kop, splits) values (100, $1::jsonb)', [extra])).rejects.toThrow('expenses_splits_length')
  })
})
