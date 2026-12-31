import { describe, expect, it } from 'vitest'
import { guessCategory, knownNames, parsePhrase, withoutItem } from '../src/lib/phrase'
import type { Category, Expense } from '../src/lib/types'

const NOW = new Date(2027, 0, 1, 12)
const T = '2027-01-01'
const Y = '2026-12-31'
const parse = (text: string) => parsePhrase(text, NOW).map((i) => [i.title, i.kop / 100])

describe('фраза → витрати', () => {
  it.each<[string, [string, number][]]>([
    ['кава 85, хліб 40, таксі 180', [['Кава', 85], ['Хліб', 40], ['Таксі', 180]]],
    ['Кава 85 хліб 40 таксі 180', [['Кава', 85], ['Хліб', 40], ['Таксі', 180]]],
    ['Кава 85. Хліб 40. Таксі 180.', [['Кава', 85], ['Хліб', 40], ['Таксі', 180]]],
    ['кава, 85, хліб, 40', [['Кава', 85], ['Хліб', 40]]],
    ['кава 85 грн і хліб за 40 гривень', [['Кава', 85], ['Хліб', 40]]],
    ['кава 85грн, хліб 40₴', [['Кава', 85], ['Хліб', 40]]],
    ['хліб 40,50 молоко 62.9', [['Хліб', 40.5], ['Молоко', 62.9]]],
    ['хліб 40 гривень 50 копійок, чай 20', [['Хліб', 40.5], ['Чай', 20]]],
    ['кросівки 3 200 таксі 180', [['Кросівки', 3200], ['Таксі', 180]]],
    ['2 кави 170, хліб 40', [['2 кави', 170], ['Хліб', 40]]],
    ['хліб 40 2 кави 170', [['Хліб', 40], ['2 кави', 170]]],
    ['молоко 2 літри 90', [['Молоко 2 літри', 90]]],
    ['молоко 2,5% 60', [['Молоко 2,5%', 60]]],
    ['кава і круасан 140', [['Кава і круасан', 140]]],
    ['піца чотири сири 250', [['Піца чотири сири', 250]]],
    ['85 кава 40 хліб', [['Кава', 85], ['Хліб', 40]]],
    ['85 гривень кава, 40 хліб', [['Кава', 85], ['Хліб', 40]]],
    ["кава вісімдесят п'ять хліб сорок таксі сто двадцять", [['Кава', 85], ['Хліб', 40], ['Таксі', 120]]],
    ['кава 85, хліб сорок', [['Кава', 85], ['Хліб', 40]]],
    ['хліб сорок гривень, кава 85', [['Хліб', 40], ['Кава', 85]]],
    ['телефон дві тисячі триста', [['Телефон', 2300]]],
    ['молоко', [['Молоко', 0]]],
    ['таксі 180, молоко, хліб 40', [['Таксі', 180], ['Молоко', 0], ['Хліб', 40]]],
    ['купив каву за 85', [['Кава', 85]]],
    ['Запиши, будь ласка, що я витратив на каву 100 гривень.', [['Кава', 100]]],
    ['Ну, купив каву за 85 гривень і ще хліб 40.', [['Кава', 85], ['Хліб', 40]]],
    ['Ем, кава 85, ну і хліб десь 40', [['Кава', 85], ['Хліб', 40]]],
    ['Так, витратив на обід 210 гривень, а ще взяв воду 25, дякую', [['Обід', 210], ['Вода', 25]]],
    ['Запиши 2 кави 170', [['2 кави', 170]]],
    ['Запиши 100 гривень на каву, будь ласка', [['Кава', 100]]],
    ['хліб, десь 40 і кава 85', [['Хліб', 40], ['Кава', 85]]],
    ['хліб, десь 40, кава 85', [['Хліб', 40], ['Кава', 85]]],
    ['молоко, 2 кави 170', [['Молоко', 0], ['2 кави', 170]]],
    ['молоко, 2 літри 90', [['Молоко 2 літри', 90]]],
    ['хліб, 2 літри молока 90', [['Хліб', 0], ['2 літри молока', 90]]],
    ['2 кави 170, парасоля', [['2 кави', 170], ['Парасоля', 0]]],
    ['купив цукру 40, кава на виніс 60', [['Цукру', 40], ['Кава на виніс', 60]]],
    ['диван 99999999', [['Диван', 0]]],
    ['85', []],
    ['  , . ', []],
    ['', []],
  ])('%s', (text, items) => expect(parse(text)).toEqual(items))

  it.each([
    'Запиши, кава 100, парасоля, хліб 40,50', 'вчора кава 85, хліб 40, сьогодні таксі 180', 'кава 85, таксі 180 позавчора', '85 кава, 40 хліб, 180 таксі',
    'молоко, 2 кави 170, піца чотири сири 250', '2 кави 170, хліб 40, парасоля', "кава вісімдесят п'ять хліб сорок таксі сто двадцять", 'молоко 2 літри 90, молоко 2,5% 60, кросівки 3 200',
  ])('без одного рядка решта та сама: %s', (text) => {
    const bare = (t: string) => parsePhrase(t, NOW).map(({ title, kop, date }) => ({ title, kop, date }))
    const all = parsePhrase(text, NOW)
    expect(all.length).toBeGreaterThan(1)
    all.forEach((_, n) => expect(bare(withoutItem(all, n, NOW))).toEqual(bare(text).filter((_, i) => i !== n)))
  })

  it('дата діє на те, що після неї, а сказана наприкінці на все', () => {
    const dates = (text: string) => parsePhrase(text, NOW).map((i) => i.date)
    expect(dates('кава 85')).toEqual([T])
    expect(dates('вчора таксі 180, букет 600')).toEqual([Y, Y])
    expect(dates('кава 85 вчора таксі 180')).toEqual([T, Y])
    expect(dates('Кава 85, таксі 180 вчора.')).toEqual([Y, Y])
    expect(dates('позавчора кіно 200')).toEqual(['2026-12-30'])
    expect(parse('вчора 85 кава')).toEqual([['Кава', 85]])
  })

  it('знає, куди вписати суму, якої бракує', () => {
    const text = 'таксі 180, молоко, хліб 40'
    const milk = parsePhrase(text, NOW)[1]
    expect(text.slice(0, milk.end)).toBe('таксі 180, молоко')
  })
})

