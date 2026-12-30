import { useCallback, useEffect, useRef, useState } from 'react'
import { MAX_SECONDS, micProblem, record, transcribe, type Recording } from '../lib/voice'
import { Icon } from './Icon'
import { Button } from './ui'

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
      <div className="flex flex-col gap-2 pt-2">
        <p role="alert" className="m-0 pb-2 text-center text-[15px]">{problem}</p>
        <Button variant="big" onClick={() => { setSeconds(0); setLevels(Array(BARS).fill(0)); setState('starting'); setAttempt((n) => n + 1) }}>Сказати ще раз</Button>
        <Button variant="secondary" onClick={onType}>Написати</Button>
      </div>
    )
  }
  const listening = state === 'listening'
  return (
    <div className="flex flex-col items-center gap-4 pt-1 pb-2">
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
        {state === 'starting' ? <Icon name="mic" size={34} /> : listening ? <span className="size-7 rounded-[7px] bg-white" /> : <span className="size-8 animate-spin rounded-full border-[3px] border-white/40 border-t-white" />}
      </button>
      <p role="status" className="m-0 text-[13px] text-muted">
        {state === 'starting' ? 'Вмикаю мікрофон…' : listening ? <>Торкніться, коли закінчите · <span className="tabular-nums" aria-hidden="true">{clock(seconds)}</span></> : 'Розпізнаю…'}
      </p>
      <p className="m-0 text-center text-xs text-muted">Запис надсилається сервісу Groq лише для розпізнавання.</p>
    </div>
  )
}
