import { useEffect, useMemo, useState } from 'react'
import { CategoryBadge } from '../components/CategoryBadge'
import { ExpenseSheet } from '../components/ExpenseSheet'
import { Icon } from '../components/Icon'
import { listExpenses } from '../lib/api'
import { dayTitle, monthRange, monthTitle } from '../lib/dates'
import { formatKop } from '../lib/money'
import type { Category, Expense } from '../lib/types'

export function Expenses({ categories }: { categories: Category[] }) {
  const [now] = useState(() => new Date())
  const [ym, setYm] = useState({ y: now.getFullYear(), m: now.getMonth() })
  const [expenses, setExpenses] = useState<Expense[]>([])
  const [loadedKey, setLoadedKey] = useState('')
  const [error, setError] = useState('')
  const [filter, setFilter] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [sheet, setSheet] = useState<{ expense?: Expense } | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  const key = `${ym.y}-${ym.m}-${reloadKey}`
  const loading = loadedKey !== key

  useEffect(() => {
    let cancelled = false
    const [from, to] = monthRange(ym.y, ym.m)
    listExpenses(from, to)
      .then((rows) => { if (!cancelled) { setExpenses(rows); setError('') } })
      .catch((e: Error) => { if (!cancelled) setError(e.message) })
      .finally(() => { if (!cancelled) setLoadedKey(key) })
    return () => { cancelled = true }
  }, [ym, key])

  const byId = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories])
  const monthTotal = expenses.reduce((s, e) => s + e.amount_kop, 0)

  const visible = expenses.filter((e) => {
    if (filter && e.category_id !== filter) return false
    if (!query.trim()) return true
    const q = query.trim().toLowerCase()
    return (e.comment ?? '').toLowerCase().includes(q) || (byId.get(e.category_id ?? '')?.name ?? '').toLowerCase().includes(q)
  })

  const days: { date: string; total: number; items: Expense[] }[] = []
  for (const e of visible) {
    const last = days[days.length - 1]
    if (last && last.date === e.spent_on) { last.items.push(e); last.total += e.amount_kop }
    else days.push({ date: e.spent_on, total: e.amount_kop, items: [e] })
  }

  const usedCats = categories.filter((c) => !c.archived || expenses.some((e) => e.category_id === c.id))
  const shift = (d: number) => setYm(({ y, m }) => { const t = new Date(y, m + d, 1); return { y: t.getFullYear(), m: t.getMonth() } })
  const isCurrent = ym.y === now.getFullYear() && ym.m === now.getMonth()
  const lastCategoryId = expenses[0]?.category_id ?? null

  return (
    <>
      <header className="page-header">
        <div className="month-row">
          <button className="icon-btn" aria-label="Попередній місяць" onClick={() => shift(-1)}><Icon name="left" size={20} /></button>
          <div className="month-title">
            <h1>{monthTitle(ym.y, ym.m)}</h1>
            <div className="month-total">{formatKop(monthTotal)}</div>
          </div>
          <button className="icon-btn" aria-label="Наступний місяць" onClick={() => shift(1)} disabled={isCurrent}><Icon name="right" size={20} /></button>
        </div>
        <label className="search">
          <Icon name="search" size={18} />
          <input placeholder="Пошук за коментарем" aria-label="Пошук" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        <div className="chips">
          <button className={filter === null ? 'chip on' : 'chip'} onClick={() => setFilter(null)}>Усі</button>
          {usedCats.map((c) => (
            <button key={c.id} className={filter === c.id ? 'chip on' : 'chip'} onClick={() => setFilter(filter === c.id ? null : c.id)}>{c.name}</button>
          ))}
        </div>
      </header>

      <main className="page-body">
        {error && <p className="error">{error}</p>}
        {loading && expenses.length === 0 && <p className="muted center-text">Завантаження…</p>}
        {!loading && days.length === 0 && (
          <p className="muted center-text">{expenses.length ? 'Нічого не знайдено.' : 'Цього місяця витрат ще немає. Натисніть «+», щоб додати першу.'}</p>
        )}
        {days.map((d) => (
          <section key={d.date} className="day">
            <div className="day-head"><span>{dayTitle(d.date)}</span><span>{formatKop(d.total)}</span></div>
            <div className="card">
              {d.items.map((e) => {
                const c = byId.get(e.category_id ?? '')
                return (
                  <button key={e.id} className="expense-row" onClick={() => setSheet({ expense: e })}>
                    <CategoryBadge category={c} />
                    <span className="expense-text">
                      <span className="expense-cat">{c?.name ?? 'Без категорії'}</span>
                      {e.comment && <span className="expense-note">{e.comment}</span>}
                    </span>
                    <span className="expense-amount">{formatKop(e.amount_kop)}</span>
                  </button>
                )
              })}
            </div>
          </section>
        ))}
      </main>

      <button className="fab" aria-label="Додати витрату" onClick={() => setSheet({})}><Icon name="plus" size={28} /></button>

      {sheet && (
        <ExpenseSheet
          categories={categories}
          expense={sheet.expense}
          lastCategoryId={lastCategoryId}
          onClose={() => setSheet(null)}
          onSaved={() => { setSheet(null); setReloadKey((k) => k + 1) }}
        />
      )}
    </>
  )
}
