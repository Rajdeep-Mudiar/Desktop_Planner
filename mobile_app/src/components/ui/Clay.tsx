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
