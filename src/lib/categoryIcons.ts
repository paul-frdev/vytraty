import type { Category } from './types'

/** Emoji offered in the category icon picker, grouped so the grid is easy to scan. */
export const ICON_GROUPS: { title: string; icons: string[] }[] = [
  { title: 'Їжа й покупки', icons: ['🍎', '🛒', '🥖', '🥩', '🥛', '☕', '🍕', '🍔', '🍣', '🍺', '🍷', '🍫'] },
  { title: 'Дім', icons: ['🏠', '💡', '🔥', '💧', '🧹', '🛋️', '🔧', '🪴', '🐶', '🐱', '👶', '🧺'] },
  { title: 'Транспорт', icons: ['🚌', '🚇', '🚕', '🚗', '⛽', '🅿️', '🚲', '🛴', '✈️', '🚆', '🛞', '🧾'] },
  { title: "Здоров'я й догляд", icons: ['💊', '🩺', '🦷', '💪', '🧘', '💇', '💅', '🧴', '👓', '🏥', '🩹', '🧠'] },
  { title: 'Розваги й навчання', icons: ['🎬', '🎮', '🎵', '📚', '🎓', '🎨', '⚽', '🎟️', '🏖️', '🎁', '🎉', '📺'] },
  { title: 'Інше', icons: ['👕', '👟', '📱', '💻', '🌐', '💳', '🏦', '💰', '📦', '🛠️', '❤️', '⭐'] },
]

/** First emoji / symbol of what the person typed (one grapheme), or null when empty. */
export function firstSymbol(text: string): string | null {
  const t = text.trim()
  if (!t) return null
  const Seg = (Intl as { Segmenter?: typeof Intl.Segmenter }).Segmenter
  if (Seg) return new Seg(undefined, { granularity: 'grapheme' }).segment(t)[Symbol.iterator]().next().value?.segment ?? null
  return Array.from(t)[0] ?? null
}

/** The category's look with the expense's own icon on top, when it has one. */
export function withIcon(category: Category | undefined, icon: string | null | undefined): Category | undefined {
  if (!icon) return category
  return { ...(category ?? { id: '', name: '?', color: null, sort_order: 0, archived: false }), icon }
}
