import { useEffect, useState } from 'react'
import { Button, Card, ErrorText, Skeleton } from './ui'
import { createIngestToken, getIngestToken, revokeIngestToken, type IngestTokenInfo } from '../lib/api'

const fmt = (iso: string) => new Date(iso).toLocaleString('uk-UA', { dateStyle: 'medium', timeStyle: 'short' })

/** Key for auto-adding Apple Pay purchases through an iPhone Shortcuts automation. */
export function ApplePaySection({ userId }: { userId: string }) {
  const [info, setInfo] = useState<IngestTokenInfo | null | undefined>(undefined)
  const [token, setToken] = useState('')
  const [copied, setCopied] = useState('')
  const [error, setError] = useState('')
  const endpoint = `${window.location.origin}/api/ingest`

  useEffect(() => {
    getIngestToken().then(setInfo, (e: Error) => { setInfo(null); setError(e.message) })
  }, [])

  async function create() {
    if (info && !window.confirm('Створити новий ключ? Старий перестане працювати, його доведеться замінити в «Командах».')) return
    setError('')
    try {
      setToken(await createIngestToken())
      setInfo(await getIngestToken())
    } catch (e) { setError((e as Error).message) }
  }

  async function revoke() {
    if (!window.confirm('Вимкнути автозапис? Ключ перестане працювати.')) return
    setError('')
    try { await revokeIngestToken(userId); setInfo(null); setToken('') } catch (e) { setError((e as Error).message) }
  }

  async function copy(label: string, value: string) {
    try { await navigator.clipboard.writeText(value); setCopied(label) } catch { setCopied('') }
  }

  return (
    <Card padded>
      <p className="m-0 text-[13px]">Покупки через Apple Pay можуть записуватися самі: автоматизація «Транзакція» в «Командах» на iPhone надсилає суму й назву магазину сюди. Категорія береться з останньої витрати в тому ж магазині, інакше «Інше».</p>
      <ErrorText>{error}</ErrorText>
      {info === undefined ? <Skeleton className="h-3.5 w-64 max-w-full" /> : info ? (
        <p className="m-0 text-[13px] text-muted">Ключ створено {fmt(info.created_at)}. {info.last_used_at ? `Востаннє використано ${fmt(info.last_used_at)}.` : 'Ще не використовувався.'}</p>
      ) : (
        <p className="m-0 text-[13px] text-muted">Автозапис вимкнено.</p>
      )}
      <p className="m-0 text-[13px]">Адреса: <code>{endpoint}</code> <Button variant="link" className="min-h-0 text-[13px] underline" onClick={() => copy('url', endpoint)}>{copied === 'url' ? 'Скопійовано' : 'Копіювати'}</Button></p>
      {token && (
        <p className="m-0 text-[13px]">
          Ключ (показується лише зараз): <code className="break-all">{token}</code>{' '}
          <Button variant="link" className="min-h-0 text-[13px] underline" onClick={() => copy('token', token)}>{copied === 'token' ? 'Скопійовано' : 'Копіювати'}</Button>
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button onClick={create}>{info ? 'Новий ключ' : 'Створити ключ'}</Button>
        {info && <Button variant="secondary" onClick={revoke}>Вимкнути</Button>}
      </div>
    </Card>
  )
}
