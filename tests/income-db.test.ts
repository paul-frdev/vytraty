import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { PGlite } from '@electric-sql/pglite'
import { actAs, createUser, freshDb } from './db/pg'

const PAVLO = '00000000-0000-0000-0000-0000000000a1'
const OTHER = '00000000-0000-0000-0000-0000000000b2'
let db: PGlite

const count = async (table = 'income') => (await db.query<{ n: number }>(`select count(*)::int as n from public.${table}`)).rows[0].n
const add = (source = 'Переказ') => db.query(`insert into public.income (source, amount_kop, received_on) values ($1, 300000, '2026-12-15')`, [source])
/** A monthly income whose first date is this many months before today. */
const addRegular = async (monthsAgo: number) => (await db.query<{ id: string }>(
  `insert into public.regular_income (source, amount_kop, start_date, next_due) select 'Зарплата', 2400000, d, d from (select (public.kyiv_today() - make_interval(months => $1))::date as d) x returning id`, [monthsAgo])).rows[0].id
const post = async () => (await db.query<{ n: number }>('select public.post_due_income() as n')).rows[0].n

beforeAll(async () => {
  db = await freshDb()
  await db.exec('grant usage on schema auth, public to authenticated, anon; grant execute on function auth.uid() to authenticated, anon')
}, 30_000)
beforeEach(async () => {
  await db.exec('reset role; delete from auth.users')
  await createUser(db, PAVLO)
  await createUser(db, OTHER)
  await actAs(db, PAVLO)
})

describe('міграція 0015: надходження', () => {
  it('людина бачить і змінює лише своє, без входу доступу немає', async () => {
    await db.exec('set role authenticated')
    await add()
    const mine = await addRegular(-1)
    await actAs(db, OTHER)
    expect([await count(), await count('regular_income')]).toEqual([0, 0])
    await db.exec('update public.income set amount_kop = 1; delete from public.income; delete from public.regular_income')
    await expect(db.query(`insert into public.income (user_id, source, amount_kop, received_on) values ($1, 'x', 1, '2026-12-31')`, [PAVLO])).rejects.toThrow('row-level security')
    await expect(db.query(`insert into public.income (source, amount_kop, received_on, regular_id) values ('x', 1, '2026-12-31', $1)`, [mine])).rejects.toMatchObject({ code: '23503' })
    await actAs(db, PAVLO)
    expect((await db.query('select amount_kop::int from public.income')).rows).toEqual([{ amount_kop: 300000 }])
    expect(await count('regular_income')).toBe(1)
    await db.exec('set role anon')
    await expect(count()).rejects.toThrow('permission denied')
    await expect(count('regular_income')).rejects.toThrow('permission denied')
    await expect(post()).rejects.toThrow('permission denied')
  })

  it('щомісячне записується саме, з пропущеними, і лише раз', async () => {
    await db.exec('set role authenticated')
    await addRegular(2)
    await addRegular(-1)
    await actAs(db, OTHER)
    await addRegular(0)
    await actAs(db, PAVLO)
    expect(await post()).toBe(3)
    expect(await post()).toBe(0)
    expect(await count()).toBe(3)
    expect((await db.query(`select occurrences, next_due > public.kyiv_today() as ahead from public.regular_income order by occurrences`)).rows).toEqual([{ occurrences: 0, ahead: true }, { occurrences: 3, ahead: true }])
    await actAs(db, OTHER)
    expect(await count()).toBe(0)
  })

  it('видалений запис не повертається, а зупинене щомісячне лишає записане', async () => {
    const id = await addRegular(1)
    await post()
    await db.exec('delete from public.income where received_on = (select max(received_on) from public.income)')
    expect(await post()).toBe(0)
    await db.query('delete from public.regular_income where id = $1', [id])
    expect((await db.query('select user_id, regular_id from public.income')).rows).toEqual([{ user_id: PAVLO, regular_id: null }])
  })

  it('без входу не записує, має межі, зникає разом з акаунтом', async () => {
    await db.exec(`insert into public.regular_income (source, amount_kop, start_date, next_due) select 'Зарплата', 1, '2099-01-01', '2099-01-01' from generate_series(1, 50)`)
    await expect(addRegular(-1)).rejects.toMatchObject({ code: '23514' })
    await expect(add('')).rejects.toMatchObject({ code: '23514' })
    await add()
    await db.query('select public.delete_my_account()')
    expect([await count(), await count('regular_income')]).toEqual([0, 0])
    await actAs(db, null)
    await expect(post()).rejects.toThrow('not authenticated')
  })
})
