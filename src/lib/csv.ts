/** Minimal CSV parser: quoted fields, "" escapes, auto-detects ; or , as separator. */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^﻿/, '')
  const firstLine = src.split(/\r?\n/, 1)[0] ?? ''
  const sep = (firstLine.match(/;/g)?.length ?? 0) >= (firstLine.match(/,/g)?.length ?? 0) ? ';' : ','
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') { field += '"'; i++ }
      else if (ch === '"') quoted = false
      else field += ch
    } else if (ch === '"') quoted = true
    else if (ch === sep) { row.push(field); field = '' }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++
      row.push(field); field = ''
      if (row.some((f) => f.trim() !== '')) rows.push(row)
      row = []
    } else field += ch
  }
  row.push(field)
  if (row.some((f) => f.trim() !== '')) rows.push(row)
  return rows.map((r) => r.map(unprotect))
}

/**
 * Excel and Google Sheets run a cell that starts with = + - @ as a formula. An apostrophe in front keeps it text;
 * parseCsv takes it off again. A text that already looks like that gets one more, so nothing is lost.
 */
const FORMULA = /^'*[=+\-@\t\r]/
const protect = (s: string) => (FORMULA.test(s) ? `'${s}` : s)
const unprotect = (s: string) => (s.startsWith("'") && FORMULA.test(s) ? s.slice(1) : s)

export function toCsv(rows: (string | number)[][], sep = ';'): string {
  const esc = (v: string | number) => {
    const s = typeof v === 'number' ? String(v) : protect(v)
    return /["\n\r;,]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  return '﻿' + rows.map((r) => r.map(esc).join(sep)).join('\r\n') + '\r\n'
}
