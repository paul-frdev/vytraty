import { toIsoDate } from './dates'
import { normalize } from './search'
import { isAuto } from './unsorted'
import { merchantName } from './merchants'
import type { Category, Expense } from './types'

// Several expenses from one spoken or typed phrase: «вчора кава 85 хліб 40, таксі 180».
// iPhone dictation often leaves out the commas, so an amount ends an expense by itself.

const MAX_KOP = 999_999_999 // 9 digits on the keypad

export interface PhraseItem {
  title: string
  kop: number // 0 = no amount heard
  date: string // YYYY-MM-DD
  end: number // where the title ends in the text: an amount that is missing goes there
}

type Token = { kind: 'num'; kop: number; text: string; at: number; end: number } | { kind: 'word'; text: string; at: number; end: number } | { kind: 'sep' }

// A number (spaces between thousands, up to two decimals, a currency may be glued on), a separator, or a word.
const TOKEN = /\d+(?:[.,]\d+)?%|(\d{1,3}(?:[ \u00a0\u202f]\d{3})+(?!\d)|\d+)(?:[.,](\d{1,2})(?!\d))?(?![.,]\d)(?=$|[^\p{L}\d%]|грн|гривень|гривн|₴)|[,;\n]|[.!?…]+(?=\s|$)|₴|[^\s,;₴]+?(?=[.!?…]+(?:\s|$)|[\s,;₴]|$)/gu
const CURRENCY = /^(₴|грн|гривень|гривні|гривня|гривню)$/
const KOPIYKY = /^(коп|копійок|копійки|копійка)$/
// After these a number is a quantity, not a price: «молоко 2 літри 90».
const UNIT = /^(л|літр\p{L}*|мл|кг|кіло\p{L}*|г|гр|грам\p{L}*|шт|штук\p{L}*|пач\p{L}*|пляш\p{L}*|раз\p{L}*)$/u
const DAYS: Record<string, number> = { сьогодні: 0, вчора: 1, учора: 1, позавчора: 2 }
// Said around a purchase but not a part of its name; dropped only at the edges of it, so «кава на виніс» stays whole.
const FILLER = ['ну', 'ем', 'е', 'мм', 'ммм', 'так', 'отже', 'значить', 'типу', 'десь', 'приблизно', 'близько', 'будь', 'ласка', 'дякую']
const LEAD = new Set([...FILLER, 'запиши', 'запишіть', 'додай', 'додайте', 'що', 'мені', 'взяв', 'взяла', 'придбав', 'придбала', 'оплатив', 'оплатила', 'і', 'й', 'та', 'а', 'ще', 'плюс', 'потім', 'за', 'на', 'купив', 'купила', 'заплатив', 'заплатила', 'витратив', 'витратила', 'я'])
const TAIL = new Set([...FILLER, 'за', 'по', 'на', 'і', 'й', 'та', 'коштувала', 'коштував', 'коштувало'])

// «купив каву» → «Кава». Only for these: by its ending alone «купив цукру» would become «цукра».
const NOMINATIVE = new Set(['кава', 'вода', 'піца', 'риба', 'шаурма', 'картопля', 'ковбаса', 'булка', 'булочка', 'шоколадка', 'цибуля', 'морква', 'капуста', 'кола', 'сметана', 'олія', 'гречка', 'курка', 'їжа', 'оренда', 'квартира', 'аптека', 'заправка', 'парковка', 'маршрутка', 'книга', 'футболка', 'куртка', 'сорочка', 'сукня', 'іграшка', 'стрижка', 'підписка', 'вечеря'])
const nominative = (word: string) => {
  const base = word.replace(/у$/, 'а').replace(/ю$/, 'я')
  return NOMINATIVE.has(base.toLowerCase()) ? base : word
}

