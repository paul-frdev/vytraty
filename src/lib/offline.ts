import { supabase } from './supabase'
import type { Expense, ExpenseInput } from './types'

/**
 * Expenses added without internet are kept in localStorage with a client-made id
 * and sent when the connection returns. The id makes re-sending safe: a row that
 * already reached the server is ignored on the second attempt.
 */
export interface PendingExpense extends ExpenseInput { id: string; created_at: string }

const KEY = 'vytraty.pending-expenses'
const listeners = new Set<() => void>()

export function getPending(): PendingExpense[] {
  try { return JSON.parse(localStorage.getItem(KEY) ?? '[]') as PendingExpense[] } catch { return [] }
}

function setPending(list: PendingExpense[]) {
  localStorage.setItem(KEY, JSON.stringify(list))
  listeners.forEach((l) => l())
}

export function onPendingChange(fn: () => void): () => void {
  listeners.add(fn)
  return () => { listeners.delete(fn) }
}

export function isNetworkError(e: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true
  const msg = e instanceof Error ? e.message : String(e)
  return e instanceof TypeError || /failed to fetch|network|load failed|fetch failed/i.test(msg)
}

async function insert(rows: PendingExpense[]): Promise<void> {
  const { error } = await supabase.from('expenses').upsert(rows, { onConflict: 'id', ignoreDuplicates: true })
  if (error) throw new Error(error.message)
}

/** Saves now if possible, otherwise queues. Returns which one happened. */
export async function addExpense(input: ExpenseInput): Promise<'saved' | 'queued'> {
  const row: PendingExpense = { ...input, id: crypto.randomUUID(), created_at: new Date().toISOString() }
  if (!navigator.onLine) { setPending([...getPending(), row]); return 'queued' }
  try {
    await insert([row])
    return 'saved'
  } catch (e) {
    if (!isNetworkError(e)) throw e
    setPending([...getPending(), row])
    return 'queued'
  }
}

let flushing: Promise<number> | null = null

/** Sends queued expenses. Resolves with how many were sent (0 if offline or nothing queued). */
export function flushPending(): Promise<number> {
  if (flushing) return flushing
  flushing = (async () => {
    const list = getPending()
    if (list.length === 0 || !navigator.onLine) return 0
    try {
      await insert(list)
    } catch (e) {
      if (isNetworkError(e)) return 0
      throw e
    }
    const sent = new Set(list.map((p) => p.id))
    setPending(getPending().filter((p) => !sent.has(p.id)))
    return list.length
  })().finally(() => { flushing = null })
  return flushing
}

export function pendingAsExpenses(from: string, to: string): (Expense & { pending: true })[] {
  return getPending()
    .filter((p) => p.spent_on >= from && p.spent_on < to)
    .map((p) => ({ ...p, pending: true as const }))
}
