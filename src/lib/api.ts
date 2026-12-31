import { supabase } from './supabase'
import type { Budget, BudgetPeriod, Category, Expense, Income, PlannedExpense, RecurringPayment, RegularIncome, WatchItem } from './types'

function check<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message)
  return res.data as T
}

export async function listCategories(): Promise<Category[]> {
  return check(await supabase.from('categories').select('*').order('sort_order').order('name'))
}

export async function createCategory(name: string, color: string, sortOrder: number): Promise<Category> {
  return check(await supabase.from('categories').insert({ name, color, sort_order: sortOrder }).select().single())
}

export async function updateCategory(id: string, patch: Partial<Omit<Category, 'id'>>): Promise<void> {
  check(await supabase.from('categories').update(patch).eq('id', id))
}

export async function listExpenses(from: string, to: string): Promise<Expense[]> {
  return check(
    await supabase
      .from('expenses')
      // '*' rather than a column list: `icon` exists only after migration 0009, and listing it would fail before that.
      .select('*')
      .gte('spent_on', from)
      .lt('spent_on', to)
      .order('spent_on', { ascending: false })
      .order('created_at', { ascending: false }),
  )
}

/**
 * Every expense of the account, newest first (for searching all months).
 * Supabase silently cuts a response at its row limit (1000 by default), so this reads on until it has them all.
 */
export async function listAllExpenses(): Promise<Expense[]> {
  const out: Expense[] = []
  for (;;) {
    const { data, error, count } = await supabase
      .from('expenses')
      .select('*', { count: 'exact' })
      .order('spent_on', { ascending: false })
      .order('created_at', { ascending: false })
      // Imported rows can share both dates; without a unique last key pages could overlap.
      .order('id')
      .range(out.length, out.length + 999)
    if (error) throw new Error(error.message)
    out.push(...(data as Expense[]))
    if (data.length === 0 || (count !== null && out.length >= count)) return out
  }
}

/** Apple Pay purchases that ended up in «Інше» or without a category, of any month (for the card on the main screen). */
export async function listUnsorted(otherId: string | undefined): Promise<Expense[]> {
  const q = supabase.from('expenses').select('*').like('comment', '% · Apple Pay%')
  return check(await (otherId ? q.or(`category_id.eq.${otherId},category_id.is.null`) : q.is('category_id', null)).order('spent_on', { ascending: false }))
}

export async function listBudgets(): Promise<Budget[]> {
  return check(await supabase.from('budgets').select('*')) // '*': `period` exists only after migration 0014
}

/** Creates or updates the budget for one scope (a category, or overall when categoryId is null). */
export async function saveBudget(existing: Budget | undefined, categoryId: string | null, limitKop: number, warnAt: number, period: BudgetPeriod): Promise<void> {
  const row = {
    category_id: categoryId, monthly_limit_kop: limitKop, warn_at_percent: warnAt,
    // Sent only when it matters, so monthly limits can be saved before migration 0014.
    ...(period === 'week' || existing?.period ? { period } : {}),
  }
  const res = existing ? await supabase.from('budgets').update(row).eq('id', existing.id) : await supabase.from('budgets').insert(row)
  if (res.error?.code === 'PGRST204') throw new Error('Тижневі ліміти ще не налаштовано: виконайте supabase/migrations/0014_weekly_limits.sql у Supabase → SQL Editor.')
  check(res)
}

export async function deleteBudget(id: string): Promise<void> {
  check(await supabase.from('budgets').delete().eq('id', id))
}

export interface IngestTokenInfo {
  created_at: string
  last_used_at: string | null
}

export async function getIngestToken(): Promise<IngestTokenInfo | null> {
  return check(await supabase.from('ingest_tokens').select('created_at, last_used_at').maybeSingle())
}

/** Creates a new key (the old one stops working) and returns it. It is shown only once. */
export async function createIngestToken(): Promise<string> {
  return check(await supabase.rpc('create_ingest_token'))
}

export async function revokeIngestToken(userId: string): Promise<void> {
  check(await supabase.from('ingest_tokens').delete().eq('user_id', userId))
}

