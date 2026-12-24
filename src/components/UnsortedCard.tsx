import { withPending } from '../lib/offline'
import { plural } from '../lib/stats'
import type { Expense } from '../lib/types'
import { readKept, unsortedShops } from '../lib/unsorted'
import { Icon } from './Icon'
import { Loading, Skeleton } from './ui'

/** «Розібрати «Інше»» on the main screen. Hidden when every shop has a category or was left there; `expenses` is null while loading. */
export function UnsortedCard({ expenses, otherId, onOpen }: { expenses: Expense[] | null; otherId: string | undefined; onOpen: () => void }) {
  if (expenses === null) {
    return (
      <Loading className="mb-3 flex min-h-12 items-center gap-2 rounded-2xl border border-line bg-surface px-3.5">
        <Skeleton className="size-[18px]" /><Skeleton className="h-4 w-40" />
      </Loading>
    )
  }
  const kept = readKept()
  const shops = unsortedShops(withPending(expenses, '0001-01-01', '9999-12-31'), otherId).filter((s) => !kept.includes(s.key))
  if (shops.length === 0) return null
  return (
    <button type="button" onClick={onOpen} className="mb-3 flex min-h-12 w-full animate-rise-in items-center gap-2 rounded-2xl border border-accent/30 bg-surface px-3.5 text-left text-ink transition-colors active:bg-surface-2">
      <span className="text-accent"><Icon name="list" size={18} /></span>
      <span className="text-[15px] font-semibold whitespace-nowrap">Розібрати «Інше»</span>
      <span className="min-w-0 flex-1 truncate text-[13px] text-muted">{shops.length} {plural(shops.length, 'магазин', 'магазини', 'магазинів')}</span>
      <span className="text-muted"><Icon name="right" size={18} /></span>
    </button>
  )
}
