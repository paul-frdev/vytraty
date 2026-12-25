import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GET } from '../api/reminders'

const push = vi.hoisted(() => ({ sendNotification: vi.fn(), setVapidDetails: vi.fn() }))
vi.mock('web-push', () => push)

const fetchMock = vi.fn()
const cron = (authorization?: string) => GET(new Request('https://app/api/reminders', { headers: authorization ? { authorization } : {} }))

describe('нагадування: щоденний запуск GET /api/reminders', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock)
    vi.stubEnv('VITE_SUPABASE_URL', 'https://db.example')
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'service')
    vi.stubEnv('VAPID_PRIVATE_KEY', '')
    vi.stubEnv('CRON_SECRET', 'cron')
  })
  afterEach(() => {
    fetchMock.mockReset()
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  })

  it('без CRON_SECRET на сервері → 500, платежі не записуються', async () => {
    vi.stubEnv('CRON_SECRET', '')
    for (const auth of [undefined, 'Bearer ', 'Bearer undefined']) {
      const res = await cron(auth)
      expect(res.status).toBe(500)
      expect((await res.json()).error).toContain('CRON_SECRET')
    }
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('без заголовка або з невірним секретом → 401, платежі не записуються', async () => {
    expect((await cron()).status).toBe(401)
    expect((await cron('Bearer wrong')).status).toBe(401)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('з правильним секретом записує платежі, навіть якщо push ще не налаштовано', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ today: '2026-12-22', reminders: [], posted: 2 })))
    const res = await cron('Bearer cron')
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ posted: 2, push: 'not configured' })
    expect(fetchMock.mock.calls[0][0]).toBe('https://db.example/rest/v1/rpc/recurring_daily_run')
  })
})

