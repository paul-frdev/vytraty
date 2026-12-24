import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { openedFromNotification } from '../src/lib/notificationLink'

describe('дотик до сповіщення', () => {
  beforeEach(() => { vi.useFakeTimers({ now: new Date(2027, 0, 1, 9) }) })
  afterEach(() => { vi.useRealTimers() })

  it('підсумок відкриває вказаний місяць, навіть якщо натиснули пізніше', () => {
    expect(openedFromNotification('?view=summary&month=2026-12')).toEqual({ view: 'summary', ym: { y: 2026, m: 11 } })
    vi.setSystemTime(new Date(2027, 1, 3))
    expect(openedFromNotification('?view=summary&month=2026-12')).toEqual({ view: 'summary', ym: { y: 2026, m: 11 } })
  })
  it('без місяця, з помилкою або з майбутнім місяцем показує минулий', () => {
    for (const month of ['', '&month=2026-13', '&month=abc', '&month=2027-02']) {
      expect(openedFromNotification(`?view=summary${month}`)).toEqual({ view: 'summary', ym: { y: 2026, m: 11 } })
    }
  })
  it('підсумок тижня відкриває витрати вказаного місяця, без місяця поточного', () => {
    expect(openedFromNotification('?view=expenses&month=2026-12')).toEqual({ view: 'expenses', ym: { y: 2026, m: 11 } })
    expect(openedFromNotification('?view=expenses')).toEqual({ view: 'expenses', ym: { y: 2027, m: 0 } })
  })
  it('нагадування про платіж відкриває регулярні платежі, звичайний запуск нічого', () => {
    expect(openedFromNotification('?view=recurring')).toEqual({ view: 'recurring' })
    expect(openedFromNotification('')).toBeNull()
  })
})
