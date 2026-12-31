import { createHash } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const push = vi.hoisted(() => ({ sendNotification: vi.fn(), setVapidDetails: vi.fn() }))
vi.mock('web-push', () => push)
const fake = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import('./fakeSupabase').createFakeSupabase> }))
vi.mock('../src/lib/supabase', async () => {
  const { createFakeSupabase } = await import('./fakeSupabase')
  fake.db = createFakeSupabase()
  return { supabase: fake.db.client, isConfigured: true }
})

const { GET, POST } = await import('../api/backup')
const { fetchBackup, importRows, parseBackupJson, rowsFromBackup } = await import('../src/lib/backup')

const ME = '11111111-1111-1111-1111-111111111111'
const OTHER = '22222222-2222-2222-2222-222222222222'
type Row = Record<string, unknown> & { id: string; user_id: string }

let tables: Record<string, Row[]>
let files: Map<string, Buffer>
let isPrivate: boolean
let maxRows: number
let githubStatus: number | null // every GitHub request answers with this error
let corrupt: boolean
let requests: { url: string; method: string }[]

const sha = (b: Buffer) => createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex')
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

/** Supabase REST and the GitHub contents API, as far as api/backup.ts uses them. */
async function server(input: string, init: RequestInit = {}): Promise<Response> {
  const url = new URL(input)
  const method = init.method ?? 'GET'
  const auth = new Headers(init.headers).get('authorization')
  requests.push({ url: input, method })
  if (url.host === 'db.example') {
    if (url.pathname === '/auth/v1/user') return auth === 'Bearer my-session' ? reply({ id: ME, email: 'Me@example.com' }) : auth === 'Bearer other-session' ? reply({ id: OTHER, email: 'other@example.com' }) : reply({}, 401)
    if (url.pathname === '/auth/v1/admin/users') return auth === 'Bearer service' ? reply({ users: url.searchParams.get('page') === '1' ? [{ id: OTHER, email: 'other@example.com' }, { id: ME, email: 'me@example.com' }] : [] }) : reply({}, 401)
    if (!(url.pathname.replace('/rest/v1/', '') in tables)) return reply({ code: 'PGRST205' }, 404) // a migration not run yet
    const after = url.searchParams.get('id')?.replace('gt.', '') ?? ''
    const rows = (tables[url.pathname.replace('/rest/v1/', '')] ?? [])
      .filter((r) => auth === 'Bearer service' || (auth === 'Bearer my-session' && r.user_id === ME))
      .filter((r) => `eq.${r.user_id}` === url.searchParams.get('user_id') && r.id > after).sort((a, b) => (a.id < b.id ? -1 : 1))
    return reply(rows.slice(0, maxRows))
  }
  if (auth !== 'Bearer gh-token') return reply({}, 401)
  if (githubStatus) return reply({}, githubStatus)
  const path = url.pathname.replace('/repos/me/copies', '')
  if (path === '') return reply({ private: isPrivate })
  const name = path.replace('/contents/', '')
  if (method === 'PUT') {
    const body = JSON.parse(String(init.body)) as { content: string; sha?: string }
    const old = files.get(name)
    if (old && body.sha !== sha(old)) return reply({}, 409)
    const bytes = Buffer.from(body.content, 'base64')
    files.set(name, bytes)
    return reply({ content: { sha: corrupt ? 'other' : sha(bytes) } }, old ? 200 : 201)
  }
  const inside = [...files].filter(([p]) => p.startsWith(`${name}/`))
  if (inside.length === 0) return reply({}, 404)
  return reply(inside.map(([p, b]) => ({ name: p.split('/')[1], path: p, sha: sha(b) })))
}

