import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { fetchDashboard, type DashboardResult } from './dashboard'

export type DashboardState = DashboardResult | { state: 'loading' }

const defaultFetcher = () => fetchDashboard(supabase)

export function useDashboard(fetcher: () => Promise<DashboardResult> = defaultFetcher) {
  const [result, setResult] = useState<DashboardState>({ state: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let cancelled = false
    fetcher().then(
      (r) => { if (!cancelled) setResult(r) },
      (e: unknown) => { if (!cancelled) setResult({ state: 'error', message: e instanceof Error ? e.message : String(e) }) },
    )
    return () => { cancelled = true }
  }, [fetcher, attempt])

  const reload = useCallback(() => {
    setResult({ state: 'loading' })
    setAttempt((n) => n + 1)
  }, [])

  return { result, reload }
}
