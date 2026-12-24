import { useEffect, useState } from 'react'
import { autoBackup, type AutoBackup } from '../lib/api'
import { dayTitle, today } from '../lib/dates'
import { Button, ErrorText, Skeleton } from './ui'

const GUIDE = 'https://github.com/paul-frdev/vytraty/blob/main/docs/setup.md#автоматична-резервна-копія'
/** Copies are weekly and a missed one is retried daily, so an older one means that something is wrong. */
const LATE_AFTER_DAYS = 9

const daysSince = (iso: string) => Math.round((Date.parse(today()) - Date.parse(iso)) / 86_400_000)

const errorText = (e: Error) => (e instanceof TypeError ? 'Немає з\'єднання з сервером. Спробуйте, коли буде інтернет.' : e.message)

/** When the last automatic copy was made, and a button to make one now. */
export function AutoBackupStatus() {
  const [info, setInfo] = useState<AutoBackup | null>(null)
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    autoBackup('status').then(setInfo, (e: Error) => setError(errorText(e))).finally(() => setBusy(false))
  }, [])

  async function load(action: 'status' | 'run') {
    setBusy(true); setError('')
    try { setInfo(await autoBackup(action)) } catch (e) { setError(errorText(e as Error)) } finally { setBusy(false) }
  }

  const late = info?.configured && info.last && daysSince(info.last) > LATE_AFTER_DAYS

  return (
    <div className="flex flex-col gap-2">
      <p className="m-0 text-[15px] font-semibold">Автоматична копія щотижня</p>
      {busy && !info ? <Skeleton className="h-3.5 w-56 max-w-full" /> : info && !info.configured ? (
        <p className="m-0 text-[13px] text-muted">Ще не налаштована. <a className="underline" href={GUIDE} target="_blank" rel="noreferrer">Як увімкнути</a></p>
      ) : info?.configured && (
        <p className="m-0 text-[13px] text-muted" role="status">
          {info.last ? `Остання: ${dayTitle(info.last)}.` : 'Ще не було жодної.'}{' '}
          <a className="underline" href={info.url} target="_blank" rel="noreferrer">Відкрити копії</a>
        </p>
      )}
      {late && <ErrorText>Нової копії давно не було. Натисніть «Зробити копію зараз», щоб побачити причину.</ErrorText>}
      <ErrorText>{error}</ErrorText>
      {(info?.configured || error) && (
        <div><Button variant="secondary" disabled={busy} onClick={() => load(info?.configured ? 'run' : 'status')}>{busy ? 'Зачекайте…' : info?.configured ? 'Зробити копію зараз' : 'Спробувати ще раз'}</Button></div>
      )}
    </div>
  )
}
