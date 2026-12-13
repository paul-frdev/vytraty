/** Default colors for categories, chosen to stay readable with white text. */
export const CATEGORY_COLORS = ['#15803d', '#1d4ed8', '#7c3aed', '#c2410c', '#be123c', '#a16207', '#0e7490', '#475569', '#9d174d', '#4d7c0f']

const BY_NAME: Record<string, string> = {
  'Їжа': '#15803d',
  'Транспорт': '#1d4ed8',
  'Житло': '#7c3aed',
  'Комунальні': '#0369a1',
  'Розваги': '#c2410c',
  "Здоров'я": '#be123c',
  'Одяг': '#a16207',
  "Зв'язок": '#0e7490',
  'Інше': '#475569',
}

export function categoryColor(c: { name: string; color: string | null } | undefined): string {
  if (!c) return '#475569'
  return c.color ?? BY_NAME[c.name] ?? '#475569'
}
