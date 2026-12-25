// Vercel Function: нагадування про регулярні платежі.
//
// GET  /api/reminders — щоденний запуск з Vercel Cron (див. vercel.json):
//      записує списання, що настали, і надсилає push-нагадування;
//      щопонеділка ще й підсумок минулого тижня, 1-го числа — минулого місяця.
//      Потрібен CRON_SECRET: Vercel сам додає заголовок Authorization: Bearer <CRON_SECRET>.
// POST /api/reminders — тестове сповіщення на пристрої користувача
//      (Authorization: Bearer <access token сесії Supabase>).
//
// Змінні середовища: SUPABASE_SERVICE_ROLE_KEY, CRON_SECRET, VAPID_PRIVATE_KEY,
// VITE_VAPID_PUBLIC_KEY (або VAPID_PUBLIC_KEY), необов'язково VAPID_SUBJECT.

import { sendNotification, setVapidDetails } from 'web-push'

interface Reminder { user_id: string; title: string; amount_kop: number; next_due: string; days_left: number }
interface Subscription { id: string; user_id: string; endpoint: string; p256dh: string; auth: string }
interface Notice { title: string; body: string; tag: string; url?: string } // url: what a tap opens; public/push-sw.js opens «Регулярні платежі» without it
interface Spent { id: string; amount_kop: number; category_id: string | null; recurring_id: string | null; splits?: { category_id: string; amount_kop: number }[] | null }

const TIMEOUT_MS = 20_000
const PUSH_TIMEOUT_MS = 10_000
// Push services of the browsers: Chrome and other Chromium ones, Firefox, Safari, Edge. Nothing is sent to any other address.
const PUSH_HOSTS = /^(fcm\.googleapis\.com|android\.googleapis\.com|jmt17\.google\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*notify\.windows\.com)$/

const supabaseUrl = () => (process.env.VITE_SUPABASE_URL ?? process.env.SUPABASE_URL ?? '').replace(/\/$/, '')
const anonKey = () => process.env.VITE_SUPABASE_ANON_KEY ?? process.env.SUPABASE_ANON_KEY ?? ''
const serviceKey = () => process.env.SUPABASE_SERVICE_ROLE_KEY ?? ''
const vapidPublic = () => process.env.VITE_VAPID_PUBLIC_KEY ?? process.env.VAPID_PUBLIC_KEY ?? ''

function json(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8' } })
}

function missingEnv(): string | null {
  const missing = [
    !supabaseUrl() && 'VITE_SUPABASE_URL',
    !serviceKey() && 'SUPABASE_SERVICE_ROLE_KEY',
    !vapidPublic() && 'VITE_VAPID_PUBLIC_KEY',
    !process.env.VAPID_PRIVATE_KEY && 'VAPID_PRIVATE_KEY',
  ].filter(Boolean)
  return missing.length ? `Сервер не налаштовано: немає ${missing.join(', ')}.` : null
}

