import { useEffect, useRef } from 'react'
import { Icon } from './Icon'

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', ',', '0', 'del']

/** Applies one keypad press to the amount text. */
function nextAmount(a: string, k: string) {
  if (k === 'del') return a.slice(0, -1)
  if (k === ',') return a.includes(',') ? a : (a || '0') + ','
  const [, frac] = a.split(',')
  if (frac !== undefined && frac.length >= 2) return a
  if (a.replace(',', '').length >= 9) return a
  return a === '0' ? k : a + k
}

/** Amount keypad of a popup; a physical keyboard works too while that popup is on top. */
export function Keypad({ value, onChange }: { value: () => string; onChange: (amount: string) => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const press = (k: string) => onChange(nextAmount(value(), k))
  const pressRef = useRef(press)
  useEffect(() => { pressRef.current = press })

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.target instanceof HTMLInputElement) return
      if ([...document.querySelectorAll('dialog[open]')].at(-1) !== ref.current?.closest('dialog')) return // another popup is on top
      if (/^[0-9]$/.test(e.key)) pressRef.current(e.key)
      else if (e.key === ',' || e.key === '.') pressRef.current(',')
      else if (e.key === 'Backspace') pressRef.current('del')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <div ref={ref} className="grid grid-cols-3 gap-2">
      {KEYS.map((k) => (
        <button
          key={k}
          type="button"
          onClick={() => press(k)}
          aria-label={k === 'del' ? 'Стерти' : k}
          className="press flex h-[52px] [@media(max-height:930px)]:h-11 items-center justify-center rounded-xl bg-surface-2 text-[22px] font-medium active:bg-line-strong"
        >
          {k === 'del' ? <Icon name="backspace" /> : k}
        </button>
      ))}
    </div>
  )
}
