import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { actAs, createUser, freshDb } from './db/pg'

const USER = '00000000-0000-0000-0000-0000000000a1'

it('міграція 0014: наявні ліміти лишаються місячними, тижневий можливий лише для категорії', async () => {
  const db = await freshDb('0014')
  await createUser(db, USER)
  await actAs(db, USER)
  const food = (await db.query<{ id: string }>(`select id from public.categories where user_id = $1 and name = 'Їжа'`, [USER])).rows[0].id
  await db.exec('insert into public.budgets (monthly_limit_kop) values (2000000)')
  await db.exec(readFileSync(join(import.meta.dirname, '../supabase/migrations/0014_weekly_limits.sql'), 'utf8'))

  expect((await db.query('select monthly_limit_kop::int as kop, period from public.budgets')).rows).toEqual([{ kop: 2000000, period: 'month' }])
  await db.query(`insert into public.budgets (category_id, monthly_limit_kop, period) values ($1, 150000, 'week')`, [food])
  await expect(db.exec(`update public.budgets set period = 'week' where category_id is null`)).rejects.toThrow('budgets_overall_monthly')
  await expect(db.exec(`update public.budgets set period = 'year' where category_id is not null`)).rejects.toThrow('budgets_period_check')
  // One limit per category: weekly or monthly, not both.
  await expect(db.query('insert into public.budgets (category_id, monthly_limit_kop) values ($1, 500000)', [food])).rejects.toThrow('budgets_one_per_scope')
}, 30_000)