const SMALL: Record<string, number> = {
  один: 1, одна: 1, одну: 1, два: 2, дві: 2, три: 3, чотири: 4, пять: 5, шість: 6, сім: 7, вісім: 8, девять: 9, десять: 10,
  одинадцять: 11, дванадцять: 12, тринадцять: 13, чотирнадцять: 14, пятнадцять: 15, шістнадцять: 16, сімнадцять: 17, вісімнадцять: 18, девятнадцять: 19,
  двадцять: 20, тридцять: 30, сорок: 40, пятдесят: 50, шістдесят: 60, сімдесят: 70, вісімдесят: 80, девяносто: 90,
  сто: 100, двісті: 200, триста: 300, чотириста: 400, пятсот: 500, шістсот: 600, сімсот: 700, вісімсот: 800, девятсот: 900,
}
const THOUSAND = /^тисяч/

function tokenize(text: string): Token[] {
  const out: Token[] = []
  for (const m of text.matchAll(TOKEN)) {
    const at = m.index
    const end = at + m[0].length
    if (m[1]) out.push({ kind: 'num', kop: Number(m[1].replace(/\D/g, '')) * 100 + Number(((m[2] ?? '') + '00').slice(0, 2)), text: m[0], at, end })
    else if (/^[,;\n.!?…]/.test(m[0])) out.push({ kind: 'sep' })
    else out.push({ kind: 'word', text: m[0], at, end })
  }
  return out
}

/** «вісімдесят п'ять» → 85. In a phrase with digits only where an amount ends («кава 85, хліб сорок»), so that «піца чотири сири 250» keeps its name. */
function wordsToNumbers(tokens: Token[]): Token[] {
  const digits = tokens.some((t) => t.kind === 'num')
  const out: Token[] = []
  for (let i = 0; i < tokens.length; i++) {
    let sum = 0
    let below = Infinity // the parts of one number only get smaller: «сто двадцять п'ять»
    let j = i
    for (; j < tokens.length; j++) {
      const t = tokens[j]
      if (t.kind !== 'word') break
      const w = normalize(t.text)
      if (THOUSAND.test(w) && sum < 1000) { sum = (sum || 1) * 1000; below = 1000; continue }
      const n = Object.hasOwn(SMALL, w) ? SMALL[w] : 0
      const size = n >= 100 ? 100 : n >= 20 ? 10 : 1
      if (!n || size >= below) break
      sum += n
      below = n >= 10 && n < 20 ? 1 : size
    }
    const first = tokens[i]
    const last = tokens[j - 1]
    const after = tokens[j]
    const ends = !after || after.kind === 'sep' || (after.kind === 'word' && CURRENCY.test(after.text.toLowerCase()))
    if (sum > 0 && (!digits || ends) && first.kind === 'word' && last.kind === 'word') {
      out.push({ kind: 'num', kop: sum * 100, text: String(sum), at: first.at, end: last.end })
      i = j - 1
    } else out.push(first)
  }
  return out
}

