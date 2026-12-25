// Vercel Function: акції на товари зі списку стеження.
//
// GET  /api/deals — щоденний запуск з Vercel Cron (див. vercel.json): шукає всі товари
//      всіх користувачів і зберігає знайдені ціни в watch_items. Потрібні SUPABASE_SERVICE_ROLE_KEY
//      і CRON_SECRET: Vercel сам додає заголовок Authorization: Bearer <CRON_SECRET>.
// POST /api/deals — «Оновити зараз» для одного користувача
//      (Authorization: Bearer <access token сесії Supabase>). Працює з правами користувача (RLS).
//
// Джерела — неофіційні відкриті JSON сайтів магазинів (без входу в акаунт):
//   Ашан і Мегамаркет — платформа zakaz.ua (stores-api.zakaz.ua), ціни конкретного магазину (Київ);
//   Сільпо — sf-ecom-api.silpo.ua, ціни онлайн-доставки (у магазині можуть відрізнятися).
// Офіційного API немає, тож якщо магазин змінить сайт, його пропозиції просто зникнуть,
// а решта продовжить працювати.

export type StoreId = 'silpo' | 'auchan' | 'megamarket'

export interface Offer {
  store: StoreId
  title: string
  price_kop: number
  old_price_kop: number | null // є лише під час акції
  until: string | null // YYYY-MM-DD, коли закінчується акція (якщо магазин каже)
  url: string
}

interface WatchRow { id: string; user_id?: string; query: string }

// Магазини zakaz.ua (Київ). Інше місто: id магазину видно в адресі запитів на auchan.zakaz.ua / megamarket.zakaz.ua.
const ZAKAZ_STORES: Record<'auchan' | 'megamarket', string> = {
  auchan: process.env.AUCHAN_STORE_ID || '48246401',
  megamarket: process.env.MEGAMARKET_STORE_ID || '48267601',
}
const SILPO_BRANCH = '00000000-0000-0000-0000-000000000000' // загальний каталог доставки
const BROWSER_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
const PER_STORE = 3 // скільки пропозицій кожного магазину зберігати
const SEARCH_SIZE = 20 // скільки результатів пошуку брати з магазину
const TIMEOUT_MS = 8000
const DB_TIMEOUT_MS = 20_000

const supabaseUrl = () => (process.env.VITE_SUPABASE_URL ?? process.env.SUPABASE_URL ?? '').replace(/\/$/, '')
const anonKey = () => process.env.VITE_SUPABASE_ANON_KEY ?? process.env.SUPABASE_ANON_KEY ?? ''
const serviceKey = () => process.env.SUPABASE_SERVICE_ROLE_KEY ?? ''

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8' } })
}

/* ---------- Розбір відповідей магазинів (чисті функції, покриті тестами) ---------- */

const toKop = (uah: unknown): number | null => (typeof uah === 'number' && uah > 0 ? Math.round(uah * 100) : null)

interface ZakazProduct {
  title?: string
  price?: number // копійки
  discount?: { status?: boolean; old_price?: number; due_date?: string | null }
  web_url?: string
  in_stock?: boolean
}

export function fromZakaz(p: ZakazProduct, store: 'auchan' | 'megamarket'): Offer | null {
  if (!p.title || typeof p.price !== 'number' || p.price <= 0 || p.in_stock === false) return null
  const d = p.discount
  const onSale = d?.status === true && typeof d.old_price === 'number' && d.old_price > p.price
  return {
    store,
    title: p.title.trim(),
    price_kop: Math.round(p.price),
    old_price_kop: onSale ? Math.round(d.old_price as number) : null,
    until: onSale && d?.due_date ? d.due_date.slice(0, 10) : null,
    url: (p.web_url ?? `https://${store}.zakaz.ua/`).replace('.zakaz.ua/en/', '.zakaz.ua/uk/'),
  }
}

interface SilpoProduct { title?: string; price?: number; oldPrice?: number | null; slug?: string; stock?: number }

