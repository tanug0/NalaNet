import { AlertTriangle } from 'lucide-react';

export default function SyntheticDataNotice({ compact = false }) {
  if (compact) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-command-warn/40 bg-command-warn/10 px-2.5 py-1 text-xs font-medium text-command-warn">
        <AlertTriangle className="h-3.5 w-3.5" />
        Synthetic Demo Data
      </span>
    );
  }

  return (
    <div className="flex items-start gap-2.5 rounded-lg border border-command-warn/30 bg-command-warn/10 px-3.5 py-2.5 text-xs text-amber-200">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-command-warn" />
      <p>
        <span className="font-semibold text-command-warn">Synthetic Demonstration Data:</span>{' '}
        All drainage assets, incidents, and risk metrics represent a fictional urban ward network.
        This prototype is not connected to live municipal sensors or a validated hydraulic simulation.
      </p>
    </div>
  );
}
