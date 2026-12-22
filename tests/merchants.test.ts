import { describe, expect, it } from 'vitest'
import { byMerchant, merchantKey, merchantName } from '../src/lib/merchants'

const e = (comment: string | null, amount_kop: number) => ({ comment, amount_kop })

describe('магазин із коментаря', () => {
  it('частина до « · »', () => {
    expect(merchantName('Сільпо · Apple Pay')).toBe('Сільпо')
    expect(merchantName('Сільпо · Apple Pay · ⚠ валюта')).toBe('Сільпо')
    expect(merchantName('  кава з собою ')).toBe('кава з собою')
    expect(merchantName('  ')).toBeNull()
    expect(merchantName(null)).toBeNull()
  })
  it('те саме написання кирилицею й латиницею', () => {
    expect(merchantKey('SILPO · Apple Pay')).toBe(merchantKey('Сільпо'))
    expect(merchantKey('Сільпо')).not.toBe(merchantKey('АТБ'))
  })
  it('короткі назви та емодзі не змішуються', () => {
    expect(merchantKey('чай')).not.toBe(merchantKey('час'))
    expect(merchantKey('☕')).not.toBe(merchantKey('🍕'))
    expect(merchantKey('☕')).not.toBe(merchantKey(null))
  })
})

describe('суми за магазинами', () => {
  it('від найбільшої, з кількістю покупок; сума збігається з категорією', () => {
    const rows = [e('Сільпо · Apple Pay', 30000), e('АТБ', 45000), e('SILPO · Apple Pay', 20050), e(null, 1000), e('Без назви · Apple Pay', 500)]
    const res = byMerchant(rows)
    expect(res.map(({ name, total, count }) => ({ name, total, count }))).toEqual([
      { name: 'Сільпо', total: 50050, count: 2 },
      { name: 'АТБ', total: 45000, count: 1 },
      { name: 'Без назви', total: 1500, count: 2 },
    ])
    expect(res.reduce((s, r) => s + r.total, 0)).toBe(rows.reduce((s, r) => s + r.amount_kop, 0))
  })
  it('порожній список', () => expect(byMerchant([])).toEqual([]))
})
