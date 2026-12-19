import { Route, Routes } from 'react-router-dom'
import { AppShell } from './app/AppShell'
import { MODULES } from './modules/registry'
import { ModulePending } from './pages/ModulePending'
import { NotFound } from './pages/NotFound'
import { SystemStatus } from './pages/SystemStatus'

export default function App() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        {MODULES.map((m) => (
          <Route
            key={m.id}
            path={m.path}
            element={m.id === 'settings' ? <SystemStatus /> : <ModulePending module={m} />}
          />
        ))}
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  )
}
