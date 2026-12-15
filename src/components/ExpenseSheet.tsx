import { useEffect, useState } from 'react'
import { deleteExpense, updateExpense } from '../lib/api'
import { addExpense } from '../lib/offline'
import { monthEnd, monthStart, today } from '../lib/dates'
import { kopToInput, parseAmount } from '../lib/money'
import { useSheetDismiss } from '../lib/motion'
import type { Category, Expense } from '../lib/types'
import { CategoryBadge } from './CategoryBadge'
import { Icon } from './Icon'

interface Props {
  categories: Category[]
  expense?: Expense // set when editing
  lastCategoryId?: string | null
  onClose: () => void
  onSaved: () => void
}

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', ',', '0', 'del']

export function ExpenseSheet({ categories, expense, lastCategoryId, onClose, onSaved }: Props) {
  const active = categories.filter((c) => !c.archived || c.id === expense?.category_id)
  const [amount, setAmount] = useState(expense ? kopToInput(expense.amount_kop) : '')
  const [picked, setPicked] = useState<string | null>(expense?.category_id ?? lastCategoryId ?? null)
  // Categories may still be loading when the sheet opens: fall back to the first one once they arrive.
  const categoryId = picked ?? active[0]?.id ?? null
  const setCategoryId = setPicked
  const [date, setDate] = useState(expense?.spent_on ?? today())
  const [periodEnd, setPeriodEnd] = useState<string | null>(expense?.period_end ?? null)
  const [comment, setComment] = useState(expense?.comment ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const { closing, dismiss } = useSheetDismiss()
  const close = () => dismiss(onClose)

  function press(k: string) {
    setAmount((a) => {
      if (k === 'del') return a.slice(0, -1)
      if (k === ',') return a.includes(',') ? a : (a || '0') + ','
      const [, frac] = a.split(',')
      if (frac !== undefined && frac.length >= 2) return a
      if (a.replace(',', '').length >= 9) return a
      return a === '0' ? k : a + k
    })
  }

  // Physical keyboard support on desktop, only while the sheet is open.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.target instanceof HTMLInputElement) return
      if (/^[0-9]$/.test(e.key)) press(e.key)
      else if (e.key === ',' || e.key === '.') press(',')
      else if (e.key === 'Backspace') press('del')
      else if (e.key === 'Escape') dismiss(onClose)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, dismiss])

  const kop = parseAmount(amount)
  const periodBad = periodEnd !== null && periodEnd < date

  // Turning the period on proposes the whole month of the chosen date (e.g. rent), editable after.
  function togglePeriod() {
    if (periodEnd !== null) { setPeriodEnd(null); return }
    setDate(monthStart(date))
    setPeriodEnd(monthEnd(date))
  }

  async function save() {
    if (kop <= 0 || busy || periodBad) return
    setBusy(true)
    setError('')
    const input = { amount_kop: kop, category_id: categoryId, spent_on: date, period_end: periodEnd, comment: comment.trim() || null }
    try {
      if (expense) await updateExpense(expense.id, input)
      else await addExpense(input)
      dismiss(onSaved)
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  async function remove() {
    if (!expense || busy) return
    if (!window.confirm('Видалити цю витрату?')) return
    setBusy(true)
    try {
      await deleteExpense(expense.id)
      dismiss(onSaved)
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <div className={closing ? 'sheet-backdrop closing' : 'sheet-backdrop'} onClick={close}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={expense ? 'Редагувати витрату' : 'Нова витрата'} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        <div className="sheet-head">
          <button className="link" onClick={close}>Скасувати</button>
          <h2>{expense ? 'Редагувати' : 'Нова витрата'}</h2>
          {expense ? (
            <button className="icon-btn danger" aria-label="Видалити" onClick={remove}><Icon name="trash" /></button>
          ) : (
            <span style={{ width: 44 }} />
          )}
        </div>

        <div className="amount" aria-live="polite">{amount || '0'} <span className="muted">₴</span></div>

        <div className="cat-grid">
          {active.map((c) => (
            <button key={c.id} className={c.id === categoryId ? 'cat selected' : 'cat'} aria-pressed={c.id === categoryId} onClick={() => setCategoryId(c.id)}>
              <CategoryBadge category={c} size={32} />
              <span>{c.name}</span>
            </button>
          ))}
        </div>

        <div className="row">
          <label className="date-btn">
            <Icon name="calendar" size={18} />
            <input type="date" value={date} max={periodEnd === null ? today() : undefined} onChange={(e) => setDate(e.target.value || today())} aria-label={periodEnd === null ? 'Дата' : 'Початок періоду'} />
          </label>
          {periodEnd !== null && (
            <label className="date-btn">
              <span>до</span>
              <input type="date" value={periodEnd} min={date} onChange={(e) => setPeriodEnd(e.target.value || monthEnd(date))} aria-label="Кінець періоду" />
            </label>
          )}
          <button className={periodEnd !== null ? 'chip on' : 'chip'} aria-pressed={periodEnd !== null} onClick={togglePeriod} title="Витрата за період, наприклад оренда за місяць">Період</button>
        </div>
        {periodBad && <p className="error">Кінець періоду має бути не раніше за початок.</p>}
        <div className="row">
          <input className="field" placeholder="Коментар (необов'язково)" value={comment} onChange={(e) => setComment(e.target.value)} aria-label="Коментар" />
        </div>

        <div className="keypad">
          {KEYS.map((k) => (
            <button key={k} onClick={() => press(k)} aria-label={k === 'del' ? 'Стерти' : k}>
              {k === 'del' ? <Icon name="backspace" /> : k}
            </button>
          ))}
        </div>

        {error && <p className="error">{error}</p>}
        <button className="primary big" disabled={kop <= 0 || busy || periodBad} onClick={save}>
          {busy ? 'Зберігаю…' : 'Зберегти'}
        </button>
      </div>
    </div>
  )
}
