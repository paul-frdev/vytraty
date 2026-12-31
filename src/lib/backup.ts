import { INCOME_COLUMNS, PLANNED_COLUMNS, RECURRING_COLUMNS, REGULAR_INCOME_COLUMNS } from './api'
import { supabase } from './supabase'
import { parseCsv, toCsv } from './csv'
import { parseDate, parseMoney } from './parse'
import { CATEGORY_COLORS } from './palette'
import { MAX_SPLITS } from './splits'
import type { Budget, Category, Expense, Income, PlannedExpense, RecurringPayment, RegularIncome, Split } from './types'

export interface BackupFile {
  app: 'vytraty'
  version: 1
  exported_at: string
  categories: Category[]
  expenses: Expense[]
  budgets: Budget[]
  recurring?: RecurringPayment[] // since Dec 2026; older files have none
  planned?: PlannedExpense[] // likewise
  income?: (Omit<Income, 'regular_id'> & Partial<Pick<Income, 'regular_id'>>)[] // the first files with income have no regular_id
  regular_income?: RegularIncome[]
}

/** `optional`: a table whose migration may not have been run yet reads as empty. Any other failure must stop the copy, not thin it out. */
async function all<T>(table: string, columns: string, optional = false): Promise<T[]> {
  const out: T[] = []
  const page = 1000
  for (let from = 0; ; from += page) {
    const { data, error } = await supabase.from(table).select(columns).order('id').range(from, from + page - 1)
    if (optional && error?.code === 'PGRST205') return []
    if (error) throw new Error(error.message)
    out.push(...((data ?? []) as T[]))
    if (!data || data.length < page) return out
  }
}

export async function fetchBackup(): Promise<BackupFile> {
  const [categories, expenses, budgets, recurring, planned, income, regular_income] = await Promise.all([
    all<Category>('categories', 'id, name, icon, color, sort_order, archived'),
    all<Expense>('expenses', '*').then((rows) => rows.map(({ id, amount_kop, category_id, spent_on, period_end, comment, icon, splits, recurring_id, created_at }) => ({ id, amount_kop, category_id, spent_on, period_end, comment, created_at, ...(icon ? { icon } : {}), ...(splits?.length ? { splits } : {}), ...(recurring_id ? { recurring_id } : {}) }))),
    all<Budget>('budgets', '*').then((rows) => rows.map(({ id, category_id, monthly_limit_kop, warn_at_percent, period }) => ({ id, category_id, monthly_limit_kop, warn_at_percent, ...(period === 'week' ? { period } : {}) }))),
    all<RecurringPayment>('recurring_payments', RECURRING_COLUMNS, true), // migration 0005
    all<PlannedExpense>('planned_expenses', PLANNED_COLUMNS, true), // migration 0013
    all<Income>('income', INCOME_COLUMNS, true), // migration 0015
    all<RegularIncome>('regular_income', REGULAR_INCOME_COLUMNS, true),
  ])
  expenses.sort((a, b) => a.spent_on.localeCompare(b.spent_on) || a.created_at.localeCompare(b.created_at))
  return { app: 'vytraty', version: 1, exported_at: new Date().toISOString(), categories, expenses, budgets, recurring, planned, income, regular_income }
}

const csvMoney = (kop: number) => (kop / 100).toFixed(2).replace('.', ',')

/** One row per receipt; «Поділ» lists the parts in other categories: «180,00 Побутова хімія | 50,00 Аптека». */
export function backupToCsv(b: BackupFile): string {
  const names = new Map(b.categories.map((c) => [c.id, c.name]))
  const rows: (string | number)[][] = [['Дата', 'Сума', 'Категорія', 'Коментар', 'Період до', 'Поділ']]
  for (const e of b.expenses) {
    rows.push([e.spent_on, csvMoney(e.amount_kop), names.get(e.category_id ?? '') ?? '', e.comment ?? '', e.period_end ?? '',
      (e.splits ?? []).map((p) => `${csvMoney(p.amount_kop)} ${names.get(p.category_id) ?? 'Інше'}`).join(' | ')])
  }
  return toCsv(rows)
}

