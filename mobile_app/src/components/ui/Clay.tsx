import React from 'react';
import { PASTEL_STYLES, type PastelColor } from '@/types';
import { Check, X, type LucideIcon } from 'lucide-react';

export function SquircleIcon({
  icon: Icon,
  color = 'lavender',
  size = 'md',
  className = '',
}: {
  icon: LucideIcon;
  color?: PastelColor;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const st = PASTEL_STYLES[color] || PASTEL_STYLES.lavender;
  const dims = size === 'sm' ? 'w-8 h-8 rounded-[10px]' : size === 'lg' ? 'w-12 h-12 rounded-[16px]' : 'w-10 h-10 rounded-[14px]';
  const iconSz = size === 'sm' ? 16 : size === 'lg' ? 22 : 18;
  return (
    <div
      className={`inline-flex items-center justify-center shrink-0 ${dims} ${className}`}
      style={{
        background: `linear-gradient(145deg, ${st.tint}, ${st.mid})`,
        color: st.text,
        boxShadow: 'var(--shadow-clay-icon)',
      }}
    >
      <Icon size={iconSz} strokeWidth={2.2} />
    </div>
  );
}

export function StatusPill({
  children,
  color = 'lavender',
  className = '',
}: {
  children: React.ReactNode;
  color?: PastelColor;
  className?: string;
}) {
  const st = PASTEL_STYLES[color] || PASTEL_STYLES.lavender;
  return (
    <span
      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11.5px] font-bold whitespace-nowrap ${className}`}
      style={{ backgroundColor: st.tint, color: st.text }}
    >
      {children}
    </span>
  );
}

export function PastelBar({
  value,
  color = 'lavender',
  height = 8,
}: {
  value: number;
  color?: PastelColor;
  height?: number;
}) {
  const st = PASTEL_STYLES[color] || PASTEL_STYLES.lavender;
  const pct = Math.max(0, Math.min(100, value));
  return (
    <div
      className="w-full rounded-full overflow-hidden"
      style={{ height, backgroundColor: st.tint, boxShadow: 'inset 0 1px 3px rgba(74,58,112,0.10)' }}
    >
      <div
        className="h-full rounded-full transition-all duration-300"
        style={{ width: `${pct}%`, background: st.bar }}
      />
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  color = 'lavender',
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  action?: React.ReactNode;
  color?: PastelColor;
}) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-10 px-6">
      <SquircleIcon icon={Icon} color={color} size="lg" className="mb-3" />
      <h3 className="text-[15px] font-extrabold text-ink mb-1">{title}</h3>
      <p className="text-[13px] text-ink-secondary max-w-sm mb-4 leading-relaxed">{description}</p>
      {action}
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  maxWidth = 'max-w-lg',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  maxWidth?: string;
}) {
  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(35, 29, 54, 0.28)', backdropFilter: 'blur(4px)' }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`w-full ${maxWidth} max-h-[90vh] overflow-y-auto clay-card p-5 sm:p-6`}
        style={{ borderRadius: 24 }}
      >
        <div className="flex items-start justify-between gap-4 mb-4">
          <div>
            <h2 className="text-[19px] font-extrabold text-ink">{title}</h2>
            {subtitle && <p className="text-[13px] text-ink-muted mt-0.5">{subtitle}</p>}
          </div>
          <button
            onClick={onClose}
            aria-label="Close modal"
            className="w-8 h-8 rounded-full flex items-center justify-center bg-canvas-alt text-ink-secondary hover:bg-lavender-tint hover:text-lavender-dark transition-colors"
          >
            <X size={16} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Delete',
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Modal open={open} onClose={onCancel} title={title} maxWidth="max-w-sm">
      <p className="text-[13.5px] text-ink-secondary mb-5 leading-relaxed">{message}</p>
      <div className="flex items-center justify-end gap-2.5">
        <button onClick={onCancel} className="clay-btn-secondary px-4 py-2 text-[13px] font-bold">
          Cancel
        </button>
        <button
          onClick={onConfirm}
          className="px-4 py-2 rounded-full text-[13px] font-bold text-white"
          style={{ background: '#D94F4F', boxShadow: '0 6px 14px -4px rgba(217,79,79,0.45)' }}
        >
          {confirmLabel}
        </button>
      </div>
    </Modal>
  );
}

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4 sm:mb-5">
      <div className="min-w-0">
        <h1 className="text-[22px] sm:text-[24px] font-extrabold text-ink tracking-tight leading-tight">{title}</h1>
        {subtitle && <p className="text-[12.5px] sm:text-[13px] text-ink-muted mt-1 font-medium leading-snug">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
    </div>
  );
}

export const COLOR_OPTIONS: PastelColor[] = ['lavender', 'peach', 'mint', 'butter', 'blush', 'sky'];

export function ColorPicker({
  value,
  onChange,
}: {
  value: PastelColor;
  onChange: (c: PastelColor) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2.5">
      {COLOR_OPTIONS.map((c) => {
        const selected = value === c;
        const st = PASTEL_STYLES[c];
        return (
          <button
            key={c}
            type="button"
            onClick={() => onChange(c)}
            aria-label={`Color ${c}`}
            aria-pressed={selected}
            title={c.charAt(0).toUpperCase() + c.slice(1)}
            className={`w-8 h-8 rounded-full inline-flex items-center justify-center transition-all ${
              selected
                ? 'scale-110 ring-2 ring-offset-2 ring-[#4A3A70]'
                : 'hover:scale-105 opacity-90 hover:opacity-100'
            }`}
            style={{
              background: st.mid,
              color: st.text,
              boxShadow: 'var(--shadow-clay-icon)',
            }}
          >
            {selected && <Check size={14} strokeWidth={3} />}
          </button>
        );
      })}
    </div>
  );
}

/** Tactile pill-shaped toggle switch replacing plain checkboxes. */
export function ToggleSwitch({
  checked,
  onChange,
  label,
  disabled = false,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-purple-500/40 focus-visible:ring-offset-1 disabled:opacity-50 disabled:cursor-not-allowed ${
        checked ? 'bg-[#6B52D6]' : 'bg-[#D6D3E0]'
      }`}
    >
      <span
        className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition-transform duration-200 ${
          checked ? 'translate-x-[22px]' : 'translate-x-[2px]'
        }`}
      />
    </button>
  );
}

/** Unified switch row so label copy never collides with the control. */
export function ToggleRow({
  title,
  description,
  checked,
  onChange,
  className = '',
}: {
  title: string;
  description?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  className?: string;
}) {
  return (
    <div
      onClick={() => onChange(!checked)}
      className={`flex items-center justify-between gap-4 p-3.5 rounded-[14px] bg-canvas-alt/65 cursor-pointer select-none ${className}`}
    >
      <div className="min-w-0 flex-1">
        <div className="text-[13.5px] font-extrabold text-ink leading-snug">{title}</div>
        {description && <div className="text-[12px] text-ink-muted mt-0.5 leading-snug">{description}</div>}
      </div>
      <div onClick={(e) => e.stopPropagation()} className="shrink-0">
        <ToggleSwitch checked={checked} onChange={onChange} label={title} />
      </div>
    </div>
  );
}

/** Unified pill segmented control for mutually exclusive tabs/options. */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  fullWidth = false,
  size = 'md',
  className = '',
}: {
  options: Array<{ id: T; label: string; icon?: LucideIcon; count?: number }>;
  value: T;
  onChange: (id: T) => void;
  fullWidth?: boolean;
  size?: 'sm' | 'md';
  className?: string;
}) {
  return (
    <div
      role="tablist"
      className={`bg-gray-100 p-1 rounded-full items-center gap-0.5 ${
        fullWidth ? 'flex w-full' : 'inline-flex'
      } ${className}`}
    >
      {options.map((opt) => {
        const Icon = opt.icon;
        const active = value === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(opt.id)}
            className={`${
              fullWidth ? 'flex-1 justify-center' : ''
            } inline-flex items-center gap-1.5 rounded-full font-extrabold whitespace-nowrap transition-all ${
              size === 'sm' ? 'px-2.5 py-1 text-[11.5px]' : 'px-3.5 py-1.5 text-[12px]'
            } ${
              active
                ? 'bg-white text-[#5B43C4] shadow-sm'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            {Icon && <Icon size={size === 'sm' ? 12 : 13} className="shrink-0" />}
            <span>{opt.label}</span>
            {opt.count !== undefined && (
              <span
                className={`text-[10.5px] px-1.5 rounded-full tabular-nums ${
                  active ? 'bg-lavender-tint text-lavender-dark' : 'bg-white/75 text-ink-muted'
                }`}
              >
                {opt.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/** Compact empty-state block used uniformly across charts and cards. */
export function CompactEmptyState({
  icon: Icon,
  message,
  actionLabel,
  onAction,
  className = '',
}: {
  icon: LucideIcon;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  className?: string;
}) {
  return (
    <div
      className={`flex flex-col items-center justify-center text-center gap-2 rounded-[16px] border border-dashed border-[rgba(107,82,214,0.22)] bg-canvas-alt/40 px-4 py-7 ${className}`}
    >
      <div className="w-9 h-9 rounded-[12px] bg-white/85 text-ink-muted flex items-center justify-center shadow-sm">
        <Icon size={18} />
      </div>
      <p className="text-[12.5px] font-bold text-ink-secondary">{message}</p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="no-print clay-btn-secondary px-3.5 py-1.5 text-[11.5px] font-bold mt-0.5"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

/** Standardized 1–5 mood color & label mapping shared across Mood, Journal & Analytics. */
export const MOOD_SCALE: Array<{
  score: number;
  label: string;
  emoji: string;
  bg: string;
  text: string;
  accent: string;
  pillColor: PastelColor;
}> = [
  { score: 1, label: 'Tough', emoji: '😞', bg: '#FDE6E4', text: '#A32D27', accent: '#E0524B', pillColor: 'peach' },
  { score: 2, label: 'Low', emoji: '😕', bg: '#FCEBE3', text: '#8F3F24', accent: '#E07A57', pillColor: 'peach' },
  { score: 3, label: 'Okay', emoji: '😐', bg: '#FEF3D4', text: '#7A5205', accent: '#D89614', pillColor: 'butter' },
  { score: 4, label: 'Good', emoji: '🙂', bg: '#E8F2FE', text: '#1E5394', accent: '#3B82D6', pillColor: 'sky' },
  { score: 5, label: 'Great', emoji: '😄', bg: '#E6F6EC', text: '#1F6B43', accent: '#3DA56D', pillColor: 'mint' },
];

export function getMoodMeta(score: number) {
  return MOOD_SCALE.find((m) => m.score === Math.round(score)) || MOOD_SCALE[3];
}

/** Consistent human-readable date formatting across the app (e.g., "Dec 31, 2026"). */
export function formatDisplayDate(input: string | null | undefined, includeYear = true): string {
  if (!input) return '';
  const ymd = /^(\d{4})-(\d{2})-(\d{2})$/.exec(input.trim());
  const date = ymd
    ? new Date(Number(ymd[1]), Number(ymd[2]) - 1, Number(ymd[3]))
    : new Date(input);
  if (Number.isNaN(date.getTime())) return input.slice(0, 10);
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    ...(includeYear ? { year: 'numeric' } : {}),
  });
}
