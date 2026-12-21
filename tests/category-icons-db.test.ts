import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import type { PGlite } from '@electric-sql/pglite'
import { actAs, createUser, freshDb } from './db/pg'

const PAVLO = '00000000-0000-0000-0000-0000000000a1'
const MIGRATION = readFileSync(join(import.meta.dirname, '../supabase/migrations/0008_category_icons.sql'), 'utf8')

let db: PGlite

async function icons(user: string) {
  await actAs(db, null)
  const { rows } = await db.query<{ name: string; icon: string | null }>('select name, icon from public.categories where user_id = $1 order by sort_order, name', [user])
  return rows
}

beforeAll(async () => { db = await freshDb() }, 30_000)

describe('0008 category icons', () => {
  it('seeds new accounts without icons', async () => {
    await createUser(db, PAVLO)
    const rows = await icons(PAVLO)
    expect(rows).toHaveLength(9)
    expect(rows.every((r) => r.icon === null)).toBe(true)
  })

  it('clears only the untouched default icons when run on existing data', async () => {
    await actAs(db, null)
    await db.exec(`
      update public.categories set icon = '🍎' where name = 'Їжа';
      update public.categories set icon = '🚕' where name = 'Транспорт';
      insert into public.categories (user_id, name, icon) values ('${PAVLO}', 'Кава', '☕');
    `)
    await db.exec(MIGRATION)
    const byName = Object.fromEntries((await icons(PAVLO)).map((r) => [r.name, r.icon]))
    expect(byName['Їжа']).toBeNull()
    expect(byName['Транспорт']).toBe('🚕')
    expect(byName['Кава']).toBe('☕')
  })
})

describe('0009 expense icon', () => {
  it('stores an emoji per expense and rejects long text', async () => {
    await actAs(db, PAVLO)
    const { rows } = await db.query<{ id: string }>('select id from public.categories where user_id = $1 limit 1', [PAVLO])
    await db.query(`insert into public.expenses (user_id, amount_kop, category_id, icon) values ($1, 100, $2, '☕')`, [PAVLO, rows[0].id])
    const got = await db.query<{ icon: string }>('select icon from public.expenses where user_id = $1', [PAVLO])
    expect(got.rows[0].icon).toBe('☕')
    await expect(db.query(`insert into public.expenses (user_id, amount_kop, icon) values ($1, 100, $2)`, [PAVLO, 'x'.repeat(17)])).rejects.toThrow()
  })
})
