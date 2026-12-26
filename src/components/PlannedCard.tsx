import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { deletePlanned, insertPlanned, updatePlanned } from '../lib/api'
import { confirmDialog } from '../lib/confirm'
import { dateTitle, monthEnd, today } from '../lib/dates'
import { formatKop, kopToInput } from '../lib/money'
import { useSheetDismiss } from '../lib/motion'
import { isNetworkError } from '../lib/offline'
import { budgetKop, plannedSchema, type PlannedForm } from '../lib/schemas'
import type { Category, PlannedExpense } from '../lib/types'
import { CategoryBadge } from './CategoryBadge'
import { ExpenseSheet } from './ExpenseSheet'
import { Icon } from './Icon'
import { Button, Card, ErrorText, Field, Input, Select, Sheet, SheetHead, Skeleton } from './ui'

interface Props {
  categories: Category[]
  planned: PlannedExpense[] | null // null while loading
  onChanged: () => void // reload the plans
  onRecorded: () => void // an expense was added
}

/** «Заплановані витрати» on «Бюджет»: one-off purchases whose money is set aside from «Можна на день». */
export function PlannedCard({ categories, planned, onChanged, onRecorded }: Props) {
  const [sheet, setSheet] = useState<{ item?: PlannedExpense } | null>(null)
  const [recording, setRecording] = useState<PlannedExpense | null>(null)
  const [error, setError] = useState('')
  const byId = new Map(categories.map((c) => [c.id, c]))

  async function recorded(item: PlannedExpense) {
    setRecording(null)
    onRecorded()
    try {
      await deletePlanned(item.id)
      setError('')
    } catch (e) {
      setError(`Витрату записано, але «${item.title}» лишилося в планах: ${isNetworkError(e) ? 'немає інтернету' : (e as Error).message}. Видаліть план пізніше.`)
    }
    onChanged()
  }

  return (
    <Card as="section">
      <h2 className="m-0 px-4 pt-3.5 pb-1 text-[15px] font-semibold">Заплановані витрати</h2>
      <ErrorText className="px-4 pb-2">{error}</ErrorText>
      {planned === null && [0, 1].map((i) => (
        <div key={i} className="flex items-center gap-3 border-b border-line px-4 py-3">
          <Skeleton className="size-9 rounded-[30%]" />
          <span className="flex flex-1 flex-col gap-1.5"><Skeleton className="h-4 w-28" /><Skeleton className="h-3 w-20" /></span>
          <Skeleton className="h-4 w-16" />
        </div>
      ))}
      {planned?.length === 0 && <p className="m-0 px-4 pt-1 pb-3 text-[13px] text-muted">Подарунки, квитки, техніка: сума одразу відкладеться з «Можна на день».</p>}
      {planned?.map((p) => (
        <button key={p.id} type="button" onClick={() => setSheet({ item: p })} className="flex w-full items-center gap-3 border-b border-line px-4 py-3 text-left transition-colors active:bg-surface-2">
          <CategoryBadge category={byId.get(p.category_id ?? '')} size={36} />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="truncate text-[15px] font-medium">{p.title}</span>
            {p.due_date < today()
              ? <span className="text-[13px] text-amber-700 dark:text-amber-400">було до {dateTitle(p.due_date)}</span>
              : <span className="text-[13px] text-muted">до {dateTitle(p.due_date)}</span>}
          </span>
          <span className="text-[15px] font-semibold whitespace-nowrap">{formatKop(p.amount_kop)}</span>
        </button>
      ))}
      <button type="button" onClick={() => setSheet({})} className="min-h-12 w-full text-sm font-semibold text-accent">+ Запланувати витрату</button>

      {sheet && (
        <PlannedSheet
          categories={categories}
          item={sheet.item}
          onClose={() => setSheet(null)}
          onSaved={() => { setSheet(null); setError(''); onChanged() }}
          onRecord={(item) => { setSheet(null); setRecording(item) }}
        />
      )}
      {recording && (
        <ExpenseSheet
          categories={categories}
          draft={{ amount_kop: recording.amount_kop, category_id: recording.category_id, comment: recording.title }}
          onClose={() => setRecording(null)}
          onSaved={() => void recorded(recording)}
          onDeleted={() => {}}
        />
      )}
    </Card>
  )
}

