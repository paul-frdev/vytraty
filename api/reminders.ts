// Vercel Function: нагадування про регулярні платежі.
//
// GET  /api/reminders — щоденний запуск з Vercel Cron (див. vercel.json):
//      записує списання, що настали, і надсилає push-нагадування.
//      Потрібен CRON_SECRET: Vercel сам додає заголовок Authorization: Bearer <CRON_SECRET>.
// POST /api/reminders — тестове сповіщення на пристрої користувача
//      (Authorization: Bearer <access token сесії Supabase>).
//
// Змінні середовища: SUPABASE_SERVICE_ROLE_KEY, CRON_SECRET, VAPID_PRIVATE_KEY,
// VITE_VAPID_PUBLIC_KEY (або VAPID_PUBLIC_KEY), необов'язково VAPID_SUBJECT.

import { sendNotification, setVapidDetails } from 'web-push'

interface Reminder { user_id: string; title: string; amount_kop: number; next_due: string; days_left: number }
interface Subscription { id: string; user_id: string; endpoint: string; p256dh: string; auth: string }
interface Notice { title: string; body: string; tag: string }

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
  })
  const text = await res.text()
  if (!res.ok) throw new Error(`Supabase ${res.status}: ${text.slice(0, 300)}`)
  return (text ? JSON.parse(text) : null) as T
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

/** Sends each notice to every device of its user; removes subscriptions the push service says are gone. */
async function deliver(items: { userId: string; notice: Notice }[], origin: string): Promise<{ sent: number; failed: number }> {
  if (items.length === 0) return { sent: 0, failed: 0 }
  setVapidDetails(process.env.VAPID_SUBJECT || origin, vapidPublic(), process.env.VAPID_PRIVATE_KEY!)
  const users = [...new Set(items.map((i) => i.userId))]
  const subs = await db<Subscription[]>(`/rest/v1/push_subscriptions?select=id,user_id,endpoint,p256dh,auth&user_id=in.(${users.join(',')})`)
  let sent = 0, failed = 0
  const gone = new Set<string>()
  await Promise.all(items.flatMap((item) => subs.filter((s) => s.user_id === item.userId).map(async (s) => {
    try {
      await sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(item.notice), { TTL: 60 * 60 * 24 })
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
  const result = await deliver(run.reminders.map((r) => ({ userId: r.user_id, notice: notice(r) })), new URL(request.url).origin)
  return json(200, { today: run.today, posted: run.posted, reminders: run.reminders.length, ...result })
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
