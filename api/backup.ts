// Vercel Function: автоматична резервна копія в окремий приватний репозиторій GitHub.
//
// GET  /api/backup — щоденний запуск з Vercel Cron (див. vercel.json). Робить копію, якщо останній
//      7 днів або більше: так пропущений чи невдалий запуск повториться вже наступного дня.
//      Потрібні CRON_SECRET (Vercel сам додає Authorization: Bearer <CRON_SECRET>) і SUPABASE_SERVICE_ROLE_KEY.
// POST /api/backup — для користувача (Authorization: Bearer <access token сесії Supabase>), з правами користувача (RLS).
//      Тіло { "action": "status" } повертає дату останньої копії, { "action": "run" } робить копію зараз.
//
// Файл <id користувача>/vytraty-РРРР-ММ-ДД.json має той самий формат, що й «Експорт JSON» (src/lib/backup.ts),
// тож відновлюється через Налаштування → Резервна копія → Імпорт.
//
// Копіюється лише один акаунт: той, чия адреса в BACKUP_EMAIL.
// Змінні середовища: BACKUP_EMAIL, BACKUP_GITHUB_REPO (власник/назва), BACKUP_GITHUB_TOKEN (Contents: Read and write лише для
// цього репозиторію). Відповіді й помилки не містять самих витрат: вони потрапляють у журнал Vercel.

import { createHash } from 'node:crypto'
import { sendNotification, setVapidDetails } from 'web-push'

type Row = Record<string, unknown> & { id: string }
interface Copy { date: string; path: string; sha: string }

const EVERY_DAYS = 7
const TIMEOUT_MS = 20_000

const supabaseUrl = () => (process.env.VITE_SUPABASE_URL ?? process.env.SUPABASE_URL ?? '').replace(/\/$/, '')
const anonKey = () => process.env.VITE_SUPABASE_ANON_KEY ?? process.env.SUPABASE_ANON_KEY ?? ''
const serviceKey = () => process.env.SUPABASE_SERVICE_ROLE_KEY ?? ''
const repo = () => (process.env.BACKUP_GITHUB_REPO ?? '').trim()
const githubToken = () => (process.env.BACKUP_GITHUB_TOKEN ?? '').trim()
const ownerEmail = () => (process.env.BACKUP_EMAIL ?? '').trim().toLowerCase()
const configured = () => !!repo() && !!githubToken() && !!ownerEmail()
const isOwner = (email?: string) => !!email && email.toLowerCase() === ownerEmail()

/** An error whose text is safe and useful to show to the person. */
class BackupError extends Error {}

function json(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8' } })
}

const kyivDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Kyiv', year: 'numeric', month: '2-digit', day: '2-digit' })
const today = () => kyivDate.format(new Date())
const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000)

/* ---------- Дані з Supabase ---------- */

interface Access { apikey: string; authorization: string }

async function readTable(table: string, userId: string, access: Access, optional = false): Promise<Row[]> {
  const rows: Row[] = []
  // Pages by id until an empty one, so that the «Max rows» setting in Supabase cannot cut the copy short.
  for (let after = ''; ;) {
    const res = await fetch(`${supabaseUrl()}/rest/v1/${table}?select=*&user_id=eq.${userId}&order=id&limit=1000${after && `&id=gt.${after}`}`, { headers: { ...access }, signal: AbortSignal.timeout(TIMEOUT_MS) })
    if (optional && res.status === 404) return [] // the table's migration has not been run yet
    if (!res.ok) throw new BackupError(`Не вдалося прочитати дані з бази (${table}, ${res.status}).`)
    const page = (await res.json()) as Row[]
    if (page.length === 0) return rows
    rows.push(...page)
    after = page[page.length - 1].id
  }
}

const pick = (columns: string[]) => (row: Row) => Object.fromEntries(columns.map((c) => [c, row[c] ?? null]))

// Their migrations (0013, 0015) may not have been run yet.
const OPTIONAL_TABLES = new Set(['planned_expenses', 'income', 'regular_income'])

