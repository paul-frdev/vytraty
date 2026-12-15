import type { Session } from '@supabase/supabase-js'
import { useState, type FormEvent } from 'react'
import { ApplePaySection } from '../components/ApplePaySection'
import { Account, Avatar, displayName } from './Account'
import { BackupSection } from '../components/BackupSection'
import { CategoryBadge } from '../components/CategoryBadge'
import { Icon } from '../components/Icon'
import { createCategory, updateCategory } from '../lib/api'
import { CATEGORY_COLORS, categoryColor } from '../lib/palette'
import type { Category } from '../lib/types'

export function Settings({ session, categories, onChanged, onImported }: { session: Session; categories: Category[]; onChanged: () => void; onImported: () => void }) {
  const [showAccount, setShowAccount] = useState(false)
  const [newName, setNewName] = useState('')
  const [error, setError] = useState('')
  const active = categories.filter((c) => !c.archived)
  const archived = categories.filter((c) => c.archived)

  async function run(fn: () => Promise<unknown>) {
    setError('')
    try { await fn(); onChanged() } catch (e) { setError((e as Error).message) }
  }

  function add(e: FormEvent) {
    e.preventDefault()
    const name = newName.trim()
    if (!name) return
    const color = CATEGORY_COLORS[categories.length % CATEGORY_COLORS.length]
    const order = Math.max(0, ...categories.map((c) => c.sort_order)) + 1
    run(async () => { await createCategory(name, color, order); setNewName('') })
  }

  function rename(c: Category) {
    const name = window.prompt('Нова назва категорії', c.name)?.trim()
    if (name && name !== c.name) run(() => updateCategory(c.id, { name }))
  }

  function move(i: number, dir: -1 | 1) {
    const a = active[i], b = active[i + dir]
    if (!a || !b) return
    run(async () => {
      await updateCategory(a.id, { sort_order: b.sort_order })
      await updateCategory(b.id, { sort_order: a.sort_order === b.sort_order ? a.sort_order + dir : a.sort_order })
    })
  }

  if (showAccount) return <Account session={session} onBack={() => setShowAccount(false)} />

  return (
    <>
      <header className="page-header"><h1 className="page-title">Налаштування</h1></header>
      <main className="page-body">
        <button className="card profile-row" onClick={() => setShowAccount(true)}>
          <Avatar user={session.user} size={44} />
          <span className="profile-row-text">
            <span className="profile-name">{displayName(session.user)}</span>
            <span className="muted small">Особистий кабінет · {session.user.email}</span>
          </span>
          <Icon name="right" size={18} />
        </button>

        <h2 className="section-title">Категорії</h2>
        <p className="muted small">Натисніть на назву, щоб перейменувати. Колір змінюється кнопкою з кружечком. Архівовані категорії зникають із форми, але старі витрати їх зберігають.</p>
        {error && <p className="error">{error}</p>}
        <div className="card">
          {active.map((c, i) => (
            <div key={c.id} className="cat-row">
              <label className="color-pick" title="Колір">
                <CategoryBadge category={c} size={36} />
                <input type="color" value={categoryColor(c)} onChange={(e) => run(() => updateCategory(c.id, { color: e.target.value }))} aria-label={`Колір категорії ${c.name}`} />
              </label>
              <button className="cat-name" onClick={() => rename(c)}>{c.name}</button>
              <button className="icon-btn" aria-label={`Вгору: ${c.name}`} disabled={i === 0} onClick={() => move(i, -1)}><Icon name="up" size={18} /></button>
              <button className="icon-btn" aria-label={`Вниз: ${c.name}`} disabled={i === active.length - 1} onClick={() => move(i, 1)}><Icon name="down" size={18} /></button>
              <button className="link small" onClick={() => run(() => updateCategory(c.id, { archived: true }))}>В архів</button>
            </div>
          ))}
          <form className="cat-row" onSubmit={add}>
            <input className="field" placeholder="Нова категорія" value={newName} onChange={(e) => setNewName(e.target.value)} aria-label="Назва нової категорії" />
            <button className="primary" type="submit" disabled={!newName.trim()}>Додати</button>
          </form>
        </div>

        {archived.length > 0 && (
          <>
            <h2 className="section-title">Архів</h2>
            <div className="card">
              {archived.map((c) => (
                <div key={c.id} className="cat-row">
                  <CategoryBadge category={c} size={36} />
                  <span className="cat-name muted">{c.name}</span>
                  <button className="link small" onClick={() => run(() => updateCategory(c.id, { archived: false }))}>Повернути</button>
                </div>
              ))}
            </div>
          </>
        )}

        <h2 className="section-title">Резервна копія</h2>
        <BackupSection onImported={onImported} />

        <h2 className="section-title">Apple Pay</h2>
        <ApplePaySection userId={session.user.id} />
      </main>
    </>
  )
}
