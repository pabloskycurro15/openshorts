import { lazy, Suspense } from 'react'
import { Route, Routes } from 'react-router-dom'
import { AppShell } from './app/AppShell'
import { RequireAdmin } from './auth/RequireAdmin'
import { LoginPage } from './pages/LoginPage'
import { MODULES } from './modules/registry'
import { ModulePending } from './pages/ModulePending'
import { NotFound } from './pages/NotFound'
import { SystemStatus } from './pages/SystemStatus'

// Carga diferida: Recharts sólo se descarga al abrir el centro de control.
const DashboardPage = lazy(() => import('./features/dashboard/DashboardPage').then((m) => ({ default: m.DashboardPage })))

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route element={<RequireAdmin><AppShell /></RequireAdmin>}>
        {MODULES.map((m) => (
          <Route
            key={m.id}
            path={m.path}
            element={m.id === 'settings' ? <SystemStatus /> : m.id === 'dashboard' ? <Suspense fallback={null}><DashboardPage /></Suspense> : <ModulePending module={m} />}
          />
        ))}
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  )
}
