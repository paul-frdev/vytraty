import { useMemo } from 'react'
import { BalanceCard } from '../components/BalanceCard'
import { Donut } from '../components/Donut'
import { Icon } from '../components/Icon'
import { LoadFailed } from '../components/LoadFailed'
import { MonthDiff } from '../components/MonthDiff'
import { MonthSwitcher } from '../components/MonthSwitcher'
import { Card, ErrorText, Loading, PageBody, PageHeader, Skeleton } from '../components/ui'
import { cn, diffTone } from '../components/styles'
import { compareUpToDay, currentYM, monthProgress, sameYM, shiftYM, type YM } from '../lib/month'
import { incomeIn } from '../lib/income'
import { formatKop, formatWhole } from '../lib/money'
import { useCountUp } from '../lib/motion'
import { categoryColor } from '../lib/palette'
import { plannedOnceThisMonth } from '../lib/planned'
import { plannedThisMonth } from '../lib/recurring'
import { byCategory, FORECAST_FROM_DAY, forecastMonth, splitRecurring, totalKop, upToDay } from '../lib/stats'
import type { Budget, Category, Income, PlannedExpense, RecurringPayment } from '../lib/types'
import { useMonthExpenses } from '../lib/useMonthExpenses'

interface Props { categories: Category[]; catsLoading: boolean; budgets: Budget[]; recurring: RecurringPayment[] | null; planned: PlannedExpense[] | null; ym: YM; onYmChange: (ym: YM) => void; reloadKey: number; onOpenCategory: (id: string) => void; income: Income[] | null; onOpenIncome: () => void; onOpenMenu: () => void }

