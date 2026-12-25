import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ serverMeta: {} as Record<string, unknown>, count: 0 as number | null, authError: null as unknown, saved: [] as unknown[] }))
vi.mock('../src/lib/supabase', () => ({
  supabase: {
    auth: {
      getUser: async () => ({ data: { user: h.authError ? null : { user_metadata: h.serverMeta } }, error: h.authError }),
      updateUser: async (patch: unknown) => { h.saved.push(patch); return { error: null } },
    },
    from: () => ({ select: async () => ({ count: h.count, error: null }) }),
  },
}))

import { guideFor, markGuideSeen, NEWS_DATE, pickGuide } from '../src/lib/guide'

const user = (meta = {}) => ({ user_metadata: meta }) as never

beforeEach(() => {
  const store = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) })
  Object.assign(h, { serverMeta: {}, count: 0, authError: null, saved: [] })
})

describe('guide at start', () => {
  it('welcomes an account without expenses and shows the news to the others', async () => {
    expect(await pickGuide(user())).toBe('welcome')
    h.count = 5
    expect(await pickGuide(user())).toBe('news')
  })

  it('shows newer news once more, and nothing when they are seen', () => {
    expect(guideFor('2026-01-01', true)).toBe('news')
    expect(guideFor(NEWS_DATE, true)).toBeNull()
  })

  it('does not repeat what another device has marked', async () => {
    h.serverMeta = { guide_seen: NEWS_DATE }
    expect(await pickGuide(user())).toBeNull()
  })

  it('stays quiet without internet', async () => {
    h.authError = new Error('Failed to fetch')
    expect(await pickGuide(user())).toBeNull()
    h.authError = null
    h.count = null
    expect(await pickGuide(user())).toBeNull()
  })

  it('remembers on the account and on the device after closing', async () => {
    await markGuideSeen()
    expect(h.saved).toEqual([{ data: { guide_seen: NEWS_DATE } }])
    expect(await pickGuide(user())).toBeNull()
  })
})
