import { useMemo, useState, type FormEvent } from 'react'
import { CategoryBadge } from '../components/CategoryBadge'
import { Icon } from '../components/Icon'
import { MonthSwitcher } from '../components/MonthSwitcher'
import { deleteBudget, saveBudget } from '../lib/api'
import { monthProgress, type YM } from '../lib/month'
import { formatKop, kopToInput, parseAmount } from '../lib/money'
import { useSheetDismiss } from '../lib/motion'
import type { Budget as BudgetRow, Category } from '../lib/types'
import { useMonthExpenses } from '../lib/useMonthExpenses'

interface Props { categories: Category[]; budgets: BudgetRow[]; ym: YM; onYmChange: (ym: YM) => void; reloadKey: number; onChanged: () => void }

type Editing = { budget?: BudgetRow; categoryId: string | null }

export function Budget({ categories, budgets, ym, onYmChange, reloadKey, onChanged }: Props) {
  const { expenses, error } = useMonthExpenses(ym, reloadKey)
  const [editing, setEditing] = useState<Editing | null>(null)
  const byId = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories])
  const { days, passed } = monthProgress(ym)
  const daysLeft = days - passed

  const spentFor = (categoryId: string | null) =>
    expenses.filter((e) => categoryId === null || e.category_id === categoryId).reduce((s, e) => s + e.amount_kop, 0)

  const overall = budgets.find((b) => b.category_id === null)
  const perCat = budgets.filter((b) => b.category_id !== null).sort((a, b) => (byId.get(a.category_id!)?.sort_order ?? 0) - (byId.get(b.category_id!)?.sort_order ?? 0))
  const free = categories.filter((c) => !c.archived && !budgets.some((b) => b.category_id === c.id))

  const warnings = budgets
    .map((b) => ({ b, pct: Math.round((spentFor(b.category_id) / b.monthly_limit_kop) * 100) }))
    .filter(({ b, pct }) => pct >= b.warn_at_percent)
    .sort((a, b) => b.pct - a.pct)

  return (
    <>
      <header className="page-header">
        <MonthSwitcher ym={ym} onChange={onYmChange}><div className="small muted">Бюджет</div></MonthSwitcher>
      </header>
      <main className="page-body gap">
        {error && <p className="error">{error}</p>}

        {warnings.map(({ b, pct }) => {
          const name = b.category_id === null ? 'Загальний бюджет' : byId.get(b.category_id)?.name ?? 'Категорія'
          const over = pct >= 100
          return (
            <div key={b.id} className={over ? 'notice over' : 'notice'} role="status">
              <Icon name="warning" size={20} />
              <span>
                {name}: {over ? `ліміт перевищено (${pct}%)` : `використано ${pct}% ліміту`}
                {daysLeft > 0 ? `, а до кінця місяця ще ${daysLeft} ${plural(daysLeft, 'день', 'дні', 'днів')}.` : '.'}
              </span>
            </div>
          )
        })}

        <section className="card padded">
          {overall ? (
            <BudgetBar title="Загальний ліміт" budget={overall} spent={spentFor(null)} big onEdit={() => setEditing({ budget: overall, categoryId: null })} />
          ) : (
            <div className="empty-budget">
              <span className="card-title">Загальний ліміт</span>
              <span className="small muted">Ліміт на всі витрати за місяць. Витрачено {formatKop(spentFor(null))}.</span>
              <button className="primary" onClick={() => setEditing({ categoryId: null })}>Встановити ліміт</button>
            </div>
          )}
        </section>

        <section className="card">
          <h2 className="card-title padded-x">Ліміти категорій</h2>
          {perCat.length === 0 && <p className="small muted padded-x">Поки немає. Додайте ліміт для категорії, на якій хочете економити.</p>}
          {perCat.map((b) => (
            <div key={b.id} className="budget-row">
              <BudgetBar title={byId.get(b.category_id!)?.name ?? 'Категорія'} category={byId.get(b.category_id!)} budget={b} spent={spentFor(b.category_id)} onEdit={() => setEditing({ budget: b, categoryId: b.category_id })} />
            </div>
          ))}
          {free.length > 0 && (
            <label className="add-limit">
              <span>+ Ліміт для категорії</span>
              <select value="" onChange={(e) => e.target.value && setEditing({ categoryId: e.target.value })} aria-label="Вибрати категорію для ліміту">
                <option value="">Вибрати…</option>
                {free.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
          )}
        </section>
      </main>

      {editing && (
        <BudgetSheet
          title={editing.categoryId === null ? 'Загальний ліміт' : byId.get(editing.categoryId)?.name ?? 'Категорія'}
          editing={editing}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); onChanged() }}
        />
      )}
    </>
  )
}

