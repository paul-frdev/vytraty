import { zodResolver } from '@hookform/resolvers/zod'
import { useMemo, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { BalanceCard } from '../components/BalanceCard'
import { useIncomeEditor } from '../components/useIncomeEditor'
import { CategoryBadge } from '../components/CategoryBadge'
import { Icon } from '../components/Icon'
import { LoadFailed } from '../components/LoadFailed'
import { MonthSwitcher } from '../components/MonthSwitcher'
import { Button, Card, Chip, ErrorText, Field, Input, Loading, PageBody, PageHeader, Select, Sheet, SheetHead, Skeleton } from '../components/ui'
import { cn, overTone, warnTone } from '../components/styles'
import { deleteBudget, saveBudget } from '../lib/api'
import { errorText } from '../lib/offline'
import { currentYM, monthProgress, sameYM, type YM } from '../lib/month'
import { today, weekDaysLeft } from '../lib/dates'
import { incomeIn } from '../lib/income'
import { formatKop, formatWhole, kopToInput } from '../lib/money'
import { useSheetDismiss } from '../lib/motion'
import { budgetKop, budgetSchema, type BudgetForm } from '../lib/schemas'
import { PlannedCard } from '../components/PlannedCard'
import { plannedOnceThisMonth } from '../lib/planned'
import { plannedThisMonth } from '../lib/recurring'
import { budgetSpent, budgetStatus, budgetWarnings, dailyAllowance, plural, totalKop, spentFor as spentIn } from '../lib/stats'
import type { Budget as BudgetRow, Category, Income, PlannedExpense, RecurringPayment, RegularIncome } from '../lib/types'
import { useMonthExpenses, useWeekExpenses, WEEK_FAILED } from '../lib/useMonthExpenses'
import { confirmDialog } from '../lib/confirm'

interface Props { categories: Category[]; budgets: BudgetRow[]; metaLoading: boolean; recurring: RecurringPayment[] | null; planned: PlannedExpense[] | null; ym: YM; onYmChange: (ym: YM) => void; reloadKey: number; onChanged: () => void; onPlannedChanged: () => void; onRecorded: () => void; income: Income[] | null; regularIncome: RegularIncome[] | null; onIncomeChanged: () => void; onOpenIncome: () => void; onOpenMenu: () => void }

type Editing = { budget?: BudgetRow; categoryId: string | null }

const notice = 'flex animate-rise-in items-start gap-2.5 rounded-[14px] border px-3.5 py-3 text-sm [&>svg]:mt-px [&>svg]:flex-none'

export function Budget({ categories, budgets, metaLoading, recurring, planned, ym, onYmChange, reloadKey, onChanged, onPlannedChanged, onRecorded, income, regularIncome, onIncomeChanged, onOpenIncome, onOpenMenu }: Props) {
  const { expenses, loading, missing, error, retry } = useMonthExpenses(ym, reloadKey)
  const incomeEditor = useIncomeEditor(regularIncome ?? [], onIncomeChanged)
  const [editing, setEditing] = useState<Editing | null>(null)
  const byId = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories])
  const { days, passed } = monthProgress(ym)
  const daysLeft = days - passed

  const spentFor = (categoryId: string | null) => spentIn(expenses, categoryId)

  const overall = budgets.find((b) => b.category_id === null)
  const perCat = budgets.filter((b) => b.category_id !== null).sort((a, b) => (byId.get(a.category_id!)?.sort_order ?? 0) - (byId.get(b.category_id!)?.sort_order ?? 0))
  const free = categories.filter((c) => !c.archived && !budgets.some((b) => b.category_id === c.id))

  // Weekly limits are about this week, so another month only says what they are.
  const weekOn = sameYM(ym, currentYM()) && budgets.some((b) => b.period === 'week')
  const weekState = useWeekExpenses(weekOn, reloadKey)
  const week = weekOn && !weekState.loading && !weekState.missing ? weekState.expenses : null

  const warnings = budgetWarnings(budgets, expenses, week)

  return (
    <>
      <PageHeader>
        <MonthSwitcher ym={ym} onChange={onYmChange} onOpenMenu={onOpenMenu}><div className="text-[13px] text-muted">Бюджет</div></MonthSwitcher>
      </PageHeader>
      {metaLoading || (loading && expenses.length === 0) ? <BudgetSkeleton /> : (
      <PageBody gap>
        {missing ? <LoadFailed what="цей місяць" error={error} onRetry={retry} /> : <>
        <ErrorText>{error || (weekOn && (weekState.missing || weekState.error) && WEEK_FAILED) || incomeEditor.error}</ErrorText>

        {warnings.map(({ b, pct }) => {
          const name = b.category_id === null ? 'Загальний бюджет' : byId.get(b.category_id)?.name ?? 'Категорія'
          const over = pct >= 100
          const weekly = b.period === 'week'
          const left = weekly ? weekDaysLeft(today()) : daysLeft
          return (
            <div key={b.id} className={cn(notice, over ? overTone : warnTone)} role="status">
              <Icon name="warning" size={20} />
              <span>
                {name}: {over ? `${weekly ? 'тижневий ліміт' : 'ліміт'} перевищено (${pct}%)` : `використано ${pct}% ${weekly ? 'тижневого ліміту' : 'ліміту'}`}
                {left > 0 ? `, а до кінця ${weekly ? 'тижня' : 'місяця'} ще ${left} ${plural(left, 'день', 'дні', 'днів')}.` : '.'}
              </span>
            </div>
          )
        })}

        {!error && <BalanceCard income={income && totalKop(incomeIn(income, ym))} spent={spentFor(null)} onOpen={onOpenIncome} onAdd={incomeEditor.add} />}

        <Card as="section" padded>
          {overall ? (
            <>
              <BudgetBar title="Загальний ліміт" budget={overall} spent={spentFor(null)} big onEdit={() => setEditing({ budget: overall, categoryId: null })} />
              {(!recurring || !planned) && !error && sameYM(ym, currentYM()) && (
                <div className="mt-1 flex w-full flex-col gap-2 border-t border-line pt-3"><Skeleton className="h-4 w-52" /><Skeleton className="h-3 w-64 max-w-full" /></div>
              )}
              {recurring && planned && !error && sameYM(ym, currentYM()) && (
                <DailyHint limit={overall.monthly_limit_kop} spent={spentFor(null)} regular={plannedThisMonth(recurring, expenses)} once={plannedOnceThisMonth(planned)} daysLeft={daysLeft + 1} />
              )}
            </>
          ) : (
            <div className="flex flex-col items-start gap-2">
              <span className="text-[15px] font-semibold">Загальний ліміт</span>
              <span className="text-[13px] text-muted">Ліміт на всі витрати за місяць. Витрачено {formatKop(spentFor(null))}.</span>
              <Button onClick={() => setEditing({ categoryId: null })}>Встановити ліміт</Button>
            </div>
          )}
        </Card>

        {sameYM(ym, currentYM()) && <PlannedCard categories={categories} planned={planned} onChanged={onPlannedChanged} onRecorded={onRecorded} />}

        <Card as="section">
          <h2 className="m-0 px-4 pt-3.5 pb-1 text-[15px] font-semibold">Ліміти категорій</h2>
          {perCat.length === 0 && <p className="m-0 px-4 pt-1 pb-3 text-[13px] text-muted">Поки немає. Додайте ліміт для категорії, на якій хочете економити.</p>}
          {perCat.map((b) => (
            <div key={b.id} className="border-b border-line px-4">
              <BudgetBar title={byId.get(b.category_id!)?.name ?? 'Категорія'} category={byId.get(b.category_id!)} budget={b} spent={budgetSpent(b, expenses, week)} month={weekOn && !weekState.missing ? undefined : spentFor(b.category_id)} onEdit={() => setEditing({ budget: b, categoryId: b.category_id })} />
            </div>
          ))}
          {free.length > 0 && (
            <label className="relative flex min-h-12 cursor-pointer items-center justify-center text-sm font-semibold text-accent">
              <span>+ Ліміт для категорії</span>
              <select className="absolute inset-0 cursor-pointer opacity-0" value="" onChange={(e) => e.target.value && setEditing({ categoryId: e.target.value })} aria-label="Вибрати категорію для ліміту">
                <option value="">Вибрати…</option>
                {free.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
          )}
        </Card>
        </>}
      </PageBody>
      )}

      {incomeEditor.ui}
      {editing && (
        <BudgetSheet
          title={editing.categoryId === null ? 'Загальний ліміт' : byId.get(editing.categoryId)?.name ?? 'Категорія'}
          editing={editing}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); onChanged() }}
        />
      )}
    </>
  )
}