async function db<T>(path: string, init: RequestInit = {}): Promise<T> {
  const key = serviceKey()
  const res = await fetch(`${supabaseUrl()}${path}`, {
    ...init,
    headers: { apikey: key, authorization: `Bearer ${key}`, 'content-type': 'application/json', ...init.headers },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  const text = await res.text()
  if (!res.ok) throw new Error(`Supabase ${res.status}: ${text.slice(0, 300)}`)
  return (text ? JSON.parse(text) : null) as T
}

/** Reads a list page by page, by id: Supabase returns at most 1000 rows at once. */
async function dbAll<T extends { id: string }>(path: string): Promise<T[]> {
  const rows: T[] = []
  for (;;) {
    const page = await db<T[]>(`${path}&order=id&limit=1000${rows.length ? `&id=gt.${rows[rows.length - 1].id}` : ''}`)
    rows.push(...page)
    if (page.length < 1000) return rows
  }
}

const money = new Intl.NumberFormat('uk-UA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const day = new Intl.DateTimeFormat('uk-UA', { day: 'numeric', month: 'long', timeZone: 'UTC' })

function when(r: Reminder): string {
  if (r.days_left === 0) return 'сьогодні'
  if (r.days_left === 1) return 'завтра'
  return `${day.format(new Date(`${r.next_due}T00:00:00Z`))} (через ${r.days_left} дн.)`
}

function notice(r: Reminder): Notice {
  return {
    title: `Скоро платіж: ${r.title}`,
    body: `${money.format(r.amount_kop / 100)} ₴ спишеться ${when(r)}. Витрата запишеться сама.`,
    tag: `recurring-${r.title}-${r.next_due}`,
  }
}

const whole = new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 0 })
const monthName = new Intl.DateTimeFormat('uk-UA', { month: 'long', timeZone: 'UTC' })

/** All expenses of a user dated in [from, to). */
function expensesBetween(userId: string, from: string, to: string): Promise<Spent[]> {
  // '*' because `splits` exists only after migration 0011, and naming it would fail before that.
  return dbAll<Spent>(`/rest/v1/expenses?select=*&user_id=eq.${userId}&spent_on=gte.${from}&spent_on=lt.${to}`)
}

/** «Грудень: 18 400 ₴. Найбільше: Їжа, 6 200 ₴» for the month before `today` (the 1st); null when nothing was spent. */
async function monthSummary(userId: string, today: string): Promise<Notice | null> {
  const [y, m] = today.split('-').map(Number)
  const first = new Date(Date.UTC(y, m - 2, 1))
  const from = first.toISOString().slice(0, 10)
  const spent = await expensesBetween(userId, from, today)
  if (spent.length === 0) return null

  const byCategory = new Map<string | null, number>()
  const add = (id: string | null, kop: number) => byCategory.set(id, (byCategory.get(id) ?? 0) + kop)
  for (const e of spent) {
    // A split receipt counts in each of its categories, like in src/lib/splits.ts.
    add(e.category_id, e.amount_kop)
    for (const p of e.splits ?? []) { add(p.category_id, p.amount_kop); add(e.category_id, -p.amount_kop) }
  }
  const [topId, topKop] = [...byCategory].sort((a, b) => b[1] - a[1])[0]
  const names = topId ? await db<{ name: string }[]>(`/rest/v1/categories?select=name&id=eq.${topId}&user_id=eq.${userId}`) : []
  const hryvnias = (kop: number) => `${whole.format(kop / 100)} ₴`
  const month = monthName.format(first)
  return {
    title: `${month.charAt(0).toUpperCase()}${month.slice(1)}: ${hryvnias(spent.reduce((s, e) => s + e.amount_kop, 0))}`,
    body: `Найбільше: ${names[0]?.name ?? 'Без категорії'}, ${hryvnias(topKop)}`,
    tag: `month-${from.slice(0, 7)}`,
    url: `/?view=summary&month=${from.slice(0, 7)}`,
  }
}

/**
 * «За тиждень: 12 900 ₴. Без регулярних: 3 900 ₴, на 600 ₴ менше, ніж тижнем раніше» for the seven days before `today` (a Monday);
 * null when nothing was spent. Weeks are compared without recurring payments, so rent does not hide the difference.
 */
async function weekSummary(userId: string, today: string): Promise<Notice | null> {
  const daysAgo = (n: number) => new Date(Date.parse(`${today}T00:00:00Z`) - n * 86_400_000)
  const iso = (d: Date) => d.toISOString().slice(0, 10)
  const from = iso(daysAgo(7))
  const week = await expensesBetween(userId, from, today)
  if (week.length === 0) return null
  const before = await expensesBetween(userId, iso(daysAgo(14)), from)

  const sum = (rows: Spent[]) => rows.reduce((s, e) => s + e.amount_kop, 0)
  const own = (rows: Spent[]) => rows.filter((e) => !e.recurring_id)
  const hryvnias = (n: number) => `${whole.format(n)} ₴`
  // Rounded first, so the difference always matches the two sums as they are shown.
  const total = Math.round(sum(week) / 100)
  const ownTotal = Math.round(sum(own(week)) / 100)
  const diff = ownTotal - Math.round(sum(own(before)) / 100)
  const compared = diff === 0 ? 'стільки ж, як тижнем раніше' : `на ${hryvnias(Math.abs(diff))} ${diff < 0 ? 'менше' : 'більше'}, ніж тижнем раніше`
  // Nothing to compare with (the first week of use, or a break): the dates instead.
  const dates = `${day.format(daysAgo(7))} – ${day.format(daysAgo(1))}`
  const parts = [
    // Also when only the week before had recurring payments: it tells what is compared.
    ...([...week, ...before].some((e) => e.recurring_id) ? [`без регулярних: ${hryvnias(ownTotal)}`] : []),
    own(before).length ? compared : dates,
  ]
  const text = parts.join(', ')
  const body = text.charAt(0).toUpperCase() + text.slice(1)
  return {
    title: `За тиждень: ${hryvnias(total)}`,
    body,
    tag: `week-${from}`,
    // The month of the week's last day: on Monday the 1st the current month is still empty.
    url: `/?view=expenses&month=${iso(daysAgo(1)).slice(0, 7)}`,
  }
}

/**
 * On Mondays last week's summary, on the 1st last month's, for everyone with notifications on.
 * A failure of one summary does not stop the others.
 */
async function summariesFor(today: string): Promise<{ items: { userId: string; notice: Notice }[]; errors: string[] }> {
  const due = [
    ...(new Date(`${today}T00:00:00Z`).getUTCDay() === 1 ? [weekSummary] : []),
    ...(today.endsWith('-01') ? [monthSummary] : []),
  ]
  if (due.length === 0) return { items: [], errors: [] }
  const items: { userId: string; notice: Notice }[] = []
  const errors: string[] = []
  try {
    const subs = await dbAll<{ id: string; user_id: string }>('/rest/v1/push_subscriptions?select=id,user_id')
    for (const userId of new Set(subs.map((s) => s.user_id))) {
      for (const summary of due) {
        try {
          const n = await summary(userId, today)
          if (n) items.push({ userId, notice: n })
        } catch (e) {
          errors.push((e as Error).message)
        }
      }
    }
  } catch (e) {
    errors.push((e as Error).message)
  }
  return { items, errors }
}

function isPushService(endpoint: string): boolean {
  try {
    const u = new URL(endpoint)
    return u.protocol === 'https:' && PUSH_HOSTS.test(u.hostname) && u.port === ''
  } catch {
    return false
  }
}

/** Sends each notice to every device of its user; removes subscriptions the push service says are gone. */
async function deliver(items: { userId: string; notice: Notice }[], origin: string): Promise<{ sent: number; failed: number }> {
  if (items.length === 0) return { sent: 0, failed: 0 }
  setVapidDetails(process.env.VAPID_SUBJECT || origin, vapidPublic(), process.env.VAPID_PRIVATE_KEY!)
  const users = [...new Set(items.map((i) => i.userId))]
  const subs = await dbAll<Subscription>(`/rest/v1/push_subscriptions?select=id,user_id,endpoint,p256dh,auth&user_id=in.(${users.join(',')})`)
  let sent = 0, failed = 0
  const gone = new Set<string>()
  await Promise.all(items.flatMap((item) => subs.filter((s) => s.user_id === item.userId).map(async (s) => {
    if (!isPushService(s.endpoint)) { failed++; return }
    try {
      await sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(item.notice), { TTL: 60 * 60 * 24, timeout: PUSH_TIMEOUT_MS })
      sent++
    } catch (e) {
      failed++
      const code = (e as { statusCode?: number }).statusCode
      if (code === 404 || code === 410) gone.add(s.id)
    }
  })))
  if (gone.size) await db(`/rest/v1/push_subscriptions?id=in.(${[...gone].join(',')})`, { method: 'DELETE' })
  return { sent, failed }
}

