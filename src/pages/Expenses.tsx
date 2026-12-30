import { useEffect, useMemo, useRef, useState } from 'react'
import { ExpenseDays, ExpenseListSkeleton } from '../components/ExpenseDays'
import { Icon } from '../components/Icon'
import { useExpenseEditor } from '../components/useExpenseEditor'
import { MonthSwitcher } from '../components/MonthSwitcher'
import { Chip, ErrorText, PageBody, PageHeader, Skeleton } from '../components/ui'
import { cn, overTone, warnTone } from '../components/styles'
import { currentYM, monthProgress, type YM } from '../lib/month'
import { useMonthExpenses, useWeekExpenses } from '../lib/useMonthExpenses'
import { formatKop, formatWhole } from '../lib/money'
import { useCountUp } from '../lib/motion'
import type { Budget, Category, Expense, PlannedExpense, RecurringPayment, WatchItem } from '../lib/types'
import { DealsCard } from '../components/DealsCard'
import { UnsortedCard } from '../components/UnsortedCard'
import { otherCategory } from '../lib/unsorted'
import { dueLabel, plannedThisMonth, upcoming } from '../lib/recurring'
import { partsIn, portions } from '../lib/splits'
import { plannedOnceThisMonth } from '../lib/planned'
import { budgetWarnings, dailyAllowance, totalKop } from '../lib/stats'
import { withPending } from '../lib/offline'
import { listAllExpenses } from '../lib/api'
import { checkVoice } from '../lib/voice'
import { expenseMatcher } from '../lib/search'

interface Props { categories: Category[]; catsLoading: boolean; budgets: Budget[]; budgetsLoading: boolean; ym: YM; onYmChange: (ym: YM) => void; onSaved: () => void; onOpenBudget: () => void; recurring: RecurringPayment[] | null; planned: PlannedExpense[] | null; onOpenRecurring: () => void; onRecurringChanged: () => void; dataVersion: number; watch: WatchItem[] | null; onOpenDeals: () => void; unsorted: Expense[] | null; onOpenUnsorted: () => void; onOpenMenu: () => void; addRequested: 'form' | 'phrase' | null; onAddOpened: () => void }

