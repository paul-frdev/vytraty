import { categoryColor } from '../lib/palette'
import type { Category } from '../lib/types'

export function CategoryBadge({ category, size = 40 }: { category: Category | undefined; size?: number }) {
  const label = category?.name ?? '?'
  return (
    <span className="badge" style={{ width: size, height: size, background: categoryColor(category), fontSize: size * 0.4 }} aria-hidden="true">
      {label.charAt(0)}
    </span>
  )
}
