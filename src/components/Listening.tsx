import { useCallback, useEffect, useRef, useState } from 'react'
import { MAX_SECONDS, micProblem, record, transcribe, type Recording } from '../lib/voice'
import { Icon } from './Icon'
import { Button, Loading, Skeleton } from './ui'

const BARS = 17
const TITLES = { starting: 'Мікрофон', listening: 'Слухаю…', thinking: 'Розпізнаю…', failed: 'Не вийшло' }
const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

/** Listens at once and gives the recognised phrase; the person ends it with a tap. */
export function Listening({ onText, onType, onTitle }: { onText: (text: string) => void; onType: () => void; onTitle: (title: string) => void }) {
  const [state, setState] = useState<'starting' | 'listening' | 'thinking' | 'failed'>('starting')
  const [problem, setProblem] = useState('')
  const [seconds, setSeconds] = useState(0)
  const [levels, setLevels] = useState<number[]>(() => Array(BARS).fill(0))
  const [attempt, setAttempt] = useState(0)
  const recording = useRef<Recording | null>(null)
  const request = useRef<AbortController | null>(null)
  const onTextRef = useRef(onText)
  useEffect(() => { onTextRef.current = onText })
  useEffect(() => { onTitle(TITLES[state]) }, [onTitle, state])

  const fail = (text: string) => { setProblem(text); setState('failed') }

  // Closing the popup turns the microphone off and forgets what was said.
  useEffect(() => {
    let gone = false
    record((level) => { if (!gone) setLevels((l) => [...l.slice(1), level]) }).then(
      (r) => {
        if (gone) { r.cancel(); return }
        recording.current = r
        setState('listening')
      },
      (e) => { if (!gone) fail(micProblem(e)) },
    )
    return () => {
      gone = true
      recording.current?.cancel()
      recording.current = null
      request.current?.abort()
    }
  }, [attempt])

  const finish = useCallback(async () => {
    const r = recording.current
    if (!r) return
    recording.current = null
    setState('thinking')
    const abort = new AbortController()
    request.current = abort
    try {
      const blob = await r.stop()
      const text = blob && !abort.signal.aborted ? await transcribe(blob, abort.signal) : ''
      if (abort.signal.aborted) return
      if (text) onTextRef.current(text)
      else fail('Нічого не почув. Спробуйте ще раз, ближче до телефона.')
    } catch (e) {
      if (!abort.signal.aborted) fail(micProblem(e))
    }
  }, [])

  useEffect(() => {
    if (state !== 'listening') return
    const t = setInterval(() => setSeconds((s) => s + 1), 1000)
    return () => clearInterval(t)
  }, [state])
  useEffect(() => {
    if (state !== 'listening' || seconds < MAX_SECONDS) return
    const t = setTimeout(() => void finish(), 0)
    return () => clearTimeout(t)
  }, [state, seconds, finish])

  if (state === 'failed') {
    return (
      <div className="flex grow flex-col justify-center gap-2 pt-2">
        <p role="alert" className="m-0 pb-2 text-center text-[15px]">{problem}</p>
        <Button variant="big" onClick={() => { setSeconds(0); setLevels(Array(BARS).fill(0)); setState('starting'); setAttempt((n) => n + 1) }}>Сказати ще раз</Button>
        <Button variant="secondary" onClick={onType}>Написати</Button>
      </div>
    )
  }
  if (state === 'thinking') return <ResultSkeleton />
  const listening = state === 'listening'
  return (
    <div className="flex grow flex-col items-center justify-center gap-4 pt-1 pb-2">
      <div className="flex h-16 items-center gap-[5px]" aria-hidden="true">
        {levels.map((l, i) => (
          <span key={i} className={`w-[5px] rounded-full bg-accent transition-[height] duration-100 ${listening ? '' : 'opacity-30'}`} style={{ height: 6 + Math.min(1, l * 6) * 58 }} />
        ))}
      </div>
      <p className="m-0 text-center text-[15px] text-muted">Наприклад: кава 85, хліб 40, таксі 180</p>
      <button
        type="button"
        onClick={() => void finish()}
        disabled={!listening}
        aria-label="Завершити й розпізнати"
        className="press my-2 flex size-[84px] items-center justify-center rounded-full bg-accent text-white shadow-[0_0_0_12px] shadow-accent/15"
      >
        {listening ? <span className="size-7 rounded-[7px] bg-white" /> : <Icon name="mic" size={34} />}
      </button>
      <p role="status" className="m-0 text-[13px] text-muted">
        {listening ? <>Торкніться, коли закінчите · <span className="tabular-nums" aria-hidden="true">{clock(seconds)}</span></> : 'Вмикаю мікрофон…'}
      </p>
      <p className="m-0 text-center text-xs text-muted">Запис надсилається сервісу Groq лише для розпізнавання.</p>
    </div>
  )
}

/** The place of the phrase, its expenses and the button while the recording is being recognised. */
function ResultSkeleton() {
  return (
    <Loading label="Розпізнаю…" className="flex grow flex-col gap-2.5">
      <Skeleton className="h-[62px] rounded-xl" />
      <div>
        <Skeleton className="mx-1 mb-2 h-3.5 w-28" />
        <div className="overflow-hidden rounded-2xl border border-line">
          {[96, 64, 80].map((w) => (
            <div key={w} className="flex h-[54px] items-center gap-3 border-b border-line px-3 last:border-b-0">
              <Skeleton className="size-[34px] flex-none rounded-[30%]" />
              <span className="flex flex-1 flex-col gap-1.5"><Skeleton className="h-4" style={{ width: w }} /><Skeleton className="h-3 w-20" /></span>
              <Skeleton className="h-4 w-16" />
            </div>
          ))}
        </div>
      </div>
      <Skeleton className="mt-auto h-[50px] rounded-xl" />
    </Loading>
  )
}
