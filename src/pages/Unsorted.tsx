import { useEffect, useMemo, useState } from 'react'
import { CategoryBadge } from '../components/CategoryBadge'
import { Icon } from '../components/Icon'
import { Button, Card, ErrorText, Loading, PageBody, PageHeader, PageTitle, SectionTitle, Sheet, SheetHead, Skeleton, Toast } from '../components/ui'
import { listAllExpenses } from '../lib/api'
import { dayTitle } from '../lib/dates'
import { formatKop } from '../lib/money'
import { useSheetDismiss } from '../lib/motion'
import { isNetworkError, moveExpenses, withPending } from '../lib/offline'
import { plural } from '../lib/stats'
import type { Category, Expense } from '../lib/types'
import { nextCategoryId, otherCategory, readKept, setKept, unsortedShops, type UnsortedShop } from '../lib/unsorted'

interface Props { categories: Category[]; catsLoading: boolean; reloadKey: number; onBack: () => void; onSaved: () => void }

/** Shops whose Apple Pay purchases are in «Інше»: a category picked once is used for these purchases and the next ones. */
export function Unsorted({ categories, catsLoading, reloadKey, onBack, onSaved }: Props) {
  const [rows, setRows] = useState<Expense[] | null>(null)
  const [loadError, setLoadError] = useState('')
  const [error, setError] = useState('')
  const [kept, setKeptList] = useState(readKept)
  const [picking, setPicking] = useState<UnsortedShop | null>(null)
  const [moved, setMoved] = useState<{ text: string; expenses: Expense[] } | null>(null)

  useEffect(() => {
    let cancelled = false
    listAllExpenses().then(
      (r) => { if (!cancelled) { setRows(r); setLoadError('') } },
      (e: Error) => { if (!cancelled) setLoadError(isNetworkError(e) ? 'Немає інтернету. Список з\'явиться, коли зв\'язок повернеться.' : e.message) },
    )
    return () => { cancelled = true }
  }, [reloadKey])

  // «Повернути» stays for a few seconds after a choice.
  useEffect(() => {
    if (!moved) return
    const t = setTimeout(() => setMoved(null), 8000)
    return () => clearTimeout(t)
  }, [moved])

  const other = otherCategory(categories)
  const all = useMemo(() => withPending(rows ?? [], '0001-01-01', '9999-12-31'), [rows])
  const shops = unsortedShops(all, other?.id)
  const todo = shops.filter((s) => !kept.includes(s.key))
  const left = shops.filter((s) => kept.includes(s.key))

  /** Shows the change at once; the reload after `onSaved` brings the server's rows. */
  const replace = (changed: Expense[]) => {
    const byId = new Map(changed.map((e) => [e.id, e]))
    const next = all.map((e) => byId.get(e.id) ?? e)
    setRows(next)
    return next
  }

  async function choose(shop: UnsortedShop, category: Category) {
    setError('')
    setMoved(null)
    try {
      await moveExpenses(shop.expenses, category.id)
    } catch (e) {
      setError((e as Error).message)
      onSaved() // a long list may have moved in part: show what the server has
      return
    }
    const next = replace(shop.expenses.map((e) => ({ ...e, category_id: category.id })))
    setKeptList(setKept(shop.key, false))
    // A newer purchase of the same shop, put in another category by hand, still decides for the next ones.
    const learned = nextCategoryId(shop, next, categories) === category.id
    setMoved({
      text: `«${shop.name}» тепер у «${category.name}».${learned ? ' Наступні покупки підуть туди самі.' : ' Наступні підуть туди, де остання покупка цього магазину.'}`,
      expenses: shop.expenses,
    })
    onSaved()
  }

  async function undo() {
    if (!moved) return
    const before = moved.expenses
    setMoved(null)
    try {
      for (const id of new Set(before.map((e) => e.category_id))) await moveExpenses(before.filter((e) => e.category_id === id), id)
      replace(before)
    } catch (e) {
      setError((e as Error).message)
    }
    onSaved()
  }

  const row = (s: UnsortedShop) => (
    <button key={s.key} type="button" onClick={() => setPicking(s)} className="flex w-full items-center gap-3 border-b border-line px-3.5 py-3 text-left transition-colors last:border-b-0 active:bg-surface-2">
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-[15px] font-medium">{s.name}</span>
        <span className="truncate text-[13px] text-muted">{s.expenses.length} {plural(s.expenses.length, 'покупка', 'покупки', 'покупок')} · остання: {dayTitle(s.last)}</span>
      </span>
      <span className="text-[15px] font-semibold whitespace-nowrap">{formatKop(s.total)}</span>
      <span className="-mr-1 text-muted"><Icon name="right" size={16} /></span>
    </button>
  )

  const loading = catsLoading || (rows === null && !loadError)

  return (
    <>
      <PageHeader>
        <div className="flex items-center gap-1">
          <Button variant="icon" aria-label="Назад" onClick={onBack}><Icon name="left" /></Button>
          <PageTitle>Розібрати «Інше»</PageTitle>
        </div>
      </PageHeader>
      <PageBody gap>
        <p className="m-0 text-[13px] text-muted">
          Тут магазини, покупки яких записалися самі й потрапили в «Інше». Виберіть категорію один раз, і наступні покупки в цьому магазині підуть туди самі.
        </p>
        <ErrorText>{error || loadError}</ErrorText>
        {loading ? <ShopsSkeleton /> : (
          <>
            {todo.length > 0 && <Card>{todo.map(row)}</Card>}
            {todo.length === 0 && rows && <p className="m-0 px-4 py-6 text-center text-muted">Усе розібрано.</p>}
            {left.length > 0 && (
              <section aria-label="Залишені в «Інше»">
                <SectionTitle>Залишені в «Інше»</SectionTitle>
                <Card>{left.map(row)}</Card>
              </section>
            )}
          </>
        )}
      </PageBody>
      {moved && <Toast action="Повернути" onAction={undo}>{moved.text}</Toast>}
      {picking && (
        <CategoryPicker
          shop={picking}
          categories={categories.filter((c) => !c.archived && c.id !== other?.id)}
          suggestedId={nextCategoryId(picking, all, categories)}
          isKept={kept.includes(picking.key)}
          onPick={(c) => { setPicking(null); void choose(picking, c) }}
          onKeep={(k) => { setPicking(null); setKeptList(setKept(picking.key, k)) }}
          onClose={() => setPicking(null)}
        />
      )}
    </>
  )
}

