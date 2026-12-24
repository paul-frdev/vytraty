import { monthTitle } from '../lib/dates'
import { currentYM, sameYM, shiftYM, type YM } from '../lib/month'
import { Icon } from './Icon'
import { MenuButton } from './SideMenu'
import { Button } from './ui'

/** Month with arrows, and the side panel button on the left when `onOpenMenu` is given. */
export function MonthSwitcher({ ym, onChange, onOpenMenu, children }: { ym: YM; onChange: (ym: YM) => void; onOpenMenu?: () => void; children?: React.ReactNode }) {
  return (
    <div>
      <div className="flex items-center">
        <div className="flex-1">{onOpenMenu && <MenuButton onClick={onOpenMenu} />}</div>
        <Button variant="icon" aria-label="Попередній місяць" onClick={() => onChange(shiftYM(ym, -1))}><Icon name="left" size={20} /></Button>
        {/* Fixed width: the arrows stay put when the month name changes. */}
        <h1 className="m-0 w-36 text-center text-[17px] font-semibold">{monthTitle(ym.y, ym.m)}</h1>
        <Button variant="icon" aria-label="Наступний місяць" onClick={() => onChange(shiftYM(ym, 1))} disabled={sameYM(ym, currentYM())}><Icon name="right" size={20} /></Button>
        <div className="flex-1" />
      </div>
      {children && <div className="-mt-2 flex flex-col items-center text-center">{children}</div>}
    </div>
  )
}
