export interface YM { y: number; m: number }

export function currentYM(): YM {
  const d = new Date()
  return { y: d.getFullYear(), m: d.getMonth() }
}

export function shiftYM({ y, m }: YM, delta: number): YM {
  const t = new Date(y, m + delta, 1)
  return { y: t.getFullYear(), m: t.getMonth() }
}

export function sameYM(a: YM, b: YM): boolean {
  return a.y === b.y && a.m === b.m
}

/**
 * Up to which day a month is compared with the one before: today's day while the month is still going,
 * null (whole months) when it is over, on its last day, or when the month before is no longer than that.
 */
export function compareUpToDay(ym: YM): number | null {
  const { days, passed } = monthProgress(ym)
  const prev = shiftYM(ym, -1)
  const prevDays = new Date(prev.y, prev.m + 1, 0).getDate()
  return passed > 0 && passed < days && passed < prevDays ? passed : null
}

/** Days in month, and how many of them have passed (counting today) — for budget pace. */
export function monthProgress({ y, m }: YM): { days: number; passed: number } {
  const days = new Date(y, m + 1, 0).getDate()
  const now = new Date()
  const cur = currentYM()
  if (sameYM({ y, m }, cur)) return { days, passed: now.getDate() }
  return { days, passed: y < cur.y || (y === cur.y && m < cur.m) ? days : 0 }
}
