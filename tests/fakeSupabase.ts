/**
 * A tiny in-memory stand-in for the Supabase client: enough of from(table)
 * select / insert / upsert / update / delete for backup and the offline queue.
 * `failNext` makes the next request fail like a lost connection or a refusal.
 */
type Row = Record<string, unknown> & { id: string }
type Failure = { network: true } | { message: string; code?: string }

export function createFakeSupabase() {
  const tables: Record<string, Row[]> = {}
  const failures: (Failure | null)[] = []
  const calls: { table: string; op: string; payload?: unknown }[] = []
  let seq = 0
  let maxRows = Infinity

  const table = (name: string) => (tables[name] ??= [])

  function from(name: string) {
    let op = 'select'
    let payload: unknown
    let filter: [string, unknown[]] | null = null
    let range: [number, number] | null = null
    let single = false
    let ignoreDuplicates = false

    const run = async () => {
      calls.push({ table: name, op, payload })
      const f = failures.shift()
      if (f && 'network' in f) throw new TypeError('Failed to fetch')
      if (f) return { data: null, error: f }
      const rows = table(name)
      const match = (r: Row) => !filter || filter[1].includes(r[filter[0]])
      if (op === 'insert' || op === 'upsert') {
        const list = (Array.isArray(payload) ? payload : [payload]) as Record<string, unknown>[]
        const added: Row[] = []
        for (const p of list) {
          const exists = p.id !== undefined && rows.some((r) => r.id === p.id)
          if (exists && op === 'upsert' && ignoreDuplicates) continue
          if (exists) return { data: null, error: { message: 'duplicate key', code: '23505' } }
          const row = { archived: false, created_at: '2026-01-01T00:00:00Z', id: `${name}-${++seq}`, ...p } as Row
          rows.push(row)
          added.push(row)
        }
        return { data: single ? added[0] : added, error: null }
      }
      if (op === 'update') {
        rows.filter(match).forEach((r) => Object.assign(r, payload))
        return { data: null, error: null }
      }
      if (op === 'delete') {
        tables[name] = rows.filter((r) => !match(r))
        return { data: null, error: null }
      }
      const sorted = [...rows].filter(match).sort((a, b) => a.id.localeCompare(b.id))
      return { data: (range ? sorted.slice(range[0], range[1] + 1) : sorted).slice(0, maxRows), error: null, count: sorted.length }
    }

    const q = {
      select: () => q,
      order: () => q,
      range: (a: number, b: number) => { range = [a, b]; return q },
      single: () => { single = true; return q },
      eq: (col: string, v: unknown) => { filter = [col, [v]]; return q },
      in: (col: string, v: unknown[]) => { filter = [col, v]; return q },
      insert: (p: unknown) => { op = 'insert'; payload = p; return q },
      upsert: (p: unknown, o?: { ignoreDuplicates?: boolean }) => { op = 'upsert'; payload = p; ignoreDuplicates = !!o?.ignoreDuplicates; return q },
      update: (p: unknown) => { op = 'update'; payload = p; return q },
      delete: () => { op = 'delete'; return q },
      then: (ok: (v: unknown) => unknown, err?: (e: unknown) => unknown) => run().then(ok, err),
    }
    return q
  }

  return {
    client: { from, auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) } },
    tables,
    calls,
    /** Cuts every response at this many rows without an error, like Supabase's «Max rows». */
    limitRows: (n: number) => { maxRows = n },
    /** Lets the next request through, so that `failNext` hits the one after it. */
    passNext: () => failures.push(null),
    failNext: (f: Failure) => failures.push(f),
    reset() { for (const k of Object.keys(tables)) delete tables[k]; failures.length = 0; calls.length = 0; seq = 0; maxRows = Infinity },
  }
}

/** localStorage for Node. */
export function memoryStorage(): Storage {
  const m = new Map<string, string>()
  const s = {
    get length() { return m.size },
    key: (i: number) => [...m.keys()][i] ?? null,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => { m.set(k, String(v)) },
    removeItem: (k: string) => { m.delete(k) },
    clear: () => m.clear(),
  }
  // Object.keys(localStorage) must list the stored keys, like in a browser.
  return new Proxy(s, { ownKeys: () => [...m.keys()], getOwnPropertyDescriptor: (_, k) => (m.has(String(k)) ? { enumerable: true, configurable: true, value: m.get(String(k)) } : undefined) }) as Storage
}
