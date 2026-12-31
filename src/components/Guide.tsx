import { useLayoutEffect, useState } from 'react'
import { NEWS_DATE, type GuideView } from '../lib/guide'
import { useSheetDismiss } from '../lib/motion'
import { Icon, type IconName } from './Icon'
import type { SidePage } from './SideMenu'
import type { Tab } from './TabBar'
import { cn } from './styles'
import { Button, Modal, Sheet } from './ui'

/** Welcome, tour and «Що нового». What is shown at start is decided in lib/guide.ts; the side panel opens them again. */
interface Props { view: GuideView; onView: (v: GuideView | null) => void; onAdd: (how?: 'form' | 'phrase') => void; onOpen: (p: SidePage) => void; onTab: (t: Tab) => void }

export function Guide({ view, onView, onAdd, onOpen, onTab }: Props) {
  if (view === 'tour') return <Tour onClose={() => onView(null)} onAdd={onAdd} />
  if (view === 'welcome') return <Welcome onClose={() => onView(null)} onStart={() => onView('tour')} />
  return <News onClose={() => onView(null)} onAdd={onAdd} onOpen={onOpen} onTab={onTab} />
}

function Welcome({ onClose, onStart }: { onClose: () => void; onStart: () => void }) {
  const { closing, dismiss } = useSheetDismiss()
  return (
    <Sheet closing={closing} onClose={() => dismiss(onClose)} label="Вітаємо">
      <svg className="mt-2 size-16 self-center" viewBox="0 0 512 512" aria-hidden="true"><rect width="512" height="512" rx="112" fill="#0f766e" /><path d="M206 150c18-22 46-34 78-34 52 0 88 30 88 74 0 30-16 52-46 68M306 362c-18 22-46 34-78 34-52 0-88-30-88-74 0-30 16-52 46-68M150 226h212M150 286h212" fill="none" stroke="#fff" strokeWidth="36" strokeLinecap="round" /></svg>
      <div className="flex flex-col gap-2 text-center">
        <h2 className="m-0 text-[22px] font-bold">Вітаємо у «Витратах»</h2>
        <p className="m-0 text-[15px] text-muted">Покажемо, що де лежить. Це 5 коротких підказок, менше ніж хвилина.</p>
      </div>
      <div className="mt-2 flex flex-col gap-1">
        <Button variant="big" onClick={() => dismiss(onStart)}>Показати</Button>
        <Button variant="link" onClick={() => dismiss(onClose)}>Пропустити</Button>
      </div>
      <p className="m-0 text-center text-[13px] text-muted">Екскурсію завжди можна відкрити з бокової панелі.</p>
    </Sheet>
  )
}

const STEPS: { target: string; title: string; text: string }[] = [
  { target: 'summary', title: 'Підсумки', text: 'Скільки й на що пішло за місяць, і чи більше це, ніж минулого.' },
  { target: 'budget', title: 'Бюджет', text: 'Задайте ліміт на місяць, і на головному екрані з\'явиться, скільки можна витрачати на день.' },
  { target: 'settings', title: 'Налаштування', text: 'Тут категорії, які можна змінити під себе, автоматичний запис оплат Apple Pay і резервна копія.' },
  { target: 'menu', title: 'Бокова панель', text: 'Регулярні платежі, акції на ваші товари та особистий кабінет.' },
  { target: 'add', title: 'Почнімо з першої витрати', text: 'Натисніть «+» і виберіть: вписати суму вручну чи сказати голосом.' },
]

