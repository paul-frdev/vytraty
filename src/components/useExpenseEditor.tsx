import { useEffect, useState } from 'react'
import { formatKop } from '../lib/money'
import { restoreExpense } from '../lib/offline'
import type { Category, Expense } from '../lib/types'
import { ExpenseSheet } from './ExpenseSheet'
import { Toast } from './ui'

/** Add/edit popup with «Повернути» after a delete, shared by the pages that list expenses. Render `ui` once on the page. */
export function useExpenseEditor({ categories, lastCategoryId, onSaved }: { categories: Category[]; lastCategoryId?: string | null; onSaved: () => void }) {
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
          onSaved={() => { setSheet(null); onSaved() }}
          onDeleted={(e) => { setSheet(null); setError(''); setDeleted(e); onSaved() }}
        />
      )}
    </>
  )

  /** Opens an expense for editing, or an empty form without one. */
  const open = (expense?: Expense) => setSheet({ expense })
  return { open, error, ui }
}
