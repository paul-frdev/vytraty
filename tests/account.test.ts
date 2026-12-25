import { beforeEach, describe, expect, it, vi } from 'vitest'
import { memoryStorage } from './fakeSupabase'

const m = vi.hoisted(() => ({
  rpcError: null as null | { message: string; code?: string },
  calls: [] as string[],
  signOutError: null as null | { message: string },
  confirm: true,
  flush: () => {},
  saved: () => {},
  onAuth: [] as ((event: string) => void)[],
}))
vi.mock('../src/lib/supabase', () => ({
  isConfigured: true,
  supabase: {
    rpc: async (name: string) => { m.calls.push(`rpc:${name}`); return { data: null, error: m.rpcError } },
    auth: {
      onAuthStateChange: (fn: (event: string) => void) => { m.onAuth.push(fn); return { data: { subscription: { unsubscribe() {} } } } },
      signOut: async (o: { scope: string }) => { m.calls.push(`signOut:${o.scope}`); return { error: m.signOutError } },
    },
  },
}))
vi.mock('../src/lib/push', () => ({ disablePush: async () => { m.calls.push('push-off'); return 'off' } }))
vi.mock('../src/lib/api', () => ({ deleteAllPushSubscriptions: async () => { m.calls.push('push-off-all') } }))
vi.mock('../src/lib/confirm', () => ({ confirmDialog: async () => { m.calls.push('confirm'); return m.confirm } }))
vi.mock('../src/lib/offline', () => ({
  getPending: () => JSON.parse(localStorage.getItem('vytraty.pending-expenses') ?? '[]') as unknown[],
  savesSettled: async () => { m.saved() },
  flushPending: async () => { m.calls.push('flush'); m.flush(); return 0 },
}))

const { claimDevice, deleteAccount, deleteConfirmed, signOut } = await import('../src/lib/account')
const { writeCache } = await import('../src/lib/cache')
const cachesDelete = vi.fn(async () => true)

beforeEach(() => {
  m.rpcError = null
  m.calls = []
  m.signOutError = null
  m.confirm = true
  m.flush = () => {}
  m.saved = () => {}
  cachesDelete.mockClear()
  vi.stubGlobal('caches', { delete: cachesDelete })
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

describe('вихід з акаунта', () => {
  const month = 'vytraty.cache.month.2026-12'
  const queue = 'vytraty.pending-expenses'

  it('надсилає чергу, вимикає сповіщення, виходить і прибирає дані з пристрою', async () => {
    m.flush = () => localStorage.setItem(queue, '[]')
    expect(await signOut('local')).toBeNull()
    expect(m.calls).toEqual(['flush', 'push-off', 'signOut:local'])
    expect(localStorage.getItem(month)).toBeNull()
    expect(localStorage.getItem(queue)).toBeNull()
    expect(cachesDelete).toHaveBeenCalledWith('supabase-data')
  })

  it('якщо зміни не надіслались, спершу питає; «Скасувати» нічого не чіпає', async () => {
    m.confirm = false
    expect(await signOut('local')).toBeNull()
    expect(m.calls).toEqual(['flush', 'confirm'])
    expect(localStorage.getItem(queue)).not.toBeNull()
    m.confirm = true
    await signOut('local')
    expect(localStorage.getItem(queue)).toBeNull()
  })

  it('чекає на витрату, яка саме зберігається: якщо вона потрапила в чергу, питає', async () => {
    localStorage.removeItem(queue)
    m.saved = () => localStorage.setItem(queue, '[{"op":"add"}]')
    m.confirm = false
    await signOut('local')
    expect(m.calls).toEqual(['flush', 'confirm'])
  })

  it('на всіх пристроях: вимикає всі сповіщення; без зв’язку показує помилку й лишає дані', async () => {
    localStorage.removeItem(queue)
    m.signOutError = { message: 'Failed to fetch' }
    expect(await signOut('global')).toMatch(/всіх пристроях/)
    expect(m.calls).toEqual(['push-off-all', 'push-off', 'signOut:global'])
    expect(localStorage.getItem(month)).not.toBeNull()
  })

  it('відповідь, що прийшла після виходу, вже не зберігається; після входу знову зберігається', () => {
    m.onAuth.forEach((fn) => fn('SIGNED_OUT'))
    writeCache('categories', ['x'])
    expect(localStorage.getItem('vytraty.cache.categories')).toBeNull()
    claimDevice('a')
    writeCache('categories', ['x'])
    expect(localStorage.getItem('vytraty.cache.categories')).not.toBeNull()
  })

  it('інший акаунт на тому ж пристрої не бачить даних і черги попереднього', () => {
    claimDevice('a') // first run after the update: nothing is lost
    expect(localStorage.getItem(queue)).not.toBeNull()
    claimDevice('a')
    expect(localStorage.getItem(month)).not.toBeNull()
    claimDevice('b')
    expect(localStorage.getItem(queue)).toBeNull()
    expect(localStorage.getItem(month)).toBeNull()
    expect(m.calls).toEqual(['push-off'])
    expect(localStorage.getItem('other-app')).toBe('x')
  })
})
