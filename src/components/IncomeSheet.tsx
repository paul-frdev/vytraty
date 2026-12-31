import { zodResolver } from '@hookform/resolvers/zod'
import { useForm, useWatch } from 'react-hook-form'
import { deleteIncome, deleteRegularIncome, insertIncome, insertRegularIncome, updateIncome, updateRegularIncome } from '../lib/api'
import { confirmDialog } from '../lib/confirm'
import { today } from '../lib/dates'
import { INCOME_SOURCES, incomeSource, recordedAtOnce } from '../lib/income'
import { kopToInput, parseAmount } from '../lib/money'
import { useSheetDismiss } from '../lib/motion'
import { isNetworkError } from '../lib/offline'
import { incomeSchema, type IncomeForm } from '../lib/schemas'
import { plural } from '../lib/stats'
import type { Income, RegularIncome } from '../lib/types'
import { CategoryBadge } from './CategoryBadge'
import { Icon } from './Icon'
import { Keypad } from './Keypad'
import { cn } from './styles'
import { Button, ErrorText, FieldError, Input, Sheet, SheetHead } from './ui'

/** New income, a recorded entry (`entry`), or an income that repeats monthly (`regular`). */
export function IncomeSheet({ entry, regular, onClose, onSaved }: {
  entry?: Income
  regular?: RegularIncome
  onClose: () => void
  onSaved: (kop?: number) => void // the saved amount; nothing after a delete
}) {
  const item = entry ?? regular
  const { closing, dismiss } = useSheetDismiss()
  const close = () => dismiss(onClose)
  const { control, register, handleSubmit, setValue, getValues, setError, formState: { errors, isValid, isSubmitting } } = useForm<IncomeForm>({
    resolver: zodResolver(incomeSchema),
    mode: 'onChange',
    defaultValues: {
      amount: item ? kopToInput(item.amount_kop) : '',
      source: item?.source ?? INCOME_SOURCES[0].name,
      date: entry?.received_on ?? regular?.next_due ?? today(),
      monthly: !!regular,
      comment: item?.comment ?? '',
    },
  })
  const [amount, source, date, monthly] = useWatch({ control, name: ['amount', 'source', 'date', 'monthly'] })
  const set = (name: keyof IncomeForm, value: string | boolean) => setValue(name, value as never, { shouldValidate: true, shouldDirty: true })
  const sources = INCOME_SOURCES.some((s) => s.name === item?.source) || !item ? INCOME_SOURCES : [...INCOME_SOURCES, incomeSource(item.source)]
  const atOnce = monthly && date && date !== regular?.next_due ? recordedAtOnce(date) : 0

  async function act(fn: () => Promise<void>, kop?: number) {
    try {
      await fn()
      dismiss(() => onSaved(kop))
    } catch (e) {
      setError('root', { message: isNetworkError(e) ? 'Немає інтернету. Надходження змінюються лише зі зв\'язком.' : (e as Error).message })
    }
  }

  const save = handleSubmit((v) => {
    const kop = parseAmount(v.amount)
    const row = { source: v.source, amount_kop: kop, comment: v.comment.trim() || null }
    const schedule = { start_date: v.date, occurrences: 0, next_due: v.date }
    return act(() => {
      if (entry) return updateIncome(entry.id, { ...row, received_on: v.date })
      if (regular) return updateRegularIncome(regular.id, { ...row, ...(v.date === regular.next_due ? {} : schedule) })
      return v.monthly ? insertRegularIncome({ ...row, ...schedule }) : insertIncome({ ...row, received_on: v.date })
    }, kop)
  })

  async function remove() {
    if (isSubmitting) return
    if (entry && await confirmDialog({ title: 'Видалити це надходження?', ...(entry.regular_id ? { text: 'Наступного місяця воно запишеться знову.' } : {}), confirmLabel: 'Видалити', danger: true })) await act(() => deleteIncome(entry.id))
    if (regular && await confirmDialog({ title: `Більше не повторювати «${regular.source}»?`, text: 'Уже записані надходження залишаться.', confirmLabel: 'Не повторювати', danger: true })) await act(() => deleteRegularIncome(regular.id))
  }

  const title = regular ? 'Щомісячне надходження' : entry ? 'Редагувати' : 'Нове надходження'
  return (
    <Sheet
      as="form"
      closing={closing}
      onClose={close}
      label={entry ? 'Редагувати надходження' : title}
      onSubmit={save}
      footer={<>
        <Keypad value={() => getValues('amount')} onChange={(a) => set('amount', a)} />
        <ErrorText>{errors.root?.message}</ErrorText>
        <Button type="submit" variant="big" disabled={!isValid || isSubmitting}>{isSubmitting ? 'Зберігаю…' : 'Зберегти'}</Button>
      </>}
    >
      <SheetHead title={title} onCancel={close} action={item && <Button variant="danger-icon" aria-label={regular ? 'Не повторювати' : 'Видалити'} onClick={remove}><Icon name="trash" /></Button>} />

      <div className="py-1 text-center text-[44px] font-bold tracking-tight" aria-live="polite">
        {amount || '0'} <span className="text-muted">₴</span>
      </div>
      <FieldError message={amount ? errors.amount?.message : undefined} className="-mt-3 text-center" />

      <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Звідки">
        {sources.map((s) => (
          <button
            key={s.name}
            type="button"
            role="radio"
            aria-checked={source === s.name}
            onClick={() => set('source', s.name)}
            className={cn('press flex min-h-[68px] flex-col items-center justify-center gap-1 rounded-[14px] px-0.5 py-1.5 text-xs font-medium', source === s.name ? 'border-2 border-accent bg-accent-soft' : 'border border-line bg-surface')}
          >
            <CategoryBadge category={s} size={32} />
            <span>{s.name}</span>
          </button>
        ))}
      </div>

      <div className="flex gap-2">
        <label className="flex h-11 flex-none items-center gap-1.5 rounded-xl border border-line-strong px-2.5 text-muted has-aria-invalid:border-danger">
          <Icon name="calendar" size={18} />
          <input
            type="date"
            className="border-0 bg-transparent text-sm text-ink outline-none"
            max={monthly ? undefined : today()}
            aria-label={regular ? 'Наступна дата' : 'Дата'}
            aria-invalid={errors.date ? true : undefined}
            {...register('date', { setValueAs: (v: string) => v || today() })}
          />
        </label>
        <Input placeholder="Коментар" aria-label="Коментар" className="h-11 min-w-0 flex-1" maxLength={200} {...register('comment')} />
      </div>
      <FieldError message={errors.date?.message ?? errors.comment?.message} className="-mt-1" />

      {!item && (
        <button type="button" role="switch" aria-checked={monthly} onClick={() => set('monthly', !monthly)} className="flex min-h-14 flex-none items-center gap-3 rounded-xl border border-line-strong px-3 py-2 text-left">
          <span className="text-accent"><Icon name="repeat" size={20} /></span>
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="text-[15px] font-medium">Повторювати щомісяця</span>
            <span className="text-[13px] text-muted">{monthly ? `Записуватиметься само ${Number(date.slice(8))}-го числа` : 'Для зарплати: далі записуватиметься само'}</span>
          </span>
          <span className={cn('flex h-7 w-12 flex-none rounded-full p-0.5 transition-colors', monthly ? 'justify-end bg-accent' : 'bg-line-strong')} aria-hidden="true"><span className="size-6 rounded-full bg-white shadow-sm" /></span>
        </button>
      )}
      {regular && <p className="m-0 text-[13px] text-muted">Дата вище: коли воно запишеться наступного разу. Далі щомісяця того самого числа.</p>}
      {(atOnce > 1 || (regular && atOnce > 0)) && (
        <p className="m-0 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-[13px] text-amber-900">
          Дата вже настала, тому одразу запишеться {atOnce} {plural(atOnce, 'надходження', 'надходження', 'надходжень')}.
        </p>
      )}
    </Sheet>
  )
}