export const RECURRING_COLUMNS = 'id, title, amount_kop, category_id, frequency, start_date, occurrences, next_due, remind_days_before, active'

export async function listRecurring(): Promise<RecurringPayment[]> {
  return check(await supabase.from('recurring_payments').select(RECURRING_COLUMNS).order('next_due').order('title'))
}

export async function insertRecurring(row: Omit<RecurringPayment, 'id'>): Promise<void> {
  check(await supabase.from('recurring_payments').insert(row))
}

/** `reminded_for` is cleared whenever the date or reminder changes, so the new date gets its own reminder. */
export async function updateRecurring(id: string, patch: Partial<Omit<RecurringPayment, 'id'>> & { reminded_for?: null }): Promise<void> {
  check(await supabase.from('recurring_payments').update(patch).eq('id', id))
}

export async function deleteRecurring(id: string): Promise<void> {
  check(await supabase.from('recurring_payments').delete().eq('id', id))
}

export const PLANNED_COLUMNS = 'id, title, amount_kop, category_id, due_date'

/** Before migration 0013 there is no table; the person should see what to do, not PostgREST's words. */
function checkPlanned<T>(res: { data: T | null; error: { message: string; code?: string } | null }): T {
  if (res.error?.code === 'PGRST205') throw new Error('Плани ще не налаштовано: виконайте supabase/migrations/0013_planned_expenses.sql у Supabase → SQL Editor.')
  return check(res)
}

export async function listPlanned(): Promise<PlannedExpense[]> {
  return checkPlanned(await supabase.from('planned_expenses').select(PLANNED_COLUMNS).order('due_date').order('title'))
}

export async function insertPlanned(row: Omit<PlannedExpense, 'id'>): Promise<void> {
  checkPlanned(await supabase.from('planned_expenses').insert(row))
}

export async function updatePlanned(id: string, row: Omit<PlannedExpense, 'id'>): Promise<void> {
  checkPlanned(await supabase.from('planned_expenses').update(row).eq('id', id))
}

export async function deletePlanned(id: string): Promise<void> {
  checkPlanned(await supabase.from('planned_expenses').delete().eq('id', id))
}

export const INCOME_COLUMNS = 'id, source, amount_kop, comment, received_on, regular_id'
export const REGULAR_INCOME_COLUMNS = 'id, source, amount_kop, comment, start_date, occurrences, next_due'

/** Likewise, migration 0015. */
function checkIncome<T>(res: { data: T | null; error: { message: string; code?: string } | null }): T {
  if (res.error?.code === 'PGRST205') throw new Error('Надходження ще не налаштовано: виконайте supabase/migrations/0015_income.sql у Supabase → SQL Editor.')
  return check(res)
}

/** All income, newest first; none before migration 0015. Read page by page, like listAllExpenses. */
export async function listIncome(): Promise<Income[]> {
  const out: Income[] = []
  for (;;) {
    const { data, error, count } = await supabase
      .from('income')
      .select(INCOME_COLUMNS, { count: 'exact' })
      .order('received_on', { ascending: false })
      .order('created_at', { ascending: false })
      .order('id')
      .range(out.length, out.length + 999)
    if (error?.code === 'PGRST205') return []
    if (error) throw new Error(error.message)
    out.push(...(data as Income[]))
    if (data.length === 0 || (count !== null && out.length >= count)) return out
  }
}

export async function insertIncome(row: Omit<Income, 'id' | 'regular_id'>): Promise<void> {
  checkIncome(await supabase.from('income').insert(row))
}

export async function updateIncome(id: string, row: Omit<Income, 'id' | 'regular_id'>): Promise<void> {
  checkIncome(await supabase.from('income').update(row).eq('id', id))
}

export async function deleteIncome(id: string): Promise<void> {
  checkIncome(await supabase.from('income').delete().eq('id', id))
}

