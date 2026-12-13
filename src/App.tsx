import { isConfigured } from './lib/supabase'
import { useSession } from './lib/useSession'
import { Home } from './pages/Home'
import { Login } from './pages/Login'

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
  return session ? <Home session={session} /> : <Login />
}
