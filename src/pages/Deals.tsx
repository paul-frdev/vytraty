import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Icon } from '../components/Icon'
import { Button, Card, ErrorText, Input, Loading, PageBody, PageHeader, PageTitle, Skeleton } from '../components/ui'
import { cn, rowClass } from '../components/styles'
import { addWatch, deleteWatch, listWatch, refreshDeals } from '../lib/api'
import { readCache, writeCache } from '../lib/cache'
import { bestOffer, checkedLabel, discountPercent, STORE_NAMES, untilLabel, WATCH_LIMIT } from '../lib/deals'
import { formatKop } from '../lib/money'
import { isNetworkError } from '../lib/offline'
import type { Offer, WatchItem } from '../lib/types'

export function Deals({ onBack, onChanged }: { onBack: () => void; onChanged?: (items: WatchItem[]) => void }) {
  const [items, setItems] = useState<WatchItem[] | null>(() => readCache<WatchItem[]>('watch') ?? null)
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState<'add' | 'refresh' | null>(null)
  const [error, setError] = useState('')

  const reload = useCallback(async () => {
    const list = await listWatch()
    setItems(list)
    writeCache('watch', list)
    onChanged?.(list)
    return list
  }, [onChanged])

  useEffect(() => {
    listWatch().then((list) => { setItems(list); writeCache('watch', list); onChanged?.(list) }, (e: unknown) => {
      setItems((cur) => cur ?? [])
      if (!isNetworkError(e)) setError((e as Error).message)
    })
  }, [onChanged])

  async function refresh() {
    setBusy('refresh'); setError('')
    try { await refreshDeals(); await reload() } catch (e) { setError((e as Error).message) } finally { setBusy(null) }
  }

  async function add(e: FormEvent) {
    e.preventDefault()
    const q = query.trim().replace(/\s+/g, ' ')
    if (q.length < 2) return setError('Введіть назву товару, наприклад «гречка».')
    if ((items ?? []).some((i) => i.query.toLowerCase() === q.toLowerCase())) return setError('Цей товар уже в списку.')
    setBusy('add'); setError('')
    try {
      const item = await addWatch(q)
      setItems((cur) => [...(cur ?? []), item])
      setQuery('')
      await refreshDeals()
      await reload()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(null)
    }
  }

  async function remove(item: WatchItem) {
    setError('')
    const prev = items
    setItems((cur) => (cur ?? []).filter((i) => i.id !== item.id))
    try { await deleteWatch(item.id); const left = (prev ?? []).filter((i) => i.id !== item.id); writeCache('watch', left); onChanged?.(left) } catch (e) { setItems(prev); setError((e as Error).message) }
  }

  const list = items ?? []
  const onSale = list.filter((i) => bestOffer(i.offers)?.old_price_kop != null).length
  const lastCheck = list.map((i) => i.checked_at).filter((d): d is string => !!d).sort().at(-1)
  const full = list.length >= WATCH_LIMIT

  return (
    <>
      <PageHeader>
        <div className="flex items-center gap-1">
          <Button variant="icon" aria-label="Назад" onClick={onBack}><Icon name="left" /></Button>
          <PageTitle>Акції на мої товари</PageTitle>
        </div>
      </PageHeader>
      <PageBody gap>
        <p className="m-0 text-[13px] text-muted">
          Додайте товари, які купуєте регулярно. Щоранку застосунок шукає їх у Сільпо, Ашані й Мегамаркеті та показує, де зараз акція або найнижча ціна.
        </p>

        <Card as="form" padded onSubmit={add} noValidate>
          <div className="flex gap-2 max-w-full w-[100%]">
            <Input
              placeholder={full ? `Не більше ${WATCH_LIMIT} товарів` : 'Гречка, молоко Галичина, кава Lavazza…'}
              aria-label="Назва товару"
              value={query}
              disabled={full}
              onChange={(e) => setQuery(e.target.value)}
            />
            <Button type="submit" disabled={busy !== null || full} className="flex-none">{busy === 'add' ? 'Шукаю…' : 'Додати'}</Button>
          </div>
          <p className="m-0 text-[12px] text-muted">Чим точніша назва (з брендом), тим точніші збіги.</p>
        </Card>
        <ErrorText>{error}</ErrorText>

        {items === null ? (
          <Card>
            <Loading>
              {[0, 1, 2].map((i) => (
                <div key={i} className={cn(rowClass, 'flex-col items-stretch gap-2 px-3.5 py-3')}>
                  <Skeleton className="h-4 w-32" /><Skeleton className="h-3 w-56 max-w-full" />
                </div>
              ))}
            </Loading>
          </Card>
        ) : list.length === 0 ? (
          <p className="px-4 py-6 text-center text-muted">Список порожній. Додайте перший товар.</p>
        ) : (
          <>
            <div className="flex items-center justify-between gap-2 px-1 text-[13px] text-muted">
              <span>{onSale > 0 ? `В акції зараз: ${onSale} з ${list.length}` : 'Акцій на ваші товари поки немає'}{lastCheck && ` · ${checkedLabel(lastCheck)}`}</span>
              <Button variant="link" disabled={busy !== null} onClick={refresh}>{busy === 'refresh' ? 'Оновлюю…' : 'Оновити'}</Button>
            </div>
            {list.map((item) => <WatchCard key={item.id} item={item} searching={busy !== null && item.offers === null} onRemove={() => remove(item)} />)}
          </>
        )}

        <p className="m-0 text-[12px] text-muted">
          Ціни беруться з сайтів магазинів без входу в акаунт: Ашан і Мегамаркет (Київ, zakaz.ua), Сільпо (ціни доставки, у магазині можуть відрізнятися). Магазини не мають офіційного API, тож якщо сайт зміниться, його ціни можуть тимчасово зникнути.
        </p>
      </PageBody>
    </>
  )
}