const cron = (authorization = 'Bearer cron') => GET(new Request('https://app/api/backup', { headers: { authorization } }))
const post = (action: string, token = 'my-session') => POST(new Request('https://app/api/backup', { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: JSON.stringify({ action }) }))
const writes = () => requests.filter((r) => r.method === 'PUT')

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-24T04:00:00Z'), toFake: ['Date'] })
  const common = { user_id: ME, created_at: '2026-12-01T10:00:00Z', updated_at: 'x' }
  tables = {
    categories: [
      { ...common, id: 'c1', name: 'Їжа', icon: '🍎', color: '#0f766e', sort_order: 1, archived: false },
      { ...common, id: 'c2', name: 'Подарунки', icon: null, color: '#123456', sort_order: 2, archived: false },
      { ...common, id: 'c3', name: 'Старе', icon: null, color: null, sort_order: 3, archived: true },
      { ...common, id: 'c9', user_id: OTHER, name: 'Чуже', icon: null, color: null, sort_order: 1, archived: false },
    ],
    expenses: [
      { ...common, id: 'e1', amount_kop: 800, category_id: 'c1', spent_on: '2026-12-03', period_end: null, comment: 'Метро', icon: null, splits: [{ category_id: 'c2', amount_kop: 300 }], recurring_id: null },
      { ...common, id: 'e2', amount_kop: 800, category_id: 'c1', spent_on: '2026-12-03', period_end: null, comment: 'Метро', icon: null, recurring_id: null },
      { ...common, id: 'e0', user_id: OTHER, amount_kop: 777, category_id: 'c9', spent_on: '2026-12-03', period_end: null, comment: 'Чуже', icon: null, recurring_id: null },
      { ...common, id: 'e3', amount_kop: 1500000, category_id: 'c1', spent_on: '2026-12-01', period_end: '2026-12-31', comment: 'Оренда «дім»\n☕', icon: '🏠', recurring_id: 'r1' },
    ],
    budgets: [{ ...common, id: 'b1', category_id: 'c2', monthly_limit_kop: 50000, warn_at_percent: 80, period: 'week' }],
    planned_expenses: [{ ...common, id: 'p1', title: 'Подарунки', amount_kop: 200000, category_id: 'c1', due_date: '2026-12-31' }],
    income: [{ ...common, id: 'i1', source: 'Зарплата', amount_kop: 2400000, comment: null, received_on: '2026-12-05', regular_id: 'g1' }, { ...common, id: 'i2', user_id: OTHER, source: 'Чуже', amount_kop: 1, comment: null, received_on: '2026-12-05', regular_id: null }],
    regular_income: [{ ...common, id: 'g1', source: 'Зарплата', amount_kop: 2400000, comment: null, start_date: '2026-12-05', occurrences: 1, next_due: '2027-01-05' }],
    recurring_payments: [{ ...common, id: 'r1', title: 'Оренда', amount_kop: 1500000, category_id: 'c1', frequency: 'monthly', start_date: '2026-12-01', occurrences: 1, next_due: '2027-01-01', remind_days_before: 2, reminded_for: null, active: true }],
    push_subscriptions: [{ ...common, id: 'p1', endpoint: 'https://push', p256dh: 'k', auth: 'a' }],
  }
  files = new Map(); isPrivate = true; maxRows = 1000; githubStatus = null; corrupt = false; requests = []
  fake.db.reset()
  vi.stubGlobal('fetch', server)
  vi.stubEnv('VITE_SUPABASE_URL', 'https://db.example')
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon')
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'service')
  vi.stubEnv('CRON_SECRET', 'cron')
  vi.stubEnv('BACKUP_EMAIL', 'me@example.com')
  vi.stubEnv('BACKUP_GITHUB_REPO', 'me/copies')
  vi.stubEnv('BACKUP_GITHUB_TOKEN', 'gh-token')
  vi.stubEnv('VITE_VAPID_PUBLIC_KEY', 'pub')
  vi.stubEnv('VAPID_PRIVATE_KEY', 'priv')
})
afterEach(() => {
  vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.clearAllMocks()
})

