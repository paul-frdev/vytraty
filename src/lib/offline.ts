import { deviceOwner } from './cache'
import { supabase } from './supabase'
import type { Expense, ExpenseInput } from './types'

/**
 * Changes made without internet are kept in localStorage and sent when the
 * connection returns. Each change is one operation, at most one per expense:
 *   add    — a new expense, with a client-made id so re-sending is safe;
 *   update — an edit of an expense that is already on the server;
 *   delete — removal of an expense that is already on the server.
 * Editing or deleting a change that is still waiting merges into it.
 *
 * If the server refuses an operation (not a network problem), it stays in the
 * queue with `error` set and is not retried until the person edits it, so one
 * bad record no longer blocks the rest.
 *
 * Each operation remembers its account (`owner`); other accounts on the same device neither see nor send it.
 */
export type QueuedRow = Expense & { id: string; created_at: string }
export interface PendingOp { op: 'add' | 'update' | 'delete'; id: string; row: QueuedRow; error?: string; owner?: string }

const KEY = 'vytraty.pending-expenses'
const listeners = new Set<() => void>()
const syncedListeners = new Set<(sent: number) => void>()

function strip(e: Expense): QueuedRow {
  const { pending: _p, pendingError: _e, ...row } = e
  return row
}

function readQueue(): PendingOp[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? '[]') as (PendingOp | QueuedRow)[]
    // Older versions stored bare rows: those were all additions.
    return list.map((p) => ('op' in p ? p : { op: 'add' as const, id: p.id, row: p }))
  } catch {
    return []
  }
}

// Operations saved before `owner` existed belong to whoever is signed in.
const isMine = (p: PendingOp) => !p.owner || p.owner === deviceOwner()

export function getPending(): PendingOp[] {
  return readQueue().filter(isMine)
}

function setPending(list: PendingOp[]) {
  localStorage.setItem(KEY, JSON.stringify([...readQueue().filter((p) => !isMine(p)), ...list]))
  listeners.forEach((l) => l())
}

export function onPendingChange(fn: () => void): () => void {
  listeners.add(fn)
  return () => { listeners.delete(fn) }
}

/** Called after queued changes reach the server, so screens can reload fresh data. */
export function onSynced(fn: (sent: number) => void): () => void {
  syncedListeners.add(fn)
  return () => { syncedListeners.delete(fn) }
}

/** How many queued changes the server refused (shown in the list for the person to fix). */
export function refusedCount(): number {
  return getPending().filter((p) => p.error).length
}

export function isNetworkError(e: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true
  return isConnectionFailure(e)
}

function isConnectionFailure(e: unknown): boolean {
  const msg = e instanceof Error ? e.message : String(e)
  return e instanceof TypeError || /failed to fetch|network|load failed|fetch failed|internet connection/i.test(msg)
}

/** What to show the person when something failed: browsers describe a lost connection in English, each in its own words. */
export function errorText(e: unknown): string {
  if (isConnectionFailure(e)) return 'Немає зв\'язку з сервером. Спробуйте ще раз, коли інтернет з\'явиться.'
  return e instanceof Error ? e.message : String(e)
}

class DbError extends Error {
  code?: string
  constructor(message: string, code?: string) { super(message); this.code = code }
}

function editable(row: QueuedRow): ExpenseInput {
  const out: ExpenseInput = { amount_kop: row.amount_kop, category_id: row.category_id, spent_on: row.spent_on, period_end: row.period_end ?? null, comment: row.comment }
  // Sent only when set (or cleared), so saving works before migration 0009 adds the column.
  if (row.icon !== undefined) out.icon = row.icon
  if (row.splits !== undefined) out.splits = row.splits // likewise, migration 0011
  return out
}

async function send(p: PendingOp): Promise<void> {
  let res
  if (p.op === 'add') {
    const { id, created_at, recurring_id } = p.row
    const row = { id, created_at, ...editable(p.row), ...(recurring_id ? { recurring_id } : {}) }
    res = await supabase.from('expenses').upsert(row, { onConflict: 'id', ignoreDuplicates: true })
  } else if (p.op === 'update') {
    res = await supabase.from('expenses').update(editable(p.row)).eq('id', p.id)
  } else {
    res = await supabase.from('expenses').delete().eq('id', p.id)
  }
  if (res.error) throw new DbError(res.error.message, res.error.code)
}

