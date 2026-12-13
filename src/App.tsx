import type { Session } from '@supabase/supabase-js'
import { useCallback, useEffect, useState } from 'react'
import { TabBar, type Tab } from './components/TabBar'
import { listCategories } from './lib/api'
import { isConfigured } from './lib/supabase'
import type { Category } from './lib/types'
import { useSession } from './lib/useSession'
import { Expenses } from './pages/Expenses'
import { Login } from './pages/Login'
import { Placeholder } from './pages/Placeholder'
import { Settings } from './pages/Settings'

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
  const [categories, setCategories] = useState<Category[]>([])
  const [error, setError] = useState('')

  const reloadCategories = useCallback(() => {
    listCategories().then(setCategories).catch((e: Error) => setError(e.message))
  }, [])
  useEffect(reloadCategories, [reloadCategories])

  return (
    <div className="app">
      {error && <p className="error banner">{error}</p>}
      <div className="content">
        {tab === 'expenses' && <Expenses categories={categories} />}
        {tab === 'summary' && <Placeholder title="Підсумки" text="Діаграма й порівняння з минулим місяцем з'являться на кроці 3." />}
        {tab === 'budget' && <Placeholder title="Бюджет" text="Ліміти й попередження з'являться на кроці 3." />}
        {tab === 'settings' && <Settings session={session} categories={categories} onChanged={reloadCategories} />}
      </div>
      <TabBar tab={tab} onChange={setTab} />
    </div>
  )
}
