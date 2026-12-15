import type { Session } from '@supabase/supabase-js'
import { useCallback, useEffect, useState } from 'react'
import { TabBar, type Tab } from './components/TabBar'
import { listBudgets, listCategories } from './lib/api'
import { currentYM, type YM } from './lib/month'
import { flushPending } from './lib/offline'
import { isConfigured } from './lib/supabase'
import type { Budget as BudgetRow, Category } from './lib/types'
import { useSession } from './lib/useSession'
import { Expenses } from './pages/Expenses'
import { Login } from './pages/Login'
import { Budget } from './pages/Budget'
import { Settings } from './pages/Settings'
import { Summary } from './pages/Summary'

export default function App() {
  const { session, loading } = useSession()

  if (!isConfigured) {
    return (
      <main className="center">
        <h1>Витрати</h1>
        <p>Supabase ще не налаштовано. Скопіюйте <code>.env.example</code> у <code>.env.local</code> і заповніть ключі.</p>
      </main>
    )
  }
  if (loading) return <main className="center">Завантаження…</main>
  return session ? <Shell session={session} /> : <Login />
}

function Shell({ session }: { session: Session }) {
  const [tab, setTab] = useState<Tab>('expenses')
  const [ym, setYm] = useState<YM>(currentYM)
  const [categories, setCategories] = useState<Category[]>([])
  const [budgets, setBudgets] = useState<BudgetRow[]>([])
  const [dataVersion, setDataVersion] = useState(0)
  const [error, setError] = useState('')

  const reloadCategories = useCallback(() => {
    listCategories().then(setCategories).catch((e: Error) => setError(e.message))
  }, [])
  const reloadBudgets = useCallback(() => {
    listBudgets().then(setBudgets).catch((e: Error) => setError(e.message))
  }, [])
  useEffect(() => { reloadCategories(); reloadBudgets() }, [reloadCategories, reloadBudgets])

  const bump = () => setDataVersion((v) => v + 1)

  // Send expenses queued offline: on start and whenever the connection returns.
  const [online, setOnline] = useState(() => navigator.onLine)
  useEffect(() => {
    const sync = () => { flushPending().then((n) => { if (n > 0) setDataVersion((v) => v + 1) }).catch((e: Error) => setError(e.message)) }
    const up = () => { setOnline(true); sync() }
    const down = () => setOnline(false)
    sync()
    window.addEventListener('online', up)
    window.addEventListener('offline', down)
    return () => { window.removeEventListener('online', up); window.removeEventListener('offline', down) }
  }, [])

  return (
    <div className="app">
      {error && <p className="error banner">{error}</p>}
      {!online && <p className="offline-banner">Немає інтернету. Нові витрати збережуться на пристрої й надішлються, коли зв'язок повернеться.</p>}
      <div className="content" key={tab}>
        {tab === 'expenses' && <Expenses categories={categories} budgets={budgets} ym={ym} onYmChange={setYm} onSaved={bump} onOpenBudget={() => setTab('budget')} dataVersion={dataVersion} />}
        {tab === 'summary' && <Summary categories={categories} ym={ym} onYmChange={setYm} reloadKey={dataVersion} />}
        {tab === 'budget' && <Budget categories={categories} budgets={budgets} ym={ym} onYmChange={setYm} reloadKey={dataVersion} onChanged={reloadBudgets} />}
        {tab === 'settings' && <Settings session={session} categories={categories} onChanged={reloadCategories} onImported={() => { reloadCategories(); reloadBudgets(); bump() }} />}
      </div>
      <TabBar tab={tab} onChange={setTab} />
    </div>
  )
}
