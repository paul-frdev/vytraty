import { categoryColor } from '../lib/palette'
import type { Category } from '../lib/types'

export function CategoryBadge({ category, size = 40 }: { category: Category | undefined; size?: number }) {
  const label = category?.name ?? '?'
  return (
    <span
      className="inline-flex flex-none items-center justify-center rounded-[30%] font-bold text-white"
      style={{ width: size, height: size, background: categoryColor(category), fontSize: size * 0.4 }}
      aria-hidden="true"
    >
      {label.charAt(0)}
    </span>
  )
}
