import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, Search, Upload, X } from 'lucide-react';
import {
  checkDuplicateCandidates,
  createIncident,
  getEdges,
  getNodes,
  uploadIncidentEvidence,
} from '../../api/client.js';
import {
  INCIDENT_CATEGORIES,
  SEVERITY_OPTIONS,
  labelize,
} from '../../utils/constants.js';

export default function NewIncidentModal({ open, onClose, zones, defaultZoneId, onCreated }) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('waterlogging');
  const [severity, setSeverity] = useState('high');
  const [zoneId, setZoneId] = useState('');
  const [linkedNodeId, setLinkedNodeId] = useState('');
  const [linkedEdgeId, setLinkedEdgeId] = useState('');
  const [lat, setLat] = useState('18.5206');
  const [lng, setLng] = useState('73.8556');
  const [reportedBy, setReportedBy] = useState('');
  const [evidenceNote, setEvidenceNote] = useState('');
  const [evidenceFile, setEvidenceFile] = useState(null);

  const [nodes, setNodes] = useState([]);
  const [edges, setEdges] = useState([]);

  const [dupLoading, setDupLoading] = useState(false);
  const [dupResult, setDupResult] = useState(null);
  const [dupError, setDupError] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');

  useEffect(() => {
    if (!open) return;
    setZoneId(defaultZoneId || (zones[0] ? String(zones[0].id) : ''));
    setDupResult(null);
    setDupError('');
    setSubmitError('');

    Promise.all([getNodes({ page_size: 100 }), getEdges({ page_size: 100 })])
      .then(([nRes, eRes]) => {
        setNodes(nRes.items || []);
        setEdges(eRes.items || []);
      })
      .catch(() => {
        // Optional dropdown enrichment; form still submits with manual coords
      });
  }, [open, defaultZoneId, zones]);

  if (!open) return null;

  const handleNodeSelect = (nodeIdVal) => {
    setLinkedNodeId(nodeIdVal);
    setDupResult(null);
    const chosen = nodes.find((n) => String(n.id) === String(nodeIdVal));
    if (chosen) {
      setLat(String(chosen.lat));
      setLng(String(chosen.lng));
      setZoneId(String(chosen.zone_id));
    }
  };

  const handleCheckDuplicates = async () => {
    const numLat = Number(lat);
    const numLng = Number(lng);
    if (Number.isNaN(numLat) || Number.isNaN(numLng)) {
      setDupError('Enter valid numeric latitude and longitude before checking duplicates.');
      return;
    }
    setDupLoading(true);
    setDupError('');
    try {
      const res = await checkDuplicateCandidates({
        lat: numLat,
        lng: numLng,
        category,
      });
      setDupResult(res);
    } catch (err) {
      setDupError(err.message || 'Duplicate check failed.');
    } finally {
      setDupLoading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setSubmitError('');
    try {
      const created = await createIncident({
        title: title.trim(),
        description: description.trim() || null,
        category,
        severity,
        zone_id: Number(zoneId),
        linked_node_id: linkedNodeId ? Number(linkedNodeId) : null,
        linked_edge_id: linkedEdgeId ? Number(linkedEdgeId) : null,
        lat: Number(lat),
        lng: Number(lng),
        reported_by: reportedBy.trim() || null,
        evidence_note: evidenceNote.trim() || null,
      });

      if (evidenceFile) {
        await uploadIncidentEvidence(created.id, evidenceFile);
      }

      setTitle('');
      setDescription('');
      setEvidenceNote('');
      setReportedBy('');
      setEvidenceFile(null);
      setLinkedNodeId('');
      setLinkedEdgeId('');
      setDupResult(null);
      onCreated(created);
    } catch (err) {
      setSubmitError(err.message || 'Failed to create incident.');
    } finally {
      setSubmitting(false);
    }
  };

  const inputClass =
    'w-full rounded-md border border-command-border bg-command-bg px-3 py-2 text-xs text-slate-100 placeholder-slate-500 outline-none focus:border-sky-500';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-command-border bg-command-surface shadow-2xl">
        <div className="flex items-center justify-between border-b border-command-border px-5 py-3.5">
          <div>
            <h2 className="text-sm font-semibold text-white">Report Drainage Incident</h2>
            <p className="text-xs text-command-muted">
              Check for nearby duplicate candidates before submitting. Records are never auto-merged.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded p-1 text-command-muted hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
          {submitError && (
            <div className="rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-red-300">
              {submitError}
            </div>
          )}

          <div>
            <label className="mb-1 block font-medium text-slate-300">Title *</label>
            <input
              type="text"
              required
              minLength={3}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Waterlogging outside Market Gate"
              className={inputClass}
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block font-medium text-slate-300">Category *</label>
              <select
                value={category}
                onChange={(e) => {
                  setCategory(e.target.value);
                  setDupResult(null);
                }}
                className={inputClass}
              >
                {INCIDENT_CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-300">Severity *</label>
              <select
                value={severity}
                onChange={(e) => setSeverity(e.target.value)}
                className={inputClass}
              >
                {SEVERITY_OPTIONS.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-300">Zone *</label>
              <select
                required
                value={zoneId}
                onChange={(e) => setZoneId(e.target.value)}
                className={`${inputClass} h-[34px] truncate`}
              >
                {zones.map((z) => (
                  <option key={z.id} value={z.id}>
                    {z.code} — {z.name.replace(' (Synthetic)', '')}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-medium text-slate-300">
                Link Node (optional, auto-fills coords)
              </label>
              <select
                value={linkedNodeId}
                onChange={(e) => handleNodeSelect(e.target.value)}
                className={inputClass}
              >
                <option value="">None</option>
                {nodes.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.code} — {labelize(n.node_type)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-300">
                Link Pipe / Edge (optional)
              </label>
              <select
                value={linkedEdgeId}
                onChange={(e) => setLinkedEdgeId(e.target.value)}
                className={inputClass}
              >
                <option value="">None</option>
                {edges.map((ed) => (
                  <option key={ed.id} value={ed.id}>
                    {ed.code} ({ed.from_node_code} → {ed.to_node_code})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block font-medium text-slate-300">Latitude *</label>
              <input
                type="number"
                step="0.0001"
                required
                min={-90}
                max={90}
                value={lat}
                onChange={(e) => {
                  setLat(e.target.value);
                  setDupResult(null);
                }}
                className={`${inputClass} font-mono`}
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-300">Longitude *</label>
              <input
                type="number"
                step="0.0001"
                required
                min={-180}
                max={180}
                value={lng}
                onChange={(e) => {
                  setLng(e.target.value);
                  setDupResult(null);
                }}
                className={`${inputClass} font-mono`}
              />
            </div>
            <div className="flex items-end">
              <button
                type="button"
                onClick={handleCheckDuplicates}
                disabled={dupLoading}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-sky-500/40 bg-sky-500/10 px-3 py-2 text-xs font-medium text-sky-300 hover:bg-sky-500/20 disabled:opacity-50"
              >
                {dupLoading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Search className="h-3.5 w-3.5" />
                )}
                Check Duplicates
              </button>
            </div>
          </div>

          {/* Pre-submit Duplicate Check Output */}
          {dupError && (
            <div className="rounded-md border border-red-500/35 bg-red-500/10 px-3 py-2 text-red-300">
              {dupError}
            </div>
          )}
          {dupResult && (
            <div className="rounded-md border border-command-border bg-command-panel p-3">
              {dupResult.candidate_count === 0 ? (
                <div className="flex items-center gap-2 text-emerald-400">
                  <CheckCircle2 className="h-4 w-4" />
                  <span>No duplicate candidates found within location, time & category rules.</span>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-amber-300">
                    <AlertTriangle className="h-4 w-4" />
                    <span className="font-medium">
                      {dupResult.candidate_count} possible duplicate(s) found — suggestions only, never auto-merged:
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    {dupResult.candidates.map((c) => (
                      <div
                        key={c.candidate_id}
                        className="rounded border border-amber-500/25 bg-amber-500/5 px-2.5 py-2"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-mono font-medium text-white">
                            {c.candidate_code} — {c.title}
                          </span>
                          <span className="font-mono text-amber-300">Score {c.score}</span>
                        </div>
                        <div className="mt-1 text-[11px] text-command-muted">
                          {c.reasons.join(' · ')}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-medium text-slate-300">Reported By</label>
              <input
                type="text"
                value={reportedBy}
                onChange={(e) => setReportedBy(e.target.value)}
                placeholder="Crew / Desk name"
                className={inputClass}
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-300">
                Image Evidence (JPG/PNG/WEBP, max 5 MB)
              </label>
              <label className="flex cursor-pointer items-center gap-2 rounded-md border border-dashed border-command-border bg-command-bg px-3 py-2 text-command-muted hover:border-sky-500/50 hover:text-white">
                <Upload className="h-3.5 w-3.5" />
                <span className="truncate">
                  {evidenceFile ? evidenceFile.name : 'Choose photo file...'}
                </span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => setEvidenceFile(e.target.files?.[0] || null)}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          <div>
            <label className="mb-1 block font-medium text-slate-300">Description</label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Observed blockage, overflow depth, or field context..."
              className={inputClass}
            />
          </div>

          <div>
            <label className="mb-1 block font-medium text-slate-300">Evidence Note</label>
            <input
              type="text"
              value={evidenceNote}
              onChange={(e) => setEvidenceNote(e.target.value)}
              placeholder="Inspection note"
              className={inputClass}
            />
          </div>

          <div className="flex justify-end gap-2 border-t border-command-border pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-command-border bg-command-panel px-4 py-2 font-medium text-slate-300 hover:bg-command-hover"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 rounded-md bg-sky-500 px-4 py-2 font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
            >
              {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Submit Incident
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
