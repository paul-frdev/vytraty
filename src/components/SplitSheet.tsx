import { useRef, useState } from 'react'
import { formatKop, kopToInput, parseAmount } from '../lib/money'
import { useSheetDismiss } from '../lib/motion'
import type { Category, Split } from '../lib/types'
import { CategoryGrid } from './CategoryGrid'
import { Icon } from './Icon'
import { Keypad } from './Keypad'
import { Button, Sheet, SheetHead } from './ui'

/** Takes a part of a receipt into another category, or changes a part already taken. */
export function SplitSheet({ categories, part, available, mainName, onSave, onRemove, onClose }: {
  categories: Category[] // those not used by the receipt yet, and the part's own
  part?: Split
  available: number // kopiyky the part must leave something of
  mainName: string
  onSave: (part: Split) => void
  onRemove: () => void
  onClose: () => void
}) {
  const { closing, dismiss } = useSheetDismiss()
  const close = () => dismiss(onClose)
  const [amount, setAmount] = useState(part ? kopToInput(part.amount_kop) : '')
  const typed = useRef(amount) // quick taps must not lose a digit between renders
  const [categoryId, setCategoryId] = useState<string | null>(part?.category_id ?? null)
  const kop = parseAmount(amount)
  const left = available - kop
  const change = (a: string) => { typed.current = a; setAmount(a) }

  return (
    <Sheet
      closing={closing}
      onClose={close}
      label="Частина чека"
      footer={<>
        <Keypad value={() => typed.current} onChange={change} />
        <Button variant="big" disabled={closing || !categoryId || kop <= 0 || left <= 0} onClick={() => dismiss(() => onSave({ category_id: categoryId!, amount_kop: kop }))}>
          {part ? 'Готово' : 'Відділити'}
        </Button>
      </>}
    >
      <SheetHead
        title="Частина чека"
        onCancel={close}
        action={part && <Button variant="danger-icon" aria-label="Прибрати частину" onClick={() => dismiss(onRemove)}><Icon name="trash" /></Button>}
      />
      <div className="py-1 text-center text-[44px] font-bold tracking-tight" aria-live="polite">
        {amount || '0'} <span className="text-muted">₴</span>
      </div>
      <p className={`m-0 -mt-3 text-center text-sm ${left > 0 ? 'text-muted' : 'text-danger'}`} role={left > 0 ? undefined : 'alert'}>
        {left > 0 ? `${mainName}: лишиться ${formatKop(left)}` : available > 1 ? `Частина має бути меншою за ${formatKop(available)}` : 'Сума чека замала, спершу збільште її'}
      </p>
      <CategoryGrid categories={categories} value={categoryId} onChange={setCategoryId} />
    </Sheet>
  )
}
