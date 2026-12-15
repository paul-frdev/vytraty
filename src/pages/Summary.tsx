import { useMemo } from 'react'
import { Donut } from '../components/Donut'
import { MonthSwitcher } from '../components/MonthSwitcher'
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

  return (
    <>
      <header className="page-header">
        <MonthSwitcher ym={ym} onChange={onYmChange} />
      </header>
      <main className="page-body gap">
        {(cur.error || prev.error) && <p className="error">{cur.error || prev.error}</p>}
        <section className="card padded">
          <span className="small muted">Витрачено за місяць</span>
          <span className="big-number">{formatKop(shownTotal)}</span>
          {!loading && prevTotal === 0 && <span className="small muted">За {prevName} витрат немає, порівнювати нема з чим.</span>}
          {!loading && prevTotal > 0 && diff === 0 && <span className="small muted">Стільки ж, скільки за {prevName}.</span>}
          {!loading && prevTotal > 0 && diff !== 0 && (
            <span className={diff > 0 ? 'small delta up' : 'small delta down'}>
              {diff > 0 ? '▲' : '▼'} на {formatKop(Math.abs(diff))} ({diffPct}%) {diff > 0 ? 'більше' : 'менше'}, ніж за {prevName} ({formatKop(prevTotal)})
            </span>
          )}
        </section>

        <section className="card padded">
          <h2 className="card-title">За категоріями</h2>
          {rows.length === 0 ? (
            <p className="muted small">{loading ? 'Завантаження…' : 'Цього місяця витрат ще немає.'}</p>
          ) : (
            <>
              <div className="donut-row">
                <Donut slices={rows} />
                <ul className="legend">
                  {rows.slice(0, 6).map((r) => (
                    <li key={r.id}><span className="dot" style={{ background: r.color }} /><span className="grow">{r.label}</span><span className="muted">{Math.round((r.value / total) * 100)}%</span></li>
                  ))}
                </ul>
              </div>
              <ul className="cat-totals">
                {rows.map((r) => {
                  const d = r.value - r.prev
                  return (
                    <li key={r.id}>
                      <span className="dot" style={{ background: r.color }} />
                      <span className="grow">{r.label}</span>
                      {r.prev > 0 && d !== 0 && <span className={d > 0 ? 'small delta up' : 'small delta down'}>{d > 0 ? '+' : '−'}{formatKop(Math.abs(d))}</span>}
                      <span className="strong">{formatKop(r.value)}</span>
                    </li>
                  )
                })}
              </ul>
            </>
          )}
        </section>
      </main>
    </>
  )
}
