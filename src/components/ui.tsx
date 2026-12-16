import type { ReactNode } from 'react';
import type { BetResult } from '../types/bet';
import { formatCurrency, formatPct } from '../lib/betMath';

export function Panel({
  title,
  subtitle,
  action,
  children,
  className = '',
}: {
  title?: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`bj-card overflow-hidden ${className}`}>
      {(title || action) && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 bj-row-divider">
          <div className="min-w-0">
            {title && (
              <h2 className="font-display text-base sm:text-lg font-semibold tracking-tight text-ink">
                {title}
              </h2>
            )}
            {subtitle && (
              <p className="text-xs text-muted mt-0.5">{subtitle}</p>
            )}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

/**
 * BetJournal-style glowing obsidian stats strip for headline KPIs.
 */
export function KpiStrip({
  items,
}: {
  items: {
    label: string;
    value: string;
    tone?: 'positive' | 'negative' | 'pending' | 'neutral';
    sub?: string;
  }[];
}) {
  return (
    <div className="bj-obsidian p-4 sm:p-5">
      <dl className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {items.map((item) => {
          const valColor =
            item.tone === 'positive'
              ? 'text-glow'
              : item.tone === 'negative'
                ? 'text-[#ff8a75]'
                : item.tone === 'pending'
                  ? 'text-[#fbbf24]'
                  : 'text-[#f4fbfa]';
          return (
            <div key={item.label} className="bj-obsidian-tile px-3.5 py-3 min-w-0">
              <dt className="text-[11px] font-medium text-[#8bb8c2] truncate">
                {item.label}
              </dt>
              <dd className={`num text-lg sm:text-xl font-bold mt-1 ${valColor}`}>
                {item.value}
              </dd>
              {item.sub && (
                <dd className="num text-[11px] text-[#8bb8c2] mt-0.5 truncate">
                  {item.sub}
                </dd>
              )}
            </div>
          );
        })}
      </dl>
    </div>
  );
}

export function FilterSelect({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (val: string) => void;
  options: { value: string; label: string }[];
}) {
  return (
    <label className="inline-flex items-center gap-2 text-xs font-medium text-muted">
      <span className="whitespace-nowrap">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="bj-input font-medium cursor-pointer"
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function ResultBadge({ result }: { result: BetResult }) {
  const styles: Record<BetResult, string> = {
    Win: 'text-success bg-success-soft border-success/25',
    Loss: 'text-error bg-error-soft border-error/25',
    Push: 'text-muted bg-paper-2 border-rule',
    Pending: 'text-pending bg-pending-soft border-pending/25',
  };
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-pill border text-xs font-semibold whitespace-nowrap ${styles[result]}`}
    >
      {result}
    </span>
  );
}

export function SignedMoney({ value }: { value: number | null | undefined }) {
  if (value == null || !Number.isFinite(value)) {
    return <span className="num text-faint">-</span>;
  }
  const color =
    value > 0 ? 'text-success' : value < 0 ? 'text-error' : 'text-muted';
  return <span className={`num font-bold ${color}`}>{formatCurrency(value, true)}</span>;
}

export function SignedPct({
  value,
  decimals = 1,
}: {
  value: number | null | undefined;
  decimals?: number;
}) {
  if (value == null || !Number.isFinite(value)) {
    return <span className="num text-faint">-</span>;
  }
  const color =
    value > 0 ? 'text-success' : value < 0 ? 'text-error' : 'text-muted';
  return (
    <span className={`num font-bold ${color}`}>
      {formatPct(value, decimals, true)}
    </span>
  );
}

export const TOOLTIP_STYLE = {
  backgroundColor: '#0e1b31',
  border: '1px solid rgba(255, 255, 255, 0.14)',
  borderRadius: '12px',
  color: '#ffffff',
  fontSize: '0.8125rem',
  boxShadow: '0 12px 32px rgba(0, 0, 0, 0.5)',
};

export function ConfirmDialog({
  title,
  message,
  confirmLabel = 'Confirmar',
  cancelLabel = 'Cancelar',
  tone = 'danger',
  onConfirm,
  onCancel,
}: {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'primary';
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bj-backdrop p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onCancel}
    >
      <div
        className="bj-card-solid w-full max-w-md p-6 space-y-4 nb-animate-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="space-y-1.5">
          <h3 className="font-display text-lg font-bold text-ink">{title}</h3>
          <p className="text-xs text-muted leading-relaxed">{message}</p>
        </div>
        <div className="flex items-center justify-end gap-2.5 pt-2">
          <button type="button" onClick={onCancel} className="bj-btn-secondary text-xs">
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={
              tone === 'danger'
                ? 'inline-flex items-center justify-center min-h-[40px] px-4 rounded-xl bg-error text-white text-xs font-semibold hover:brightness-110 transition-all cursor-pointer'
                : 'bj-btn-primary text-xs'
            }
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export const CHART_COLORS = [
  '#0066ff',
  '#6554c0',
  '#36b37e',
  '#ffab00',
  '#ff5630',
  '#4c9aff',
  '#00b8d9',
  '#a3b3c9',
];