export async function GET(request: Request): Promise<Response> {
  const secret = process.env.CRON_SECRET
  // Без секрету адреса була б відкрита для всіх, тому запуск не виконується, доки його не задано.
  if (!secret) return json(500, { error: 'Сервер не налаштовано: немає CRON_SECRET.' })
  if (request.headers.get('authorization') !== `Bearer ${secret}`) return json(401, { error: 'unauthorized' })
  if (!supabaseUrl() || !serviceKey()) return json(500, { error: 'Сервер не налаштовано: немає SUPABASE_SERVICE_ROLE_KEY.' })

  // Records due payments even when push is not set up yet.
  const run = await db<{ today: string; reminders: Reminder[]; posted: number }>('/rest/v1/rpc/recurring_daily_run', { method: 'POST', body: '{}' })
  if (missingEnv()) return json(200, { ...run, push: 'not configured' })
  const origin = new URL(request.url).origin
  // Reminders go first: they are already marked as sent in the database, so a slow summary must not lose them.
  const reminded = await deliver(run.reminders.map((r) => ({ userId: r.user_id, notice: notice(r) })), origin)
  // After the due payments are recorded, so one dated the last day of the week or month is in its summary.
  const summaries = await summariesFor(run.today)
  if (summaries.errors.length) console.error('Підсумок не надіслано:', summaries.errors.join('; '))
  const summarized = await deliver(summaries.items, origin)
  const result = { sent: reminded.sent + summarized.sent, failed: reminded.failed + summarized.failed }
  return json(200, { today: run.today, posted: run.posted, reminders: run.reminders.length, summaries: summaries.items.length, ...(summaries.errors.length ? { summaryErrors: summaries.errors.length } : {}), ...result })
}

export async function POST(request: Request): Promise<Response> {
  const problem = missingEnv()
  if (problem) return json(500, { error: problem })
  const auth = request.headers.get('authorization') ?? ''
  const userRes = await fetch(`${supabaseUrl()}/auth/v1/user`, { headers: { apikey: anonKey() || serviceKey(), authorization: auth } })
  if (!userRes.ok) return json(401, { error: 'Увійдіть знову.' })
  const user = (await userRes.json()) as { id: string }
  const result = await deliver([{ userId: user.id, notice: { title: 'Витрати', body: 'Сповіщення працюють. Так виглядатиме нагадування про платіж.', tag: 'test' } }], new URL(request.url).origin)
  if (result.sent === 0) return json(404, { error: 'Не знайдено жодного пристрою з увімкненими сповіщеннями.', ...result })
  return json(200, result)
}