function BudgetSkeleton() {
  return (
    <Loading className="flex flex-col gap-3 px-4 pt-3">
      <Card padded className="items-stretch">
        <div className="flex justify-between"><Skeleton className="h-4 w-32" /><Skeleton className="h-4 w-10" /></div>
        <Skeleton className="h-3 w-full rounded-full" />
        <div className="flex justify-between"><Skeleton className="h-3 w-40" /><Skeleton className="h-3 w-24" /></div>
      </Card>
      <Card>
        <div className="px-4 pt-3.5 pb-1"><Skeleton className="h-4 w-36" /></div>
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex flex-col gap-2 border-b border-line px-4 py-3 last:border-b-0">
            <div className="flex items-center gap-2.5"><Skeleton className="size-7 rounded-[30%]" /><Skeleton className="h-4 flex-1" /><Skeleton className="h-4 w-9" /></div>
            <Skeleton className="h-2 w-full rounded-full" />
          </div>
        ))}
      </Card>
    </Loading>
  )
}

const levelText = { ok: 'text-muted', warn: 'text-amber-700 dark:text-amber-400', over: 'text-danger' }
const levelFill = { ok: 'bg-accent', warn: 'bg-amber-600', over: 'bg-red-600' }

function BudgetBar({ title, category, budget, spent, month, big, onEdit }: { title: string; category?: Category; budget: BudgetRow; spent: number | null; month?: number; big?: boolean; onEdit: () => void }) {
  // A weekly limit whose week is not known: loading, or another month is shown.
  if (spent === null) {
    return (
      <button type="button" className="flex w-full flex-col gap-2 py-3 text-left" onClick={onEdit} aria-label={`${title}. Змінити ліміт`}>
        <span className="flex items-center gap-2.5 text-sm">
          {category && <CategoryBadge category={category} size={28} />}
          <span className="min-w-0 flex-1 font-semibold">{title}</span>
        </span>
        {month === undefined
          ? <Skeleton className="h-4 w-48" />
          : <span className="flex flex-wrap justify-between gap-2 text-[13px]"><span><b>{formatKop(month)}</b> за місяць</span><span className="text-muted">ліміт {formatKop(budget.monthly_limit_kop)} на тиждень</span></span>}
      </button>
    )
  }
  const { pct, level, left } = budgetStatus(spent, budget)
  return (
    <button type="button" className={cn('flex w-full flex-col gap-2 text-left', big ? 'p-0' : 'py-3')} onClick={onEdit} aria-label={`${title}: ${pct}%. Змінити ліміт`}>
      <span className="flex items-center gap-2.5 text-sm">
        {category && <CategoryBadge category={category} size={28} />}
        <span className={cn('min-w-0 flex-1', big ? 'text-[15px] font-semibold' : 'font-semibold whitespace-nowrap')}>{title}</span>
        <span className={cn('text-[13px] font-semibold', levelText[level])}>{pct}%</span>
      </span>
      <span className={cn('block overflow-hidden bg-surface-2', big ? 'h-3 rounded-md' : 'h-2 rounded')}>
        <span
          className={cn('block h-full origin-left animate-grow-x rounded-[inherit] transition-[width,background-color] duration-400 ease-(--ease-soft)', levelFill[level])}
          style={{ width: `${Math.min(pct, 100)}%` }}
        />
      </span>
      <span className="flex flex-wrap justify-between gap-2 text-[13px]">
        <span><b>{formatKop(spent)}</b> з {formatKop(budget.monthly_limit_kop)}{budget.period === 'week' && ' цього тижня'}</span>
        <span className={left < 0 ? 'text-amber-700 dark:text-amber-400' : 'text-muted'}>{left < 0 ? `понад ліміт ${formatKop(-left)}` : `залишок ${formatKop(left)}`}</span>
      </span>
    </button>
  )
}

