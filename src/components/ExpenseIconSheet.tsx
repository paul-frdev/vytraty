import { useSheetDismiss } from '../lib/motion'
import type { Category } from '../lib/types'
import { CategoryBadge } from './CategoryBadge'
import { IconPicker } from './IconPicker'
import { Sheet, SheetHead } from './ui'

/** Picks an icon for one expense; «none» falls back to the category's look. Closes on pick. */
export function ExpenseIconSheet({ category, value, onPick, onClose }: {
  category: Category | undefined
  value: string | null
  onPick: (icon: string | null) => void
  onClose: () => void
}) {
  const { closing, dismiss } = useSheetDismiss()
  const close = () => dismiss(onClose)
  const fallback = <CategoryBadge category={category} size={22} />
  return (
    <Sheet closing={closing} onClose={close} label="Іконка витрати">
      <SheetHead title="Іконка витрати" onCancel={close} />
      <IconPicker
        value={value}
        onChange={(icon) => { onPick(icon); close() }}
        noneLabel={category ? `Як у категорії` : 'Без іконки'}
      />
      <p className="m-0 flex items-center gap-2 text-[13px] text-muted">{fallback} «Як у категорії» показує значок категорії{category ? ` «${category.name}»` : ''}.</p>
    </Sheet>
  )
}
