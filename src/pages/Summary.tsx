import { useMemo } from 'react'
import { Donut } from '../components/Donut'
import { Icon } from '../components/Icon'
import { MonthDiff } from '../components/MonthDiff'
import { MonthSwitcher } from '../components/MonthSwitcher'
import { Card, ErrorText, Loading, PageBody, PageHeader, Skeleton } from '../components/ui'
import { cn, diffTone } from '../components/styles'
import { compareUpToDay, shiftYM, type YM } from '../lib/month'
import { formatKop } from '../lib/money'
import { useCountUp } from '../lib/motion'
import { categoryColor } from '../lib/palette'
import { byCategory, totalKop, upToDay } from '../lib/stats'
import type { Category } from '../lib/types'
import { useMonthExpenses } from '../lib/useMonthExpenses'

interface Props { categories: Category[]; catsLoading: boolean; ym: YM; onYmChange: (ym: YM) => void; reloadKey: number; onOpenCategory: (id: string) => void; onOpenMenu: () => void }

export function Summary({ categories, catsLoading, ym, onYmChange, reloadKey, onOpenCategory, onOpenMenu }: Props) {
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

  const loading = cur.loading || prev.loading
  const shownTotal = useCountUp(total)

  return (
    <>
      <PageHeader>
        <MonthSwitcher ym={ym} onChange={onYmChange} onOpenMenu={onOpenMenu} />
      </PageHeader>
      {catsLoading || (loading && total === 0) ? <SummarySkeleton /> : (
      <PageBody gap>
        <ErrorText>{cur.error || prev.error}</ErrorText>
        <Card as="section" padded>
          <span className="text-[13px] text-muted">Витрачено за місяць</span>
          <span className="text-[32px] font-bold">{formatKop(shownTotal)}</span>
          {loading && <Skeleton className="h-4 w-64 max-w-full" />}
          {!loading && <MonthDiff ym={ym} expenses={cur.expenses} prevExpenses={prev.expenses} />}
        </Card>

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
