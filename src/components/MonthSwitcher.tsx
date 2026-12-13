import { monthTitle } from '../lib/dates'
import { currentYM, sameYM, shiftYM, type YM } from '../lib/month'
import { Icon } from './Icon'

export function MonthSwitcher({ ym, onChange, children }: { ym: YM; onChange: (ym: YM) => void; children?: React.ReactNode }) {
  return (
    <div className="month-row">
      <button className="icon-btn" aria-label="Попередній місяць" onClick={() => onChange(shiftYM(ym, -1))}><Icon name="left" size={20} /></button>
      <div className="month-title">
        <h1>{monthTitle(ym.y, ym.m)}</h1>
        {children}
      </div>
      <button className="icon-btn" aria-label="Наступний місяць" onClick={() => onChange(shiftYM(ym, 1))} disabled={sameYM(ym, currentYM())}><Icon name="right" size={20} /></button>
    </div>
  )
}