/** Sends one operation; if its category was deleted meanwhile, sends it without a category. */
async function sendWithFallback(p: PendingOp): Promise<void> {
  try {
    await send(p)
  } catch (e) {
    if (p.op !== 'delete' && e instanceof DbError && e.code === '23503' && p.row.category_id) {
      await send({ ...p, row: { ...p.row, category_id: null } })
      return
    }
    throw e
  }
}

/** Puts an operation in the queue, merging it with one already waiting for the same expense. */
function enqueue(next: PendingOp) {
  // Signed out while it was being saved: kept for its own account, not merged with anything here.
  if (!isMine(next)) { localStorage.setItem(KEY, JSON.stringify([...readQueue().filter((p) => p.id !== next.id), next])); return }
  const list = getPending()
  const i = list.findIndex((p) => p.id === next.id)
  if (i < 0) { setPending([...list, next]); return }
  const prev = list[i]
  let merged: PendingOp | null = next
  if (prev.op === 'add' && next.op === 'update') merged = { ...next, op: 'add' }
  else if (prev.op === 'add' && next.op === 'delete') merged = null // never reached the server
  else if (prev.op === 'delete' && next.op === 'add') merged = null // undo of a delete that was not sent yet
  setPending(merged ? list.map((p, j) => (j === i ? merged : p)) : list.filter((_, j) => j !== i))
}

const saving = new Set<Promise<unknown>>()

function track<T>(p: Promise<T>): Promise<T> {
  saving.add(p)
  const done = () => { saving.delete(p) }
  p.then(done, done)
  return p
}

/** Resolves when nothing is being saved: every change is then on the server, in the queue or refused. */
export async function savesSettled(): Promise<void> {
  await Promise.allSettled([...saving])
}

/** Saves now if possible, otherwise queues. Returns which one happened. */
function apply(change: PendingOp): Promise<'saved' | 'queued'> {
  return track(applyNow({ ...change, owner: deviceOwner() ?? undefined }))
}

async function applyNow(p: PendingOp): Promise<'saved' | 'queued'> {
  // A change to an expense that is still waiting is merged locally and sent with it.
  if (getPending().some((q) => q.id === p.id) || !navigator.onLine) {
    enqueue(p)
    void flushPending().catch(() => {})
    return 'queued'
  }
  try {
    await sendWithFallback(p)
    return 'saved'
  } catch (e) {
    if (!isNetworkError(e)) throw e
    enqueue(p)
    return 'queued'
  }
}

/** A new expense as it will be saved, with an id made here. */
export const newRow = (input: ExpenseInput, at = Date.now()): QueuedRow => ({ ...input, id: crypto.randomUUID(), created_at: new Date(at).toISOString(), recurring_id: null })

/**
 * Saves several new expenses in one request, so the server takes all of them or none (then it throws).
 * Offline they wait in the queue. Returns them as saved, for «Скасувати». The first one ends up on top of its day.
 */
export function addExpenses(inputs: ExpenseInput[]): Promise<Expense[]> {
  const now = Date.now()
  return track(addMany(inputs.map((input, i) => newRow(input, now - i)), deviceOwner() ?? undefined))
}

async function addMany(rows: QueuedRow[], owner: string | undefined): Promise<Expense[]> {
  if (navigator.onLine) {
    try {
      const { error } = await supabase.from('expenses').upsert(rows.map((r) => ({ id: r.id, created_at: r.created_at, ...editable(r) })), { onConflict: 'id', ignoreDuplicates: true })
      if (!error) return rows
      // A category deleted meanwhile (23503): the queue sends them one by one and drops only that category.
      if (error.code !== '23503') throw new DbError(error.message, error.code)
    } catch (e) {
      if (!isNetworkError(e)) throw e
    }
  }
  for (const row of rows) enqueue({ op: 'add', id: row.id, owner, row })
  await flushPending().catch(() => 0)
  return rows
}

export function addExpense(input: ExpenseInput, row = newRow(input)): Promise<'saved' | 'queued'> {
  return apply({ op: 'add', id: row.id, row })
}

