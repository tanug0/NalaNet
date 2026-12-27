import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowDownRight,
  BookmarkPlus,
  CheckCircle2,
  FlaskConical,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  Trash2,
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
import {
  deleteIntervention,
  getEdges,
  getInterventionDetail,
  getInterventions,
  getNodes,
  previewIntervention,
  saveInterventionPreview,
} from '../../api/client.js';
import SyntheticDataNotice from '../../components/SyntheticDataNotice.jsx';
import {
  EmptyState,
  ErrorState,
  LoadingState,
  RiskBadge,
  SectionCard,
  StatusPill,
} from '../../components/UiPrimitives.jsx';
import { INTERVENTION_ACTION_OPTIONS, formatDateTime, labelize } from '../../utils/constants.js';

function formatDelta(val, digits = 2) {
  const num = Number(val ?? 0);
  if (num === 0) return '0';
  return `${num > 0 ? '+' : ''}${num.toFixed(digits)}`;
}

function DeltaKpi({ label, before, after, delta, unit = '' }) {
  const improved = Number(delta) < 0;
  const deltaColor = improved
    ? 'text-emerald-400'
    : Number(delta) > 0
      ? 'text-red-400'
      : 'text-slate-400';

  return (
    <div className="rounded-lg border border-command-border bg-command-panel p-3">
      <div className="text-[10px] font-medium uppercase tracking-wider text-command-muted">
        {label}
      </div>
      <div className="mt-1.5 flex items-baseline gap-2 font-mono">
        <span className="text-sm text-slate-400 line-through">{before}{unit}</span>
        <span className="text-lg font-semibold text-white">{after}{unit}</span>
      </div>
      <div className={`mt-1 inline-flex items-center gap-1 font-mono text-[11px] font-medium ${deltaColor}`}>
        {improved && <ArrowDownRight className="h-3 w-3" />}
        <span>{formatDelta(delta, unit === '' && Number.isInteger(Number(delta)) ? 0 : 2)}</span>
      </div>
    </div>
  );
}

