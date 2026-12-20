import { useCallback, useEffect, useRef, useState } from 'react'
import type { Loaded } from './geo'

export type LoadState<T> = Loaded<T> | { state: 'loading' }

/**
 * Carga asíncrona cancelable. `fetcher` debe ser estable (useCallback).
 * Al cambiar `fetcher` se muestra «cargando»; `reload()` refresca en segundo plano
 * conservando los datos visibles (no desmonta la vista ni pierde mensajes).
 */
export function useLoad<T>(fetcher: () => Promise<Loaded<T>>) {
  const [result, setResult] = useState<LoadState<T>>({ state: 'loading' })
  const [attempt, setAttempt] = useState(0)

  const lastFetcher = useRef(fetcher)

  useEffect(() => {
    let cancelled = false
    if (lastFetcher.current !== fetcher) {
      lastFetcher.current = fetcher
      setResult({ state: 'loading' })
    }
    fetcher().then(
      (r) => { if (!cancelled) setResult(r) },
      (e: unknown) => { if (!cancelled) setResult({ state: 'error', message: e instanceof Error ? e.message : String(e) }) },
    )
    return () => { cancelled = true }
  }, [fetcher, attempt])

  const reload = useCallback(() => setAttempt((n) => n + 1), [])
  return { result, reload }
}
