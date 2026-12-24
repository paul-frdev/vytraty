import { beforeEach, describe, expect, it, vi } from 'vitest'
import { categoryHint, GET, parseAmountKop, POST } from '../api/ingest'

describe('Apple Pay: сума з iPhone', () => {
  it.each([
    ['₴123,45', 12345],
    ['₴1 234,56', 123456],
    ['UAH 1,234.56', 123456],
    ['1.234,56 грн', 123456],
    ['1,234', 123400], // кома перед трьома цифрами — роздільник тисяч
    ['1234.5', 123450],
    ['99', 9900],
    [99, 9900],
    [12.34, 1234],
    ['$5.99', 599],
  ])('%s → %i коп.', (raw, kop) => {
    expect(parseAmountKop(raw)).toBe(kop)
  })
  it.each([['-12,00'], [''], ['₴'], ['0'], [0], [-5], [Number.NaN], [null], [{}]])('відкидає %s', (raw) => {
    expect(parseAmountKop(raw)).toBeNull()
  })
})

describe('Apple Pay: категорія Apple → категорія застосунку', () => {
  it.each([
    ['Grocery', 'Їжа'],
    ['Restaurants', 'Їжа'],
    ['Продукти', 'Їжа'],
    ['Fuel', 'Транспорт'],
    ['Taxi', 'Транспорт'],
    ['Pharmacy', "Здоров'я"],
    ['Clothing', 'Одяг'],
    ['Entertainment', 'Розваги'],
    ['Utilities', 'Комунальні'],
    ['Mobile Phone', "Зв'язок"],
    ['Home Improvement', 'Житло'],
  ])('%s → %s', (apple, app) => {
    expect(categoryHint(apple)).toBe(app)
  })
  it('невідома категорія не дає підказки', () => {
    expect(categoryHint('Other')).toBeNull()
    expect(categoryHint('')).toBeNull()
  })
})

describe('POST /api/ingest', () => {
  const rpc = vi.fn()

  beforeEach(() => {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://db.example/')
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon')
    rpc.mockReset()
    vi.stubGlobal('fetch', rpc)
  })

  const call = (body: unknown, token: string | null = 'secret') =>
    POST(new Request('https://app.example/api/ingest', {
      method: 'POST',
      headers: token ? { authorization: `Bearer ${token}` } : {},
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }))
  const reply = (status: number, body: unknown) => rpc.mockResolvedValueOnce(new Response(JSON.stringify(body), { status }))
  const sent = () => JSON.parse(rpc.mock.calls[0][1].body as string)

  it('передає в базу копійки, магазин, дату і підказку категорії', async () => {
    reply(200, { status: 'created', id: 'e1', category: 'Їжа' })
    const res = await call({ amount: '₴1 250,50', merchant: ' Сільпо ', category: 'Grocery', date: '2026-12-31', card: 'Mono Black' })
    expect(rpc.mock.calls[0][0]).toBe('https://db.example/rest/v1/rpc/ingest_expense')
    expect(sent()).toEqual({ p_token: 'secret', p_amount_kop: 125050, p_merchant: 'Сільпо', p_spent_on: '2026-12-31', p_note: 'Mono Black', p_category_hint: 'Їжа' })
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ status: 'created', amount_kop: 125050, message: 'Записано: 1250.50 ₴ · Їжа' })
  })

  it('без дати бере сьогодні за Києвом (о 23:30 UTC 31 грудня там уже 1 січня)', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-31T23:30:00Z'), toFake: ['Date'] })
    reply(200, { status: 'created', id: 'e1', category: 'Інше' })
    await call({ amount: 100 })
    vi.useRealTimers()
    expect(sent().p_spent_on).toBe('2027-01-01')
  })

  it('ключ можна передати в тілі запиту', async () => {
    reply(200, { status: 'created' })
    await call({ amount: 1, token: 'from-body' }, null)
    expect(sent().p_token).toBe('from-body')
  })

  it('позначає покупку в іншій валюті', async () => {
    reply(200, { status: 'created' })
    await call({ amount: '€12.50' })
    expect(sent().p_note).toBe('⚠ валюта: €12.50')
  })

  it('повтор показує «Вже записано»', async () => {
    reply(200, { status: 'duplicate', id: 'e1', category: null })
    expect((await (await call({ amount: 5 })).json()).message).toBe('Вже записано: 5.00 ₴')
  })

  it.each([
    ['без ключа', { amount: 1 }, null, 401],
    ['незрозуміла сума', { amount: 'abc' }, 'secret', 400],
    ['не JSON', '{oops', 'secret', 400],
  ])('%s → %i, без звернення до бази', async (_, body, token, status) => {
    const res = await call(body, token)
    expect(res.status).toBe(status)
    expect((await res.json()).message).toMatch(/^Помилка: /)
    expect(rpc).not.toHaveBeenCalled()
  })

  it('невірний ключ → 401, інша помилка бази → 502', async () => {
    reply(400, { code: '28000', message: 'invalid token' })
    expect((await call({ amount: 1 })).status).toBe(401)
    reply(500, { message: 'boom' })
    expect((await call({ amount: 1 })).status).toBe(502)
  })

  it('ліміт записів → 429 зі зрозумілим текстом', async () => {
    reply(429, { code: 'PT429', message: 'Забагато записів за годину.' })
    const res = await call({ amount: 1 })
    expect(res.status).toBe(429)
    expect((await res.json()).message).toBe('Помилка: Забагато записів за годину.')
  })

  it('без налаштувань Supabase → 500', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', '')
    vi.stubEnv('SUPABASE_URL', '')
    expect((await call({ amount: 1 })).status).toBe(500)
  })

  it('GET не дозволено', () => {
    expect(GET().status).toBe(405)
  })
})
