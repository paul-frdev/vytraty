import { useState } from 'react'
import { readTheme, saveTheme, type Theme } from '../lib/theme'
import { cn } from './styles'

const OPTIONS: { id: Theme; label: string }[] = [
  { id: 'system', label: 'Системна' },
  { id: 'light', label: 'Світла' },
  { id: 'dark', label: 'Темна' },
]

/** Native radio buttons drawn as one segmented switch; the choice applies at once. */
export function ThemeSwitch() {
  const [theme, setTheme] = useState(readTheme)
  const choose = (t: Theme) => { setTheme(t); saveTheme(t) }
  return (
    <div role="radiogroup" aria-label="Тема" className="grid w-full grid-cols-3 gap-1 rounded-xl bg-surface-2 p-1">
      {OPTIONS.map((o) => (
        <label
          key={o.id}
          className={cn(
            'relative flex h-11 cursor-pointer items-center justify-center rounded-[9px] text-[15px] transition-colors has-focus-visible:outline-2 has-focus-visible:outline-accent',
            theme === o.id ? 'bg-surface text-ink shadow-sm' : 'text-muted',
          )}
        >
          <input type="radio" name="theme" className="absolute inset-0 m-0 cursor-pointer opacity-0" checked={theme === o.id} onChange={() => choose(o.id)} />
          {o.label}
        </label>
      ))}
    </div>
  )
}
