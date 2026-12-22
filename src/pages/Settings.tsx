import type { Session } from '@supabase/supabase-js'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMemo, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { ApplePaySection } from '../components/ApplePaySection'
import { Account, Avatar, displayName } from './Account'
import { BackupSection } from '../components/BackupSection'
import { CategoryBadge } from '../components/CategoryBadge'
import { CategoryStyleSheet } from '../components/CategoryStyleSheet'
import { Icon } from '../components/Icon'
import { Button, Card, ErrorText, FieldError, Input, Loading, PageBody, PageHeader, PageTitle, SectionTitle, Skeleton } from '../components/ui'
import { rowClass } from '../components/styles'
import { createCategory, updateCategory } from '../lib/api'
import { CATEGORY_COLORS } from '../lib/palette'
import { categorySchema, type CategoryForm } from '../lib/schemas'
import type { Category } from '../lib/types'

interface Props { session: Session; categories: Category[]; catsLoading: boolean; onChanged: () => void; onImported: () => void; recurringCount: number | null; onOpenRecurring: () => void; onOpenDeals: () => void }

export function Settings({ session, categories, catsLoading, onChanged, onImported, recurringCount, onOpenRecurring, onOpenDeals }: Props) {
  const [showAccount, setShowAccount] = useState(false)
  const [renaming, setRenaming] = useState<string | null>(null)
  const [styling, setStyling] = useState<Category | null>(null)
  const [error, setError] = useState('')
  const active = categories.filter((c) => !c.archived)
  const archived = categories.filter((c) => c.archived)

  async function run(fn: () => Promise<unknown>) {
    setError('')
    try { await fn(); onChanged(); return true } catch (e) { setError((e as Error).message); return false }
  }

  function move(i: number, dir: -1 | 1) {
    const a = active[i], b = active[i + dir]
    if (!a || !b) return
    run(async () => {
      await updateCategory(a.id, { sort_order: b.sort_order })
      await updateCategory(b.id, { sort_order: a.sort_order === b.sort_order ? a.sort_order + dir : a.sort_order })
    })
  }

  if (showAccount) return <Account session={session} onBack={() => setShowAccount(false)} />

  return (
    <>
      <PageHeader><PageTitle>Налаштування</PageTitle></PageHeader>
      <PageBody>
        <button
          type="button"
          onClick={() => setShowAccount(true)}
          className="mt-2 flex w-full items-center gap-3 overflow-hidden rounded-2xl border border-line bg-surface p-3 text-left text-ink transition-colors active:bg-surface-2"
        >
          <Avatar user={session.user} size={44} />
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="text-[17px] font-semibold">{displayName(session.user)}</span>
            <span className="truncate text-[13px] text-muted">Особистий кабінет · {session.user.email}</span>
          </span>
          <span className="text-muted"><Icon name="right" size={18} /></span>
        </button>

        <button
          type="button"
          onClick={onOpenRecurring}
          className="mt-3 flex w-full items-center gap-3 overflow-hidden rounded-2xl border border-line bg-surface p-3 text-left text-ink transition-colors active:bg-surface-2"
        >
          <span className="inline-flex size-11 flex-none items-center justify-center rounded-full bg-accent-soft text-accent"><Icon name="repeat" /></span>
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="text-[17px] font-semibold">Регулярні платежі</span>
            {recurringCount === null
              ? <Skeleton className="my-1 h-3 w-56 max-w-full" />
              : <span className="truncate text-[13px] text-muted">{recurringCount ? `Активних: ${recurringCount} · підписки, оренда, комуналка` : 'Підписки, оренда, комуналка з нагадуваннями'}</span>}
          </span>
          <span className="text-muted"><Icon name="right" size={18} /></span>
        </button>

        <button
          type="button"
          onClick={onOpenDeals}
          className="mt-3 flex w-full items-center gap-3 overflow-hidden rounded-2xl border border-line bg-surface p-3 text-left text-ink transition-colors active:bg-surface-2"
        >
          <span className="inline-flex size-11 flex-none items-center justify-center rounded-full bg-accent-soft text-accent"><Icon name="tag" /></span>
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="text-[17px] font-semibold">Акції на мої товари</span>
            <span className="truncate text-[13px] text-muted">Сільпо, Ашан, Мегамаркет: де зараз дешевше</span>
          </span>
          <span className="text-muted"><Icon name="right" size={18} /></span>
        </button>

        <SectionTitle>Категорії</SectionTitle>
        <p className="m-0 text-[13px] text-muted">Натисніть на назву, щоб перейменувати, а на кружечок, щоб вибрати іконку й колір. Архівовані категорії зникають із форми, але старі витрати їх зберігають.</p>
        <ErrorText>{error}</ErrorText>
        <Card>
          {catsLoading && (
            <Loading>
              {[0, 1, 2, 3, 4].map((i) => (
                <div key={i} className={rowClass}>
                  <Skeleton className="size-9 rounded-[30%]" />
                  <Skeleton className="h-4 flex-1" />
                  <Skeleton className="h-4 w-16" />
                </div>
              ))}
            </Loading>
          )}
          {active.map((c, i) => renaming === c.id ? (
            <div key={c.id} className={rowClass}>
              <StyleButton category={c} onClick={() => setStyling(c)} />
              <CategoryNameForm
                taken={categories.filter((x) => x.id !== c.id).map((x) => x.name)}
                initial={c.name}
                submitLabel="Зберегти"
                autoFocus
                onCancel={() => setRenaming(null)}
                onSubmit={async (name) => { if (name === c.name || await run(() => updateCategory(c.id, { name }))) setRenaming(null) }}
              />
            </div>
          ) : (
            <div key={c.id} className={rowClass}>
              <StyleButton category={c} onClick={() => setStyling(c)} />
              <button type="button" className="flex min-h-11 min-w-0 flex-1 items-center text-left text-[15px]" onClick={() => setRenaming(c.id)}>{c.name}</button>
              <Button variant="icon" aria-label={`Вгору: ${c.name}`} disabled={i === 0} onClick={() => move(i, -1)}><Icon name="up" size={18} /></Button>
              <Button variant="icon" aria-label={`Вниз: ${c.name}`} disabled={i === active.length - 1} onClick={() => move(i, 1)}><Icon name="down" size={18} /></Button>
              <Button variant="link" className="text-[13px]" onClick={() => run(() => updateCategory(c.id, { archived: true }))}>В архів</Button>
            </div>
          ))}
          <div className={rowClass}>
            <CategoryNameForm
              taken={categories.map((c) => c.name)}
              placeholder="Нова категорія"
              submitLabel="Додати"
              resetOnSuccess
              onSubmit={async (name) => {
                const color = CATEGORY_COLORS[categories.length % CATEGORY_COLORS.length]
                const order = Math.max(0, ...categories.map((c) => c.sort_order)) + 1
                return run(() => createCategory(name, color, order))
              }}
            />
          </div>
        </Card>

        {archived.length > 0 && (
          <>
            <SectionTitle>Архів</SectionTitle>
            <Card>
              {archived.map((c) => (
                <div key={c.id} className={rowClass}>
                  <CategoryBadge category={c} size={36} />
                  <span className="flex min-h-11 min-w-0 flex-1 items-center text-[15px] text-muted">{c.name}</span>
                  <Button variant="link" className="text-[13px]" onClick={() => run(() => updateCategory(c.id, { archived: false }))}>Повернути</Button>
                </div>
              ))}
            </Card>
          </>
        )}

        {styling && (
          <CategoryStyleSheet
            category={styling}
            onClose={() => setStyling(null)}
            onSave={async (patch) => { await updateCategory(styling.id, patch); onChanged() }}
          />
        )}

        <SectionTitle>Резервна копія</SectionTitle>
        <BackupSection onImported={onImported} />

        <SectionTitle>Apple Pay</SectionTitle>
        <ApplePaySection userId={session.user.id} />
      </PageBody>
    </>
  )
}

