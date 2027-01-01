import React, { useMemo, useState } from 'react';
import { Bell, CalendarClock, CheckCircle2, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { api, formatMoney, parseMoneyToMinor, todayStr } from '@/services/api';
import { useAppStore } from '@/stores/appStore';
import { Modal, StatusPill, ToggleSwitch, formatDisplayDate } from '@/components/ui/Clay';

export interface SubscriptionItem {
  id: string;
  name: string;
  amount_minor: number;
  cycle: 'monthly' | 'yearly';
  next_due_date: string;
  category: string;
  active: boolean;
}

function advanceDate(ymd: string, cycle: 'monthly' | 'yearly'): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date();
  if (cycle === 'yearly') d.setFullYear(d.getFullYear() + 1);
  else d.setMonth(d.getMonth() + 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function daysUntil(ymd: string): number {
  const today = todayStr();
  const [ty, tm, td] = today.split('-').map(Number);
  const [y, m, d] = ymd.split('-').map(Number);
  if ([y, m, d].some(Number.isNaN)) return 999;
  const a = new Date(ty, tm - 1, td).getTime();
  const b = new Date(y, m - 1, d).getTime();
  return Math.round((b - a) / 86400000);
}

export function SubscriptionsPanel({
  accountId,
  currencySymbol = '₹',
  onLoggedPayment,
}: {
  accountId?: string;
  currencySymbol?: string;
  onLoggedPayment?: () => void;
}) {
  const { settings, setSetting, toast } = useAppStore();
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    name: '',
    amount: '',
    cycle: 'monthly' as 'monthly' | 'yearly',
    next_due_date: todayStr(),
    category: 'Subscriptions',
  });

  const subs: SubscriptionItem[] = useMemo(() => {
    try {
      const raw = settings.finance_subscriptions_json || '[]';
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }, [settings.finance_subscriptions_json]);

  const saveSubs = async (next: SubscriptionItem[]) => {
    await setSetting('finance_subscriptions_json', JSON.stringify(next));
  };

  const totals = useMemo(() => {
    let monthlyMinor = 0;
    let upcoming = 0;
    for (const s of subs) {
      if (!s.active) continue;
      monthlyMinor += s.cycle === 'yearly' ? Math.round(s.amount_minor / 12) : s.amount_minor;
      const diff = daysUntil(s.next_due_date);
      if (diff <= 7) upcoming++;
    }
    return { monthlyMinor, yearlyMinor: monthlyMinor * 12, upcoming };
  }, [subs]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const minor = parseMoneyToMinor(form.amount);
    if (!form.name.trim() || minor <= 0) {
      toast('Enter a name and valid amount', 'error');
      return;
    }
    const item: SubscriptionItem = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: form.name.trim(),
      amount_minor: minor,
      cycle: form.cycle,
      next_due_date: form.next_due_date,
      category: form.category || 'Subscriptions',
      active: true,
    };
    await saveSubs([...subs, item]);
    setForm({ name: '', amount: '', cycle: 'monthly', next_due_date: todayStr(), category: 'Subscriptions' });
    setModalOpen(false);
    toast(`Added "${item.name}" subscription`);
  };

  const handleLogPayment = async (s: SubscriptionItem) => {
    if (!accountId) {
      toast('Create a financial account first', 'error');
      return;
    }
    try {
      await api('create_transaction', {
        input: {
          account_id: accountId,
          tx_type: 'expense',
          category: s.category || 'Subscriptions',
          amount_minor: s.amount_minor,
          tx_date: todayStr(),
          merchant: s.name,
          note: `Recurring ${s.cycle} payment`,
          is_subscription: true,
        },
      });
      const nextDate = advanceDate(s.next_due_date, s.cycle);
      await saveSubs(subs.map((x) => (x.id === s.id ? { ...x, next_due_date: nextDate } : x)));
      toast(`Logged ${s.name} payment · next due ${formatDisplayDate(nextDate)}`);
      onLoggedPayment?.();
      window.dispatchEvent(new CustomEvent('lifeos-data-changed'));
    } catch (err) {
      toast(String(err), 'error');
    }
  };

  return (
    <div className="clay-card p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <RefreshCw size={17} className="text-[#6B52D6] shrink-0" />
          <h2 className="text-[16px] font-extrabold text-ink truncate">Bills &amp; Subscriptions</h2>
          {totals.upcoming > 0 && (
            <StatusPill color="peach" className="text-[10.5px]">
              <Bell size={11} /> {totals.upcoming} due soon
            </StatusPill>
          )}
        </div>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="clay-btn-primary px-3.5 py-1.5 text-[12px] font-bold inline-flex items-center gap-1"
        >
          <Plus size={14} /> Add Bill
        </button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
        <div className="p-3 rounded-[14px] bg-lavender-tint/60">
          <div className="text-[11px] font-bold text-lavender-dark">Monthly Total</div>
          <div className="text-[18px] font-extrabold text-ink tabular-nums">{formatMoney(totals.monthlyMinor, currencySymbol)}</div>
        </div>
        <div className="p-3 rounded-[14px] bg-peach-tint/60">
          <div className="text-[11px] font-bold text-peach-dark">Yearly Estimate</div>
          <div className="text-[18px] font-extrabold text-ink tabular-nums">{formatMoney(totals.yearlyMinor, currencySymbol)}</div>
        </div>
        <div className="p-3 rounded-[14px] bg-mint-tint/60 col-span-2 sm:col-span-1">
          <div className="text-[11px] font-bold text-mint-dark">Active Bills</div>
          <div className="text-[18px] font-extrabold text-ink tabular-nums">{subs.filter((s) => s.active).length}</div>
        </div>
      </div>

      {subs.length === 0 ? (
        <div className="rounded-[14px] border border-dashed border-[rgba(107,82,214,0.22)] bg-canvas-alt/40 px-4 py-6 text-center space-y-1">
          <p className="text-[12.5px] font-bold text-ink-secondary">No recurring bills or subscriptions tracked yet</p>
          <p className="text-[11.5px] text-ink-muted">Track rent, internet, streaming, or cloud storage renewals and log payments in one tap.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {subs.map((s) => {
            const diff = daysUntil(s.next_due_date);
            const dueSoon = s.active && diff <= 7;
            return (
              <div
                key={s.id}
                className={`p-3 rounded-[14px] flex flex-wrap items-center justify-between gap-2.5 transition-colors ${
                  s.active ? 'bg-canvas-alt/65' : 'bg-canvas-alt/35 opacity-65'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[13.5px] font-extrabold text-ink truncate">{s.name}</span>
                    <StatusPill color="lavender" className="text-[10px] capitalize">{s.cycle}</StatusPill>
                    {dueSoon && (
                      <StatusPill color="peach" className="text-[10px]">
                        {diff < 0 ? `${Math.abs(diff)}d overdue` : diff === 0 ? 'Due today' : `In ${diff}d`}
                      </StatusPill>
                    )}
                  </div>
                  <div className="text-[11.5px] text-ink-muted inline-flex items-center gap-1 mt-0.5">
                    <CalendarClock size={11} /> Next: {formatDisplayDate(s.next_due_date)} · {formatMoney(s.amount_minor, currencySymbol)}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={!s.active}
                    onClick={() => void handleLogPayment(s)}
                    className="clay-btn-secondary px-2.5 py-1 text-[11px] font-bold inline-flex items-center gap-1 disabled:opacity-40"
                  >
                    <CheckCircle2 size={12} className="text-mint-dark" /> Paid
                  </button>
                  <ToggleSwitch
                    checked={s.active}
                    onChange={(next) => void saveSubs(subs.map((x) => (x.id === s.id ? { ...x, active: next } : x)))}
                    label={`Toggle ${s.name}`}
                  />
                  <button
                    type="button"
                    onClick={() => void saveSubs(subs.filter((x) => x.id !== s.id))}
                    className="p-1.5 rounded-lg text-ink-muted hover:text-[#A32D27] hover:bg-[#FDE6E4]"
                    aria-label={`Delete ${s.name}`}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Add Bill or Subscription" maxWidth="max-w-md">
        <form onSubmit={handleAdd} className="space-y-3">
          <div>
            <label className="block text-[12px] font-bold text-ink-secondary mb-1">Name</label>
            <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g., Internet, Spotify, Hostel Fee" className="clay-input w-full h-10 px-3 text-[13px]" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[12px] font-bold text-ink-secondary mb-1">Amount ({currencySymbol})</label>
              <input required type="number" step="0.01" min="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} placeholder="499" className="clay-input w-full h-10 px-3 text-[13px] tabular-nums" />
            </div>
            <div>
              <label className="block text-[12px] font-bold text-ink-secondary mb-1">Billing Cycle</label>
              <select value={form.cycle} onChange={(e) => setForm({ ...form, cycle: e.target.value as 'monthly' | 'yearly' })} className="clay-input w-full h-10 px-3 text-[13px]">
                <option value="monthly">Monthly</option>
                <option value="yearly">Yearly</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[12px] font-bold text-ink-secondary mb-1">Next Due Date</label>
              <input required type="date" value={form.next_due_date} onChange={(e) => setForm({ ...form, next_due_date: e.target.value })} className="clay-input w-full h-10 px-3 text-[13px]" />
            </div>
            <div>
              <label className="block text-[12px] font-bold text-ink-secondary mb-1">Category</label>
              <input value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} placeholder="Subscriptions" className="clay-input w-full h-10 px-3 text-[13px]" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="clay-btn-secondary px-4 py-2 text-[13px] font-bold">Cancel</button>
            <button type="submit" className="clay-btn-primary px-5 py-2 text-[13px] font-bold">Add Bill</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
