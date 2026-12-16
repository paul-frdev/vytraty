import { monthTitle } from '../lib/dates'
import { currentYM, sameYM, shiftYM, type YM } from '../lib/month'
import { Icon } from './Icon'
import { Button } from './ui'

export function MonthSwitcher({ ym, onChange, children }: { ym: YM; onChange: (ym: YM) => void; children?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between">
      <Button variant="icon" aria-label="Попередній місяць" onClick={() => onChange(shiftYM(ym, -1))}><Icon name="left" size={20} /></Button>
      <div className="flex flex-col items-center text-center">
        <h1 className="m-0 text-[17px] font-semibold">{monthTitle(ym.y, ym.m)}</h1>
        {children}
      </div>
      <Button variant="icon" aria-label="Наступний місяць" onClick={() => onChange(shiftYM(ym, 1))} disabled={sameYM(ym, currentYM())}><Icon name="right" size={20} /></Button>
    </div>
  )
}
