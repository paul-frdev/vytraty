import type { Session } from '@supabase/supabase-js'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { TabBar, type Tab } from './components/TabBar'
import { SideDrawer, SideLinks, type SidePage } from './components/SideMenu'
import { Guide } from './components/Guide'
import { ConfirmHost } from './components/ConfirmDialog'
import { listBudgets, listCategories, listIncome, listPlanned, listRecurring, listRegularIncome, listUnsorted, listWatch, postDueIncome, postDueRecurring } from './lib/api'
import { currentYM, sameYM, type YM } from './lib/month'
import { flushPending, isNetworkError, onPendingChange, onSynced, refusedCount } from './lib/offline'
import { markGuideSeen, pickGuide, type GuideView } from './lib/guide'
import { readCache, writeCache } from './lib/cache'
import { openedFromNotification } from './lib/notificationLink'
import { isConfigured } from './lib/supabase'
import type { Budget as BudgetRow, Category, Expense, Income, PlannedExpense, RecurringPayment, RegularIncome, WatchItem } from './lib/types'
import { useSession } from './lib/useSession'
import { Expenses } from './pages/Expenses'
import { Login } from './pages/Login'
import { Budget } from './pages/Budget'
import { Account } from './pages/Account'
import { Settings } from './pages/Settings'
import { CategoryDetail } from './pages/CategoryDetail'
import { Summary } from './pages/Summary'
import { Recurring } from './pages/Recurring'
import { Deals } from './pages/Deals'
import { IncomePage } from './pages/IncomePage'
import { Unsorted } from './pages/Unsorted'
import { otherCategory } from './lib/unsorted'
import { cn } from './components/styles'

export default function App() {
  const { session, loading } = useSession()
  // Until the saved session is restored the placeholder from index.html stays on the screen.
  const waiting = loading && isConfigured
  useLayoutEffect(() => { if (!waiting) document.getElementById('start')?.remove() }, [waiting])

  if (!isConfigured) {
    return (
      <main className="mx-auto max-w-[420px] px-4 py-8">
        <h1 className="text-3xl font-bold">Витрати</h1>
        <p>Supabase ще не налаштовано. Скопіюйте <code>.env.example</code> у <code>.env.local</code> і заповніть ключі.</p>
      </main>
    )
  }
  if (waiting) return null
  return session ? <Shell key={session.user.id} session={session} /> : <Login />
}