/** The same file as «Експорт JSON» in the app. */
async function backupFile(userId: string, access: Access): Promise<string> {
  const [categories, expenses, budgets, recurring, planned, income, regularIncome] = await Promise.all(['categories', 'expenses', 'budgets', 'recurring_payments', 'planned_expenses', 'income', 'regular_income'].map((t) => readTable(t, userId, access, OPTIONAL_TABLES.has(t))))
  const expense = pick(['id', 'amount_kop', 'category_id', 'spent_on', 'period_end', 'comment', 'created_at'])
  return JSON.stringify({
    app: 'vytraty',
    version: 1,
    exported_at: new Date().toISOString(),
    categories: categories.map(pick(['id', 'name', 'icon', 'color', 'sort_order', 'archived'])),
    expenses: expenses
      .sort((a, b) => String(a.spent_on).localeCompare(String(b.spent_on)) || String(a.created_at).localeCompare(String(b.created_at)))
      .map((e) => ({ ...expense(e), ...(e.icon ? { icon: e.icon } : {}), ...(Array.isArray(e.splits) && e.splits.length ? { splits: e.splits } : {}), ...(e.recurring_id ? { recurring_id: e.recurring_id } : {}) })),
    budgets: budgets.map((b) => ({ ...pick(['id', 'category_id', 'monthly_limit_kop', 'warn_at_percent'])(b), ...(b.period === 'week' ? { period: b.period } : {}) })),
    recurring: recurring.map(pick(['id', 'title', 'amount_kop', 'category_id', 'frequency', 'start_date', 'occurrences', 'next_due', 'remind_days_before', 'active'])),
    planned: planned.map(pick(['id', 'title', 'amount_kop', 'category_id', 'due_date'])),
    income: income.map(pick(['id', 'source', 'amount_kop', 'comment', 'received_on', 'regular_id'])),
    regular_income: regularIncome.map(pick(['id', 'source', 'amount_kop', 'comment', 'start_date', 'occurrences', 'next_due'])),
  }, null, 2)
}

/* ---------- GitHub ---------- */

