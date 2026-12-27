import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  Compass,
  Eye,
  FlaskConical,
  Layers,
  Map as MapIcon,
  RefreshCw,
  RotateCcw,
  Waves,
  X,
} from 'lucide-react';
import {
  getInterventionDetail,
  getInterventions,
  getTwinScene,
} from '../../api/client.js';
import { useZone } from '../../context/ZoneContext.jsx';
import {
  ErrorState,
  LoadingState,
  RiskBadge,
  StatusPill,
} from '../../components/UiPrimitives.jsx';
import { RISK_COLORS, labelize } from '../../utils/constants.js';
import DrainageScene from './DrainageScene.jsx';
import { TwinErrorBoundary, WebGLFallback, detectWebGLSupport } from './WebGLFallback.jsx';

const H_SCALE = 0.04;
const V_SCALE = 0.65;

function computeFitPreset(bounds) {
  if (!bounds) {
    return { position: [42, 34, 48], target: [0, 4, 0], nonce: Date.now() };
  }
  const cx = ((bounds.min_x + bounds.max_x) / 2) * H_SCALE;
  const cy = ((bounds.min_y + bounds.max_y) / 2) * V_SCALE;
  const cz = ((bounds.min_z + bounds.max_z) / 2) * H_SCALE;
  const spanX = Math.max(18, (bounds.max_x - bounds.min_x) * H_SCALE);
  const spanZ = Math.max(18, (bounds.max_z - bounds.min_z) * H_SCALE);
  const dist = Math.max(spanX, spanZ) * 0.95;

  return {
    position: [cx + dist * 0.62, cy + dist * 0.56, cz + dist * 0.66],
    target: [cx, cy, cz],
    nonce: Date.now(),
  };
}

