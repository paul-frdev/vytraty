import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { PGlite } from '@electric-sql/pglite'
import { actAs, createUser, freshDb } from './db/pg'

const PAVLO = '00000000-0000-0000-0000-0000000000a1'
const OTHER = '00000000-0000-0000-0000-0000000000b2'
let db: PGlite

const add = (user: string, over: { occurrences?: number; start?: string; due?: string; remind?: number | null } = {}) =>
  db.query(
    `insert into public.recurring_payments (user_id, title, amount_kop, frequency, start_date, occurrences, next_due, remind_days_before)
     values ($1, 'Оренда', 100, 'monthly', public.kyiv_today() + ($2)::int, $3, public.kyiv_today() + ($4)::int, $5)`,
    [user, over.start ?? '0', over.occurrences ?? 0, over.due ?? '0', over.remind ?? null],
  )
const run = async () => {
  await actAs(db, null)
  return (await db.query<{ r: { posted: number; failed: number; reminders: { user_id: string; days_left: number; title: string }[] } }>('select public.recurring_daily_run() as r')).rows[0].r
}

beforeAll(async () => { db = await freshDb() }, 30_000)
beforeEach(async () => {
  await db.exec('delete from auth.users')
  await createUser(db, PAVLO)
  await createUser(db, OTHER)
})

describe('щоденний запуск регулярних платежів (SQL recurring_daily_run)', () => {
  it('записує те, що настало, і нагадує один раз', async () => {
    await add(PAVLO)
    await add(PAVLO, { start: '3', due: '3', remind: 3 })
    await add(PAVLO, { start: '4', due: '4', remind: 3 })
    const first = await run()
    expect(first).toMatchObject({ posted: 1, failed: 0 })
    expect(first.reminders).toMatchObject([{ user_id: PAVLO, title: 'Оренда', days_left: 3 }])
    expect(await run()).toMatchObject({ posted: 0, failed: 0, reminders: [] })
  })

  it('помилка в одного користувача не зупиняє решту', async () => {
    await add(PAVLO, { remind: 0 })
    // A bad row from before the limits: skip the checks to insert it.
    await db.exec('alter table public.recurring_payments drop constraint recurring_occurrences_range')
    await add(OTHER, { occurrences: 2147483647, remind: 0 })
    await db.exec('alter table public.recurring_payments add constraint recurring_occurrences_range check (occurrences <= 10000) not valid')
    const r = await run()
    expect(r.posted).toBe(1)
    expect(r.failed).toBe(2)
    expect(r.reminders.map((x) => x.user_id)).toEqual([PAVLO])
  })

  it('база не приймає нереальних дат і лічильників', async () => {
    await expect(add(PAVLO, { occurrences: 10001 })).rejects.toThrow()
    await expect(add(PAVLO, { due: '100000' })).rejects.toThrow()
    await expect(add(PAVLO, { start: '-20000' })).rejects.toThrow()
  })

  it('до 200 платежів на людину', async () => {
    const many = (n: number) => db.query(`insert into public.recurring_payments (user_id, title, amount_kop, frequency, start_date, next_due) select $1, 'x', 1, 'monthly', '2027-01-01', '2027-01-01' from generate_series(1, $2::int)`, [PAVLO, n])
    await many(200)
    await expect(many(1)).rejects.toThrow('до 200')
    await add(OTHER)
  })
})
