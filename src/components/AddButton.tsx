import { useEffect, useRef, useState } from 'react'
import { Icon, type IconName } from './Icon'
import { cn } from './styles'

/** The round «+» of the main screen. A tap shows two ways to add an expense above it, the one closest to the thumb by voice. */
export function AddButton({ onForm, onVoice }: { onForm: () => void; onVoice: () => void }) {
  const [open, setOpen] = useState(false)
  const main = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!open) return
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); main.current?.focus() } }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [open])

  // Called within the tap: iPhone shows the keyboard and turns the microphone on only then.
  const pick = (then: () => void) => { setOpen(false); then() }

  return (
    <>
      {open && <div aria-hidden="true" onClick={() => setOpen(false)} className="fixed inset-0 z-[6] animate-fade-in bg-slate-900/55" />}
      <div className={cn('pointer-events-none fixed right-5 bottom-[calc(var(--tabbar-h)+20px+env(safe-area-inset-bottom))] flex flex-col-reverse items-end gap-3.5 lg:right-[calc(50%-340px)]', open ? 'z-[7]' : 'z-[4]')}>
        <button
          ref={main}
          type="button"
          data-tour="add"
          aria-label={open ? 'Закрити' : 'Додати витрату'}
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="press pointer-events-auto flex size-15 animate-fab-in items-center justify-center rounded-full bg-accent text-white shadow-[0_6px_16px_rgba(15,118,110,0.35)] active:scale-92"
        >
          <span className={cn('transition-transform duration-200 ease-(--ease-soft)', open && 'rotate-45')}><Icon name="plus" size={28} /></span>
        </button>
        {open && <>
          <Option icon="mic" label="Голосом" onClick={() => pick(onVoice)} />
          <Option icon="edit" label="Вручну" onClick={() => pick(onForm)} />
        </>}
      </div>
    </>
  )
}

function Option({ icon, label, onClick }: { icon: IconName; label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="press pointer-events-auto flex animate-rise-in items-center gap-3 rounded-full">
      <span className="rounded-xl bg-surface dark:bg-surface-2 px-3.5 py-2 text-[15px] font-semibold text-ink shadow-md">{label}</span>
      <span className="flex size-15 items-center justify-center rounded-full bg-surface dark:bg-surface-2 text-accent shadow-md"><Icon name={icon} size={26} /></span>
    </button>
  )
}
