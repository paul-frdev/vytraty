import { describe, expect, it } from 'vitest'
import { formatKop, kopToInput, parseAmount } from '../src/lib/money'
import { parseMoney } from '../src/lib/parse'

// Intl puts a narrow no-break space between thousands; normalise for readable expectations.
const plain = (s: string) => s.replace(/[\u00a0\u202f]/g, ' ')

describe('parseAmount (клавіатура у формі)', () => {
  it('переводить гривні з копійками в копійки', () => {
    expect(parseAmount('1250,50')).toBe(125050)
    expect(parseAmount('1250,5')).toBe(125050)
    expect(parseAmount('1250,05')).toBe(125005)
    expect(parseAmount('1250')).toBe(125000)
    expect(parseAmount('0,99')).toBe(99)
  })
  it('порожнє поле і кома без цифр', () => {
    expect(parseAmount('')).toBe(0)
    expect(parseAmount(',5')).toBe(50)
    expect(parseAmount('12,')).toBe(1200)
  })
  it('зайві цифри після коми відкидає, а не округлює', () => {
    expect(parseAmount('1,999')).toBe(199)
  })
})

describe('kopToInput', () => {
  it('повертає текст для редагування без зайвих нулів', () => {
    expect(kopToInput(125000)).toBe('1250')
    expect(kopToInput(125050)).toBe('1250,5')
    expect(kopToInput(125005)).toBe('1250,05')
    expect(kopToInput(99)).toBe('0,99')
  })
  it('туди й назад без втрат', () => {
    for (const kop of [1, 9, 10, 99, 100, 101, 125050, 999_999_999]) expect(parseAmount(kopToInput(kop))).toBe(kop)
  })
})

describe('formatKop', () => {
  it('показує суму з комою та ₴', () => {
    expect(plain(formatKop(125050))).toBe('1 250,50 ₴')
    expect(plain(formatKop(0))).toBe('0,00 ₴')
    expect(plain(formatKop(5))).toBe('0,05 ₴')
  })
})

describe('parseMoney (імпорт CSV)', () => {
  it('розуміє різні записи сум', () => {
    expect(parseMoney('1 250,50')).toBe(125050)
    expect(parseMoney('1250.5')).toBe(125050)
    expect(parseMoney('99 грн')).toBe(9900)
    expect(parseMoney('₴ 12,30')).toBe(1230)
    expect(parseMoney('0,1')).toBe(10)
  })
  it('без похибки дробових чисел', () => {
    expect(parseMoney('0,29')).toBe(29)
    expect(parseMoney('1,15')).toBe(115)
    expect(parseMoney('4,35')).toBe(435)
  })
  it('відкидає від’ємні, порожні та незрозумілі суми', () => {
    for (const s of ['-12', '', 'abc', '1,234', '12.5.1']) expect(parseMoney(s)).toBeNaN()
  })
})
