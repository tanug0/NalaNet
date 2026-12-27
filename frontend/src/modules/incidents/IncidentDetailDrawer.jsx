import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Upload,
  X,
} from 'lucide-react';
import {
  getIncidentDuplicates,
  resolveIncident,
  resolveMediaUrl,
  uploadIncidentEvidence,
} from '../../api/client.js';
import { RiskBadge, StatusPill } from '../../components/UiPrimitives.jsx';
import { formatDateTime, labelize } from '../../utils/constants.js';

export default function IncidentDetailDrawer({ incident, onClose, onUpdated }) {
  const [duplicates, setDuplicates] = useState(null);
  const [dupLoading, setDupLoading] = useState(false);
  const [dupError, setDupError] = useState('');

  const [resolutionNote, setResolutionNote] = useState('');
  const [resolving, setResolving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [actionError, setActionError] = useState('');
  const [actionMessage, setActionMessage] = useState('');

  useEffect(() => {
    if (!incident) return;
    setActionError('');
    setActionMessage('');
    setResolutionNote('');
    setDupLoading(true);
    setDupError('');

    getIncidentDuplicates(incident.id)
      .then((res) => setDuplicates(res))
      .catch((err) => setDupError(err.message || 'Could not load duplicate candidates.'))
      .finally(() => setDupLoading(false));
  }, [incident?.id]);

  if (!incident) return null;

  const handleResolve = async () => {
    setResolving(true);
    setActionError('');
    setActionMessage('');
    try {
      const updated = await resolveIncident(incident.id, resolutionNote);
      setActionMessage('Incident marked resolved.');
      onUpdated(updated);
    } catch (err) {
      setActionError(err.message || 'Failed to resolve incident.');
    } finally {
      setResolving(false);
    }
  };

  const handleEvidenceUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setActionError('');
    setActionMessage('');
    try {
      const updated = await uploadIncidentEvidence(incident.id, file);
      setActionMessage('Evidence photo uploaded.');
      onUpdated(updated);
    } catch (err) {
      setActionError(err.message || 'Photo upload failed.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/60">
      <div className="flex h-full w-full max-w-lg flex-col border-l border-command-border bg-command-surface shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-command-border px-5 py-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-sm font-semibold text-sky-400">{incident.code}</span>
              <StatusPill status={incident.status} />
              <RiskBadge level={incident.severity} />
            </div>
            <h2 className="mt-1.5 text-sm font-semibold text-white">{incident.title}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close incident details"
            className="rounded p-1 text-command-muted hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-5 text-xs">
          {actionError && (
            <div className="rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-red-300">
              {actionError}
            </div>
          )}
          {actionMessage && (
            <div className="flex items-center gap-2 rounded-md border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-emerald-300">
              <CheckCircle2 className="h-4 w-4" />
              <span>{actionMessage}</span>
            </div>
          )}

          {/* Metadata */}
          <dl className="grid grid-cols-2 gap-3 rounded-lg border border-command-border bg-command-panel p-3.5">
            <div>
              <dt className="text-[11px] text-command-muted">Category</dt>
              <dd className="mt-0.5 font-medium text-white">{labelize(incident.category)}</dd>
            </div>
            <div>
              <dt className="text-[11px] text-command-muted">Zone</dt>
              <dd className="mt-0.5 font-mono text-white">{incident.zone_code || '—'}</dd>
            </div>
            <div>
              <dt className="text-[11px] text-command-muted">Coordinates</dt>
              <dd className="mt-0.5 font-mono text-slate-200">
                {incident.lat.toFixed(4)}, {incident.lng.toFixed(4)}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-command-muted">Reported At</dt>
              <dd className="mt-0.5 text-slate-200">{formatDateTime(incident.reported_at)}</dd>
            </div>
            <div>
              <dt className="text-[11px] text-command-muted">Linked Node</dt>
              <dd className="mt-0.5 font-mono text-sky-300">
                {incident.linked_node_code || 'None'}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-command-muted">Linked Pipe</dt>
              <dd className="mt-0.5 font-mono text-teal-300">
                {incident.linked_edge_code || 'None'}
              </dd>
            </div>
            <div className="col-span-2">
              <dt className="text-[11px] text-command-muted">Reported By</dt>
              <dd className="mt-0.5 text-slate-200">{incident.reported_by || '—'}</dd>
            </div>
          </dl>

          {/* Description & Notes */}
          <div className="space-y-2">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-command-muted">
              Description & Evidence Notes
            </h3>
            <p className="rounded-md border border-command-border bg-command-panel p-3 text-slate-300">
              {incident.description || 'No description provided.'}
            </p>
            {incident.evidence_note && (
              <p className="whitespace-pre-line rounded-md border border-command-border bg-command-panel p-3 font-mono text-[11px] text-slate-300">
                {incident.evidence_note}
              </p>
            )}
          </div>

          {/* Photo Evidence Upload / Preview */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-command-muted">
                Photo Evidence
              </h3>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-command-border bg-command-panel px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-command-hover">
                {uploading ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Upload className="h-3 w-3" />
                )}
                {incident.evidence_url ? 'Replace Photo' : 'Upload Photo'}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  disabled={uploading}
                  onChange={handleEvidenceUpload}
                  className="hidden"
                />
              </label>
            </div>
            {incident.evidence_url ? (
              <img
                src={resolveMediaUrl(incident.evidence_url)}
                alt={`Evidence for ${incident.code}`}
                className="max-h-56 w-full rounded-lg border border-command-border object-cover"
              />
            ) : (
              <div className="rounded-md border border-dashed border-command-border bg-command-panel/60 p-4 text-center text-command-muted">
                No photo attached yet. Upload JPG, PNG, or WEBP (max 5 MB).
              </div>
            )}
          </div>

          {/* Duplicate Candidates (Never Auto-Merged) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-command-muted">
                Duplicate Candidates
              </h3>
              <span className="text-[10px] text-amber-400">Suggestions only · No auto-merge</span>
            </div>

            {dupLoading && (
              <div className="flex items-center gap-2 rounded-md bg-command-panel p-3 text-command-muted">
                <Loader2 className="h-3.5 w-3.5 animate-spin" /> Checking location, time & category...
              </div>
            )}
            {dupError && (
              <div className="rounded-md border border-red-500/30 bg-red-500/10 p-3 text-red-300">
                {dupError}
              </div>
            )}
            {!dupLoading && !dupError && duplicates?.candidate_count === 0 && (
              <div className="rounded-md border border-command-border bg-command-panel p-3 text-command-muted">
                No matching duplicate candidates detected.
              </div>
            )}
            {!dupLoading && !dupError && duplicates?.candidate_count > 0 && (
              <div className="space-y-2">
                {duplicates.candidates.map((cand) => (
                  <div
                    key={cand.candidate_id}
                    className="rounded-md border border-amber-500/30 bg-amber-500/5 p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 font-mono font-medium text-amber-200">
                        <AlertTriangle className="h-3.5 w-3.5 text-amber-400" />
                        {cand.candidate_code}
                      </span>
                      <span className="font-mono text-amber-300">Match {cand.score}</span>
                    </div>
                    <p className="mt-1 text-slate-200">{cand.title}</p>
                    <ul className="mt-1.5 space-y-0.5 text-[11px] text-command-muted">
                      {cand.reasons.map((r, i) => (
                        <li key={i}>• {r}</li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Resolve Action */}
          {incident.status !== 'resolved' && (
            <div className="space-y-2 rounded-lg border border-command-border bg-command-panel p-3.5">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                Resolve Incident
              </h3>
              <textarea
                rows={2}
                value={resolutionNote}
                onChange={(e) => setResolutionNote(e.target.value)}
                placeholder="Optional resolution summary..."
                className="w-full rounded-md border border-command-border bg-command-bg px-3 py-2 text-xs text-slate-100 placeholder-slate-500 outline-none focus:border-emerald-500"
              />
              <button
                type="button"
                onClick={handleResolve}
                disabled={resolving}
                className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-3.5 py-2 font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
              >
                {resolving ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <CheckCircle2 className="h-3.5 w-3.5" />
                )}
                Mark as Resolved
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