function WatchCard({ item, searching, onRemove }: { item: WatchItem; searching: boolean; onRemove: () => void }) {
  const offers = item.offers ?? []
  const best = bestOffer(item.offers)
  return (
    <Card>
      <div className={cn(rowClass, 'gap-2 px-3.5 py-2.5')}>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-[15px] font-semibold">{item.query}</span>
          <span className="text-[13px] text-muted">
            {searching ? 'Шукаю ціни…' : item.offers === null ? 'Ще не перевірено' : best ? (best.old_price_kop ? `Найвигідніше: ${STORE_NAMES[best.store]}, −${discountPercent(best)}%` : `Найдешевше: ${STORE_NAMES[best.store]}`) : 'Не знайдено. Спробуйте коротшу назву.'}
          </span>
        </span>
        <Button variant="danger-icon" aria-label={`Прибрати «${item.query}»`} onClick={onRemove}><Icon name="trash" size={18} /></Button>
      </div>
      {searching && (
        <Loading label="Шукаю ціни…">
          {[0, 1, 2].map((i) => (
            <div key={i} className={cn(rowClass, 'gap-3 px-3.5 py-2.5')}>
              <span className="flex flex-1 flex-col gap-1.5"><Skeleton className="h-3.5 w-44 max-w-full" /><Skeleton className="h-3 w-20" /></span>
              <Skeleton className="h-4 w-16" />
            </div>
          ))}
        </Loading>
      )}
      {offers.map((o) => <OfferRow key={`${o.store}:${o.url}:${o.title}`} offer={o} />)}
    </Card>
  )
}

function OfferRow({ offer: o }: { offer: Offer }) {
  const sale = o.old_price_kop !== null
  return (
    <a href={o.url} target="_blank" rel="noreferrer" className={cn(rowClass, 'gap-3 px-3.5 py-2.5 text-ink no-underline transition-colors active:bg-surface-2')}>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-[14px]">{o.title}</span>
        <span className="text-[12px] text-muted">{STORE_NAMES[o.store]}{sale && o.until ? ` · ${untilLabel(o.until)}` : ''}</span>
      </span>
      <span className="flex flex-none flex-col items-end">
        <span className={cn('text-[15px] font-semibold whitespace-nowrap', sale && 'text-accent')}>{formatKop(o.price_kop)}</span>
        {sale && <span className="text-[12px] whitespace-nowrap text-muted"><s>{formatKop(o.old_price_kop as number)}</s> −{discountPercent(o)}%</span>}
      </span>
    </a>
  )
}
