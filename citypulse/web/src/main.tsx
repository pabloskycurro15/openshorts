import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import './index.css'
import App from './App'
import { AuthProvider } from './auth/AuthProvider'
import { supabaseAuthBackend } from './auth/backend'
import { supabase } from './lib/supabase'

const authBackend = supabase ? supabaseAuthBackend(supabase) : null

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider backend={authBackend}>
        <App />
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
)

// PWA: sólo en producción (en desarrollo un service worker interfiere con la recarga en caliente).
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => { void navigator.serviceWorker.register('/sw.js').catch(() => undefined) })
}
