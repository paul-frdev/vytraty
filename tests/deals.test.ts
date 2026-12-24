import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { DealsCard } from '../src/components/DealsCard'
import { checkedLabel, discountPercent, topDeals, untilLabel } from '../src/lib/deals'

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

describe('акції: картка на головному екрані', () => {
  const o = (price: number, old: number | null, store: 'silpo' | 'auchan' = 'silpo') => ({ store, title: 't', price_kop: price, old_price_kop: old, until: null, url: '' })
  it('лише товари зі знижкою, найбільша знижка спершу, не більше 3', () => {
    const items = [
      { query: 'гречка', offers: [o(90, 100)] }, // −10%
      { query: 'молоко', offers: [o(50, null)] }, // без акції
      { query: 'кава', offers: [o(60, 100, 'auchan')] }, // −40%
      { query: 'сир', offers: null }, // ще не перевірено
      { query: 'рис', offers: [] }, // не знайдено
      { query: 'олія', offers: [o(80, 100)] }, // −20%
      { query: 'чай', offers: [o(85, 100)] }, // −15%
    ]
    expect(topDeals(items).map((d) => d.query)).toEqual(['кава', 'олія', 'чай'])
    expect(topDeals(items, Infinity)).toHaveLength(4)
  })
  it('немає акцій — порожньо (картка не показується)', () => {
    expect(topDeals([{ query: 'молоко', offers: [o(50, null)] }])).toEqual([])
  })
  it('на початку згорнута: видно кількість, а не товари', () => {
    const items = [{ id: '1', query: 'гречка', offers: [o(90, 100)], checked_at: null }]
    const html = renderToStaticMarkup(createElement(DealsCard, { items, onOpen: () => {} }))
    expect(html).toContain('aria-expanded="false"')
    expect(html).toContain('1 товар зі знижкою')
    expect(html).not.toContain('гречка')
  })
})
