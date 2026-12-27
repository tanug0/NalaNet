import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  CircleMarker,
  MapContainer,
  Polyline,
  TileLayer,
  Tooltip as LeafletTooltip,
  useMap,
} from 'react-leaflet';
import L from 'leaflet';
import {
  AlertOctagon,
  Compass,
  GitFork,
  Layers,
  MapPin,
  RefreshCw,
  X,
} from 'lucide-react';
import {
  getEdgeDetail,
  getIncidents,
  getNetworkGeoJSON,
  getNodeDetail,
} from '../../api/client.js';
import { useZone } from '../../context/ZoneContext.jsx';
import {
  ErrorState,
  LoadingState,
  RiskBadge,
  StatusPill,
} from '../../components/UiPrimitives.jsx';
import { formatDateTime, getRiskColor, labelize, RISK_COLORS } from '../../utils/constants.js';

function FitBoundsController({ bounds, trigger }) {
  const map = useMap();
  useEffect(() => {
    if (bounds && bounds.isValid()) {
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 16 });
    }
  }, [map, bounds, trigger]);
  return null;
}

export default function NetworkMapPage() {
  const { selectedZoneId } = useZone();
  const [searchParams] = useSearchParams();
  const [geojson, setGeojson] = useState(null);
  const [incidents, setIncidents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [fitTrigger, setFitTrigger] = useState(0);

  const [layers, setLayers] = useState({
    edges: true,
    nodes: true,
    incidents: true,
    blockedOnly: false,
  });

  const [selection, setSelection] = useState(null); // { type: 'node'|'edge'|'incident', id, data }
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');

  const loadMapData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [geoRes, incRes] = await Promise.all([
        getNetworkGeoJSON(selectedZoneId || undefined),
        getIncidents({ zone_id: selectedZoneId || undefined, page_size: 200 }),
      ]);
      setGeojson(geoRes);
      setIncidents(incRes.items || []);
      setFitTrigger((t) => t + 1);
    } catch (err) {
      setError(err.message || 'Unable to load drainage network GeoJSON.');
    } finally {
      setLoading(false);
    }
  }, [selectedZoneId]);

  useEffect(() => {
    loadMapData();
    setSelection(null);
  }, [loadMapData]);

  const { nodeFeatures, edgeFeatures, bounds } = useMemo(() => {
    const features = geojson?.features || [];
    const nFeats = features.filter((f) => f.geometry?.type === 'Point');
    const eFeats = features.filter((f) => f.geometry?.type === 'LineString');

    const coords = [];
    nFeats.forEach((f) => {
      const [lng, lat] = f.geometry.coordinates;
      coords.push([lat, lng]);
    });
    const mapBounds = coords.length > 0 ? L.latLngBounds(coords) : null;
    return { nodeFeatures: nFeats, edgeFeatures: eFeats, bounds: mapBounds };
  }, [geojson]);

  const visibleEdges = useMemo(
    () =>
      layers.blockedOnly
        ? edgeFeatures.filter((f) => f.properties.status === 'blocked' || f.properties.risk_level === 'critical')
        : edgeFeatures,
    [edgeFeatures, layers.blockedOnly]
  );

  const visibleNodes = useMemo(
    () =>
      layers.blockedOnly
        ? nodeFeatures.filter(
            (f) =>
              f.properties.status === 'blocked' ||
              f.properties.status === 'offline' ||
              !f.properties.can_reach_outfall_operational ||
              f.properties.node_type === 'outfall'
          )
        : nodeFeatures,
    [nodeFeatures, layers.blockedOnly]
  );

  const handleSelectNode = async (nodeId) => {
    setSelection({ type: 'node', id: nodeId, data: null });
    setDetailLoading(true);
    setDetailError('');
    try {
      const detail = await getNodeDetail(nodeId);
      setSelection({ type: 'node', id: nodeId, data: detail });
    } catch (err) {
      setDetailError(err.message || 'Failed to load node details.');
    } finally {
      setDetailLoading(false);
    }
  };

  const handleSelectEdge = async (edgeId) => {
    setSelection({ type: 'edge', id: edgeId, data: null });
    setDetailLoading(true);
    setDetailError('');
    try {
      const detail = await getEdgeDetail(edgeId);
      setSelection({ type: 'edge', id: edgeId, data: detail });
    } catch (err) {
      setDetailError(err.message || 'Failed to load edge details.');
    } finally {
      setDetailLoading(false);
    }
  };

  const handleSelectIncident = (inc) => {
    setDetailError('');
    setDetailLoading(false);
    setSelection({ type: 'incident', id: inc.id, data: inc });
  };

  useEffect(() => {
    const focusType = searchParams.get('focusType');
    const focusId = Number(searchParams.get('focusId'));
    if (!focusType || !focusId || loading) return;
    if (focusType === 'node') {
      handleSelectNode(focusId);
    } else if (focusType === 'edge') {
      handleSelectEdge(focusId);
    }
  }, [searchParams, loading]); // eslint-disable-line react-hooks/exhaustive-deps

  if (loading) {
    return <LoadingState message="Loading GeoJSON drainage network from /api/v1/network/geojson..." />;
  }

  if (error) {
    return <ErrorState title="Map Data Error" message={error} onRetry={loadMapData} />;
  }

  const defaultCenter = bounds ? bounds.getCenter() : [18.5204, 73.8567];

  return (
    <div className="mx-auto flex h-[calc(100vh-118px)] min-h-[540px] max-w-[1480px] flex-col gap-3">
      {/* Map Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-lg border border-command-border bg-command-surface px-3.5 py-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 font-medium text-slate-300">
            <Layers className="h-3.5 w-3.5 text-sky-400" />
            Layers:
          </span>
          {[
            { key: 'edges', label: `Pipes (${visibleEdges.length})`, icon: GitFork },
            { key: 'nodes', label: `Nodes (${visibleNodes.length})`, icon: MapPin },
            { key: 'incidents', label: `Incidents (${incidents.length})`, icon: AlertOctagon },
            { key: 'blockedOnly', label: 'Blocked / Isolated Only' },
          ].map(({ key, label }) => (
            <button
              key={key}
              type="button"
              onClick={() => setLayers((prev) => ({ ...prev, [key]: !prev[key] }))}
              className={`rounded-md border px-2.5 py-1 text-xs transition-colors ${
                layers[key]
                  ? 'border-sky-500/40 bg-sky-500/15 font-medium text-sky-300'
                  : 'border-command-border bg-command-panel text-command-muted hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setFitTrigger((t) => t + 1)}
            className="inline-flex items-center gap-1.5 rounded-md border border-command-border bg-command-panel px-2.5 py-1 text-slate-200 hover:bg-command-hover"
          >
            <Compass className="h-3.5 w-3.5" />
            Fit Network
          </button>
          <button
            type="button"
            onClick={loadMapData}
            className="inline-flex items-center gap-1.5 rounded-md border border-command-border bg-command-panel px-2.5 py-1 text-slate-200 hover:bg-command-hover"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>
      </div>

      {/* Map + Details Panel */}
      <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-12">
        <div className="relative min-h-[400px] overflow-hidden rounded-lg border border-command-border nalanet-map lg:col-span-8 xl:col-span-9">
          <MapContainer
            center={defaultCenter}
            zoom={15}
            className="h-full w-full"
            scrollWheelZoom
          >
            <TileLayer
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            />
            <FitBoundsController bounds={bounds} trigger={fitTrigger} />

            {/* Drainage Edges (LineStrings) */}
            {layers.edges &&
              visibleEdges.map((feature) => {
                const p = feature.properties;
                const latLngs = feature.geometry.coordinates.map(([lng, lat]) => [lat, lng]);
                const isSelected = selection?.type === 'edge' && selection.id === p.id;
                const isBlocked = p.status === 'blocked';
                const color = getRiskColor(p.risk_level);

                return (
                  <Polyline
                    key={feature.id}
                    positions={latLngs}
                    pathOptions={{
                      color: isSelected ? '#38bdf8' : color,
                      weight: isSelected ? 7 : p.diameter_mm >= 1200 ? 5 : 3.5,
                      opacity: 0.92,
                      dashArray: isBlocked ? '8 6' : undefined,
                    }}
                    eventHandlers={{
                      click: () => handleSelectEdge(p.id),
                    }}
                  >
                    <LeafletTooltip sticky>
                      <div className="text-xs">
                        <strong>{p.code}</strong> ({p.from_node_code} → {p.to_node_code})
                        <br />
                        Risk: {p.risk_score} ({p.risk_level}) · Silt: {p.silt_level_pct}%
                      </div>
                    </LeafletTooltip>
                  </Polyline>
                );
              })}

            {/* Drainage Nodes (Points) */}
            {layers.nodes &&
              visibleNodes.map((feature) => {
                const p = feature.properties;
                const [lng, lat] = feature.geometry.coordinates;
                const isOutfall = p.node_type === 'outfall';
                const isSelected = selection?.type === 'node' && selection.id === p.id;
                const color = isOutfall ? '#14b8a6' : getRiskColor(p.risk_level);

                return (
                  <CircleMarker
                    key={feature.id}
                    center={[lat, lng]}
                    radius={isSelected ? 10 : isOutfall ? 9 : p.node_type === 'junction' ? 7 : 5.5}
                    pathOptions={{
                      color: isSelected ? '#ffffff' : isOutfall ? '#5eead4' : '#060a12',
                      weight: isSelected ? 2.5 : isOutfall ? 2 : 1.5,
                      fillColor: color,
                      fillOpacity: 0.95,
                    }}
                    eventHandlers={{
                      click: () => handleSelectNode(p.id),
                    }}
                  >
                    <LeafletTooltip>
                      <div className="text-xs">
                        <strong>{p.code}</strong> — {labelize(p.node_type)}
                        <br />
                        Risk: {p.risk_score} ({p.risk_level}) · {labelize(p.status)}
                      </div>
                    </LeafletTooltip>
                  </CircleMarker>
                );
              })}

            {/* Incident Markers */}
            {layers.incidents &&
              incidents
                .filter((i) => i.status !== 'resolved')
                .map((inc) => (
                  <CircleMarker
                    key={`inc-${inc.id}`}
                    center={[inc.lat, inc.lng]}
                    radius={6}
                    pathOptions={{
                      color: '#fef08a',
                      weight: 1.5,
                      fillColor: '#eab308',
                      fillOpacity: 0.88,
                    }}
                    eventHandlers={{
                      click: () => handleSelectIncident(inc),
                    }}
                  >
                    <LeafletTooltip>
                      <div className="text-xs">
                        <strong>{inc.code}</strong>: {inc.title}
                        <br />
                        {labelize(inc.category)} · {labelize(inc.severity)}
                      </div>
                    </LeafletTooltip>
                  </CircleMarker>
                ))}
          </MapContainer>

          {/* Compact Legend Overlay */}
          <div className="pointer-events-none absolute bottom-3 left-3 z-[400] rounded-md border border-command-border bg-command-bg/90 p-2.5 text-[11px] backdrop-blur-sm">
            <div className="mb-1.5 font-semibold uppercase tracking-wider text-slate-400">
              Map Legend
            </div>
            <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-slate-300">
              {Object.entries(RISK_COLORS).map(([lvl, hex]) => (
                <div key={lvl} className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: hex }} />
                  <span>{labelize(lvl)}</span>
                </div>
              ))}
              <div className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full border border-teal-300 bg-teal-500" />
                <span>Outfall</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full border border-yellow-200 bg-yellow-500" />
                <span>Active Incident</span>
              </div>
              <div className="col-span-2 flex items-center gap-1.5 pt-0.5 text-slate-400">
                <span className="inline-block w-4 border-t-2 border-dashed border-red-500" />
                <span>Blocked conduit</span>
              </div>
            </div>
          </div>
        </div>

        {/* Right Details Inspector Panel */}
        <aside className="flex min-h-[240px] flex-col overflow-hidden rounded-lg border border-command-border bg-command-surface lg:col-span-4 xl:col-span-3">
          <div className="flex items-center justify-between border-b border-command-border px-4 py-3">
            <h2 className="text-sm font-semibold text-white">Asset Inspector</h2>
            {selection && (
              <button
                type="button"
                onClick={() => setSelection(null)}
                aria-label="Close asset inspector"
                className="rounded p-1 text-command-muted hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <div className="flex-1 overflow-y-auto p-4 text-xs">
            {!selection && (
              <div className="space-y-3 text-command-muted">
                <p>Click any node, drainage pipe, or incident marker on the map to inspect live backend metadata and risk factor breakdown.</p>
                <div className="rounded-md border border-command-border bg-command-panel p-3 text-[11px]">
                  <div className="font-semibold text-slate-200">Loaded GeoJSON</div>
                  <div className="mt-1 font-mono">
                    Nodes: {nodeFeatures.length} · Pipes: {edgeFeatures.length}
                  </div>
                  <div className="mt-0.5 font-mono">
                    Source: {geojson?.metadata?.data_source || 'synthetic_demo'}
                  </div>
                </div>
              </div>
            )}

            {selection && detailLoading && <LoadingState message="Loading asset details..." />}
            {selection && detailError && (
              <ErrorState title="Detail Error" message={detailError} />
            )}

            {/* Node Inspector */}
            {selection?.type === 'node' && selection.data && (
              <div className="space-y-4">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-sm font-semibold text-sky-400">
                      {selection.data.node.code}
                    </span>
                    <RiskBadge
                      level={selection.data.risk?.level}
                      score={selection.data.risk?.score}
                    />
                  </div>
                  <div className="mt-1 text-xs font-medium text-white">
                    {selection.data.node.name}
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    <StatusPill status={selection.data.node.status} />
                    <span className="rounded border border-command-border bg-command-panel px-2 py-0.5 text-[11px] text-slate-300">
                      {labelize(selection.data.node.node_type)}
                    </span>
                  </div>
                </div>

                <dl className="grid grid-cols-2 gap-2 rounded-md border border-command-border bg-command-panel p-2.5 font-mono text-[11px]">
                  <div>
                    <dt className="text-command-muted">Condition</dt>
                    <dd className="text-white">{selection.data.node.condition_score}/100</dd>
                  </div>
                  <div>
                    <dt className="text-command-muted">Invert / Elev</dt>
                    <dd className="text-white">
                      {selection.data.node.invert_level_m} / {selection.data.node.elevation_m} m
                    </dd>
                  </div>
                  <div>
                    <dt className="text-command-muted">Upstream Nodes</dt>
                    <dd className="text-white">{selection.data.upstream_node_codes.length}</dd>
                  </div>
                  <div>
                    <dt className="text-command-muted">Outfall Path</dt>
                    <dd
                      className={
                        selection.data.risk?.can_reach_outfall_operational
                          ? 'text-emerald-400'
                          : 'text-red-400'
                      }
                    >
                      {selection.data.risk?.can_reach_outfall_operational ? 'Reachable' : 'Isolated'}
                    </dd>
                  </div>
                </dl>

                {selection.data.risk?.explanation && (
                  <div>
                    <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-command-muted">
                      Risk Breakdown
                    </div>
                    <ul className="space-y-1 text-[11px] text-slate-300">
                      {selection.data.risk.explanation.map((line, idx) => (
                        <li key={idx} className="rounded bg-command-panel px-2.5 py-1.5">
                          {line}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <div>
                  <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-command-muted">
                    Linked Incidents ({selection.data.incidents.length})
                  </div>
                  {selection.data.incidents.length === 0 ? (
                    <p className="text-command-muted">None linked.</p>
                  ) : (
                    <div className="space-y-1.5">
                      {selection.data.incidents.map((inc) => (
                        <div key={inc.id} className="rounded border border-command-border bg-command-panel p-2">
                          <div className="flex items-center justify-between">
                            <span className="font-mono text-sky-400">{inc.code}</span>
                            <StatusPill status={inc.status} />
                          </div>
                          <div className="mt-1 text-slate-200">{inc.title}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Edge Inspector */}
            {selection?.type === 'edge' && selection.data && (
              <div className="space-y-4">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-sm font-semibold text-teal-400">
                      {selection.data.edge.code}
                    </span>
                    <RiskBadge
                      level={selection.data.risk?.level}
                      score={selection.data.risk?.score}
                    />
                  </div>
                  <div className="mt-1 font-mono text-xs text-slate-300">
                    {selection.data.edge.from_node_code} → {selection.data.edge.to_node_code}
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    <StatusPill status={selection.data.edge.status} />
                    <span className="rounded border border-command-border bg-command-panel px-2 py-0.5 text-[11px] text-slate-300">
                      {labelize(selection.data.edge.pipe_type)}
                    </span>
                  </div>
                </div>

                <dl className="grid grid-cols-2 gap-2 rounded-md border border-command-border bg-command-panel p-2.5 font-mono text-[11px]">
                  <div>
                    <dt className="text-command-muted">Diameter</dt>
                    <dd className="text-white">{selection.data.edge.diameter_mm} mm</dd>
                  </div>
                  <div>
                    <dt className="text-command-muted">Length</dt>
                    <dd className="text-white">{selection.data.edge.length_m.toFixed(1)} m</dd>
                  </div>
                  <div>
                    <dt className="text-command-muted">Silt Level</dt>
                    <dd className="text-white">{selection.data.edge.silt_level_pct}%</dd>
                  </div>
                  <div>
                    <dt className="text-command-muted">Condition</dt>
                    <dd className="text-white">{selection.data.edge.condition_score}/100</dd>
                  </div>
                </dl>

                {selection.data.risk?.explanation && (
                  <div>
                    <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-command-muted">
                      Risk Breakdown
                    </div>
                    <ul className="space-y-1 text-[11px] text-slate-300">
                      {selection.data.risk.explanation.map((line, idx) => (
                        <li key={idx} className="rounded bg-command-panel px-2.5 py-1.5">
                          {line}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <div>
                  <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-command-muted">
                    Linked Incidents ({selection.data.incidents.length})
                  </div>
                  {selection.data.incidents.length === 0 ? (
                    <p className="text-command-muted">None linked.</p>
                  ) : (
                    <div className="space-y-1.5">
                      {selection.data.incidents.map((inc) => (
                        <div key={inc.id} className="rounded border border-command-border bg-command-panel p-2">
                          <div className="flex items-center justify-between">
                            <span className="font-mono text-sky-400">{inc.code}</span>
                            <StatusPill status={inc.status} />
                          </div>
                          <div className="mt-1 text-slate-200">{inc.title}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Incident Marker Inspector */}
            {selection?.type === 'incident' && selection.data && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-sm font-semibold text-yellow-400">
                    {selection.data.code}
                  </span>
                  <RiskBadge level={selection.data.severity} />
                </div>
                <div className="text-xs font-medium text-white">{selection.data.title}</div>
                <div className="flex flex-wrap gap-1.5">
                  <StatusPill status={selection.data.status} />
                  <span className="rounded border border-command-border bg-command-panel px-2 py-0.5 text-[11px] text-slate-300">
                    {labelize(selection.data.category)}
                  </span>
                </div>
                <p className="text-slate-300">{selection.data.description || 'No description.'}</p>
                <div className="rounded-md border border-command-border bg-command-panel p-2.5 font-mono text-[11px] text-slate-300">
                  <div>Reported: {formatDateTime(selection.data.reported_at)}</div>
                  <div>
                    Coords: {selection.data.lat.toFixed(4)}, {selection.data.lng.toFixed(4)}
                  </div>
                  {selection.data.linked_node_code && (
                    <div>Node: {selection.data.linked_node_code}</div>
                  )}
                  {selection.data.linked_edge_code && (
                    <div>Pipe: {selection.data.linked_edge_code}</div>
                  )}
                </div>
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
