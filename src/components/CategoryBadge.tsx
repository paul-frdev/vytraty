import { categoryColor } from '../lib/palette'
import type { Category } from '../lib/types'

/** Coloured square with the category's icon, or the first letter of its name when no icon is chosen. */
export function CategoryBadge({ category, size = 40 }: { category: Pick<Category, 'name' | 'color' | 'icon'> | undefined; size?: number }) {
  const icon = category?.icon?.trim()
  return (
    <span
      className="inline-flex flex-none items-center justify-center rounded-[30%] font-bold text-white"
      style={{ width: size, height: size, background: categoryColor(category), fontSize: size * (icon ? 0.5 : 0.4), lineHeight: 1 }}
      aria-hidden="true"
    >
      {icon || (category?.name ?? '?').charAt(0)}
    </span>
  )
}
