// Vercel Function: розпізнавання надиктованої фрази («кава 85, хліб 40»).
//
// GET  /api/transcribe — чи налаштовано розпізнавання: { "configured": true | false }. Без ключа кнопка мікрофона
//      відкриває поле з клавіатурою, як і раніше.
// POST /api/transcribe — лише для користувача, що ввійшов (Authorization: Bearer <access token сесії Supabase>).
//      Тіло — сам запис (audio/mp4 з iPhone, audio/webm з Chrome). Повертає { "text": "…" }.
//
// Змінна середовища: GROQ_API_KEY. Ключ не потрапляє в браузер. Запис тут не зберігається, а в журнал не пишеться
// ні він, ні розпізнаний текст.

const MODEL = 'whisper-large-v3'
const MAX_BYTES = 4_000_000 // Vercel приймає до 4,5 МБ; хвилина мови набагато менша
const TIMEOUT_MS = 25_000
// Shows the model the style: short names with amounts in digits. On silence it can return this very text, see below.
const STYLE = 'Гречка 137, яйця 64, квиток 215 гривень.'

const supabaseUrl = () => (process.env.VITE_SUPABASE_URL ?? process.env.SUPABASE_URL ?? '').replace(/\/$/, '')
const anonKey = () => process.env.VITE_SUPABASE_ANON_KEY ?? process.env.SUPABASE_ANON_KEY ?? ''
const groqKey = () => (process.env.GROQ_API_KEY ?? '').trim()

function json(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } })
}

export function GET(): Response {
  return json(200, { configured: !!groqKey() })
}

export async function POST(request: Request): Promise<Response> {
  if (!supabaseUrl() || !anonKey()) return json(500, { error: 'Сервер не налаштовано: немає VITE_SUPABASE_URL або VITE_SUPABASE_ANON_KEY.' })
  if (!groqKey()) return json(503, { error: 'Розпізнавання голосу не налаштовано.' })
  const type = (request.headers.get('content-type') ?? '').split(';')[0].trim()
  if (!/^audio\/(mp4|webm|ogg|mpeg|wav|x-m4a)$/.test(type)) return json(415, { error: 'Невідомий формат запису.' })
  if (Number(request.headers.get('content-length') ?? 0) > MAX_BYTES) return json(413, { error: 'Запис задовгий.' })

  try {
    const userRes = await fetch(`${supabaseUrl()}/auth/v1/user`, { headers: { apikey: anonKey(), authorization: request.headers.get('authorization') ?? '' }, signal: AbortSignal.timeout(TIMEOUT_MS) })
    if (!userRes.ok) return json(401, { error: 'Увійдіть знову.' })

    const audio = await request.arrayBuffer()
    if (audio.byteLength === 0) return json(400, { error: 'Запис порожній.' })
    if (audio.byteLength > MAX_BYTES) return json(413, { error: 'Запис задовгий.' })

    const form = new FormData()
    // The service tells the format by the name's ending.
    form.append('file', new Blob([audio], { type }), `phrase.${type === 'audio/x-m4a' ? 'm4a' : type === 'audio/mpeg' ? 'mp3' : type.slice(6)}`)
    form.append('model', MODEL)
    form.append('language', 'uk')
    form.append('temperature', '0')
    form.append('prompt', STYLE)
    const res = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', { method: 'POST', headers: { authorization: `Bearer ${groqKey()}` }, body: form, signal: AbortSignal.timeout(TIMEOUT_MS) })
    if (res.status === 401 || res.status === 403) return json(502, { error: 'Сервіс розпізнавання не приймає ключ. Перевірте GROQ_API_KEY у Vercel.' })
    if (res.status === 429) return json(429, { error: 'Вичерпано безкоштовний ліміт розпізнавання. Спробуйте пізніше або напишіть.' })
    if (!res.ok) return json(502, { error: `Сервіс розпізнавання не відповів як слід (${res.status}).` })
    const text = String(((await res.json()) as { text?: string }).text ?? '').trim()
    return json(200, { text: text === STYLE ? '' : text })
  } catch {
    return json(502, { error: 'Немає зв\'язку із сервісом розпізнавання. Спробуйте ще раз або напишіть.' })
  }
}