/** Splits a phrase into expenses, in the order they were said. */
export function parsePhrase(text: string, now = new Date()): PhraseItem[] {
  const tokens = wordsToNumbers(tokenize(text))
  const dayOf = (back: number) => toIsoDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() - back))
  const items: PhraseItem[] = []
  let date = dayOf(0)
  let dated = false
  let words: { text: string; end: number }[] = []

  const word = (i: number) => { const t = tokens[i]; return t?.kind === 'word' ? normalize(t.text) : '' }
  const flush = (kop: number): boolean => {
    while (words.length && TAIL.has(normalize(words.at(-1)!.text))) words.pop()
    if (!words.some((w) => /\p{L}/u.test(w.text))) { words = []; return false }
    const title = [nominative(words[0].text), ...words.slice(1).map((w) => w.text)].join(' ')
    items.push({ title: (title[0].toUpperCase() + title.slice(1)).slice(0, 200), kop: kop <= MAX_KOP ? kop : 0, date, end: words.at(-1)!.end })
    words = []
    return true
  }

  // «85 кава, 40 хліб»: the amounts come first when every part starts with one and the phrase does not end with one.
  const said = tokens.filter((t, i) => t.kind === 'sep' || (!CURRENCY.test(word(i)) && !(word(i) in DAYS) && !LEAD.has(word(i))))
  const starts = said.filter((t, i) => t.kind !== 'sep' && (i === 0 || said[i - 1].kind === 'sep'))
  const amountFirst = starts.length > 0 && starts.every((t) => t.kind === 'num') && said.findLast((t) => t.kind !== 'sep')!.kind === 'word'
  // «молоко, 2 кави 170»: a small number with a name and an amount after it is a quantity, not the price of the milk.
  const quantity = (i: number) => {
    const t = tokens[i]
    if (t.kind !== 'num' || t.kop >= 2000 || tokens[i + 1]?.kind !== 'word' || CURRENCY.test(word(i + 1))) return false
    if (UNIT.test(word(i + 1)) && tokens[i + 2]?.kind === 'num') return false // «молоко, 2 літри 90»: still about the milk
    return tokens.slice(i + 1).find((x) => x.kind !== 'word')?.kind === 'num'
  }
  let waiting = 0 // the amount whose name is still to come

  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]
    if (t.kind === 'sep') {
      // «кава, 85»: dictation can put a comma before the amount.
      if (amountFirst) { if (flush(waiting)) waiting = 0 }
      else if (tokens[i + 1]?.kind !== 'num' || quantity(i + 1)) flush(0)
      continue
    }
    if (t.kind === 'word') {
      const w = normalize(t.text)
      if (Object.hasOwn(DAYS, w)) {
        if (amountFirst && flush(waiting)) waiting = 0
        date = dayOf(DAYS[w])
        // Said last («таксі 180 вчора»), it is about everything before it.
        if (!dated && !words.length && tokens.slice(i + 1).every((x) => x.kind === 'sep')) for (const it of items) it.date = date
        dated = true
      } else if (!CURRENCY.test(w) && w !== '' && (words.length || !LEAD.has(w))) words.push(t)
      continue
    }
    let kop = t.kop
    if (UNIT.test(word(i + 1))) { words.push(t); continue }
    let next = i
    if (CURRENCY.test(word(next + 1)) || tokens[next + 1] && 'text' in tokens[next + 1] && (tokens[next + 1] as { text: string }).text === '₴') next++
    const coins = tokens[next + 1]
    if (coins?.kind === 'num' && KOPIYKY.test(word(next + 2))) { kop += Math.round(coins.kop / 100); next += 2 }
    if (amountFirst) {
      if (flush(waiting)) waiting = 0
      waiting = kop
    } else if (!words.length) {
      // «хліб, десь 40»: only extra words between the name and its amount. Otherwise a quantity: «2 кави 170».
      const last = items.at(-1)
      const ends = tokens[next + 1]?.kind !== 'word' || LEAD.has(word(next + 1))
      if (!last || last.kop || !ends) { words.push(t); continue }
      last.kop = kop <= MAX_KOP ? kop : 0
    }
    else flush(kop)
    i = next
  }
  flush(waiting)
  return items
}

/** The phrase again, without one of its expenses: only what was understood is kept, so it reads back as the same list. */
export function withoutItem(items: PhraseItem[], index: number, now = new Date()): string {
  let date = toIsoDate(now)
  return items.filter((_, i) => i !== index).map((i) => {
    const day = i.date === date ? '' : Object.keys(DAYS).find((d) => toIsoDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() - DAYS[d])) === i.date)
    date = i.date
    const coins = i.kop % 100
    return [day, i.title, i.kop > 0 && `${Math.floor(i.kop / 100)}${coins ? `,${String(coins).padStart(2, '0')}` : ''}`].filter(Boolean).join(' ')
  }).join(', ')
}

/* Which category a name gets: the one called the same, that of the person's own last expense like it, then a built-in guess. */

/** Names already used, newest first, with their categories. Small enough to keep on the device for work offline. */
export type KnownNames = [words: string, categoryId: string][]

