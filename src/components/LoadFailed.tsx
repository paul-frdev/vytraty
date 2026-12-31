import { Button, Card } from './ui'

/** Instead of a zero and «витрат ще немає» when the data could not be loaded and this device has no copy of it. */
export function LoadFailed({ what, error, onRetry }: { what: string; error?: string; onRetry: () => void }) {
  return (
    <Card padded role="alert" className="my-2 flex-none items-center py-6 text-center">
      <p className="m-0 text-[15px] font-semibold">Не вдалося завантажити {what}</p>
      <p className="m-0 text-[13px] text-balance text-muted">{error || 'Немає зв\'язку з сервером, а на цьому пристрої копії немає.'}</p>
      <Button variant="secondary" onClick={onRetry}>Спробувати ще раз</Button>
    </Card>
  )
}
