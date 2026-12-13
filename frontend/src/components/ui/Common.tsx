import React from 'react';
import { CheckCircle2, AlertCircle, Info, Loader2, X } from 'lucide-react';
import { ToastMessage, useAuth } from '../../context/AuthContext';

export function Card({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] ${className}`}
    >
      {children}
    </div>
  );
}

export function StatCard({
  label,
  value,
  subtext,
  icon,
  accentClass = 'text-violet-400',
}: {
  label: string;
  value: string | number;
  subtext?: string;
  icon: React.ReactNode;
  accentClass?: string;
}) {
  return (
    <Card className="p-5 hover:border-[var(--border-strong)] transition-colors">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-[var(--text-muted)]">
            {label}
          </p>
          <p className="mt-2 text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
            {value}
          </p>
          {subtext && <p className="mt-1 text-xs text-[var(--text-secondary)]">{subtext}</p>}
        </div>
        <div className={`p-2.5 rounded-lg bg-[var(--bg-tertiary)] border border-[var(--border-subtle)] ${accentClass}`}>
          {icon}
        </div>
      </div>
    </Card>
  );
}

export function LoadingState({ message = 'Loading...' }: { message?: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-16 text-[var(--text-secondary)]">
      <Loader2 className="w-7 h-7 animate-spin text-violet-400 mb-3" />
      <p className="text-sm">{message}</p>
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <Card className="p-10 text-center flex flex-col items-center justify-center">
      <div className="w-12 h-12 rounded-xl bg-[var(--bg-tertiary)] border border-[var(--border-subtle)] flex items-center justify-center text-violet-400 mb-4">
        {icon}
      </div>
      <h3 className="text-base font-semibold text-[var(--text-primary)]">{title}</h3>
      <p className="mt-1.5 text-sm text-[var(--text-secondary)] max-w-md">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </Card>
  );
}

export function ToastContainer() {
  const { toasts, dismissToast } = useAuth();
  if (toasts.length === 0) return null;

  const iconFor = (type: ToastMessage['type']) => {
    if (type === 'success') return <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />;
    if (type === 'error') return <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />;
    return <Info className="w-4 h-4 text-cyan-400 shrink-0" />;
  };

  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none">
      {toasts.map((t) => (
        <div
          key={t.id}
          className="pointer-events-auto flex items-start gap-2.5 px-3.5 py-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-strong)] shadow-xl text-sm text-[var(--text-primary)]"
        >
          {iconFor(t.type)}
          <span className="flex-1 leading-snug">{t.message}</span>
          <button
            onClick={() => dismissToast(t.id)}
            className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            aria-label="Dismiss"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      ))}
    </div>
  );
}
