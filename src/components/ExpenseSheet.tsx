import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { addExpense, deleteExpense, newRow, updateExpense } from '../lib/offline'
import { confirmDialog } from '../lib/confirm'
import { monthEnd, monthStart, today } from '../lib/dates'
import { formatKop, kopToInput, parseAmount } from '../lib/money'
import { useSheetDismiss } from '../lib/motion'
import { guessCategory } from '../lib/phrase'
import { expenseSchema, type ExpenseForm } from '../lib/schemas'
import { mainPart, MAX_SPLITS } from '../lib/splits'
import type { Category, Expense, ExpenseInput, Split } from '../lib/types'
import { otherCategory } from '../lib/unsorted'
import { useKnownNames } from '../lib/useKnownNames'
import { CategoryBadge } from './CategoryBadge'
import { withIcon } from '../lib/categoryIcons'
import { CategoryGrid } from './CategoryGrid'
import { ExpenseIconSheet } from './ExpenseIconSheet'
import { Icon } from './Icon'
import { Keypad } from './Keypad'
import { SplitSheet } from './SplitSheet'
import { Button, Chip, ErrorText, FieldError, Input, Sheet, SheetHead } from './ui'

interface Props {
  categories: Category[]
  expense?: Expense // set when editing
  draft?: Pick<Expense, 'amount_kop' | 'category_id' | 'comment'> // a new expense filled in beforehand
  lastCategoryId?: string | null
  onClose: () => void
  onSaved: (saved: ExpenseInput, added?: Expense) => void // `added`: the new expense, for «Скасувати»
  onDeleted: (expense: Expense) => void // the page offers «Повернути»
}

const dateBox = 'flex h-11 items-center gap-1.5 rounded-xl border border-line-strong px-2.5 text-muted has-aria-invalid:border-danger'
const dateInput = 'border-0 bg-transparent text-sm text-ink outline-none'

