import { useEffect, useState, type RefObject } from 'react'
import { flushSync } from 'react-dom'
import { listAllExpenses } from '../lib/api'
import { readCache, writeCache } from '../lib/cache'
import { dayTitle } from '../lib/dates'
import { formatKop } from '../lib/money'
import { useSheetDismiss } from '../lib/motion'
import { addExpenses, withPending } from '../lib/offline'
import { guessCategory, knownNames, parsePhrase, sameNamed, withoutItem, type KnownNames } from '../lib/phrase'
import { plural } from '../lib/stats'
import type { Category, Expense } from '../lib/types'
import { otherCategory } from '../lib/unsorted'
import { voiceReady } from '../lib/voice'
import { useKeyboard } from '../lib/useKeyboard'
import { CategoryBadge } from './CategoryBadge'
import { CategoryGrid } from './CategoryGrid'
import { Icon } from './Icon'
import { Listening } from './Listening'
import { Button, ErrorText, Sheet, SheetHead, Skeleton } from './ui'

const HEIGHT = 480 // fits three rows: listening, recognising and the result take the same place
const NAMES = 'names' // names with their categories, kept on the device for work offline

/** Several expenses from one phrase: said to our microphone, dictated with the one on the phone's keyboard, or typed. */
export function PhraseSheet({ categories, field, listen, onClose, onSaved }: {
  categories: Category[]
  field: RefObject<HTMLTextAreaElement | null> // the page puts the cursor here, see useExpenseEditor
  listen: boolean // start with our own microphone instead of the field
  onClose: () => void
  onSaved: (rows: Expense[]) => void
}) {
  const { closing, dismiss } = useSheetDismiss()
  const close = () => dismiss(onClose)
  const keyboard = useKeyboard()
  const [listening, setListening] = useState(listen)
  const [title, setTitle] = useState('Мікрофон')
  const [text, setText] = useState('')
  const [picked, setPicked] = useState<Record<string, string>>({}) // by name, so that it survives further typing
  const [picking, setPicking] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const otherId = otherCategory(categories)?.id
  const [known, setKnown] = useState<KnownNames | null>(() => readCache<KnownNames>(NAMES) ?? null) // null while loading
  useEffect(() => {
    let cancelled = false
    const giveUp = () => { if (!cancelled) setKnown((cur) => cur ?? []) } // the built-in guesses still work
    const slow = setTimeout(giveUp, 4000) // a poor connection must not hold up saving
    listAllExpenses().then(
      (rows) => {
        const names = knownNames(withPending(rows, '0001-01-01', '9999-12-31'), otherId)
        writeCache(NAMES, names)
        if (!cancelled) setKnown(names)
      },
      giveUp,
    )
    return () => { cancelled = true; clearTimeout(slow) }
  }, [otherId])

  const active = categories.filter((c) => !c.archived)
  const items = parsePhrase(text).map((i) => ({ ...i, categoryId: picked[i.title] ?? guessCategory(i.title, known ?? [], categories) }))
  const ready = items.filter((i) => i.kop > 0)
  const total = ready.reduce((s, i) => s + i.kop, 0)
  const waiting = known === null && ready.some((i) => !i.categoryId)
  const days = [...new Set(items.map((i) => i.date))]

  /** Puts the cursor where the missing amount belongs. */
  function askAmount(end: number) {
    const el = field.current
    if (!el) return
    const next = `${text.slice(0, end)} ${text.slice(end)}`
    flushSync(() => setText(next)) // a cursor set before the text is redrawn would jump to its end
    el.focus()
    el.setSelectionRange(end + 1, end + 1)
  }
  /** Drawn at once, within the tap: only then iPhone shows the keyboard. */
  function type() {
    flushSync(() => setListening(false))
    field.current?.focus({ preventScroll: true })
  }

  if (listening) {
    return (
      <Sheet closing={closing} onClose={close} label="Запис голосом" minHeight={HEIGHT}>
        <SheetHead title={title} onCancel={close} action={<Button variant="link" className="text-accent" onClick={type}>Писати</Button>} />
        {!closing && <Listening onTitle={setTitle} onType={type} onText={(said) => { setText((t) => (t.trim() ? `${t.trim().replace(/[.,;]+$/, '')}, ${said}` : said)); setListening(false) }} />}
      </Sheet>
    )
  }

  async function save() {
    if (saving || !ready.length) return
    setSaving(true)
    setError('')
    try {
      const rows = await addExpenses(ready.map((i) => ({ amount_kop: i.kop, category_id: i.categoryId, spent_on: i.date, period_end: null, comment: i.title })))
      dismiss(() => onSaved(rows))
    } catch (e) {
      setError((e as Error).message)
      setSaving(false)
    }
  }

  return (
    <Sheet
      closing={closing}
      onClose={close}
      label="Кількома словами"
      keyboard={keyboard}
      minHeight={HEIGHT}
      footer={<>
        <ErrorText>{error}</ErrorText>
        <Button variant="big" disabled={!ready.length || waiting || saving || closing} onClick={save}>
          {saving ? 'Зберігаю…' : ready.length ? `Записати ${ready.length} ${plural(ready.length, 'витрату', 'витрати', 'витрат')} · ${formatKop(total)}` : 'Записати'}
        </Button>
      </>}
    >
      <SheetHead
        title="Кількома словами"
        onCancel={close}
        action={voiceReady() ? <Button variant="icon" className="text-accent" aria-label="Сказати ще" onClick={() => setListening(true)}><Icon name="mic" /></Button> : undefined}
      />
      <textarea
        ref={field}
        rows={2}
        value={text}
        onChange={(e) => setText(e.target.value)}
        maxLength={1000}
        aria-label="Витрати однією фразою"
        placeholder="Кава 85, хліб 40, таксі 180"
        className="w-full flex-none resize-none rounded-xl border-2 border-transparent bg-surface-2 px-3 py-2 text-[17px] leading-snug text-ink outline-none placeholder:text-muted focus:border-accent"
      />
      {items.length === 0 && <p className="m-0 text-center text-[13px] text-muted">Торкніться мікрофона на клавіатурі й скажіть, що купили і за скільки. Або просто напишіть.</p>}
      {days.map((day) => (
        <section key={day} className="flex-none">
          <h3 className="mx-1 mt-0 mb-1.5 text-[13px] font-normal text-muted">{dayTitle(day)}</h3>
          <div className="overflow-hidden rounded-2xl border border-line">
            {items.map((i, n) => i.date === day && (
              <div key={n} className="flex min-h-[54px] items-stretch border-b border-line last:border-b-0">
                <button type="button" onClick={() => setPicking(i.title)} aria-label={`${i.title}${i.kop > 0 ? `, ${formatKop(i.kop)}` : ''}. Вибрати категорію`} className="flex min-w-0 flex-1 items-center gap-3 pl-3 text-left transition-colors active:bg-surface-2">
                  <RowCategory title={i.title} category={active.find((c) => c.id === i.categoryId)} loading={known === null} />
                  {i.kop > 0 && <span className="pr-1 text-[15px] font-semibold whitespace-nowrap">{formatKop(i.kop)}</span>}
                </button>
                {i.kop === 0 && <button type="button" onClick={() => askAmount(i.end)} aria-label={`Вписати суму для «${i.title}»`} className={`px-2 text-sm font-medium ${askTone}`}>Скільки?</button>}
                <button type="button" onClick={() => setText(withoutItem(items, n))} aria-label={`Прибрати «${i.title}»`} className="flex w-11 flex-none items-center justify-center text-muted transition-colors active:bg-surface-2"><Icon name="close" size={18} /></button>
              </div>
            ))}
          </div>
        </section>
      ))}
      {picking !== null && (
        <PickSheet
          title={picking}
          categories={active}
          value={items.find((i) => i.title === picking)?.categoryId ?? null}
          onPick={(id) => setPicked((p) => ({ ...p, [picking]: id }))}
          onClose={() => setPicking(null)}
        />
      )}
    </Sheet>
  )
}

