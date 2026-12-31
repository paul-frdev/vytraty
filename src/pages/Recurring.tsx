import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { CategoryBadge } from '../components/CategoryBadge'
import { Icon } from '../components/Icon'
import { Button, Card, ErrorText, Field, Input, Loading, PageBody, PageHeader, PageTitle, SectionTitle, Select, Sheet, SheetHead, Skeleton } from '../components/ui'
import { cn, rowClass } from '../components/styles'
import { deleteRecurring, insertRecurring, postDueRecurring, sendTestPush, updateRecurring } from '../lib/api'
import { errorText } from '../lib/offline'
import { today } from '../lib/dates'
import { formatKop } from '../lib/money'
import { useSheetDismiss } from '../lib/motion'
import { disablePush, enablePush, pushState, type PushState } from '../lib/push'
import { chargesUntil, dueLabel, FREQUENCIES, frequencyLabel, monthlyKop, resumePatch } from '../lib/recurring'
import { budgetKop, recurringSchema, type RecurringForm } from '../lib/schemas'
import type { Category, RecurringPayment } from '../lib/types'
import { confirmDialog } from '../lib/confirm'

interface Props {
  categories: Category[]
  catsLoading: boolean
  recurring: RecurringPayment[] | null // null while loading
  onBack: () => void
  onChanged: () => void // reload the list
  onPosted: () => void // expenses were added
}

const REMIND_OPTIONS: { id: RecurringForm['remind']; label: string }[] = [
  { id: 'none', label: 'Не нагадувати' },
  { id: '0', label: 'У день списання' },
  { id: '1', label: 'За 1 день' },
  { id: '2', label: 'За 2 дні' },
  { id: '3', label: 'За 3 дні' },
  { id: '7', label: 'За тиждень' },
]

export function Recurring({ categories, catsLoading, recurring, onBack, onChanged, onPosted }: Props) {
  const [sheet, setSheet] = useState<{ item?: RecurringPayment } | null>(null)
  const byId = new Map(categories.map((c) => [c.id, c]))
  const active = (recurring ?? []).filter((r) => r.active)
  const paused = (recurring ?? []).filter((r) => !r.active)
  const perMonth = active.reduce((s, r) => s + monthlyKop(r), 0)

  function row(r: RecurringPayment) {
    const c = byId.get(r.category_id ?? '')
    return (
      <div key={r.id} className={cn(rowClass, 'p-0')}>
        <button type="button" className="flex min-w-0 flex-1 items-center gap-3 px-3.5 py-3 text-left transition-colors active:bg-surface-2" onClick={() => setSheet({ item: r })}>
          <CategoryBadge category={c} />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className={cn('flex items-center gap-1.5 text-[15px] font-medium', !r.active && 'text-muted')}>
              <span className="truncate">{r.title}</span>
              {r.active && r.remind_days_before !== null && <span className="flex-none text-muted" title="З нагадуванням"><Icon name="bell" size={14} /></span>}
            </span>
            <span className="truncate text-[13px] text-muted">
              {frequencyLabel(r.frequency)} · {r.active ? dueLabel(r.next_due) : 'на паузі'}
            </span>
          </span>
          <span className="text-[15px] font-semibold whitespace-nowrap">{formatKop(r.amount_kop)}</span>
        </button>
      </div>
    )
  }

  return (
    <>
      <PageHeader>
        <div className="flex items-center gap-1">
          <Button variant="icon" aria-label="Назад" onClick={onBack}><Icon name="left" /></Button>
          <PageTitle>Регулярні платежі</PageTitle>
        </div>
      </PageHeader>
      <PageBody gap>
        <p className="m-0 text-[13px] text-muted">Підписки, оренда, комуналка: у день списання платіж сам записується витратою, а перед ним приходить нагадування.</p>

        {recurring === null || catsLoading ? (
          <Card>
            <Loading>
              {[0, 1, 2].map((i) => (
                <div key={i} className={cn(rowClass, 'gap-3 px-3.5 py-3')}>
                  <Skeleton className="size-10 rounded-[30%]" />
                  <span className="flex flex-1 flex-col gap-1.5"><Skeleton className="h-4 w-28" /><Skeleton className="h-3 w-40 max-w-full" /></span>
                  <Skeleton className="h-4 w-16" />
                </div>
              ))}
            </Loading>
          </Card>
        ) : (
          <>
            {active.length > 0 && (
              <div className="flex justify-between px-1 text-[13px] font-medium text-muted"><span>У середньому на місяць</span><span>{formatKop(perMonth)}</span></div>
            )}
            {active.length > 0 && <Card>{active.map(row)}</Card>}
            {active.length === 0 && paused.length === 0 && (
              <p className="px-4 py-6 text-center text-muted">Ще немає регулярних платежів. Додайте першу підписку чи оренду.</p>
            )}
            <Button onClick={() => setSheet({})} className="self-start"><span className="inline-flex items-center gap-1.5"><Icon name="plus" size={18} />Додати платіж</span></Button>
            {paused.length > 0 && (
              <>
                <SectionTitle>На паузі</SectionTitle>
                <Card>{paused.map(row)}</Card>
              </>
            )}
          </>
        )}

        <SectionTitle>Сповіщення</SectionTitle>
        <PushSection />
      </PageBody>

      {sheet && (
        <RecurringSheet
          categories={categories}
          item={sheet.item}
          onClose={() => setSheet(null)}
          onSaved={(posted) => { setSheet(null); onChanged(); if (posted > 0) onPosted() }}
        />
      )}
    </>
  )
}