describe('категорія', () => {
  const cat = (id: string, name: string, archived = false): Category => ({ id, name, icon: null, color: null, sort_order: 0, archived })
  const CATS = [cat('food', 'Їжа'), cat('car', 'Транспорт'), cat('gift', 'Подарунки'), cat('health', "Здоров'я"), cat('other', 'Інше'), cat('old', 'Старе', true)]
  const e = (comment: string | null, category_id: string | null, over: Partial<Expense> = {}): Expense => ({ id: comment ?? '', amount_kop: 1, category_id, comment, spent_on: T, created_at: T, ...over })
  const guess = (title: string, past: Expense[] = []) => guessCategory(title, knownNames(past, 'other'), CATS)

  it('відомі слова мають категорію одразу, незнайомі ні', () => {
    expect(guess('Кава')).toBe('food')
    expect(guess('Таксі додому')).toBe('car')
    expect(guess('Аптека')).toBe('health')
    expect(guess('Штука')).toBeNull()
  })
  it('власна витрата важливіша за підказку, остання за давнішу', () => {
    expect(guess('Кава', [e('Кава', 'gift'), e('кава', 'food')])).toBe('gift')
    expect(guess('Каву', [e('Кава', 'gift')])).toBe('gift')
  })
  it('категорія з такою самою назвою важливіша за давні витрати', () => {
    const cats = [...CATS, cat('coffee', 'кава')]
    const known = knownNames([e('Кава', 'food'), e('Кава з Олею', 'food'), e('кава з десертом', 'gift')], 'other')
    expect(guessCategory('Кава', known, cats)).toBe('coffee')
    expect(guessCategory('Каву', known, cats)).toBe('coffee')
    expect(guessCategory('2 кави', known, cats)).toBe('coffee')
    expect(guessCategory('Кава з молоком', known, cats)).toBe('coffee')
    expect(guessCategory('Кава з десертом', known, cats)).toBe('gift') // the very same name was put elsewhere
    expect(guessCategory('Хліб', known, cats)).toBe('food')
    expect(guessCategory('Кава', known, [...CATS, cat('coffee', 'кава', true)])).toBe('food')
  })
  it('упізнає схожу назву, а магазин без «Apple Pay»', () => {
    expect(guess('Абонемент мамі', [e('абонемент', 'health')])).toBe('health')
    expect(guess('Fora', [e('FORA · Apple Pay', 'gift')])).toBe('gift')
    expect(guess('Новий телефон', [e('Новий рік', 'gift')])).toBeNull()
  })
  it('не бере архівну категорію й автоматичне «Інше», але пам’ятає вибране вручну', () => {
    expect(guess('Штука', [e('Штука', 'old')])).toBeNull()
    expect(guess('Штука', [e('Штука · Apple Pay', 'other')])).toBeNull()
    expect(guess('Штука', [e('Штука', 'other')])).toBe('other')
    expect(guess('Штука', [e('Штука', null), e(null, 'food')])).toBeNull()
  })
})
