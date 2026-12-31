import { useMemo, useState } from 'react'
import { CategoryBadge } from '../components/CategoryBadge'
import { ExpenseDays, ExpenseListSkeleton } from '../components/ExpenseDays'
import { Icon } from '../components/Icon'
import { LoadFailed } from '../components/LoadFailed'
import { MonthDiff } from '../components/MonthDiff'
import { MonthSwitcher } from '../components/MonthSwitcher'
import { cn } from '../components/styles'
import { Button, Card, ErrorText, Loading, PageBody, PageHeader, Skeleton } from '../components/ui'
import { useExpenseEditor } from '../components/useExpenseEditor'
import { byMerchant, merchantKey } from '../lib/merchants'
import { formatKop } from '../lib/money'
import { shiftYM, type YM } from '../lib/month'
import { useCountUp } from '../lib/motion'
import { categoryColor } from '../lib/palette'
import { partsIn } from '../lib/splits'
import { NO_CATEGORY, plural, totalKop } from '../lib/stats'
import type { Category, Expense, RecurringPayment } from '../lib/types'
import { isAuto, otherCategory } from '../lib/unsorted'
import { useMonthExpenses } from '../lib/useMonthExpenses'

const STORES_SHOWN = 5

interface Props { categoryId: string; categories: Category[]; catsLoading: boolean; recurring: RecurringPayment[] | null; ym: YM; onYmChange: (ym: YM) => void; reloadKey: number; onBack: () => void; onSaved: () => void; onRecurringChanged: () => void; onOpenUnsorted: () => void }

