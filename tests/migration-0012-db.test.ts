import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { createUser, freshDb } from './db/pg'

const MIGRATIONS = join(import.meta.dirname, '../supabase/migrations')
const PAVLO = '00000000-0000-0000-0000-0000000000a1'
const OTHER = '00000000-0000-0000-0000-0000000000b2'

it('міграція 0012 проходить на базі з даними: свої зв’язки лишаються, чужі прибираються, видалення акаунта працює', async () => {
  const db = await freshDb('0012')
  await createUser(db, PAVLO)
  await createUser(db, OTHER)
  await db.query(`insert into public.expenses (user_id, amount_kop, category_id) select user_id, 5, id from public.categories where user_id = $1`, [PAVLO])
  // Allowed before 0012: another account's category, and a text longer than the new limit.
  await db.query(`insert into public.expenses (user_id, amount_kop, category_id, comment) select $2, 5, id, repeat('x', 3000) from public.categories where user_id = $1 limit 1`, [PAVLO, OTHER])

  for (const f of readdirSync(MIGRATIONS).filter((n) => n >= '0012' && n.endsWith('.sql')).sort()) await db.exec(readFileSync(join(MIGRATIONS, f), 'utf8'))

  const count = async () => (await db.query('select user_id, count(*)::int as n, count(category_id)::int as linked from public.expenses group by 1 order by 1')).rows
  expect(await count()).toEqual([{ user_id: PAVLO, n: 9, linked: 9 }, { user_id: OTHER, n: 1, linked: 0 }])
  await db.query('delete from auth.users where id = $1', [PAVLO])
  expect(await count()).toEqual([{ user_id: OTHER, n: 1, linked: 0 }])
}, 30_000)
