import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GET } from '../api/reminders'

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