export function updateExpense(expense: Expense, input: ExpenseInput): Promise<'saved' | 'queued'> {
  return apply({ op: 'update', id: expense.id, row: { ...strip(expense), ...input } })
}

/**
 * Puts several expenses into one category. Online it is a single request that changes only the category,
 * so either all of them move or none; expenses still waiting to be sent, or all of them offline, go through the queue.
 */
export function moveExpenses(expenses: Expense[], categoryId: string | null): Promise<void> {
  return track(moveNow(expenses, categoryId, deviceOwner() ?? undefined))
}

async function moveNow(expenses: Expense[], categoryId: string | null, owner: string | undefined): Promise<void> {
  const waiting = new Set(getPending().map((p) => p.id))
  const direct = navigator.onLine ? expenses.filter((e) => !waiting.has(e.id)) : []
  // Ids travel in the address, so a very long list is split.
  for (let i = 0; i < direct.length; i += 100) {
    const part = direct.slice(i, i + 100)
    try {
      const { error } = await supabase.from('expenses').update({ category_id: categoryId }).in('id', part.map((e) => e.id))
      if (error) throw new DbError(error.message, error.code)
    } catch (e) {
      if (!isNetworkError(e)) throw e
      for (const x of part) enqueueMove(x, categoryId, owner)
    }
  }
  for (const e of expenses) if (!direct.includes(e)) enqueueMove(e, categoryId, owner)
  if (getPending().length > 0) void flushPending().catch(() => {})
}

function enqueueMove(expense: Expense, categoryId: string | null, owner: string | undefined) {
  enqueue({ op: 'update', id: expense.id, owner, row: { ...strip(expense), category_id: categoryId } })
}

export function deleteExpense(expense: Expense): Promise<'saved' | 'queued'> {
  return apply({ op: 'delete', id: expense.id, row: strip(expense) })
}

/** Puts a just-deleted expense back, with the same id and date added (for «Повернути»). */
export function restoreExpense(expense: Expense): Promise<'saved' | 'queued'> {
  return apply({ op: 'add', id: expense.id, row: strip(expense) })
}

let flushing: Promise<number> | null = null

/**
 * Sends queued changes. Resolves with how many were sent (0 if offline or nothing queued).
 * Changes the server refuses stay in the queue, marked with `error` (see refusedCount).
 */
export function flushPending(): Promise<number> {
  if (flushing) return flushing
  flushing = (async () => {
    if (!navigator.onLine) return 0
    const todo = getPending().filter((p) => !p.error)
    let sent = 0
    for (const p of todo) {
      // Cleared meanwhile (sign-out): must not be sent to the next account.
      if (!getPending().some((q) => q.id === p.id)) continue
      try {
        await sendWithFallback(p)
      } catch (e) {
        if (isNetworkError(e)) break
        const error = e instanceof Error ? e.message : String(e)
        const same = (q: PendingOp) => q.id === p.id && JSON.stringify(q) === JSON.stringify(p)
        // A refused delete is dropped (the expense simply shows up again); others stay, marked, for the person to fix.
        setPending(p.op === 'delete' ? getPending().filter((q) => !same(q)) : getPending().map((q) => (same(q) ? { ...q, error } : q)))
        continue
      }
      sent++
      // Remove it unless it was changed again while being sent.
      setPending(getPending().filter((q) => !(q.id === p.id && JSON.stringify(q) === JSON.stringify(p))))
    }
    if (sent > 0) syncedListeners.forEach((l) => l(sent))
    return sent
  })().finally(() => { flushing = null })
  return flushing
}

/**
 * Applies the waiting changes to a month loaded from the server (or the cache):
 * hides deleted rows, shows edited ones with their new values, adds new ones.
 */
export function withPending(server: Expense[], from: string, to: string): Expense[] {
  const ops = getPending()
  if (ops.length === 0) return server
  const byId = new Map(ops.map((p) => [p.id, p]))
  const out: Expense[] = server.filter((e) => !byId.has(e.id))
  for (const p of ops) {
    if (p.op === 'delete') continue
    if (p.row.spent_on < from || p.row.spent_on >= to) continue
    out.push({ ...p.row, pending: true, pendingError: p.error })
  }
  return out.sort((a, b) => b.spent_on.localeCompare(a.spent_on) || b.created_at.localeCompare(a.created_at))
}
