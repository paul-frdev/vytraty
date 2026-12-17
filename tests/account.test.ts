import { beforeEach, describe, expect, it, vi } from 'vitest'
import { memoryStorage } from './fakeSupabase'

const m = vi.hoisted(() => ({
  rpcError: null as null | { message: string; code?: string },
  calls: [] as string[],
}))
vi.mock('../src/lib/supabase', () => ({
  isConfigured: true,
  supabase: {
    rpc: async (name: string) => { m.calls.push(`rpc:${name}`); return { data: null, error: m.rpcError } },
    auth: {
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
      signOut: async (o: { scope: string }) => { m.calls.push(`signOut:${o.scope}`); return { error: null } },
    },
  },
}))
vi.mock('../src/lib/push', () => ({ disablePush: async () => { m.calls.push('push-off'); return 'off' } }))

const { deleteAccount, deleteConfirmed } = await import('../src/lib/account')

beforeEach(() => {
  m.rpcError = null
  m.calls = []
  vi.stubGlobal('localStorage', memoryStorage())
  localStorage.setItem('vytraty.cache.month.2026-12', '[]')
  localStorage.setItem('vytraty.pending-expenses', '[{"op":"add"}]')
  localStorage.setItem('other-app', 'x')
})

describe('видалення акаунта', () => {
  it('підтвердження — лише слово «видалити», регістр і пробіли не важливі', () => {
    expect(deleteConfirmed(' ВИДАЛИТИ ')).toBe(true)
    expect(deleteConfirmed('видалить')).toBe(false)
    expect(deleteConfirmed('')).toBe(false)
  })

  it('видаляє на сервері, чистить дані на пристрої і виходить', async () => {
    expect(await deleteAccount()).toBeNull()
    expect(m.calls).toEqual(['push-off', 'rpc:delete_my_account', 'signOut:local'])
    expect(localStorage.getItem('vytraty.cache.month.2026-12')).toBeNull()
    expect(localStorage.getItem('vytraty.pending-expenses')).toBeNull()
    expect(localStorage.getItem('other-app')).toBe('x')
  })

  it('без міграції 0006 підказує, що зробити, і нічого не чистить', async () => {
    m.rpcError = { message: 'Could not find the function public.delete_my_account without parameters', code: 'PGRST202' }
    expect(await deleteAccount()).toMatch(/0006_delete_account\.sql/)
    expect(m.calls).not.toContain('signOut:local')
    expect(localStorage.getItem('vytraty.pending-expenses')).not.toBeNull()
  })
})
