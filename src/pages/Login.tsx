import { useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'

type Mode = 'signin' | 'signup'
type Status = 'idle' | 'busy' | 'error' | 'check-mail'

function translate(message: string): string {
  const m = message.toLowerCase()
  if (m.includes('invalid login credentials')) return 'Невірний email або пароль.'
  if (m.includes('email not confirmed')) return 'Email ще не підтверджено. Перевірте пошту.'
  if (m.includes('user already registered')) return 'Такий email уже зареєстровано. Увійдіть або скиньте пароль.'
  if (m.includes('password should be at least')) return 'Пароль має містити щонайменше 6 символів.'
  if (m.includes('rate limit')) return 'Забагато листів за короткий час. Спробуйте пізніше або увійдіть через Google чи паролем.'
  if (m.includes('provider is not enabled')) return 'Вхід через Google ще не ввімкнено в Supabase.'
  return message
}

function GoogleLogo() {
  return (
    <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  )
}

export function Login() {
  const [mode, setMode] = useState<Mode>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [status, setStatus] = useState<Status>('idle')
  const [message, setMessage] = useState('')

  const busy = status === 'busy'

  function fail(err: { message: string }) {
    setMessage(translate(err.message))
    setStatus('error')
  }

  async function google() {
    setStatus('busy')
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin },
    })
    // On success the browser navigates to Google, so only errors land here.
    if (error) fail(error)
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setStatus('busy')
    if (mode === 'signin') {
      const { error } = await supabase.auth.signInWithPassword({ email, password })
      if (error) fail(error)
      else setStatus('idle')
      return
    }
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { emailRedirectTo: window.location.origin },
    })
    if (error) return fail(error)
    if (data.session) {
      setStatus('idle')
    } else {
      // "Confirm email" is on in Supabase: the account exists, waiting for the link.
      setMessage(`Ми надіслали лист для підтвердження на ${email}. Відкрийте посилання з нього.`)
      setStatus('check-mail')
    }
  }

  async function sendLink() {
    if (!email) return fail({ message: 'Спершу введіть email.' })
    setStatus('busy')
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: window.location.origin },
    })
    if (error) return fail(error)
    setMessage(`Перевірте пошту: ми надіслали посилання для входу на ${email}.`)
    setStatus('check-mail')
  }

  async function resetPassword() {
    if (!email) return fail({ message: 'Спершу введіть email.' })
    setStatus('busy')
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin })
    if (error) return fail(error)
    setMessage(`Ми надіслали посилання на ${email}. Після входу задайте новий пароль у Налаштуваннях → Акаунт.`)
    setStatus('check-mail')
  }

  if (status === 'check-mail') {
    return (
      <main className="center stack">
        <h1>Витрати</h1>
        <p>{message}</p>
        <button type="button" className="link" onClick={() => setStatus('idle')}>Назад</button>
      </main>
    )
  }

  return (
    <main className="center stack">
      <h1>Витрати</h1>

      <button type="button" className="google-btn" onClick={google} disabled={busy}>
        <GoogleLogo />
        Продовжити з Google
      </button>

      <div className="or"><span>або</span></div>

      <div className="seg" role="tablist">
        <button type="button" role="tab" aria-selected={mode === 'signin'} className={mode === 'signin' ? 'on' : ''} onClick={() => setMode('signin')}>Вхід</button>
        <button type="button" role="tab" aria-selected={mode === 'signup'} className={mode === 'signup' ? 'on' : ''} onClick={() => setMode('signup')}>Реєстрація</button>
      </div>

      <form onSubmit={onSubmit} className="stack">
        <label>
          Email
          <input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label>
          Пароль
          <input
            type="password"
            required
            minLength={6}
            autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        <button type="submit" disabled={busy}>
          {busy ? 'Зачекайте…' : mode === 'signin' ? 'Увійти' : 'Зареєструватися'}
        </button>
        {status === 'error' && <p className="error">{message}</p>}
      </form>

      <div className="login-links">
        {mode === 'signin' && <button type="button" className="link small" onClick={resetPassword} disabled={busy}>Забули пароль?</button>}
        <button type="button" className="link small" onClick={sendLink} disabled={busy}>Увійти за посиланням на пошту</button>
      </div>
    </main>
  )
}
