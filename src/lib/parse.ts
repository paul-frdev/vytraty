/** "1 250,50" / "1250.5" / "-12" → kopiyky; NaN if not a positive amount. */
export function parseMoney(s: string): number {
  const clean = s.replace(/[\s ₴]|грн\.?/gi, '').replace(',', '.')
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return NaN
  return Math.round(Number(clean) * 100)
}

/** Accepts YYYY-MM-DD or DD.MM.YYYY. Returns '' when invalid. */
export function parseDate(s: string): string {
  const t = s.trim()
  let m = t.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (m) return `${m[1]}-${m[2]}-${m[3]}`
  m = t.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/)
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`
  return ''
}
