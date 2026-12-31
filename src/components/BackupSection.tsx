import { useState, type ChangeEvent } from 'react'
import { backupToCsv, download, fetchBackup, importRows, parseBackupJson, rowsFromBackup, rowsFromCsv } from '../lib/backup'
import { errorText } from '../lib/offline'
import { today } from '../lib/dates'
import { Button, Card, ErrorText, Skeleton } from './ui'
import { AutoBackupStatus } from './AutoBackupStatus'
import { buttonClass, cn } from './styles'
import { confirmDialog } from '../lib/confirm'

export function BackupSection({ onImported }: { onImported: () => void }) {
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  async function exportAs(kind: 'json' | 'csv') {
    setBusy(true); setError(''); setMessage('')
    try {
      const b = await fetchBackup()
      if (kind === 'json') download(`vytraty-${today()}.json`, JSON.stringify(b, null, 2), 'application/json')
      else download(`vytraty-${today()}.csv`, backupToCsv(b), 'text/csv;charset=utf-8')
      setMessage(`Експортовано витрат: ${b.expenses.length}.`)
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
    }
  }

  async function onFile(ev: ChangeEvent<HTMLInputElement>) {
    const file = ev.target.files?.[0]
    ev.target.value = ''
    if (!file) return
    setBusy(true); setError(''); setMessage('')
    try {
      const text = await file.text()
      const isJson = file.name.toLowerCase().endsWith('.json') || text.trimStart().startsWith('{')
      let result
      let rowErrors: string[] = []
      if (isJson) {
        const backup = parseBackupJson(text)
        const rows = rowsFromBackup(backup)
        if (!await confirmDialog({ title: `Імпортувати ${rows.length} витрат?`, text: `Із файлу «${file.name}». Ті, що вже є, буде пропущено.`, confirmLabel: 'Імпортувати' })) return
        result = await importRows(rows, backup)
      } else {
        const parsed = rowsFromCsv(text)
        rowErrors = parsed.errors
        if (parsed.rows.length === 0) throw new Error(parsed.errors[0] ?? 'У файлі не знайдено витрат.')
        const extra = rowErrors.length ? ` ${rowErrors.length} рядків не вдалося прочитати, їх буде пропущено.` : ''
        if (!await confirmDialog({ title: `Імпортувати ${parsed.rows.length} витрат?`, text: `Із файлу «${file.name}».${extra} Ті, що вже є, буде пропущено.`, confirmLabel: 'Імпортувати' })) return
        result = await importRows(parsed.rows)
      }
      const parts = [`Додано витрат: ${result.added}`]
      if (result.skipped) parts.push(`вже були: ${result.skipped}`)
      if (result.newCategories) parts.push(`нових категорій: ${result.newCategories}`)
      if (result.recurring) parts.push(`регулярних платежів: ${result.recurring}`)
      if (result.planned) parts.push(`запланованих витрат: ${result.planned}`)
      if (result.income) parts.push(`надходжень: ${result.income}`)
      if (rowErrors.length) parts.push(`не прочитано рядків: ${rowErrors.length} (${rowErrors.slice(0, 3).join('; ')}${rowErrors.length > 3 ? '…' : ''})`)
      setMessage(parts.join(', ') + '.')
      onImported()
    } catch (e) {
      setError(e instanceof SyntaxError ? 'Не вдалося прочитати JSON-файл.' : errorText(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card padded>
      <AutoBackupStatus />
      <p className="m-0 text-[13px] text-muted">JSON зберігає все (витрати, категорії, бюджети, регулярні платежі, надходження) і підходить для відновлення. CSV відкривається в Excel чи Google Таблицях. Імпорт приймає обидва формати й не дублює витрати, які вже є.</p>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" disabled={busy} onClick={() => exportAs('json')}>Експорт JSON</Button>
        <Button variant="secondary" disabled={busy} onClick={() => exportAs('csv')}>Експорт CSV</Button>
        <label className={cn(buttonClass('primary', 'relative inline-flex cursor-pointer items-center justify-center overflow-hidden'), busy && 'pointer-events-none opacity-45')}>
          Імпорт із файлу
          <input type="file" className="absolute inset-0 cursor-pointer opacity-0" accept=".json,.csv,application/json,text/csv" disabled={busy} onChange={onFile} />
        </label>
      </div>
      {busy && <div role="status" className="flex w-full flex-col gap-1.5"><span className="sr-only">Зачекайте…</span><Skeleton className="h-3.5 w-3/4" /><Skeleton className="h-3.5 w-1/2" /></div>}
      {message && <p className="m-0 text-sm" role="status">{message}</p>}
      <ErrorText>{error}</ErrorText>
    </Card>
  )
}
