import { useState } from 'react'
import { useSheetDismiss } from '../lib/motion'
import { errorText } from '../lib/offline'
import { CATEGORY_COLORS, categoryColor } from '../lib/palette'
import type { Category } from '../lib/types'
import { CategoryBadge } from './CategoryBadge'
import { cn } from './styles'
import { IconPicker } from './IconPicker'
import { Button, ErrorText, Sheet, SheetHead } from './ui'

/** Popup for a category's look: icon (emoji) and colour. Saves both at once. */
export function CategoryStyleSheet({ category, onSave, onClose }: {
  category: Category
  onSave: (patch: Pick<Category, 'icon' | 'color'>) => Promise<void>
  onClose: () => void
}) {
  const { closing, dismiss } = useSheetDismiss()
  const [icon, setIcon] = useState<string | null>(category.icon?.trim() || null)
  const [color, setColor] = useState(categoryColor(category))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const close = () => dismiss(onClose)
  const colors = CATEGORY_COLORS.includes(color) ? CATEGORY_COLORS : [...CATEGORY_COLORS, color]

  async function save() {
    setBusy(true); setError('')
    try { await onSave({ icon, color }); close() } catch (e) { setError(errorText(e)); setBusy(false) }
  }

  return (
    <Sheet closing={closing} onClose={close} label={`Іконка і колір: ${category.name}`}>
      <SheetHead title="Іконка і колір" onCancel={close} action={<Button variant="link" className="font-semibold text-accent" disabled={busy} onClick={save}>Зберегти</Button>} />
      <div className="flex items-center gap-3">
        <CategoryBadge category={{ name: category.name, icon, color }} size={48} />
        <span className="text-[17px] font-semibold">{category.name}</span>
      </div>
      <ErrorText>{error}</ErrorText>

      <section className="flex flex-col gap-2">
        <h3 className="m-0 text-[13px] font-semibold text-muted">Колір</h3>
        <div className="flex flex-wrap gap-2">
          {colors.map((c) => (
            <button key={c} type="button" aria-label={`Колір ${c}`} aria-pressed={c === color} onClick={() => setColor(c)}
              className={cn('press size-9 rounded-full ring-offset-2 ring-offset-surface', c === color && 'ring-2 ring-ink')} style={{ background: c }} />
          ))}
          <label className="press relative inline-flex size-9 cursor-pointer items-center justify-center rounded-full border border-dashed border-line-strong text-muted" title="Свій колір">
            +
            <input type="color" className="absolute inset-0 cursor-pointer opacity-0" value={color} onChange={(e) => setColor(e.target.value)} aria-label="Свій колір" />
          </label>
        </div>
      </section>

      <IconPicker value={icon} onChange={setIcon} noneLabel={`Без іконки (${category.name.charAt(0)})`} />
    </Sheet>
  )
}
