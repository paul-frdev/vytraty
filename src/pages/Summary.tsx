import { useMemo } from 'react'
import { Donut } from '../components/Donut'
import { MonthSwitcher } from '../components/MonthSwitcher'
import { Card, ErrorText, Loading, PageBody, PageHeader, Skeleton } from '../components/ui'
import { cn } from '../components/styles'
import { monthTitle } from '../lib/dates'
import { shiftYM, type YM } from '../lib/month'
import { formatKop } from '../lib/money'
import { useCountUp } from '../lib/motion'
import { categoryColor } from '../lib/palette'
import type { Category, Expense } from '../lib/types'
import { useMonthExpenses } from '../lib/useMonthExpenses'

const OTHER = '__none__'

function byCategory(expenses: Expense[]): Map<string, number> {
  const m = new Map<string, number>()
  for (const e of expenses) m.set(e.category_id ?? OTHER, (m.get(e.category_id ?? OTHER) ?? 0) + e.amount_kop)
  return m
}

interface Props { categories: Category[]; ym: YM; onYmChange: (ym: YM) => void; reloadKey: number }

export function Summary({ categories, ym, onYmChange, reloadKey }: Props) {
  const prevYm = shiftYM(ym, -1)
  const cur = useMonthExpenses(ym, reloadKey)
  const prev = useMonthExpenses(prevYm, reloadKey)
  const byId = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories])

  const total = cur.expenses.reduce((s, e) => s + e.amount_kop, 0)
  const prevTotal = prev.expenses.reduce((s, e) => s + e.amount_kop, 0)
  const curBy = byCategory(cur.expenses)
  const prevBy = byCategory(prev.expenses)

  const rows = [...curBy.entries()]
    .map(([id, value]) => {
      const c = byId.get(id)
      return { id, value, prev: prevBy.get(id) ?? 0, label: c?.name ?? 'Без категорії', color: categoryColor(c) }
    })
    .sort((a, b) => b.value - a.value)

  const diff = total - prevTotal
  const diffPct = prevTotal > 0 ? Math.round((Math.abs(diff) / prevTotal) * 100) : null
  const prevName = monthTitle(prevYm.y, prevYm.m).split(' ')[0].toLowerCase()
  const loading = cur.loading || prev.loading
  const shownTotal = useCountUp(total)

  const up = 'text-amber-700 dark:text-amber-400'
  const down = 'text-emerald-700 dark:text-emerald-400'

  return (
    <>
      <PageHeader>
        <MonthSwitcher ym={ym} onChange={onYmChange} />
      </PageHeader>
      {loading && total === 0 ? <SummarySkeleton /> : (
      <PageBody gap>
        <ErrorText>{cur.error || prev.error}</ErrorText>
        <Card as="section" padded>
          <span className="text-[13px] text-muted">Витрачено за місяць</span>
          <span className="text-[32px] font-bold">{formatKop(shownTotal)}</span>
          {!loading && prevTotal === 0 && <span className="text-[13px] text-muted">За {prevName} витрат немає, порівнювати нема з чим.</span>}
          {!loading && prevTotal > 0 && diff === 0 && <span className="text-[13px] text-muted">Стільки ж, скільки за {prevName}.</span>}
          {!loading && prevTotal > 0 && diff !== 0 && (
            <span className={cn('text-[13px]', diff > 0 ? up : down)}>
              {diff > 0 ? '▲' : '▼'} на {formatKop(Math.abs(diff))} ({diffPct}%) {diff > 0 ? 'більше' : 'менше'}, ніж за {prevName} ({formatKop(prevTotal)})
            </span>
          )}
        </Card>

        <Card as="section" padded>
          <h2 className="m-0 text-[15px] font-semibold">За категоріями</h2>
          {rows.length === 0 ? (
            <p className="m-0 text-[13px] text-muted">Цього місяця витрат ще немає.</p>
          ) : (
            <>
              <div className="flex w-full items-center gap-4.5">
                <Donut slices={rows} />
                <ul className="m-0 flex w-full list-none flex-col gap-1.5 p-0 text-[13px]">
                  {rows.slice(0, 6).map((r) => (
                    <li key={r.id} className="flex items-center gap-2">
                      <span className="size-2.5 flex-none rounded-[3px]" style={{ background: r.color }} />
                      <span className="min-w-0 flex-1">{r.label}</span>
                      <span className="text-muted">{Math.round((r.value / total) * 100)}%</span>
                    </li>
                  ))}
                </ul>
              </div>
              <ul className="m-0 w-full list-none p-0">
                {rows.map((r) => {
                  const d = r.value - r.prev
                  return (
                    <li key={r.id} className="flex items-center gap-2 border-t border-line py-2.5 text-sm">
                      <span className="size-2.5 flex-none rounded-[3px]" style={{ background: r.color }} />
                      <span className="min-w-0 flex-1">{r.label}</span>
                      {r.prev > 0 && d !== 0 && <span className={cn('text-[13px]', d > 0 ? up : down)}>{d > 0 ? '+' : '−'}{formatKop(Math.abs(d))}</span>}
                      <span className="font-semibold whitespace-nowrap">{formatKop(r.value)}</span>
                    </li>
                  )
                })}
              </ul>
            </>
          )}
        </Card>
      </PageBody>
      )}
    </>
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