export function Expenses({ categories, catsLoading, budgets, budgetsLoading, ym, onYmChange, onSaved, onOpenBudget, recurring, planned, onOpenRecurring, onRecurringChanged, dataVersion, watch, onOpenDeals, unsorted, onOpenUnsorted, onOpenMenu, addRequested, onAddOpened }: Props) {
  const [filter, setFilter] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [allTime, setAllTime] = useState(false)
  const [allRows, setAllRows] = useState<{ version: number; rows: Expense[] | null; error: string } | null>(null)
  const { expenses, loading, error } = useMonthExpenses(ym, dataVersion)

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
  const found = matches ? source.filter(matches) : source
  // With a category picked, a split receipt shows only its part there.
  const visible = filter ? partsIn(found, filter) : found
  const visibleTotal = visible.reduce((s, e) => s + e.amount_kop, 0)

  const usedCats = categories.filter((c) => !c.archived || expenses.some((e) => portions(e).has(c.id)))
  const editor = useExpenseEditor({ categories, lastCategoryId: expenses[0]?.category_id ?? null, recurring, onSaved, onRecurringChanged })
  useEffect(() => { void checkVoice() }, [])
  // A tour or a news item can ask for the empty form.
  const openers = useRef(editor)
  useEffect(() => { openers.current = editor })
  useEffect(() => {
    if (!addRequested) return
    if (addRequested === 'phrase') openers.current.openPhrase()
    else openers.current.open()
    onAddOpened()
  }, [addRequested, onAddOpened])
  const soon = upcoming(recurring ?? [])
  const now = currentYM()
  const isCurrentMonth = ym.y === now.y && ym.m === now.m
  const weekOn = isCurrentMonth && budgets.some((b) => b.period === 'week')
  const week = useWeekExpenses(weekOn, dataVersion)

  // The cards and notices above the list come from separate requests. The first time they are waited for together,
  // so the screen is filled once instead of being pushed down by each; one slow request must not hold up the list for long.
  const [waited, setWaited] = useState(false)
  useEffect(() => {
    const t = setTimeout(() => setWaited(true), 2500)
    return () => clearTimeout(t)
  }, [])
  const extrasLoading = !waited && isCurrentMonth && (budgetsLoading || !recurring || !planned || !watch || !unsorted || (weekOn && week.loading))
  // Rows need their category names, so the list waits for both.
  const listLoading = catsLoading || (loading && expenses.length === 0) || extrasLoading

  const alerts = budgetWarnings(budgets, expenses, weekOn && !week.loading && !week.error ? week.expenses : null).map(({ b, pct }) => ({
    label: b.category_id === null ? 'Загальний бюджет' : (byId.get(b.category_id)?.name ?? 'Категорія') + (b.period === 'week' ? ' за тиждень' : ''),
    pct,
    over: pct >= 100,
  }))

  // «Можна … на день» under the month total: needs an overall limit; hidden once nothing is left (the budget warning says it).
  const overall = budgets.find((b) => b.category_id === null)
  const { days: monthDays, passed } = monthProgress(ym)
  const perDay = overall && recurring && planned && isCurrentMonth && !loading && !error
    ? dailyAllowance(overall.monthly_limit_kop, totalKop(expenses), plannedThisMonth(recurring, expenses) + plannedOnceThisMonth(planned), monthDays - passed + 1).perDay
    : 0
  const perDayLoading = isCurrentMonth && !error && (extrasLoading || (overall && (loading || !recurring || !planned)))

  return (
    <>
      <PageHeader>
        <MonthSwitcher ym={ym} onChange={onYmChange} onOpenMenu={onOpenMenu}>
          {loading && expenses.length === 0
            ? <Skeleton className="mt-1.5 mb-[7px] h-7 w-36" />
            : <div className="mt-0.5 text-[26px] font-bold">{formatKop(monthTotal)}</div>}
          {perDayLoading && <Skeleton className="my-1 h-4 w-32" />}
          {!perDayLoading && perDay >= 100 && (
            <button type="button" onClick={onOpenBudget} className="-my-1 min-h-8 px-3 text-[13px] text-muted">
              Можна <b className="font-semibold text-accent">{formatWhole(perDay)}</b> {passed < monthDays ? 'на день' : 'сьогодні'}
            </button>
          )}
        </MonthSwitcher>
        {!listLoading && alerts.length > 0 && (
          <button
            type="button"
            onClick={onOpenBudget}
            className={cn('flex min-h-10 animate-rise-in items-center gap-2 rounded-xl border px-3 py-2 text-left text-[13px]', alerts.some((a) => a.over) ? overTone : warnTone)}
          >
            <Icon name="warning" size={18} />
            <span>{alerts.map((a) => `${a.label}: ${a.pct}%`).join(' · ')}</span>
          </button>
        )}
        {!listLoading && soon.length > 0 && (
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
          {isCurrentMonth && <UnsortedCard expenses={unsorted} otherId={otherCategory(categories)?.id} onOpen={onOpenUnsorted} />}
          {isCurrentMonth && <DealsCard items={watch} onOpen={onOpenDeals} />}
          <ErrorText>{error || editor.error || (searchAll ? allRows?.error : '')}</ErrorText>
          {allLoading && <ExpenseListSkeleton />}
          {visible.length === 0 && !allLoading && (
            <div className="px-4 py-8 text-center text-muted">
              <p>{matches || expenses.length ? 'Нічого не знайдено.' : 'Цього місяця витрат ще немає. Натисніть «+», щоб додати першу.'}</p>
              {matches && !allTime && (
                <button type="button" className="mt-3 font-medium text-accent" onClick={() => setAllTime(true)}>Шукати за весь час</button>
              )}
            </div>
          )}
          <ExpenseDays expenses={visible} byId={byId} onOpen={editor.open} />
        </PageBody>
      )}

      <button
        type="button"
        aria-label="Записати кількома словами або голосом"
        onClick={editor.openPhrase}
        className="press fixed right-[92px] bottom-[calc(var(--tabbar-h)+20px+env(safe-area-inset-bottom))] z-[4] flex size-15 animate-fab-in items-center justify-center rounded-full bg-accent text-white shadow-[0_6px_16px_rgba(15,118,110,0.35)] active:scale-92 lg:right-[calc(50%-268px)]"
      >
        <Icon name="mic" size={28} />
      </button>
      <button
        type="button"
        data-tour="add" aria-label="Додати витрату"
        onClick={() => editor.open()}
        className="press fixed right-5 bottom-[calc(var(--tabbar-h)+20px+env(safe-area-inset-bottom))] z-[4] flex size-15 animate-fab-in items-center justify-center rounded-full bg-accent text-white shadow-[0_6px_16px_rgba(15,118,110,0.35)] active:scale-92 lg:right-[calc(50%-340px)]"
      >
        <Icon name="plus" size={28} />
      </button>

      {editor.ui}
    </>
  )
}

/** Placeholder for the category filter pills. */
export function ChipsSkeleton() {
  return [80, 64, 72, 88].map((w) => <Skeleton key={w} className="h-9 flex-none rounded-full" style={{ width: w }} />)
}
