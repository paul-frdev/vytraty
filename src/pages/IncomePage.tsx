import type { ReactNode } from 'react'
import { BalanceCard } from '../components/BalanceCard'
import { CategoryBadge } from '../components/CategoryBadge'
import { Icon } from '../components/Icon'
import { LoadFailed } from '../components/LoadFailed'
import { MonthSwitcher } from '../components/MonthSwitcher'
import { cn, rowClass } from '../components/styles'
import { Button, Card, ErrorText, Loading, PageBody, PageHeader, PageTitle, SectionTitle, Skeleton } from '../components/ui'
import { useIncomeEditor } from '../components/useIncomeEditor'
import { dateTitle } from '../lib/dates'
import { incomeIn, incomeSource } from '../lib/income'
import { formatKop } from '../lib/money'
import { currentYM, sameYM, type YM } from '../lib/month'
import { dueLabel } from '../lib/recurring'
import { totalKop } from '../lib/stats'
import type { Income, RegularIncome } from '../lib/types'
import { useMonthExpenses } from '../lib/useMonthExpenses'

interface Props {
  income: Income[] | null // null while loading
  regular: RegularIncome[] | null
  ym: YM
  onYmChange: (ym: YM) => void
  reloadKey: number
  onBack: () => void
  onChanged: () => void
}

/** «Надходження»: opened from its card on «Бюджет» and «Підсумки». */
export function IncomePage({ income, regular, ym, onYmChange, reloadKey, onBack, onChanged }: Props) {
  const { expenses, loading, missing, error, retry } = useMonthExpenses(ym, reloadKey)
  const editor = useIncomeEditor(regular ?? [], onChanged)
  const entries = income && incomeIn(income, ym)
  const expected = sameYM(ym, currentYM()) ? regular ?? [] : []

  const row = (i: Income | RegularIncome, when: string, monthly: boolean, soon: boolean, onClick: () => void): ReactNode => (
    <button key={i.id} type="button" onClick={onClick} className={cn(rowClass, 'w-full gap-3 px-3.5 py-3 text-left transition-colors active:bg-surface-2')}>
      <span className={cn('flex', soon && 'opacity-50')}><CategoryBadge category={incomeSource(i.source)} /></span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-[15px] font-medium">{i.source}</span>
        <span className="flex min-w-0 items-center gap-1 text-[13px] text-muted">
          {monthly && <span className="flex-none" title="Щомісяця"><Icon name="repeat" size={13} /></span>}
          <span className="truncate">{when}{i.comment && ` · ${i.comment}`}</span>
        </span>
      </span>
      <span className={cn('text-[15px] font-semibold whitespace-nowrap', soon ? 'text-muted' : 'text-accent')}>+{formatKop(i.amount_kop)}</span>
    </button>
  )

  return (
    <>
      <PageHeader>
        <div className="flex items-center gap-1">
          <Button variant="icon" aria-label="Назад" onClick={onBack}><Icon name="left" /></Button>
          <PageTitle>Надходження</PageTitle>
        </div>
        <MonthSwitcher ym={ym} onChange={onYmChange} />
      </PageHeader>
      <PageBody gap>
        <ErrorText>{(!missing && error) || editor.error}</ErrorText>
        {missing ? <LoadFailed what="витрати за цей місяць" error={error} onRetry={retry} /> : <BalanceCard income={entries && !loading ? totalKop(entries) : null} spent={totalKop(expenses)} />}
        <Button onClick={editor.add} className="self-start"><span className="inline-flex items-center gap-1.5"><Icon name="plus" size={18} />Додати надходження</span></Button>
        {!entries || !regular ? (
          <Card>
            <Loading>
              {[0, 1].map((i) => (
                <div key={i} className={cn(rowClass, 'gap-3 px-3.5 py-3')}>
                  <Skeleton className="size-10 rounded-[30%]" />
                  <span className="flex flex-1 flex-col gap-1.5"><Skeleton className="h-4 w-28" /><Skeleton className="h-3 w-40 max-w-full" /></span>
                  <Skeleton className="h-4 w-16" />
                </div>
              ))}
            </Loading>
          </Card>
        ) : (
          <>
            {expected.length > 0 && <><SectionTitle>Очікується</SectionTitle><Card>{expected.map((r) => row(r, dueLabel(r.next_due), true, true, () => editor.editRegular(r)))}</Card></>}
            {entries.length > 0 && <><SectionTitle>Надійшло</SectionTitle><Card>{entries.map((i) => row(i, dateTitle(i.received_on), !!i.regular_id, false, () => editor.edit(i)))}</Card></>}
          </>
        )}
      </PageBody>
      {editor.ui}
    </>
  )
}
