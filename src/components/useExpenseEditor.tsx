import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { updateRecurring } from '../lib/api'
import { confirmDialog } from '../lib/confirm'
import { dateTitle, today } from '../lib/dates'
import { formatKop } from '../lib/money'
import { deleteExpense, isNetworkError, restoreExpense } from '../lib/offline'
import { plural } from '../lib/stats'
import { dueLabel, paymentToUpdate } from '../lib/recurring'
import type { Category, Expense, RecurringPayment } from '../lib/types'
import { ExpenseSheet } from './ExpenseSheet'
import { voiceReady } from '../lib/voice'
import { PhraseSheet } from './PhraseSheet'
import { Toast } from './ui'

interface Options {
  categories: Category[]
  lastCategoryId?: string | null
  recurring: RecurringPayment[] | null
  onSaved: () => void
  onRecurringChanged: () => void // the amount of a recurring payment was changed: reload the list
}

/** Add/edit popup (and the one for a phrase, `openPhrase`) with «Повернути» after a delete, shared by the pages that list expenses. Render `ui` once on the page. */
export function useExpenseEditor({ categories, lastCategoryId, recurring, onSaved, onRecurringChanged }: Options) {
  const [sheet, setSheet] = useState<{ expense?: Expense } | null>(null)
  const [deleted, setDeleted] = useState<Expense | null>(null)
  const [error, setError] = useState('')
  const [phrase, setPhrase] = useState<'voice' | 'text' | null>(null)
  const phraseField = useRef<HTMLTextAreaElement>(null)
  const [added, setAdded] = useState<Expense[] | null>(null)
  useEffect(() => {
    if (!added) return
    const t = setTimeout(() => setAdded(null), 6000)
    return () => clearTimeout(t)
  }, [added])

  async function undoAdded() {
    if (!added) return
    setAdded(null)
    try {
      for (const e of added) await deleteExpense(e)
      setError('')
    } catch (err) {
      setError(`Не всі витрати скасовано: ${(err as Error).message}`)
    }
    onSaved()
  }

  /** Listens at once when dictation is set up. Otherwise the field opens: iPhone shows the keyboard only for a field focused during the tap itself, so the popup is drawn at once, not after it. */
  function openPhrase() {
    setDeleted(null)
    setAdded(null)
    const how = voiceReady() ? 'voice' : 'text'
    flushSync(() => setPhrase(how))
    phraseField.current?.focus({ preventScroll: true })
  }
  // «Повернути» stays for a few seconds after a delete.
  useEffect(() => {
    if (!deleted) return
    const t = setTimeout(() => setDeleted(null), 6000)
    return () => clearTimeout(t)
  }, [deleted])

  async function undoDelete() {
    if (!deleted) return
    const e = deleted
    setDeleted(null)
    try {
      await restoreExpense(e)
      onSaved()
    } catch (err) {
      setError((err as Error).message)
    }
  }

  /** After the amount of a recurring charge is corrected, offers the same amount for the next ones. */
  async function offerForNext(expense: Expense, kop: number) {
    // Payments are changed only on the server, so without internet there is nothing to offer.
    const payment = navigator.onLine ? paymentToUpdate(recurring ?? [], expense, kop) : null
    if (!payment) return
    const ok = await confirmDialog({
      title: 'Змінити й наступні платежі?',
      text: `«${payment.title}»: було ${formatKop(payment.amount_kop)}, стане ${formatKop(kop)}. Наступне списання: ${dueLabel(payment.next_due)}.`,
      confirmLabel: 'Змінити',
      cancelLabel: 'Лише цей',
    })
    if (!ok) return
    try {
      await updateRecurring(payment.id, { amount_kop: kop })
      onRecurringChanged()
    } catch (e) {
      setError(`Витрату збережено, але суму наступних платежів не змінено: ${isNetworkError(e) ? 'немає інтернету' : (e as Error).message}.`)
    }
  }

  const ui = (
    <>
      {deleted && (
        <Toast key={deleted.id} action="Повернути" onAction={undoDelete}>Витрату {formatKop(deleted.amount_kop)} видалено</Toast>
      )}
      {added && (
        <Toast key={added[0].id} action="Скасувати" onAction={undoAdded}>
          {added.length === 1
            ? `Записано ${formatKop(added[0].amount_kop)} · ${categories.find((c) => c.id === added[0].category_id)?.name ?? 'Без категорії'}, ${added[0].spent_on === today() ? 'сьогодні' : dateTitle(added[0].spent_on)}`
            : <>Записано {added.length} {plural(added.length, 'витрату', 'витрати', 'витрат')} · {formatKop(added.reduce((s, e) => s + e.amount_kop, 0))}</>}
        </Toast>
      )}
      {phrase && (
        <PhraseSheet
          categories={categories}
          field={phraseField}
          listen={phrase === 'voice'}
          onClose={() => setPhrase(null)}
          onSaved={(rows) => { setPhrase(null); setError(''); setAdded(rows); onSaved() }}
        />
      )}
      {sheet && (
        <ExpenseSheet
          categories={categories}
          expense={sheet.expense}
          lastCategoryId={lastCategoryId}
          onClose={() => setSheet(null)}
          onSaved={(saved, row) => {
            setSheet(null)
            setError('')
            setDeleted(null)
            setAdded(row ? [row] : null) // the new one may be in another month or hidden by a filter
            onSaved()
            if (sheet.expense) void offerForNext(sheet.expense, saved.amount_kop)
          }}
          onDeleted={(e) => { setSheet(null); setError(''); setAdded(null); setDeleted(e); onSaved() }}
        />
      )}
    </>
  )

  /** Opens an expense for editing, or an empty form without one. */
  const open = (expense?: Expense) => setSheet({ expense })
  return { open, openPhrase, error, ui }
}
