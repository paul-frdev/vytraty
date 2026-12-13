import { useState, type ChangeEvent } from 'react'
import { backupToCsv, download, fetchBackup, importRows, parseBackupJson, rowsFromBackup, rowsFromCsv } from '../lib/backup'
import { today } from '../lib/dates'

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
      setError((e as Error).message)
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
        if (!window.confirm(`Імпортувати ${rows.length} витрат із «${file.name}»? Ті, що вже є, буде пропущено.`)) return
        result = await importRows(rows, backup)
      } else {
        const parsed = rowsFromCsv(text)
        rowErrors = parsed.errors
        if (parsed.rows.length === 0) throw new Error(parsed.errors[0] ?? 'У файлі не знайдено витрат.')
        const extra = rowErrors.length ? ` ${rowErrors.length} рядків не вдалося прочитати, їх буде пропущено.` : ''
        if (!window.confirm(`Імпортувати ${parsed.rows.length} витрат із «${file.name}»?${extra} Ті, що вже є, буде пропущено.`)) return
        result = await importRows(parsed.rows)
      }
      const parts = [`Додано витрат: ${result.added}`]
      if (result.skipped) parts.push(`вже були: ${result.skipped}`)
      if (result.newCategories) parts.push(`нових категорій: ${result.newCategories}`)
      if (rowErrors.length) parts.push(`не прочитано рядків: ${rowErrors.length} (${rowErrors.slice(0, 3).join('; ')}${rowErrors.length > 3 ? '…' : ''})`)
      setMessage(parts.join(', ') + '.')
      onImported()
    } catch (e) {
      setError(e instanceof SyntaxError ? 'Не вдалося прочитати JSON-файл.' : (e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="card padded">
      <p className="small muted">JSON зберігає все (витрати, категорії, бюджети) і підходить для відновлення. CSV відкривається в Excel чи Google Таблицях. Імпорт приймає обидва формати й не дублює витрати, які вже є.</p>
      <div className="backup-actions">
        <button className="secondary" disabled={busy} onClick={() => exportAs('json')}>Експорт JSON</button>
        <button className="secondary" disabled={busy} onClick={() => exportAs('csv')}>Експорт CSV</button>
        <label className={busy ? 'primary file-btn disabled' : 'primary file-btn'}>
          Імпорт із файлу
          <input type="file" accept=".json,.csv,application/json,text/csv" disabled={busy} onChange={onFile} />
        </label>
      </div>
      {busy && <p className="small muted">Зачекайте…</p>}
      {message && <p className="result" role="status">{message}</p>}
      {error && <p className="error">{error}</p>}
    </div>
  )
}
