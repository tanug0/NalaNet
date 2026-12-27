import { useEffect, useState } from 'react';
import { Loader2, X } from 'lucide-react';
import { createTask, getEdges, getIncidents, getNodes } from '../../api/client.js';
import {
  SEVERITY_OPTIONS,
  TASK_ACTION_OPTIONS,
  labelize,
} from '../../utils/constants.js';

export default function NewTaskModal({ open, onClose, zones, defaultZoneId, onCreated }) {
  const [title, setTitle] = useState('');
  const [actionType, setActionType] = useState('clear_blockage');
  const [priority, setPriority] = useState('high');
  const [assignedTeam, setAssignedTeam] = useState('');
  const [zoneId, setZoneId] = useState('');
  const [incidentId, setIncidentId] = useState('');
  const [nodeId, setNodeId] = useState('');
  const [edgeId, setEdgeId] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [notes, setNotes] = useState('');

  const [nodes, setNodes] = useState([]);
  const [edges, setEdges] = useState([]);
  const [incidents, setIncidents] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setZoneId(defaultZoneId || (zones[0] ? String(zones[0].id) : ''));
    setError('');
    Promise.all([
      getNodes({ page_size: 100 }),
      getEdges({ page_size: 100 }),
      getIncidents({ page_size: 100 }),
    ])
      .then(([nRes, eRes, iRes]) => {
        setNodes(nRes.items || []);
        setEdges(eRes.items || []);
        setIncidents(iRes.items || []);
      })
      .catch(() => {
        // Optional links
      });
  }, [open, defaultZoneId, zones]);

  if (!open) return null;

  const handleIncidentChange = (val) => {
    setIncidentId(val);
    const found = incidents.find((i) => String(i.id) === String(val));
    if (found) {
      setZoneId(String(found.zone_id));
      if (found.linked_node_id) setNodeId(String(found.linked_node_id));
      if (found.linked_edge_id) setEdgeId(String(found.linked_edge_id));
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const payload = {
        title: title.trim(),
        action_type: actionType,
        priority,
        assigned_team: assignedTeam.trim() || null,
        zone_id: zoneId ? Number(zoneId) : null,
        incident_id: incidentId ? Number(incidentId) : null,
        node_id: nodeId ? Number(nodeId) : null,
        edge_id: edgeId ? Number(edgeId) : null,
        due_date: dueDate ? `${dueDate}T18:00:00` : null,
        notes: notes.trim() || null,
      };
      const created = await createTask(payload);
      setTitle('');
      setAssignedTeam('');
      setIncidentId('');
      setNodeId('');
      setEdgeId('');
      setDueDate('');
      setNotes('');
      onCreated(created);
    } catch (err) {
      setError(err.message || 'Failed to create maintenance task.');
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
            <h2 className="text-sm font-semibold text-white">Create Maintenance Task</h2>
            <p className="text-xs text-command-muted">
              Schedule a field work order linked to an incident, junction, or drainage pipe.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close create task modal"
            className="rounded p-1 text-command-muted hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
          {error && (
            <div className="rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-red-300">
              {error}
            </div>
          )}

          <div>
            <label className="mb-1 block font-medium text-slate-300">Task Title *</label>
            <input
              type="text"
              required
              minLength={3}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Desilt trunk pipe DR-C11"
              className={inputClass}
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block font-medium text-slate-300">Action Type *</label>
              <select
                value={actionType}
                onChange={(e) => setActionType(e.target.value)}
                className={`${inputClass} h-[34px]`}
              >
                {TASK_ACTION_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-300">Priority *</label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value)}
                className={`${inputClass} h-[34px]`}
              >
                {SEVERITY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-300">Zone</label>
              <select
                value={zoneId}
                onChange={(e) => setZoneId(e.target.value)}
                className={`${inputClass} h-[34px] truncate`}
              >
                <option value="">Unassigned</option>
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
                Assigned Team (optional — sets status to Assigned)
              </label>
              <input
                type="text"
                maxLength={80}
                value={assignedTeam}
                onChange={(e) => setAssignedTeam(e.target.value)}
                placeholder="e.g., Rapid Response Team 1"
                className={inputClass}
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-300">Due Date</label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className={`${inputClass} font-mono`}
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block font-medium text-slate-300">Related Incident</label>
              <select
                value={incidentId}
                onChange={(e) => handleIncidentChange(e.target.value)}
                className={`${inputClass} h-[34px] truncate`}
              >
                <option value="">None</option>
                {incidents.map((inc) => (
                  <option key={inc.id} value={inc.id}>
                    {inc.code} — {inc.title}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-300">Linked Node</label>
              <select
                value={nodeId}
                onChange={(e) => setNodeId(e.target.value)}
                className={`${inputClass} h-[34px]`}
              >
                <option value="">None</option>
                {nodes.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.code} ({labelize(n.node_type)})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-300">Linked Pipe</label>
              <select
                value={edgeId}
                onChange={(e) => setEdgeId(e.target.value)}
                className={`${inputClass} h-[34px]`}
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

          <div>
            <label className="mb-1 block font-medium text-slate-300">Notes</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Equipment, access instructions, or crew context..."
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
              Create Task
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
