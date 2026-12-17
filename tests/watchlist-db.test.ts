import { beforeAll, describe, expect, it } from 'vitest'
import type { PGlite } from '@electric-sql/pglite'
import { actAs, createUser, freshDb } from './db/pg'

const PAVLO = '00000000-0000-0000-0000-0000000000a1'
const OTHER = '00000000-0000-0000-0000-0000000000b2'
let db: PGlite

beforeAll(async () => {
  db = await freshDb()
  await createUser(db, PAVLO)
  await createUser(db, OTHER)
}, 30_000)

describe('міграція 0007: список стеження', () => {
  it('кожен бачить лише свої товари; той самий товар двічі не додається', async () => {
    await actAs(db, PAVLO)
    await db.query(`insert into public.watch_items (query) values ('гречка')`)
    await expect(db.query(`insert into public.watch_items (query) values ('гречка')`)).rejects.toThrow()
    await expect(db.query(`insert into public.watch_items (query) values (' ')`)).rejects.toThrow()
    await actAs(db, OTHER)
    await db.query(`insert into public.watch_items (query) values ('гречка')`)
    const { rows } = await db.query<{ n: number }>('select count(*)::int as n from public.watch_items where user_id = $1', [OTHER])
    expect(rows[0].n).toBe(1)
  })

  it('видалення акаунта прибирає список', async () => {
    await actAs(db, null)
    await db.query('delete from auth.users where id = $1', [PAVLO])
    const { rows } = await db.query<{ n: number }>('select count(*)::int as n from public.watch_items where user_id = $1', [PAVLO])
    expect(rows[0].n).toBe(0)
  })
})
