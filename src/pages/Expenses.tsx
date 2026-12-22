import { useEffect, useMemo, useState } from 'react'
import { CategoryBadge } from '../components/CategoryBadge'
import { withIcon } from '../lib/categoryIcons'
import { ExpenseSheet } from '../components/ExpenseSheet'
import { Icon } from '../components/Icon'
import { MonthSwitcher } from '../components/MonthSwitcher'
import { Card, Chip, ErrorText, Loading, PageBody, PageHeader, Skeleton, Toast } from '../components/ui'
import { cn, overTone, warnTone } from '../components/styles'
import { dayTitle, periodTitle } from '../lib/dates'
import { currentYM, monthProgress, type YM } from '../lib/month'
import { useMonthExpenses } from '../lib/useMonthExpenses'
import { formatKop, formatWhole } from '../lib/money'
import { useCountUp } from '../lib/motion'
import type { Budget, Category, Expense, RecurringPayment, WatchItem } from '../lib/types'
import { DealsCard } from '../components/DealsCard'
import { dueLabel, plannedThisMonth, upcoming } from '../lib/recurring'
import { dailyAllowance, totalKop } from '../lib/stats'
import { restoreExpense, withPending } from '../lib/offline'
import { listAllExpenses } from '../lib/api'
import { expenseMatcher } from '../lib/search'

interface Props { categories: Category[]; catsLoading: boolean; budgets: Budget[]; ym: YM; onYmChange: (ym: YM) => void; onSaved: () => void; onOpenBudget: () => void; recurring: RecurringPayment[] | null; onOpenRecurring: () => void; dataVersion: number; watch: WatchItem[] | null; onOpenDeals: () => void }

