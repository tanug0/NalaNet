import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { Route, Routes } from 'react-router-dom';
import { ZoneProvider } from './context/ZoneContext.jsx';
import CommandShell from './layouts/CommandShell.jsx';
import { LoadingState } from './components/UiPrimitives.jsx';
import DashboardPage from './modules/dashboard/DashboardPage.jsx';
import NetworkMapPage from './modules/map/NetworkMapPage.jsx';
import IncidentsPage from './modules/incidents/IncidentsPage.jsx';
import RiskPage from './modules/risk/RiskPage.jsx';
import TasksPage from './modules/tasks/TasksPage.jsx';
import InterventionsPage from './modules/interventions/InterventionsPage.jsx';
import { getHealth } from './api/client.js';

const TwinPage = lazy(() => import('./modules/twin/TwinPage.jsx'));

export default function App() {
  const [backendStatus, setBackendStatus] = useState('loading');

  const checkHealth = useCallback(async () => {
    try {
      await getHealth();
      setBackendStatus('connected');
    } catch {
      setBackendStatus('error');
    }
  }, []);

  useEffect(() => {
    checkHealth();
    const timer = setInterval(checkHealth, 30000);
    return () => clearInterval(timer);
  }, [checkHealth]);

  return (
    <ZoneProvider>
      <CommandShell backendStatus={backendStatus}>
        <Routes>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/map" element={<NetworkMapPage />} />
          <Route path="/incidents" element={<IncidentsPage />} />
          <Route path="/risk" element={<RiskPage />} />
          <Route path="/tasks" element={<TasksPage />} />
          <Route path="/interventions" element={<InterventionsPage />} />
          <Route
            path="/twin"
            element={
              <Suspense
                fallback={
                  <LoadingState message="Lazy-loading 3D Drainage Digital Twin module..." />
                }
              >
                <TwinPage />
              </Suspense>
            }
          />
        </Routes>
      </CommandShell>
    </ZoneProvider>
  );
}
