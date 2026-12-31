/** Mount <ConfirmHost /> once; call confirmDialog() from src/lib/confirm.ts anywhere. */
import { useEffect, useRef, useState } from 'react'
import { useSheetDismiss } from '../lib/motion'
import { setConfirmHandler, type ConfirmRequest } from '../lib/confirm'
import { Button, Modal } from './ui'

export function ConfirmHost() {
  const [queue, setQueue] = useState<(ConfirmRequest & { id: number })[]>([])
  const nextId = useRef(0)
  useEffect(() => setConfirmHandler((r) => setQueue((q) => [...q, { ...r, id: ++nextId.current }])), [])
  const current = queue[0]
  if (!current) return null
  return <ConfirmPanel key={current.id} request={current} onDone={() => setQueue((q) => q.slice(1))} />
}

function ConfirmPanel({ request, onDone }: { request: ConfirmRequest; onDone: () => void }) {
  const { closing, dismiss } = useSheetDismiss()
  const answer = (ok: boolean) => dismiss(() => { request.resolve(ok); onDone() })
  return (
    <Modal closing={closing} onClose={() => answer(false)} label={request.title} className="px-6">
      <div className={`flex w-full max-w-[340px] flex-col gap-2 rounded-3xl text-center bg-surface p-5 shadow-lg ${closing ? 'animate-fade-out' : 'animate-pop-in'}`}>
        <h2 className="m-0 text-[17px] font-semibold">{request.title}</h2>
        {request.text && <p className="m-0 text-[15px] text-balance text-muted">{request.text}</p>}
        <div className="mt-3 flex justify-center gap-2">
          <Button variant="secondary" onClick={() => answer(false)}>{request.cancelLabel ?? 'Скасувати'}</Button>
          <Button variant={request.danger ? 'danger' : 'primary'} autoFocus onClick={() => answer(true)}>{request.confirmLabel ?? 'Так'}</Button>
        </div>
      </div>
    </Modal>
  )
}