/** Lights up one control at a time and explains it in a card with an arrow. */
function Tour({ onClose, onAdd }: { onClose: () => void; onAdd: () => void }) {
  const { closing, dismiss } = useSheetDismiss()
  const [i, setI] = useState(0)
  const [box, setBox] = useState<{ x: number; y: number; w: number; h: number; vw: number; vh: number } | null>(null)
  const step = STEPS[i]
  const last = i === STEPS.length - 1

  useLayoutEffect(() => {
    const measure = () => {
      // The panel button exists twice (phone and desktop); only one of them is on screen.
      const el = [...document.querySelectorAll(`[data-tour='${step.target}']`)].find((e) => e.getClientRects().length > 0)
      const r = el?.getBoundingClientRect()
      if (r) setBox({ x: r.x, y: r.y, w: r.width, h: r.height, vw: window.innerWidth, vh: window.innerHeight })
    }
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [step.target])

  if (!box) return null
  const pad = step.target === 'add' ? 6 : 2
  // The outline stays inside the screen for controls at its edge.
  const x1 = Math.max(5, box.x - pad)
  const y1 = Math.max(5, box.y - pad)
  const width = Math.min(360, box.vw - 32)
  const middle = box.x + box.w / 2
  const left = Math.max(16, Math.min(middle - width / 2, box.vw - width - 16))
  const above = box.y + box.h / 2 > box.vh / 2
  const gap = pad + 16

  return (
    <Modal closing={closing} onClose={() => dismiss(onClose)} label="Екскурсія застосунком" className="bg-transparent">
      <div className="absolute inset-0 overflow-hidden">
        <div
          className={cn('absolute shadow-[0_0_0_200vmax_rgb(15_23_42/0.62)] outline-2 outline-offset-2 outline-white transition-all duration-300 ease-(--ease-soft)', step.target === 'add' ? 'rounded-full' : 'rounded-2xl')}
          style={{ left: x1, top: y1, width: Math.min(box.x + box.w + pad, box.vw - 5) - x1, height: Math.min(box.y + box.h + pad, box.vh - 5) - y1 }}
        />
        <div
          key={i}
          className="absolute flex animate-rise-in flex-col gap-1.5 rounded-2xl bg-surface p-4 shadow-lg dark:bg-surface-2"
          style={{ left, width, ...(above ? { bottom: box.vh - box.y + gap } : { top: box.y + box.h + gap }) }}
        >
          <span className={cn('absolute size-3.5 rotate-45 bg-surface dark:bg-surface-2', above ? '-bottom-1.5' : '-top-1.5')} style={{ left: Math.max(16, Math.min(middle - left - 7, width - 30)) }} />
          <h2 className="m-0 text-[17px] font-semibold">{step.title}</h2>
          <p className="m-0 text-[15px] text-muted" aria-live="polite">{step.text}</p>
          <div className="mt-2 flex items-center gap-2">
            <span className="flex flex-1 items-center gap-1.5" role="img" aria-label={`Підказка ${i + 1} з ${STEPS.length}`}>
              {STEPS.map((s, n) => <span key={s.target} className={cn('h-1.5 rounded-full transition-all', n === i ? 'w-4 bg-accent' : 'w-1.5 bg-line-strong')} />)}
            </span>
            {i > 0 && <Button variant="link" className="px-2" onClick={() => setI(i - 1)}>Назад</Button>}
            {!last && <Button variant="link" className="px-2" onClick={() => dismiss(onClose)}>Пропустити</Button>}
            <Button onClick={() => (last ? dismiss(() => { onClose(); onAdd() }) : setI(i + 1))}>{last ? 'Додати' : 'Далі'}</Button>
          </div>
        </div>
      </div>
    </Modal>
  )
}

const newsDate = new Intl.DateTimeFormat('uk-UA', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(NEWS_DATE))

// Up to three rows; a tap opens `page` or `tab`, or one of the forms for new expenses. Change NEWS_DATE in lib/guide.ts together with it.
const NEWS: { icon: IconName; title: string; text: string; page?: SidePage; tab?: Tab; add?: 'form' | 'phrase' }[] = [
  { icon: 'income', title: 'Надходження', text: 'Запишіть зарплату, і в «Бюджеті» буде видно, скільки з неї лишилося.', tab: 'budget' },
  { icon: 'mic', title: 'Витрати голосом', text: 'Скажіть «кава 85, хліб 40», і буде дві витрати. Натисніть «+», потім «Голосом».', add: 'phrase' },
  { icon: 'calendar', title: 'Заплановані витрати', text: 'Подарунки чи квитки відкладаються з «Можна на день» наперед.', tab: 'budget' },
]

function News({ onClose, onAdd, onOpen, onTab }: { onClose: () => void; onAdd: (how?: 'form' | 'phrase') => void; onOpen: (p: SidePage) => void; onTab: (t: Tab) => void }) {
  const { closing, dismiss } = useSheetDismiss()
  return (
    <Sheet closing={closing} onClose={() => dismiss(onClose)} label="Що нового">
      <div className="flex items-baseline justify-between gap-3 pt-1">
        <h2 className="m-0 text-[22px] font-bold">Що нового</h2>
        <span className="text-[13px] text-muted">{newsDate}</span>
      </div>
      <div className="-mx-2 flex flex-col">
        {NEWS.map((n) => (
          <button key={n.title} type="button" onClick={() => dismiss(() => { onClose(); if (n.page) onOpen(n.page); else if (n.tab) onTab(n.tab); else onAdd(n.add) })} className="flex items-center gap-3 rounded-2xl p-2 text-left transition-colors active:bg-surface-2">
            <span className="inline-flex size-11 flex-none items-center justify-center rounded-full bg-accent-soft text-accent"><Icon name={n.icon} /></span>
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="text-[15px] font-semibold">{n.title}</span>
              <span className="text-[13px] text-muted">{n.text}</span>
            </span>
            <span className="text-muted"><Icon name="right" size={18} /></span>
          </button>
        ))}
      </div>
      <Button variant="big" onClick={() => dismiss(onClose)}>Зрозуміло</Button>
    </Sheet>
  )
}
