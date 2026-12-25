import type { Session, User } from '@supabase/supabase-js'
import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { Icon } from '../components/Icon'
import { Button, Card, ErrorText, FieldError, Input, PageBody, PageHeader, PageTitle, SectionTitle, Skeleton } from '../components/ui'
import { ThemeSwitch } from '../components/ThemeSwitch'
import { PasswordInput, PasswordRules } from '../components/PasswordInput'
import { cn, rowClass } from '../components/styles'
import { passwordError } from '../lib/authErrors'
import { nameSchema, passwordSchema, type NameForm, type PasswordForm } from '../lib/schemas'
import { supabase } from '../lib/supabase'
import { DELETE_WORD, deleteAccount, deleteConfirmed, signOut } from '../lib/account'
import { backupToCsv, download, fetchBackup } from '../lib/backup'

export function displayName(user: User): string {
  const m = user.user_metadata ?? {}
  return (m.full_name || m.name || user.email?.split('@')[0] || 'Користувач') as string
}

export function Avatar({ user, size = 48 }: { user: User; size?: number }) {
  const [broken, setBroken] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const url = (user.user_metadata?.avatar_url || user.user_metadata?.picture) as string | undefined
  if (url && !broken) {
    return <img className={cn('flex-none rounded-full object-cover', !loaded && 'animate-pulse bg-skeleton')} onLoad={() => setLoaded(true)} src={url} alt="" width={size} height={size} referrerPolicy="no-referrer" onError={() => setBroken(true)} />
  }
  return (
    <span className="inline-flex flex-none items-center justify-center rounded-full bg-accent font-bold text-white" style={{ width: size, height: size, fontSize: size * 0.42 }} aria-hidden="true">
      {displayName(user).charAt(0).toUpperCase()}
    </span>
  )
}

function translate(message: string): string {
  const m = message.toLowerCase()
  if (m.includes('manual linking is disabled')) return 'Підключення ще не дозволено: увімкніть «Allow manual linking» у Supabase → Authentication → Sign In / Providers.'
  if (m.includes('identity is already linked')) return 'Цей Google-акаунт уже прив\'язаний до іншого користувача.'
  if (m.includes('same password') || m.includes('should be different')) return 'Новий пароль має відрізнятися від старого.'
  if (m.includes('reauthentication')) return 'З міркувань безпеки увійдіть знову, а потім змініть пароль.'
  return passwordError(message) ?? message
}

const dateFmt = new Intl.DateTimeFormat('uk-UA', { day: 'numeric', month: 'long', year: 'numeric' })

export function Account({ session, onBack }: { session: Session; onBack: () => void }) {
  const [user, setUser] = useState<User>(session.user)
  const [count, setCount] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [note, setNote] = useState('')

  const nameForm = useForm<NameForm>({ resolver: zodResolver(nameSchema), mode: 'onChange', defaultValues: { name: displayName(session.user) } })
  const passForm = useForm<PasswordForm>({ resolver: zodResolver(passwordSchema), mode: 'onTouched', defaultValues: { password: '' } })
  const passValue = useWatch({ control: passForm.control, name: 'password' })
  const nameValue = useWatch({ control: nameForm.control, name: 'name' })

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

  const saveName = nameForm.handleSubmit(async ({ name }) => {
    if (name === displayName(user)) return
    if (await run(() => supabase.auth.updateUser({ data: { full_name: name } }), 'Ім\'я збережено.')) nameForm.reset({ name })
  })

  const savePassword = passForm.handleSubmit(async ({ password }) => {
    if (await run(() => supabase.auth.updateUser({ password }), 'Пароль збережено. Тепер можна входити за email і паролем.')) passForm.reset()
  })

  async function leave(scope: 'local' | 'global') {
    setBusy(true); setError(''); setNote('')
    const err = await signOut(scope)
    // On success this screen disappears.
    setBusy(false)
    if (err) setError(err)
  }

  function linkGoogle() {
    run(() => supabase.auth.linkIdentity({ provider: 'google', options: { redirectTo: window.location.origin } }), '')
  }

  const formRow = 'flex w-full flex-row items-start gap-2'

  return (
    <>
      <PageHeader>
        <div className="-ml-2.5 flex items-center gap-1">
          <Button variant="icon" aria-label="Назад" onClick={onBack}><Icon name="left" /></Button>
          <PageTitle>Особистий кабінет</PageTitle>
        </div>
      </PageHeader>
      <PageBody>
        <Card padded className="mt-2 items-center text-center">
          <Avatar user={user} size={72} />
          <div className="text-[17px] font-semibold">{displayName(user)}</div>
          <div className="text-[13px] text-muted">{user.email}</div>
          <div className="flex items-center gap-1 text-[13px] text-muted">
            З нами з {dateFmt.format(new Date(user.created_at))}
            {count === null ? <Skeleton className="inline-block h-3 w-20" /> : ` · записів: ${count}`}
          </div>
        </Card>

        <ErrorText>{error}</ErrorText>
        {note && <p className="m-0 text-[13px]" role="status">{note}</p>}

        <SectionTitle>Тема</SectionTitle>
        <Card padded>
          <ThemeSwitch />
          <p className="m-0 text-[13px] text-muted">«Системна» змінюється разом із темою пристрою. Вибір діє лише на цьому пристрої.</p>
        </Card>

        <SectionTitle>Ім'я</SectionTitle>
        <Card as="form" padded onSubmit={saveName} noValidate>
          <div className={formRow}>
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <Input aria-label="Ім'я" maxLength={60} aria-invalid={nameForm.formState.errors.name ? true : undefined} {...nameForm.register('name')} />
              <FieldError message={nameForm.formState.errors.name?.message} />
            </div>
            <Button type="submit" disabled={busy || !nameForm.formState.isValid || nameValue.trim() === displayName(user)}>Зберегти</Button>
          </div>
        </Card>

        <SectionTitle>Способи входу</SectionTitle>
        <Card>
          <div className={rowClass}>
            <span className="flex min-h-11 flex-1 items-center text-[15px]">Google</span>
            {hasGoogle
              ? <span className="text-[13px] text-muted">Підключено</span>
              : <Button variant="link" className="text-[13px]" disabled={busy} onClick={linkGoogle}>Підключити</Button>}
          </div>
          <div className={rowClass}>
            <span className="flex min-h-11 min-w-0 flex-1 items-center text-[15px]">Email · {user.email}</span>
            <span className="text-[13px] text-muted">{providers.has('email') ? 'Підключено' : '—'}</span>
          </div>
        </Card>

        <SectionTitle>Пароль</SectionTitle>
        <Card as="form" padded onSubmit={savePassword} noValidate>
          <p className="m-0 text-[13px] text-muted">Задайте або змініть пароль, щоб входити за email і паролем без листів на пошту.</p>
          <div className={formRow}>
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <PasswordInput autoComplete="new-password" placeholder="Новий пароль" aria-label="Новий пароль" aria-describedby="password-rules" aria-invalid={passForm.formState.errors.password ? true : undefined} {...passForm.register('password')} />
              <FieldError message={passForm.formState.errors.password?.message} />
              <PasswordRules id="password-rules" value={passValue} />
            </div>
            <Button type="submit" disabled={busy}>Зберегти</Button>
          </div>
        </Card>

        <SectionTitle>Сесії</SectionTitle>
        <Card padded>
          <Button variant="secondary" disabled={busy} onClick={() => leave('local')}>Вийти</Button>
          <Button variant="link" className="text-[13px]" disabled={busy} onClick={() => leave('global')}>Вийти на всіх пристроях</Button>
        </Card>

        <SectionTitle>Видалення акаунта</SectionTitle>
        <DeleteAccount count={count} />
      </PageBody>
    </>
  )
}

