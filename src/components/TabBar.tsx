import type { ReactNode } from 'react'
import { Icon, type IconName } from './Icon'
import { cn } from './styles'

export type Tab = 'expenses' | 'summary' | 'budget' | 'settings'

const TABS: { id: Tab; label: string; icon: IconName }[] = [
  { id: 'expenses', label: 'Витрати', icon: 'list' },
  { id: 'summary', label: 'Підсумки', icon: 'pie' },
  { id: 'budget', label: 'Бюджет', icon: 'wallet' },
  { id: 'settings', label: 'Налаштування', icon: 'settings' },
]

/** `tab` is null while a side panel page is open. `children` go under the tabs in the desktop sidebar. */
export function TabBar({ tab, onChange, children }: { tab: Tab | null; onChange: (t: Tab) => void; children?: ReactNode }) {
  return (
    <nav
      aria-label="Розділи"
      className={cn(
        'fixed inset-x-0 bottom-0 z-[5] grid h-[calc(var(--tabbar-h)+env(safe-area-inset-bottom))] grid-cols-4 border-t border-line bg-surface pb-[calc(8px+env(safe-area-inset-bottom))]',
        'lg:top-0 lg:right-auto lg:h-auto lg:flex lg:w-(--sidebar-w) lg:flex-col lg:gap-1 lg:overflow-y-auto lg:border-t-0 lg:border-r lg:px-3 lg:py-6',
      )}
    >
      {TABS.map((t) => {
        const active = t.id === tab
        return (
          <button
            key={t.id}
            type="button"
            data-tour={t.id}
            aria-current={active ? 'page' : undefined}
            onClick={() => onChange(t.id)}
            className={cn(
              'flex flex-col items-center justify-center gap-1 text-xs transition-colors [-webkit-tap-highlight-color:transparent]',
              'lg:h-12 lg:flex-none lg:flex-row lg:justify-start lg:gap-3 lg:rounded-xl lg:px-3 lg:text-[15px]',
              active ? 'font-semibold text-accent lg:bg-accent-soft' : 'text-muted',
            )}
          >
            <span className={cn('transition-transform duration-200 ease-(--ease-soft)', active && '-translate-y-0.5 lg:translate-y-0')}><Icon name={t.icon} /></span>
            <span>{t.label}</span>
          </button>
        )
      })}
      {children}
    </nav>
  )
}
