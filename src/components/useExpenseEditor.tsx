import { useEffect, useState } from 'react'
import { updateRecurring } from '../lib/api'
import { confirmDialog } from '../lib/confirm'
import { formatKop } from '../lib/money'
import { isNetworkError, restoreExpense } from '../lib/offline'
import { dueLabel, paymentToUpdate } from '../lib/recurring'
import type { Category, Expense, RecurringPayment } from '../lib/types'
import { ExpenseSheet } from './ExpenseSheet'
import { Toast } from './ui'

interface Options {
  categories: Category[]
  lastCategoryId?: string | null
  recurring: RecurringPayment[] | null
  onSaved: () => void
  onRecurringChanged: () => void // the amount of a recurring payment was changed: reload the list
}

/** Add/edit popup with «Повернути» after a delete, shared by the pages that list expenses. Render `ui` once on the page. */
export function useExpenseEditor({ categories, lastCategoryId, recurring, onSaved, onRecurringChanged }: Options) {
  const [sheet, setSheet] = useState<{ expense?: Expense } | null>(null)
  const [deleted, setDeleted] = useState<Expense | null>(null)
  const [error, setError] = useState('')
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
      {sheet && (
        <ExpenseSheet
          categories={categories}
          expense={sheet.expense}
          lastCategoryId={lastCategoryId}
          onClose={() => setSheet(null)}
          onSaved={(saved) => {
            setSheet(null)
            setError('')
            onSaved()
            if (sheet.expense) void offerForNext(sheet.expense, saved.amount_kop)
          }}
          onDeleted={(e) => { setSheet(null); setError(''); setDeleted(e); onSaved() }}
        />
      )}
    </>
  )

  /** Opens an expense for editing, or an empty form without one. */
  const open = (expense?: Expense) => setSheet({ expense })
  return { open, error, ui }
}
