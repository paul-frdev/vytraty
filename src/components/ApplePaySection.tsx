import { useEffect, useState } from 'react'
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
    <div className="card padded">
      <p className="small">Покупки через Apple Pay можуть записуватися самі: автоматизація «Транзакція» в «Командах» на iPhone надсилає суму й назву магазину сюди. Категорія береться з останньої витрати в тому ж магазині, інакше «Інше».</p>
      {error && <p className="error">{error}</p>}
      {info === undefined ? null : info ? (
        <p className="small muted">Ключ створено {fmt(info.created_at)}. {info.last_used_at ? `Востаннє використано ${fmt(info.last_used_at)}.` : 'Ще не використовувався.'}</p>
      ) : (
        <p className="small muted">Автозапис вимкнено.</p>
      )}
      <p className="small">Адреса: <code>{endpoint}</code> <button className="link small" onClick={() => copy('url', endpoint)}>{copied === 'url' ? 'Скопійовано' : 'Копіювати'}</button></p>
      {token && (
        <p className="small">
          Ключ (показується лише зараз): <code style={{ wordBreak: 'break-all' }}>{token}</code>{' '}
          <button className="link small" onClick={() => copy('token', token)}>{copied === 'token' ? 'Скопійовано' : 'Копіювати'}</button>
        </p>
      )}
      <div className="row">
        <button className="primary" onClick={create}>{info ? 'Новий ключ' : 'Створити ключ'}</button>
        {info && <button className="secondary" onClick={revoke}>Вимкнути</button>}
      </div>
    </div>
  )
}
