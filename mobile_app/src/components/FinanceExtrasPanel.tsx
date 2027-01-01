import React, { useMemo, useState } from 'react';
import { CheckCircle2, Clock, Plus, Trash2, Users, Zap } from 'lucide-react';
import { api, formatMoney, parseMoneyToMinor, todayStr } from '@/services/api';
import { useSyncedList, uid, type SplitExpense, type WishlistItem } from '@/services/extraStore';
import { useAppStore } from '@/stores/appStore';
import { StatusPill } from '@/components/ui/Clay';

const QUICK_PRESETS = [
  { label: 'Coffee', amount: '120', category: 'Food' },
  { label: 'Lunch', amount: '220', category: 'Food' },
  { label: 'Travel', amount: '80', category: 'Transportation' },
  { label: 'Snacks', amount: '60', category: 'Food' },
];

export function FinanceExtrasPanel({
  accountId,
  currencySymbol = '₹',
  onLoggedExpense,
}: {
  accountId?: string;
  currencySymbol?: string;
  onLoggedExpense?: () => void;
}) {
  const { toast } = useAppStore();
  const [wishlist, saveWishlist] = useSyncedList<WishlistItem>('ext_wishlist_json', []);
  const [splits, saveSplits] = useSyncedList<SplitExpense>('ext_splits_json', []);

  const [wishName, setWishName] = useState('');
  const [wishPrice, setWishPrice] = useState('');
  const [wishHours, setWishHours] = useState('48');

  const [spPerson, setSpPerson] = useState('');
  const [spDesc, setSpDesc] = useState('');
  const [spAmt, setSpAmt] = useState('');
  const [spDir, setSpDir] = useState<'owed_to_me' | 'i_owe'>('owed_to_me');

  const quickLog = async (preset: (typeof QUICK_PRESETS)[number]) => {
    if (!accountId) {
      toast('Create a financial account first', 'error');
      return;
    }
    try {
      await api('create_transaction', {
        input: {
          account_id: accountId,
          tx_type: 'expense',
          category: preset.category,
          amount_minor: parseMoneyToMinor(preset.amount),
          tx_date: todayStr(),
          merchant: preset.label,
          note: 'Quick expense preset',
          is_subscription: false,
        },
      });
      toast(`Logged ${preset.label} (${currencySymbol}${preset.amount})`);
      onLoggedExpense?.();
      window.dispatchEvent(new CustomEvent('lifeos-data-changed'));
    } catch (err) {
      toast(String(err), 'error');
    }
  };

  const savedByWaiting = useMemo(
    () => wishlist.filter((w) => w.status === 'skipped').reduce((acc, w) => acc + w.price_minor, 0),
    [wishlist],
  );

  const netSplitMinor = useMemo(
    () =>
      splits
        .filter((s) => !s.settled)
        .reduce((acc, s) => acc + (s.direction === 'owed_to_me' ? s.amount_minor : -s.amount_minor), 0),
    [splits],
  );

  return (
    <div className="space-y-4">
      {/* Quick Expense Preset Chips */}
      <div className="clay-card p-4 flex flex-wrap items-center gap-2">
        <span className="text-[12px] font-extrabold text-ink-secondary inline-flex items-center gap-1.5 mr-1">
          <Zap size={14} className="text-[#D89614]" /> Quick Log:
        </span>
        {QUICK_PRESETS.map((p) => (
          <button
            key={p.label}
            type="button"
            onClick={() => void quickLog(p)}
            className="clay-btn-secondary px-3 py-1.5 text-[12px] font-bold"
          >
            {p.label} · {currencySymbol}{p.amount}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Impulse Wishlist with Cooling-Off Timer */}
        <div className="clay-card p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Clock size={16} className="text-[#6B52D6]" />
              <h3 className="text-[15.5px] font-extrabold text-ink">Impulse Wishlist</h3>
            </div>
            {savedByWaiting > 0 && (
              <StatusPill color="mint" className="text-[10.5px]">
                Saved {formatMoney(savedByWaiting, currencySymbol)}
              </StatusPill>
            )}
          </div>
          <form
            className="grid grid-cols-1 sm:grid-cols-[1.4fr_0.8fr_0.7fr_auto] gap-2"
            onSubmit={async (e) => {
              e.preventDefault();
              const minor = parseMoneyToMinor(wishPrice);
              if (!wishName.trim() || minor <= 0) return;
              await saveWishlist([
                {
                  id: uid('wl'),
                  name: wishName.trim(),
                  price_minor: minor,
                  wait_hours: parseInt(wishHours || '48', 10),
                  added_at: new Date().toISOString(),
                  status: 'waiting',
                },
                ...wishlist,
              ]);
              setWishName('');
              setWishPrice('');
              toast('Parked on cooling-off timer!');
            }}
          >
            <input value={wishName} onChange={(e) => setWishName(e.target.value)} placeholder="Item name..." className="clay-input h-9 px-3 text-[12.5px]" />
            <input type="number" step="0.01" value={wishPrice} onChange={(e) => setWishPrice(e.target.value)} placeholder={`Price (${currencySymbol})`} className="clay-input h-9 px-2.5 text-[12.5px] tabular-nums" />
            <select value={wishHours} onChange={(e) => setWishHours(e.target.value)} className="clay-input h-9 px-2 text-[12px]">
              <option value="48">48h</option>
              <option value="168">7 days</option>
            </select>
            <button type="submit" className="clay-btn-primary h-9 px-3 text-[12px] font-bold inline-flex items-center justify-center">
              <Plus size={14} />
            </button>
          </form>

          <div className="space-y-2 max-h-48 overflow-y-auto">
            {wishlist.filter((w) => w.status === 'waiting').map((w) => {
              const elapsedHrs = (Date.now() - new Date(w.added_at).getTime()) / 3600000;
              const leftHrs = Math.max(0, Math.ceil(w.wait_hours - elapsedHrs));
              return (
                <div key={w.id} className="p-2.5 rounded-[12px] bg-canvas-alt/65 flex items-center justify-between gap-2 text-[12.5px]">
                  <div className="min-w-0">
                    <div className="font-extrabold text-ink truncate">{w.name} · {formatMoney(w.price_minor, currencySymbol)}</div>
                    <div className="text-[11px] text-ink-muted">{leftHrs === 0 ? 'Cooling-off complete!' : `${leftHrs}h remaining`}</div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        void saveWishlist(wishlist.map((x) => (x.id === w.id ? { ...x, status: 'skipped' } : x)));
                        toast(`Skipped! Saved ${formatMoney(w.price_minor, currencySymbol)}.`);
                      }}
                      className="clay-btn-secondary px-2.5 py-1 text-[10.5px] font-bold text-mint-dark"
                    >
                      Skip
                    </button>
                    <button
                      type="button"
                      onClick={() => void saveWishlist(wishlist.filter((x) => x.id !== w.id))}
                      className="text-ink-muted hover:text-[#A32D27] p-1"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Split Expenses ("Who Owes Whom") */}
        <div className="clay-card p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Users size={16} className="text-[#3B82D6]" />
              <h3 className="text-[15.5px] font-extrabold text-ink">Split Expenses (IOUs)</h3>
            </div>
            <StatusPill color={netSplitMinor >= 0 ? 'mint' : 'peach'} className="text-[10.5px]">
              Net: {netSplitMinor >= 0 ? '+' : '-'}{formatMoney(Math.abs(netSplitMinor), currencySymbol)}
            </StatusPill>
          </div>
          <form
            className="grid grid-cols-2 sm:grid-cols-4 gap-2"
            onSubmit={async (e) => {
              e.preventDefault();
              const minor = parseMoneyToMinor(spAmt);
              if (!spPerson.trim() || minor <= 0) return;
              await saveSplits([
                {
                  id: uid('sp'),
                  person: spPerson.trim(),
                  description: spDesc.trim() || 'Shared expense',
                  amount_minor: minor,
                  direction: spDir,
                  date: todayStr(),
                  settled: false,
                },
                ...splits,
              ]);
              setSpPerson('');
              setSpDesc('');
              setSpAmt('');
              toast('Split expense logged');
            }}
          >
            <input value={spPerson} onChange={(e) => setSpPerson(e.target.value)} placeholder="Person" className="clay-input h-9 px-2.5 text-[12px]" />
            <input value={spDesc} onChange={(e) => setSpDesc(e.target.value)} placeholder="For what?" className="clay-input h-9 px-2.5 text-[12px]" />
            <input type="number" step="0.01" value={spAmt} onChange={(e) => setSpAmt(e.target.value)} placeholder={currencySymbol} className="clay-input h-9 px-2.5 text-[12px] tabular-nums" />
            <div className="flex gap-1">
              <select value={spDir} onChange={(e) => setSpDir(e.target.value as 'owed_to_me' | 'i_owe')} className="clay-input h-9 px-1.5 text-[10.5px] font-bold flex-1 min-w-0">
                <option value="owed_to_me">Owes me</option>
                <option value="i_owe">I owe</option>
              </select>
              <button type="submit" className="clay-btn-primary h-9 px-2.5 text-[12px] font-bold shrink-0">
                <Plus size={14} />
              </button>
            </div>
          </form>

          <div className="space-y-1.5 max-h-48 overflow-y-auto">
            {splits.map((s) => (
              <div key={s.id} className={`p-2.5 rounded-[12px] flex items-center justify-between gap-2 text-[12px] ${s.settled ? 'bg-canvas-alt/35 opacity-60' : 'bg-canvas-alt/65'}`}>
                <div className="min-w-0">
                  <div className={`font-extrabold text-ink truncate ${s.settled ? 'line-through' : ''}`}>
                    {s.person} · {s.description}
                  </div>
                  <div className="text-[10.5px] text-ink-muted">
                    {s.direction === 'owed_to_me' ? 'Owes you' : 'You owe'} {formatMoney(s.amount_minor, currencySymbol)}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => void saveSplits(splits.map((x) => (x.id === s.id ? { ...x, settled: !x.settled } : x)))}
                    className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold inline-flex items-center gap-1 ${s.settled ? 'bg-mint-tint text-mint-dark' : 'bg-white text-ink-secondary'}`}
                  >
                    <CheckCircle2 size={11} /> {s.settled ? 'Settled' : 'Settle'}
                  </button>
                  <button type="button" onClick={() => void saveSplits(splits.filter((x) => x.id !== s.id))} className="text-ink-muted hover:text-[#A32D27] p-1">
                    <Trash2 size={12} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
