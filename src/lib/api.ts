import { supabase } from './supabase'
import type { Category, Expense, ExpenseInput } from './types'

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
      .select('id, amount_kop, category_id, spent_on, comment, created_at')
      .gte('spent_on', from)
      .lt('spent_on', to)
      .order('spent_on', { ascending: false })
      .order('created_at', { ascending: false }),
  )
}

export async function createExpense(input: ExpenseInput): Promise<void> {
  check(await supabase.from('expenses').insert(input))
}

export async function updateExpense(id: string, input: ExpenseInput): Promise<void> {
  check(await supabase.from('expenses').update(input).eq('id', id))
}

export async function deleteExpense(id: string): Promise<void> {
  check(await supabase.from('expenses').delete().eq('id', id))
}
