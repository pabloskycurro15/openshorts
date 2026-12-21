import { lazy, Suspense, type ReactNode } from 'react'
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
const MapPage = lazy(() => import('./features/map/MapPage').then((m) => ({ default: m.MapPage })))
const RadarPage = lazy(() => import('./features/radar/RadarPage').then((m) => ({ default: m.RadarPage })))
const ComparePage = lazy(() => import('./features/compare/ComparePage').then((m) => ({ default: m.ComparePage })))
const AssistantPage = lazy(() => import('./features/assistant/AssistantPage').then((m) => ({ default: m.AssistantPage })))
const ReportsPage = lazy(() => import('./features/reports/ReportsPage').then((m) => ({ default: m.ReportsPage })))
const NotificationsPage = lazy(() => import('./features/notifications/NotificationsPage').then((m) => ({ default: m.NotificationsPage })))
const DataCenterPage = lazy(() => import('./features/data/DataCenterPage').then((m) => ({ default: m.DataCenterPage })))

const PAGES: Record<string, ReactNode> = {
  settings: <SystemStatus />,
  dashboard: <Suspense fallback={null}><DashboardPage /></Suspense>,
  map: <Suspense fallback={null}><MapPage /></Suspense>,
  data: <Suspense fallback={null}><DataCenterPage /></Suspense>,
  radar: <Suspense fallback={null}><RadarPage /></Suspense>,
  compare: <Suspense fallback={null}><ComparePage /></Suspense>,
  assistant: <Suspense fallback={null}><AssistantPage /></Suspense>,
  reports: <Suspense fallback={null}><ReportsPage /></Suspense>,
  notifications: <Suspense fallback={null}><NotificationsPage /></Suspense>,
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route element={<RequireAdmin><AppShell /></RequireAdmin>}>
        {MODULES.map((m) => (
          <Route
            key={m.id}
            path={m.path}
            element={PAGES[m.id] ?? <ModulePending module={m} />}
          />
        ))}
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  )
}
