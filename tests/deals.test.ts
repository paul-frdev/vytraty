import { describe, expect, it } from 'vitest'
import { checkedLabel, discountPercent, untilLabel } from '../src/lib/deals'

describe('акції: підписи', () => {
  it('знижка у відсотках', () => {
    expect(discountPercent({ store: 'auchan', title: '', price_kop: 9190, old_price_kop: 10810, until: null, url: '' })).toBe(15)
  })
  it('дата кінця акції', () => {
    expect(untilLabel('2026-12-22')).toBe('акція до 22 грудня')
  })
  it('коли перевірено — за київським часом', () => {
    const now = new Date('2026-12-17T20:00:00Z')
    expect(checkedLabel('2026-12-17T05:00:00Z', now)).toBe('перевірено сьогодні о 07:00')
    expect(checkedLabel('2026-12-16T05:00:00Z', now)).toBe('перевірено вчора о 07:00')
    expect(checkedLabel('2026-12-10T05:00:00Z', now)).toBe('перевірено 10 грудня')
  })
})