async function github(path: string, init: RequestInit = {}): Promise<Response> {
  const res = await fetch(`https://api.github.com/repos/${repo()}${path}`, {
    ...init,
    headers: { authorization: `Bearer ${githubToken()}`, accept: 'application/vnd.github+json', 'user-agent': 'vytraty-backup', 'content-type': 'application/json' },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  if (res.status === 401) throw new BackupError('GitHub не приймає ключ: він недійсний або закінчився. Створіть новий і замініть BACKUP_GITHUB_TOKEN у Vercel.')
  return res
}

/** Copies must never land in a public repository, so this is checked before every write. */
async function requirePrivateRepo(): Promise<void> {
  const res = await github('')
  if (res.status === 404) throw new BackupError('Репозиторій для копій не знайдено або ключ не має до нього доступу. Перевірте BACKUP_GITHUB_REPO і BACKUP_GITHUB_TOKEN у Vercel.')
  if (!res.ok) throw new BackupError(`GitHub не відповів як слід (${res.status}).`)
  if (((await res.json()) as { private?: boolean }).private !== true) throw new BackupError('Репозиторій для копій публічний, тому копію не збережено. Зробіть його приватним.')
}

/** Copies of one user, oldest first. */
async function listCopies(userId: string): Promise<Copy[]> {
  const res = await github(`/contents/${userId}`)
  if (res.status === 404) return []
  if (!res.ok) throw new BackupError(`Не вдалося прочитати список копій (${res.status}).`)
  const files = (await res.json()) as { name: string; path: string; sha: string }[]
  return files
    .flatMap((f) => { const date = /^vytraty-(\d{4}-\d{2}-\d{2})\.json$/.exec(f.name)?.[1]; return date ? [{ date, path: f.path, sha: f.sha }] : [] })
    .sort((a, b) => a.date.localeCompare(b.date))
}

async function saveCopy(userId: string, content: string, copies: Copy[]): Promise<void> {
  const date = today()
  const bytes = Buffer.from(content, 'utf8')
  const res = await github(`/contents/${userId}/vytraty-${date}.json`, {
    method: 'PUT',
    body: JSON.stringify({ message: `Резервна копія ${date}`, content: bytes.toString('base64'), sha: copies.find((c) => c.date === date)?.sha }),
  })
  if (res.status === 403 || res.status === 404) throw new BackupError('Ключ GitHub не має права записувати. Потрібен дозвіл Contents: Read and write.')
  if (!res.ok) throw new BackupError(`GitHub не зберіг копію (${res.status}).`)
  // GitHub returns the hash of what it stored: compare it with the hash of what was sent.
  const saved = ((await res.json()) as { content?: { sha?: string } }).content?.sha
  const expected = createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex')
  if (saved !== expected) throw new BackupError('GitHub зберіг копію з помилкою. Спробуйте ще раз.')
}

const problemText = (e: unknown) => (e instanceof BackupError ? e.message : 'Не вдалося зробити копію: немає зв\'язку з базою або GitHub.')

/* ---------- Сповіщення про невдачу ---------- */

/** Tells the owner's devices once a week (on Mondays) while the copies keep failing. Never throws. */
async function notifyFailure(userId: string, origin: string, access: Access): Promise<void> {
  const publicKey = process.env.VITE_VAPID_PUBLIC_KEY ?? process.env.VAPID_PUBLIC_KEY
  const privateKey = process.env.VAPID_PRIVATE_KEY
  if (!publicKey || !privateKey || new Date(today()).getUTCDay() !== 1) return
  try {
    setVapidDetails(process.env.VAPID_SUBJECT || origin, publicKey, privateKey)
    const devices = (await readTable('push_subscriptions', userId, access)) as unknown as { endpoint: string; p256dh: string; auth: string }[]
    const notice = JSON.stringify({ title: 'Резервна копія не зберіглася', body: 'Відкрийте Налаштування → Резервна копія, там видно причину.', tag: 'backup-failed' })
    await Promise.allSettled(devices.map((d) => sendNotification({ endpoint: d.endpoint, keys: { p256dh: d.p256dh, auth: d.auth } }, notice, { TTL: 60 * 60 * 24, timeout: 10_000 })))
  } catch { /* the failure itself is still reported in the response */ }
}

/* ---------- Запити ---------- */

/** The id of the account whose data is copied (BACKUP_EMAIL), looked up with the service key. */
async function ownerId(access: Access): Promise<string> {
  for (let page = 1; ; page++) {
    const res = await fetch(`${supabaseUrl()}/auth/v1/admin/users?page=${page}&per_page=100`, { headers: { ...access }, signal: AbortSignal.timeout(TIMEOUT_MS) })
    if (!res.ok) throw new BackupError(`Не вдалося знайти акаунт для копії (${res.status}).`)
    const { users } = (await res.json()) as { users: { id: string; email?: string }[] }
    const found = users.find((u) => isOwner(u.email))
    if (found) return found.id
    if (users.length === 0) throw new BackupError('Немає акаунта з адресою BACKUP_EMAIL. Перевірте її у Vercel.')
  }
}

export async function GET(request: Request): Promise<Response> {
  const secret = process.env.CRON_SECRET
  if (!secret) return json(500, { error: 'Сервер не налаштовано: немає CRON_SECRET.' })
  if (request.headers.get('authorization') !== `Bearer ${secret}`) return json(401, { error: 'unauthorized' })
  if (!configured()) return json(200, { backup: 'not configured' })
  if (!supabaseUrl() || !serviceKey()) return json(500, { error: 'Сервер не налаштовано: немає SUPABASE_SERVICE_ROLE_KEY.' })

  const access = { apikey: serviceKey(), authorization: `Bearer ${serviceKey()}` }
  let userId: string | null = null
  try {
    userId = await ownerId(access)
    await requirePrivateRepo()
    const copies = await listCopies(userId)
    const last = copies.at(-1)
    if (last && daysBetween(last.date, today()) < EVERY_DAYS) return json(200, { backup: 'fresh' })
    await saveCopy(userId, await backupFile(userId, access), copies)
    return json(200, { backup: 'saved' })
  } catch (e) {
    if (userId) await notifyFailure(userId, new URL(request.url).origin, access)
    return json(502, { error: problemText(e) })
  }
}

export async function POST(request: Request): Promise<Response> {
  if (!supabaseUrl() || !anonKey()) return json(500, { error: 'Сервер не налаштовано: немає VITE_SUPABASE_URL або VITE_SUPABASE_ANON_KEY.' })
  const access = { apikey: anonKey(), authorization: request.headers.get('authorization') ?? '' }
  const userRes = await fetch(`${supabaseUrl()}/auth/v1/user`, { headers: access })
  if (!userRes.ok) return json(401, { error: 'Увійдіть знову.' })
  const user = (await userRes.json()) as { id: string; email?: string }
  // Any other account gets the same answer as when copies are off, and never reaches GitHub.
  if (!configured() || !isOwner(user.email)) return json(200, { configured: false })

  const { action } = (await request.json().catch(() => ({}))) as { action?: string }
  if (action !== 'status' && action !== 'run') return json(400, { error: 'Невідома дія.' })
  try {
    await requirePrivateRepo()
    const copies = await listCopies(user.id)
    if (action === 'status') return json(200, { configured: true, last: copies.at(-1)?.date ?? null, url: `https://github.com/${repo()}` })
    await saveCopy(user.id, await backupFile(user.id, access), copies)
    return json(200, { configured: true, last: today(), url: `https://github.com/${repo()}` })
  } catch (e) {
    return json(502, { error: problemText(e) })
  }
}
