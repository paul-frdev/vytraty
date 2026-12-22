const fmt = new Intl.NumberFormat('uk-UA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** 125050 → "1 250,50 ₴" */
export function formatKop(kop: number): string {
  return `${fmt.format(kop / 100)} ₴`
}

const wholeFmt = new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 0 })
/** 125050 → "1 250 ₴": whole hryvnias, rounded down (for "you can spend" hints). */
export function formatWhole(kop: number): string {
  return `${wholeFmt.format(Math.floor(kop / 100))} ₴`
}

/** Text typed on the keypad ("1250,5") → kopiyky (125050). Returns 0 for empty input. */
export function parseAmount(text: string): number {
  if (!text) return 0
  const [hryvni, kop = ''] = text.split(',')
  return Number(hryvni || '0') * 100 + Number((kop + '00').slice(0, 2))
}

/** kopiyky → keypad text without trailing zeros (125000 → "1250", 125050 → "1250,5") */
export function kopToInput(kop: number): string {
  const h = Math.floor(kop / 100)
  const k = kop % 100
  if (k === 0) return String(h)
  return `${h},${String(k).padStart(2, '0').replace(/0$/, '')}`
}