const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Kyiv' }).format(new Date())

function DeleteAccount({ count }: { count: number | null }) {
  const [open, setOpen] = useState(false)
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function saveCopy(kind: 'json' | 'csv') {
    setError('')
    try {
      const b = await fetchBackup()
      if (kind === 'json') download(`vytraty-${today()}.json`, JSON.stringify(b, null, 2), 'application/json')
      else download(`vytraty-${today()}.csv`, backupToCsv(b), 'text/csv;charset=utf-8')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не вдалося завантажити копію.')
    }
  }

  async function confirm() {
    if (!deleteConfirmed(typed)) return
    setBusy(true); setError('')
    const err = await deleteAccount()
    // On success the app signs out and this screen disappears.
    if (err) { setBusy(false); setError(err) }
  }

  if (!open) {
    return (
      <Card padded>
        <p className="m-0 text-[13px] text-muted">Акаунт і всі дані буде видалено назавжди: витрати, категорії, бюджети, регулярні платежі, ключ Apple Pay.</p>
        <Button variant="secondary" className="text-danger" onClick={() => setOpen(true)}>Видалити акаунт…</Button>
      </Card>
    )
  }

  return (
    <Card padded>
      <p className="m-0 text-[15px] font-semibold text-danger">Видалити акаунт назавжди?</p>
      <p className="m-0 text-[13px] text-muted">
        Буде видалено {count ? `${count} записів і ` : ''}усі ваші дані. Відновити їх буде неможливо, якщо немає резервної копії. Автоматичні копії в GitHub, якщо їх увімкнено, видаліть там окремо.
        Автоматизація Apple Pay на iPhone перестане працювати.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[13px] text-muted">Спершу збережіть копію:</span>
        <Button variant="link" className="text-[13px] text-accent" disabled={busy} onClick={() => saveCopy('json')}>JSON</Button>
        <Button variant="link" className="text-[13px] text-accent" disabled={busy} onClick={() => saveCopy('csv')}>CSV</Button>
      </div>
      <label className="flex flex-col gap-1 text-[13px] text-muted">
        Щоб підтвердити, введіть «{DELETE_WORD}»
        <Input value={typed} autoComplete="off" autoCapitalize="none" spellCheck={false} disabled={busy} onChange={(e) => setTyped(e.target.value)} />
      </label>
      <ErrorText>{error}</ErrorText>
      <div className="flex flex-row gap-2">
        <Button variant="danger" disabled={busy || !deleteConfirmed(typed)} onClick={confirm}>{busy ? 'Видаляємо…' : 'Видалити назавжди'}</Button>
        <Button variant="secondary" disabled={busy} onClick={() => { setOpen(false); setTyped(''); setError('') }}>Скасувати</Button>
      </div>
    </Card>
  )
}