/** Categories as big buttons: one tap picks. The one this shop already uses elsewhere is marked. */
function CategoryPicker({ shop, categories, suggestedId, isKept, onPick, onKeep, onClose }: {
  shop: UnsortedShop
  categories: Category[]
  suggestedId: string | null
  isKept: boolean
  onPick: (c: Category) => void
  onKeep: (kept: boolean) => void
  onClose: () => void
}) {
  const { closing, dismiss } = useSheetDismiss()
  const close = () => dismiss(onClose)
  return (
    <Sheet closing={closing} onClose={close} label={`Категорія для «${shop.name}»`}>
      <SheetHead title="Категорія" onCancel={close} />
      <div className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 truncate text-[17px] font-semibold">{shop.name}</span>
        <span className="text-[13px] whitespace-nowrap text-muted">{shop.expenses.length} {plural(shop.expenses.length, 'покупка', 'покупки', 'покупок')} · {formatKop(shop.total)}</span>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {categories.map((c) => (
          <button key={c.id} type="button" disabled={closing} onClick={() => dismiss(() => onPick(c))} className="press flex min-h-14 min-w-0 items-center gap-2.5 rounded-xl border border-line-strong px-2.5 py-1.5 text-left">
            <CategoryBadge category={c} size={32} />
            <span className="flex min-w-0 flex-col">
              <span className="truncate text-[15px] font-medium">{c.name}</span>
              {c.id === suggestedId && <span className="truncate text-[12px] text-accent">як минулого разу</span>}
            </span>
          </button>
        ))}
      </div>
      <Button variant="secondary" disabled={closing} onClick={() => dismiss(() => onKeep(!isKept))}>{isKept ? 'Повернути до списку' : 'Лишити в «Інше»'}</Button>
    </Sheet>
  )
}

function ShopsSkeleton() {
  return (
    <Card>
      <Loading>
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex items-center gap-3 border-b border-line px-3.5 py-3 last:border-b-0">
            <span className="flex flex-1 flex-col gap-1.5"><Skeleton className="h-4 w-28" /><Skeleton className="h-3 w-44 max-w-full" /></span>
            <Skeleton className="h-4 w-16" />
          </div>
        ))}
      </Loading>
    </Card>
  )
}