/** «Можна 320 ₴ на день»: what is left of the overall limit, spread over the days until the month ends. */
function DailyHint({ limit, spent, regular, once, daysLeft }: { limit: number; spent: number; regular: number; once: number; daysLeft: number }) {
  // Over the limit already: the warning above says it.
  if (spent >= limit) return null
  const { free, perDay } = dailyAllowance(limit, spent, regular + once, daysLeft)
  const what = [regular > 0 && 'регулярні платежі', once > 0 && 'заплановані витрати'].filter(Boolean).join(' і ')
  return (
    <div className="mt-1 flex w-full flex-col gap-0.5 border-t border-line pt-3">
      {free > 0 ? (
        <span className="text-[15px]">
          Можна <b>{formatWhole(perDay)}</b> {daysLeft > 1 ? 'на день до кінця місяця' : 'сьогодні, це останній день місяця'}
        </span>
      ) : (
        <span className="text-[15px] text-amber-700 dark:text-amber-400">
          {free === 0 ? `Увесь залишок піде на ${what}` : <>На {what} не вистачить <span className="whitespace-nowrap">{formatKop(-free)}</span></>}
        </span>
      )}
      <span className="text-[13px] text-muted">
        {daysLeft > 1 && `${daysLeft} ${plural(daysLeft, 'день', 'дні', 'днів')} разом із сьогоднішнім. `}
        {regular > 0 ? `Регулярні платежі до кінця місяця: ${formatKop(regular)}.` : 'Регулярних платежів до кінця місяця немає.'}
        {once > 0 && ` Заплановано: ${formatKop(once)}.`}
      </span>
    </div>
  )
}

