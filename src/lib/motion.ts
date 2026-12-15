import { useCallback, useEffect, useRef, useState } from 'react'

/** Matches the .sheet closing animation in index.css. */
const SHEET_OUT_MS = 160

export function reducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
}

/**
 * Animates a number from its previous value to the new one (ease-out, ~450 ms).
 * One requestAnimationFrame loop per change, nothing runs while the value is still.
 */
export function useCountUp(value: number, duration = 450) {
  const [shown, setShown] = useState(value)
  const from = useRef(value)

  useEffect(() => {
    const start = from.current
    if (start === value || reducedMotion()) { from.current = value; setShown(value); return }
    let raf = 0
    const t0 = performance.now()
    const step = (t: number) => {
      const p = Math.min((t - t0) / duration, 1)
      const v = Math.round(start + (value - start) * (1 - (1 - p) ** 3))
      from.current = v
      setShown(v)
      if (p < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [value, duration])

  return shown
}

/** Lets a bottom sheet play its closing animation before the parent unmounts it. */
export function useSheetDismiss() {
  const [closing, setClosing] = useState(false)
  const done = useRef(false)
  const dismiss = useCallback((then: () => void) => {
    // Already closing (e.g. cancelled while a save was in flight): still run the callback so the parent refreshes.
    if (done.current) { then(); return }
    done.current = true
    if (reducedMotion()) { then(); return }
    setClosing(true)
    window.setTimeout(then, SHEET_OUT_MS)
  }, [])
  return { closing, dismiss }
}