/** Words without their endings, so that «каву» finds «кава». */
function stems(text: string): string {
  return normalize(text).split(' ').filter(Boolean).map((w) => (w.length > 3 ? w.replace(/[аеиіоуюяйь]+$/, '') : w)).join(' ')
}

export function knownNames(expenses: Expense[], otherId: string | undefined): KnownNames {
  const m = new Map<string, string>()
  for (const e of expenses) {
    // An automatic purchase in «Інше» was put there because nothing was known about it.
    if (!e.category_id || e.recurring_id || (e.category_id === otherId && isAuto(e))) continue
    const key = stems(merchantName(e.comment) ?? '')
    if (key && !m.has(key)) m.set(key, e.category_id)
  }
  return [...m]
}

// Names → what the category is likely to be called; the first pattern that fits a category wins.
const HINTS: [RegExp, RegExp[]][] = [
  [/^(кав|капучин|лате|чай|круасан|обід|вечер|снідан|піц|суш|бургер|шаурм|кафе|ресторан)/, [/кафе|ресторан|кав/, /їж|харч|продукт/]],
  [/^(хліб|молок|продукт|сир|мяс|овоч|фрукт|яйц|вод|сік|печив|шоколад|морозив|сільпо|ашан|атб|мегамаркет|новус)/, [/продукт|їж|харч/]],
  [/^(такс|убер|уклон|болт|метро|автобус|маршрутк|тролейбус|трамва|проїзд|бензин|дизел|заправк|паркінг|парковк|потяг|квиток на потяг)/, [/транспорт|авто|машин/]],
  [/^(аптек|лік|лікар|таблетк|стоматолог|аналіз)/, [/здоров|аптек|медиц/]],
  [/^(кіно|театр|концерт|гра|ігр|книг|музе)/, [/розваг|дозвіл/]],
  [/^(оренд|квартир)/, [/житл|дім|оренд/]],
  [/^(світл|електр|газ|опален|комунал|водопостач)/, [/комунал|житл|дім/]],
  [/^(інтернет|мобільн|звязок|київстар|водафон|лайфселл)/, [/звяз|інтернет/]],
  [/^(футболк|джинс|куртк|взутт|кросівк|шкарпет|одяг|сукн|штан)/, [/одяг|взутт/]],
  [/^(подарунок|подарунк|квіт|букет)/, [/подарун/]],
]

/** The category called just like the expense: «Кава» → «кава». */
export function sameNamed(title: string, categories: Category[]): Category | undefined {
  const mine = stems(title)
  return mine ? categories.find((c) => !c.archived && stems(c.name) === mine) : undefined
}

/** Null when nothing is known: the person is then asked once. */
export function guessCategory(title: string, known: KnownNames, categories: Category[]): string | null {
  const active = categories.filter((c) => !c.archived)
  const usable = new Set(active.map((c) => c.id))
  // Before the past: older expenses may be from the time when there was no such category yet.
  const named = sameNamed(title, active)
  if (named) return named.id
  const mine = stems(title)
  const rows = known.filter(([, id]) => usable.has(id))
  const exact = rows.find(([k]) => k === mine)
  if (exact) return exact[1]
  // «букет мамі» is like «букет», and the other way round: all words of the shorter name are in the longer one.
  const a = mine.split(' ')
  const inside = (x: string[], y: string[]) => x.length > 0 && x.every((w) => y.includes(w))
  // «кава з молоком» belongs to «кава» too.
  const part = active.find((c) => inside(stems(c.name).split(' ').filter(Boolean), a))
  if (part) return part.id
  const like = rows.find(([k]) => { const b = k.split(' '); return inside(a, b) || inside(b, a) })
  if (like) return like[1]
  for (const w of normalize(title).split(' ')) {
    for (const name of HINTS.find(([re]) => re.test(w))?.[1] ?? []) {
      const c = active.find((x) => name.test(normalize(x.name)))
      if (c) return c.id
    }
  }
  return null
}