const askTone = 'text-amber-700 dark:text-amber-400'

function RowCategory({ title, category, loading }: { title: string; category: Category | undefined; loading: boolean }) {
  return (
    <>
      {category ? <CategoryBadge category={category} size={34} />
        : loading ? <Skeleton className="size-[34px] flex-none rounded-[30%]" />
        : <span aria-hidden="true" className={`flex size-[34px] flex-none items-center justify-center rounded-[30%] border-2 border-dashed border-current font-bold ${askTone}`}>?</span>}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-[15px] font-medium">{title}</span>
        {category ? <span className="truncate text-[13px] text-muted">{category.name}</span>
          : loading ? <Skeleton className="mt-1 h-3 w-20" />
          : <span className={`text-[13px] ${askTone}`}>Виберіть категорію</span>}
      </span>
    </>
  )
}

function PickSheet({ title, categories, value, onPick, onClose }: { title: string; categories: Category[]; value: string | null; onPick: (id: string) => void; onClose: () => void }) {
  const { closing, dismiss } = useSheetDismiss()
  const close = () => dismiss(onClose)
  return (
    <Sheet closing={closing} onClose={close} label={`Категорія для «${title}»`}>
      <SheetHead title={title.length > 22 ? `${title.slice(0, 21)}…` : title} onCancel={close} />
      <CategoryGrid categories={categories} value={value} onChange={(id) => { onPick(id); close() }} />
      {/* A name that is also a category always starts in that category. */}
      {!sameNamed(title, categories) && <p className="m-0 text-center text-[13px] text-muted">Після запису застосунок пам'ятатиме цю категорію.</p>}
    </Sheet>
  )
}
