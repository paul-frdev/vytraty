import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { findOffers, fromSilpo, fromZakaz, GET, matches, type Offer, pickOffers, POST, queryStems } from '../api/deals'

const offer = (o: Partial<Offer>): Offer => ({ store: 'silpo', title: 'Гречка', price_kop: 5000, old_price_kop: null, until: null, url: 'u', ...o })

describe('акції: розбір відповіді zakaz.ua (Ашан, Мегамаркет)', () => {
  it('акція: стара ціна, дата кінця, посилання українською', () => {
    expect(fromZakaz({
      title: ' Сир Комо 150г ', price: 9190, in_stock: true,
      discount: { status: true, old_price: 10290, due_date: '2026-12-22' },
      web_url: 'https://auchan.zakaz.ua/en/products/sir-komo--048/',
    }, 'auchan')).toEqual({ store: 'auchan', title: 'Сир Комо 150г', price_kop: 9190, old_price_kop: 10290, until: '2026-12-22', url: 'https://auchan.zakaz.ua/uk/products/sir-komo--048/' })
  })
  it('без акції стара ціна не показується', () => {
    const o = fromZakaz({ title: 'Борошно', price: 11900, discount: { status: false, old_price: 11900, due_date: null } }, 'megamarket')
    expect(o).toMatchObject({ old_price_kop: null, until: null })
  })
  it('немає в наявності або ціни → пропускається', () => {
    expect(fromZakaz({ title: 'X', price: 100, in_stock: false }, 'auchan')).toBeNull()
    expect(fromZakaz({ title: 'X' }, 'auchan')).toBeNull()
  })
})

describe('акції: розбір відповіді Сільпо', () => {
  it('гривні → копійки, стара ціна лише якщо вища', () => {
    expect(fromSilpo({ title: 'Крупа гречана', price: 89.99, oldPrice: 97.99, slug: 'krupa-961183', stock: 36 }))
      .toEqual({ store: 'silpo', title: 'Крупа гречана', price_kop: 8999, old_price_kop: 9799, until: null, url: 'https://silpo.ua/product/krupa-961183' })
    expect(fromSilpo({ title: 'Крупа', price: 139, oldPrice: null })?.old_price_kop).toBeNull()
    expect(fromSilpo({ title: 'Крупа', price: 0 })).toBeNull()
    expect(fromSilpo({ title: 'Крупа', price: 10, stock: 0 })).toBeNull()
  })
})

describe('акції: збіг назви із запитом', () => {
  it('скорочує слова до основи', () => {
    expect(queryStems('Гречка')).toEqual(['греч'])
    expect(queryStems('молоко Галичина 2.5%')).toEqual(['моло', 'галичи', '2.5%'])
  })
  it.each([
    ['гречка', 'Крупа гречана Ситий двір ядриця', true],
    ['гречка', 'Гречка Жменька 1 кг', true],
    ['молоко галичина', 'Молоко Галичина 2,5% 870г', true],
    ['молоко галичина', 'Молоко Яготинське 2,5%', false],
    ["кава l'or", 'Кава мелена L’OR Espresso', true],
  ])('«%s» ↔ «%s» → %s', (q, title, ok) => {
    expect(matches(title, queryStems(q))).toBe(ok)
  })
})

describe('акції: вибір найкращих пропозицій', () => {
  it('акції спершу, далі дешевші; не більше 3 на магазин; без зайвих збігів', () => {
    const list = pickOffers([
      offer({ title: 'Гречка А', price_kop: 4000 }),
      offer({ title: 'Гречка Б', price_kop: 6000, old_price_kop: 7000 }),
      offer({ title: 'Гречка В', price_kop: 3000 }),
      offer({ title: 'Гречка Г', price_kop: 3500 }),
      offer({ title: 'Рис', price_kop: 100 }),
      offer({ store: 'auchan', title: 'Гречка Ашан', price_kop: 5500, old_price_kop: 6500 }),
    ], 'гречка')
    expect(list.map((o) => o.title)).toEqual(['Гречка Ашан', 'Гречка Б', 'Гречка В', 'Гречка Г'])
  })
})

