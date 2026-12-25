import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { Button, ErrorText, Field, FieldError } from '../components/ui'
import { PasswordInput, PasswordRules } from '../components/PasswordInput'
import { cn } from '../components/styles'
import { passwordError } from '../lib/authErrors'
import { emailOnly, loginSchema, signupSchema, type LoginForm } from '../lib/schemas'
import { supabase } from '../lib/supabase'

type Mode = 'signin' | 'signup'
type Status = 'idle' | 'busy' | 'error' | 'check-mail'

function translate(message: string): string {
  const m = message.toLowerCase()
  if (m.includes('invalid login credentials')) return 'Невірний email або пароль.'
  if (m.includes('email not confirmed')) return 'Email ще не підтверджено. Перевірте пошту.'
  if (m.includes('user already registered')) return 'Такий email уже зареєстровано. Увійдіть або скиньте пароль.'
  if (m.includes('rate limit')) return 'Забагато листів за короткий час. Спробуйте пізніше або увійдіть через Google чи паролем.'
  if (m.includes('provider is not enabled')) return 'Вхід через Google ще не ввімкнено в Supabase.'
  return passwordError(message) ?? message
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

const shell = 'mx-auto flex max-w-[420px] flex-col gap-3 px-4 py-8'
const fieldBox = 'h-11 rounded-[10px] border border-line-strong bg-surface px-2.5 text-ink outline-accent aria-invalid:border-danger'

export function Login() {
  const [mode, setMode] = useState<Mode>('signin')
  const [status, setStatus] = useState<Status>('idle')
  const [message, setMessage] = useState('')
  const { register, handleSubmit, trigger, getValues, clearErrors, control, formState: { errors } } = useForm<LoginForm>({
    resolver: zodResolver(mode === 'signup' ? signupSchema : loginSchema),
    mode: 'onTouched',
    defaultValues: { email: '', password: '' },
  })

  const password = useWatch({ control, name: 'password' })

  /** The two tabs have different password rules, so errors of one make no sense on the other. */
  function switchMode(next: Mode) {
    setMode(next)
    clearErrors()
    if (status === 'error') setStatus('idle')
  }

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

  const onSubmit = handleSubmit(async ({ email, password }) => {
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
  })

  /** Magic link and password reset need only a valid email, not the password. */
  async function validEmail() {
    if (!(await trigger('email'))) return null
    return emailOnly.parse({ email: getValues('email') }).email
  }

  async function sendLink() {
    const email = await validEmail()
    if (!email) return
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
    const email = await validEmail()
    if (!email) return
    setStatus('busy')
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin })
    if (error) return fail(error)
    setMessage(`Ми надіслали посилання на ${email}. Після входу задайте новий пароль у боковій панелі → Особистий кабінет.`)
    setStatus('check-mail')
  }

  if (status === 'check-mail') {
    return (
      <main className={shell}>
        <h1 className="m-0 text-3xl font-bold">Витрати</h1>
        <p>{message}</p>
        <Button variant="link" className="self-start" onClick={() => setStatus('idle')}>Назад</Button>
      </main>
    )
  }

  const segBtn = (on: boolean) => cn('min-h-10 rounded-[9px] text-[15px] transition-colors', on ? 'bg-surface text-ink shadow-sm' : 'text-muted')

  return (
    <main className={shell}>
      <h1 className="m-0 text-3xl font-bold">Витрати</h1>

      <Button variant="google" onClick={google} disabled={busy}>
        <GoogleLogo />
        Продовжити з Google
      </Button>

      <div className="flex items-center gap-3 text-[13px] text-muted before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line"><span>або</span></div>

      <div className="grid grid-cols-2 gap-1 rounded-xl bg-surface-2 p-1" role="tablist">
        <button type="button" role="tab" aria-selected={mode === 'signin'} className={segBtn(mode === 'signin')} onClick={() => switchMode('signin')}>Вхід</button>
        <button type="button" role="tab" aria-selected={mode === 'signup'} className={segBtn(mode === 'signup')} onClick={() => switchMode('signup')}>Реєстрація</button>
      </div>

      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-3">
        <Field label="Email" error={errors.email?.message} className="text-ink">
          <input type="email" autoComplete="email" className={fieldBox} aria-invalid={errors.email ? true : undefined} {...register('email')} />
        </Field>
        <div className="flex flex-col gap-1 text-[15px]">
          <label htmlFor="password">Пароль</label>
          <PasswordInput
            id="password"
            autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
            className={fieldBox}
            aria-invalid={errors.password ? true : undefined}
            aria-describedby={mode === 'signup' ? 'password-rules' : undefined}
            {...register('password')}
          />
          <FieldError message={errors.password?.message} />
          {mode === 'signup' && <PasswordRules id="password-rules" value={password} />}
        </div>
        <Button type="submit" variant="big" disabled={busy}>
          {busy ? 'Зачекайте…' : mode === 'signin' ? 'Увійти' : 'Зареєструватися'}
        </Button>
        {status === 'error' && <ErrorText>{message}</ErrorText>}
      </form>

      <div className="flex flex-wrap justify-between gap-1">
        {mode === 'signin' && <Button variant="link" className="min-h-10 text-sm font-medium" onClick={resetPassword} disabled={busy}>Забули пароль?</Button>}
        <Button variant="link" className="min-h-10 text-sm font-medium" onClick={sendLink} disabled={busy}>Увійти за посиланням на пошту</Button>
      </div>
    </main>
  )
}
