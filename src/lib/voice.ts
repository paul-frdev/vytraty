import { supabase } from './supabase'

// Our own dictation: the phrase is recorded here and recognised through /api/transcribe.
// The browser's own speech recognition is not used: in an app on the iPhone home screen it goes deaf after the first time.

const KEY = 'vytraty.voice' // whether the server has a key, remembered so that a tap need not wait for the answer
export const MAX_SECONDS = 60
const FORMATS = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus']

/** Asks the server whether dictation is set up. Without an answer the last one stays. */
export async function checkVoice(): Promise<void> {
  try {
    const res = await fetch('/api/transcribe')
    const { configured } = (await res.json()) as { configured?: boolean }
    if (res.ok && typeof configured === 'boolean') localStorage.setItem(KEY, configured ? '1' : '0')
  } catch { /* offline, or local development without /api */ }
}

/** Can we listen now? If not, the microphone opens the field with the keyboard, which has its own. */
export function voiceReady(): boolean {
  try {
    return localStorage.getItem(KEY) === '1' && navigator.onLine && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined'
  } catch {
    return false
  }
}

export interface Recording {
  /** Ends the recording. Null when nothing was said. */
  stop: () => Promise<Blob | null>
  cancel: () => void
}

/** Loudness of one piece of sound, 0 to about 1. */
export function loudness(samples: Float32Array): number {
  let sum = 0
  for (const s of samples) sum += s * s
  return Math.sqrt(sum / (samples.length || 1))
}

const QUIET = 0.01 // speech near the phone is several times louder

/** Turns the microphone on. `onLevel` gets the loudness about ten times a second. Throws what getUserMedia throws. */
export async function record(onLevel: (level: number) => void): Promise<Recording> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
  const release = () => stream.getTracks().forEach((t) => t.stop())
  try {
    const mimeType = FORMATS.find((f) => MediaRecorder.isTypeSupported(f))
    const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined)
    const parts: Blob[] = []
    recorder.addEventListener('dataavailable', (e) => { if (e.data.size) parts.push(e.data) })
    const ended = new Promise<void>((resolve) => { recorder.addEventListener('stop', () => resolve(), { once: true }); recorder.addEventListener('error', () => resolve(), { once: true }) })

    // Loudness is for the picture and for noticing silence; recording works without it.
    let peak = 0
    let measured = false
    let audio: AudioContext | undefined
    let timer: ReturnType<typeof setInterval> | undefined
    try {
      audio = new AudioContext()
      void audio.resume().catch(() => {})
      const analyser = audio.createAnalyser()
      audio.createMediaStreamSource(stream).connect(analyser)
      const samples = new Float32Array(analyser.fftSize)
      timer = setInterval(() => {
        analyser.getFloatTimeDomainData(samples)
        const level = loudness(samples)
        if (level > 0) measured = true // exact zeros mean that the measuring itself does not run
        peak = Math.max(peak, level)
        onLevel(level)
      }, 100)
    } catch { /* no picture */ }
    const cleanUp = () => { clearInterval(timer); void audio?.close().catch(() => {}); release() }

    recorder.start()
    return {
      stop: async () => {
        if (recorder.state !== 'inactive') recorder.stop()
        await ended
        cleanUp()
        const blob = new Blob(parts, { type: recorder.mimeType || mimeType || 'audio/mp4' })
        if (!blob.size) throw new Error('Мікрофон не записав звуку. Закрийте застосунок повністю й відкрийте знову.')
        return measured && peak < QUIET ? null : blob
      },
      cancel: () => { if (recorder.state !== 'inactive') recorder.stop(); cleanUp() },
    }
  } catch (e) {
    release()
    throw e
  }
}

/** What was said, or '' when nothing was recognised. */
export async function transcribe(blob: Blob, signal?: AbortSignal): Promise<string> {
  const { data } = await supabase.auth.getSession()
  const res = await fetch('/api/transcribe', { method: 'POST', headers: { authorization: `Bearer ${data.session?.access_token ?? ''}`, 'content-type': blob.type }, body: blob, signal })
  const body = (await res.json().catch(() => null)) as { text?: string; error?: string } | null
  if (!res.ok) throw new Error(body?.error ?? `Помилка сервера (${res.status}).`)
  return body?.text ?? ''
}

/** Why the microphone did not turn on, in words. */
export function micProblem(e: unknown): string {
  const name = (e as { name?: string } | null)?.name
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'Немає доступу до мікрофона. Дозвольте його в запиті або в налаштуваннях телефона.'
  if (name === 'NotFoundError') return 'Мікрофон не знайдено.'
  if (name === 'NotReadableError' || name === 'AbortError') return 'Мікрофон зайнятий іншим застосунком.'
  if (e instanceof TypeError) return 'Немає зв\'язку. Спробуйте ще раз або напишіть.'
  return (e as Error).message || 'Не вдалося записати голос.'
}