export function Expenses({ categories, catsLoading, budgets, ym, onYmChange, onSaved, onOpenBudget, recurring, onOpenRecurring, dataVersion, watch, onOpenDeals }: Props) {
  const [filter, setFilter] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [allTime, setAllTime] = useState(false)
  const [allRows, setAllRows] = useState<{ version: number; rows: Expense[] | null; error: string } | null>(null)
  const [sheet, setSheet] = useState<{ expense?: Expense } | null>(null)
  const [deleted, setDeleted] = useState<Expense | null>(null)
  const [undoError, setUndoError] = useState('')
  // «Повернути» stays for a few seconds after a delete.
  useEffect(() => {
    if (!deleted) return
    const t = setTimeout(() => setDeleted(null), 6000)
    return () => clearTimeout(t)
  }, [deleted])

  async function undoDelete() {
    if (!deleted) return
    const e = deleted
    setDeleted(null)
    try {
      await restoreExpense(e)
      onSaved()
    } catch (err) {
      setUndoError((err as Error).message)
    }
  }
  const { expenses, loading, error } = useMonthExpenses(ym, dataVersion)
  // Rows need their category names, so the list waits for both.
  const listLoading = catsLoading || (loading && expenses.length === 0)

  const byId = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories])
  const monthTotal = useCountUp(expenses.reduce((s, e) => s + e.amount_kop, 0))

  const matches = useMemo(() => expenseMatcher(query, categories), [query, categories])
  const searchAll = allTime && matches !== null

  // «За весь час»: every expense is loaded once, and again after a change.
  useEffect(() => {
    if (!searchAll || allRows?.version === dataVersion) return
    let cancelled = false
    listAllExpenses()
      .then((rows) => { if (!cancelled) setAllRows({ version: dataVersion, rows, error: '' }) })
      .catch((e: Error) => { if (!cancelled) setAllRows((s) => ({ version: dataVersion, rows: s?.rows ?? null, error: e.message })) })
    return () => { cancelled = true }
  }, [searchAll, dataVersion, allRows?.version])

  const source = searchAll ? withPending(allRows?.rows ?? [], '0001-01-01', '9999-12-31') : expenses
  const allLoading = searchAll && !allRows?.rows && !allRows?.error
  const visible = source.filter((e) => {
    if (filter && e.category_id !== filter) return false
    return matches ? matches(e) : true
  })
  const visibleTotal = visible.reduce((s, e) => s + e.amount_kop, 0)

  const days: { date: string; total: number; items: Expense[] }[] = []
  for (const e of visible) {
    const last = days[days.length - 1]
    if (last && last.date === e.spent_on) { last.items.push(e); last.total += e.amount_kop }
    else days.push({ date: e.spent_on, total: e.amount_kop, items: [e] })
  }

  const usedCats = categories.filter((c) => !c.archived || expenses.some((e) => e.category_id === c.id))
  const alerts = budgetAlerts(budgets, expenses, byId)
  const lastCategoryId = expenses[0]?.category_id ?? null
  const soon = upcoming(recurring ?? [])
  const now = currentYM()
  const isCurrentMonth = ym.y === now.y && ym.m === now.m

  // «Можна … на день» under the month total: needs an overall limit; hidden once nothing is left (the budget warning says it).
  const overall = budgets.find((b) => b.category_id === null)
  const { days: monthDays, passed } = monthProgress(ym)
  const perDay = overall && recurring && isCurrentMonth && !loading && !error
    ? dailyAllowance(overall.monthly_limit_kop, totalKop(expenses), plannedThisMonth(recurring, expenses), monthDays - passed + 1).perDay
    : 0
  const perDayLoading = overall && isCurrentMonth && !error && (loading || !recurring)

  return (
    <>
      <PageHeader>
        <MonthSwitcher ym={ym} onChange={onYmChange}>
          {loading && expenses.length === 0
            ? <Skeleton className="mt-1.5 mb-1 h-7 w-36" />
            : <div className="mt-0.5 text-[26px] font-bold">{formatKop(monthTotal)}</div>}
          {perDayLoading && <Skeleton className="my-1 h-4 w-32" />}
          {perDay >= 100 && (
            <button type="button" onClick={onOpenBudget} className="-my-1 min-h-8 px-3 text-[13px] text-muted">
              Можна <b className="font-semibold text-accent">{formatWhole(perDay)}</b> {passed < monthDays ? 'на день' : 'сьогодні'}
            </button>
          )}
        </MonthSwitcher>
        {alerts.length > 0 && (
          <button
            type="button"
            onClick={onOpenBudget}
            className={cn('flex min-h-10 animate-rise-in items-center gap-2 rounded-xl border px-3 py-2 text-left text-[13px]', alerts.some((a) => a.over) ? overTone : warnTone)}
          >
            <Icon name="warning" size={18} />
            <span>{alerts.map((a) => `${a.label}: ${a.pct}%`).join(' · ')}</span>
          </button>
        )}
        {soon.length > 0 && (
          <button
            type="button"
            onClick={onOpenRecurring}
            className="flex min-h-10 animate-rise-in items-center gap-2 rounded-xl border border-accent/30 bg-accent-soft px-3 py-2 text-left text-[13px] text-ink"
          >
            <span className="text-accent"><Icon name="bell" size={18} /></span>
            <span>Скоро: {soon.map((r) => `${r.title} ${formatKop(r.amount_kop)} ${dueLabel(r.next_due)}`).join(' · ')}</span>
          </button>
        )}
        <label className="flex h-11 items-center gap-2 rounded-xl bg-surface-2 px-3 text-muted">
          <Icon name="search" size={18} />
          <input className="flex-1 border-0 bg-transparent text-[15px] text-ink outline-none" placeholder="Пошук: магазин, коментар, сума" aria-label="Пошук" type="search" enterKeyHint="search" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        {matches && (
          <div className="flex items-center gap-2">
            <Chip on={!allTime} onClick={() => setAllTime(false)}>Цей місяць</Chip>
            <Chip on={allTime} onClick={() => setAllTime(true)}>За весь час</Chip>
            {!allLoading && !listLoading && <span className="ml-auto text-[13px] text-muted whitespace-nowrap">{visible.length} · {formatKop(visibleTotal)}</span>}
          </div>
        )}
        <div className="scrollbar-none flex gap-2 overflow-x-auto">
          <Chip on={filter === null} onClick={() => setFilter(null)}>Усі</Chip>
          {catsLoading && <ChipsSkeleton />}
          {usedCats.map((c) => (
            <Chip key={c.id} on={filter === c.id} onClick={() => setFilter(filter === c.id ? null : c.id)}>{c.name}</Chip>
          ))}
        </div>
      </PageHeader>

      {listLoading ? <ExpenseListSkeleton /> : (
        <PageBody>
          {isCurrentMonth && <DealsCard items={watch} onOpen={onOpenDeals} />}
          <ErrorText>{error || undoError || (searchAll ? allRows?.error : '')}</ErrorText>
          {allLoading && <ExpenseListSkeleton />}
          {days.length === 0 && !allLoading && (
            <div className="px-4 py-8 text-center text-muted">
              <p>{matches || expenses.length ? 'Нічого не знайдено.' : 'Цього місяця витрат ще немає. Натисніть «+», щоб додати першу.'}</p>
              {matches && !allTime && (
                <button type="button" className="mt-3 font-medium text-accent" onClick={() => setAllTime(true)}>Шукати за весь час</button>
              )}
            </div>
          )}
          {days.map((d) => (
            <section key={d.date}>
              <div className="flex justify-between px-1 pt-3 pb-1.5 text-[13px] font-medium text-muted"><span>{dayTitle(d.date)}</span><span>{formatKop(d.total)}</span></div>
              <Card>
                {d.items.map((e) => {
                  const c = byId.get(e.category_id ?? '')
                  return (
                    <button
                      key={e.id}
                      type="button"
                      onClick={() => setSheet({ expense: e })}
                      className="flex w-full items-center gap-3 border-b border-line px-3.5 py-3 text-left transition-colors last:border-b-0 active:bg-surface-2"
                    >
                      <CategoryBadge category={withIcon(c, e.icon)} />
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="text-[15px] font-medium">{c?.name ?? 'Без категорії'}</span>
                        {e.pendingError
                          ? <span className="text-[13px] text-danger">Не надіслано: {e.pendingError}</span>
                          : e.pending && <span className="text-[13px] text-amber-700">Очікує інтернету</span>}
                        {e.recurring_id && <span className="text-[13px] text-accent">Регулярний платіж</span>}
                        {(e.period_end || e.comment) && (
                          <span className="truncate text-[13px] text-muted">{[e.period_end && `За ${periodTitle(e.spent_on, e.period_end)}`, e.comment].filter(Boolean).join(' · ')}</span>
                        )}
                      </span>
                      <span className="text-[15px] font-semibold whitespace-nowrap">{formatKop(e.amount_kop)}</span>
                    </button>
                  )
                })}
              </Card>
            </section>
          ))}
        </PageBody>
      )}

      <button
        type="button"
        aria-label="Додати витрату"
        onClick={() => setSheet({})}
        className="press fixed right-5 bottom-[calc(var(--tabbar-h)+20px+env(safe-area-inset-bottom))] z-[4] flex size-15 animate-fab-in items-center justify-center rounded-full bg-accent text-white shadow-[0_6px_16px_rgba(15,118,110,0.35)] active:scale-92 lg:right-[calc(50%-320px)]"
      >
        <Icon name="plus" size={28} />
      </button>

      {deleted && (
        <Toast key={deleted.id} action="Повернути" onAction={undoDelete}>Витрату {formatKop(deleted.amount_kop)} видалено</Toast>
      )}

      {sheet && (
        <ExpenseSheet
          categories={categories}
          expense={sheet.expense}
          lastCategoryId={lastCategoryId}
          onClose={() => setSheet(null)}
          onSaved={() => { setSheet(null); onSaved() }}
          onDeleted={(e) => { setSheet(null); setUndoError(''); setDeleted(e); onSaved() }}
        />
      )}
    </>
  )
}

