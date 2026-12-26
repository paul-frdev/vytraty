import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { PGlite } from '@electric-sql/pglite'
import { actAs, createUser, freshDb } from './db/pg'

const PAVLO = '00000000-0000-0000-0000-0000000000a1'
const OTHER = '00000000-0000-0000-0000-0000000000b2'
let db: PGlite

const count = async () => (await db.query<{ n: number }>('select count(*)::int as n from public.planned_expenses')).rows[0].n
const category = async (user: string) => (await db.query<{ id: string }>(`select id from public.categories where user_id = $1 and name = 'Їжа'`, [user])).rows[0].id
const insert = (title: string, category_id: string | null = null) =>
  db.query(`insert into public.planned_expenses (title, amount_kop, category_id, due_date) values ($1, 200000, $2, '2026-12-31')`, [title, category_id])

beforeAll(async () => {
  db = await freshDb()
  // Supabase lets signed-in roles use these; PGlite starts without it.
  await db.exec('grant usage on schema auth, public to authenticated, anon; grant execute on function auth.uid() to authenticated, anon')
}, 30_000)
beforeEach(async () => {
  await db.exec('reset role; delete from auth.users')
  await createUser(db, PAVLO)
  await createUser(db, OTHER)
  await actAs(db, PAVLO)
})

describe('міграція 0013: заплановані витрати', () => {
  it('людина бачить і змінює лише свої плани, без входу доступу немає', async () => {
    await db.exec('set role authenticated')
    await insert('Подарунки')
    expect(await count()).toBe(1)
    await actAs(db, OTHER)
    expect(await count()).toBe(0)
    await db.exec(`update public.planned_expenses set amount_kop = 1; delete from public.planned_expenses`)
    await expect(db.query(`insert into public.planned_expenses (user_id, title, amount_kop, due_date) values ($1, 'x', 1, '2026-12-31')`, [PAVLO])).rejects.toThrow('row-level security')
    await actAs(db, PAVLO)
    expect((await db.query('select amount_kop::int from public.planned_expenses')).rows).toEqual([{ amount_kop: 200000 }])
    await db.exec('set role anon')
    await expect(count()).rejects.toThrow('permission denied')
  })

  it('чужа категорія відхиляється; видалена своя лишає план', async () => {
    await expect(insert('Квитки', await category(OTHER))).rejects.toMatchObject({ code: '23503' })
    const mine = await category(PAVLO)
    await insert('Квитки', mine)
    await db.query('delete from public.categories where id = $1', [mine])
    expect((await db.query('select user_id, category_id from public.planned_expenses')).rows).toEqual([{ user_id: PAVLO, category_id: null }])
  })

  it('до 100 планів на акаунт, і вони зникають разом з акаунтом', async () => {
    await db.exec(`insert into public.planned_expenses (title, amount_kop, due_date) select 'План', 1, '2026-12-31' from generate_series(1, 100)`)
    await expect(insert('Ще один')).rejects.toMatchObject({ code: '23514' })
    await db.query('select public.delete_my_account()')
    expect(await count()).toBe(0)
  })
})