export function Summary({ categories, catsLoading, budgets, recurring, planned, ym, onYmChange, reloadKey, onOpenCategory, income, onOpenIncome, onOpenMenu }: Props) {
  const cur = useMonthExpenses(ym, reloadKey)
  const prev = useMonthExpenses(shiftYM(ym, -1), reloadKey)
  const byId = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories])

  const total = totalKop(cur.expenses)
  const curBy = byCategory(cur.expenses)
  // A month still going is compared over the same days of the month before, like the line under the total.
  const day = compareUpToDay(ym)
  const curToDay = byCategory(upToDay(cur.expenses, day))
  const prevBy = byCategory(upToDay(prev.expenses, day))

  const rows = [...curBy.entries()]
    .map(([id, value]) => {
      const c = byId.get(id)
      return { id, value, prev: prevBy.get(id) ?? 0, toDay: curToDay.get(id) ?? 0, label: c?.name ?? 'Без категорії', color: categoryColor(c) }
    })
    .sort((a, b) => b.value - a.value)

  const received = income && totalKop(incomeIn(income, ym))

  const loading = cur.loading || prev.loading
  const parts = splitRecurring(cur.expenses)
  const { days, passed } = monthProgress(ym)
  const forecastable = sameYM(ym, currentYM()) && !cur.error && passed >= FORECAST_FROM_DAY && passed < days
  const forecast = forecastable && !cur.loading && recurring && planned
    ? forecastMonth(cur.expenses, passed, days, plannedThisMonth(recurring, cur.expenses) + plannedOnceThisMonth(planned))
    : null
  const limit = budgets.find((b) => b.category_id === null)?.monthly_limit_kop
  const shownTotal = useCountUp(total)

  return (
    <>
      <PageHeader>
        <MonthSwitcher ym={ym} onChange={onYmChange} onOpenMenu={onOpenMenu} />
      </PageHeader>
      {catsLoading || (loading && total === 0) ? <SummarySkeleton /> : (
      <PageBody gap>
        {cur.missing ? <LoadFailed what="цей місяць" error={cur.error} onRetry={cur.retry} /> : <>
        <ErrorText>{cur.error || prev.error}</ErrorText>
        <Card as="section" padded>
          <span className="text-[13px] text-muted">Витрачено за місяць</span>
          <span className="text-[32px] font-bold">{formatKop(shownTotal)}</span>
          {loading && <Skeleton className="h-4 w-64 max-w-full" />}
          {!loading && prev.missing && <span className="text-[13px] text-muted">Минулий місяць не завантажився, порівняти не вдалося.</span>}
          {!loading && !prev.missing && <MonthDiff ym={ym} expenses={cur.expenses} prevExpenses={prev.expenses} />}
          {!cur.loading && parts.recurring > 0 && (
            <dl className="mt-2 mb-0 grid w-full grid-cols-2 gap-3 border-t border-line pt-3">
              <Part label="Регулярні платежі" kop={parts.recurring} />
              <Part label="Решта витрат" kop={parts.rest} />
            </dl>
          )}
          {forecastable && (cur.loading || !recurring || !planned) && <Skeleton className="mt-2 h-4 w-56 max-w-full" />}
          {forecast !== null && <Forecast kop={forecast} limit={limit} />}
        </Card>

        {/* Nothing recorded: «Бюджет» is where it is offered. */}
        {received !== 0 && !cur.error && <BalanceCard income={cur.loading ? null : received} spent={total} onOpen={onOpenIncome} />}

        <Card as="section" padded>
          <h2 className="m-0 text-[15px] font-semibold">За категоріями</h2>
          {rows.length === 0 ? (
            <p className="m-0 text-[13px] text-muted">Цього місяця витрат ще немає.</p>
          ) : (
            <>
              <div className="flex w-full items-center gap-4.5">
                <Donut slices={rows} />
                <ul className="m-0 flex w-full min-w-0 list-none flex-col p-0 text-[13px]">
                  {rows.slice(0, 6).map((r) => (
                    <li key={r.id}>
                      <button type="button" onClick={() => onOpenCategory(r.id)} className="flex min-h-8 w-full items-center gap-2 rounded-md text-left transition-colors active:bg-surface-2">
                        <span className="size-2.5 flex-none rounded-[3px]" style={{ background: r.color }} />
                        <span className="min-w-0 flex-1">{r.label}</span>
                        <span className="text-muted">{Math.round((r.value / total) * 100)}%</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
              <ul className="m-0 w-full list-none p-0">
                {rows.map((r) => {
                  const d = r.toDay - r.prev
                  return (
                    <li key={r.id} className="border-t border-line">
                      <button type="button" onClick={() => onOpenCategory(r.id)} className="flex min-h-11 w-full items-center gap-2 py-2.5 text-left text-sm transition-colors active:bg-surface-2">
                        <span className="size-2.5 flex-none rounded-[3px]" style={{ background: r.color }} />
                        <span className="min-w-0 flex-1">{r.label}</span>
                        {r.prev > 0 && d !== 0 && <span className={cn('text-[13px]', diffTone(d))}>{d > 0 ? '+' : '−'}{formatKop(Math.abs(d))}</span>}
                        <span className="font-semibold whitespace-nowrap">{formatKop(r.value)}</span>
                        <span className="-mr-1 text-muted"><Icon name="right" size={16} /></span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            </>
          )}
        </Card>
        </>}
      </PageBody>
      )}
    </>
  )
}

function Part({ label, kop }: { label: string; kop: number }) {
  return (
    <div className="flex min-w-0 flex-col">
      <dt className="text-[13px] text-muted">{label}</dt>
      <dd className="m-0 text-[17px] font-semibold">{formatKop(kop)}</dd>
    </div>
  )
}

/** Where the month is heading, to the nearest hundred hryvnias, since it is a guess. */
function Forecast({ kop, limit }: { kop: number; limit?: number }) {
  const about = Math.round(kop / 10_000) * 10_000
  const over = limit === undefined ? 0 : about - limit
  return (
    <div className="mt-2 flex w-full flex-col gap-0.5 border-t border-line pt-3">
      <span className="text-[15px]">До кінця місяця вийде близько <b className="whitespace-nowrap">{formatWhole(about)}</b></span>
      <span className={cn('text-[13px]', over > 0 ? 'text-amber-700 dark:text-amber-400' : 'text-muted')}>
        Якщо витрачати в такому ж темпі.{limit !== undefined && (over > 0 ? ` Це на ${formatWhole(over)} більше за ліміт.` : ' Це в межах ліміту.')}
      </span>
    </div>
  )
}

function SummarySkeleton() {
  return (
    <Loading className="flex flex-col gap-3 px-4 pt-3">
      <Card padded>
        <Skeleton className="h-3.5 w-36" />
        <Skeleton className="h-9 w-48" />
        <Skeleton className="h-3.5 w-64 max-w-full" />
      </Card>
      <Card padded className="items-stretch">
        <Skeleton className="h-4 w-32" />
        <div className="flex items-center gap-4.5">
          <Skeleton className="size-[150px] flex-none rounded-full" />
          <div className="flex flex-1 flex-col gap-2.5">
            {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-3.5 w-full" />)}
          </div>
        </div>
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex items-center gap-2 border-t border-line py-2.5"><Skeleton className="size-2.5" /><Skeleton className="h-3.5 flex-1" /><Skeleton className="h-3.5 w-20" /></div>
        ))}
      </Card>
    </Loading>
  )
}
