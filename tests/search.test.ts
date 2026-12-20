import { describe, expect, it } from 'vitest'
import { expenseMatcher, normalize, soundKey } from '../src/lib/search'
import type { Category, Expense } from '../src/lib/types'

const cats: Category[] = [
  { id: 'food', name: 'Їжа', color: '#000', sort_order: 0, archived: false },
  { id: 'fun', name: 'Розваги', color: '#000', sort_order: 1, archived: false },
] as Category[]

const exp = (comment: string | null, amount_kop = 12345, category_id: string | null = 'food'): Expense => ({
  id: comment ?? 'x', amount_kop, category_id, spent_on: '2026-12-20', comment, created_at: '2026-12-20T10:00:00Z',
})

const find = (q: string, e: Expense) => expenseMatcher(q, cats)!(e)

describe('normalize / soundKey', () => {
  it('ignores case, punctuation and apostrophes', () => {
    expect(normalize('  Гречана · Apple Pay ')).toBe('гречана apple pay')
    expect(normalize('Кав’ярня «Львівська»')).toBe('кавярня львівська')
  })
  it('gives the same key to Cyrillic and Latin spellings', () => {
    expect(soundKey('гречана')).toBe(soundKey('HRECHANA'))
    expect(soundKey('гречана')).toBe(soundKey('Grechana'))
    expect(soundKey('Сільпо')).toBe(soundKey('SILPO'))
  })
})

describe('expenseMatcher', () => {
  it('returns null for an empty query', () => {
    expect(expenseMatcher('   ', cats)).toBeNull()
  })
  it('finds words in any order and case', () => {
    expect(find('гречана', exp('Гречана група · Apple Pay'))).toBe(true)
    expect(find('група Гречана', exp('Гречана група · Apple Pay'))).toBe(true)
    expect(find('ГРЕЧАНА', exp('гречана'))).toBe(true)
    expect(find('гречана сільпо', exp('Гречана група'))).toBe(false)
  })
  it('finds a Latin merchant name by a Cyrillic query', () => {
    expect(find('гречана', exp('HRECHANA GRUPA · Apple Pay'))).toBe(true)
    expect(find('група гречана', exp('TOV GRECHANA GRUPA · Apple Pay'))).toBe(true)
    expect(find('сільпо', exp('Hrechana'))).toBe(false)
  })
  it('searches the category name', () => {
    expect(find('розваги', exp('Кіно', 100, 'fun'))).toBe(true)
    expect(find('їжа гречана', exp('Гречана'))).toBe(true)
  })
  it('searches the amount', () => {
    expect(find('123,45', exp('Гречана'))).toBe(true)
    expect(find('123.45', exp('Гречана'))).toBe(true)
    expect(find('123', exp('Гречана'))).toBe(true)
    expect(find('500', exp('Гречана'))).toBe(false)
  })
  it('does not use the sound key for very short words', () => {
    expect(find('ха', exp('Gas'))).toBe(false)
  })
})
