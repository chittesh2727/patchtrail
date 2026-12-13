import React from 'react';

export function SeverityBadge({ severity }: { severity: 'Low' | 'Medium' | 'High' | 'Critical' | string }) {
  const styles: Record<string, string> = {
    Low: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30',
    Medium: 'bg-amber-500/10 text-amber-400 border-amber-500/30',
    High: 'bg-orange-500/10 text-orange-400 border-orange-500/30',
    Critical: 'bg-rose-500/10 text-rose-400 border-rose-500/30',
  };
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium border ${
        styles[severity] || styles.Medium
      }`}
    >
      <span className="w-1.5 h-1.5 rounded-full bg-current" />
      {severity}
    </span>
  );
}

export function ConfidenceBadge({ confidence }: { confidence: string }) {
  if (confidence === 'confirmed' || confidence === 'confirmed-import') {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-cyan-500/10 text-cyan-400 border border-cyan-500/25">
        Confirmed
      </span>
    );
  }
  if (confidence === 'inferred' || confidence === 'naming-inferred') {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-violet-500/10 text-violet-300 border border-violet-500/25">
        Inferred
      </span>
    );
  }
  return (
    <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-zinc-500/10 text-zinc-400 border border-zinc-500/25">
      {confidence}
    </span>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    completed: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/25',
    partial: 'bg-amber-500/10 text-amber-400 border-amber-500/25',
    scanning: 'bg-blue-500/10 text-blue-400 border-blue-500/25',
    pending: 'bg-zinc-500/10 text-zinc-400 border-zinc-500/25',
    failed: 'bg-rose-500/10 text-rose-400 border-rose-500/25',
  };
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium border capitalize ${
        map[status] || map.pending
      }`}
    >
      {status}
    </span>
  );
}

export function DemoBadge() {
  return (
    <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold tracking-wide uppercase bg-amber-500/15 text-amber-300 border border-amber-500/30">
      Demo Mode
    </span>
  );
}

export function RoleBadge({ role }: { role: string }) {
  return (
    <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-mono bg-[var(--bg-tertiary)] text-[var(--text-secondary)] border border-[var(--border-subtle)]">
      {role}
    </span>
  );
}

export function FactorStatusBadge({
  status,
  factorName,
}: {
  status: 'measured' | 'heuristic' | 'unknown';
  factorName?: string;
}) {
  const styles = {
    measured: 'bg-cyan-500/10 text-cyan-400 border-cyan-500/25',
    heuristic: 'bg-blue-500/10 text-blue-400 border-blue-500/25',
    unknown: 'bg-amber-500/10 text-amber-300 border-amber-500/30',
  };
  const labels = {
    measured: 'Measured',
    heuristic: 'Heuristic',
    unknown: factorName === 'Test Coverage' ? 'Unknown (Not Measured)' : 'Unknown',
  };
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium border ${styles[status]}`}>
      {labels[status]}
    </span>
  );
}
