import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertOctagon,
  ArrowRight,
  GitFork,
  Layers,
  MapPin,
  RefreshCw,
  ShieldAlert,
  Unplug,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { getDashboardSummary } from '../../api/client.js';
import { useZone } from '../../context/ZoneContext.jsx';
import SyntheticDataNotice from '../../components/SyntheticDataNotice.jsx';
import {
  EmptyState,
  ErrorState,
  KpiCard,
  LoadingState,
  RiskBadge,
  SectionCard,
  StatusPill,
} from '../../components/UiPrimitives.jsx';
import { formatDateTime, labelize } from '../../utils/constants.js';

export default function DashboardPage() {
  const { selectedZoneId } = useZone();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadSummary = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await getDashboardSummary(selectedZoneId || undefined);
      setData(res);
    } catch (err) {
      setError(err.message || 'Unable to load dashboard summary.');
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [selectedZoneId]);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  if (loading) {
    return <LoadingState message="Loading network telemetry from /api/v1/dashboard/summary..." />;
  }

  if (error) {
    return <ErrorState title="Dashboard API Error" message={error} onRetry={loadSummary} />;
  }

  if (!data) {
    return <EmptyState title="No dashboard data returned" />;
  }

  const { metrics, risk_distribution, zone_summary, critical_assets, recent_incidents } = data;

  const chartData = ['critical', 'high', 'medium', 'low'].map((level) => ({
    level: labelize(level),
    Nodes: risk_distribution?.nodes?.[level] ?? 0,
    Edges: risk_distribution?.edges?.[level] ?? 0,
  }));

  return (
    <div className="mx-auto max-w-[1440px] space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SyntheticDataNotice />
        <button
          type="button"
          onClick={loadSummary}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-command-border bg-command-panel px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-command-hover"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3.5 md:grid-cols-3 xl:grid-cols-6">
        <KpiCard
          label="Zones"
          value={metrics.total_zones}
          subtext="Synthetic wards"
          icon={Layers}
        />
        <KpiCard
          label="Drainage Nodes"
          value={metrics.total_nodes}
          subtext={`Avg risk ${metrics.avg_node_risk.toFixed(1)}`}
          icon={MapPin}
        />
        <KpiCard
          label="Directed Edges"
          value={metrics.total_edges}
          subtext={`Avg risk ${metrics.avg_edge_risk.toFixed(1)}`}
          icon={GitFork}
        />
        <KpiCard
          label="Active Incidents"
          value={metrics.active_incidents}
          subtext={`${metrics.total_incidents} total logged`}
          icon={AlertOctagon}
          tone={metrics.active_incidents > 0 ? 'warn' : 'ok'}
        />
        <KpiCard
          label="Critical / High Assets"
          value={metrics.critical_or_high_assets}
          subtext="Score >= 55.0"
          icon={ShieldAlert}
          tone={metrics.critical_or_high_assets > 0 ? 'danger' : 'ok'}
        />
        <KpiCard
          label="Disconnected Nodes"
          value={metrics.disconnected_nodes_operational}
          subtext={`${metrics.disconnected_nodes_structural} structural`}
          icon={Unplug}
          tone={metrics.disconnected_nodes_operational > 0 ? 'danger' : 'ok'}
        />
      </div>

      {/* Middle Grid: Risk Distribution Chart + Critical Assets */}
      <div className="grid gap-5 xl:grid-cols-12">
        <SectionCard
          title="Risk Distribution"
          subtitle="Deterministic asset counts by severity tier (nodes vs directed edges)"
          className="xl:col-span-5"
        >
          <div className="h-[270px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                <XAxis
                  dataKey="level"
                  tick={{ fill: '#94a3b8', fontSize: 12 }}
                  axisLine={{ stroke: '#1f2b44' }}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fill: '#94a3b8', fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(56, 189, 248, 0.08)' }}
                  contentStyle={{
                    backgroundColor: '#0d1422',
                    border: '1px solid #1f2b44',
                    borderRadius: '6px',
                    fontSize: '12px',
                    color: '#e2e8f0',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px', color: '#94a3b8' }} />
                <Bar dataKey="Nodes" fill="#38bdf8" radius={[4, 4, 0, 0]} maxBarSize={36} />
                <Bar dataKey="Edges" fill="#14b8a6" radius={[4, 4, 0, 0]} maxBarSize={36} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </SectionCard>

        <SectionCard
          title="Critical & Priority Assets"
          subtitle="Highest deterministic graph-risk assets in current scope"
          action={
            <Link
              to="/map"
              className="inline-flex items-center gap-1 text-xs font-medium text-sky-400 hover:text-sky-300"
            >
              Inspect on Map <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          }
          className="xl:col-span-7"
        >
          {critical_assets.length === 0 ? (
            <EmptyState title="No assets found" message="No drainage assets exist for this filter." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-command-border text-[11px] uppercase tracking-wider text-command-muted">
                    <th className="pb-2 pr-3 font-medium">Asset</th>
                    <th className="pb-2 pr-3 font-medium">Type</th>
                    <th className="pb-2 pr-3 font-medium">Status</th>
                    <th className="pb-2 pr-3 font-medium">Catchment</th>
                    <th className="pb-2 pr-3 font-medium">Outfall Path</th>
                    <th className="pb-2 font-medium text-right">Risk Score</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-command-border/60">
                  {critical_assets.map((asset) => (
                    <tr
                      key={`${asset.entity_type}-${asset.entity_id}`}
                      className="transition-colors hover:bg-command-hover/50"
                    >
                      <td className="py-2.5 pr-3 font-mono font-medium text-white">{asset.code}</td>
                      <td className="py-2.5 pr-3 text-command-muted">
                        {labelize(asset.entity_type)}
                      </td>
                      <td className="py-2.5 pr-3">
                        <StatusPill status={asset.status} />
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-slate-300">
                        {asset.upstream_catchment_count} upstream
                      </td>
                      <td className="py-2.5 pr-3">
                        {asset.can_reach_outfall_operational ? (
                          <span className="text-emerald-400">Reachable</span>
                        ) : (
                          <span className="text-red-400">Isolated</span>
                        )}
                      </td>
                      <td className="py-2.5 text-right">
                        <RiskBadge level={asset.level} score={asset.score} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </SectionCard>
      </div>

      {/* Bottom Grid: Zone Overview + Recent Incidents */}
      <div className="grid gap-5 xl:grid-cols-12">
        <SectionCard
          title="Zone-Level Overview"
          subtitle="Basin breakdown across all fictional municipal wards"
          className="xl:col-span-7"
        >
          {zone_summary.length === 0 ? (
            <EmptyState title="No zones configured" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-command-border text-[11px] uppercase tracking-wider text-command-muted">
                    <th className="pb-2 pr-3 font-medium">Zone</th>
                    <th className="pb-2 pr-3 font-medium text-right">Nodes</th>
                    <th className="pb-2 pr-3 font-medium text-right">Edges</th>
                    <th className="pb-2 pr-3 font-medium text-right">High / Crit</th>
                    <th className="pb-2 pr-3 font-medium text-right">Active Inc.</th>
                    <th className="pb-2 font-medium text-right">Avg Risk</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-command-border/60">
                  {zone_summary.map((zone) => {
                    const isSelected = String(zone.zone_id) === String(selectedZoneId);
                    return (
                      <tr
                        key={zone.zone_id}
                        className={isSelected ? 'bg-sky-500/10' : 'hover:bg-command-hover/50'}
                      >
                        <td className="py-2.5 pr-3">
                          <div className="font-mono text-xs font-medium text-white">{zone.code}</div>
                          <div className="text-[11px] text-command-muted">{zone.name}</div>
                        </td>
                        <td className="py-2.5 pr-3 text-right font-mono text-slate-300">
                          {zone.node_count}
                        </td>
                        <td className="py-2.5 pr-3 text-right font-mono text-slate-300">
                          {zone.edge_count}
                        </td>
                        <td className="py-2.5 pr-3 text-right font-mono">
                          <span
                            className={
                              zone.high_or_critical_assets > 0 ? 'text-red-400' : 'text-slate-400'
                            }
                          >
                            {zone.high_or_critical_assets}
                          </span>
                        </td>
                        <td className="py-2.5 pr-3 text-right font-mono">
                          <span
                            className={
                              zone.active_incidents > 0 ? 'text-amber-300' : 'text-slate-400'
                            }
                          >
                            {zone.active_incidents}
                          </span>
                        </td>
                        <td className="py-2.5 text-right font-mono font-medium text-white">
                          {zone.avg_risk_score.toFixed(1)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </SectionCard>

        <SectionCard
          title="Recent Incidents"
          subtitle="Latest reports fetched from /api/v1/incidents"
          action={
            <Link
              to="/incidents"
              className="inline-flex items-center gap-1 text-xs font-medium text-sky-400 hover:text-sky-300"
            >
              Manage all <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          }
          className="xl:col-span-5"
        >
          {recent_incidents.length === 0 ? (
            <EmptyState title="No incidents in this zone" />
          ) : (
            <div className="divide-y divide-command-border/60">
              {recent_incidents.map((inc) => (
                <div key={inc.id} className="flex items-start justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-medium text-sky-400">{inc.code}</span>
                      <StatusPill status={inc.status} />
                    </div>
                    <p className="mt-1 truncate text-xs font-medium text-slate-200">{inc.title}</p>
                    <p className="mt-0.5 text-[11px] text-command-muted">
                      {labelize(inc.category)} · {inc.zone_code} · {formatDateTime(inc.reported_at)}
                    </p>
                  </div>
                  <RiskBadge level={inc.severity} />
                </div>
              ))}
            </div>
          )}
        </SectionCard>
      </div>
    </div>
  );
}