function BudgetBar({ title, category, budget, spent, big, onEdit }: { title: string; category?: Category; budget: BudgetRow; spent: number; big?: boolean; onEdit: () => void }) {
  const pct = Math.round((spent / budget.monthly_limit_kop) * 100)
  const level = pct >= 100 ? 'over' : pct >= budget.warn_at_percent ? 'warn' : 'ok'
  const left = budget.monthly_limit_kop - spent
  return (
    <button className="budget-bar" onClick={onEdit} aria-label={`${title}: ${pct}%. Змінити ліміт`}>
      <span className="budget-head">
        {category && <CategoryBadge category={category} size={28} />}
        <span className={big ? 'card-title grow' : 'strong grow'}>{title}</span>
        <span className={`pct ${level}`}>{pct}%</span>
      </span>
      <span className={big ? 'track big' : 'track'}><span className={`fill ${level}`} style={{ width: `${Math.min(pct, 100)}%` }} /></span>
      <span className="budget-foot small">
        <span><b>{formatKop(spent)}</b> з {formatKop(budget.monthly_limit_kop)}</span>
        <span className={left < 0 ? 'delta up' : 'muted'}>{left < 0 ? `понад ліміт ${formatKop(-left)}` : `залишок ${formatKop(left)}`}</span>
      </span>
    </button>
  )
}

function BudgetSheet({ title, editing, onClose, onSaved }: { title: string; editing: Editing; onClose: () => void; onSaved: () => void }) {
  const [amount, setAmount] = useState(editing.budget ? kopToInput(editing.budget.monthly_limit_kop).replace(',', '.') : '')
  const [warnAt, setWarnAt] = useState(editing.budget?.warn_at_percent ?? 80)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const kop = parseAmount(amount.replace('.', ',').replace(/[^\d,]/g, ''))
  const { closing, dismiss } = useSheetDismiss()
  const close = () => dismiss(onClose)

  async function act(fn: () => Promise<void>) {
    setBusy(true); setError('')
    try { await fn(); dismiss(onSaved) } catch (e) { setError((e as Error).message); setBusy(false) }
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    if (kop > 0) act(() => saveBudget(editing.budget, editing.categoryId, kop, warnAt))
  }

  return (
    <div className={closing ? 'sheet-backdrop closing' : 'sheet-backdrop'} onClick={close}>
      <form className="sheet" role="dialog" aria-modal="true" aria-label={`Ліміт: ${title}`} onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <div className="sheet-handle" />
        <div className="sheet-head">
          <button type="button" className="link" onClick={close}>Скасувати</button>
          <h2>{title}</h2>
          {editing.budget ? (
            <button type="button" className="icon-btn danger" aria-label="Прибрати ліміт" onClick={() => window.confirm('Прибрати цей ліміт?') && act(() => deleteBudget(editing.budget!.id))}><Icon name="trash" /></button>
          ) : <span style={{ width: 44 }} />}
        </div>
        <label>
          Ліміт на місяць, ₴
          <input className="field big-input" inputMode="decimal" autoFocus placeholder="Наприклад, 5000" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </label>
        <label>
          Попередити, коли витрачено
          <select className="field" value={warnAt} onChange={(e) => setWarnAt(Number(e.target.value))}>
            {[50, 70, 80, 90, 95].map((p) => <option key={p} value={p}>{p}%</option>)}
          </select>
        </label>
        {error && <p className="error">{error}</p>}
        <button className="primary big" type="submit" disabled={kop <= 0 || busy}>{busy ? 'Зберігаю…' : 'Зберегти'}</button>
      </form>
    </div>
  )
}

function plural(n: number, one: string, few: string, many: string) {
  const m10 = n % 10, m100 = n % 100
  if (m10 === 1 && m100 !== 11) return one
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few
  return many
}
