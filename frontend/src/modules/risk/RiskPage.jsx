import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  GitFork,
  Loader2,
  MapPin,
  RefreshCw,
  ShieldAlert,
  Unplug,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  getDisconnectedSegments,
  getRiskExplanation,
  getRiskRankings,
  getRiskSummary,
  recomputeRiskSnapshot,
} from '../../api/client.js';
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
import { RISK_FACTOR_META, labelize } from '../../utils/constants.js';

const PAGE_SIZE = 12;

export default function RiskPage() {
  const { selectedZoneId } = useZone();

  const [summaryData, setSummaryData] = useState(null);
  const [disconnected, setDisconnected] = useState(null);
  const [rankings, setRankings] = useState([]);
  const [meta, setMeta] = useState({ total: 0, page: 1, pages: 1 });

  const [entityFilter, setEntityFilter] = useState('all');
  const [levelFilter, setLevelFilter] = useState('');
  const [page, setPage] = useState(1);

  const [loading, setLoading] = useState(true);
  const [tableLoading, setTableLoading] = useState(false);
  const [error, setError] = useState('');

  const [selectedAsset, setSelectedAsset] = useState(null);
  const [explanation, setExplanation] = useState(null);
  const [explainLoading, setExplainLoading] = useState(false);
  const [explainError, setExplainError] = useState('');

  const [recomputing, setRecomputing] = useState(false);
  const [recomputeMsg, setRecomputeMsg] = useState('');
  const [recomputeError, setRecomputeError] = useState('');

  const loadExplanation = useCallback(async (entityType, entityId) => {
    setSelectedAsset({ entity_type: entityType, entity_id: entityId });
    setExplainLoading(true);
    setExplainError('');
    try {
      const res = await getRiskExplanation(entityType, entityId);
      setExplanation(res);
    } catch (err) {
      setExplainError(err.message || 'Unable to load risk explanation.');
      setExplanation(null);
    } finally {
      setExplainLoading(false);
    }
  }, []);

  const loadSummary = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [sumRes, discRes] = await Promise.all([
        getRiskSummary(),
        getDisconnectedSegments(),
      ]);
      setSummaryData(sumRes);
      setDisconnected(discRes);
    } catch (err) {
      setError(err.message || 'Unable to load network risk summary.');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadRankings = useCallback(async () => {
    setTableLoading(true);
    try {
      const res = await getRiskRankings({
        entity: entityFilter,
        zone_id: selectedZoneId || undefined,
        level: levelFilter || undefined,
        page,
        page_size: PAGE_SIZE,
      });
      const items = res.items || [];
      setRankings(items);
      setMeta({ total: res.total || 0, page: res.page || 1, pages: res.pages || 1 });
      if (items.length > 0 && !selectedAsset) {
        loadExplanation(items[0].entity_type, items[0].entity_id);
      }
    } catch (err) {
      setError(err.message || 'Unable to load risk rankings.');
    } finally {
      setTableLoading(false);
    }
  }, [entityFilter, selectedZoneId, levelFilter, page, selectedAsset, loadExplanation]);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  useEffect(() => {
    loadRankings();
  }, [entityFilter, selectedZoneId, levelFilter, page]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setPage(1);
  }, [entityFilter, selectedZoneId, levelFilter]);

  const handleRecompute = async () => {
    setRecomputing(true);
    setRecomputeMsg('');
    setRecomputeError('');
    try {
      const res = await recomputeRiskSnapshot();
      setRecomputeMsg(
        `Snapshot #${res.snapshot_id} saved (avg node ${res.summary.avg_node_risk.toFixed(1)}, avg edge ${res.summary.avg_edge_risk.toFixed(1)}).`
      );
      await loadSummary();
      await loadRankings();
    } catch (err) {
      setRecomputeError(err.message || 'Failed to recompute risk snapshot.');
    } finally {
      setRecomputing(false);
    }
  };

  if (loading) {
    return <LoadingState message="Loading risk intelligence from /api/v1/risk..." />;
  }

  if (error && !summaryData) {
    return <ErrorState title="Risk API Error" message={error} onRetry={loadSummary} />;
  }

  const summary = summaryData?.summary || {};
  const factorChartData = explanation
    ? RISK_FACTOR_META.map((f) => ({
        name: f.label,
        score: Number(explanation.factors?.[f.key] ?? 0),
        max: f.max,
        color: f.color,
      }))
    : [];

  const selectClass =
    'rounded-md border border-command-border bg-command-panel px-2.5 py-1.5 text-xs text-slate-200 outline-none focus:border-sky-500';

  return (
    <div className="mx-auto max-w-[1440px] space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SyntheticDataNotice />
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => {
              loadSummary();
              loadRankings();
            }}
            aria-label="Refresh risk analysis"
            className="inline-flex items-center gap-1.5 rounded-md border border-command-border bg-command-panel px-3 py-2 text-xs font-medium text-slate-200 hover:bg-command-hover"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
          <button
            type="button"
            onClick={handleRecompute}
            disabled={recomputing}
            className="inline-flex items-center gap-1.5 rounded-md bg-sky-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
          >
            {recomputing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Activity className="h-3.5 w-3.5" />
            )}
            Save Risk Snapshot
          </button>
        </div>
      </div>

      {recomputeMsg && (
        <div className="flex items-center gap-2 rounded-md border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2 text-xs text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{recomputeMsg}</span>
        </div>
      )}
      {recomputeError && (
        <div className="rounded-md border border-red-500/40 bg-red-500/10 px-3.5 py-2 text-xs text-red-300">
          {recomputeError}
        </div>
      )}

      {/* Network Risk Summary KPIs */}
      <div className="grid grid-cols-2 gap-3.5 md:grid-cols-3 xl:grid-cols-6">
        <KpiCard
          label="Avg Node Risk"
          value={summary.avg_node_risk?.toFixed(1) ?? '0.0'}
          subtext={`${summary.total_nodes ?? 0} total nodes`}
          icon={MapPin}
        />
        <KpiCard
          label="Avg Edge Risk"
          value={summary.avg_edge_risk?.toFixed(1) ?? '0.0'}
          subtext={`${summary.total_edges ?? 0} directed pipes`}
          icon={GitFork}
        />
        <KpiCard
          label="Peak Asset Risk"
          value={summary.max_risk_score?.toFixed(1) ?? '0.0'}
          subtext="Scale 0–100"
          icon={ShieldAlert}
          tone={(summary.max_risk_score ?? 0) >= 75 ? 'danger' : 'warn'}
        />
        <KpiCard
          label="High / Crit Assets"
          value={(summary.high_risk_nodes ?? 0) + (summary.high_risk_edges ?? 0)}
          subtext={`${summary.high_risk_nodes ?? 0} nodes · ${summary.high_risk_edges ?? 0} edges`}
          icon={Activity}
          tone={
            (summary.high_risk_nodes ?? 0) + (summary.high_risk_edges ?? 0) > 0 ? 'danger' : 'ok'
          }
        />
        <KpiCard
          label="Structural Isolated"
          value={summary.disconnected_nodes_structural ?? 0}
          subtext="No pipe to outfall"
          icon={Unplug}
          tone={(summary.disconnected_nodes_structural ?? 0) > 0 ? 'warn' : 'ok'}
        />
        <KpiCard
          label="Operational Isolated"
          value={summary.disconnected_nodes_operational ?? 0}
          subtext="Cut off by blockages"
          icon={Unplug}
          tone={(summary.disconnected_nodes_operational ?? 0) > 0 ? 'danger' : 'ok'}
        />
      </div>

      {/* Main Split: Ranked Table + Explanation Panel */}
      <div className="grid gap-5 xl:grid-cols-12">
        <SectionCard
          title="Ranked Asset Risk"
          subtitle="Deterministic scoring (Condition 25 · Silt/Blockage 30 · Incidents 25 · Catchment 20)"
          action={
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Filter by asset type"
                value={entityFilter}
                onChange={(e) => setEntityFilter(e.target.value)}
                className={selectClass}
              >
                <option value="all">All Assets</option>
                <option value="node">Nodes Only</option>
                <option value="edge">Edges Only</option>
              </select>
              <select
                aria-label="Filter by risk level"
                value={levelFilter}
                onChange={(e) => setLevelFilter(e.target.value)}
                className={selectClass}
              >
                <option value="">All Levels</option>
                <option value="critical">Critical (&ge; 75)</option>
                <option value="high">High (55–74.9)</option>
                <option value="medium">Medium (35–54.9)</option>
                <option value="low">Low (&lt; 35)</option>
              </select>
            </div>
          }
          className="xl:col-span-7"
        >
          {tableLoading ? (
            <LoadingState message="Updating risk rankings..." />
          ) : rankings.length === 0 ? (
            <EmptyState
              title="No assets match filters"
              message="Try clearing the risk level, type, or zone filter."
            />
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-command-border text-[11px] uppercase tracking-wider text-command-muted">
                      <th className="whitespace-nowrap pb-2 pr-3 font-medium">Asset</th>
                      <th className="whitespace-nowrap pb-2 pr-3 font-medium">Type</th>
                      <th className="whitespace-nowrap pb-2 pr-3 font-medium">Status</th>
                      <th className="whitespace-nowrap pb-2 pr-3 font-medium text-right">
                        Upstream
                      </th>
                      <th className="whitespace-nowrap pb-2 pr-3 font-medium">Outfall</th>
                      <th className="whitespace-nowrap pb-2 pr-3 font-medium text-right">Score</th>
                      <th className="whitespace-nowrap pb-2 font-medium text-right">Map</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-command-border/60">
                    {rankings.map((item) => {
                      const isActive =
                        selectedAsset?.entity_type === item.entity_type &&
                        selectedAsset?.entity_id === item.entity_id;
                      return (
                        <tr
                          key={`${item.entity_type}-${item.entity_id}`}
                          onClick={() => loadExplanation(item.entity_type, item.entity_id)}
                          className={`cursor-pointer transition-colors ${
                            isActive ? 'bg-sky-500/15' : 'hover:bg-command-hover/50'
                          }`}
                        >
                          <td className="whitespace-nowrap py-2.5 pr-3 font-mono font-medium text-white">
                            {item.code}
                          </td>
                          <td className="whitespace-nowrap py-2.5 pr-3 text-command-muted">
                            {labelize(item.entity_type)}
                          </td>
                          <td className="whitespace-nowrap py-2.5 pr-3">
                            <StatusPill status={item.status} />
                          </td>
                          <td className="whitespace-nowrap py-2.5 pr-3 text-right font-mono text-slate-300">
                            {item.upstream_catchment_count}
                          </td>
                          <td className="whitespace-nowrap py-2.5 pr-3">
                            {item.can_reach_outfall_operational ? (
                              <span className="text-emerald-400">OK</span>
                            ) : (
                              <span className="text-red-400">Isolated</span>
                            )}
                          </td>
                          <td className="whitespace-nowrap py-2.5 pr-3 text-right">
                            <RiskBadge level={item.level} score={item.score} />
                          </td>
                          <td
                            className="whitespace-nowrap py-2.5 text-right"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <Link
                              to={`/map?focusType=${item.entity_type}&focusId=${item.entity_id}`}
                              className="inline-flex items-center gap-1 rounded border border-command-border bg-command-panel px-2 py-0.5 text-[11px] text-sky-300 hover:bg-command-hover"
                            >
                              Locate
                            </Link>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-command-border pt-3 text-xs text-command-muted">
                <span>
                  Showing <strong className="text-slate-200">{rankings.length}</strong> of{' '}
                  <strong className="text-slate-200">{meta.total}</strong> asset(s)
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={meta.page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="inline-flex items-center gap-1 rounded border border-command-border bg-command-panel px-2.5 py-1 text-slate-200 hover:bg-command-hover disabled:opacity-40"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" /> Prev
                  </button>
                  <span className="font-mono">
                    {meta.page} / {meta.pages}
                  </span>
                  <button
                    type="button"
                    disabled={meta.page >= meta.pages}
                    onClick={() => setPage((p) => Math.min(meta.pages, p + 1))}
                    className="inline-flex items-center gap-1 rounded border border-command-border bg-command-panel px-2.5 py-1 text-slate-200 hover:bg-command-hover disabled:opacity-40"
                  >
                    Next <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </>
          )}
        </SectionCard>

        {/* Individual Asset Explanation & Factor Chart */}
        <SectionCard
          title="Explainable Risk Breakdown"
          subtitle="Select any row to inspect its deterministic score factors"
          action={
            explanation && (
              <Link
                to={`/map?focusType=${explanation.entity_type}&focusId=${explanation.entity_id}`}
                className="inline-flex items-center gap-1 rounded-md border border-sky-500/40 bg-sky-500/10 px-2.5 py-1 text-xs font-medium text-sky-300 hover:bg-sky-500/20"
              >
                <MapPin className="h-3.5 w-3.5" />
                View on Map
              </Link>
            )
          }
          className="xl:col-span-5"
        >
          {explainLoading ? (
            <LoadingState message="Fetching factor breakdown..." />
          ) : explainError ? (
            <ErrorState title="Explanation Error" message={explainError} />
          ) : !explanation ? (
            <EmptyState
              title="No asset selected"
              message="Click any node or drainage pipe in the ranking table."
            />
          ) : (
            <div className="space-y-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-command-border bg-command-panel p-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm font-semibold text-white">
                      {explanation.code}
                    </span>
                    <StatusPill status={explanation.status} />
                  </div>
                  <div className="mt-1 text-command-muted">
                    {labelize(explanation.entity_type)}
                    {explanation.name ? ` · ${explanation.name}` : ''}
                    {' · '}
                    {explanation.upstream_catchment_count} upstream node(s)
                    {' · '}
                    {explanation.active_incident_count} active incident(s)
                  </div>
                </div>
                <RiskBadge level={explanation.level} score={explanation.score} />
              </div>

              <div className="h-[200px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={factorChartData}
                    layout="vertical"
                    margin={{ top: 4, right: 18, left: 10, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" horizontal={false} />
                    <XAxis
                      type="number"
                      domain={[0, 30]}
                      tick={{ fill: '#94a3b8', fontSize: 11 }}
                      axisLine={{ stroke: '#1f2b44' }}
                      tickLine={false}
                    />
                    <YAxis
                      type="category"
                      dataKey="name"
                      width={115}
                      tick={{ fill: '#cbd5e1', fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      cursor={{ fill: 'rgba(56, 189, 248, 0.08)' }}
                      formatter={(value, _name, item) => [
                        `${Number(value).toFixed(2)} / ${item.payload.max} pts`,
                        'Contribution',
                      ]}
                      contentStyle={{
                        backgroundColor: '#0d1422',
                        border: '1px solid #1f2b44',
                        borderRadius: '6px',
                        fontSize: '12px',
                        color: '#e2e8f0',
                      }}
                    />
                    <Bar dataKey="score" radius={[0, 4, 4, 0]} maxBarSize={20}>
                      {factorChartData.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {RISK_FACTOR_META.map((f) => {
                  const val = Number(explanation.factors?.[f.key] ?? 0);
                  const pct = Math.min(100, Math.round((val / f.max) * 100));
                  return (
                    <div
                      key={f.key}
                      className="rounded border border-command-border bg-command-panel p-2.5"
                    >
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-command-muted">{f.label}</span>
                        <span className="font-mono font-medium text-white">
                          {val.toFixed(1)} / {f.max}
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                        <div
                          className="h-full rounded-full"
                          style={{ width: `${pct}%`, backgroundColor: f.color }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div>
                <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-command-muted">
                  Why This Score?
                </div>
                <ul className="space-y-1.5">
                  {(explanation.explanation || []).map((line, idx) => (
                    <li
                      key={idx}
                      className="rounded-md border border-command-border/80 bg-command-panel px-3 py-2 text-slate-200"
                    >
                      {line}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </SectionCard>
      </div>

      {/* Structural vs Operational Disconnected Segments */}
      <div className="grid gap-5 lg:grid-cols-2">
        <SectionCard
          title={`Structural Disconnected (${disconnected?.structural?.count ?? 0} nodes)`}
          subtitle="No physical directed pipe connects these nodes to any outfall"
        >
          {!disconnected?.structural?.segments?.length ? (
            <EmptyState
              title="All nodes structurally connected"
              message="Every node has a physical downstream path to an outfall."
            />
          ) : (
            <div className="space-y-2.5 text-xs">
              {disconnected.structural.segments.map((seg) => (
                <div
                  key={`struct-${seg.segment_index}`}
                  className="rounded-md border border-amber-500/30 bg-amber-500/5 p-3"
                >
                  <div className="flex items-center justify-between font-medium text-amber-200">
                    <span>Segment #{seg.segment_index}</span>
                    <span className="font-mono text-[11px]">
                      {seg.node_codes.length} node(s)
                    </span>
                  </div>
                  <div className="mt-1.5 font-mono text-[11px] text-slate-200">
                    Nodes: {seg.node_codes.join(', ')}
                  </div>
                  {seg.edge_codes?.length > 0 && (
                    <div className="mt-1 font-mono text-[11px] text-command-muted">
                      Edges: {seg.edge_codes.join(', ')}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </SectionCard>

        <SectionCard
          title={`Operational Disconnected (${disconnected?.operational?.count ?? 0} nodes)`}
          subtitle="Isolated from outfalls when blocked conduits/nodes are removed from graph"
        >
          {!disconnected?.operational?.segments?.length ? (
            <EmptyState
              title="No operational isolation"
              message="No active blockages isolate upstream nodes from outfalls."
            />
          ) : (
            <div className="space-y-2.5 text-xs">
              {disconnected.operational.segments.map((seg) => (
                <div
                  key={`op-${seg.segment_index}`}
                  className="rounded-md border border-red-500/30 bg-red-500/5 p-3"
                >
                  <div className="flex items-center justify-between font-medium text-red-200">
                    <span>Isolated Segment #{seg.segment_index}</span>
                    <span className="font-mono text-[11px]">
                      {seg.node_codes.length} node(s)
                    </span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {seg.node_codes.map((code) => (
                      <span
                        key={code}
                        className="rounded border border-red-500/25 bg-command-bg/70 px-1.5 py-0.5 font-mono text-[11px] text-slate-200"
                      >
                        {code}
                      </span>
                    ))}
                  </div>
                  {seg.edge_codes?.length > 0 && (
                    <div className="mt-2 font-mono text-[11px] text-command-muted">
                      Affected edges ({seg.edge_codes.length}): {seg.edge_codes.join(', ')}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </SectionCard>
      </div>
    </div>
  );
}
