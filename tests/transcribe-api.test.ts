import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GET, POST } from '../api/transcribe'

let sent: { url: string; auth: string | null; form?: FormData }[]
let answer: () => Response | Promise<Response>
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

beforeEach(() => {
  sent = []
  answer = () => reply({ text: ' Кава 85, хліб 40. ' })
  vi.stubEnv('VITE_SUPABASE_URL', 'https://db.example')
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon')
  vi.stubEnv('GROQ_API_KEY', 'groq-secret')
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    const auth = new Headers(init.headers).get('authorization')
    sent.push({ url, auth, form: init.body instanceof FormData ? init.body : undefined })
    if (url === 'https://db.example/auth/v1/user') return auth === 'Bearer my-session' ? reply({ id: 'me' }) : reply({}, 401)
    return answer()
  })
})
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals() })

const post = (over: { auth?: string; type?: string; body?: BodyInit } = {}) =>
  POST(new Request('https://app.example/api/transcribe', { method: 'POST', headers: { authorization: over.auth ?? 'Bearer my-session', 'content-type': over.type ?? 'audio/mp4' }, body: over.body ?? 'sound' }))
const toGroq = () => sent.filter((s) => s.url.includes('groq'))

describe('розпізнавання голосу', () => {
  it('каже, чи є ключ, але не показує його', async () => {
    expect(await GET().json()).toEqual({ configured: true })
    vi.stubEnv('GROQ_API_KEY', '')
    expect(await GET().json()).toEqual({ configured: false })
    expect((await post()).status).toBe(503)
    expect(sent).toEqual([])
  })
  it('передає запис українською і повертає текст', async () => {
    const res = await post({ type: 'audio/webm;codecs=opus' })
    expect(await res.json()).toEqual({ text: 'Кава 85, хліб 40.' })
    const [{ auth, form }] = toGroq()
    expect(auth).toBe('Bearer groq-secret')
    expect(form!.get('language')).toBe('uk')
    expect((form!.get('file') as File).name).toBe('phrase.webm')
  })
  it('без входу запис нікуди не йде', async () => {
    expect((await post({ auth: 'Bearer stranger' })).status).toBe(401)
    expect(toGroq()).toEqual([])
  })
  it('не приймає іншого формату, порожнього чи завеликого запису', async () => {
    expect((await post({ type: 'text/html' })).status).toBe(415)
    expect((await post({ body: '' })).status).toBe(400)
    expect((await post({ body: new Uint8Array(4_000_001) })).status).toBe(413)
    expect(toGroq()).toEqual([])
  })
  it('на тиші не видає власний зразок за сказане', async () => {
    await post()
    answer = () => reply({ text: toGroq()[0].form!.get('prompt') })
    expect(await (await post()).json()).toEqual({ text: '' })
  })
  it('помилки пояснює словами і без ключа', async () => {
    for (const [status, words] of [[401, 'GROQ_API_KEY'], [429, 'ліміт'], [500, '500']] as const) {
      answer = () => reply({ error: 'groq-secret' }, status)
      const res = await post()
      expect(res.ok).toBe(false)
      const text = await res.text()
      expect(text).toContain(words)
      expect(text).not.toContain('groq-secret')
    }
    answer = () => { throw new TypeError('fetch failed') }
    expect((await post()).status).toBe(502)
  })
})