/** Placeholder for the category filter pills. */
export function ChipsSkeleton() {
  return [80, 64, 72, 88].map((w) => <Skeleton key={w} className="h-9 flex-none rounded-full" style={{ width: w }} />)
}

/** Placeholder for the month list: two day groups of expense rows. */
export function ExpenseListSkeleton() {
  return (
    <Loading className="flex flex-col gap-1 px-4 pt-2">
      {[3, 2].map((rows, g) => (
        <section key={g}>
          <div className="flex justify-between px-1 pt-3 pb-1.5"><Skeleton className="h-3.5 w-28" /><Skeleton className="h-3.5 w-16" /></div>
          <Card>
            {Array.from({ length: rows }, (_, i) => (
              <div key={i} className="flex items-center gap-3 border-b border-line px-3.5 py-3 last:border-b-0">
                <Skeleton className="size-10 flex-none rounded-[30%]" />
                <span className="flex flex-1 flex-col gap-1.5"><Skeleton className="h-4 w-24" /><Skeleton className="h-3 w-40 max-w-full" /></span>
                <Skeleton className="h-4 w-16" />
              </div>
            ))}
          </Card>
        </section>
      ))}
    </Loading>
  )
}

function budgetAlerts(budgets: Budget[], expenses: Expense[], byId: Map<string, Category>) {
  return budgets
    .map((b) => {
      const spent = expenses.filter((e) => b.category_id === null || e.category_id === b.category_id).reduce((s, e) => s + e.amount_kop, 0)
      const pct = Math.round((spent / b.monthly_limit_kop) * 100)
      const label = b.category_id === null ? 'Загальний бюджет' : byId.get(b.category_id)?.name ?? 'Категорія'
      return { label, pct, over: pct >= 100, warn: pct >= b.warn_at_percent }
    })
    .filter((a) => a.warn)
    .sort((a, b) => b.pct - a.pct)
}
