import type { Offer, StoreId } from './types'

export const WATCH_LIMIT = 20 // same limit as in migration 0012

export const STORE_NAMES: Record<StoreId, string> = { silpo: 'Сільпо', auchan: 'Ашан', megamarket: 'Мегамаркет' }

/** Offers are stored best first (sales by price, then regular prices); the first one is the pick. */
export function bestOffer(offers: Offer[] | null): Offer | null {
  return offers?.[0] ?? null
}

export function discountPercent(o: Offer): number {
  if (!o.old_price_kop) return 0
  return Math.round((1 - o.price_kop / o.old_price_kop) * 100)
}

const dayMonth = new Intl.DateTimeFormat('uk-UA', { day: 'numeric', month: 'long', timeZone: 'UTC' })
const time = new Intl.DateTimeFormat('uk-UA', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Kyiv' })
const kyivDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Kyiv' })

/** "2026-12-22" → "акція до 22 грудня" */
export function untilLabel(until: string): string {
  return `акція до ${dayMonth.format(new Date(`${until}T00:00:00Z`))}`
}

/** When the prices were last checked, in Kyiv time: "перевірено сьогодні о 08:00". */
export function checkedLabel(iso: string, now = new Date()): string {
  const d = new Date(iso)
  const day = kyivDate.format(d)
  const today = kyivDate.format(now)
  const yesterday = kyivDate.format(new Date(now.getTime() - 86_400_000))
  if (day === today) return `перевірено сьогодні о ${time.format(d)}`
  if (day === yesterday) return `перевірено вчора о ${time.format(d)}`
  return `перевірено ${dayMonth.format(new Date(`${day}T00:00:00Z`))}`
}

export interface TopDeal { query: string; offer: Offer }

/** Watched products whose best offer is on sale, biggest discount first (for the card on the main screen). */
export function topDeals(items: { query: string; offers: Offer[] | null }[], limit = 3): TopDeal[] {
  return items
    .map((i) => ({ query: i.query, offer: bestOffer(i.offers) }))
    .filter((d): d is TopDeal => d.offer !== null && d.offer.old_price_kop !== null)
    .sort((a, b) => discountPercent(b.offer) - discountPercent(a.offer) || a.offer.price_kop - b.offer.price_kop)
    .slice(0, limit)
}
