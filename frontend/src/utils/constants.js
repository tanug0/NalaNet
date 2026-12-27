export const RISK_COLORS = {
  critical: '#ef4444',
  high: '#f97316',
  medium: '#f59e0b',
  low: '#10b981',
};

export const RISK_BADGE_CLASSES = {
  critical: 'border-red-500/40 bg-red-500/15 text-red-300',
  high: 'border-orange-500/40 bg-orange-500/15 text-orange-300',
  medium: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
  low: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
};

export const STATUS_BADGE_CLASSES = {
  open: 'border-red-500/35 bg-red-500/10 text-red-300',
  investigating: 'border-amber-500/35 bg-amber-500/10 text-amber-300',
  task_created: 'border-sky-500/35 bg-sky-500/10 text-sky-300',
  linked_duplicate: 'border-slate-500/40 bg-slate-500/15 text-slate-300',
  resolved: 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300',
  operational: 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300',
  clear: 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300',
  degraded: 'border-amber-500/35 bg-amber-500/10 text-amber-300',
  partial_blockage: 'border-amber-500/35 bg-amber-500/10 text-amber-300',
  damaged: 'border-orange-500/35 bg-orange-500/10 text-orange-300',
  blocked: 'border-red-500/40 bg-red-500/15 text-red-300',
  offline: 'border-slate-500/40 bg-slate-500/15 text-slate-300',
  planned: 'border-slate-500/40 bg-slate-500/15 text-slate-300',
  assigned: 'border-sky-500/35 bg-sky-500/10 text-sky-300',
  in_progress: 'border-amber-500/35 bg-amber-500/10 text-amber-300',
  completed: 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300',
  cancelled: 'border-red-500/30 bg-red-500/10 text-red-300',
  preview: 'border-sky-500/35 bg-sky-500/10 text-sky-300',
};

export const TASK_ACTION_OPTIONS = [
  { value: 'desilt', label: 'Desilt Conduit' },
  { value: 'clear_blockage', label: 'Clear Blockage' },
  { value: 'repair_structure', label: 'Repair Structure' },
  { value: 'inspect', label: 'Inspect Asset' },
];

export const TASK_STATUS_OPTIONS = [
  { value: 'planned', label: 'Planned' },
  { value: 'assigned', label: 'Assigned' },
  { value: 'in_progress', label: 'In Progress' },
  { value: 'completed', label: 'Completed' },
  { value: 'cancelled', label: 'Cancelled' },
];

export const INTERVENTION_ACTION_OPTIONS = [
  { value: 'clear_edge_blockage', label: 'Clear Edge Blockage', targetType: 'edge', param: 'silt' },
  { value: 'desilt_edge', label: 'Desilt Edge', targetType: 'edge', param: 'silt' },
  { value: 'repair_edge', label: 'Repair Edge Condition', targetType: 'edge', param: 'condition' },
  { value: 'unblock_node', label: 'Unblock Node', targetType: 'node', param: 'none' },
  { value: 'repair_node', label: 'Repair Node Condition', targetType: 'node', param: 'condition' },
];

export const RISK_FACTOR_META = [
  { key: 'condition', label: 'Asset Condition', max: 25, color: '#38bdf8' },
  { key: 'silt_blockage', label: 'Silt / Blockage', max: 30, color: '#f97316' },
  { key: 'incidents', label: 'Open Incidents', max: 25, color: '#ef4444' },
  { key: 'catchment_impact', label: 'Catchment Impact', max: 20, color: '#14b8a6' },
];

export const INCIDENT_CATEGORIES = [
  { value: 'waterlogging', label: 'Waterlogging' },
  { value: 'blockage', label: 'Blockage' },
  { value: 'overflow', label: 'Overflow' },
  { value: 'collapse', label: 'Structural Collapse' },
  { value: 'silt_buildup', label: 'Silt Buildup' },
];

export const SEVERITY_OPTIONS = [
  { value: 'critical', label: 'Critical' },
  { value: 'high', label: 'High' },
  { value: 'medium', label: 'Medium' },
  { value: 'low', label: 'Low' },
];

export const INCIDENT_STATUS_OPTIONS = [
  { value: 'open', label: 'Open' },
  { value: 'investigating', label: 'Investigating' },
  { value: 'task_created', label: 'Task Created' },
  { value: 'linked_duplicate', label: 'Linked Duplicate' },
  { value: 'resolved', label: 'Resolved' },
];

export function labelize(value) {
  if (!value) return '—';
  return String(value)
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export function formatDateTime(iso) {
  if (!iso) return '—';
  const date = new Date(iso.endsWith('Z') ? iso : `${iso}Z`);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function getRiskColor(level) {
  return RISK_COLORS[level] || '#64748b';
}
