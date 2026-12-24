import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { addExpense, deleteExpense, updateExpense } from '../lib/offline'
import { monthEnd, monthStart, today } from '../lib/dates'
import { kopToInput, parseAmount } from '../lib/money'
import { useSheetDismiss } from '../lib/motion'
import { expenseSchema, type ExpenseForm } from '../lib/schemas'
import type { Category, Expense, ExpenseInput } from '../lib/types'
import { CategoryBadge } from './CategoryBadge'
import { withIcon } from '../lib/categoryIcons'
import { ExpenseIconSheet } from './ExpenseIconSheet'
import { Icon } from './Icon'
import { Button, Chip, ErrorText, FieldError, Input, Sheet, SheetHead, Skeleton } from './ui'
import { cn } from './styles'

interface Props {
  categories: Category[]
  expense?: Expense // set when editing
  lastCategoryId?: string | null
  onClose: () => void
  onSaved: (saved: ExpenseInput) => void
  onDeleted: (expense: Expense) => void // the page offers «Повернути»
}

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', ',', '0', 'del']

/** Applies one keypad press to the amount text. */
function nextAmount(a: string, k: string) {
  if (k === 'del') return a.slice(0, -1)
  if (k === ',') return a.includes(',') ? a : (a || '0') + ','
  const [, frac] = a.split(',')
  if (frac !== undefined && frac.length >= 2) return a
  if (a.replace(',', '').length >= 9) return a
  return a === '0' ? k : a + k
}

const dateBox = 'flex h-11 items-center gap-1.5 rounded-xl border border-line-strong px-2.5 text-muted has-aria-invalid:border-danger'
const dateInput = 'border-0 bg-transparent text-sm text-ink outline-none'