export default function InterventionsPage() {
  const [nodes, setNodes] = useState([]);
  const [edges, setEdges] = useState([]);
  const [savedList, setSavedList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Action builder controls
  const [actionType, setActionType] = useState('clear_edge_blockage');
  const [targetId, setTargetId] = useState('');
  const [targetParam, setTargetParam] = useState('12');
  const [stagedActions, setStagedActions] = useState([]);

  // Preview state
  const [previewResult, setPreviewResult] = useState(null);
  const [activeSavedId, setActiveSavedId] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState('');

  // Save state
  const [scenarioName, setScenarioName] = useState('');
  const [scenarioDesc, setScenarioDesc] = useState('');
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [nRes, eRes, iRes] = await Promise.all([
        getNodes({ page_size: 200 }),
        getEdges({ page_size: 200 }),
        getInterventions({ page_size: 50 }),
      ]);
      const sortedEdges = [...(eRes.items || [])].sort(
        (a, b) => (b.risk_score ?? 0) - (a.risk_score ?? 0)
      );
      const sortedNodes = [...(nRes.items || [])].sort(
        (a, b) => (b.risk_score ?? 0) - (a.risk_score ?? 0)
      );
      setEdges(sortedEdges);
      setNodes(sortedNodes);
      setSavedList(iRes.items || []);

      if (sortedEdges.length > 0 && !targetId) {
        const preferred = sortedEdges.find((e) => e.status === 'blocked') || sortedEdges[0];
        setTargetId(String(preferred.id));
      }
    } catch (err) {
      setError(err.message || 'Unable to load intervention workspace.');
    } finally {
      setLoading(false);
    }
  }, [targetId]);

  useEffect(() => {
    loadWorkspace();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const actionMeta = useMemo(
    () => INTERVENTION_ACTION_OPTIONS.find((opt) => opt.value === actionType) || INTERVENTION_ACTION_OPTIONS[0],
    [actionType]
  );

  const eligibleTargets = actionMeta.targetType === 'node' ? nodes : edges;

  const handleActionTypeChange = (nextType) => {
    setActionType(nextType);
    const nextMeta = INTERVENTION_ACTION_OPTIONS.find((opt) => opt.value === nextType);
    if (nextMeta?.targetType === 'node') {
      const preferred = nodes.find((n) => n.status === 'blocked' || n.status === 'degraded') || nodes[0];
      setTargetId(preferred ? String(preferred.id) : '');
      setTargetParam(nextMeta.param === 'condition' ? '90' : '');
    } else {
      const preferred =
        edges.find((e) => e.status === 'blocked' || e.status === 'damaged' || e.status === 'partial_blockage') ||
        edges[0];
      setTargetId(preferred ? String(preferred.id) : '');
      setTargetParam(nextMeta?.param === 'condition' ? '88' : '12');
    }
  };

  const buildSingleAction = () => {
    const idNum = Number(targetId);
    if (!idNum) return null;
    const action = { action_type: actionType, target_id: idNum };
    if (actionMeta.param === 'silt' && targetParam !== '') {
      action.target_silt_pct = Math.max(0, Math.min(100, Number(targetParam)));
    }
    if (actionMeta.param === 'condition' && targetParam !== '') {
      action.target_condition_score = Math.max(0, Math.min(100, Number(targetParam)));
    }
    return action;
  };

  const resolveTargetLabel = (a) => {
    const isNode = a.action_type.endsWith('_node');
    const source = isNode ? nodes : edges;
    const found = source.find((x) => x.id === a.target_id);
    return found ? `${found.code} (${labelize(found.status)})` : `#${a.target_id}`;
  };

  const handleAddAction = () => {
    const built = buildSingleAction();
    if (!built) return;
    setPreviewError('');
    setStatusMessage('');
    setStagedActions((prev) => [...prev, built]);
  };

  const handleRemoveAction = (index) => {
    setStagedActions((prev) => prev.filter((_, i) => i !== index));
  };

  const handleRunPreview = async () => {
    const actionsToRun = stagedActions.length > 0 ? stagedActions : [buildSingleAction()].filter(Boolean);
    if (actionsToRun.length === 0) {
      setPreviewError('Select at least one target asset before running a preview.');
      return;
    }
    setPreviewLoading(true);
    setPreviewError('');
    setStatusMessage('');
    setActiveSavedId(null);
    try {
      const res = await previewIntervention(actionsToRun);
      setPreviewResult(res);
      setStatusMessage('Cloned-graph preview completed. Live database was NOT modified.');
    } catch (err) {
      setPreviewError(err.message || 'Intervention preview failed.');
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleSaveScenario = async (e) => {
    e.preventDefault();
    const actionsToSave = stagedActions.length > 0 ? stagedActions : [buildSingleAction()].filter(Boolean);
    if (actionsToSave.length === 0 || !scenarioName.trim()) {
      setPreviewError('Enter a scenario name and at least one action.');
      return;
    }
    setSaving(true);
    setPreviewError('');
    setStatusMessage('');
    try {
      const saved = await saveInterventionPreview({
        name: scenarioName.trim(),
        description: scenarioDesc.trim() || null,
        actions: actionsToSave,
      });
      setScenarioName('');
      setScenarioDesc('');
      setPreviewResult(saved);
      setActiveSavedId(saved.id);
      setStatusMessage(`Saved preview scenario ${saved.code} (preview only — live network unchanged).`);
      const listRes = await getInterventions({ page_size: 50 });
      setSavedList(listRes.items || []);
    } catch (err) {
      setPreviewError(err.message || 'Could not save preview scenario.');
    } finally {
      setSaving(false);
    }
  };

  const handleLoadSaved = async (id) => {
    setPreviewLoading(true);
    setPreviewError('');
    setStatusMessage('');
    try {
      const detail = await getInterventionDetail(id);
      setPreviewResult(detail);
      setActiveSavedId(id);
      setStagedActions(detail.actions || []);
    } catch (err) {
      setPreviewError(err.message || 'Could not load saved preview.');
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleDeleteSaved = async (e, id) => {
    e.stopPropagation();
    try {
      await deleteIntervention(id);
      setSavedList((prev) => prev.filter((item) => item.id !== id));
      if (activeSavedId === id) {
        setActiveSavedId(null);
        setPreviewResult(null);
      }
      setStatusMessage('Saved preview deleted.');
    } catch (err) {
      setPreviewError(err.message || 'Failed to delete saved preview.');
    }
  };

  if (loading) {
    return <LoadingState message="Loading network assets and saved intervention previews..." />;
  }

  if (error) {
    return <ErrorState title="Interventions Error" message={error} onRetry={loadWorkspace} />;
  }

  const comparisonChartData = previewResult?.baseline && previewResult?.proposed
    ? [
        {
          metric: 'Avg Node',
          Baseline: previewResult.baseline.avg_node_risk,
          Proposed: previewResult.proposed.avg_node_risk,
        },
        {
          metric: 'Avg Edge',
          Baseline: previewResult.baseline.avg_edge_risk,
          Proposed: previewResult.proposed.avg_edge_risk,
        },
        {
          metric: 'Peak Risk',
          Baseline: previewResult.baseline.max_risk_score,
          Proposed: previewResult.proposed.max_risk_score,
        },
        {
          metric: 'Isolated (Op)',
          Baseline: previewResult.baseline.disconnected_nodes_operational,
          Proposed: previewResult.proposed.disconnected_nodes_operational,
        },
      ]
    : [];

  const tierCountData = previewResult?.baseline && previewResult?.proposed
    ? [
        {
          metric: 'High/Crit Nodes',
          Baseline: previewResult.baseline.high_risk_nodes,
          Proposed: previewResult.proposed.high_risk_nodes,
        },
        {
          metric: 'High/Crit Edges',
          Baseline: previewResult.baseline.high_risk_edges,
          Proposed: previewResult.proposed.high_risk_edges,
        },
        {
          metric: 'Struct. Isolated',
          Baseline: previewResult.baseline.disconnected_nodes_structural,
          Proposed: previewResult.proposed.disconnected_nodes_structural,
        },
      ]
    : [];

  const inputClass =
    'w-full rounded-md border border-command-border bg-command-bg px-3 py-2 text-xs text-slate-100 placeholder-slate-500 outline-none focus:border-sky-500';

  return (
    <div className="mx-auto max-w-[1440px] space-y-5">
      <SyntheticDataNotice />

      {/* Explicit Simulation Notice */}
      <div className="flex items-start gap-2.5 rounded-lg border border-sky-500/30 bg-sky-500/10 px-4 py-2.5 text-xs text-sky-200">
        <FlaskConical className="mt-0.5 h-4 w-4 shrink-0 text-sky-400" />
        <p>
          <span className="font-semibold text-sky-300">
            Simulated Network Intervention (Preview Only — Not a Hydraulic Simulation):
          </span>{' '}
          Actions are evaluated on an in-memory copy of the drainage graph via{' '}
          <span className="font-mono text-[11px]">/api/v1/interventions/preview</span>. Live
          SQLite asset states are never modified by this workspace.
        </p>
      </div>

      {statusMessage && (
        <div className="flex items-center gap-2 rounded-md border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2 text-xs text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{statusMessage}</span>
        </div>
      )}
      {previewError && (
        <div className="flex items-center gap-2 rounded-md border border-red-500/40 bg-red-500/10 px-3.5 py-2 text-xs text-red-300">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{previewError}</span>
        </div>
      )}

      <div className="grid gap-5 xl:grid-cols-12">
        {/* Left: Scenario Builder & Saved Previews */}
        <div className="space-y-5 xl:col-span-5">
          <SectionCard
            title="Configure Intervention Scenario"
            subtitle="Choose one or more supported asset actions to evaluate on a copied graph"
          >
            <div className="space-y-3.5 text-xs">
              <div>
                <label className="mb-1 block font-medium text-slate-300">Action Type</label>
                <select
                  aria-label="Intervention action type"
                  value={actionType}
                  onChange={(e) => handleActionTypeChange(e.target.value)}
                  className={inputClass}
                >
                  {INTERVENTION_ACTION_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block font-medium text-slate-300">
                  Target {actionMeta.targetType === 'node' ? 'Node' : 'Edge'} (sorted highest risk first)
                </label>
                <select
                  aria-label="Intervention target asset"
                  value={targetId}
                  onChange={(e) => setTargetId(e.target.value)}
                  className={inputClass}
                >
                  {eligibleTargets.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.code} — {labelize(item.status)} · Risk {Number(item.risk_score ?? 0).toFixed(1)}
                      {item.silt_level_pct !== undefined ? ` · Silt ${item.silt_level_pct}%` : ''}
                    </option>
                  ))}
                </select>
              </div>

              {actionMeta.param === 'silt' && (
                <div>
                  <label className="mb-1 flex items-center justify-between font-medium text-slate-300">
                    <span>Target Silt Level (%)</span>
                    <span className="font-mono text-sky-300">{targetParam}%</span>
                  </label>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={targetParam}
                    onChange={(e) => setTargetParam(e.target.value)}
                    className="w-full accent-sky-400"
                  />
                </div>
              )}

              {actionMeta.param === 'condition' && (
                <div>
                  <label className="mb-1 flex items-center justify-between font-medium text-slate-300">
                    <span>Target Condition Score (0–100)</span>
                    <span className="font-mono text-sky-300">{targetParam}</span>
                  </label>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={targetParam}
                    onChange={(e) => setTargetParam(e.target.value)}
                    className="w-full accent-sky-400"
                  />
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleAddAction}
                  className="inline-flex items-center gap-1.5 rounded-md border border-command-border bg-command-panel px-3 py-2 font-medium text-slate-200 hover:bg-command-hover"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add to Scenario
                </button>
                <button
                  type="button"
                  onClick={handleRunPreview}
                  disabled={previewLoading}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md bg-sky-500 px-4 py-2 font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
                >
                  {previewLoading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Play className="h-3.5 w-3.5" />
                  )}
                  Run Preview
                </button>
              </div>

              {/* Staged actions list */}
              <div className="rounded-md border border-command-border bg-command-panel p-3">
                <div className="mb-2 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-command-muted">
                  <span>Staged Actions ({stagedActions.length})</span>
                  {stagedActions.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setStagedActions([])}
                      className="text-[11px] font-normal normal-case text-slate-400 hover:text-white"
                    >
                      Clear all
                    </button>
                  )}
                </div>
                {stagedActions.length === 0 ? (
                  <p className="text-[11px] text-command-muted">
                    No actions queued yet. Clicking <strong className="text-slate-300">Run Preview</strong> evaluates the currently selected action above.
                  </p>
                ) : (
                  <ul className="space-y-1.5">
                    {stagedActions.map((act, idx) => (
                      <li
                        key={`${act.action_type}-${act.target_id}-${idx}`}
                        className="flex items-center justify-between gap-2 rounded border border-command-border bg-command-bg px-2.5 py-1.5"
                      >
                        <div className="min-w-0">
                          <span className="font-medium text-white">{labelize(act.action_type)}</span>
                          <span className="ml-1.5 font-mono text-[11px] text-sky-300">
                            {resolveTargetLabel(act)}
                          </span>
                          {act.target_silt_pct !== undefined && (
                            <span className="ml-1.5 font-mono text-[10px] text-command-muted">
                              silt → {act.target_silt_pct}%
                            </span>
                          )}
                          {act.target_condition_score !== undefined && (
                            <span className="ml-1.5 font-mono text-[10px] text-command-muted">
                              cond → {act.target_condition_score}
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveAction(idx)}
                          aria-label="Remove staged action"
                          className="text-command-muted hover:text-red-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Save preview form */}
              <form
                onSubmit={handleSaveScenario}
                className="space-y-2.5 border-t border-command-border pt-3.5"
              >
                <div className="text-[11px] font-semibold uppercase tracking-wider text-command-muted">
                  Save Preview Scenario
                </div>
                <input
                  type="text"
                  value={scenarioName}
                  onChange={(e) => setScenarioName(e.target.value)}
                  placeholder="Scenario name (e.g., Clear DR-C11 Trunk)"
                  className={inputClass}
                />
                <input
                  type="text"
                  value={scenarioDesc}
                  onChange={(e) => setScenarioDesc(e.target.value)}
                  placeholder="Optional description"
                  className={inputClass}
                />
                <button
                  type="submit"
                  disabled={saving || !scenarioName.trim()}
                  className="inline-flex items-center gap-1.5 rounded-md border border-teal-500/40 bg-teal-500/15 px-3.5 py-2 font-medium text-teal-200 hover:bg-teal-500/25 disabled:opacity-40"
                >
                  {saving ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <BookmarkPlus className="h-3.5 w-3.5" />
                  )}
                  Save Preview
                </button>
              </form>
            </div>
          </SectionCard>

          {/* Saved Preview Scenarios */}
          <SectionCard
            title={`Saved Previews (${savedList.length})`}
            subtitle="All scenarios remain preview-only"
            action={
              <button
                type="button"
                onClick={loadWorkspace}
                aria-label="Refresh saved previews"
                className="rounded border border-command-border bg-command-panel p-1.5 text-slate-300 hover:bg-command-hover"
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </button>
            }
          >
            {savedList.length === 0 ? (
              <EmptyState title="No saved previews yet" />
            ) : (
              <div className="space-y-2 text-xs">
                {savedList.map((item) => (
                  <div
                    key={item.id}
                    onClick={() => handleLoadSaved(item.id)}
                    className={`cursor-pointer rounded-md border p-3 transition-colors ${
                      activeSavedId === item.id
                        ? 'border-sky-500/50 bg-sky-500/10'
                        : 'border-command-border bg-command-panel hover:bg-command-hover'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-semibold text-sky-400">{item.code}</span>
                          <StatusPill status={item.status} />
                        </div>
                        <div className="mt-1 font-medium text-white">{item.name}</div>
                        <div className="mt-0.5 text-[11px] text-command-muted">
                          {item.actions?.length || 0} action(s) · {formatDateTime(item.created_at)}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => handleDeleteSaved(e, item.id)}
                        aria-label={`Delete preview ${item.code}`}
                        className="rounded p-1 text-command-muted hover:text-red-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </SectionCard>
        </div>

        {/* Right: Before / After Comparison Output */}
        <div className="space-y-5 xl:col-span-7">
          {previewLoading ? (
            <LoadingState message="Evaluating cloned-graph risk delta..." />
          ) : !previewResult ? (
            <SectionCard title="Before / After Comparison">
              <EmptyState
                title="No preview run yet"
                message="Select a blocked or high-risk edge on the left and click Run Preview, or click an existing saved scenario."
              />
            </SectionCard>
          ) : (
            <>
              <SectionCard
                title={
                  previewResult.name
                    ? `Comparison: ${previewResult.code} — ${previewResult.name}`
                    : 'Before / After Preview Results'
                }
                subtitle="Deterministic comparison against current live baseline (no DB mutation)"
                action={
                  <span className="rounded border border-sky-500/35 bg-sky-500/10 px-2 py-0.5 font-mono text-[10px] uppercase text-sky-300">
                    Preview Only
                  </span>
                }
              >
                <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                  <DeltaKpi
                    label="Avg Node Risk"
                    before={previewResult.baseline.avg_node_risk.toFixed(1)}
                    after={previewResult.proposed.avg_node_risk.toFixed(1)}
                    delta={previewResult.delta.avg_node_risk_delta}
                  />
                  <DeltaKpi
                    label="Avg Edge Risk"
                    before={previewResult.baseline.avg_edge_risk.toFixed(1)}
                    after={previewResult.proposed.avg_edge_risk.toFixed(1)}
                    delta={previewResult.delta.avg_edge_risk_delta}
                  />
                  <DeltaKpi
                    label="Peak Risk Score"
                    before={previewResult.baseline.max_risk_score.toFixed(1)}
                    after={previewResult.proposed.max_risk_score.toFixed(1)}
                    delta={previewResult.delta.max_risk_score_delta}
                  />
                  <DeltaKpi
                    label="Disconnected (Op)"
                    before={previewResult.baseline.disconnected_nodes_operational}
                    after={previewResult.proposed.disconnected_nodes_operational}
                    delta={
                      previewResult.proposed.disconnected_nodes_operational -
                      previewResult.baseline.disconnected_nodes_operational
                    }
                  />
                </div>

                {previewResult.delta.reconnected_nodes > 0 && (
                  <div className="mt-3 rounded-md border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
                    Reconnected <strong>{previewResult.delta.reconnected_nodes}</strong> previously
                    isolated upstream node(s) back to an outfall path.
                  </div>
                )}

                <div className="mt-4 grid gap-4 lg:grid-cols-1">
                  <div className="h-[225px] rounded-md border border-command-border bg-command-panel p-2.5">
                    <div className="mb-1 text-[11px] font-medium text-slate-300">
                      Risk & Connectivity (Before vs After)
                    </div>
                    <ResponsiveContainer width="100%" height="90%">
                      <BarChart data={comparisonChartData} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                        <XAxis
                          dataKey="metric"
                          interval={0}
                          tick={{ fill: '#cbd5e1', fontSize: 11 }}
                          axisLine={{ stroke: '#1f2b44' }}
                          tickLine={false}
                        />
                        <YAxis
                          tick={{ fill: '#94a3b8', fontSize: 11 }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: '#0d1422',
                            border: '1px solid #1f2b44',
                            borderRadius: '6px',
                            fontSize: '11px',
                            color: '#e2e8f0',
                          }}
                        />
                        <Legend wrapperStyle={{ fontSize: '11px' }} />
                        <Bar dataKey="Baseline" fill="#64748b" radius={[3, 3, 0, 0]} maxBarSize={36} />
                        <Bar dataKey="Proposed" fill="#14b8a6" radius={[3, 3, 0, 0]} maxBarSize={36} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>

                  <div className="h-[215px] rounded-md border border-command-border bg-command-panel p-2.5">
                    <div className="mb-1 text-[11px] font-medium text-slate-300">
                      High/Critical Counts & Structural Isolation
                    </div>
                    <ResponsiveContainer width="100%" height="90%">
                      <BarChart data={tierCountData} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                        <XAxis
                          dataKey="metric"
                          interval={0}
                          tick={{ fill: '#cbd5e1', fontSize: 11 }}
                          axisLine={{ stroke: '#1f2b44' }}
                          tickLine={false}
                        />
                        <YAxis
                          allowDecimals={false}
                          tick={{ fill: '#94a3b8', fontSize: 11 }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: '#0d1422',
                            border: '1px solid #1f2b44',
                            borderRadius: '6px',
                            fontSize: '11px',
                            color: '#e2e8f0',
                          }}
                        />
                        <Legend wrapperStyle={{ fontSize: '11px' }} />
                        <Bar dataKey="Baseline" fill="#f97316" radius={[3, 3, 0, 0]} maxBarSize={36} />
                        <Bar dataKey="Proposed" fill="#38bdf8" radius={[3, 3, 0, 0]} maxBarSize={36} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </SectionCard>

              <SectionCard
                title={`Affected Assets (${previewResult.affected_assets?.length || 0})`}
                subtitle="Assets whose risk score or outfall reachability changes under the proposed scenario"
              >
                {!previewResult.affected_assets?.length ? (
                  <EmptyState
                    title="No asset risk changes"
                    message="The selected action did not change any risk scores or reachability."
                  />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-command-border text-[11px] uppercase tracking-wider text-command-muted">
                          <th className="whitespace-nowrap pb-2 pr-3 font-medium">Asset</th>
                          <th className="whitespace-nowrap pb-2 pr-3 font-medium">Type</th>
                          <th className="whitespace-nowrap pb-2 pr-3 font-medium">Before</th>
                          <th className="whitespace-nowrap pb-2 pr-3 font-medium">After</th>
                          <th className="whitespace-nowrap pb-2 pr-3 font-medium text-right">
                            Delta
                          </th>
                          <th className="whitespace-nowrap pb-2 pr-3 font-medium">Connectivity</th>
                          <th className="whitespace-nowrap pb-2 font-medium text-right">Map</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-command-border/60">
                        {previewResult.affected_assets.map((asset) => (
                          <tr
                            key={`${asset.entity_type}-${asset.entity_id}`}
                            className="hover:bg-command-hover/50"
                          >
                            <td className="whitespace-nowrap py-2.5 pr-3 font-mono font-medium text-white">
                              {asset.code}
                            </td>
                            <td className="whitespace-nowrap py-2.5 pr-3 text-command-muted">
                              {labelize(asset.entity_type)}
                            </td>
                            <td className="whitespace-nowrap py-2.5 pr-3">
                              <RiskBadge level={asset.before_level} score={asset.before_score} />
                            </td>
                            <td className="whitespace-nowrap py-2.5 pr-3">
                              <RiskBadge level={asset.after_level} score={asset.after_score} />
                            </td>
                            <td
                              className={`whitespace-nowrap py-2.5 pr-3 text-right font-mono font-medium ${
                                asset.delta < 0
                                  ? 'text-emerald-400'
                                  : asset.delta > 0
                                    ? 'text-red-400'
                                    : 'text-slate-400'
                              }`}
                            >
                              {formatDelta(asset.delta, 1)}
                            </td>
                            <td className="whitespace-nowrap py-2.5 pr-3">
                              {asset.reconnected ? (
                                <span className="rounded border border-emerald-500/40 bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300">
                                  Reconnected
                                </span>
                              ) : (
                                <span className="text-slate-500">Unchanged</span>
                              )}
                            </td>
                            <td className="whitespace-nowrap py-2.5 text-right">
                              <Link
                                to={`/map?focusType=${asset.entity_type}&focusId=${asset.entity_id}`}
                                className="inline-flex items-center rounded border border-command-border bg-command-panel px-2 py-0.5 text-[11px] text-sky-300 hover:bg-command-hover"
                              >
                                Locate
                              </Link>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </SectionCard>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