describe('автоматична копія: щоденний запуск', () => {
  it('без CRON_SECRET → 500, з невірним → 401, нічого не читається', async () => {
    expect((await cron('Bearer wrong')).status).toBe(401)
    vi.stubEnv('CRON_SECRET', '')
    expect((await cron('Bearer ')).status).toBe(500)
    expect(requests).toEqual([])
  })

  it('ще не налаштовано → нічого не робить і не вважає це помилкою', async () => {
    vi.stubEnv('BACKUP_GITHUB_TOKEN', '')
    const res = await cron()
    expect([res.status, await res.json()]).toEqual([200, { backup: 'not configured' }])
    expect(requests).toEqual([])
  })

  it('копія відновлюється в порожній акаунт без втрат', async () => {
    maxRows = 2 // Supabase may return fewer rows than asked
    const res = await cron()
    expect(await res.json()).toEqual({ backup: 'saved' })
    expect([...files.keys()]).toEqual([`${ME}/vytraty-2026-12-24.json`])

    const text = [...files.values()][0].toString('utf8')
    expect(text).not.toContain('Чуже')
    const file = parseBackupJson(text)
    await importRows(rowsFromBackup(file), file)
    const back = await fetchBackup()
    expect(back.expenses.filter((e) => e.recurring_id).map((e) => [e.amount_kop, e.recurring_id])).toEqual([[1500000, back.recurring![0].id]])
    const name = (id: string | null) => back.categories.find((c) => c.id === id)?.name
    expect(back.categories.map((c) => [c.name, c.icon, c.color, c.archived]).sort()).toEqual([['Подарунки', null, '#123456', false], ['Старе', null, expect.any(String), true], ['Їжа', '🍎', '#0f766e', false]].sort())
    expect(back.expenses.map((e) => [e.spent_on, e.amount_kop, name(e.category_id), e.comment, e.period_end, e.icon])).toEqual([
      ['2026-12-01', 1500000, 'Їжа', 'Оренда «дім»\n☕', '2026-12-31', '🏠'],
      ['2026-12-03', 800, 'Їжа', 'Метро', null, undefined],
      ['2026-12-03', 800, 'Їжа', 'Метро', null, undefined],
    ])
    expect(back.expenses.flatMap((e) => e.splits ?? []).map((p) => [name(p.category_id), p.amount_kop])).toEqual([['Подарунки', 300]])
    expect(back.budgets.map((b) => [name(b.category_id), b.monthly_limit_kop, b.period])).toEqual([['Подарунки', 50000, 'week']])
    expect(back.recurring).toMatchObject([{ title: 'Оренда', occurrences: 1, next_due: '2027-01-01' }])
    expect(back.planned).toMatchObject([{ title: 'Подарунки', amount_kop: 200000, due_date: '2026-12-31' }])
    expect(back.income).toMatchObject([{ source: 'Зарплата', amount_kop: 2400000, received_on: '2026-12-05', regular_id: back.regular_income![0].id }])
    expect(back.regular_income).toMatchObject([{ occurrences: 1, next_due: '2027-01-05' }])
  })

  it('нова копія лише через 7 днів, попередні залишаються', async () => {
    await cron()
    vi.setSystemTime(new Date('2026-12-30T04:00:00Z'))
    expect(await (await cron()).json()).toEqual({ backup: 'fresh' })
    vi.setSystemTime(new Date('2026-12-31T04:00:00Z'))
    expect(await (await cron()).json()).toEqual({ backup: 'saved' })
    expect([...files.keys()]).toEqual([`${ME}/vytraty-2026-12-24.json`, `${ME}/vytraty-2026-12-31.json`])
  })

  it('у публічний репозиторій не пише', async () => {
    isPrivate = false
    const res = await cron()
    expect(res.status).toBe(502)
    expect((await res.json()).error).toContain('публічний')
    expect(writes()).toEqual([])
  })

  it('немає акаунта з BACKUP_EMAIL → зрозуміла помилка', async () => {
    vi.stubEnv('BACKUP_EMAIL', 'nobody@example.com')
    expect((await (await cron()).json()).error).toContain('BACKUP_EMAIL')
    expect(writes()).toEqual([])
  })

  it('пошкоджений запис → помилка, а не «збережено»', async () => {
    corrupt = true
    expect((await cron()).status).toBe(502)
  })

  it('про невдачу сповіщає раз на тиждень, у понеділок', async () => {
    githubStatus = 401
    const res = await cron() // Thursday
    expect((await res.json()).error).toContain('BACKUP_GITHUB_TOKEN')
    expect(push.sendNotification).not.toHaveBeenCalled()
    vi.setSystemTime(new Date('2026-12-28T04:00:00Z'))
    await cron()
    expect(push.sendNotification).toHaveBeenCalledTimes(1)
  })
})

describe('автоматична копія: запит із застосунку', () => {
  it('без сесії → 401, у GitHub нічого не надсилається', async () => {
    expect((await post('run', 'stranger')).status).toBe(401)
    expect(requests.every((r) => r.url.startsWith('https://db.example/auth/'))).toBe(true)
  })

  it('інший акаунт не бачить копій і не доходить до GitHub', async () => {
    for (const action of ['status', 'run']) expect(await (await post(action, 'other-session')).json()).toEqual({ configured: false })
    expect(requests.some((r) => r.url.includes('api.github.com'))).toBe(false)
  })

  it('показує, що не налаштовано, а потім дату останньої копії', async () => {
    vi.stubEnv('BACKUP_GITHUB_REPO', '')
    expect(await (await post('status')).json()).toEqual({ configured: false })
    vi.stubEnv('BACKUP_GITHUB_REPO', 'me/copies')
    expect(await (await post('status')).json()).toMatchObject({ configured: true, last: null })
    expect(writes()).toEqual([])
    expect(await (await post('run')).json()).toMatchObject({ last: '2026-12-24' })
    expect(await (await post('status')).json()).toMatchObject({ last: '2026-12-24' })
  })

  it('двічі за день замінює файл того ж дня', async () => {
    await post('run')
    tables.expenses = tables.expenses.filter((e) => e.id !== 'e1')
    expect((await post('run')).status).toBe(200)
    expect(files.size).toBe(1)
    expect(parseBackupJson([...files.values()][0].toString()).expenses).toHaveLength(2)
  })

  it('до міграцій 0013 і 0015 копія робиться без планів і надходжень, а без інших таблиць не робиться', async () => {
    delete tables.planned_expenses
    delete tables.income
    delete tables.regular_income
    expect((await cron()).status).toBe(200)
    expect(writes()).toHaveLength(1)
    files.clear()
    delete tables.budgets
    expect((await cron()).status).not.toBe(200)
    expect(writes()).toHaveLength(1)
  })
})