/** One category of the month, opened from «Підсумки»: total, stores with their sums, and the expenses. */
export function CategoryDetail({ categoryId, categories, catsLoading, recurring, ym, onYmChange, reloadKey, onBack, onSaved, onRecurringChanged, onOpenUnsorted }: Props) {
  const cur = useMonthExpenses(ym, reloadKey)
  const prev = useMonthExpenses(shiftYM(ym, -1), reloadKey)
  const [store, setStore] = useState<string | null>(null)
  const [allStores, setAllStores] = useState(false)
  const editor = useExpenseEditor({ categories, recurring, onSaved, onRecurringChanged })

  const byId = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories])
  const category = byId.get(categoryId)
  // Split receipts come with only the part that belongs to this category.
  const mine = (all: Expense[]) => partsIn(all, categoryId === NO_CATEGORY ? null : categoryId)

  const expenses = mine(cur.expenses)
  // «Інше» with Apple Pay purchases: their shops can be sorted into other categories.
  const canSort = (categoryId === NO_CATEGORY || categoryId === otherCategory(categories)?.id) && expenses.some((e) => isAuto(e) && (e.whole ?? e).category_id === e.category_id)
  const total = totalKop(expenses)
  const monthTotal = totalKop(cur.expenses)
  const shownTotal = useCountUp(total)
  const stores = byMerchant(expenses)
  // The picked store may be missing in another month or after an edit: then nothing is filtered.
  const picked = stores.find((s) => s.key === store)
  const visible = picked ? expenses.filter((e) => merchantKey(e.comment) === picked.key) : expenses
  const shownStores = allStores ? stores : stores.filter((s, i) => i < STORES_SHOWN || s === picked)

  return (
    <>
      <PageHeader>
        <div className="flex items-center gap-1">
          <Button variant="icon" aria-label="Назад до підсумків" onClick={onBack}><Icon name="left" /></Button>
          {catsLoading ? <Skeleton className="h-6 w-32" /> : (
            <h1 className="m-0 flex min-w-0 items-center gap-2.5 text-[22px] font-bold">
              <CategoryBadge category={category} size={32} />
              <span className="truncate">{category?.name ?? 'Без категорії'}</span>
            </h1>
          )}
        </div>
        <MonthSwitcher ym={ym} onChange={onYmChange} />
      </PageHeader>

      {catsLoading || cur.loading ? <DetailSkeleton /> : (
        <PageBody gap>
          {cur.missing ? <LoadFailed what="цей місяць" error={cur.error} onRetry={cur.retry} /> : <>
          <ErrorText>{cur.error || prev.error || editor.error}</ErrorText>
          <Card as="section" padded>
            <span className="text-[13px] text-muted">
              {expenses.length > 0
                ? `${expenses.length} ${plural(expenses.length, 'витрата', 'витрати', 'витрат')} · ${Math.round((total / monthTotal) * 100)}% від усіх за місяць`
                : 'Цього місяця витрат у цій категорії немає.'}
            </span>
            <span className="text-[32px] font-bold">{formatKop(shownTotal)}</span>
            {prev.loading ? <Skeleton className="h-4 w-64 max-w-full" /> : prev.missing ? <span className="text-[13px] text-muted">Минулий місяць не завантажився, порівняти не вдалося.</span> : <MonthDiff ym={ym} expenses={expenses} prevExpenses={mine(prev.expenses)} />}
          </Card>

          {canSort && (
            <Button variant="secondary" className="w-full" onClick={onOpenUnsorted}>Розібрати за магазинами</Button>
          )}

          {stores.length > 0 && (
            <Card as="section" aria-label="Магазини">
              <h2 className="m-0 px-4 pt-4 pb-2 text-[15px] font-semibold">Магазини</h2>
              {shownStores.map((s) => (
                <button
                  key={s.key}
                  type="button"
                  aria-pressed={s === picked}
                  onClick={() => setStore(s === picked ? null : s.key)}
                  className={cn('flex w-full flex-col gap-1.5 border-t border-line px-4 py-2.5 text-left transition-colors active:bg-surface-2', s === picked && 'bg-accent-soft')}
                >
                  <span className="flex w-full items-baseline gap-2">
                    <span className="min-w-0 truncate text-[15px] font-medium">{s.name}</span>
                    <span className="flex-1 text-[13px] whitespace-nowrap text-muted">{s.count > 1 && `× ${s.count}`}</span>
                    <span className="text-[15px] font-semibold whitespace-nowrap">{formatKop(s.total)}</span>
                  </span>
                  <span className="h-1.5 w-full overflow-hidden rounded-full bg-surface-2" aria-hidden="true">
                    <span className="block h-full origin-left animate-grow-x rounded-full" style={{ width: `${(s.total / stores[0].total) * 100}%`, background: categoryColor(category) }} />
                  </span>
                </button>
              ))}
              {stores.length > STORES_SHOWN && (
                <button type="button" aria-expanded={allStores} onClick={() => setAllStores(!allStores)} className="min-h-11 w-full border-t border-line text-sm font-medium text-accent">
                  {allStores ? 'Згорнути' : `Показати всі (${stores.length})`}
                </button>
              )}
            </Card>
          )}

          {expenses.length > 0 && (
            <section aria-label="Витрати" className="flex flex-col gap-1">
              <div className="flex min-h-9 items-center justify-between gap-2 px-1">
                <h2 className="m-0 min-w-0 truncate text-[15px] font-semibold">{picked ? `Витрати: ${picked.name}` : 'Витрати'}</h2>
                {picked && <button type="button" onClick={() => setStore(null)} className="min-h-9 flex-none text-sm font-medium text-accent">Показати всі</button>}
              </div>
              <ExpenseDays expenses={visible} byId={byId} onOpen={editor.open} inCategory />
            </section>
          )}
          </>}
        </PageBody>
      )}
      {editor.ui}
    </>
  )
}

function DetailSkeleton() {
  return (
    <>
      <Loading className="flex flex-col gap-3 px-4 pt-3">
        <Card padded>
          <Skeleton className="h-3.5 w-48" />
          <Skeleton className="h-9 w-48" />
          <Skeleton className="h-3.5 w-64 max-w-full" />
        </Card>
        <Card>
          <Skeleton className="mx-4 mt-4 mb-3 h-4 w-24" />
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex flex-col gap-2 border-t border-line px-4 py-3">
              <div className="flex justify-between"><Skeleton className="h-4 w-28" /><Skeleton className="h-4 w-20" /></div>
              <Skeleton className="h-1.5 w-full rounded-full" />
            </div>
          ))}
        </Card>
      </Loading>
      <ExpenseListSkeleton />
    </>
  )
}
