import { useMemo, useState } from 'react'
import { CategoryBadge } from '../components/CategoryBadge'
import { ExpenseSheet } from '../components/ExpenseSheet'
import { Icon } from '../components/Icon'
import { MonthSwitcher } from '../components/MonthSwitcher'
import { dayTitle, periodTitle } from '../lib/dates'
import type { YM } from '../lib/month'
import { useMonthExpenses } from '../lib/useMonthExpenses'
import { formatKop } from '../lib/money'
import { useCountUp } from '../lib/motion'
import type { Budget, Category, Expense } from '../lib/types'

interface Props { categories: Category[]; budgets: Budget[]; ym: YM; onYmChange: (ym: YM) => void; onSaved: () => void; onOpenBudget: () => void; dataVersion: number }

export function Expenses({ categories, budgets, ym, onYmChange, onSaved, onOpenBudget, dataVersion }: Props) {
  const [filter, setFilter] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [sheet, setSheet] = useState<{ expense?: Expense } | null>(null)
  const { expenses, loading, error } = useMonthExpenses(ym, dataVersion)

  const byId = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories])
  const monthTotal = useCountUp(expenses.reduce((s, e) => s + e.amount_kop, 0))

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
  const alerts = budgetAlerts(budgets, expenses, byId)
  const lastCategoryId = expenses[0]?.category_id ?? null

  return (
    <>
      <header className="page-header">
        <MonthSwitcher ym={ym} onChange={onYmChange}>
          <div className="month-total">{formatKop(monthTotal)}</div>
        </MonthSwitcher>
        {alerts.length > 0 && (
          <button className={alerts.some((a) => a.over) ? 'alert over' : 'alert'} onClick={onOpenBudget}>
            <Icon name="warning" size={18} />
            <span>{alerts.map((a) => `${a.label}: ${a.pct}%`).join(' · ')}</span>
          </button>
        )}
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
                  <button key={e.id} className="expense-row" disabled={e.pending} onClick={() => setSheet({ expense: e })}>
                    <CategoryBadge category={c} />
                    <span className="expense-text">
                      <span className="expense-cat">{c?.name ?? 'Без категорії'}</span>
                      {e.pending && <span className="expense-note pending">Очікує інтернету</span>}
                      {(e.period_end || e.comment) && (
                        <span className="expense-note">{[e.period_end && `За ${periodTitle(e.spent_on, e.period_end)}`, e.comment].filter(Boolean).join(' · ')}</span>
                      )}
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
          onSaved={() => { setSheet(null); onSaved() }}
        />
      )}
    </>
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
