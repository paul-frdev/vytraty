import { useEffect, useState } from 'react'
import { listAllExpenses } from './api'
import { readCache, writeCache } from './cache'
import { withPending } from './offline'
import { knownNames, type KnownNames } from './phrase'

const NAMES = 'names' // names with their categories, kept on the device for work offline

/** Names used before with their categories, for guessing the category of a new expense; null while loading. Not requested unless `enabled`. */
export function useKnownNames(otherId: string | undefined, enabled = true): KnownNames | null {
  const [known, setKnown] = useState<KnownNames | null>(() => readCache<KnownNames>(NAMES) ?? null)
  useEffect(() => {
    if (!enabled) return
    let cancelled = false
    const giveUp = () => { if (!cancelled) setKnown((cur) => cur ?? []) } // the built-in guesses still work
    const slow = setTimeout(giveUp, 4000) // a poor connection must not hold up saving
    listAllExpenses().then(
      (rows) => {
        const names = knownNames(withPending(rows, '0001-01-01', '9999-12-31'), otherId)
        writeCache(NAMES, names)
        if (!cancelled) setKnown(names)
      },
      giveUp,
    )
    return () => { cancelled = true; clearTimeout(slow) }
  }, [otherId, enabled])
  return known
}
