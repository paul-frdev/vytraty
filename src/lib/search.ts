import { portions } from './splits'
import type { Category, Expense } from './types'

// Search in the expenses list.
// The query is split into words, and every word must be found somewhere in the expense
// (comment, category name or amount, those of a split receipt's parts too), in any order: «група гречана» finds «Гречана група».
// Case, apostrophes, «ё/е» and Latin vs Cyrillic spelling do not matter, so «гречана»
// also finds a terminal name like «HRECHANA» or «Grechana» that Apple Pay sends in Latin.

const CYR_TO_LAT: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'h', ґ: 'g', д: 'd', е: 'e', є: 'ie', ж: 'zh', з: 'z', и: 'y', і: 'i', ї: 'i', й: 'i',
  к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts',
  ч: 'ch', ш: 'sh', щ: 'shch', ь: '', ъ: '', ю: 'iu', я: 'ia', ё: 'e', ы: 'y', э: 'e',
}

/** Lower case, one kind of letters and spaces: «Гречана · Apple Pay» → "гречана apple pay". */
export function normalize(text: string): string {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['’ʼ`´"«»]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

/**
 * A rough sound key in Latin letters, the same for Cyrillic and transliterated spellings:
 * «гречана», «hrechana», «grechana» → "grecana".
 */
export function soundKey(text: string): string {
  const lat = [...normalize(text)].map((ch) => CYR_TO_LAT[ch] ?? ch).join('')
  return lat
    .replace(/shch|sch/g, 'S')
    .replace(/tch|ch/g, 'C')
    .replace(/sh/g, 'S')
    .replace(/zh/g, 'Z')
    .replace(/kh/g, 'h')
    .replace(/ts|tz/g, 'T')
    .replace(/ck|c|q/g, 'k')
    .replace(/x/g, 'ks')
    .replace(/h/g, 'g')
    .replace(/[yj]/g, 'i')
    .replace(/w/g, 'v')
    .replace(/(.)\1+/g, '$1')
}

/** Amount as people type it: 125050 → "1250,50 1250.50 1250,5 1250" */
function amountText(kop: number): string {
  const h = Math.floor(kop / 100)
  const k = String(kop % 100).padStart(2, '0')
  return `${h},${k} ${h}.${k} ${h},${k.replace(/0$/, '')} ${h}`
}

/** Builds a test for one query; returns null when the query is empty. */
export function expenseMatcher(query: string, categories: Category[]): ((e: Expense) => boolean) | null {
  const tokens = query.trim().split(/\s+/).filter(Boolean)
  const numbers = tokens.filter((t) => /^\d+([.,]\d*)?$/.test(t)).map((t) => t.replace(/[.,]$/, ''))
  const words = tokens.filter((t) => !numbers.includes(t.replace(/[.,]$/, ''))).flatMap((t) => normalize(t).split(' ')).filter(Boolean)
  if (words.length === 0 && numbers.length === 0) return null
  const keys = words.map(soundKey)
  const catName = new Map(categories.map((c) => [c.id, c.name]))

  return (e) => {
    const text = normalize(`${e.comment ?? ''} ${[...portions(e).keys()].map((id) => catName.get(id ?? '') ?? '').join(' ')}`)
    const textKey = soundKey(text)
    const amounts = [e.amount_kop, ...portions(e).values()].flatMap((kop) => amountText(kop).split(' '))
    return (
      numbers.every((n) => amounts.some((a) => a.startsWith(n)) || text.includes(n)) &&
      // The sound key is only used for words long enough not to match by chance.
      words.every((w, i) => text.includes(w) || (keys[i].length >= 3 && textKey.includes(keys[i])))
    )
  }
}