function RecurringSheet({ categories, item, onClose, onSaved }: {
  categories: Category[]
  item?: RecurringPayment
  onClose: () => void
  onSaved: (posted: number) => void
}) {
  const choices = categories.filter((c) => !c.archived || c.id === item?.category_id)
  const { closing, dismiss } = useSheetDismiss()
  const close = () => dismiss(onClose)
  const fallbackCategory = choices.find((c) => c.name === 'Інше')?.id ?? choices[0]?.id ?? null

  const { control, register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm<RecurringForm>({
    resolver: zodResolver(recurringSchema),
    mode: 'onTouched',
    defaultValues: {
      title: item?.title ?? '',
      amount: item ? (item.amount_kop / 100).toFixed(2).replace('.', ',').replace(/,00$/, '') : '',
      categoryId: item?.category_id ?? fallbackCategory,
      frequency: item?.frequency ?? 'monthly',
      date: item?.next_due ?? today(),
      remind: item ? (item.remind_days_before === null ? 'none' : (String(item.remind_days_before) as RecurringForm['remind'])) : '1',
    },
  })
  const [date, frequency] = useWatch({ control, name: ['date', 'frequency'] })
  const t = today()
  const missed = date && date < t && (!item || date !== item.next_due) ? chargesUntil(date, frequency, t) : 0

  async function save(v: RecurringForm) {
    const base = {
      title: v.title.trim(),
      amount_kop: budgetKop(v.amount),
      category_id: v.categoryId || null,
      frequency: v.frequency,
      remind_days_before: v.remind === 'none' ? null : Number(v.remind),
    }
    try {
      if (item) {
        const reschedule = v.date !== item.next_due || v.frequency !== item.frequency
        const remindChanged = base.remind_days_before !== item.remind_days_before
        await updateRecurring(item.id, {
          ...base,
          ...(reschedule ? { start_date: v.date, occurrences: 0, next_due: v.date } : {}),
          ...(reschedule || remindChanged ? { reminded_for: null } : {}),
        })
      } else {
        await insertRecurring({ ...base, start_date: v.date, occurrences: 0, next_due: v.date, active: true })
      }
      // A date of today or earlier is recorded right away.
      const posted = await postDueRecurring().catch(() => 0)
      dismiss(() => onSaved(posted))
    } catch (e) {
      setError('root', { message: errorText(e) })
    }
  }

  async function togglePause() {
    if (!item || isSubmitting) return
    try {
      await updateRecurring(item.id, item.active ? { active: false } : { ...resumePatch(item), reminded_for: null })
      dismiss(() => onSaved(0))
    } catch (e) {
      setError('root', { message: errorText(e) })
    }
  }

  async function remove() {
    if (!item || isSubmitting) return
    if (!await confirmDialog({ title: `Видалити «${item.title}»?`, text: 'Уже записані витрати залишаться.', confirmLabel: 'Видалити', danger: true })) return
    try {
      await deleteRecurring(item.id)
      dismiss(() => onSaved(0))
    } catch (e) {
      setError('root', { message: errorText(e) })
    }
  }

  return (
    <Sheet as="form" closing={closing} onClose={close} label={item ? 'Редагувати платіж' : 'Новий регулярний платіж'} onSubmit={handleSubmit(save)}>
      <SheetHead
        title={item ? 'Редагувати' : 'Регулярний платіж'}
        onCancel={close}
        action={item && <Button variant="danger-icon" aria-label="Видалити" onClick={remove}><Icon name="trash" /></Button>}
      />
      <Field label="Назва" error={errors.title?.message}>
        <Input placeholder="Netflix, оренда, світло…" maxLength={80} autoFocus={!item} aria-invalid={errors.title ? true : undefined} {...register('title')} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Сума, ₴" error={errors.amount?.message}>
          <Input inputMode="decimal" placeholder="0" aria-invalid={errors.amount ? true : undefined} {...register('amount')} />
        </Field>
        <Field label="Як часто">
          <Select {...register('frequency')}>
            {FREQUENCIES.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
          </Select>
        </Field>
      </div>
      <Field label="Категорія">
        <Select {...register('categoryId', { setValueAs: (v: string) => v || null })}>
          {choices.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </Select>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={item ? 'Наступне списання' : 'Дата списання'} error={errors.date?.message}>
          <Input type="date" aria-invalid={errors.date ? true : undefined} {...register('date')} />
        </Field>
        <Field label="Нагадування">
          <Select {...register('remind')}>
            {REMIND_OPTIONS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
          </Select>
        </Field>
      </div>
      {missed > 0 && (
        <p className="m-0 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-[13px] text-amber-900">
          Дата в минулому: {missed === 1 ? 'одне списання буде записано' : `${missed} ${plural(missed, 'списання', 'списань')} буде записано`} витратою одразу. Якщо вже внесли їх вручну, вкажіть наступну дату.
        </p>
      )}
      <ErrorText>{errors.root?.message}</ErrorText>
      <Button type="submit" variant="big" disabled={isSubmitting}>{isSubmitting ? 'Зберігаю…' : 'Зберегти'}</Button>
      {item && (
        <Button variant="secondary" disabled={isSubmitting} onClick={togglePause}>
          {item.active ? 'Поставити на паузу' : 'Відновити (пропущені списання не записуються)'}
        </Button>
      )}
    </Sheet>
  )
}

const PUSH_TEXT: Record<PushState, string> = {
  unsupported: 'Цей браузер не підтримує сповіщення. Нагадування все одно видно на екрані «Витрати».',
  'ios-install': 'На iPhone сповіщення працюють лише в застосунку з початкового екрана: Safari → «Поділитися» → «На початковий екран», потім відкрийте його звідти.',
  'not-configured': 'Push-сповіщення ще не налаштовано на сервері (ключі VAPID, див. docs/setup.md). Нагадування видно на екрані «Витрати».',
  denied: 'Сповіщення заборонено в налаштуваннях браузера чи телефону. Дозвольте їх для цього сайту й поверніться сюди.',
  off: 'Увімкніть, щоб отримувати нагадування й підсумки тижня та місяця на цей пристрій (приблизно о 8:00 за Києвом).',
  on: 'Нагадування, щопонеділка підсумок тижня, а 1-го числа підсумок місяця приходитимуть на цей пристрій приблизно о 8:00 за Києвом.',
}

function PushSection() {
  const [state, setState] = useState<PushState | null>(null)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const [error, setError] = useState('')

  useEffect(() => { pushState().then(setState, () => setState('unsupported')) }, [])

  async function run(fn: () => Promise<PushState | void>, ok = '') {
    setBusy(true); setError(''); setNote('')
    try {
      const next = await fn()
      if (next) setState(next)
      setNote(ok)
    } catch (e) { setError(errorText(e)) } finally { setBusy(false) }
  }

  return (
    <Card padded>
      {state === null ? <Skeleton className="h-3.5 w-64 max-w-full" /> : <p className="m-0 text-[13px]">{PUSH_TEXT[state]}</p>}
      <ErrorText>{error}</ErrorText>
      {note && <p className="m-0 text-[13px] text-accent">{note}</p>}
      <div className="flex flex-wrap gap-2">
        {state === 'off' && <Button disabled={busy} onClick={() => run(enablePush)}>Увімкнути сповіщення</Button>}
        {state === 'on' && (
          <>
            <Button variant="secondary" disabled={busy} onClick={() => run(sendTestPush, 'Тестове сповіщення надіслано.')}>Надіслати тестове</Button>
            <Button variant="link" disabled={busy} onClick={() => run(disablePush)}>Вимкнути</Button>
          </>
        )}
      </div>
    </Card>
  )
}

/** Ukrainian plural for counts above 1: 2–4 (except 12–14) vs the rest. */
function plural(n: number, few: string, many: string) {
  const d = n % 10, h = n % 100
  return d >= 2 && d <= 4 && (h < 12 || h > 14) ? few : many
}
