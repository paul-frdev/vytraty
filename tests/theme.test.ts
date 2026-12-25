import { beforeEach, describe, expect, it, vi } from 'vitest'
import { memoryStorage } from './fakeSupabase'
import { readTheme, saveTheme, watchSystemTheme } from '../src/lib/theme'

let systemDark = false
let onSystemChange = () => {}
const root = { dataset: {} as Record<string, string> }

beforeEach(() => {
  systemDark = false
  root.dataset = {}
  vi.stubGlobal('localStorage', memoryStorage())
  vi.stubGlobal('document', { documentElement: root })
  vi.stubGlobal('window', {
    matchMedia: () => ({ get matches() { return systemDark }, addEventListener: (_: string, fn: () => void) => { onSystemChange = fn } }),
  })
})

describe('тема', () => {
  it('без вибору або з невідомим значенням — системна', () => {
    expect(readTheme()).toBe('system')
    localStorage.setItem('vytraty-theme', 'blue')
    expect(readTheme()).toBe('system')
  })

  it('вибір запам\'ятовується і важливіший за налаштування пристрою', () => {
    systemDark = true
    saveTheme('light')
    expect(readTheme()).toBe('light')
    expect(root.dataset.theme).toBe('light')
    systemDark = false
    saveTheme('dark')
    expect(root.dataset.theme).toBe('dark')
  })

  it('системна тема змінюється разом із пристроєм, вибрана — ні', () => {
    watchSystemTheme()
    saveTheme('system')
    expect(root.dataset.theme).toBe('light')
    systemDark = true
    onSystemChange()
    expect(root.dataset.theme).toBe('dark')
    saveTheme('light')
    onSystemChange()
    expect(root.dataset.theme).toBe('light')
  })
})
