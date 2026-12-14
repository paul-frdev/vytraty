import { supabase } from './supabase'
import type { Budget, Category, Expense, ExpenseInput } from './types'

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
      .select('id, amount_kop, category_id, spent_on, period_end, comment, created_at')
      .gte('spent_on', from)
      .lt('spent_on', to)
      .order('spent_on', { ascending: false })
      .order('created_at', { ascending: false }),
  )
}

export async function updateExpense(id: string, input: ExpenseInput): Promise<void> {
  check(await supabase.from('expenses').update(input).eq('id', id))
}

export async function deleteExpense(id: string): Promise<void> {
  check(await supabase.from('expenses').delete().eq('id', id))
}

export async function listBudgets(): Promise<Budget[]> {
  return check(await supabase.from('budgets').select('id, category_id, monthly_limit_kop, warn_at_percent'))
}

/** Creates or updates the budget for one scope (a category, or overall when categoryId is null). */
export async function saveBudget(existing: Budget | undefined, categoryId: string | null, limitKop: number, warnAt: number): Promise<void> {
  const row = { category_id: categoryId, monthly_limit_kop: limitKop, warn_at_percent: warnAt }
  if (existing) check(await supabase.from('budgets').update(row).eq('id', existing.id))
  else check(await supabase.from('budgets').insert(row))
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
