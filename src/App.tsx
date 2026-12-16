import type { Session } from '@supabase/supabase-js'
import { useCallback, useEffect, useState } from 'react'
import { TabBar, type Tab } from './components/TabBar'
import { listBudgets, listCategories, listRecurring, postDueRecurring } from './lib/api'
import { currentYM, type YM } from './lib/month'
import { flushPending } from './lib/offline'
import { isConfigured } from './lib/supabase'
import type { Budget as BudgetRow, Category, RecurringPayment } from './lib/types'
import { useSession } from './lib/useSession'
import { ExpenseListSkeleton, Expenses } from './pages/Expenses'
import { PageHeader, Skeleton } from './components/ui'
import { Login } from './pages/Login'
import { Budget } from './pages/Budget'
import { Settings } from './pages/Settings'
import { Summary } from './pages/Summary'
import { Recurring } from './pages/Recurring'

export default function App() {
  const { session, loading } = useSession()

  if (!isConfigured) {
    return (
      <main className="mx-auto max-w-[420px] px-4 py-8">
        <h1 className="text-3xl font-bold">Витрати</h1>
        <p>Supabase ще не налаштовано. Скопіюйте <code>.env.example</code> у <code>.env.local</code> і заповніть ключі.</p>
      </main>
    )
  }
  if (loading) return <AppSkeleton />
  return session ? <Shell session={session} /> : <Login />
}

function Shell({ session }: { session: Session }) {
  // A tap on a reminder notification opens /?view=recurring.
  const openedFromReminder = new URLSearchParams(window.location.search).get('view') === 'recurring'
  const [tab, setTab] = useState<Tab>(openedFromReminder ? 'settings' : 'expenses')
  const [showRecurring, setShowRecurring] = useState(openedFromReminder)
  const [recurring, setRecurring] = useState<RecurringPayment[] | null>(null)
  const [ym, setYm] = useState<YM>(currentYM)
  const [categories, setCategories] = useState<Category[]>([])
  const [budgets, setBudgets] = useState<BudgetRow[]>([])
  const [dataVersion, setDataVersion] = useState(0)
  const [error, setError] = useState('')
  // Categories and budgets load once at start; pages show skeletons until both arrive.
  const [catsLoaded, setCatsLoaded] = useState(false)
  const [budgetsLoaded, setBudgetsLoaded] = useState(false)
  const metaLoading = !catsLoaded || !budgetsLoaded

  const reloadCategories = useCallback(() => {
    listCategories().then(setCategories).catch((e: Error) => setError(e.message)).finally(() => setCatsLoaded(true))
  }, [])
  const reloadBudgets = useCallback(() => {
    listBudgets().then(setBudgets).catch((e: Error) => setError(e.message)).finally(() => setBudgetsLoaded(true))
  }, [])
  useEffect(() => { reloadCategories(); reloadBudgets() }, [reloadCategories, reloadBudgets])

  const bump = () => setDataVersion((v) => v + 1)

  const reloadRecurring = useCallback(() => {
    listRecurring().then(setRecurring).catch(() => setRecurring([]))
  }, [])
  // Record recurring charges that are due (in case the daily server run has not happened yet), then load the list.
  // Errors are ignored here: before migration 0005 the feature is simply absent.
  useEffect(() => {
    if (openedFromReminder) window.history.replaceState(null, '', window.location.pathname)
    postDueRecurring()
      .then((n) => { if (n > 0) setDataVersion((v) => v + 1) })
      .catch(() => {})
      .finally(reloadRecurring)
  }, [reloadRecurring, openedFromReminder])

  const changeTab = (t: Tab) => { setTab(t); setShowRecurring(false) }
  const openRecurring = () => { setTab('settings'); setShowRecurring(true) }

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
    <div className="min-h-dvh">
      {error && <p role="alert" className="m-0 bg-surface px-4 py-2 text-sm text-danger lg:ml-[200px]">{error}</p>}
      {!online && <p className="sticky top-0 z-[6] m-0 bg-amber-100 px-4 py-2 text-center text-[13px] text-amber-900 lg:ml-[200px]">Немає інтернету. Нові витрати збережуться на пристрої й надішлються, коли зв'язок повернеться.</p>}
      <div className={contentClass} key={showRecurring ? 'recurring' : tab}>
        {tab === 'expenses' && <Expenses categories={categories} budgets={budgets} ym={ym} onYmChange={setYm} onSaved={bump} onOpenBudget={() => setTab('budget')} recurring={recurring ?? []} onOpenRecurring={openRecurring} dataVersion={dataVersion} />}
        {tab === 'summary' && <Summary categories={categories} ym={ym} onYmChange={setYm} reloadKey={dataVersion} />}
        {tab === 'budget' && <Budget categories={categories} budgets={budgets} metaLoading={metaLoading} ym={ym} onYmChange={setYm} reloadKey={dataVersion} onChanged={reloadBudgets} />}
        {tab === 'settings' && showRecurring && <Recurring categories={categories} recurring={recurring} onBack={() => setShowRecurring(false)} onChanged={reloadRecurring} onPosted={bump} />}
        {tab === 'settings' && !showRecurring && <Settings session={session} categories={categories} metaLoading={metaLoading} onChanged={reloadCategories} onImported={() => { reloadCategories(); reloadBudgets(); bump() }} recurringCount={recurring?.filter((r) => r.active).length ?? null} onOpenRecurring={openRecurring} />}
      </div>
      <TabBar tab={tab} onChange={changeTab} />
    </div>
  )
}

// Tab switch fades the page (opacity only, so fixed children keep their position).
const contentClass = 'mx-auto max-w-[640px] animate-fade-in pb-[calc(var(--tabbar-h)+env(safe-area-inset-bottom))] lg:max-w-[840px] lg:pb-0 lg:pl-[200px]'

/** Shown while the saved session is restored: the shape of the expenses screen. */
function AppSkeleton() {
  return (
    <div className="min-h-dvh">
      <div className={contentClass}>
        <PageHeader>
          <div className="flex flex-col items-center gap-2 py-1"><Skeleton className="h-4 w-28" /><Skeleton className="h-7 w-36" /></div>
          <Skeleton className="h-11 w-full rounded-xl" />
          <div className="flex gap-2">{[14, 20, 16, 18].map((w) => <Skeleton key={w} className="h-9 rounded-full" style={{ width: w * 4 }} />)}</div>
        </PageHeader>
        <ExpenseListSkeleton />
      </div>
      <div className="fixed inset-x-0 bottom-0 h-[calc(var(--tabbar-h)+env(safe-area-inset-bottom))] border-t border-line bg-surface lg:top-0 lg:right-auto lg:h-auto lg:w-[200px] lg:border-t-0 lg:border-r" />
    </div>
  )
}