export function ExpenseSheet({ categories, expense, lastCategoryId, onClose, onSaved, onDeleted }: Props) {
  const active = categories.filter((c) => !c.archived || c.id === expense?.category_id)
  const { closing, dismiss } = useSheetDismiss()
  const close = () => dismiss(onClose)
  const [icon, setIcon] = useState<string | null>(expense?.icon ?? null)
  const [pickingIcon, setPickingIcon] = useState(false)

  const { control, register, handleSubmit, setValue, getValues, setError, formState: { errors, isValid, isSubmitting } } = useForm<ExpenseForm>({
    resolver: zodResolver(expenseSchema),
    mode: 'onChange',
    defaultValues: {
      amount: expense ? kopToInput(expense.amount_kop) : '',
      categoryId: expense?.category_id ?? lastCategoryId ?? null,
      date: expense?.spent_on ?? today(),
      periodEnd: expense?.period_end ?? null,
      comment: expense?.comment ?? '',
    },
  })
  const [amount, date, periodEnd, pickedCategory] = useWatch({ control, name: ['amount', 'date', 'periodEnd', 'categoryId'] })
  // Categories may still be loading when the sheet opens: fall back to the first one once they arrive.
  const categoryId = pickedCategory ?? active[0]?.id ?? null
  const hasPeriod = periodEnd !== null

  const set = (name: keyof ExpenseForm, value: string | null) => setValue(name, value as never, { shouldValidate: true, shouldDirty: true })

  // Physical keyboard support on desktop, only while the sheet is open.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.target instanceof HTMLInputElement) return
      if (document.querySelectorAll('dialog[open]').length > 1) return // another popup is on top
      const press = (k: string) => setValue('amount', nextAmount(getValues('amount'), k), { shouldValidate: true, shouldDirty: true })
      if (/^[0-9]$/.test(e.key)) press(e.key)
      else if (e.key === ',' || e.key === '.') press(',')
      else if (e.key === 'Backspace') press('del')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [setValue, getValues])

  // Turning the period on proposes the whole month of the chosen date (e.g. rent), editable after.
  function togglePeriod() {
    if (hasPeriod) { set('periodEnd', null); return }
    set('date', monthStart(date))
    set('periodEnd', monthEnd(date))
  }

  async function save(v: ExpenseForm) {
    const input = { amount_kop: parseAmount(v.amount), category_id: v.categoryId ?? active[0]?.id ?? null, spent_on: v.date, period_end: v.periodEnd, comment: v.comment.trim() || null,
      // Only sent when chosen or cleared, so saving works before migration 0009.
      ...(icon !== null || expense?.icon ? { icon } : {}) }
    try {
      if (expense) await updateExpense(expense, input)
      else await addExpense(input)
      dismiss(() => onSaved(input))
    } catch (e) {
      setError('root', { message: (e as Error).message })
    }
  }

  async function remove() {
    if (!expense || isSubmitting) return
    try {
      await deleteExpense(expense)
      dismiss(() => onDeleted(expense))
    } catch (e) {
      setError('root', { message: (e as Error).message })
    }
  }

  return (
    <Sheet as="form" closing={closing} onClose={close} label={expense ? 'Редагувати витрату' : 'Нова витрата'} onSubmit={handleSubmit(save)}>
      <SheetHead
        title={expense ? 'Редагувати' : 'Нова витрата'}
        onCancel={close}
        action={expense && <Button variant="danger-icon" aria-label="Видалити" onClick={remove}><Icon name="trash" /></Button>}
      />

      <div className="py-1 text-center text-[44px] font-bold tracking-tight" aria-live="polite">
        {amount || '0'} <span className="text-muted">₴</span>
      </div>
      <FieldError message={amount ? errors.amount?.message : undefined} className="-mt-3 text-center" />

      <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label="Категорія">
        {active.length === 0 && Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-[68px] rounded-[14px]" />)}
        {active.map((c) => {
          const on = c.id === categoryId
          return (
            <button
              key={c.id}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => set('categoryId', c.id)}
              className={cn(
                'press flex min-h-[68px] flex-col items-center justify-center gap-1 rounded-[14px] px-0.5 py-1.5 text-xs font-medium [overflow-wrap:anywhere]',
                on ? 'border-2 border-accent bg-accent-soft' : 'border border-line bg-surface',
              )}
            >
              <CategoryBadge category={c} size={32} />
              <span>{c.name}</span>
            </button>
          )
        })}
      </div>

      <div className="flex flex-wrap gap-2">
        <label className={dateBox}>
          <Icon name="calendar" size={18} />
          <input
            type="date"
            className={dateInput}
            max={hasPeriod ? undefined : today()}
            aria-label={hasPeriod ? 'Початок періоду' : 'Дата'}
            aria-invalid={errors.date ? true : undefined}
            {...register('date', { deps: ['periodEnd'], setValueAs: (v: string) => v || today() })}
          />
        </label>
        {hasPeriod && (
          <label className={dateBox}>
            <span>до</span>
            <input
              type="date"
              className={dateInput}
              min={date}
              aria-label="Кінець періоду"
              aria-invalid={errors.periodEnd ? true : undefined}
              {...register('periodEnd', { setValueAs: (v: string | null) => (v === null ? null : v || monthEnd(getValues('date'))) })}
            />
          </label>
        )}
        <Chip on={hasPeriod} onClick={togglePeriod} className="h-11 rounded-xl" title="Витрата за період, наприклад оренда за місяць">Період</Chip>
      </div>
      <FieldError message={errors.date?.message ?? errors.periodEnd?.message} className="-mt-2" />

      <div className="flex flex-col gap-1">
        <div className="flex gap-2">
          <button type="button" className="press flex-none rounded-[30%]" title="Іконка витрати" aria-label={icon ? `Іконка витрати: ${icon}` : 'Вибрати іконку витрати'} onClick={() => setPickingIcon(true)}>
            <CategoryBadge category={withIcon(active.find((c) => c.id === categoryId), icon)} size={44} />
          </button>
          <Input placeholder="Коментар (необов'язково)" aria-label="Коментар" aria-invalid={errors.comment ? true : undefined} maxLength={200} {...register('comment')} />
        </div>
        <FieldError message={errors.comment?.message} />
      </div>

      <div className="grid grid-cols-3 gap-2">
        {KEYS.map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => setValue('amount', nextAmount(getValues('amount'), k), { shouldValidate: true, shouldDirty: true })}
            aria-label={k === 'del' ? 'Стерти' : k}
            className="press flex h-[52px] items-center justify-center rounded-xl bg-surface-2 text-[22px] font-medium active:bg-line-strong"
          >
            {k === 'del' ? <Icon name="backspace" /> : k}
          </button>
        ))}
      </div>

      {expense?.pendingError && !errors.root && <ErrorText>Сервер не прийняв цю зміну: {expense.pendingError}. Виправте й збережіть ще раз або видаліть.</ErrorText>}
      <ErrorText>{errors.root?.message}</ErrorText>
      <Button type="submit" variant="big" disabled={!isValid || isSubmitting}>
        {isSubmitting ? 'Зберігаю…' : 'Зберегти'}
      </Button>
      {pickingIcon && (
        <ExpenseIconSheet category={active.find((c) => c.id === categoryId)} value={icon} onPick={setIcon} onClose={() => setPickingIcon(false)} />
      )}
    </Sheet>
  )
}