function Shell({ session }: { session: Session }) {
  // What a tapped notification asks to open; the address is cleaned below, so a reload starts as usual.
  const [opened] = useState(() => openedFromNotification(window.location.search))
  const [tab, setTab] = useState<Tab>(opened?.view === 'summary' ? 'summary' : 'expenses')
  // A page from the side panel opens over the current tab and goes back to it.
  const [sidePage, setSidePage] = useState<SidePage | null>(opened?.view === 'recurring' ? 'recurring' : null)
  const [menuOpen, setMenuOpen] = useState(false)
  // Watched products with today's prices, for the «Акції сьогодні» card. Errors are ignored: before migration 0007 there is no list.
  const [watch, setWatch] = useState<WatchItem[] | null>(() => readCache<WatchItem[]>('watch') ?? null) // null while loading
  useEffect(() => { listWatch().then((w) => { setWatch(w); writeCache('watch', w) }, () => setWatch((cur) => cur ?? [])) }, [])
  const [recurring, setRecurring] = useState<RecurringPayment[] | null>(() => readCache<RecurringPayment[]>('recurring') ?? null)
  const [ym, setYm] = useState<YM>(() => (opened && 'ym' in opened ? opened.ym : currentYM()))
  // The copies saved on the device are shown at once (and offline) until fresh data arrives.
  const [categories, setCategories] = useState<Category[]>(() => readCache<Category[]>('categories') ?? [])
  const [budgets, setBudgets] = useState<BudgetRow[]>(() => readCache<BudgetRow[]>('budgets') ?? [])
  const [dataVersion, setDataVersion] = useState(0)
  const [error, setError] = useState('')
  // Categories and budgets load once at start; pages show skeletons until both arrive.
  const [catsLoaded, setCatsLoaded] = useState(() => readCache('categories') !== undefined)
  const [budgetsLoaded, setBudgetsLoaded] = useState(() => readCache('budgets') !== undefined)
  const metaLoading = !catsLoaded || !budgetsLoaded

  // Network failures are expected offline (the banner says so); only other errors are shown.
  const showError = useCallback((e: unknown) => { if (!isNetworkError(e)) setError((e as Error).message) }, [])
  const reloadCategories = useCallback(() => {
    listCategories().then((c) => { setCategories(c); writeCache('categories', c) }).catch(showError).finally(() => setCatsLoaded(true))
  }, [showError])
  const reloadBudgets = useCallback(() => {
    listBudgets().then((b) => { setBudgets(b); writeCache('budgets', b) }).catch(showError).finally(() => setBudgetsLoaded(true))
  }, [showError])
  useEffect(() => { reloadCategories(); reloadBudgets() }, [reloadCategories, reloadBudgets])

  const bump = () => setDataVersion((v) => v + 1)

  // Apple Pay purchases that ended up in «Інше», for the card on the main screen; null while loading.
  const [unsorted, setUnsorted] = useState<Expense[] | null>(() => readCache<Expense[]>('unsorted') ?? null)
  const otherId = otherCategory(categories)?.id
  useEffect(() => {
    if (!catsLoaded) return
    let cancelled = false
    listUnsorted(otherId).then(
      (rows) => { if (!cancelled) { setUnsorted(rows); writeCache('unsorted', rows) } },
      () => { if (!cancelled) setUnsorted((cur) => cur ?? []) },
    )
    return () => { cancelled = true }
  }, [catsLoaded, otherId, dataVersion])

  const reloadRecurring = useCallback(() => {
    listRecurring()
      .then((r) => { setRecurring(r); writeCache('recurring', r) })
      .catch(() => setRecurring((cur) => cur ?? []))
  }, [])
  // One-off plans; before migration 0013 there are none.
  const [planned, setPlanned] = useState<PlannedExpense[] | null>(() => readCache<PlannedExpense[]>('planned') ?? null)
  const reloadPlanned = useCallback(() => {
    listPlanned()
      .then((p) => { setPlanned(p); writeCache('planned', p) })
      .catch(() => setPlanned((cur) => cur ?? []))
  }, [])
  useEffect(() => { reloadPlanned() }, [reloadPlanned])
  // Monthly income that is due is recorded first, then both lists load.
  const [income, setIncome] = useState<Income[] | null>(() => readCache<Income[]>('income') ?? null)
  const [regularIncome, setRegularIncome] = useState<RegularIncome[] | null>(() => readCache<RegularIncome[]>('regular_income') ?? null)
  const reloadIncome = useCallback(async () => {
    await postDueIncome().catch(() => {}) // offline, or before migration 0015
    await Promise.all([
      listIncome().then((i) => { setIncome(i); writeCache('income', i) }).catch((e) => { showError(e); setIncome((cur) => cur ?? []) }),
      listRegularIncome().then((r) => { setRegularIncome(r); writeCache('regular_income', r) }).catch((e) => { showError(e); setRegularIncome((cur) => cur ?? []) }),
    ])
  }, [showError])
  useEffect(() => { void reloadIncome() }, [reloadIncome])
  // Record recurring charges that are due (in case the daily server run has not happened yet), then load the list.
  // Errors are ignored here: before migration 0005 the feature is simply absent.
  const postDue = useCallback(() => {
    postDueRecurring()
      .then((n) => { if (n > 0) setDataVersion((v) => v + 1) })
      .catch(() => {})
      .finally(reloadRecurring)
  }, [reloadRecurring])
  useEffect(() => {
    if (opened) window.history.replaceState(null, '', window.location.pathname)
    postDue()
  }, [postDue, opened])

  // A category opened from «Підсумки» starts at the top; going back returns to the same place in the list.
  const [summaryCategory, setSummaryCategory] = useState<string | null>(null)
  const summaryScroll = useRef(0)
  const openCategory = (id: string) => { summaryScroll.current = window.scrollY; setSummaryCategory(id) }
  useLayoutEffect(() => { window.scrollTo(0, summaryCategory ? 0 : summaryScroll.current) }, [summaryCategory])

  // Every tab opens at its top, not where the previous one was scrolled to.
  useLayoutEffect(() => { window.scrollTo(0, 0) }, [tab])

  // «Розібрати «Інше»» opens over the main screen or over the category, and goes back to it.
  const [showUnsorted, setShowUnsorted] = useState(false)
  useLayoutEffect(() => { window.scrollTo(0, 0) }, [showUnsorted])
  const openUnsorted = () => setShowUnsorted(true)

  // «Надходження» opens over «Бюджет» or «Підсумки» and goes back to it.
  const [showIncome, setShowIncome] = useState(false)
  useLayoutEffect(() => { window.scrollTo(0, 0) }, [showIncome])
  const openIncome = () => setShowIncome(true)

  useLayoutEffect(() => { window.scrollTo(0, 0) }, [sidePage])
  const openSidePage = (p: SidePage) => { setShowUnsorted(false); setShowIncome(false); setSidePage(p) }
  const closeSidePage = () => setSidePage(null)
  const openRecurring = () => openSidePage('recurring')
  const openDeals = () => openSidePage('deals')
  const openMenu = () => setMenuOpen(true)

  const changeTab = (t: Tab) => { setShowUnsorted(false); setShowIncome(false); summaryScroll.current = 0; setSummaryCategory(null); setTab(t); setSidePage(null) }

  // Welcome for a new account or «Що нового» after an update, once each; the side panel opens them again.
  const [guide, setGuide] = useState<GuideView | null>(null)
  const [firstUser] = useState(session.user)
  useEffect(() => {
    if (opened) return // came from a notification for something else: next time
    let cancelled = false
    pickGuide(firstUser).then((view) => {
      // Never on top of something the person has already opened.
      if (!cancelled && view && !document.querySelector('dialog[open]')) setGuide(view)
    }, () => {})
    return () => { cancelled = true }
  }, [opened, firstUser])
  const changeGuide = (view: GuideView | null) => { setGuide(view); if (!view) void markGuideSeen() }
  const openTour = () => { changeTab('expenses'); setGuide('tour') }
  const openNews = () => setGuide('news')
  // The new expense form lives on «Витрати»: ask for it there.
  const [addRequested, setAddRequested] = useState<'form' | 'phrase' | null>(null)
  const addOpened = useCallback(() => setAddRequested(null), [])
  const requestAdd = (how: 'form' | 'phrase' = 'form') => { changeTab('expenses'); setAddRequested(how) }

  // Send expenses queued offline: on start and whenever the connection returns.
  const [online, setOnline] = useState(() => navigator.onLine)
  useEffect(() => {
    const sync = () => { flushPending().catch(showError) }
    const up = () => { setOnline(true); sync() }
    const down = () => setOnline(false)
    sync()
    window.addEventListener('online', up)
    window.addEventListener('offline', down)
    return () => { window.removeEventListener('online', up); window.removeEventListener('offline', down) }
  }, [showError])

  // Back from the background the page is still as it was left (an installed app can stay open for days):
  // load what was added meanwhile, such as Apple Pay purchases, and move on if a new month has begun.
  const seenMonth = useRef(currentYM())
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState !== 'visible') return
      const before = seenMonth.current
      const now = currentYM()
      seenMonth.current = now
      if (!sameYM(before, now)) setYm((cur) => (sameYM(cur, before) ? now : cur))
      flushPending().catch(showError)
      setDataVersion((v) => v + 1)
      postDue()
      reloadPlanned()
      void reloadIncome()
    }
    document.addEventListener('visibilitychange', refresh)
    return () => document.removeEventListener('visibilitychange', refresh)
  }, [postDue, reloadPlanned, reloadIncome, showError])

  // Reload after queued changes reach the server; count the ones it refused for the banner.
  const [refused, setRefused] = useState(refusedCount)
  useEffect(() => onSynced(() => setDataVersion((v) => v + 1)), [])
  useEffect(() => onPendingChange(() => setRefused(refusedCount())), [])

  const view = sidePage ?? (showIncome ? 'income' : showUnsorted ? 'unsorted' : summaryCategory ? 'category' : tab)
  // The first screen replaces its placeholder at once; fading it in would flash an empty page between the two.
  const [firstView] = useState(view)
  const [moved, setMoved] = useState(false)
  if (!moved && view !== firstView) setMoved(true)

  return (
    <div className="min-h-dvh">
      {error && <p role="alert" className="m-0 bg-surface px-4 py-2 text-sm text-danger lg:ml-(--sidebar-w)">{error}</p>}
      {refused > 0 && <p role="alert" className="m-0 bg-surface px-4 py-2 text-sm text-danger lg:ml-(--sidebar-w)">Сервер не прийняв зміни ({refused}). Вони позначені в списку витрат: відкрийте, щоб виправити або видалити.</p>}
      {!online && <p className="sticky top-0 z-[6] m-0 bg-amber-100 px-4 py-2 text-center text-[13px] text-amber-900 lg:ml-(--sidebar-w)">Немає інтернету. Показано дані, збережені на пристрої. Зміни надішлються, коли зв'язок повернеться.</p>}
      <div className={cn(contentClass, moved ? 'animate-fade-in' : 'first-screen')} key={view}>
        {sidePage === 'account' && <Account session={session} onBack={closeSidePage} />}
        {sidePage === 'recurring' && <Recurring categories={categories} catsLoading={!catsLoaded} recurring={recurring} onBack={closeSidePage} onChanged={reloadRecurring} onPosted={bump} />}
        {sidePage === 'deals' && <Deals onBack={closeSidePage} onChanged={setWatch} />}
        {!sidePage && (showIncome ? <IncomePage income={income} regular={regularIncome} ym={ym} onYmChange={setYm} reloadKey={dataVersion} onBack={() => setShowIncome(false)} onChanged={reloadIncome} /> : showUnsorted ? <Unsorted categories={categories} catsLoading={!catsLoaded} reloadKey={dataVersion} onBack={() => setShowUnsorted(false)} onSaved={bump} /> : <>
        {tab === 'expenses' && <Expenses categories={categories} catsLoading={!catsLoaded} budgets={budgets} budgetsLoading={!budgetsLoaded} ym={ym} onYmChange={setYm} onSaved={bump} onOpenBudget={() => setTab('budget')} recurring={recurring} planned={planned} onOpenRecurring={openRecurring} onRecurringChanged={reloadRecurring} dataVersion={dataVersion} watch={watch} onOpenDeals={openDeals} unsorted={unsorted} onOpenUnsorted={openUnsorted} onOpenMenu={openMenu} addRequested={addRequested} onAddOpened={addOpened} />}
        {tab === 'summary' && summaryCategory && <CategoryDetail categoryId={summaryCategory} categories={categories} catsLoading={!catsLoaded} recurring={recurring} onRecurringChanged={reloadRecurring} ym={ym} onYmChange={setYm} reloadKey={dataVersion} onBack={() => setSummaryCategory(null)} onSaved={bump} onOpenUnsorted={openUnsorted} />}
        {tab === 'summary' && !summaryCategory && <Summary categories={categories} catsLoading={!catsLoaded} budgets={budgets} recurring={recurring} planned={planned} ym={ym} onYmChange={setYm} reloadKey={dataVersion} onOpenCategory={openCategory} income={income} onOpenIncome={openIncome} onOpenMenu={openMenu} />}
        {tab === 'budget' && <Budget categories={categories} budgets={budgets} metaLoading={metaLoading} recurring={recurring} planned={planned} ym={ym} onYmChange={setYm} reloadKey={dataVersion} onChanged={reloadBudgets} onPlannedChanged={reloadPlanned} onRecorded={bump} income={income} regularIncome={regularIncome} onIncomeChanged={reloadIncome} onOpenIncome={openIncome} onOpenMenu={openMenu} />}
        {tab === 'settings' && <Settings session={session} categories={categories} catsLoading={!catsLoaded} onChanged={reloadCategories} onImported={() => { reloadCategories(); reloadBudgets(); reloadRecurring(); reloadPlanned(); void reloadIncome(); bump() }} onOpenMenu={openMenu} />}
        </>)}
      </div>
      <TabBar tab={sidePage ? null : tab} onChange={changeTab}>
        <SideLinks session={session} page={sidePage} onOpen={openSidePage} onTour={openTour} onNews={openNews} />
      </TabBar>
      {menuOpen && <SideDrawer session={session} page={sidePage} onOpen={openSidePage} recurring={recurring} watch={watch} onClose={() => setMenuOpen(false)} onTour={openTour} onNews={openNews} />}
      {guide && !metaLoading && <Guide view={guide} onView={changeGuide} onAdd={requestAdd} onOpen={openSidePage} onTab={changeTab} />}
      <ConfirmHost />
    </div>
  )
}

// Tab switch fades the page (opacity only, so fixed children keep their position).
const contentClass = 'mx-auto max-w-[640px] pb-[calc(var(--tabbar-h)+env(safe-area-inset-bottom))] lg:max-w-[880px] lg:pb-0 lg:pl-(--sidebar-w)'
