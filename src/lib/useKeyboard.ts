import { useEffect, useState } from 'react'

/**
 * How much of the page's bottom the on-screen keyboard covers, in px (0 when hidden).
 * iPhone draws it over the page without making the page smaller, so a popup at the bottom would stay behind it.
 */
export function useKeyboard(): number {
  const [height, setHeight] = useState(0)
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    const measure = () => {
      const hidden = Math.round(window.innerHeight - vv.height - vv.offsetTop)
      // Small differences are browser bars, and a page zoomed with two fingers is not a keyboard.
      setHeight(hidden > 80 && vv.scale < 1.05 ? hidden : 0)
    }
    measure()
    vv.addEventListener('resize', measure)
    vv.addEventListener('scroll', measure)
    return () => { vv.removeEventListener('resize', measure); vv.removeEventListener('scroll', measure) }
  }, [])
  return height
}