describe('підсумки місяця й тижня', () => {
  type Row = { id: string; user_id: string; amount_kop: number; category_id: string | null; spent_on: string; recurring_id?: string; splits?: { category_id: string; amount_kop: number }[] | null }
  let expenses: Row[]
  let today: string
  let reminders: unknown[]
  let failExpenses: boolean
  let endpoints: string[]
  const row = (id: number, amount_kop: number, category_id: string | null, spent_on: string, user_id = 'u1'): Row =>
    ({ id: String(id).padStart(5, '0'), user_id, amount_kop, category_id, spent_on })
  const sent = () => push.sendNotification.mock.calls.map(([sub, body]) => ({ to: sub.endpoint, ...JSON.parse(body) }))
  const plain = (s: string) => s.replace(/\s/g, ' ')

  beforeEach(() => {
    today = '2027-01-01'
    reminders = []
    failExpenses = false
    endpoints = ['https://web.push.apple.com/u1', 'https://web.push.apple.com/u2']
    expenses = [
      row(1, 1_000_000, 'rent', '2026-11-30'),
      row(2, 620_000, 'food', '2026-12-01'),
      row(3, 1_220_000, null, '2026-12-31'),
      row(4, 700_000, 'food', '2026-12-31'),
      row(5, 5_000_000, 'rent', '2027-01-01'),
    ]
    vi.stubEnv('VITE_SUPABASE_URL', 'https://db.example')
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'service')
    vi.stubEnv('VITE_VAPID_PUBLIC_KEY', 'pub')
    vi.stubEnv('VAPID_PRIVATE_KEY', 'priv')
    vi.stubEnv('CRON_SECRET', 'cron')
    push.sendNotification.mockResolvedValue({})
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.stubGlobal('fetch', vi.fn(async (input: string) => {
      const url = new URL(input)
      const p = url.searchParams
      const eq = (k: string) => p.get(k)?.replace(/^eq\./, '')
      const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
      switch (url.pathname.split('/').pop()) {
        case 'recurring_daily_run': return reply({ today, reminders, posted: 0 })
        case 'push_subscriptions': return reply(['u1', 'u2'].map((u, i) => ({ id: u, user_id: u, endpoint: endpoints[i], p256dh: 'k', auth: 'a' })).filter((s) => s.id > (p.get('id')?.replace('gt.', '') ?? '')))
        case 'categories': return reply(eq('id') === 'food' && eq('user_id') ? [{ name: 'Їжа' }] : [])
        case 'expenses': {
          if (failExpenses) return reply({ message: 'timeout' }, 500)
          const [from, to] = p.getAll('spent_on').map((v) => v.replace(/^(gte|lt)\./, ''))
          const after = p.get('id')?.replace('gt.', '') ?? ''
          return reply(expenses.filter((e) => e.user_id === eq('user_id') && e.spent_on >= from && e.spent_on < to && e.id > after).slice(0, 1000))
        }
      }
      throw new Error(`Несподіваний запит: ${input}`)
    }))
  })
  afterEach(() => {
    push.sendNotification.mockReset()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  })

  it('сума за грудень, найбільша категорія і посилання; без витрат не надсилає', async () => {
    expect(await (await cron('Bearer cron')).json()).toMatchObject({ summaries: 1, sent: 1, failed: 0 })
    const [n, ...rest] = sent()
    expect(rest).toEqual([]) // u2 has no expenses
    expect(n.to).toBe('https://web.push.apple.com/u1')
    expect(plain(n.title)).toBe('Грудень: 25 400 ₴')
    expect(plain(n.body)).toBe('Найбільше: Їжа, 13 200 ₴')
    expect(n.url).toBe('/?view=summary&month=2026-12')
  })

  it('поділений чек рахується в кожній своїй категорії', async () => {
    expenses = [{ ...row(1, 900_000, 'rent', '2026-12-05'), splits: [{ category_id: 'food', amount_kop: 500_000 }] }]
    await cron('Bearer cron')
    expect(plain(sent()[0].title)).toBe('Грудень: 9 000 ₴')
    expect(plain(sent()[0].body)).toBe('Найбільше: Їжа, 5 000 ₴')
  })

  it('понад 1000 витрат рахує всі', async () => {
    expenses = Array.from({ length: 1500 }, (_, i) => row(i, 1000, null, '2026-12-10'))
    await cron('Bearer cron')
    expect(plain(sent()[0].title)).toBe('Грудень: 15 000 ₴')
    expect(plain(sent()[0].body)).toBe('Найбільше: Без категорії, 15 000 ₴')
  })

  it('в інші дні не надсилає', async () => {
    today = '2027-01-02'
    expect(await (await cron('Bearer cron')).json()).toMatchObject({ summaries: 0, sent: 0 })
    expect(push.sendNotification).not.toHaveBeenCalled()
  })

  it('помилка підсумку не зупиняє нагадування про платежі', async () => {
    failExpenses = true
    reminders = [{ user_id: 'u1', title: 'Оренда', amount_kop: 900_000, next_due: '2027-01-02', days_left: 1 }]
    const res = await cron('Bearer cron')
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ reminders: 1, summaries: 0, summaryErrors: 2, sent: 1 })
    expect(sent()[0].title).toBe('Скоро платіж: Оренда')
  })

  it('нагадування надсилаються до підсумків', async () => {
    reminders = [{ user_id: 'u1', title: 'Оренда', amount_kop: 900_000, next_due: '2027-01-02', days_left: 1 }]
    await cron('Bearer cron')
    expect(sent().map((n) => plain(n.title))).toEqual(['Скоро платіж: Оренда', 'Грудень: 25 400 ₴'])
    expect(push.sendNotification.mock.calls[0][2]).toMatchObject({ timeout: 10_000 })
  })

  it.each(['https://example.com/x', 'http://web.push.apple.com/x', 'https://web.push.apple.com.example.com/x', 'https://web.push.apple.com:8443/x', 'https://evilpush.apple.com/x', 'щось'])('не надсилає на адресу, що не є push-службою: %s', async (endpoint) => {
    endpoints[0] = endpoint
    expect(await (await cron('Bearer cron')).json()).toMatchObject({ sent: 0, failed: 1 })
    expect(push.sendNotification).not.toHaveBeenCalled()
  })

  it.each(['https://fcm.googleapis.com/fcm/send/x', 'https://updates.push.services.mozilla.com/wpush/v2/x', 'https://wns2-par02p.notify.windows.com/w/?token=x', 'https://web.push.apple.com/x'])('надсилає через %s', async (endpoint) => {
    endpoints[0] = endpoint
    expect(await (await cron('Bearer cron')).json()).toMatchObject({ sent: 1, failed: 0 })
  })

  describe('щопонеділка', () => {
    beforeEach(() => {
      today = '2026-12-21'
      expenses = [
        row(1, 9_000_000, 'rent', '2026-12-06'), // before both weeks
        row(2, 250_000, 'food', '2026-12-07'),
        row(3, 200_000, 'food', '2026-12-13'),
        row(4, 300_000, 'food', '2026-12-14'),
        row(5, 90_000, null, '2026-12-20'),
        row(6, 5_000_000, 'rent', '2026-12-21'), // today
      ]
    })
    const text = async () => { await cron('Bearer cron'); return sent().map((n) => [plain(n.title), plain(n.body)]) }

    it('сума з понеділка до неділі й порівняння з тижнем раніше; без витрат не надсилає', async () => {
      expect(await text()).toEqual([['За тиждень: 3 900 ₴', 'На 600 ₴ менше, ніж тижнем раніше']]) // u2 has no expenses
      expect(sent()[0].url).toBe('/?view=expenses&month=2026-12')
    })

    it('більше, стільки ж і без попереднього тижня', async () => {
      expenses[4].amount_kop = 200_000
      expect(await text()).toEqual([['За тиждень: 5 000 ₴', 'На 500 ₴ більше, ніж тижнем раніше']])
      push.sendNotification.mockClear()
      expenses[4].amount_kop = 150_020 // 20 kopiyky apart: the same in whole hryvnias
      expect(await text()).toEqual([['За тиждень: 4 500 ₴', 'Стільки ж, як тижнем раніше']])
      push.sendNotification.mockClear()
      expenses = expenses.filter((e) => e.spent_on >= '2026-12-14')
      expect(await text()).toEqual([['За тиждень: 4 500 ₴', '14 грудня – 20 грудня']])
    })

    it('з регулярними платежами показує обидві суми, а тижні порівнює без них', async () => {
      const rent = (id: number, spent_on: string): Row => ({ ...row(id, 900_000, 'rent', spent_on), recurring_id: 'r1' })
      expenses.push(rent(7, '2026-12-15'))
      expect(await text()).toEqual([['За тиждень: 12 900 ₴', 'Без регулярних: 3 900 ₴, на 600 ₴ менше, ніж тижнем раніше']])
      push.sendNotification.mockClear()
      expenses[6] = rent(7, '2026-12-08') // only the week before
      expect(await text()).toEqual([['За тиждень: 3 900 ₴', 'Без регулярних: 3 900 ₴, на 600 ₴ менше, ніж тижнем раніше']])
      push.sendNotification.mockClear()
      expenses = [rent(7, '2026-12-08'), rent(8, '2026-12-15')] // nothing else in either week
      expect(await text()).toEqual([['За тиждень: 9 000 ₴', 'Без регулярних: 0 ₴, 14 грудня – 20 грудня']])
    })

    it('понеділок 1-го числа: обидва підсумки, а дотик до тижня відкриває минулий місяць', async () => {
      today = '2027-02-01'
      expenses = [row(1, 100_000, 'food', '2027-01-05'), row(2, 50_000, 'food', '2027-01-31')]
      expect((await text()).map(([title]) => title)).toEqual(['За тиждень: 500 ₴', 'Січень: 1 500 ₴'])
      expect(sent()[0].url).toBe('/?view=expenses&month=2027-01')
      expect(new Set(sent().map((n) => n.tag)).size).toBe(2)
    })
  })
})
