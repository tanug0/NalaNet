import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertOctagon,
  CheckCircle2,
  GitFork,
  Loader2,
  MapPin,
  Save,
  Upload,
  X,
} from 'lucide-react';
import {
  completeTaskWithEvidence,
  resolveMediaUrl,
  updateTaskStatus,
} from '../../api/client.js';
import { RiskBadge, StatusPill } from '../../components/UiPrimitives.jsx';
import { TASK_STATUS_OPTIONS, formatDateTime, labelize } from '../../utils/constants.js';

function extractEvidenceUrls(notes) {
  if (!notes) return [];
  const matches = [...notes.matchAll(/\[Completion evidence:\s*([^\]]+)\]/g)];
  return matches.map((m) => m[1].trim());
}

export default function TaskDetailDrawer({ task, onClose, onUpdated }) {
  const [statusVal, setStatusVal] = useState('planned');
  const [assignedTeam, setAssignedTeam] = useState('');
  const [statusNote, setStatusNote] = useState('');
  const [savingStatus, setSavingStatus] = useState(false);

  const [completionNote, setCompletionNote] = useState('');
  const [evidenceFile, setEvidenceFile] = useState(null);
  const [completing, setCompleting] = useState(false);

  const [actionError, setActionError] = useState('');
  const [actionSuccess, setActionSuccess] = useState('');

  useEffect(() => {
    if (!task) return;
    setStatusVal(task.status);
    setAssignedTeam(task.assigned_team || '');
    setStatusNote('');
    setCompletionNote('');
    setEvidenceFile(null);
    setActionError('');
    setActionSuccess('');
  }, [task?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const evidenceUrls = useMemo(() => {
    if (!task) return [];
    const fromNotes = extractEvidenceUrls(task.notes);
    if (task.completion_evidence_url && !fromNotes.includes(task.completion_evidence_url)) {
      fromNotes.push(task.completion_evidence_url);
    }
    return fromNotes;
  }, [task]);

  if (!task) return null;

  const handleStatusSave = async (e) => {
    e.preventDefault();
    setSavingStatus(true);
    setActionError('');
    setActionSuccess('');
    try {
      const updated = await updateTaskStatus(task.id, {
        status: statusVal,
        assigned_team: assignedTeam.trim() || null,
        notes: statusNote.trim() || null,
      });
      setStatusNote('');
      setActionSuccess('Task status and assignment updated.');
      onUpdated(updated);
    } catch (err) {
      setActionError(err.message || 'Failed to update task status.');
    } finally {
      setSavingStatus(false);
    }
  };

  const handleComplete = async (e) => {
    e.preventDefault();
    setCompleting(true);
    setActionError('');
    setActionSuccess('');
    try {
      const updated = await completeTaskWithEvidence(
        task.id,
        completionNote.trim(),
        evidenceFile
      );
      setCompletionNote('');
      setEvidenceFile(null);
      setStatusVal('completed');
      setActionSuccess('Task closed as completed with evidence.');
      onUpdated(updated);
    } catch (err) {
      setActionError(err.message || 'Failed to complete task.');
    } finally {
      setCompleting(false);
    }
  };

  const inputClass =
    'w-full rounded-md border border-command-border bg-command-bg px-3 py-2 text-xs text-slate-100 placeholder-slate-500 outline-none focus:border-sky-500';

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/60">
      <div className="flex h-full w-full max-w-lg flex-col border-l border-command-border bg-command-surface shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-command-border px-5 py-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-sm font-semibold text-sky-400">{task.code}</span>
              <StatusPill status={task.status} />
              <RiskBadge level={task.priority} />
            </div>
            <h2 className="mt-1.5 text-sm font-semibold text-white">{task.title}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close task details"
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
          {actionSuccess && (
            <div className="flex items-center gap-2 rounded-md border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-emerald-300">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{actionSuccess}</span>
            </div>
          )}

          {/* Metadata */}
          <dl className="grid grid-cols-2 gap-3 rounded-lg border border-command-border bg-command-panel p-3.5">
            <div>
              <dt className="text-[11px] text-command-muted">Action Type</dt>
              <dd className="mt-0.5 font-medium text-white">{labelize(task.action_type)}</dd>
            </div>
            <div>
              <dt className="text-[11px] text-command-muted">Zone</dt>
              <dd className="mt-0.5 font-mono text-white">{task.zone_code || '—'}</dd>
            </div>
            <div>
              <dt className="text-[11px] text-command-muted">Assigned Team</dt>
              <dd className="mt-0.5 text-slate-200">{task.assigned_team || 'Unassigned'}</dd>
            </div>
            <div>
              <dt className="text-[11px] text-command-muted">Due Date</dt>
              <dd className="mt-0.5 text-slate-200">{formatDateTime(task.due_date)}</dd>
            </div>
            <div>
              <dt className="text-[11px] text-command-muted">Created</dt>
              <dd className="mt-0.5 text-slate-200">{formatDateTime(task.created_at)}</dd>
            </div>
            <div>
              <dt className="text-[11px] text-command-muted">Completed</dt>
              <dd className="mt-0.5 text-emerald-300">
                {task.completed_at ? formatDateTime(task.completed_at) : '—'}
              </dd>
            </div>
          </dl>

          {/* Linked Records */}
          <div className="space-y-2">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-command-muted">
              Linked Incidents & Assets
            </h3>
            <div className="flex flex-wrap gap-2">
              {task.incident_id && (
                <Link
                  to={`/incidents?incidentId=${task.incident_id}`}
                  className="inline-flex items-center gap-1.5 rounded-md border border-amber-500/35 bg-amber-500/10 px-2.5 py-1.5 font-mono text-[11px] text-amber-200 hover:bg-amber-500/20"
                >
                  <AlertOctagon className="h-3.5 w-3.5" />
                  {task.incident_code || `INC #${task.incident_id}`}
                </Link>
              )}
              {task.node_id && (
                <Link
                  to={`/map?focusType=node&focusId=${task.node_id}`}
                  className="inline-flex items-center gap-1.5 rounded-md border border-sky-500/35 bg-sky-500/10 px-2.5 py-1.5 font-mono text-[11px] text-sky-300 hover:bg-sky-500/20"
                >
                  <MapPin className="h-3.5 w-3.5" />
                  {task.node_code || `Node #${task.node_id}`}
                </Link>
              )}
              {task.edge_id && (
                <Link
                  to={`/map?focusType=edge&focusId=${task.edge_id}`}
                  className="inline-flex items-center gap-1.5 rounded-md border border-teal-500/35 bg-teal-500/10 px-2.5 py-1.5 font-mono text-[11px] text-teal-300 hover:bg-teal-500/20"
                >
                  <GitFork className="h-3.5 w-3.5" />
                  {task.edge_code || `Edge #${task.edge_id}`}
                </Link>
              )}
              {!task.incident_id && !task.node_id && !task.edge_id && (
                <span className="text-command-muted">No linked incident or network asset.</span>
              )}
            </div>
          </div>

          {/* Notes & Evidence Preview */}
          <div className="space-y-2">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-command-muted">
              Work Log / Notes
            </h3>
            <p className="whitespace-pre-line rounded-md border border-command-border bg-command-panel p-3 font-mono text-[11px] text-slate-300">
              {task.notes || 'No notes recorded yet.'}
            </p>
            {evidenceUrls.length > 0 && (
              <div className="space-y-2">
                {evidenceUrls.map((url) => (
                  <img
                    key={url}
                    src={resolveMediaUrl(url)}
                    alt={`Completion evidence for ${task.code}`}
                    className="max-h-56 w-full rounded-lg border border-command-border object-cover"
                  />
                ))}
              </div>
            )}
          </div>

          {/* Assign / Update Status Form */}
          <form
            onSubmit={handleStatusSave}
            className="space-y-3 rounded-lg border border-command-border bg-command-panel p-3.5"
          >
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
              Assign Team & Update Status
            </h3>
            <div className="grid gap-2.5 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] text-command-muted">Status</label>
                <select
                  aria-label="Task status"
                  value={statusVal}
                  onChange={(e) => setStatusVal(e.target.value)}
                  className={inputClass}
                >
                  {TASK_STATUS_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-command-muted">Assigned Team</label>
                <input
                  type="text"
                  maxLength={80}
                  value={assignedTeam}
                  onChange={(e) => setAssignedTeam(e.target.value)}
                  placeholder="Team name"
                  className={inputClass}
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-command-muted">
                Status Update Note (optional)
              </label>
              <input
                type="text"
                value={statusNote}
                onChange={(e) => setStatusNote(e.target.value)}
                placeholder="e.g., Crew dispatched with jetting truck"
                className={inputClass}
              />
            </div>
            <button
              type="submit"
              disabled={savingStatus}
              className="inline-flex items-center gap-1.5 rounded-md border border-sky-500/40 bg-sky-500/15 px-3.5 py-2 font-medium text-sky-200 hover:bg-sky-500/25 disabled:opacity-50"
            >
              {savingStatus ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Save className="h-3.5 w-3.5" />
              )}
              Save Status Update
            </button>
          </form>

          {/* Complete with Evidence Form */}
          {task.status !== 'completed' && (
            <form
              onSubmit={handleComplete}
              className="space-y-3 rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3.5"
            >
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
                Close Task with Completion Evidence
              </h3>
              <textarea
                rows={2}
                value={completionNote}
                onChange={(e) => setCompletionNote(e.target.value)}
                placeholder="Completion verification notes..."
                className={inputClass}
              />
              <label className="flex cursor-pointer items-center gap-2 rounded-md border border-dashed border-emerald-500/35 bg-command-bg px-3 py-2 text-command-muted hover:text-white">
                <Upload className="h-3.5 w-3.5 text-emerald-400" />
                <span className="truncate">
                  {evidenceFile ? evidenceFile.name : 'Attach photo evidence (JPG/PNG/WEBP, max 5 MB)'}
                </span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => setEvidenceFile(e.target.files?.[0] || null)}
                  className="hidden"
                />
              </label>
              <button
                type="submit"
                disabled={completing}
                className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-3.5 py-2 font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
              >
                {completing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <CheckCircle2 className="h-3.5 w-3.5" />
                )}
                Complete Task
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
