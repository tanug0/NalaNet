import { Loader2, AlertCircle, Inbox, RefreshCw } from 'lucide-react';
import { RISK_BADGE_CLASSES, STATUS_BADGE_CLASSES, labelize } from '../utils/constants.js';

export function KpiCard({ label, value, subtext, icon: Icon, tone = 'default' }) {
  const toneRing =
    tone === 'danger'
      ? 'text-red-400 bg-red-500/10 border-red-500/25'
      : tone === 'warn'
        ? 'text-amber-400 bg-amber-500/10 border-amber-500/25'
        : tone === 'ok'
          ? 'text-emerald-400 bg-emerald-500/10 border-emerald-500/25'
          : 'text-sky-400 bg-sky-500/10 border-sky-500/25';

  return (
    <div className="rounded-lg border border-command-border bg-command-surface p-4">
      <div className="flex items-start justify-between gap-2">
        <span className="text-[11px] font-medium uppercase tracking-wider text-command-muted">
          {label}
        </span>
        {Icon && (
          <div className={`flex h-7 w-7 items-center justify-center rounded-md border ${toneRing}`}>
            <Icon className="h-3.5 w-3.5" />
          </div>
        )}
      </div>
      <div className="mt-2 font-mono text-2xl font-semibold tracking-tight text-white">
        {value}
      </div>
      {subtext && <p className="mt-1 text-xs text-command-muted">{subtext}</p>}
    </div>
  );
}

export function RiskBadge({ level, score }) {
  const cls = RISK_BADGE_CLASSES[level] || 'border-slate-600 bg-slate-700/40 text-slate-300';
  return (
    <span
      className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 font-mono text-[11px] font-medium ${cls}`}
    >
      <span className="uppercase">{level || 'unknown'}</span>
      {score !== undefined && score !== null && <span>{Number(score).toFixed(1)}</span>}
    </span>
  );
}

export function StatusPill({ status }) {
  const cls = STATUS_BADGE_CLASSES[status] || 'border-slate-600 bg-slate-700/40 text-slate-300';
  return (
    <span
      className={`inline-flex items-center rounded border px-2 py-0.5 text-[11px] font-medium ${cls}`}
    >
      {labelize(status)}
    </span>
  );
}

export function LoadingState({ message = 'Loading live data...' }) {
  return (
    <div className="flex min-h-[200px] flex-col items-center justify-center gap-2.5 rounded-lg border border-command-border bg-command-surface p-8 text-sm text-command-muted">
      <Loader2 className="h-5 w-5 animate-spin text-command-accent" />
      <span>{message}</span>
    </div>
  );
}

export function ErrorState({ title = 'Unable to load data', message, onRetry }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-red-500/30 bg-red-500/5 p-8 text-center">
      <AlertCircle className="h-6 w-6 text-red-400" />
      <div>
        <div className="text-sm font-medium text-red-200">{title}</div>
        {message && <p className="mt-1 text-xs text-red-300/80">{message}</p>}
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-1.5 rounded-md border border-red-500/40 bg-red-500/15 px-3 py-1.5 text-xs font-medium text-red-200 hover:bg-red-500/25"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Retry
        </button>
      )}
    </div>
  );
}

export function EmptyState({ title = 'No records found', message }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-command-border bg-command-surface/60 p-8 text-center">
      <Inbox className="h-6 w-6 text-command-muted" />
      <div className="text-sm font-medium text-slate-200">{title}</div>
      {message && <p className="max-w-sm text-xs text-command-muted">{message}</p>}
    </div>
  );
}

export function SectionCard({ title, subtitle, action, className = '', children }) {
  return (
    <section className={`rounded-lg border border-command-border bg-command-surface ${className}`}>
      {(title || action) && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-command-border px-4 py-3">
          <div>
            {title && <h2 className="text-sm font-semibold text-white">{title}</h2>}
            {subtitle && <p className="text-xs text-command-muted">{subtitle}</p>}
          </div>
          {action}
        </div>
      )}
      <div className="p-4">{children}</div>
    </section>
  );
}
