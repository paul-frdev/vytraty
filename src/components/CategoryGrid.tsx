import type { Category } from '../lib/types'
import { CategoryBadge } from './CategoryBadge'
import { cn } from './styles'
import { Skeleton } from './ui'

/** Categories as a grid of buttons, one picked. Placeholders are shown while there are none yet. */
export function CategoryGrid({ categories, value, onChange }: { categories: Category[]; value: string | null; onChange: (id: string) => void }) {
  return (
    <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label="Категорія">
      {categories.length === 0 && Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-[68px] rounded-[14px]" />)}
      {categories.map((c) => {
        const on = c.id === value
        return (
          <button
            key={c.id}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(c.id)}
            className={cn(
              'press flex min-h-[68px] flex-col items-center justify-center gap-1 rounded-[14px] px-0.5 py-1.5 text-xs font-medium [overflow-wrap:anywhere]',
              on ? 'border-2 border-accent bg-accent-soft' : 'border border-line bg-surface',
            )}
          >
            <CategoryBadge category={c} size={32} />
            <span>{c.name}</span>
          </button>
        )
      })}
    </div>
  )
}