export async function listRegularIncome(): Promise<RegularIncome[]> {
  const res = await supabase.from('regular_income').select(REGULAR_INCOME_COLUMNS).order('next_due').order('source')
  return res.error?.code === 'PGRST205' ? [] : check(res)
}

export async function insertRegularIncome(row: Omit<RegularIncome, 'id'>): Promise<void> {
  checkIncome(await supabase.from('regular_income').insert(row))
}

export async function updateRegularIncome(id: string, patch: Partial<Omit<RegularIncome, 'id'>>): Promise<void> {
  checkIncome(await supabase.from('regular_income').update(patch).eq('id', id))
}

export async function deleteRegularIncome(id: string): Promise<void> {
  checkIncome(await supabase.from('regular_income').delete().eq('id', id))
}

/** Records monthly income whose date has come (by Kyiv time). */
export async function postDueIncome(): Promise<void> {
  check(await supabase.rpc('post_due_income'))
}

/** Records every recurring charge that is due (today by Kyiv time or missed). Returns how many expenses were added. */
export async function postDueRecurring(): Promise<number> {
  return check(await supabase.rpc('post_due_recurring')) ?? 0
}

export async function savePushSubscription(sub: PushSubscriptionJSON): Promise<void> {
  const row = { endpoint: sub.endpoint, p256dh: sub.keys?.p256dh, auth: sub.keys?.auth, user_agent: navigator.userAgent.slice(0, 200) }
  check(await supabase.from('push_subscriptions').upsert(row, { onConflict: 'endpoint' }))
}

export async function deletePushSubscription(endpoint: string): Promise<void> {
  check(await supabase.from('push_subscriptions').delete().eq('endpoint', endpoint))
}

/** Stops notifications on all of the user's devices (RLS limits the delete to their own rows). */
export async function deleteAllPushSubscriptions(): Promise<void> {
  check(await supabase.from('push_subscriptions').delete().not('id', 'is', null))
}

/** Asks the server to send a test notification to all of the user's devices. */
export async function sendTestPush(): Promise<void> {
  const { data } = await supabase.auth.getSession()
  const res = await fetch('/api/reminders', { method: 'POST', headers: { authorization: `Bearer ${data.session?.access_token ?? ''}` } })
  const body = (await res.json().catch(() => null)) as { error?: string } | null
  if (!res.ok) throw new Error(body?.error ?? `Помилка сервера (${res.status}).`)
}

export async function listWatch(): Promise<WatchItem[]> {
  return check(await supabase.from('watch_items').select('id, query, offers, checked_at').order('created_at'))
}

export async function addWatch(query: string): Promise<WatchItem> {
  return check(await supabase.from('watch_items').insert({ query }).select('id, query, offers, checked_at').single())
}

export async function deleteWatch(id: string): Promise<void> {
  check(await supabase.from('watch_items').delete().eq('id', id))
}

/** Asks the server to look up all of the user's watched products in the stores now. */
export async function refreshDeals(): Promise<void> {
  const { data } = await supabase.auth.getSession()
  const res = await fetch('/api/deals', { method: 'POST', headers: { authorization: `Bearer ${data.session?.access_token ?? ''}` } })
  const body = (await res.json().catch(() => null)) as { error?: string } | null
  if (!res.ok) throw new Error(body?.error ?? `Помилка сервера (${res.status}).`)
}

export type AutoBackup = { configured: false } | { configured: true; last: string | null; url: string }

/** The weekly copy kept outside Supabase (api/backup.ts): `status` reads the date of the last one, `run` makes one now. */
export async function autoBackup(action: 'status' | 'run'): Promise<AutoBackup> {
  const { data } = await supabase.auth.getSession()
  const res = await fetch('/api/backup', {
    method: 'POST',
    headers: { authorization: `Bearer ${data.session?.access_token ?? ''}`, 'content-type': 'application/json' },
    body: JSON.stringify({ action }),
  })
  const body = (await res.json().catch(() => null)) as (AutoBackup & { error?: string }) | null
  if (!res.ok || !body) throw new Error(body?.error ?? `Помилка сервера (${res.status}).`)
  return body
}
