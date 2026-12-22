import { useState } from 'react'
import { Icon } from './Icon'
import { cn } from './styles'
import { Loading, Skeleton } from './ui'
import { discountPercent, STORE_NAMES, topDeals } from '../lib/deals'
import { formatKop } from '../lib/money'
import type { WatchItem } from '../lib/types'

const COLLAPSED_KEY = 'vytraty.dealsCardCollapsed'

function readCollapsed(): boolean {
  try { return localStorage.getItem(COLLAPSED_KEY) === '1' } catch { return false }
}

/** «Акції сьогодні» on the main screen: up to 3 watched products on sale. Hidden when there are none; `items` is null while loading. */
export function DealsCard({ items, onOpen }: { items: WatchItem[] | null; onOpen: () => void }) {
  const [collapsed, setCollapsed] = useState(readCollapsed)
  if (items === null) return <DealsSkeleton rows={collapsed ? 0 : 2} />
  const deals = topDeals(items)
  if (deals.length === 0) return null
  const onSale = topDeals(items, Infinity).length

  function toggle() {
    const next = !collapsed
    setCollapsed(next)
    try { localStorage.setItem(COLLAPSED_KEY, next ? '1' : '0') } catch { /* storage blocked: keep it for this visit */ }
  }

  return (
    <section aria-label="Акції сьогодні" className="mb-3 animate-rise-in overflow-hidden rounded-2xl border border-accent/30 bg-surface">
      <div className="flex items-center">
        <button type="button" onClick={onOpen} className="flex min-w-0 flex-1 items-center gap-2 px-3.5 py-2.5 text-left text-ink">
          <span className="text-accent"><Icon name="tag" size={18} /></span>
          <span className="text-[15px] font-semibold">Акції сьогодні</span>
          <span className="truncate text-[13px] text-muted">
            {collapsed ? `${onSale} ${onSale === 1 ? 'товар' : onSale < 5 ? 'товари' : 'товарів'} зі знижкою` : 'усі →'}
          </span>
        </button>
        <button type="button" onClick={toggle} aria-expanded={!collapsed} aria-label={collapsed ? 'Розгорнути акції' : 'Згорнути акції'} className="px-3.5 py-2.5 text-muted">
          <span className={cn('inline-flex transition-transform duration-200', !collapsed && 'rotate-180')}><Icon name="chevron" size={18} /></span>
        </button>
      </div>
      {!collapsed && deals.map(({ query, offer }) => (
        <button key={query} type="button" onClick={onOpen} className="flex w-full items-center gap-3 border-t border-line px-3.5 py-2 text-left text-ink transition-colors active:bg-surface-2">
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="truncate text-[14px] font-medium">{query}</span>
            <span className="truncate text-[12px] text-muted">{STORE_NAMES[offer.store]} · {offer.title}</span>
          </span>
          <span className="flex flex-none flex-col items-end">
            <span className="text-[15px] font-semibold whitespace-nowrap text-accent">{formatKop(offer.price_kop)}</span>
            <span className="text-[12px] whitespace-nowrap text-muted">−{discountPercent(offer)}%</span>
          </span>
        </button>
      ))}
    </section>
  )
}

function DealsSkeleton({ rows }: { rows: number }) {
  return (
    <Loading className="mb-3 overflow-hidden rounded-2xl border border-line bg-surface">
      <div className="flex items-center gap-2 px-3.5 py-3"><Skeleton className="size-[18px]" /><Skeleton className="h-4 w-32" /></div>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3 border-t border-line px-3.5 py-2.5">
          <span className="flex flex-1 flex-col gap-1.5"><Skeleton className="h-3.5 w-28" /><Skeleton className="h-3 w-44 max-w-full" /></span>
          <span className="flex flex-col items-end gap-1.5"><Skeleton className="h-4 w-16" /><Skeleton className="h-3 w-8" /></span>
        </div>
      ))}
    </Loading>
  )
}
