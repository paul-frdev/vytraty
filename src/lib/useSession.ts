import type { Session } from '@supabase/supabase-js'
import { useEffect, useState } from 'react'
import { claimDevice } from './account'
import { supabase } from './supabase'

export function useSession() {
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) claimDevice(data.session.user.id)
      setSession(data.session)
      setLoading(false)
    })
    const { data } = supabase.auth.onAuthStateChange((_event, s) => {
      if (s) claimDevice(s.user.id)
      setSession(s)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  return { session, loading }
}
