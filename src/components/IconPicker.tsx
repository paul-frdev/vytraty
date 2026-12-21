import { useState } from 'react'
import { ICON_GROUPS, firstSymbol } from '../lib/categoryIcons'
import { cn } from './styles'
import { Input } from './ui'

const tile = 'press inline-flex size-11 items-center justify-center rounded-xl text-[22px]'

/** Emoji grid with a «none» option and a field for any emoji. `value` null = none. */
export function IconPicker({ value, onChange, noneLabel }: { value: string | null; onChange: (icon: string | null) => void; noneLabel: string }) {
  const [custom, setCustom] = useState('')
  return (
    <section className="flex flex-col gap-2">
      <h3 className="m-0 text-[13px] font-semibold text-muted">Іконка</h3>
      <div className="flex gap-2">
        <button type="button" aria-pressed={value === null} onClick={() => onChange(null)}
          className={cn('press min-h-11 rounded-xl border px-3 text-sm', value === null ? 'border-accent bg-accent-soft text-accent' : 'border-line-strong')}>
          {noneLabel}
        </button>
        <Input className="w-auto flex-1" placeholder="Свій емодзі" aria-label="Свій емодзі" maxLength={16} value={custom}
          onChange={(e) => { setCustom(e.target.value); const s = firstSymbol(e.target.value); if (s) onChange(s) }} />
      </div>
      {ICON_GROUPS.map((g) => (
        <div key={g.title} className="flex flex-col gap-1">
          <span className="text-[12px] text-muted">{g.title}</span>
          <div className="grid grid-cols-6 gap-1">
            {g.icons.map((i) => (
              <button key={i} type="button" aria-label={i} aria-pressed={i === value} onClick={() => onChange(i)}
                className={cn(tile, i === value ? 'bg-accent-soft ring-2 ring-accent' : 'hover:bg-surface-2')}>{i}</button>
            ))}
          </div>
        </div>
      ))}
    </section>
  )
}