function BudgetSheet({ title, editing, onClose, onSaved }: { title: string; editing: Editing; onClose: () => void; onSaved: () => void }) {
  const { closing, dismiss } = useSheetDismiss()
  const close = () => dismiss(onClose)
  const { register, control, setValue, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm<BudgetForm>({
    resolver: zodResolver(budgetSchema),
    mode: 'onTouched',
    defaultValues: {
      amount: editing.budget ? kopToInput(editing.budget.monthly_limit_kop) : '',
      warnAt: editing.budget?.warn_at_percent ?? 80,
      period: editing.budget?.period ?? 'month',
    },
  })
  const period = useWatch({ control, name: 'period' })

  async function act(fn: () => Promise<void>) {
    try { await fn(); dismiss(onSaved) } catch (e) { setError('root', { message: errorText(e) }) }
  }

  const submit = handleSubmit((v) => act(() => saveBudget(editing.budget, editing.categoryId, budgetKop(v.amount), v.warnAt, v.period)))

  return (
    <Sheet as="form" closing={closing} onClose={close} label={`Ліміт: ${title}`} onSubmit={submit}>
      <SheetHead
        title={title}
        onCancel={close}
        action={editing.budget && (
          <Button variant="danger-icon" aria-label="Прибрати ліміт" onClick={async () => { if (await confirmDialog({ title: 'Прибрати цей ліміт?', confirmLabel: 'Прибрати', danger: true })) act(() => deleteBudget(editing.budget!.id)) }}><Icon name="trash" /></Button>
        )}
      />
      {/* The overall limit stays monthly: «Можна на день» is counted from it. */}
      {editing.categoryId !== null && (
        <div className="flex flex-col gap-1.5">
          <div className="flex gap-2" role="group" aria-label="Період ліміту">
            <Chip on={period === 'month'} onClick={() => setValue('period', 'month')}>На місяць</Chip>
            <Chip on={period === 'week'} onClick={() => setValue('period', 'week')}>На тиждень</Chip>
          </div>
          {period === 'week' && <span className="text-[13px] text-muted">З понеділка до неділі, щотижня спочатку.</span>}
        </div>
      )}
      <Field label={period === 'week' ? 'Ліміт на тиждень, ₴' : 'Ліміт на місяць, ₴'} error={errors.amount?.message}>
        <Input className="h-[52px] text-[22px]" inputMode="decimal" autoFocus placeholder={period === 'week' ? 'Наприклад, 1500' : 'Наприклад, 5000'} aria-invalid={errors.amount ? true : undefined} {...register('amount')} />
      </Field>
      <Field label="Попередити, коли витрачено" error={errors.warnAt?.message}>
        <Select {...register('warnAt', { valueAsNumber: true })}>
          {[50, 70, 80, 90, 95].map((p) => <option key={p} value={p}>{p}%</option>)}
        </Select>
      </Field>
      <ErrorText>{errors.root?.message}</ErrorText>
      <Button variant="big" type="submit" disabled={isSubmitting}>{isSubmitting ? 'Зберігаю…' : 'Зберегти'}</Button>
    </Sheet>
  )
}
