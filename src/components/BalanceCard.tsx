import type { ReactNode } from 'react'
import { formatKop } from '../lib/money'
import { cn } from './styles'
import { Icon } from './Icon'
import { Card, Skeleton } from './ui'

interface Props {
  income: number | null // null while loading
  spent: number
  onOpen?: () => void // opens «Надходження»
  onAdd?: () => void
}

/** Received against spent in the shown month, and what is left. */
export function BalanceCard({ income, spent, onOpen, onAdd }: Props) {
  const add = onAdd && income !== null && <button type="button" onClick={onAdd} className="min-h-12 w-full border-t border-line text-sm font-semibold text-accent">+ Додати надходження</button>
  const box = 'flex w-full flex-col items-start gap-1.5 p-4 text-left'
  const wrap = (body: ReactNode) => (
    <Card as="section" aria-label="Надходження">
      {onOpen ? <button type="button" onClick={onOpen} className={cn(box, 'transition-colors active:bg-surface-2')}>{body}</button> : <div className={box}>{body}</div>}
      {add}
    </Card>
  )

  if (income === null) {
    return (
      <Card as="section" padded aria-label="Надходження">
        <Skeleton className="h-3.5 w-40" /><Skeleton className="h-8 w-44" /><Skeleton className="h-2.5 w-full" /><Skeleton className="h-9 w-64 max-w-full" />
      </Card>
    )
  }
  const arrow = onOpen && <span className="-mr-1 text-muted"><Icon name="right" size={18} /></span>
  if (income === 0) {
    return wrap(
      <>
        <span className="flex w-full items-center justify-between text-[15px] font-semibold">Надходження{arrow}</span>
        <span className="text-[13px] text-muted">Цього місяця ще нічого не записано. Додайте зарплату чи переказ, і тут буде видно, скільки з них лишилося.</span>
      </>,
    )
  }
  const left = income - spent
  return wrap(
    <>
      <span className="flex w-full items-center justify-between text-[13px] text-muted">{left < 0 ? 'Витрачено понад надходження' : 'Лишилося з надходжень'}{arrow}</span>
      <span className={cn('text-[28px] leading-tight font-bold', left < 0 ? 'text-danger' : 'text-accent')}>{formatKop(Math.abs(left))}</span>
      <span className="my-1 block h-2.5 w-full overflow-hidden rounded-md bg-accent/20" aria-hidden="true">
        <span className="block h-full bg-ink/70 transition-[width] duration-400 ease-(--ease-soft)" style={{ width: `${Math.min(100, (spent / income) * 100)}%` }} />
      </span>
      <span className="grid w-full grid-cols-2 gap-3">
        <Part label="Витрачено" kop={spent} mark="bg-ink/70" />
        <Part label="Надійшло" kop={income} mark="bg-accent/20" />
      </span>
    </>,
  )
}

function Part({ label, kop, mark }: { label: string; kop: number; mark: string }) {
  return (
    <span className="flex min-w-0 flex-col">
      <span className="flex items-center gap-1.5 text-[13px] text-muted"><span className={cn('size-2.5 rounded-[3px]', mark)} aria-hidden="true" />{label}</span>
      <span className="text-[17px] font-semibold">{formatKop(kop)}</span>
    </span>
  )
}
