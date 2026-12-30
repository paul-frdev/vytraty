import { dayTitle, periodTitle } from '../lib/dates'
import { withIcon } from '../lib/categoryIcons'
import { merchantName } from '../lib/merchants'
import { formatKop } from '../lib/money'
import type { ExpensePart } from '../lib/splits'
import type { Category, Expense } from '../lib/types'
import { CategoryBadge } from './CategoryBadge'
import { Card, Loading, Skeleton } from './ui'

/**
 * Expenses grouped by day (they come sorted, newest first); a tap opens one.
 * Parts of split receipts (`partsIn`) show their own sum and open the whole receipt.
 * With `inCategory` every row is from the same category, so the store name is the title instead.
 */
export function ExpenseDays({ expenses, byId, onOpen, inCategory }: { expenses: ExpensePart[]; byId: Map<string, Category>; onOpen: (e: Expense) => void; inCategory?: boolean }) {
  const days: { date: string; total: number; items: ExpensePart[] }[] = []
  for (const e of expenses) {
    const last = days[days.length - 1]
    if (last && last.date === e.spent_on) { last.items.push(e); last.total += e.amount_kop }
    else days.push({ date: e.spent_on, total: e.amount_kop, items: [e] })
  }

  return days.map((d) => (
    <section key={d.date}>
      <div className="flex justify-between px-1 pt-3 pb-1.5 text-[13px] font-medium text-muted"><span>{dayTitle(d.date)}</span><span>{formatKop(d.total)}</span></div>
      <Card>
        {d.items.map((e) => {
          const c = byId.get(e.category_id ?? '')
          const store = inCategory ? merchantName(e.comment) : null
          const title = inCategory ? store ?? 'Без назви' : c?.name ?? 'Без категорії'
          // The store is already the title, so only the rest of the comment goes below it.
          const note = store ? e.comment?.trim().slice(store.length).replace(/^\s*·\s*/, '') : e.comment
          const details = [e.period_end && `За ${periodTitle(e.spent_on, e.period_end)}`, note].filter(Boolean).join(' · ')
          return (
            <button
              key={e.id}
              type="button"
              onClick={() => onOpen(e.whole ?? e)}
              className="flex w-full items-center gap-3 border-b border-line px-3.5 py-3 text-left transition-colors last:border-b-0 active:bg-surface-2"
            >
              <CategoryBadge category={withIcon(c, e.icon)} />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className={inCategory ? 'truncate text-[15px] font-medium' : 'text-[15px] font-medium'}>{title}</span>
                {e.pendingError
                  ? <span className="text-[13px] text-danger">Не надіслано: {e.pendingError}</span>
                  : e.pending && <span className="text-[13px] text-amber-700">Очікує інтернету</span>}
                {e.recurring_id && <span className="text-[13px] text-accent">Регулярний платіж</span>}
                {e.whole && <span className="text-[13px] text-muted">Частина чека на {formatKop(e.whole.amount_kop)}</span>}
                {!!e.splits?.length && (
                  <span className="truncate text-[13px] text-muted">З них {e.splits.map((p) => `${byId.get(p.category_id)?.name ?? 'Без категорії'} ${formatKop(p.amount_kop)}`).join(', ')}</span>
                )}
                {details && <span className="truncate text-[13px] text-muted">{details}</span>}
              </span>
              <span className="text-[15px] font-semibold whitespace-nowrap">{formatKop(e.amount_kop)}</span>
            </button>
          )
        })}
      </Card>
    </section>
  ))
}

/** Placeholder for the month list: two day groups of expense rows. */
export function ExpenseListSkeleton() {
  return (
    <Loading className="flex flex-col gap-1 px-4 pt-2">
      {[3, 2].map((rows, g) => (
        <section key={g}>
          <div className="flex justify-between px-1 pt-3 pb-1.5"><Skeleton className="my-[3px] h-3.5 w-28" /><Skeleton className="my-[3px] h-3.5 w-16" /></div>
          <Card>
            {Array.from({ length: rows }, (_, i) => (
              <div key={i} className="flex min-h-[67px] items-center gap-3 border-b border-line px-3.5 py-3 last:border-b-0">
                <Skeleton className="size-10 flex-none rounded-[30%]" />
                <span className="flex flex-1 flex-col gap-1.5"><Skeleton className="h-4 w-24" /><Skeleton className="h-3 w-40 max-w-full" /></span>
                <Skeleton className="h-4 w-16" />
              </div>
            ))}
          </Card>
        </section>
      ))}
    </Loading>
  )
}