function PlannedSheet({ categories, item, onClose, onSaved, onRecord }: {
  categories: Category[]
  item?: PlannedExpense
  onClose: () => void
  onSaved: () => void
  onRecord: (item: PlannedExpense) => void
}) {
  const choices = categories.filter((c) => !c.archived || c.id === item?.category_id)
  const { closing, dismiss } = useSheetDismiss()
  const close = () => dismiss(onClose)
  // A plan may keep its passed date while something else is corrected, but a new date is never in the past.
  const [minDate] = useState(() => (item && item.due_date < today() ? item.due_date : today()))
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm<PlannedForm>({
    resolver: zodResolver(plannedSchema(minDate)),
    mode: 'onTouched',
    defaultValues: {
      title: item?.title ?? '',
      amount: item ? kopToInput(item.amount_kop) : '',
      categoryId: item?.category_id ?? choices.find((c) => c.name === 'Інше')?.id ?? choices[0]?.id ?? null,
      date: item?.due_date ?? monthEnd(today()),
    },
  })

  async function act(fn: () => Promise<void>) {
    try {
      await fn()
      dismiss(onSaved)
    } catch (e) {
      setError('root', { message: isNetworkError(e) ? 'Немає інтернету. Плани змінюються лише зі зв\'язком.' : (e as Error).message })
    }
  }

  const save = handleSubmit((v) => act(() => {
    const row = { title: v.title.trim(), amount_kop: budgetKop(v.amount), category_id: v.categoryId || null, due_date: v.date }
    return item ? updatePlanned(item.id, row) : insertPlanned(row)
  }))

  async function remove() {
    if (!item || isSubmitting) return
    if (await confirmDialog({ title: `Прибрати «${item.title}» з планів?`, text: 'Уже записані витрати залишаться.', confirmLabel: 'Прибрати', danger: true })) await act(() => deletePlanned(item.id))
  }

  return (
    <Sheet as="form" closing={closing} onClose={close} label={item ? 'Запланована витрата' : 'Нова запланована витрата'} onSubmit={save}>
      <SheetHead
        title={item ? 'Запланована витрата' : 'Запланувати'}
        onCancel={close}
        action={item && <Button variant="danger-icon" aria-label="Прибрати з планів" onClick={remove}><Icon name="trash" /></Button>}
      />
      <Field label="Назва" error={errors.title?.message}>
        <Input placeholder="Подарунки, квитки…" maxLength={80} aria-invalid={errors.title ? true : undefined} {...register('title')} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Сума, ₴" error={errors.amount?.message}>
          <Input inputMode="decimal" placeholder="0" aria-invalid={errors.amount ? true : undefined} {...register('amount')} />
        </Field>
        <Field label="Купити до" error={errors.date?.message}>
          <Input type="date" min={minDate} aria-invalid={errors.date ? true : undefined} {...register('date')} />
        </Field>
      </div>
      <Field label="Категорія">
        <Select {...register('categoryId', { setValueAs: (v: string) => v || null })}>
          {choices.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </Select>
      </Field>
      <ErrorText>{errors.root?.message}</ErrorText>
      <Button type="submit" variant="big" disabled={isSubmitting}>{isSubmitting ? 'Зберігаю…' : 'Зберегти'}</Button>
      {item && (
        <>
          <Button variant="secondary" disabled={isSubmitting} onClick={() => dismiss(() => onRecord(item))}>Куплено, записати витрату</Button>
          <p className="m-0 text-center text-[13px] text-muted">Якщо покупку вже записав Apple Pay, просто приберіть план.</p>
        </>
      )}
    </Sheet>
  )
}
