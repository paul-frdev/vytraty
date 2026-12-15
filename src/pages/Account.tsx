import type { Session, User } from '@supabase/supabase-js'
import { useEffect, useState, type FormEvent } from 'react'
import { Icon } from '../components/Icon'
import { supabase } from '../lib/supabase'

export function displayName(user: User): string {
  const m = user.user_metadata ?? {}
  return (m.full_name || m.name || user.email?.split('@')[0] || 'Користувач') as string
}

export function Avatar({ user, size = 48 }: { user: User; size?: number }) {
  const [broken, setBroken] = useState(false)
  const url = (user.user_metadata?.avatar_url || user.user_metadata?.picture) as string | undefined
  if (url && !broken) {
    return <img className="avatar" src={url} alt="" width={size} height={size} referrerPolicy="no-referrer" onError={() => setBroken(true)} />
  }
  return (
    <span className="avatar avatar-letter" style={{ width: size, height: size, fontSize: size * 0.42 }} aria-hidden="true">
      {displayName(user).charAt(0).toUpperCase()}
    </span>
  )
}

function translate(message: string): string {
  const m = message.toLowerCase()
  if (m.includes('manual linking is disabled')) return 'Підключення ще не дозволено: увімкніть «Allow manual linking» у Supabase → Authentication → Sign In / Providers.'
  if (m.includes('identity is already linked')) return 'Цей Google-акаунт уже прив\'язаний до іншого користувача.'
  if (m.includes('password should be at least')) return 'Пароль має містити щонайменше 6 символів.'
  if (m.includes('same password') || m.includes('should be different')) return 'Новий пароль має відрізнятися від старого.'
  if (m.includes('reauthentication')) return 'З міркувань безпеки увійдіть знову, а потім змініть пароль.'
  return message
}

const dateFmt = new Intl.DateTimeFormat('uk-UA', { day: 'numeric', month: 'long', year: 'numeric' })

export function Account({ session, onBack }: { session: Session; onBack: () => void }) {
  const [user, setUser] = useState<User>(session.user)
  const [name, setName] = useState(displayName(session.user))
  const [password, setPassword] = useState('')
  const [count, setCount] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [note, setNote] = useState('')

  useEffect(() => {
    supabase.from('expenses').select('id', { count: 'exact', head: true }).then(({ count }) => setCount(count ?? 0))
  }, [])

  const providers = new Set((user.identities ?? []).map((i) => i.provider))
  const hasGoogle = providers.has('google')

  async function run(fn: () => Promise<{ error: { message: string } | null; data?: { user?: User | null } | unknown }>, ok: string) {
    setBusy(true); setError(''); setNote('')
    const res = await fn()
    setBusy(false)
    if (res.error) { setError(translate(res.error.message)); return false }
    const u = (res.data as { user?: User | null } | undefined)?.user
    if (u) setUser(u)
    setNote(ok)
    return true
  }

  function saveName(e: FormEvent) {
    e.preventDefault()
    const full_name = name.trim()
    if (!full_name || full_name === displayName(user)) return
    run(() => supabase.auth.updateUser({ data: { full_name } }), 'Ім\'я збережено.')
  }

  async function savePassword(e: FormEvent) {
    e.preventDefault()
    if (await run(() => supabase.auth.updateUser({ password }), 'Пароль збережено. Тепер можна входити за email і паролем.')) setPassword('')
  }

  function linkGoogle() {
    run(() => supabase.auth.linkIdentity({ provider: 'google', options: { redirectTo: window.location.origin } }), '')
  }

  return (
    <>
      <header className="page-header">
        <div className="header-row">
          <button className="icon-btn" aria-label="Назад" onClick={onBack}><Icon name="left" /></button>
          <h1 className="page-title">Особистий кабінет</h1>
        </div>
      </header>
      <main className="page-body">
        <div className="card padded profile-card">
          <Avatar user={user} size={72} />
          <div className="profile-name">{displayName(user)}</div>
          <div className="muted small">{user.email}</div>
          <div className="muted small">
            З нами з {dateFmt.format(new Date(user.created_at))}
            {count !== null && ` · записів: ${count}`}
          </div>
        </div>

        {error && <p className="error">{error}</p>}
        {note && <p className="small">{note}</p>}

        <h2 className="section-title">Ім'я</h2>
        <form className="card padded row-form" onSubmit={saveName}>
          <input className="field" value={name} onChange={(e) => setName(e.target.value)} aria-label="Ім'я" maxLength={60} />
          <button className="primary" disabled={busy || !name.trim() || name.trim() === displayName(user)}>Зберегти</button>
        </form>

        <h2 className="section-title">Способи входу</h2>
        <div className="card">
          <div className="cat-row">
            <span className="cat-name">Google</span>
            {hasGoogle
              ? <span className="muted small">Підключено</span>
              : <button className="link small" disabled={busy} onClick={linkGoogle}>Підключити</button>}
          </div>
          <div className="cat-row">
            <span className="cat-name">Email · {user.email}</span>
            <span className="muted small">{providers.has('email') ? 'Підключено' : '—'}</span>
          </div>
        </div>

        <h2 className="section-title">Пароль</h2>
        <form className="card padded" onSubmit={savePassword}>
          <p className="muted small" style={{ margin: 0 }}>Задайте або змініть пароль, щоб входити за email і паролем без листів на пошту.</p>
          <div className="row-form">
            <input className="field" type="password" autoComplete="new-password" minLength={6} required placeholder="Новий пароль" value={password} onChange={(e) => setPassword(e.target.value)} />
            <button className="primary" disabled={busy || password.length < 6}>Зберегти</button>
          </div>
        </form>

        <h2 className="section-title">Сесії</h2>
        <div className="card padded">
          <button className="secondary" onClick={() => supabase.auth.signOut()}>Вийти</button>
          <button className="link small" onClick={() => supabase.auth.signOut({ scope: 'global' })}>Вийти на всіх пристроях</button>
        </div>
      </main>
    </>
  )
}
