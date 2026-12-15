// Vercel Function: POST /api/ingest — записує витрату за секретним ключем.
// Його викликає автоматизація «Транзакція» в «Командах» на iPhone після оплати Apple Pay.
//
// Запит:  Authorization: Bearer <ключ>   (або поле "token" у тілі)
// Тіло (JSON): { "amount": "₴123,45", "merchant": "Сільпо", "card": "...", "date": "2026-12-14" }
//   amount  — число або текст із сумою в будь-якому форматі, як його дає iPhone
//   merchant, card, date — необов'язкові; date за замовчуванням — сьогодні за Києвом

const UAH = /₴|uah|грн/i
const OTHER_CURRENCY = /[$€£zł]|usd|eur|gbp|pln/i

/** Parses "₴1 234,56", "UAH 1,234.56", "1234.5", 99 → kopiyky. Returns null if there is no positive amount. */
function parseAmountKop(raw: unknown): number | null {
  if (typeof raw === 'number') return Number.isFinite(raw) && raw > 0 ? Math.round(raw * 100) : null
  if (typeof raw !== 'string') return null
  let s = raw.replace(/[^\d.,-]/g, '')
  if (s.startsWith('-') || !/\d/.test(s)) return null
  s = s.replace(/-/g, '')
  const lastDot = s.lastIndexOf('.')
  const lastComma = s.lastIndexOf(',')
  const sep = Math.max(lastDot, lastComma)
  let intPart = s
  let frac = ''
  if (sep >= 0) {
    const tail = s.slice(sep + 1)
    const bothUsed = lastDot >= 0 && lastComma >= 0
    // A single separator followed by exactly 3 digits is a thousands separator ("1,234").
    if (bothUsed || (tail.length > 0 && tail.length <= 2)) {
      intPart = s.slice(0, sep)
      frac = tail
    }
  }
  intPart = intPart.replace(/[.,]/g, '')
  const kop = Number(intPart || '0') * 100 + Number((frac + '00').slice(0, 2))
  return Number.isSafeInteger(kop) && kop > 0 ? kop : null
}

function kyivToday(): string {
  // en-CA formats dates as YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Kyiv' }).format(new Date())
}

function json(status: number, body: Record<string, unknown>): Response {
  // `message` is always set so a Shortcuts notification can show it, success or not.
  if (body.error && !body.message) body = { ...body, message: `Помилка: ${body.error}` }
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8' } })
}

function text(v: unknown): string {
  return typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : ''
}

export async function POST(request: Request): Promise<Response> {
  const supabaseUrl = process.env.VITE_SUPABASE_URL ?? process.env.SUPABASE_URL
  const anonKey = process.env.VITE_SUPABASE_ANON_KEY ?? process.env.SUPABASE_ANON_KEY
  if (!supabaseUrl || !anonKey) return json(500, { error: 'Сервер не налаштовано: немає змінних Supabase.' })

  let body: Record<string, unknown> = {}
  try {
    const raw = await request.text()
    if (raw.trim()) body = JSON.parse(raw) as Record<string, unknown>
  } catch {
    return json(400, { error: 'Тіло запиту має бути JSON.' })
  }

  const auth = request.headers.get('authorization') ?? ''
  const token = auth.toLowerCase().startsWith('bearer ') ? auth.slice(7).trim() : text(body.token)
  if (!token) return json(401, { error: 'Немає ключа.' })

  const amountText = text(body.amount)
  const amountKop = parseAmountKop(body.amount)
  if (amountKop === null) return json(400, { error: `Не вдалося прочитати суму: «${amountText}».` })

  const notes: string[] = []
  if (OTHER_CURRENCY.test(amountText) && !UAH.test(amountText)) notes.push(`⚠ валюта: ${amountText}`)
  const card = text(body.card)
  if (card) notes.push(card)

  const date = text(body.date)
  const spentOn = /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : kyivToday()

  const res = await fetch(`${supabaseUrl.replace(/\/$/, '')}/rest/v1/rpc/ingest_expense`, {
    method: 'POST',
    headers: { apikey: anonKey, authorization: `Bearer ${anonKey}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      p_token: token,
      p_amount_kop: amountKop,
      p_merchant: text(body.merchant),
      p_spent_on: spentOn,
      p_note: notes.join(' · ') || null,
    }),
  })
  const data = (await res.json().catch(() => null)) as { status?: string; id?: string; message?: string; code?: string } | null
  if (!res.ok) {
    if (data?.code === '28000') return json(401, { error: 'Невірний або відкликаний ключ.' })
    return json(res.status === 400 ? 400 : 502, { error: data?.message ?? 'Помилка бази даних.' })
  }
  const uah = (amountKop / 100).toFixed(2)
  return json(200, { ...data, amount_kop: amountKop, message: data?.status === 'duplicate' ? `Вже записано: ${uah} ₴` : `Записано: ${uah} ₴` })
}

export function GET(): Response {
  return json(405, { error: 'Використовуйте POST.' })
}
