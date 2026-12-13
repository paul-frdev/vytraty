const pad = (n: number) => String(n).padStart(2, '0')

export function toIsoDate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function today(): string {
  return toIsoDate(new Date())
}

/** First day of the month and first day of the next one, as YYYY-MM-DD. */
export function monthRange(year: number, month: number): [string, string] {
  return [toIsoDate(new Date(year, month, 1)), toIsoDate(new Date(year, month + 1, 1))]
}

const monthFmt = new Intl.DateTimeFormat('uk-UA', { month: 'long', year: 'numeric' })
export function monthTitle(year: number, month: number): string {
  const s = monthFmt.format(new Date(year, month, 1)).replace(/\s*р\.$/, '')
  return s.charAt(0).toUpperCase() + s.slice(1)
}

const dayFmt = new Intl.DateTimeFormat('uk-UA', { day: 'numeric', month: 'long' })
export function dayTitle(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number)
  const label = dayFmt.format(new Date(y, m - 1, d))
  const t = new Date()
  const y1 = new Date(t.getFullYear(), t.getMonth(), t.getDate() - 1)
  if (iso === toIsoDate(t)) return `Сьогодні, ${label}`
  if (iso === toIsoDate(y1)) return `Вчора, ${label}`
  return label
}