export function download(filename: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/* ---------- Import ---------- */

interface ImportSplit { category: string; amount_kop: number }
interface ImportRow { spent_on: string; period_end: string | null; amount_kop: number; category: string; comment: string | null; icon?: string | null; splits?: ImportSplit[]; recurring_id?: string } // recurring_id: as in the file
export interface ImportResult { added: number; skipped: number; newCategories: number; recurring: number; planned: number; income: number; errors: string[] }

/** Reads the «Поділ» column; null when it makes no sense for this amount. */
function parseSplits(text: string, total: number): ImportSplit[] | null {
  const splits: ImportSplit[] = []
  // A category name may contain «|», so a new part starts only where an amount follows.
  for (const part of text.split(/\s*\|\s*(?=\d+[.,]\d\d\s)/)) {
    const m = /^(\d+[.,]\d\d)\s+(\S.*)$/.exec(part.trim())
    const amount_kop = m ? parseMoney(m[1]) : NaN
    if (!m || !(amount_kop > 0)) return null
    splits.push({ category: m[2], amount_kop })
  }
  return splits.length <= MAX_SPLITS && splits.reduce((s, p) => s + p.amount_kop, 0) < total ? splits : null
}

export function rowsFromCsv(text: string): { rows: ImportRow[]; errors: string[] } {
  const table = parseCsv(text)
  const errors: string[] = []
  const rows: ImportRow[] = []
  if (table.length === 0) return { rows, errors: ['Файл порожній.'] }
  // Find columns by header name; fall back to Дата;Сума;Категорія;Коментар order.
  const head = table[0].map((h) => h.trim().toLowerCase())
  const find = (...names: string[]) => head.findIndex((h) => names.includes(h))
  let iDate = find('дата', 'date', 'spent_on')
  let iAmount = find('сума', 'amount', 'sum')
  let iCat = find('категорія', 'category')
  let iComment = find('коментар', 'comment', 'note')
  let iEnd = find('період до', 'period_end', 'period end', 'до')
  let iSplits = find('поділ')
  const hasHeader = iDate >= 0 && iAmount >= 0
  if (!hasHeader) { iDate = 0; iAmount = 1; iCat = 2; iComment = 3; iEnd = 4; iSplits = 5 }
  table.slice(hasHeader ? 1 : 0).forEach((r, idx) => {
    const line = idx + (hasHeader ? 2 : 1)
    const spent_on = parseDate(r[iDate] ?? '')
    const amount_kop = parseMoney(r[iAmount] ?? '')
    if (!spent_on) return errors.push(`Рядок ${line}: незрозуміла дата «${r[iDate] ?? ''}»`)
    if (!(amount_kop > 0)) return errors.push(`Рядок ${line}: незрозуміла сума «${r[iAmount] ?? ''}»`)
    const endRaw = (iEnd >= 0 ? r[iEnd] : '')?.trim() ?? ''
    const period_end = endRaw ? parseDate(endRaw) : null
    if (period_end === '') return errors.push(`Рядок ${line}: незрозуміла дата кінця періоду «${endRaw}»`)
    if (period_end && period_end < spent_on) return errors.push(`Рядок ${line}: кінець періоду раніше за початок`)
    const splitsRaw = (iSplits >= 0 ? r[iSplits] : '')?.trim() ?? ''
    const splits = splitsRaw ? parseSplits(splitsRaw, amount_kop) : []
    if (!splits) return errors.push(`Рядок ${line}: незрозумілий поділ «${splitsRaw}»`)
    rows.push({ spent_on, period_end, amount_kop, category: (iCat >= 0 ? r[iCat] : '')?.trim() || 'Інше', comment: (iComment >= 0 ? r[iComment] : '')?.trim() || null, ...(splits.length ? { splits } : {}) })
  })
  return { rows, errors }
}

export function rowsFromBackup(b: BackupFile): ImportRow[] {
  const names = new Map(b.categories.map((c) => [c.id, c.name]))
  return b.expenses.map((e) => ({ spent_on: e.spent_on, period_end: e.period_end ?? null, amount_kop: e.amount_kop, category: names.get(e.category_id ?? '') ?? 'Інше', comment: e.comment, ...(e.icon ? { icon: e.icon } : {}), ...(e.recurring_id ? { recurring_id: e.recurring_id } : {}),
    ...(e.splits?.length ? { splits: e.splits.map((p) => ({ category: names.get(p.category_id) ?? 'Інше', amount_kop: p.amount_kop })) } : {}) }))
}

export function parseBackupJson(text: string): BackupFile {
  const data = JSON.parse(text)
  if (data?.app !== 'vytraty' || !Array.isArray(data.expenses) || !Array.isArray(data.categories)) {
    throw new Error('Це не файл резервної копії «Витрат».')
  }
  return data as BackupFile
}

const key = (r: { spent_on: string; period_end?: string | null; amount_kop: number; category: string; comment: string | null }) =>
  [r.spent_on, r.period_end ?? '', r.amount_kop, r.category.toLowerCase(), (r.comment ?? '').trim()].join('|')

/**
 * Adds rows that are not already present (same date, amount, category and comment; two identical
 * purchases in the file stay two),
 * creating missing categories by name. Safe to run twice on the same file.
 */
export async function importRows(rows: ImportRow[], budgetsFrom?: BackupFile): Promise<ImportResult> {
  const current = await fetchBackup()
  const catByName = new Map(current.categories.map((c) => [c.name.toLowerCase(), c]))
  const names = new Map(current.categories.map((c) => [c.id, c.name]))
  const existing = new Map<string, number>()
  for (const e of current.expenses) {
    const k = key({ ...e, category: names.get(e.category_id ?? '') ?? 'Інше' })
    existing.set(k, (existing.get(k) ?? 0) + 1)
  }

  let newCategories = 0
  // A JSON backup brings all its categories, even if no expense uses them: limits and recurring payments may.
  const needed = [...new Set([...rows.flatMap((r) => [r.category, ...(r.splits ?? []).map((p) => p.category)]), ...(budgetsFrom?.categories ?? []).map((c) => c.name)])].filter((n) => !catByName.has(n.toLowerCase()))
  let order = Math.max(0, ...current.categories.map((c) => c.sort_order))
  for (const name of needed) {
    const src = budgetsFrom?.categories.find((c) => c.name.toLowerCase() === name.toLowerCase())
    const { data, error } = await supabase
      .from('categories')
      .insert({ name, color: src?.color ?? CATEGORY_COLORS[(current.categories.length + newCategories) % CATEGORY_COLORS.length], icon: src?.icon ?? null, sort_order: ++order, archived: src?.archived ?? false })
      .select('id, name, icon, color, sort_order, archived')
      .single()
    if (error) throw new Error(error.message)
    catByName.set(name.toLowerCase(), data as Category)
    newCategories++
  }

  // Recurring payments from a JSON backup: skip ones that already exist (same name, amount, frequency and start).
  // Their progress (next charge date) is kept, so charges already in the file are not added a second time.
  // They go before the expenses, so that the ones they recorded can be linked to them again.
  let recurring = 0
  const recurringIds = new Map<string, string>() // id in the file → id here
  if (budgetsFrom?.recurring?.length) {
    const srcNames = new Map(budgetsFrom.categories.map((c) => [c.id, c.name.toLowerCase()]))
    const sameKey = (r: RecurringPayment) => [r.title.trim().toLowerCase(), r.amount_kop, r.frequency, r.start_date].join('|')
    const have = new Map((await all<RecurringPayment>('recurring_payments', RECURRING_COLUMNS)).map((r) => [sameKey(r), r.id]))
    for (const r of budgetsFrom.recurring) {
      let id = have.get(sameKey(r))
      if (!id) {
        const categoryId = r.category_id ? catByName.get(srcNames.get(r.category_id) ?? '')?.id ?? null : null
        const { data, error } = await supabase.from('recurring_payments').insert({
          title: r.title, amount_kop: r.amount_kop, category_id: categoryId, frequency: r.frequency, start_date: r.start_date,
          occurrences: r.occurrences, next_due: r.next_due, remind_days_before: r.remind_days_before, active: r.active,
        }).select('id').single()
        if (error) throw new Error(error.message)
        id = (data as { id: string }).id
        have.set(sameKey(r), id)
        recurring++
      }
      recurringIds.set(r.id, id)
    }
  }

  // The database allows one linked expense per payment and date (migration 0005): a second one is added without the link.
  const charged = new Set(current.expenses.filter((e) => e.recurring_id).map((e) => `${e.recurring_id} ${e.spent_on}`))
  const toInsert: { spent_on: string; period_end: string | null; amount_kop: number; category_id: string; comment: string | null; icon?: string; splits?: Split[]; recurring_id?: string }[] = []
  let skipped = 0
  for (const r of rows) {
    const k = key(r)
    const same = existing.get(k) ?? 0
    if (same > 0) { existing.set(k, same - 1); skipped++; continue }
    const paymentId = recurringIds.get(r.recurring_id ?? '')
    const link = paymentId && !charged.has(`${paymentId} ${r.spent_on}`) ? paymentId : undefined
    if (link) charged.add(`${link} ${r.spent_on}`)
    toInsert.push({ spent_on: r.spent_on, period_end: r.period_end, amount_kop: r.amount_kop, category_id: catByName.get(r.category.toLowerCase())!.id, comment: r.comment, ...(r.icon ? { icon: r.icon } : {}), ...(link ? { recurring_id: link } : {}),
      ...(r.splits?.length ? { splits: r.splits.map((p) => ({ category_id: catByName.get(p.category.toLowerCase())!.id, amount_kop: p.amount_kop })) } : {}) })
  }
  for (let i = 0; i < toInsert.length; i += 500) {
    const { error } = await supabase.from('expenses').insert(toInsert.slice(i, i + 500))
    if (error) throw new Error(error.message)
  }

  // Budgets from a JSON backup: only add ones that don't exist yet for that scope.
  if (budgetsFrom) {
    const srcNames = new Map(budgetsFrom.categories.map((c) => [c.id, c.name.toLowerCase()]))
    for (const b of budgetsFrom.budgets ?? []) {
      const catId = b.category_id === null ? null : catByName.get(srcNames.get(b.category_id) ?? '')?.id
      if (catId === undefined) continue
      if (current.budgets.some((x) => x.category_id === catId)) continue
      const { error } = await supabase.from('budgets').insert({ category_id: catId, monthly_limit_kop: b.monthly_limit_kop, warn_at_percent: b.warn_at_percent, ...(b.period === 'week' && catId ? { period: b.period } : {}) })
      if (error) throw new Error(error.message)
    }
  }

  // Plans: skip ones already there (same name, amount and date).
  let planned = 0
  if (budgetsFrom?.planned?.length) {
    const srcNames = new Map(budgetsFrom.categories.map((c) => [c.id, c.name.toLowerCase()]))
    const planKey = (p: PlannedExpense) => [p.title.trim().toLowerCase(), p.amount_kop, p.due_date].join('|')
    const existingKeys = new Set((await all<PlannedExpense>('planned_expenses', PLANNED_COLUMNS)).map(planKey))
    for (const p of budgetsFrom.planned) {
      if (existingKeys.has(planKey(p))) continue
      existingKeys.add(planKey(p))
      const { error } = await supabase.from('planned_expenses').insert({
        title: p.title, amount_kop: p.amount_kop, due_date: p.due_date,
        category_id: catByName.get(srcNames.get(p.category_id ?? '') ?? '')?.id ?? null,
      })
      if (error) throw new Error(error.message)
      planned++
    }
  }

  // Income: monthly ones like recurring payments, entries like expenses (two identical ones stay two).
  // Monthly ones go first, so that the entries recorded from them can be linked to them again.
  let income = 0
  const regularIds = new Map<string, string>() // id in the file → id here
  if (budgetsFrom?.regular_income?.length) {
    const regularKey = (r: RegularIncome) => [r.source.toLowerCase(), r.amount_kop, r.start_date, (r.comment ?? '').trim()].join('|')
    const have = new Map((current.regular_income ?? []).map((r) => [regularKey(r), r.id]))
    for (const r of budgetsFrom.regular_income) {
      let id = have.get(regularKey(r))
      if (!id) {
        const { data, error } = await supabase.from('regular_income')
          .insert({ source: r.source, amount_kop: r.amount_kop, comment: r.comment, start_date: r.start_date, occurrences: r.occurrences, next_due: r.next_due })
          .select('id').single()
        if (error) throw new Error(error.message)
        id = (data as { id: string }).id
        have.set(regularKey(r), id)
        income++
      }
      regularIds.set(r.id, id)
    }
  }
  if (budgetsFrom?.income?.length) {
    const entryKey = (i: Pick<Income, 'received_on' | 'amount_kop' | 'source' | 'comment'>) => [i.received_on, i.amount_kop, i.source.toLowerCase(), (i.comment ?? '').trim()].join('|')
    const have = new Map<string, number>()
    for (const i of current.income ?? []) have.set(entryKey(i), (have.get(entryKey(i)) ?? 0) + 1)
    // The database allows one linked entry per date (migration 0015): a second one is added without the link.
    const linked = new Set((current.income ?? []).filter((i) => i.regular_id).map((i) => `${i.regular_id} ${i.received_on}`))
    const fresh: Omit<Income, 'id'>[] = []
    for (const i of budgetsFrom.income) {
      const same = have.get(entryKey(i)) ?? 0
      if (same > 0) { have.set(entryKey(i), same - 1); continue }
      const regularId = regularIds.get(i.regular_id ?? '')
      const link = `${regularId} ${i.received_on}`
      const free = regularId !== undefined && !linked.has(link)
      if (free) linked.add(link)
      fresh.push({ source: i.source, amount_kop: i.amount_kop, comment: i.comment, received_on: i.received_on, regular_id: free ? regularId : null })
    }
    for (let i = 0; i < fresh.length; i += 500) {
      const { error } = await supabase.from('income').insert(fresh.slice(i, i + 500))
      if (error) throw new Error(error.message)
    }
    income += fresh.length
  }

  return { added: toInsert.length, skipped, newCategories, recurring, planned, income, errors: [] }
}