export function ExpenseSheet({ categories, expense, draft, lastCategoryId, onClose, onSaved, onDeleted }: Props) {
  const active = categories.filter((c) => !c.archived || c.id === (expense ?? draft)?.category_id || expense?.splits?.some((p) => p.category_id === c.id))
  const { closing, dismiss } = useSheetDismiss()
  const close = () => dismiss(onClose)
  const [icon, setIcon] = useState<string | null>(expense?.icon ?? null)
  const [pickingIcon, setPickingIcon] = useState(false)
  const [initialSplits] = useState<Split[]>(expense?.splits ?? [])
  const [splits, setSplits] = useState(initialSplits)
  const [splitting, setSplitting] = useState<{ part?: Split } | null>(null)

  const { control, register, handleSubmit, setValue, getValues, setError, formState: { errors, isDirty, isValid, isSubmitting } } = useForm<ExpenseForm>({
    resolver: zodResolver(expenseSchema),
    mode: 'onChange',
    defaultValues: {
      amount: expense || draft ? kopToInput((expense ?? draft)!.amount_kop) : '',
      categoryId: (expense ?? draft)?.category_id ?? null,
      date: expense?.spent_on ?? today(),
      periodEnd: expense?.period_end ?? null,
      comment: (expense ?? draft)?.comment ?? '',
    },
  })
  const [amount, date, periodEnd, pickedCategory, comment] = useWatch({ control, name: ['amount', 'date', 'periodEnd', 'categoryId', 'comment'] })
  // Until a category is tapped, a new expense takes the one its comment points to, like an expense said by voice, or else the last used one.
  const isNew = !expense && !draft
  const known = useKnownNames(otherCategory(categories)?.id, isNew)
  const guessed = isNew && known && comment.trim() ? guessCategory(comment, known, categories) : null
  // Categories may still be loading when the sheet opens: fall back to the first one once they arrive.
  const categoryId = pickedCategory ?? guessed ?? active.find((c) => c.id === lastCategoryId)?.id ?? active[0]?.id ?? null
  const hasPeriod = periodEnd !== null
  const nameOf = (id: string | null) => active.find((c) => c.id === id)?.name ?? 'Без категорії'

  const total = parseAmount(amount)
  // A part in the receipt's own category is no longer a part; it is kept aside in case the category was tapped by mistake.
  const parts = splits.filter((p) => p.category_id !== categoryId)
  const left = mainPart({ amount_kop: total, splits: parts })
  const splitsFit = parts.length === 0 || left > 0

  const set = (name: keyof ExpenseForm, value: string | null) => setValue(name, value as never, { shouldValidate: true, shouldDirty: true })

  // Turning the period on proposes the whole month of the chosen date (e.g. rent), editable after.
  function togglePeriod() {
    if (hasPeriod) { set('periodEnd', null); return }
    set('date', monthStart(date))
    set('periodEnd', monthEnd(date))
  }

  async function save(v: ExpenseForm) {
    if (!splitsFit) return
    const input = { amount_kop: parseAmount(v.amount), category_id: categoryId, spent_on: v.date, period_end: v.periodEnd, comment: v.comment.trim() || null,
      // Only sent when chosen or cleared, so saving works before migration 0009.
      ...(icon !== null || expense?.icon ? { icon } : {}),
      // Likewise, migration 0011.
      ...(parts.length || expense?.splits?.length ? { splits: parts.length ? parts : null } : {}) }
    try {
      const added = expense ? undefined : newRow(input)
      if (expense) await updateExpense(expense, input)
      else await addExpense(input, added)
      dismiss(() => onSaved(input, added))
    } catch (e) {
      setError('root', { message: (e as Error).message })
    }
  }

  /** A tap beside the form or Escape is easily an accident, so what was typed is not thrown away without asking. */
  async function closeAsking() {
    const changed = isDirty || icon !== (expense?.icon ?? null) || splits !== initialSplits
    if (changed && !closing && !isSubmitting && !await confirmDialog({ title: 'Закрити без збереження?', text: 'Введене зникне.', confirmLabel: 'Закрити', cancelLabel: 'Продовжити', danger: true })) return
    close()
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
    <Sheet
      as="form"
      closing={closing}
      onClose={() => void closeAsking()}
      label={expense ? 'Редагувати витрату' : 'Нова витрата'}
      onSubmit={handleSubmit(save)}
      footer={<>
        <Keypad value={() => getValues('amount')} onChange={(a) => set('amount', a)} />

        {expense?.pendingError && !errors.root && <ErrorText>Сервер не прийняв цю зміну: {expense.pendingError}. Виправте й збережіть ще раз або видаліть.</ErrorText>}
        <ErrorText>{errors.root?.message}</ErrorText>
        <Button type="submit" variant="big" disabled={!isValid || !splitsFit || isSubmitting}>
          {isSubmitting ? 'Зберігаю…' : 'Зберегти'}
        </Button>
      </>}
    >
      <SheetHead
        title={expense ? 'Редагувати' : 'Нова витрата'}
        onCancel={close}
        action={expense && <Button variant="danger-icon" aria-label="Видалити" onClick={remove}><Icon name="trash" /></Button>}
      />

      <div className="py-1 text-center text-[44px] font-bold tracking-tight" aria-live="polite">
        {amount || '0'} <span className="text-muted">₴</span>
      </div>
      <FieldError message={amount ? errors.amount?.message : undefined} className="-mt-3 text-center" />

      <CategoryGrid categories={active} value={categoryId} onChange={(id) => set('categoryId', id)} />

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
        <Chip on={hasPeriod} onClick={togglePeriod} className="h-11 rounded-xl px-2.5" title="Витрата за період, наприклад оренда за місяць">Період</Chip>
        {parts.length === 0 && (
          <Chip disabled={total <= 1} onClick={() => setSplitting({})} className="h-11 rounded-xl px-2.5 disabled:opacity-50" title="Віднести частину чека до іншої категорії">Поділити</Chip>
        )}
      </div>
      <FieldError message={errors.date?.message ?? errors.periodEnd?.message} className="-mt-2" />

      {parts.length > 0 && (
        <section aria-label="Поділ чека" className="flex-none overflow-hidden rounded-xl border border-line-strong text-[15px]">
          <div className="flex min-h-11 items-center gap-2.5 px-3">
            <CategoryBadge category={active.find((c) => c.id === categoryId)} size={24} />
            <span className="min-w-0 flex-1 truncate">{nameOf(categoryId)}</span>
            <span className={left > 0 ? 'font-semibold whitespace-nowrap' : 'whitespace-nowrap text-danger'}>{left > 0 ? formatKop(left) : 'нічого не лишилося'}</span>
            <span className="w-4" />
          </div>
          {parts.map((p) => (
            <button key={p.category_id} type="button" onClick={() => setSplitting({ part: p })} aria-label={`Змінити частину: ${nameOf(p.category_id)}, ${formatKop(p.amount_kop)}`} className="flex min-h-11 w-full items-center gap-2.5 border-t border-line px-3 text-left transition-colors active:bg-surface-2">
              <CategoryBadge category={active.find((c) => c.id === p.category_id)} size={24} />
              <span className="min-w-0 flex-1 truncate">{nameOf(p.category_id)}</span>
              <span className="font-semibold whitespace-nowrap">{formatKop(p.amount_kop)}</span>
              <span className="text-muted"><Icon name="right" size={16} /></span>
            </button>
          ))}
          {left > 1 && parts.length < MAX_SPLITS && parts.length + 1 < active.length && (
            <button type="button" onClick={() => setSplitting({})} className="min-h-11 w-full border-t border-line text-sm font-medium text-accent">+ Відділити ще</button>
          )}
        </section>
      )}
      {!splitsFit && total > 0 && <FieldError message={`Частини разом мають бути меншими за суму чека (${formatKop(total)}).`} className="-mt-2" />}

      <div className="flex flex-col gap-1">
        <div className="flex gap-2">
          <button type="button" className="press flex-none rounded-[30%]" title="Іконка витрати" aria-label={icon ? `Іконка витрати: ${icon}` : 'Вибрати іконку витрати'} onClick={() => setPickingIcon(true)}>
            <CategoryBadge category={withIcon(active.find((c) => c.id === categoryId), icon)} size={44} />
          </button>
          <Input placeholder="Коментар (необов'язково)" aria-label="Коментар" aria-invalid={errors.comment ? true : undefined} maxLength={200} {...register('comment')} />
        </div>
        <FieldError message={errors.comment?.message} />
      </div>

      {pickingIcon && (
        <ExpenseIconSheet category={active.find((c) => c.id === categoryId)} value={icon} onPick={setIcon} onClose={() => setPickingIcon(false)} />
      )}
      {splitting && (
        <SplitSheet
          categories={active.filter((c) => c.id !== categoryId && (c.id === splitting.part?.category_id || !parts.some((p) => p.category_id === c.id)))}
          part={splitting.part}
          available={left + (splitting.part?.amount_kop ?? 0)}
          mainName={nameOf(categoryId)}
          onSave={(next) => {
            // From now on the comment no longer moves the main part, which could swallow this one.
            if (categoryId !== pickedCategory) set('categoryId', categoryId)
            setSplits(splitting.part ? parts.map((p) => (p === splitting.part ? next : p)) : [...parts, next])
            setSplitting(null)
          }}
          onRemove={() => { setSplits(parts.filter((p) => p !== splitting.part)); setSplitting(null) }}
          onClose={() => setSplitting(null)}
        />
      )}
    </Sheet>
  )
}
