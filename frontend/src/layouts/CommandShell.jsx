import { useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  Activity,
  AlertOctagon,
  Box,
  GitBranch,
  LayoutDashboard,
  Map,
  Menu,
  SlidersHorizontal,
  Wrench,
  X,
} from 'lucide-react';
import SyntheticDataNotice from '../components/SyntheticDataNotice.jsx';
import { useZone } from '../context/ZoneContext.jsx';

const NAV_ITEMS = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true, live: true },
  { to: '/map', label: 'Network Map', icon: Map, live: true },
  { to: '/incidents', label: 'Incidents', icon: AlertOctagon, live: true },
  { to: '/risk', label: 'Risk Intelligence', icon: Activity, live: true },
  { to: '/tasks', label: 'Maintenance', icon: Wrench, live: true },
  { to: '/interventions', label: 'Interventions', icon: SlidersHorizontal, live: true },
  { to: '/twin', label: 'Digital Twin', icon: Box, live: true },
];

const PAGE_TITLES = {
  '/': { title: 'Command Dashboard', subtitle: 'Network risk overview, zones & active failures' },
  '/map': { title: '2D GIS Network Map', subtitle: 'Live drainage GeoJSON, risk encoding & asset inspection' },
  '/incidents': { title: 'Incident Management', subtitle: 'Report intake, evidence upload & duplicate triage' },
  '/risk': { title: 'Risk Intelligence', subtitle: 'Explainable graph risk scoring & disconnected segments' },
  '/tasks': { title: 'Maintenance Tasks', subtitle: 'Work order scheduling & completion evidence' },
  '/interventions': { title: 'Interventions', subtitle: 'Before / after cloned-graph preview comparisons' },
  '/twin': { title: '3D Digital Twin', subtitle: 'Procedural Three.js subsurface drainage geometry' },
};

export default function CommandShell({ backendStatus, children }) {
  const { pathname } = useLocation();
  const { zones, selectedZoneId, setSelectedZoneId, zonesLoading } = useZone();
  const [mobileOpen, setMobileOpen] = useState(false);

  const pageMeta = PAGE_TITLES[pathname] || { title: 'NalaNet', subtitle: 'Urban Drainage Operations' };

  const statusColor =
    backendStatus === 'connected'
      ? 'bg-emerald-400'
      : backendStatus === 'error'
        ? 'bg-red-400'
        : 'bg-amber-400 animate-pulse';

  const statusLabel =
    backendStatus === 'connected'
      ? 'System Online'
      : backendStatus === 'error'
        ? 'API Unreachable'
        : 'Connecting';

  const renderNav = (onSelect) => (
    <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
      <div className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-widest text-slate-500">
        Operations
      </div>
      {NAV_ITEMS.map(({ to, label, icon: Icon, end, live }) => (
        <NavLink
          key={to}
          to={to}
          end={end}
          onClick={onSelect}
          className={({ isActive }) =>
            `flex items-center justify-between rounded-md px-3 py-2 text-sm transition-colors ${
              isActive
                ? 'bg-sky-500/15 font-medium text-sky-300'
                : 'text-command-muted hover:bg-command-hover hover:text-white'
            }`
          }
        >
          <span className="flex items-center gap-2.5">
            <Icon className="h-4 w-4 shrink-0" />
            <span>{label}</span>
          </span>
          {!live && (
            <span className="rounded border border-slate-700 bg-slate-800/70 px-1.5 py-0.5 text-[9px] uppercase tracking-wide text-slate-400">
              Next
            </span>
          )}
        </NavLink>
      ))}
    </nav>
  );

  return (
    <div className="flex h-screen overflow-hidden bg-command-bg text-command-text">
      {/* Desktop Sidebar */}
      <aside className="hidden w-60 shrink-0 flex-col border-r border-command-border bg-command-surface lg:flex">
        <div className="flex items-center gap-2.5 border-b border-command-border px-4 py-3.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-md border border-sky-500/30 bg-sky-500/10 text-sky-400">
            <GitBranch className="h-4 w-4" />
          </div>
          <div>
            <div className="text-sm font-semibold tracking-wide text-white">NalaNet</div>
            <div className="text-[11px] text-command-muted">Drainage Ops Platform</div>
          </div>
        </div>

        {renderNav(undefined)}

        <div className="border-t border-command-border px-4 py-3 text-[11px] text-slate-500">
          <div>Single-workspace prototype</div>
          <div className="mt-0.5 font-mono text-[10px] text-amber-400/80">DATA: SYNTHETIC DEMO</div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/65"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 flex w-64 flex-col border-r border-command-border bg-command-surface">
            <div className="flex items-center justify-between border-b border-command-border px-4 py-3.5">
              <div className="flex items-center gap-2">
                <GitBranch className="h-4 w-4 text-sky-400" />
                <span className="text-sm font-semibold text-white">NalaNet</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="rounded p-1 text-command-muted hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {renderNav(() => setMobileOpen(false))}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-command-border bg-command-surface px-4 py-3 lg:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-md border border-command-border p-1.5 text-command-muted hover:text-white lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div>
              <h1 className="text-base font-semibold text-white">{pageMeta.title}</h1>
              <p className="hidden text-xs text-command-muted sm:block">{pageMeta.subtitle}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <label className="flex items-center gap-2 rounded-md border border-command-border bg-command-panel px-2.5 py-1.5 text-xs">
              <span className="text-command-muted">Zone</span>
              <select
                value={selectedZoneId}
                onChange={(e) => setSelectedZoneId(e.target.value)}
                disabled={zonesLoading}
                className="bg-transparent font-medium text-slate-100 outline-none"
              >
                <option value="" className="bg-command-surface">
                  All Zones
                </option>
                {zones.map((zone) => (
                  <option key={zone.id} value={zone.id} className="bg-command-surface">
                    {zone.code} — {zone.name.replace(' (Synthetic)', '')}
                  </option>
                ))}
              </select>
            </label>

            <SyntheticDataNotice compact />

            <div className="flex items-center gap-1.5 rounded-md border border-command-border bg-command-panel px-2.5 py-1.5 text-xs">
              <span className={`h-2 w-2 rounded-full ${statusColor}`} />
              <span className="font-medium text-slate-300">{statusLabel}</span>
            </div>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-4 lg:p-6">{children}</main>
      </div>
    </div>
  );
}
