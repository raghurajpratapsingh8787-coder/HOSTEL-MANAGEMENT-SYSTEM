import React, { useEffect } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { X, AlertCircle, CheckCircle2, Info, AlertTriangle } from 'lucide-react';
import type { ToastMessage } from '../../context/AuthContext';

export function StatCard({
  label,
  value,
  subtext,
  accent = 'navy',
  index = 0,
}: {
  label: string;
  value: string | number;
  subtext?: string;
  accent?: 'navy' | 'violet' | 'cyan' | 'emerald' | 'amber' | 'rose';
  index?: number;
}) {
  const accentLine: Record<string, string> = {
    navy: 'text-blue-900 dark:text-blue-300',
    violet: 'text-violet-700 dark:text-violet-300',
    cyan: 'text-cyan-700 dark:text-cyan-300',
    emerald: 'text-emerald-700 dark:text-emerald-400',
    amber: 'text-amber-700 dark:text-amber-400',
    rose: 'text-rose-700 dark:text-rose-400',
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, delay: Math.min(index * 0.04, 0.25), ease: [0.16, 1, 0.3, 1] }}
      className="rounded-xl bg-white dark:bg-[#111827] border border-slate-200/90 dark:border-slate-800 p-5 hover:border-slate-300 dark:hover:border-slate-700 transition-colors"
    >
      <p className="text-xs font-medium text-slate-500 dark:text-slate-400 truncate">{label}</p>
      <p className={`mt-2 text-2xl font-display font-bold tracking-tight font-mono tabular-nums ${accentLine[accent]}`}>
        {value}
      </p>
      {subtext && (
        <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 truncate">{subtext}</p>
      )}
    </motion.div>
  );
}

/**
 * Unboxed semantic status label (adheres strictly to zero-pill discipline:
 * readable text color + explicit human label, never static pill capsules).
 */
export function StatusText({ status }: { status: string }) {
  const normalized = status.toUpperCase();
  let tone = 'text-slate-600 dark:text-slate-300';
  if (
    ['ACTIVE', 'AVAILABLE', 'PAID', 'RESOLVED', 'APPROVED', 'COMPLETED', 'PRESENT', 'CHECKED_IN'].includes(normalized)
  ) {
    tone = 'text-emerald-700 dark:text-emerald-400';
  } else if (
    ['PENDING', 'PARTIALLY_PAID', 'PARTIALLY_OCCUPIED', 'UNDER_REVIEW', 'ASSIGNED', 'IN_PROGRESS', 'OPEN', 'ON_LEAVE', 'REOPENED', 'MEDIUM', 'HIGH'].includes(
      normalized
    )
  ) {
    tone = 'text-amber-700 dark:text-amber-400';
  } else if (
    ['OVERDUE', 'FULLY_OCCUPIED', 'UNDER_MAINTENANCE', 'REJECTED', 'ABSENT', 'SUSPENDED', 'URGENT', 'CANCELLED', 'INACTIVE'].includes(
      normalized
    )
  ) {
    tone = 'text-rose-700 dark:text-rose-400';
  } else if (['TRANSFERRED', 'REFUNDED', 'CHECKED_OUT', 'SUBMITTED'].includes(normalized)) {
    tone = 'text-cyan-700 dark:text-cyan-400';
  }

  const formatted = normalized
    .split('_')
    .map((w) => w.charAt(0) + w.slice(1).toLowerCase())
    .join(' ');

  return <span className={`text-xs font-semibold whitespace-nowrap ${tone}`}>{formatted}</span>;
}

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
      <div className="min-w-0">
        <h1 className="text-2xl font-display font-bold tracking-tight text-slate-900 dark:text-white">
          {title}
        </h1>
        {description && (
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 max-w-3xl">{description}</p>
        )}
      </div>
      {actions && <div className="flex items-center gap-2.5 shrink-0 flex-wrap">{actions}</div>}
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  maxWidth = 'max-w-xl',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  maxWidth?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-title"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={onClose}
            className="fixed inset-0 bg-slate-950/55 backdrop-blur-xs"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 8 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className={`relative z-10 w-full ${maxWidth} max-h-[88vh] overflow-y-auto rounded-2xl bg-white/98 dark:bg-[#111827]/98 backdrop-blur-md border border-slate-200 dark:border-slate-800 shadow-2xl`}
          >
            <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-slate-200 dark:border-slate-800 sticky top-0 bg-white/95 dark:bg-[#111827]/95 backdrop-blur-sm z-10">
              <div>
                <h2 id="modal-title" className="text-lg font-display font-bold text-slate-900 dark:text-white">
                  {title}
                </h2>
                {description && (
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{description}</p>
                )}
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close modal"
                className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6">{children}</div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

export function SkeletonRows({ rows = 5, cols = 5 }: { rows?: number; cols?: number }) {
  return (
    <div className="divide-y divide-slate-200 dark:divide-slate-800" aria-busy="true" aria-label="Loading records">
      {Array.from({ length: rows }).map((_, r) => (
        <div key={r} className="grid gap-4 py-3.5 px-4" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
          {Array.from({ length: cols }).map((__, c) => (
            <div
              key={c}
              className="h-4 rounded bg-slate-200/75 dark:bg-slate-800 animate-pulse"
              style={{ width: `${65 + ((r + c) % 3) * 12}%` }}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="py-12 px-6 text-center">
      <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">{title}</p>
      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">{description}</p>
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}

export function ToastViewport({
  toasts,
  onDismiss,
}: {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}) {
  const icons = {
    info: Info,
    success: CheckCircle2,
    warning: AlertTriangle,
    error: AlertCircle,
  };
  const iconColors = {
    info: 'text-cyan-600 dark:text-cyan-400',
    success: 'text-emerald-600 dark:text-emerald-400',
    warning: 'text-amber-600 dark:text-amber-400',
    error: 'text-rose-600 dark:text-rose-400',
  };

  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2.5 max-w-sm w-full pointer-events-none">
      <AnimatePresence>
        {toasts.map((toast) => {
          const Icon = icons[toast.variant];
          return (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, y: 12, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.96 }}
              transition={{ duration: 0.18 }}
              className="pointer-events-auto flex items-start gap-3 rounded-xl bg-white/95 dark:bg-[#162033]/95 backdrop-blur-md border border-slate-200 dark:border-slate-700 p-4 shadow-lg"
            >
              <Icon className={`w-4 h-4 mt-0.5 shrink-0 ${iconColors[toast.variant]}`} />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-slate-900 dark:text-white leading-snug">{toast.title}</p>
                {toast.description && (
                  <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{toast.description}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => onDismiss(toast.id)}
                aria-label="Dismiss notification"
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}

export const inputCls =
  'w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-violet-600/35 focus:border-violet-600 dark:focus:ring-cyan-400/30 dark:focus:border-cyan-400 transition-colors';

export const labelCls = 'block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5';

export const primaryBtnCls =
  'inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 dark:bg-violet-600 hover:bg-slate-800 dark:hover:bg-violet-500 text-white px-4 py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer';

export const secondaryBtnCls =
  'inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 px-4 py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer';
