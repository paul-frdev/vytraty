import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { PGlite } from '@electric-sql/pglite'

const MIGRATIONS = join(import.meta.dirname, '../../supabase/migrations')

/**
 * In-memory Postgres with the minimum of Supabase the migrations rely on
 * (auth.users, auth.uid(), the anon/authenticated/service_role roles), then
 * every migration in order — the same SQL that runs in Supabase.
 * `before`: only the migrations up to this number, to test the next one on existing data.
 */
export async function freshDb(before?: string): Promise<PGlite> {
  const db = new PGlite()
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth;
    create table auth.users (id uuid primary key, email text);
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  `)
  for (const f of readdirSync(MIGRATIONS).filter((n) => n.endsWith('.sql') && (!before || n < before)).sort()) {
    await db.exec(readFileSync(join(MIGRATIONS, f), 'utf8'))
  }
  return db
}

/** Creates a user (with the default categories) and returns its id. */
export async function createUser(db: PGlite, id: string): Promise<string> {
  await db.query('insert into auth.users (id) values ($1)', [id])
  return id
}

/** Runs the next queries as this user (what auth.uid() returns). */
export async function actAs(db: PGlite, userId: string | null): Promise<void> {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [userId ?? ''])
}
