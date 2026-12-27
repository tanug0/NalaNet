import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ChevronLeft,
  ChevronRight,
  Image as ImageIcon,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
} from 'lucide-react';
import { getIncidentDetail, getIncidents } from '../../api/client.js';
import { useZone } from '../../context/ZoneContext.jsx';
import SyntheticDataNotice from '../../components/SyntheticDataNotice.jsx';
import {
  EmptyState,
  ErrorState,
  LoadingState,
  RiskBadge,
  StatusPill,
} from '../../components/UiPrimitives.jsx';
import {
  INCIDENT_CATEGORIES,
  INCIDENT_STATUS_OPTIONS,
  SEVERITY_OPTIONS,
  formatDateTime,
  labelize,
} from '../../utils/constants.js';
import NewIncidentModal from './NewIncidentModal.jsx';
import IncidentDetailDrawer from './IncidentDetailDrawer.jsx';

const PAGE_SIZE = 10;

export default function IncidentsPage() {
  const { zones, selectedZoneId } = useZone();
  const [searchParams] = useSearchParams();

  const [items, setItems] = useState([]);
  const [meta, setMeta] = useState({ total: 0, page: 1, pages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [severity, setSeverity] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);

  const [modalOpen, setModalOpen] = useState(false);
  const [selectedIncident, setSelectedIncident] = useState(null);

  const loadIncidents = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await getIncidents({
        zone_id: selectedZoneId || undefined,
        category: category || undefined,
        severity: severity || undefined,
        status: status || undefined,
        search: search.trim() || undefined,
        page,
        page_size: PAGE_SIZE,
      });
      setItems(res.items || []);
      setMeta({ total: res.total || 0, page: res.page || 1, pages: res.pages || 1 });
    } catch (err) {
      setError(err.message || 'Unable to fetch incidents.');
    } finally {
      setLoading(false);
    }
  }, [selectedZoneId, category, severity, status, search, page]);

  useEffect(() => {
    loadIncidents();
  }, [loadIncidents]);

  useEffect(() => {
    setPage(1);
  }, [selectedZoneId, category, severity, status, search]);

  useEffect(() => {
    const targetId = Number(searchParams.get('incidentId'));
    if (!targetId) return;
    getIncidentDetail(targetId)
      .then((detail) => setSelectedIncident(detail))
      .catch(() => {
        // Ignore invalid deep link id silently
      });
  }, [searchParams]);

  const handleResetFilters = () => {
    setSearch('');
    setCategory('');
    setSeverity('');
    setStatus('');
    setPage(1);
  };

  const handleCreated = (created) => {
    setModalOpen(false);
    setPage(1);
    loadIncidents();
    setSelectedIncident(created);
  };

  const handleUpdated = (updated) => {
    setSelectedIncident(updated);
    setItems((prev) => prev.map((row) => (row.id === updated.id ? updated : row)));
  };

  const selectClass =
    'rounded-md border border-command-border bg-command-panel px-2.5 py-1.5 text-xs text-slate-200 outline-none focus:border-sky-500';

  return (
    <div className="mx-auto max-w-[1440px] space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SyntheticDataNotice />
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-sky-500 px-3.5 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-sky-400"
        >
          <Plus className="h-4 w-4" />
          Report Incident
        </button>
      </div>

      {/* Filters Toolbar */}
      <div className="flex flex-wrap items-center gap-2.5 rounded-lg border border-command-border bg-command-surface p-3">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-command-muted" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search code, title, description..."
            className="w-full rounded-md border border-command-border bg-command-panel py-1.5 pl-8 pr-3 text-xs text-slate-100 placeholder-slate-500 outline-none focus:border-sky-500"
          />
        </div>

        <select value={category} onChange={(e) => setCategory(e.target.value)} className={selectClass}>
          <option value="">All Categories</option>
          {INCIDENT_CATEGORIES.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </select>

        <select value={severity} onChange={(e) => setSeverity(e.target.value)} className={selectClass}>
          <option value="">All Severities</option>
          {SEVERITY_OPTIONS.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>

        <select value={status} onChange={(e) => setStatus(e.target.value)} className={selectClass}>
          <option value="">All Statuses</option>
          {INCIDENT_STATUS_OPTIONS.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={handleResetFilters}
          className="inline-flex items-center gap-1 rounded-md border border-command-border bg-command-panel px-2.5 py-1.5 text-xs text-command-muted hover:text-white"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reset
        </button>

        <button
          type="button"
          onClick={loadIncidents}
          aria-label="Refresh incidents"
          title="Refresh incidents"
          className="inline-flex items-center gap-1 rounded-md border border-command-border bg-command-panel px-2.5 py-1.5 text-xs text-slate-200 hover:bg-command-hover"
        >
          <RefreshCw className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Data Table */}
      {loading ? (
        <LoadingState message="Loading incidents from /api/v1/incidents..." />
      ) : error ? (
        <ErrorState title="Incident API Error" message={error} onRetry={loadIncidents} />
      ) : items.length === 0 ? (
        <EmptyState
          title="No matching incidents"
          message="Adjust your search/filters or report a new synthetic incident."
        />
      ) : (
        <div className="overflow-hidden rounded-lg border border-command-border bg-command-surface">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-command-border bg-command-panel/60 text-[11px] uppercase tracking-wider text-command-muted">
                  <th className="whitespace-nowrap px-3 py-2.5 font-medium">Code</th>
                  <th className="px-3 py-2.5 font-medium">Title</th>
                  <th className="whitespace-nowrap px-3 py-2.5 font-medium">Category</th>
                  <th className="whitespace-nowrap px-3 py-2.5 font-medium">Zone / Asset</th>
                  <th className="whitespace-nowrap px-3 py-2.5 font-medium">Severity</th>
                  <th className="whitespace-nowrap px-3 py-2.5 font-medium">Status</th>
                  <th className="whitespace-nowrap px-3 py-2.5 font-medium">Reported</th>
                  <th className="whitespace-nowrap px-3 py-2.5 font-medium text-right">Evidence</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-command-border/60">
                {items.map((inc) => (
                  <tr
                    key={inc.id}
                    onClick={() => setSelectedIncident(inc)}
                    className="cursor-pointer transition-colors hover:bg-command-hover/60"
                  >
                    <td className="whitespace-nowrap px-3 py-3 font-mono font-medium text-sky-400">
                      {inc.code}
                    </td>
                    <td className="max-w-[240px] px-3 py-3 font-medium text-slate-100">
                      <div className="flex items-center gap-2">
                        <span className="truncate">{inc.title}</span>
                        {inc.is_synthetic && (
                          <span className="shrink-0 rounded border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[9px] uppercase tracking-wide text-amber-300">
                            Synth
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 text-slate-300">
                      {labelize(inc.category)}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 font-mono text-[11px] text-command-muted">
                      <div>{inc.zone_code}</div>
                      {(inc.linked_node_code || inc.linked_edge_code) && (
                        <div className="text-slate-300">
                          {[inc.linked_node_code, inc.linked_edge_code].filter(Boolean).join(' · ')}
                        </div>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3">
                      <RiskBadge level={inc.severity} />
                    </td>
                    <td className="whitespace-nowrap px-3 py-3">
                      <StatusPill status={inc.status} />
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 text-command-muted">
                      {formatDateTime(inc.reported_at)}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 text-right">
                      {inc.evidence_url ? (
                        <span className="inline-flex items-center gap-1 text-emerald-400">
                          <ImageIcon className="h-3.5 w-3.5" /> Attached
                        </span>
                      ) : (
                        <span className="text-slate-500">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Pagination Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-command-border px-4 py-2.5 text-xs text-command-muted">
            <span>
              Showing <strong className="text-slate-200">{items.length}</strong> of{' '}
              <strong className="text-slate-200">{meta.total}</strong> incident(s)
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
                Page {meta.page} / {meta.pages}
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
        </div>
      )}

      <NewIncidentModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        zones={zones}
        defaultZoneId={selectedZoneId}
        onCreated={handleCreated}
      />

      <IncidentDetailDrawer
        incident={selectedIncident}
        onClose={() => setSelectedIncident(null)}
        onUpdated={handleUpdated}
      />
    </div>
  );
}