export default function TwinPage() {
  const { selectedZoneId } = useZone();
  const [webglOk] = useState(() => detectWebGLSupport());

  const [sceneData, setSceneData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [savedPreviews, setSavedPreviews] = useState([]);
  const [selectedPreviewId, setSelectedPreviewId] = useState('');
  const [activePreview, setActivePreview] = useState(null);
  const [viewMode, setViewMode] = useState('live'); // 'live' | 'after'

  const [showGround, setShowGround] = useState(true);
  const [showFlow, setShowFlow] = useState(true);
  const [targetPreset, setTargetPreset] = useState(null);

  const [selection, setSelection] = useState(null); // { type: 'node'|'edge', id }
  const [hovered, setHovered] = useState(null);

  const loadScene = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [sceneRes, ivRes] = await Promise.all([
        getTwinScene(selectedZoneId || undefined),
        getInterventions({ page_size: 25 }),
      ]);
      setSceneData(sceneRes);
      const previews = ivRes.items || [];
      setSavedPreviews(previews);
      setTargetPreset(computeFitPreset(sceneRes.bounds));
    } catch (err) {
      setError(err.message || 'Unable to load 3D Digital Twin scene.');
    } finally {
      setLoading(false);
    }
  }, [selectedZoneId]);

  useEffect(() => {
    loadScene();
    setSelection(null);
  }, [loadScene]);

  useEffect(() => {
    if (!selectedPreviewId) {
      setActivePreview(null);
      setViewMode('live');
      return;
    }
    let cancelled = false;
    getInterventionDetail(selectedPreviewId)
      .then((detail) => {
        if (!cancelled) setActivePreview(detail);
      })
      .catch(() => {
        if (!cancelled) {
          setActivePreview(null);
          setViewMode('live');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [selectedPreviewId]);

  const previewMap = useMemo(() => {
    const map = new Map();
    if (!activePreview?.affected_assets) return map;
    activePreview.affected_assets.forEach((asset) => {
      map.set(`${asset.entity_type}:${asset.entity_id}`, asset);
    });
    return map;
  }, [activePreview]);

  const nodeCodeById = useMemo(() => {
    const map = new Map();
    (sceneData?.nodes || []).forEach((n) => map.set(n.id, n.code));
    return map;
  }, [sceneData]);

  const selectedDetail = useMemo(() => {
    if (!selection || !sceneData) return null;
    const list = selection.type === 'node' ? sceneData.nodes : sceneData.edges;
    const item = list.find((entry) => entry.id === selection.id);
    if (!item) return null;
    return {
      type: selection.type,
      item,
      previewChange: previewMap.get(`${selection.type}:${selection.id}`) || null,
    };
  }, [selection, sceneData, previewMap]);

  const applyPreset = (name) => {
    if (!sceneData) return;
    if (name === 'fit') {
      setTargetPreset(computeFitPreset(sceneData.bounds));
      return;
    }
    if (name === 'top') {
      const base = computeFitPreset(sceneData.bounds);
      setTargetPreset({
        position: [base.target[0], 78, base.target[2] + 0.5],
        target: base.target,
        nonce: Date.now(),
      });
      return;
    }
    if (name === 'outfalls') {
      const outfalls = sceneData.nodes.filter((n) => n.node_type === 'outfall');
      if (outfalls.length > 0) {
        const cx = (outfalls.reduce((s, n) => s + n.position.x, 0) / outfalls.length) * H_SCALE;
        const cy = (outfalls.reduce((s, n) => s + n.position.y, 0) / outfalls.length) * V_SCALE;
        const cz = (outfalls.reduce((s, n) => s + n.position.z, 0) / outfalls.length) * H_SCALE;
        setTargetPreset({
          position: [cx + 18, cy + 16, cz + 22],
          target: [cx, cy, cz],
          nonce: Date.now(),
        });
        return;
      }
    }
    if (name === 'blocked') {
      const blockedEdge = sceneData.edges.find((e) => e.status === 'blocked');
      if (blockedEdge) {
        const mx = ((blockedEdge.start.x + blockedEdge.end.x) / 2) * H_SCALE;
        const my = ((blockedEdge.start.y + blockedEdge.end.y) / 2) * V_SCALE;
        const mz = ((blockedEdge.start.z + blockedEdge.end.z) / 2) * H_SCALE;
        setTargetPreset({
          position: [mx + 16, my + 13, mz + 16],
          target: [mx, my, mz],
          nonce: Date.now(),
        });
        setSelection({ type: 'edge', id: blockedEdge.id });
        return;
      }
    }
    setTargetPreset(computeFitPreset(sceneData.bounds));
  };

  if (!webglOk) {
    return (
      <div className="mx-auto max-w-4xl space-y-4">
        <WebGLFallback />
      </div>
    );
  }

  if (loading) {
    return <LoadingState message="Loading 3D drainage scene from /api/v1/twin/scene..." />;
  }

  if (error) {
    return <ErrorState title="Digital Twin API Error" message={error} onRetry={loadScene} />;
  }

  return (
    <div className="mx-auto flex h-[calc(100vh-118px)] min-h-[560px] max-w-[1480px] flex-col gap-3">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-lg border border-command-border bg-command-surface px-3.5 py-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 font-medium text-slate-300">
            <Compass className="h-3.5 w-3.5 text-sky-400" />
            Camera:
          </span>
          <button
            type="button"
            onClick={() => applyPreset('fit')}
            className="rounded-md border border-command-border bg-command-panel px-2.5 py-1 text-slate-200 hover:bg-command-hover"
          >
            Fit Network
          </button>
          <button
            type="button"
            onClick={() => applyPreset('top')}
            className="rounded-md border border-command-border bg-command-panel px-2.5 py-1 text-slate-200 hover:bg-command-hover"
          >
            Top-Down
          </button>
          <button
            type="button"
            onClick={() => applyPreset('blocked')}
            className="rounded-md border border-command-border bg-command-panel px-2.5 py-1 text-slate-200 hover:bg-command-hover"
          >
            Focus Blocked
          </button>
          <button
            type="button"
            onClick={() => applyPreset('outfalls')}
            className="rounded-md border border-command-border bg-command-panel px-2.5 py-1 text-slate-200 hover:bg-command-hover"
          >
            Outfalls
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowGround((g) => !g)}
            className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 ${
              showGround
                ? 'border-sky-500/40 bg-sky-500/15 text-sky-300'
                : 'border-command-border bg-command-panel text-command-muted hover:text-white'
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            Ground Grid
          </button>
          <button
            type="button"
            onClick={() => setShowFlow((f) => !f)}
            className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 ${
              showFlow
                ? 'border-sky-500/40 bg-sky-500/15 text-sky-300'
                : 'border-command-border bg-command-panel text-command-muted hover:text-white'
            }`}
          >
            <Waves className="h-3.5 w-3.5" />
            Flow Hints
          </button>

          {/* Saved Intervention Preview Overlay (read-only) */}
          {savedPreviews.length > 0 && (
            <div className="flex items-center gap-1.5 rounded-md border border-command-border bg-command-panel px-2 py-1">
              <FlaskConical className="h-3.5 w-3.5 text-teal-400" />
              <select
                aria-label="Select saved intervention preview"
                value={selectedPreviewId}
                onChange={(e) => {
                  const val = e.target.value;
                  setSelectedPreviewId(val);
                  setViewMode(val ? 'after' : 'live');
                }}
                className="max-w-[165px] bg-transparent text-xs text-slate-200 outline-none"
              >
                <option value="" className="bg-command-surface">
                  Live Baseline Only
                </option>
                {savedPreviews.map((p) => (
                  <option key={p.id} value={p.id} className="bg-command-surface">
                    {p.code}: {p.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {activePreview && (
            <div className="flex overflow-hidden rounded-md border border-command-border">
              <button
                type="button"
                onClick={() => setViewMode('live')}
                className={`px-2.5 py-1 text-[11px] font-medium ${
                  viewMode === 'live'
                    ? 'bg-slate-600 text-white'
                    : 'bg-command-panel text-command-muted hover:text-white'
                }`}
              >
                Before
              </button>
              <button
                type="button"
                onClick={() => setViewMode('after')}
                className={`px-2.5 py-1 text-[11px] font-medium ${
                  viewMode === 'after'
                    ? 'bg-teal-500 text-slate-950'
                    : 'bg-command-panel text-command-muted hover:text-white'
                }`}
              >
                After Preview
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={loadScene}
            aria-label="Reload 3D scene"
            className="inline-flex items-center gap-1 rounded-md border border-command-border bg-command-panel px-2.5 py-1 text-slate-200 hover:bg-command-hover"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {viewMode === 'after' && activePreview && (
        <div className="flex items-center gap-2 rounded-md border border-teal-500/35 bg-teal-500/10 px-3.5 py-2 text-xs text-teal-200">
          <FlaskConical className="h-4 w-4 shrink-0 text-teal-400" />
          <span>
            <strong>Simulated Network Intervention Preview ({activePreview.code}):</strong>{' '}
            Showing deterministic before/after risk colors and reconnected segments — not a
            hydraulic simulation. Live database is unchanged.
          </span>
        </div>
      )}

      {/* Main 3D Viewport + Inspector */}
      <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-12">
        <div className="relative min-h-[420px] overflow-hidden rounded-lg border border-command-border bg-[#060b14] lg:col-span-8 xl:col-span-9">
          <TwinErrorBoundary>
            <DrainageScene
              sceneData={sceneData}
              selection={selection}
              hovered={hovered}
              onSelect={setSelection}
              onHover={setHovered}
              showGround={showGround}
              showFlow={showFlow}
              viewMode={viewMode}
              previewMap={previewMap}
              targetPreset={targetPreset}
            />
          </TwinErrorBoundary>

          {/* Compact Legend & Illustrative Disclaimer Overlay */}
          <div className="pointer-events-none absolute bottom-3 left-3 z-10 rounded-md border border-command-border bg-[#060a12]/90 p-2.5 text-[11px] backdrop-blur-sm">
            <div className="mb-1.5 font-semibold uppercase tracking-wider text-slate-400">
              3D Legend
            </div>
            <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-slate-300">
              {Object.entries(RISK_COLORS).map(([lvl, hex]) => (
                <div key={lvl} className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: hex }} />
                  <span>{labelize(lvl)}</span>
                </div>
              ))}
              <div className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-teal-500" />
                <span>Outfall</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-2.5 rotate-45 bg-red-500" />
                <span>Blocked Pipe</span>
              </div>
              {viewMode === 'after' && (
                <div className="col-span-2 flex items-center gap-1.5 text-emerald-300">
                  <span className="h-2.5 w-2.5 rounded-full border border-emerald-400" />
                  <span>Reconnected in Preview</span>
                </div>
              )}
            </div>
            <div className="mt-1.5 border-t border-command-border pt-1.5 text-[10px] text-slate-400">
              Synthetic elevations · Flow beads are illustrative only
            </div>
          </div>

          {/* Top-right Controls Hint */}
          <div className="pointer-events-none absolute right-3 top-3 rounded border border-command-border bg-[#060a12]/80 px-2.5 py-1 text-[10px] text-slate-400 backdrop-blur-sm">
            Drag to orbit · Scroll to zoom · Right-drag to pan
          </div>
        </div>

        {/* Right Inspector Panel */}
        <aside className="flex min-h-[260px] flex-col overflow-hidden rounded-lg border border-command-border bg-command-surface lg:col-span-4 xl:col-span-3">
          <div className="flex items-center justify-between border-b border-command-border px-4 py-3">
            <h2 className="text-sm font-semibold text-white">3D Asset Inspector</h2>
            {selection && (
              <button
                type="button"
                onClick={() => setSelection(null)}
                aria-label="Clear 3D selection"
                className="rounded p-1 text-command-muted hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <div className="flex-1 space-y-4 overflow-y-auto p-4 text-xs">
            {!selectedDetail ? (
              <>
                <div className="space-y-2 text-command-muted">
                  <p>
                    Procedural subsurface geometry generated directly from{' '}
                    <span className="font-mono text-[11px] text-slate-300">/api/v1/twin/scene</span>.
                    Click any node, outfall, or pipe in the 3D viewport to inspect details.
                  </p>
                </div>

                <dl className="grid grid-cols-2 gap-2.5 rounded-md border border-command-border bg-command-panel p-3 font-mono text-[11px]">
                  <div>
                    <dt className="text-command-muted">Nodes</dt>
                    <dd className="text-base font-semibold text-white">
                      {sceneData.summary.node_count}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-command-muted">Pipes</dt>
                    <dd className="text-base font-semibold text-white">
                      {sceneData.summary.edge_count}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-command-muted">Outfalls</dt>
                    <dd className="text-base font-semibold text-teal-400">
                      {sceneData.summary.outfall_count}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-command-muted">Blocked Pipes</dt>
                    <dd className="text-base font-semibold text-red-400">
                      {sceneData.summary.blocked_edges}
                    </dd>
                  </div>
                </dl>

                {activePreview && (
                  <div className="rounded-md border border-teal-500/30 bg-teal-500/5 p-3 text-[11px]">
                    <div className="font-semibold text-teal-300">
                      Preview Active: {activePreview.code}
                    </div>
                    <p className="mt-1 text-slate-300">{activePreview.name}</p>
                    <div className="mt-2 grid grid-cols-2 gap-1.5 font-mono">
                      <span className="text-command-muted">Avg Edge Δ:</span>
                      <span className="text-right text-emerald-400">
                        {activePreview.delta?.avg_edge_risk_delta}
                      </span>
                      <span className="text-command-muted">Reconnected:</span>
                      <span className="text-right text-emerald-400">
                        {activePreview.delta?.reconnected_nodes} nodes
                      </span>
                    </div>
                  </div>
                )}

                <div className="space-y-2 border-t border-command-border pt-3">
                  <button
                    type="button"
                    onClick={() => applyPreset('fit')}
                    className="flex w-full items-center justify-center gap-1.5 rounded-md border border-command-border bg-command-panel px-3 py-2 text-slate-200 hover:bg-command-hover"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Reset Camera View
                  </button>
                  <Link
                    to="/map"
                    className="flex w-full items-center justify-center gap-1.5 rounded-md border border-sky-500/35 bg-sky-500/10 px-3 py-2 font-medium text-sky-300 hover:bg-sky-500/20"
                  >
                    <MapIcon className="h-3.5 w-3.5" />
                    Switch to 2D GIS Map
                  </Link>
                </div>
              </>
            ) : (
              <div className="space-y-4">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-sm font-semibold text-sky-400">
                      {selectedDetail.item.code}
                    </span>
                    <RiskBadge
                      level={selectedDetail.item.risk_level}
                      score={selectedDetail.item.risk_score}
                    />
                  </div>
                  <div className="mt-1 font-medium text-white">
                    {selectedDetail.type === 'node'
                      ? selectedDetail.item.name
                      : `${nodeCodeById.get(selectedDetail.item.from_node_id) || '?'} → ${nodeCodeById.get(selectedDetail.item.to_node_id) || '?'}`}
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    <StatusPill status={selectedDetail.item.status} />
                    <span className="rounded border border-command-border bg-command-panel px-2 py-0.5 text-[11px] text-slate-300">
                      {labelize(
                        selectedDetail.type === 'node'
                          ? selectedDetail.item.node_type
                          : selectedDetail.item.pipe_type
                      )}
                    </span>
                  </div>
                </div>

                {selectedDetail.previewChange && (
                  <div className="rounded-md border border-teal-500/35 bg-teal-500/10 p-3 text-[11px]">
                    <div className="font-semibold text-teal-300">
                      Preview Impact ({activePreview?.code})
                    </div>
                    <div className="mt-1.5 flex items-center justify-between font-mono">
                      <span className="text-slate-300">
                        {selectedDetail.previewChange.before_score.toFixed(1)} →{' '}
                        <strong className="text-white">
                          {selectedDetail.previewChange.after_score.toFixed(1)}
                        </strong>
                      </span>
                      <span
                        className={
                          selectedDetail.previewChange.delta < 0
                            ? 'text-emerald-400'
                            : 'text-red-400'
                        }
                      >
                        Δ {selectedDetail.previewChange.delta.toFixed(1)}
                      </span>
                    </div>
                    {selectedDetail.previewChange.reconnected && (
                      <div className="mt-1 text-emerald-300">
                        Reconnected to outfall in preview
                      </div>
                    )}
                  </div>
                )}

                {selectedDetail.type === 'node' ? (
                  <dl className="grid grid-cols-2 gap-2.5 rounded-md border border-command-border bg-command-panel p-3 font-mono text-[11px]">
                    <div>
                      <dt className="text-command-muted">Zone</dt>
                      <dd className="text-white">{selectedDetail.item.zone_code}</dd>
                    </div>
                    <div>
                      <dt className="text-command-muted">Condition</dt>
                      <dd className="text-white">{selectedDetail.item.condition_score}/100</dd>
                    </div>
                    <div>
                      <dt className="text-command-muted">Depth</dt>
                      <dd className="text-white">{selectedDetail.item.depth_m} m</dd>
                    </div>
                    <div>
                      <dt className="text-command-muted">Outfall Path</dt>
                      <dd
                        className={
                          selectedDetail.item.can_reach_outfall_operational
                            ? 'text-emerald-400'
                            : 'text-red-400'
                        }
                      >
                        {selectedDetail.item.can_reach_outfall_operational
                          ? 'Reachable'
                          : 'Isolated'}
                      </dd>
                    </div>
                    <div className="col-span-2">
                      <dt className="text-command-muted">Local Projection (x, y, z)</dt>
                      <dd className="text-slate-300">
                        {selectedDetail.item.position.x} m, {selectedDetail.item.position.y} m,{' '}
                        {selectedDetail.item.position.z} m
                      </dd>
                    </div>
                  </dl>
                ) : (
                  <dl className="grid grid-cols-2 gap-2.5 rounded-md border border-command-border bg-command-panel p-3 font-mono text-[11px]">
                    <div>
                      <dt className="text-command-muted">Diameter</dt>
                      <dd className="text-white">{selectedDetail.item.diameter_mm} mm</dd>
                    </div>
                    <div>
                      <dt className="text-command-muted">Length</dt>
                      <dd className="text-white">{selectedDetail.item.length_m.toFixed(1)} m</dd>
                    </div>
                    <div>
                      <dt className="text-command-muted">Silt Level</dt>
                      <dd className="text-white">{selectedDetail.item.silt_level_pct}%</dd>
                    </div>
                    <div>
                      <dt className="text-command-muted">Condition</dt>
                      <dd className="text-white">{selectedDetail.item.condition_score}/100</dd>
                    </div>
                  </dl>
                )}

                <div className="space-y-2">
                  <Link
                    to={`/map?focusType=${selectedDetail.type}&focusId=${selectedDetail.item.id}`}
                    className="flex w-full items-center justify-center gap-1.5 rounded-md border border-sky-500/40 bg-sky-500/10 px-3 py-2 font-medium text-sky-300 hover:bg-sky-500/20"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    Inspect on 2D Map
                  </Link>
                  <Link
                    to="/risk"
                    className="flex w-full items-center justify-center gap-1.5 rounded-md border border-command-border bg-command-panel px-3 py-2 text-slate-200 hover:bg-command-hover"
                  >
                    <Activity className="h-3.5 w-3.5" />
                    Open Risk Intelligence
                  </Link>
                </div>
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
