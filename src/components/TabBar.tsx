import { Icon, type IconName } from './Icon'

export type Tab = 'expenses' | 'summary' | 'budget' | 'settings'

const TABS: { id: Tab; label: string; icon: IconName }[] = [
  { id: 'expenses', label: 'Витрати', icon: 'list' },
  { id: 'summary', label: 'Підсумки', icon: 'pie' },
  { id: 'budget', label: 'Бюджет', icon: 'wallet' },
  { id: 'settings', label: 'Налаштування', icon: 'settings' },
]

export function TabBar({ tab, onChange }: { tab: Tab; onChange: (t: Tab) => void }) {
  return (
    <nav className="tabbar" aria-label="Розділи">
      {TABS.map((t) => (
        <button key={t.id} className={t.id === tab ? 'tab active' : 'tab'} aria-current={t.id === tab ? 'page' : undefined} onClick={() => onChange(t.id)}>
          <Icon name={t.icon} />
          <span>{t.label}</span>
        </button>
      ))}
    </nav>
  )
}
