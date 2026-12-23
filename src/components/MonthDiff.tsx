import { firstDaysTitle, monthTitle } from '../lib/dates'
import { formatKop } from '../lib/money'
import { compareUpToDay, shiftYM, type YM } from '../lib/month'
import { compareMonths, totalKop, upToDay } from '../lib/stats'
import type { Expense } from '../lib/types'
import { cn, diffTone } from './styles'

/** One line under a month total: how it compares with the month before, over the same days while the month is still going. */
export function MonthDiff({ ym, expenses, prevExpenses }: { ym: YM; expenses: Expense[]; prevExpenses: Expense[] }) {
  const day = compareUpToDay(ym)
  const prevYm = shiftYM(ym, -1)
  const prevTotal = totalKop(upToDay(prevExpenses, day))
  const { diff, pct } = compareMonths(totalKop(upToDay(expenses, day)), prevTotal)
  const prevName = day === null ? monthTitle(prevYm.y, prevYm.m).split(' ')[0].toLowerCase() : firstDaysTitle(prevYm.y, prevYm.m, day)
  if (prevTotal === 0) return <span className="text-[13px] text-muted">За {prevName} витрат немає, порівнювати нема з чим.</span>
  if (diff === 0) return <span className="text-[13px] text-muted">Стільки ж, скільки за {prevName}.</span>
  return (
    <span className={cn('text-[13px]', diffTone(diff))}>
      {diff > 0 ? '▲' : '▼'} на {formatKop(Math.abs(diff))} ({pct}%) {diff > 0 ? 'більше' : 'менше'}, ніж за {prevName} ({formatKop(prevTotal)})
    </span>
  )
}
