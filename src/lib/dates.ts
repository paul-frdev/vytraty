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

/** Monday of the week that contains `iso` and the Monday after it, as YYYY-MM-DD. */
export function weekRange(iso: string): [string, string] {
  const [y, m, d] = iso.split('-').map(Number)
  const monday = d - ((new Date(y, m - 1, d).getDay() + 6) % 7)
  return [toIsoDate(new Date(y, m - 1, monday)), toIsoDate(new Date(y, m - 1, monday + 7))]
}

/** Days until Sunday, not counting the day itself. */
export function weekDaysLeft(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number)
  return (7 - new Date(y, m - 1, d).getDay()) % 7
}

/** Last day of the month that contains `iso`, as YYYY-MM-DD. */
export function monthEnd(iso: string): string {
  const [y, m] = iso.split('-').map(Number)
  return toIsoDate(new Date(y, m, 0))
}

/** First day of the month that contains `iso`. */
export function monthStart(iso: string): string {
  return iso.slice(0, 8) + '01'
}

const shortFmt = new Intl.DateTimeFormat('uk-UA', { day: 'numeric', month: 'short' })
/** "1–31 груд." or "15 груд. – 14 січ." */
export function periodTitle(from: string, to: string): string {
  const d = (iso: string) => { const [y, m, dd] = iso.split('-').map(Number); return new Date(y, m - 1, dd) }
  if (from.slice(0, 7) === to.slice(0, 7)) return `${Number(from.slice(8))}–${shortFmt.format(d(to))}`
  return `${shortFmt.format(d(from))} – ${shortFmt.format(d(to))}`
}

const dayFmt = new Intl.DateTimeFormat('uk-UA', { day: 'numeric', month: 'long' })
/** The first `day` days of a month: "1–23 листопада", or "1 листопада". */
export function firstDaysTitle(year: number, month: number, day: number): string {
  return `${day > 1 ? '1–' : ''}${dayFmt.format(new Date(year, month, day))}`
}

const dayYearFmt = new Intl.DateTimeFormat('uk-UA', { day: 'numeric', month: 'long', year: 'numeric' })
export function dayTitle(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number)
  const date = new Date(y, m - 1, d)
  const t = new Date()
  const y1 = new Date(t.getFullYear(), t.getMonth(), t.getDate() - 1)
  if (iso === toIsoDate(t)) return `Сьогодні, ${dayFmt.format(date)}`
  if (iso === toIsoDate(y1)) return `Вчора, ${dayFmt.format(date)}`
  // Another year gets its year (search «за весь час» shows several years).
  return dateTitle(iso)
}

/** "31 грудня", with the year when it is not this one. */
export function dateTitle(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number)
  const date = new Date(y, m - 1, d)
  return y === new Date().getFullYear() ? dayFmt.format(date) : dayYearFmt.format(date).replace(/\s*р\.$/, '')
}
