import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Plus,
  RefreshCw,
  RotateCcw,
  Wrench,
} from 'lucide-react';
import { getTasks } from '../../api/client.js';
import { useZone } from '../../context/ZoneContext.jsx';
import SyntheticDataNotice from '../../components/SyntheticDataNotice.jsx';
import {
  EmptyState,
  ErrorState,
  KpiCard,
  LoadingState,
  RiskBadge,
  StatusPill,
} from '../../components/UiPrimitives.jsx';
import {
  SEVERITY_OPTIONS,
  TASK_STATUS_OPTIONS,
  formatDateTime,
  labelize,
} from '../../utils/constants.js';
import NewTaskModal from './NewTaskModal.jsx';
import TaskDetailDrawer from './TaskDetailDrawer.jsx';

const PAGE_SIZE = 10;

export default function TasksPage() {
  const { zones, selectedZoneId } = useZone();

  const [items, setItems] = useState([]);
  const [summaryCounts, setSummaryCounts] = useState({ pending: 0, inProgress: 0, completed: 0, total: 0 });
  const [meta, setMeta] = useState({ total: 0, page: 1, pages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [statusFilter, setStatusFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');
  const [teamSearch, setTeamSearch] = useState('');
  const [page, setPage] = useState(1);

  const [modalOpen, setModalOpen] = useState(false);
  const [selectedTask, setSelectedTask] = useState(null);

  const loadTasks = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [res, allRes] = await Promise.all([
        getTasks({
          zone_id: selectedZoneId || undefined,
          status: statusFilter || undefined,
          priority: priorityFilter || undefined,
          assigned_team: teamSearch.trim() || undefined,
          page,
          page_size: PAGE_SIZE,
        }),
        getTasks({ zone_id: selectedZoneId || undefined, page_size: 200 }),
      ]);
      setItems(res.items || []);
      setMeta({ total: res.total || 0, page: res.page || 1, pages: res.pages || 1 });

      const allTasks = allRes.items || [];
      setSummaryCounts({
        pending: allTasks.filter((t) => t.status === 'planned' || t.status === 'assigned').length,
        inProgress: allTasks.filter((t) => t.status === 'in_progress').length,
        completed: allTasks.filter((t) => t.status === 'completed').length,
        total: allRes.total || allTasks.length,
      });
    } catch (err) {
      setError(err.message || 'Unable to load maintenance tasks.');
    } finally {
      setLoading(false);
    }
  }, [selectedZoneId, statusFilter, priorityFilter, teamSearch, page]);

  useEffect(() => {
    loadTasks();
  }, [loadTasks]);

  useEffect(() => {
    setPage(1);
  }, [selectedZoneId, statusFilter, priorityFilter, teamSearch]);

  const handleReset = () => {
    setStatusFilter('');
    setPriorityFilter('');
    setTeamSearch('');
    setPage(1);
  };

  const handleCreated = (created) => {
    setModalOpen(false);
    setPage(1);
    loadTasks();
    setSelectedTask(created);
  };

  const handleUpdated = (updated) => {
    setSelectedTask(updated);
    loadTasks();
  };

  const selectClass =
    'rounded-md border border-command-border bg-command-panel px-2.5 py-1.5 text-xs text-slate-200 outline-none focus:border-sky-500';

  return (
    <div className="mx-auto max-w-[1440px] space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SyntheticDataNotice />
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-sky-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400"
        >
          <Plus className="h-4 w-4" />
          New Task
        </button>
      </div>

      {/* Status Summary Strip */}
      <div className="grid grid-cols-2 gap-3.5 md:grid-cols-4">
        <KpiCard label="Total Work Orders" value={summaryCounts.total} icon={Wrench} />
        <KpiCard
          label="Pending (Planned / Assigned)"
          value={summaryCounts.pending}
          icon={Clock}
          tone={summaryCounts.pending > 0 ? 'warn' : 'ok'}
        />
        <KpiCard
          label="In Progress"
          value={summaryCounts.inProgress}
          icon={RefreshCw}
          tone={summaryCounts.inProgress > 0 ? 'default' : 'ok'}
        />
        <KpiCard
          label="Completed"
          value={summaryCounts.completed}
          icon={CheckCircle2}
          tone="ok"
        />
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2.5 rounded-lg border border-command-border bg-command-surface p-3">
        <input
          type="text"
          value={teamSearch}
          onChange={(e) => setTeamSearch(e.target.value)}
          placeholder="Filter by assigned team..."
          className="min-w-[200px] flex-1 rounded-md border border-command-border bg-command-panel px-3 py-1.5 text-xs text-slate-100 placeholder-slate-500 outline-none focus:border-sky-500"
        />

        <select
          aria-label="Filter by task status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className={selectClass}
        >
          <option value="">All Statuses</option>
          {TASK_STATUS_OPTIONS.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by priority"
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value)}
          className={selectClass}
        >
          <option value="">All Priorities</option>
          {SEVERITY_OPTIONS.map((p) => (
            <option key={p.value} value={p.value}>
              {p.label}
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={handleReset}
          className="inline-flex items-center gap-1 rounded-md border border-command-border bg-command-panel px-2.5 py-1.5 text-xs text-command-muted hover:text-white"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reset
        </button>

        <button
          type="button"
          onClick={loadTasks}
          aria-label="Refresh tasks"
          className="inline-flex items-center gap-1 rounded-md border border-command-border bg-command-panel px-2.5 py-1.5 text-xs text-slate-200 hover:bg-command-hover"
        >
          <RefreshCw className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Tasks Table */}
      {loading ? (
        <LoadingState message="Loading maintenance tasks from /api/v1/tasks..." />
      ) : error ? (
        <ErrorState title="Tasks API Error" message={error} onRetry={loadTasks} />
      ) : items.length === 0 ? (
        <EmptyState
          title="No matching maintenance tasks"
          message="Adjust your filters or create a new work order."
        />
      ) : (
        <div className="overflow-hidden rounded-lg border border-command-border bg-command-surface">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-command-border bg-command-panel/60 text-[11px] uppercase tracking-wider text-command-muted">
                  <th className="whitespace-nowrap px-2.5 py-2.5 font-medium">Code</th>
                  <th className="px-2.5 py-2.5 font-medium">Title</th>
                  <th className="whitespace-nowrap px-2.5 py-2.5 font-medium">Action</th>
                  <th className="whitespace-nowrap px-2.5 py-2.5 font-medium">Links</th>
                  <th className="whitespace-nowrap px-2.5 py-2.5 font-medium">Team</th>
                  <th className="whitespace-nowrap px-2.5 py-2.5 font-medium">Priority</th>
                  <th className="whitespace-nowrap px-2.5 py-2.5 font-medium">Status</th>
                  <th className="whitespace-nowrap px-2.5 py-2.5 font-medium">Due</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-command-border/60">
                {items.map((task) => (
                  <tr
                    key={task.id}
                    onClick={() => setSelectedTask(task)}
                    className="cursor-pointer transition-colors hover:bg-command-hover/60"
                  >
                    <td className="whitespace-nowrap px-2.5 py-2.5 font-mono font-medium text-sky-400">
                      {task.code}
                    </td>
                    <td className="max-w-[190px] px-2.5 py-2.5 font-medium text-slate-100">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate">{task.title}</span>
                        {task.is_synthetic && (
                          <span className="shrink-0 rounded border border-amber-500/30 bg-amber-500/10 px-1 py-0.5 text-[9px] uppercase text-amber-300">
                            Synth
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-2.5 py-2.5 text-slate-300">
                      {labelize(task.action_type)}
                    </td>
                    <td className="whitespace-nowrap px-2.5 py-2.5 font-mono text-[11px] text-command-muted">
                      {[task.edge_code, task.node_code, task.incident_code]
                        .filter(Boolean)
                        .join(' · ') || '—'}
                    </td>
                    <td className="max-w-[140px] truncate px-2.5 py-2.5 text-slate-200">
                      {task.assigned_team || <span className="text-slate-500">Unassigned</span>}
                    </td>
                    <td className="whitespace-nowrap px-2.5 py-2.5">
                      <RiskBadge level={task.priority} />
                    </td>
                    <td className="whitespace-nowrap px-2.5 py-2.5">
                      <StatusPill status={task.status} />
                    </td>
                    <td className="whitespace-nowrap px-2.5 py-2.5 text-[11px] text-command-muted">
                      {formatDateTime(task.due_date)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-command-border px-4 py-2.5 text-xs text-command-muted">
            <span>
              Showing <strong className="text-slate-200">{items.length}</strong> of{' '}
              <strong className="text-slate-200">{meta.total}</strong> task(s)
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

      <NewTaskModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        zones={zones}
        defaultZoneId={selectedZoneId}
        onCreated={handleCreated}
      />

      <TaskDetailDrawer
        task={selectedTask}
        onClose={() => setSelectedTask(null)}
        onUpdated={handleUpdated}
      />
    </div>
  );
}
