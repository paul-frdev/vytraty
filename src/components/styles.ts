import { twMerge } from 'tailwind-merge'

/** Joins class names, skipping empty ones; later Tailwind classes win over earlier conflicting ones. */
export function cn(...parts: (string | false | null | undefined)[]) {
  return twMerge(parts.filter(Boolean).join(' '))
}

export type ButtonVariant = 'primary' | 'big' | 'secondary' | 'link' | 'icon' | 'danger' | 'danger-icon' | 'google'

const variants: Record<ButtonVariant, string> = {
  primary: 'min-h-11 px-4 rounded-xl bg-accent text-white font-semibold hover:enabled:bg-accent-hover',
  big: 'min-h-[54px] w-full rounded-[14px] bg-accent text-white text-[17px] font-semibold hover:enabled:bg-accent-hover',
  secondary: 'min-h-11 px-4 rounded-xl border border-line-strong bg-surface',
  link: 'min-h-11 px-1 text-muted',
  icon: 'size-11 flex-none rounded-xl text-muted inline-flex items-center justify-center',
  danger: 'min-h-11 px-4 rounded-xl bg-danger text-white font-semibold disabled:opacity-50',
  'danger-icon': 'size-11 flex-none rounded-xl text-danger inline-flex items-center justify-center',
  google: 'min-h-[54px] w-full rounded-[14px] border border-line-strong bg-surface text-[17px] font-semibold flex items-center justify-center gap-2.5',
}

export function buttonClass(variant: ButtonVariant = 'primary', className?: string) {
  return cn('press', variants[variant], className)
}

export const fieldClass = 'h-11 w-full min-w-0 rounded-xl bg-surface-2 px-3 text-[15px] text-ink outline-accent placeholder:text-muted aria-invalid:outline-2 aria-invalid:outline-danger'

/** Row inside a card list, with a divider between rows. */
export const rowClass = 'flex items-center gap-2 border-b border-line px-3 py-2 last:border-b-0'

/** Colours for budget warnings ("close to the limit" / "over the limit"). */
export const warnTone = 'border-amber-300 bg-amber-50 text-amber-900'
export const overTone = 'border-red-300 bg-red-50 text-red-900'

/** Colour of a change against last month: spending more is amber, less is green. */
export const diffTone = (diff: number) => (diff > 0 ? 'text-amber-700 dark:text-amber-400' : 'text-emerald-700 dark:text-emerald-400')
