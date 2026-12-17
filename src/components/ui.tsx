import { forwardRef, type ButtonHTMLAttributes, type HTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from 'react'
import { buttonClass, cn, fieldClass, type ButtonVariant } from './styles'

export function Button({ variant = 'primary', className, type = 'button', ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant }) {
  return <button type={type} className={buttonClass(variant, className)} {...rest} />
}

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...rest }, ref) {
  return <input ref={ref} className={cn(fieldClass, className)} {...rest} />
})

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(function Select({ className, ...rest }, ref) {
  return <select ref={ref} className={cn(fieldClass, 'appearance-auto', className)} {...rest} />
})

/** Label above a field, with the field's validation message under it. */
export function Field({ label, error, children, className }: { label: ReactNode; error?: string; children: ReactNode; className?: string }) {
  return (
    <label className={cn('flex flex-col gap-1 text-[15px] text-muted', className)}>
      {label}
      {children}
      <FieldError message={error} />
    </label>
  )
}

export function FieldError({ message, className }: { message?: string; className?: string }) {
  if (!message) return null
  return <span role="alert" className={cn('text-sm text-danger', className)}>{message}</span>
}

export function ErrorText({ children, className }: { children: ReactNode; className?: string }) {
  if (!children) return null
  return <p role="alert" className={cn('m-0 text-sm text-danger', className)}>{children}</p>
}

export function Card({ padded, className, as: Tag = 'div', ...rest }: HTMLAttributes<HTMLElement> & { padded?: boolean; as?: 'div' | 'section' | 'form'; noValidate?: boolean }) {
  return <Tag className={cn('overflow-hidden rounded-2xl border border-line bg-surface', padded && 'flex flex-col items-start gap-2 p-4', className)} {...rest} />
}

export function PageHeader({ children }: { children: ReactNode }) {
  return <header className="sticky top-0 z-[2] flex flex-col gap-3 border-b border-line bg-surface px-4 pt-4 pb-3">{children}</header>
}

export function PageBody({ children, gap }: { children: ReactNode; gap?: boolean }) {
  return <main className={cn('stagger flex flex-col px-4 pb-[100px]', gap ? 'gap-3 pt-3' : 'gap-1 pt-2')}>{children}</main>
}

export function PageTitle({ children }: { children: ReactNode }) {
  return <h1 className="m-0 text-[22px] font-bold">{children}</h1>
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return <h2 className="mx-1 mt-4 mb-1 text-[15px] font-semibold">{children}</h2>
}

/** Pill toggle used for category filters and the "Період" switch. */
export function Chip({ on, className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { on?: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      className={cn('press h-9 flex-none rounded-full border px-3.5 text-sm font-medium', on ? 'border-accent bg-accent text-white' : 'border-line-strong bg-surface', className)}
      {...rest}
    />
  )
}

/** Grey placeholder block shown while data loads. Size it with Tailwind classes. */
export function Skeleton({ className, style }: { className?: string; style?: React.CSSProperties }) {
  return <span aria-hidden="true" style={style} className={cn('block animate-pulse rounded-md bg-surface-2', className)} />
}

/** Wraps a group of skeletons so screen readers hear "loading" once. */
export function Loading({ children, label = 'Завантаження…', className }: { children: ReactNode; label?: string; className?: string }) {
  return (
    <div role="status" aria-busy="true" className={className}>
      <span className="sr-only">{label}</span>
      {children}
    </div>
  )
}

/** Bottom sheet on phones, centred dialog on desktop, with enter/exit animation. */
export function Sheet({ closing, onClose, label, children, as = 'div', onSubmit }: {
  closing: boolean
  onClose: () => void
  label: string
  children: ReactNode
  as?: 'div' | 'form'
  onSubmit?: React.FormEventHandler<HTMLFormElement>
}) {
  const panel = cn(
    'flex max-h-dvh w-full max-w-[480px] flex-col gap-3.5 overflow-y-auto rounded-t-3xl bg-surface px-5 pt-3 pb-[calc(20px+env(safe-area-inset-bottom))] lg:rounded-3xl',
    closing ? 'animate-sheet-out lg:animate-fade-out' : 'animate-sheet-in lg:animate-pop-in',
  )
  const inner = (
    <>
      <div className="h-1 w-10 self-center rounded-sm bg-line-strong" />
      {children}
    </>
  )
  const panelProps = { className: panel, role: 'dialog', 'aria-modal': true, 'aria-label': label, onClick: (e: React.MouseEvent) => e.stopPropagation() } as const
  return (
    <div
      className={cn('fixed inset-0 z-10 flex items-end justify-center bg-slate-900/55 lg:items-center', closing ? 'animate-fade-out' : 'animate-fade-in')}
      onClick={onClose}
    >
      {as === 'form' ? <form {...panelProps} onSubmit={onSubmit} noValidate>{inner}</form> : <div {...panelProps}>{inner}</div>}
    </div>
  )
}

export function SheetHead({ title, onCancel, action }: { title: string; onCancel: () => void; action?: ReactNode }) {
  return (
    <div className="flex items-center justify-between">
      <Button variant="link" onClick={onCancel}>Скасувати</Button>
      <h2 className="m-0 text-[17px] font-semibold">{title}</h2>
      {action ?? <span className="w-11" />}
    </div>
  )
}


/** Short message above the tab bar with one action, e.g. «Повернути» after a delete. */
export function Toast({ children, action, onAction }: { children: ReactNode; action: string; onAction: () => void }) {
  return (
    <div
      role="status"
      className="fixed inset-x-4 bottom-[calc(var(--tabbar-h)+96px+env(safe-area-inset-bottom))] z-[5] mx-auto flex max-w-[420px] animate-rise-in items-center gap-3 rounded-2xl bg-ink py-2 pr-2 pl-4 text-sm text-surface shadow-lg lg:bottom-6 lg:left-[200px]"
    >
      <span className="flex-1">{children}</span>
      <button type="button" onClick={onAction} className="press min-h-10 rounded-xl px-3 font-semibold text-accent-soft underline-offset-2 hover:underline">{action}</button>
    </div>
  )
}
