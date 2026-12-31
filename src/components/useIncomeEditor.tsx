import { useState } from 'react'
import { updateRegularIncome } from '../lib/api'
import { confirmDialog } from '../lib/confirm'
import { regularToUpdate } from '../lib/income'
import { formatKop } from '../lib/money'
import { isNetworkError } from '../lib/offline'
import { dueLabel } from '../lib/recurring'
import type { Income, RegularIncome } from '../lib/types'
import { IncomeSheet } from './IncomeSheet'

/** Popup for adding and editing income, shared by «Бюджет» and «Надходження». Render `ui` once on the page. */
export function useIncomeEditor(regular: RegularIncome[], onChanged: () => void) {
  const [sheet, setSheet] = useState<{ entry?: Income; regular?: RegularIncome } | null>(null)
  const [error, setError] = useState('')

  /** After the amount of a monthly entry is corrected, offers the same amount for the next ones. */
  async function offerForNext(entry: Income, kop: number) {
    const r = regularToUpdate(regular, entry, kop)
    if (!r) return
    const ok = await confirmDialog({
      title: 'Змінити й наступні надходження?',
      text: `«${r.source}»: було ${formatKop(r.amount_kop)}, стане ${formatKop(kop)}. Наступне: ${dueLabel(r.next_due)}.`,
      confirmLabel: 'Змінити',
      cancelLabel: 'Лише це',
    })
    if (!ok) return
    try {
      await updateRegularIncome(r.id, { amount_kop: kop })
      onChanged()
    } catch (e) {
      setError(`Надходження збережено, але суму наступних не змінено: ${isNetworkError(e) ? 'немає інтернету' : (e as Error).message}.`)
    }
  }

  const ui = sheet && (
    <IncomeSheet
      entry={sheet.entry}
      regular={sheet.regular}
      onClose={() => setSheet(null)}
      onSaved={(kop) => {
        setSheet(null)
        setError('')
        onChanged()
        if (sheet.entry && kop !== undefined) void offerForNext(sheet.entry, kop)
      }}
    />
  )
  return { add: () => setSheet({}), edit: (entry: Income) => setSheet({ entry }), editRegular: (r: RegularIncome) => setSheet({ regular: r }), error, ui }
}