describe('акції: запити до магазинів', () => {
  const fetchMock = vi.fn()
  beforeEach(() => { fetchMock.mockReset(); vi.stubGlobal('fetch', fetchMock) })
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs() })

  const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200 })
  const storeReply = (url: string) => {
    if (url.includes('silpo')) return ok({ items: [{ title: 'Гречка Сільпо', price: 50, oldPrice: 60, slug: 's' }] })
    if (url.includes('48246401')) return new Response('down', { status: 503 })
    return ok({ results: [{ title: 'Гречка Мега', price: 4500, discount: { status: false } }] })
  }

  it('магазин, що не відповів, пропускається', async () => {
    fetchMock.mockImplementation(async (url: string) => storeReply(url))
    const list = await findOffers('гречка')
    expect(list.map((o) => o.store)).toEqual(['silpo', 'megamarket'])
    expect(fetchMock.mock.calls.some(([u]) => String(u).includes('search=%D0%B3%D1%80%D0%B5%D1%87%D0%BA%D0%B0'))).toBe(true)
  })

  it('POST: читає й оновлює рядки з токеном користувача', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://db.example')
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon')
    const patches: { url: string; body: unknown; auth: string }[] = []
    fetchMock.mockImplementation(async (url: string, init: RequestInit = {}) => {
      if (url.startsWith('https://db.example/rest/v1/watch_items?select')) return ok([{ id: 'w1', query: 'Гречка' }])
      if (url.startsWith('https://db.example/rest/v1/watch_items?id=eq.')) {
        patches.push({ url, body: JSON.parse(init.body as string), auth: (init.headers as Record<string, string>).authorization })
        return new Response(null, { status: 204 })
      }
      return storeReply(url)
    })
    const res = await POST(new Request('https://app/api/deals', { method: 'POST', headers: { authorization: 'Bearer user-jwt' } }))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ checked: 1 })
    expect(patches).toHaveLength(1)
    expect(patches[0].url).toBe('https://db.example/rest/v1/watch_items?id=eq.w1')
    expect(patches[0].auth).toBe('Bearer user-jwt')
    expect((patches[0].body as { offers: Offer[] }).offers.map((o) => o.title)).toEqual(['Гречка Сільпо', 'Гречка Мега'])
  })

  it('помилка збереження одного товару не зупиняє решту', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://db.example')
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon')
    const saved: string[] = []
    fetchMock.mockImplementation(async (url: string) => {
      if (url.includes('select=id,query')) return ok(['a', 'b', 'c', 'd', 'e', 'f'].map((id) => ({ id, query: `товар ${id}${id}` })))
      if (url.includes('id=eq.a')) return new Response('{"message":"boom"}', { status: 500 })
      if (url.includes('id=eq.')) { saved.push(url.slice(-1)); return new Response(null, { status: 204 }) }
      return storeReply(url)
    })
    const res = await POST(new Request('https://app/api/deals', { method: 'POST', headers: { authorization: 'Bearer user-jwt' } }))
    expect(res.status).toBe(502)
    expect(saved.sort()).toEqual(['b', 'c', 'd', 'e', 'f'])
  })

  it('POST без токена → 401; прострочений токен → 401', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://db.example')
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon')
    expect((await POST(new Request('https://app/api/deals', { method: 'POST' }))).status).toBe(401)
    fetchMock.mockResolvedValueOnce(new Response('{"message":"JWT expired"}', { status: 401 }))
    expect((await POST(new Request('https://app/api/deals', { method: 'POST', headers: { authorization: 'Bearer old' } }))).status).toBe(401)
  })

  it('GET (cron) без CRON_SECRET на сервері → 500, нічого не запускає', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://db.example')
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'service')
    vi.stubEnv('CRON_SECRET', '')
    for (const authorization of ['', 'Bearer ', 'Bearer undefined']) {
      const res = await GET(new Request('https://app/api/deals', { headers: { authorization } }))
      expect(res.status).toBe(500)
      expect((await res.json()).error).toContain('CRON_SECRET')
    }
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('GET (cron): перевіряє CRON_SECRET і працює з ключем service_role', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://db.example')
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'service')
    vi.stubEnv('CRON_SECRET', 'cron')
    expect((await GET(new Request('https://app/api/deals'))).status).toBe(401)
    fetchMock.mockImplementation(async (url: string, init: RequestInit = {}) => {
      if (url.includes('select=id,query')) {
        expect((init.headers as Record<string, string>).authorization).toBe('Bearer service')
        return ok([{ id: 'a', query: 'гречка' }, { id: 'b', query: 'Гречка ' }])
      }
      if (url.includes('id=eq.')) return new Response(null, { status: 204 })
      return storeReply(url)
    })
    const res = await GET(new Request('https://app/api/deals', { headers: { authorization: 'Bearer cron' } }))
    expect(await res.json()).toEqual({ checked: 2 })
    // Однаковий запит двох людей шукається в магазинах один раз.
    expect(fetchMock.mock.calls.filter(([u]) => String(u).includes('silpo')).length).toBe(1)
  })
})