/** Category badge that opens the icon and colour popup. */
function StyleButton({ category, onClick }: { category: Category; onClick: () => void }) {
  return (
    <button type="button" className="press flex-none rounded-[30%]" title="Іконка і колір" aria-label={`Іконка і колір: ${category.name}`} onClick={onClick}>
      <CategoryBadge category={category} size={36} />
    </button>
  )
}

/** One-field form for adding or renaming a category, validated against existing names. */
function CategoryNameForm({ taken, initial = '', placeholder, submitLabel, autoFocus, resetOnSuccess, onSubmit, onCancel }: {
  taken: string[]
  initial?: string
  placeholder?: string
  submitLabel: string
  autoFocus?: boolean
  resetOnSuccess?: boolean
  onSubmit: (name: string) => Promise<boolean | void>
  onCancel?: () => void
}) {
  const schema = useMemo(() => categorySchema(taken), [taken])
  const { control, register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<CategoryForm>({
    resolver: zodResolver(schema),
    mode: 'onChange',
    defaultValues: { name: initial },
  })
  const empty = !useWatch({ control, name: 'name' }).trim()
  const submit = handleSubmit(async ({ name }) => {
    const ok = await onSubmit(name)
    if (ok !== false && resetOnSuccess) reset({ name: '' })
  })

  return (
    <form className="flex min-w-0 flex-1 items-start gap-2" onSubmit={submit} noValidate onKeyDown={(e) => { if (e.key === 'Escape' && onCancel) onCancel() }}>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <Input
          placeholder={placeholder}
          autoFocus={autoFocus}
          maxLength={40}
          aria-label={placeholder ?? 'Назва категорії'}
          aria-invalid={errors.name && !empty ? true : undefined}
          {...register('name')}
        />
        {!empty && <FieldError message={errors.name?.message} />}
      </div>
      {onCancel && <Button variant="link" className="text-[13px]" onClick={onCancel}>Скасувати</Button>}
      <Button type="submit" disabled={empty || isSubmitting}>{submitLabel}</Button>
    </form>
  )
}