export function fromSilpo(p: SilpoProduct): Offer | null {
  const price = toKop(p.price)
  if (!p.title || price === null || p.stock === 0) return null
  const old = toKop(p.oldPrice)
  return {
    store: 'silpo',
    title: p.title.trim(),
    price_kop: price,
    old_price_kop: old !== null && old > price ? old : null,
    until: null,
    url: p.slug ? `https://silpo.ua/product/${p.slug}` : 'https://silpo.ua/',
  }
}

/** Короткі «основи» слів запиту: «гречка» → «греч», щоб знайти і «гречана», і «гречки». */
export function queryStems(query: string): string[] {
  return query
    .toLowerCase()
    .replace(/[ʼ'’`]/g, '')
    .split(/[^\p{L}\p{N}.,%]+/u)
    .filter((w) => w.length >= 2)
    .map((w) => (/^\p{L}+$/u.test(w) && w.length > 4 ? w.slice(0, Math.max(4, w.length - 2)) : w))
}

/** Назва містить усі слова запиту — відкидає випадкові збіги пошуку магазину. */
export function matches(title: string, stems: string[]): boolean {
  const t = title.toLowerCase().replace(/[ʼ'’`]/g, '')
  return stems.every((s) => t.includes(s))
}

/** Акції спершу (за ціною), потім звичайні ціни; не більше PER_STORE на магазин. */
export function pickOffers(offers: Offer[], query: string): Offer[] {
  const stems = queryStems(query)
  const relevant = offers.filter((o) => matches(o.title, stems))
  const byStore = new Map<StoreId, Offer[]>()
  for (const o of relevant.sort(compareOffers)) {
    const list = byStore.get(o.store) ?? []
    if (list.length < PER_STORE && !list.some((x) => x.title === o.title)) list.push(o)
    byStore.set(o.store, list)
  }
  return [...byStore.values()].flat().sort(compareOffers)
}

function compareOffers(a: Offer, b: Offer): number {
  const sale = Number(b.old_price_kop !== null) - Number(a.old_price_kop !== null)
  return sale || a.price_kop - b.price_kop
}

/* ---------- Запити до магазинів ---------- */

async function getJson<T>(url: string, headers: Record<string, string>): Promise<T> {
  const res = await fetch(url, { headers: { accept: 'application/json', 'user-agent': BROWSER_UA, ...headers }, signal: AbortSignal.timeout(TIMEOUT_MS) })
  if (!res.ok) throw new Error(`${new URL(url).host} ${res.status}`)
  return (await res.json()) as T
}

async function searchZakaz(store: 'auchan' | 'megamarket', query: string): Promise<Offer[]> {
  const url = `https://stores-api.zakaz.ua/stores/${ZAKAZ_STORES[store]}/products/search/?q=${encodeURIComponent(query)}&per_page=${SEARCH_SIZE}`
  const body = await getJson<{ results?: ZakazProduct[] }>(url, { 'accept-language': 'uk' })
  return (body.results ?? []).map((p) => fromZakaz(p, store)).filter((o): o is Offer => o !== null)
}

async function searchSilpo(query: string): Promise<Offer[]> {
  const params = new URLSearchParams({ limit: String(SEARCH_SIZE), offset: '0', deliveryType: 'DeliveryHome', search: query, sortBy: 'popularity', sortDirection: 'desc' })
  const url = `https://sf-ecom-api.silpo.ua/v1/uk/branches/${SILPO_BRANCH}/products?${params}`
  const body = await getJson<{ items?: SilpoProduct[] }>(url, { origin: 'https://silpo.ua', referer: 'https://silpo.ua/' })
  return (body.items ?? []).map(fromSilpo).filter((o): o is Offer => o !== null)
}

/** Шукає товар у трьох магазинах. Магазин, що не відповів, пропускається. */
export async function findOffers(query: string): Promise<Offer[]> {
  const results = await Promise.allSettled([searchSilpo(query), searchZakaz('auchan', query), searchZakaz('megamarket', query)])
  const all = results.flatMap((r) => (r.status === 'fulfilled' ? r.value : []))
  return pickOffers(all, query)
}

/* ---------- Збереження ---------- */

async function rest<T>(path: string, key: string, token: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${supabaseUrl()}${path}`, {
    ...init,
    headers: { apikey: key, authorization: `Bearer ${token}`, 'content-type': 'application/json', ...init.headers },
    signal: AbortSignal.timeout(DB_TIMEOUT_MS),
  })
  const text = await res.text()
  if (!res.ok) throw new Error(`Supabase ${res.status}: ${text.slice(0, 300)}`)
  return (text ? JSON.parse(text) : null) as T
}

/** Усі товари, доступні за цим ключем; найдавніше перевірені спершу. Supabase віддає до 1000 рядків за раз. */
async function watchRows(key: string, token: string): Promise<WatchRow[]> {
  const rows: WatchRow[] = []
  for (;;) {
    const page = await rest<WatchRow[]>(`/rest/v1/watch_items?select=id,query&order=checked_at.asc.nullsfirst,id&limit=1000&offset=${rows.length}`, key, token)
    rows.push(...page)
    if (page.length < 1000) return rows
  }
}

/**
 * Однакові запити різних людей шукаються один раз; не більше 4 запитів одночасно.
 * Кожна четвірка зберігається одразу, а помилка одного товару не зупиняє решту.
 */
async function refresh(rows: WatchRow[], key: string, token: string): Promise<number> {
  const byQuery = new Map<string, WatchRow[]>()
  for (const r of rows) {
    const q = r.query.trim().toLowerCase()
    byQuery.set(q, [...(byQuery.get(q) ?? []), r])
  }
  const queries = [...byQuery]
  const errors: unknown[] = []
  for (let i = 0; i < queries.length; i += 4) {
    const saved = await Promise.allSettled(queries.slice(i, i + 4).map(async ([query, same]) => {
      const body = JSON.stringify({ offers: await findOffers(query), checked_at: new Date().toISOString() })
      await Promise.all(same.map((r) => rest(`/rest/v1/watch_items?id=eq.${r.id}`, key, token, { method: 'PATCH', headers: { prefer: 'return=minimal' }, body })))
    }))
    for (const s of saved) if (s.status === 'rejected') errors.push(s.reason)
  }
  if (errors.length) throw errors[0]
  return rows.length
}

export async function GET(request: Request): Promise<Response> {
  const secret = process.env.CRON_SECRET
  // Без секрету адреса була б відкрита для всіх, тому запуск не виконується, доки його не задано.
  if (!secret) return json(500, { error: 'Сервер не налаштовано: немає CRON_SECRET.' })
  if (request.headers.get('authorization') !== `Bearer ${secret}`) return json(401, { error: 'unauthorized' })
  if (!supabaseUrl() || !serviceKey()) return json(500, { error: 'Сервер не налаштовано: немає VITE_SUPABASE_URL або SUPABASE_SERVICE_ROLE_KEY.' })
  try {
    const rows = await watchRows(serviceKey(), serviceKey())
    return json(200, { checked: await refresh(rows, serviceKey(), serviceKey()) })
  } catch (e) {
    return json(502, { error: (e as Error).message })
  }
}

export async function POST(request: Request): Promise<Response> {
  const auth = request.headers.get('authorization') ?? ''
  const token = auth.replace(/^Bearer\s+/i, '')
  if (!token) return json(401, { error: 'Потрібно увійти.' })
  const key = anonKey()
  if (!supabaseUrl() || !key) return json(500, { error: 'Сервер не налаштовано: немає VITE_SUPABASE_URL або VITE_SUPABASE_ANON_KEY.' })
  try {
    // RLS віддає й оновлює лише рядки власника токена; невірний токен → 401 від Supabase.
    const rows = await watchRows(key, token)
    return json(200, { checked: await refresh(rows, key, token) })
  } catch (e) {
    const msg = (e as Error).message
    return json(/Supabase 401/.test(msg) ? 401 : 502, { error: /Supabase 401/.test(msg) ? 'Сесія закінчилась, увійдіть знову.' : msg })
  }
}
