import type { Session } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'

export function Home({ session }: { session: Session }) {
  return (
    <main className="center">
      <h1>Витрати</h1>
      <p>Ви увійшли як {session.user.email}.</p>
      <p className="muted">Тут з'явиться швидка форма й список витрат (крок 2).</p>
      <button onClick={() => supabase.auth.signOut()}>Вийти</button>
    </main>
  )
}
