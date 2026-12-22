import { monthTitle } from '../lib/dates'
import { formatKop } from '../lib/money'
import type { YM } from '../lib/month'
import { compareMonths } from '../lib/stats'
import { cn, diffTone } from './styles'

/** One line under a month total: how it compares with the month before. */
export function MonthDiff({ total, prevTotal, prevYm }: { total: number; prevTotal: number; prevYm: YM }) {
  const { diff, pct } = compareMonths(total, prevTotal)
  const prevName = monthTitle(prevYm.y, prevYm.m).split(' ')[0].toLowerCase()
  if (prevTotal === 0) return <span className="text-[13px] text-muted">За {prevName} витрат немає, порівнювати нема з чим.</span>
  if (diff === 0) return <span className="text-[13px] text-muted">Стільки ж, скільки за {prevName}.</span>
  return (
    <span className={cn('text-[13px]', diffTone(diff))}>
      {diff > 0 ? '▲' : '▼'} на {formatKop(Math.abs(diff))} ({pct}%) {diff > 0 ? 'більше' : 'менше'}, ніж за {prevName} ({formatKop(prevTotal)})
    </span>
  )
}
