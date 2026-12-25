import type { Session } from '@supabase/supabase-js'
import type { ReactNode } from 'react'
import { bestOffer } from '../lib/deals'
import { useSheetDismiss } from '../lib/motion'
import type { RecurringPayment, WatchItem } from '../lib/types'
import { Avatar, displayName } from '../pages/Account'
import { Icon, type IconName } from './Icon'
import { cn } from './styles'
import { Button, Modal, Skeleton } from './ui'

/** Pages opened from the side panel; they show over the current tab and go back to it. */
export type SidePage = 'account' | 'recurring' | 'deals'

const LINKS: { id: Exclude<SidePage, 'account'>; label: string; icon: IconName }[] = [
  { id: 'recurring', label: 'Регулярні платежі', icon: 'repeat' },
  { id: 'deals', label: 'Акції на мої товари', icon: 'tag' },
]

interface Props { session: Session; page: SidePage | null; onOpen: (page: SidePage) => void; onTour: () => void; onNews: () => void }

/** Desktop: the same pages as compact rows under the tabs, always visible. */
export function SideLinks({ session, page, onOpen, onTour, onNews }: Props) {
  const row = (id: SidePage, icon: ReactNode, label: string) => (
    <button
      key={id}
      type="button"
      aria-current={page === id ? 'page' : undefined}
      onClick={() => onOpen(id)}
      className={cn('flex h-12 flex-none items-center gap-3 rounded-xl px-3 text-left text-[15px] transition-colors', page === id ? 'bg-accent-soft font-semibold text-accent' : 'text-muted')}
    >
      <span className="flex w-[22px] flex-none justify-center">{icon}</span>
      <span className="min-w-0 truncate">{label}</span>
    </button>
  )
  return (
    <div data-tour="menu" className="mt-3 hidden flex-col gap-1 border-t border-line pt-4 lg:flex">
      {LINKS.map((l) => row(l.id, <Icon name={l.icon} />, l.label))}
      {row('account', <Avatar user={session.user} size={26} />, 'Особистий кабінет')}
      <div className="mt-3 flex flex-col border-t border-line pt-3">
        <HelpLinks onTour={onTour} onNews={onNews} />
      </div>
    </div>
  )
}

/** «Що нового» and the tour, to open again at any time. */
function HelpLinks({ onTour, onNews }: { onTour: () => void; onNews: () => void }) {
  const link = (label: string, icon: IconName, onClick: () => void) => (
    <button type="button" onClick={onClick} className="flex min-h-12 items-center gap-3 rounded-xl px-3 text-left text-[15px] text-muted transition-colors active:bg-surface-2">
      <span className="flex w-[22px] flex-none justify-center"><Icon name={icon} size={20} /></span>{label}
    </button>
  )
  return <>{link('Що нового', 'sparkle', onNews)}{link('Екскурсія', 'compass', onTour)}</>
}

/** Phones: a panel that slides out from the left edge. */
export function SideDrawer({ session, page, onOpen, recurring, watch, onClose, onTour, onNews }: Props & {
  recurring: RecurringPayment[] | null // null while loading
  watch: WatchItem[] | null // null while loading
  onClose: () => void
}) {
  const { closing, dismiss } = useSheetDismiss()
  const close = () => dismiss(onClose)
  // The page changes at once, under the panel that is sliding away.
  const open = (p: SidePage) => { onOpen(p); close() }
  const notes = { recurring: recurring && recurringNote(recurring), deals: watch && dealsNote(watch) }
  const rowClass = (id: SidePage) => cn('flex w-full items-center gap-3 rounded-2xl p-3 text-left transition-colors active:bg-surface-2', page === id && 'bg-accent-soft')

  return (
    <Modal closing={closing} onClose={close} label="Бокова панель" className="items-stretch justify-start">
      <nav
        aria-label="Бокова панель"
        className={cn(
          'flex w-[min(320px,86vw)] flex-col gap-1 overflow-y-auto bg-surface px-3 pt-[calc(12px+env(safe-area-inset-top))] pb-[calc(16px+env(safe-area-inset-bottom))]',
          closing ? 'animate-drawer-out' : 'animate-drawer-in',
        )}
      >
        <Button variant="icon" aria-label="Закрити панель" className="self-end" onClick={close}><Icon name="close" size={20} /></Button>
        <button type="button" aria-current={page === 'account' ? 'page' : undefined} onClick={() => open('account')} className={rowClass('account')}>
          <Avatar user={session.user} size={44} />
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="truncate text-[17px] font-semibold">{displayName(session.user)}</span>
            <span className="truncate text-[13px] text-muted">Особистий кабінет</span>
          </span>
        </button>
        <div className="mx-3 my-2 border-t border-line" />
        {LINKS.map((l) => (
          <button key={l.id} type="button" aria-current={page === l.id ? 'page' : undefined} onClick={() => open(l.id)} className={rowClass(l.id)}>
            <span className="inline-flex size-11 flex-none items-center justify-center rounded-full bg-accent-soft text-accent"><Icon name={l.icon} /></span>
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="text-[15px] font-semibold">{l.label}</span>
              {notes[l.id] === null ? <Skeleton className="my-1 h-3 w-32" /> : <span className="truncate text-[13px] text-muted">{notes[l.id]}</span>}
            </span>
          </button>
        ))}
        <div className="mt-auto flex flex-col border-t border-line pt-2">
          <HelpLinks onTour={() => dismiss(() => { onClose(); onTour() })} onNews={() => dismiss(() => { onClose(); onNews() })} />
        </div>
      </nav>
    </Modal>
  )
}

/** Opens the drawer; not shown on desktop, where the panel is always visible. */
export function MenuButton({ onClick }: { onClick: () => void }) {
  return <Button variant="icon" data-tour="menu" aria-label="Відкрити бокову панель" className="-ml-2.5 lg:hidden" onClick={onClick}><Icon name="menu" /></Button>
}

function recurringNote(list: RecurringPayment[]) {
  const active = list.filter((r) => r.active).length
  return active ? `Активних: ${active}` : 'Підписки, оренда, комуналка'
}

function dealsNote(list: WatchItem[]) {
  const onSale = list.filter((i) => bestOffer(i.offers)?.old_price_kop != null).length
  if (onSale) return `В акції зараз: ${onSale} з ${list.length}`
  return list.length ? 'Зараз акцій немає' : 'Де зараз дешевше'
}
