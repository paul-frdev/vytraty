import { useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'

export function Login() {
  const [email, setEmail] = useState('')
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle')
  const [error, setError] = useState('')

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setStatus('sending')
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: window.location.origin },
    })
    if (error) {
      setError(error.message)
      setStatus('error')
    } else {
      setStatus('sent')
    }
  }

  return (
    <main className="center">
      <h1>Витрати</h1>
      {status === 'sent' ? (
        <p>Перевірте пошту: ми надіслали посилання для входу на {email}.</p>
      ) : (
        <form onSubmit={onSubmit} className="stack">
          <label>
            Email
            <input type="email" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <button type="submit" disabled={status === 'sending'}>
            {status === 'sending' ? 'Надсилаю…' : 'Увійти за посиланням'}
          </button>
          {status === 'error' && <p className="error">{error}</p>}
        </form>
      )}
    </main>
  )
}
