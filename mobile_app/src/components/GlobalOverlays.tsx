import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Search,
  Plus,
  CheckSquare,
  Target,
  FileText,
  FolderKanban,
  Calendar,
  Sparkles,
  Lock,
  CheckCircle2,
  AlertCircle,
  Info,
  X,
  Droplets,
  Timer,
  Sunrise,
  Moon,
  BarChart3,
  Wifi,
} from 'lucide-react';
import { useAppStore } from '@/stores/appStore';
import { api, parseMoneyToMinor, todayStr } from '@/services/api';
import { parseNaturalTask } from '@/services/nlpParser';
import { Modal, StatusPill } from '@/components/ui/Clay';
import { DailyRitualModal } from '@/components/DailyRitualModal';
import { WeeklyReviewModal } from '@/components/WeeklyReviewModal';
import { getAllSearchNavItems } from '@/components/ui/navigation';

export function GlobalSearchModal() {
  const { settings, searchOpen, setSearchOpen, setQuickAddOpen, toast } = useAppStore();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Array<{ type: string; id: string; title: string; subtitle: string; route: string }>>([]);
  const [busy, setBusy] = useState(false);
  const [ritualMode, setRitualMode] = useState<'morning' | 'evening' | null>(null);
  const [weeklyOpen, setWeeklyOpen] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    const onRitual = (e: Event) => {
      const detail = (e as CustomEvent<{ mode?: 'morning' | 'evening' }>).detail;
      setRitualMode(detail?.mode === 'evening' ? 'evening' : 'morning');
    };
    const onWeekly = () => setWeeklyOpen(true);
    window.addEventListener('lifeos-open-ritual', onRitual);
    window.addEventListener('lifeos-open-weekly-review', onWeekly);
    return () => {
      window.removeEventListener('lifeos-open-ritual', onRitual);
      window.removeEventListener('lifeos-open-weekly-review', onWeekly);
    };
  }, []);

  useEffect(() => {
    if (!searchOpen) {
      setQuery('');
      setResults([]);
      return;
    }
    const timer = window.setTimeout(async () => {
      const trimmed = query.trim();
      if (!trimmed || trimmed.startsWith('>')) {
        setResults([]);
        return;
      }
      setBusy(true);
      try {
        const res = await api<typeof results>('global_search', { query: trimmed });
        setResults(res);
      } catch {
        setResults([]);
      } finally {
        setBusy(false);
      }
    }, 180);
    return () => window.clearTimeout(timer);
  }, [query, searchOpen]);

  const quickActions = [
    {
      id: 'add-task',
      label: 'Add task',
      hint: 'Open Quick Capture',
      icon: Plus,
      run: () => {
        setSearchOpen(false);
        setQuickAddOpen(true);
      },
    },
    {
      id: 'water-250',
      label: 'Log 250 ml water',
      hint: 'Instant hydration log',
      icon: Droplets,
      run: async () => {
        setSearchOpen(false);
        try {
          await api('add_water_log', { logDate: todayStr(), amountMl: 250 });
          window.dispatchEvent(new CustomEvent('lifeos-data-changed'));
          toast('Logged +250 ml water!');
        } catch (err) {
          toast(String(err), 'error');
        }
      },
    },
    {
      id: 'focus-25',
      label: 'Start 25m focus session',
      hint: 'Open Focus Mode',
      icon: Timer,
      run: () => {
        setSearchOpen(false);
        navigate('/focus');
      },
    },
    {
      id: 'morning-ritual',
      label: 'Morning Kickoff',
      hint: 'Mood, Top 3 & intention',
      icon: Sunrise,
      run: () => {
        setSearchOpen(false);
        setRitualMode('morning');
      },
    },
    {
      id: 'evening-ritual',
      label: 'Evening Wind-Down',
      hint: 'Wrap up tasks & gratitude',
      icon: Moon,
      run: () => {
        setSearchOpen(false);
        setRitualMode('evening');
      },
    },
    {
      id: 'weekly-review',
      label: 'Weekly Review',
      hint: '7-day visual recap',
      icon: BarChart3,
      run: () => {
        setSearchOpen(false);
        setWeeklyOpen(true);
      },
    },
    {
      id: 'wifi-sync',
      label: 'Open Wi-Fi Sync',
      hint: 'Pair or sync devices',
      icon: Wifi,
      run: () => {
        setSearchOpen(false);
        navigate('/settings?tab=sync');
      },
    },
  ];

  const isCommandMode = query.trim().startsWith('>');
  const cmdFilter = isCommandMode ? query.trim().slice(1).trim().toLowerCase() : '';
  const visibleActions = quickActions.filter(
    (a) => !cmdFilter || a.label.toLowerCase().includes(cmdFilter) || a.hint.toLowerCase().includes(cmdFilter),
  );

  const searchLower = !isCommandMode ? query.trim().toLowerCase() : '';
  const navMatches = searchLower
    ? getAllSearchNavItems(settings.gamification_enabled !== 'false').filter(
        (n) =>
          n.label.toLowerCase().includes(searchLower) ||
          n.breadcrumb.toLowerCase().includes(searchLower) ||
          n.keywords.includes(searchLower),
      )
    : [];

  const iconFor = (t: string) => {
    switch (t) {
      case 'task': return <CheckSquare size={15} />;
      case 'goal': return <Target size={15} />;
      case 'note': return <FileText size={15} />;
      case 'project': return <FolderKanban size={15} />;
      default: return <Calendar size={15} />;
    }
  };

  return (
    <>
      <Modal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        title="Search & Command Palette"
        subtitle='Search records locally or type ">" for instant actions'
        maxWidth="max-w-xl"
      >
        <div className="relative mb-4">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-muted" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder='Search tasks/notes or type "> water"...'
            className="clay-input w-full pl-10 pr-4 py-2.5 text-[14px]"
          />
        </div>

        {(isCommandMode || !query.trim()) && (
          <div className="space-y-1 mb-3">
            <div className="text-[10.5px] font-extrabold uppercase tracking-wider text-ink-muted px-1 mb-1">
              Quick Actions
            </div>
            {visibleActions.map((act) => {
              const Icon = act.icon;
              return (
                <button
                  key={act.id}
                  type="button"
                  onClick={() => void act.run()}
                  className="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-[14px] hover:bg-lavender-tint transition-colors text-left"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-7 h-7 rounded-[9px] bg-lavender-tint text-lavender-dark flex items-center justify-center shrink-0">
                      <Icon size={14} />
                    </span>
                    <div className="min-w-0">
                      <div className="text-[13px] font-bold text-ink truncate">{act.label}</div>
                      <div className="text-[11px] text-ink-muted truncate">{act.hint}</div>
                    </div>
                  </div>
                  <StatusPill color="lavender" className="text-[10px]">Run</StatusPill>
                </button>
              );
            })}
          </div>
        )}

        {navMatches.length > 0 && (
          <div className="space-y-1 mb-3">
            <div className="text-[10.5px] font-extrabold uppercase tracking-wider text-ink-muted px-1 mb-1">
              Pages &amp; Tabs
            </div>
            {navMatches.slice(0, 6).map((nav) => {
              const Icon = nav.icon;
              return (
                <button
                  key={nav.id}
                  type="button"
                  onClick={() => {
                    setSearchOpen(false);
                    navigate(nav.to);
                  }}
                  className="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-[14px] hover:bg-lavender-tint transition-colors text-left"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-7 h-7 rounded-[9px] bg-lavender-tint text-lavender-dark flex items-center justify-center shrink-0">
                      <Icon size={14} />
                    </span>
                    <div className="min-w-0">
                      <div className="text-[13px] font-bold text-ink truncate">{nav.label}</div>
                      <div className="text-[11px] text-ink-muted truncate">{nav.breadcrumb}</div>
                    </div>
                  </div>
                  <StatusPill color="mint" className="text-[10px]">Jump</StatusPill>
                </button>
              );
            })}
          </div>
        )}

        {busy && <p className="text-[12.5px] text-ink-muted text-center py-4">Searching local database...</p>}
        {!busy && query.trim() && !isCommandMode && results.length === 0 && navMatches.length === 0 && (
          <p className="text-[13px] text-ink-muted text-center py-6">No matching local records found.</p>
        )}
        {results.length > 0 && (
          <div className="space-y-1.5 max-h-72 overflow-y-auto">
            {results.map((r) => (
              <button
                key={`${r.type}-${r.id}`}
                onClick={() => {
                  setSearchOpen(false);
                  navigate(r.route);
                }}
                className="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-[14px] hover:bg-lavender-tint transition-colors text-left"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="text-lavender-dark">{iconFor(r.type)}</span>
                  <div className="min-w-0">
                    <div className="text-[13.5px] font-bold text-ink truncate">{r.title}</div>
                    <div className="text-[11.5px] text-ink-muted truncate">{r.subtitle}</div>
                  </div>
                </div>
                <StatusPill color={r.type === 'task' ? 'lavender' : r.type === 'goal' ? 'blush' : r.type === 'note' ? 'sky' : 'mint'}>
                  {r.type}
                </StatusPill>
              </button>
            ))}
          </div>
        )}
      </Modal>

      <DailyRitualModal
        open={ritualMode !== null}
        mode={ritualMode || 'morning'}
        onClose={() => setRitualMode(null)}
      />
      <WeeklyReviewModal open={weeklyOpen} onClose={() => setWeeklyOpen(false)} />
    </>
  );
}

export function QuickAddModal() {
  const { quickAddOpen, setQuickAddOpen, toast } = useAppStore();
  const [kind, setKind] = useState<'task' | 'goal' | 'note' | 'expense'>('task');
  const [title, setTitle] = useState('');
  const [extra, setExtra] = useState('');
  const [dueDate, setDueDate] = useState(todayStr());
  const [estimatedMinutes, setEstimatedMinutes] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    try {
      if (kind === 'task') {
        const parsed = parseNaturalTask(title.trim());
        const parsedEst = parseInt(estimatedMinutes, 10);
        const finalEst = Number.isFinite(parsedEst) && parsedEst > 0 ? parsedEst : parsed.estimated_minutes;
        await api('create_task', {
          input: {
            title: parsed.title,
            priority: parsed.priority || 'medium',
            category: parsed.category || 'Personal',
            due_date: parsed.due_date || dueDate,
            due_time: parsed.due_time || null,
            estimated_minutes: finalEst || null,
            status: 'todo',
          },
        });
        toast(parsed.due_time || parsed.category || parsed.priority ? 'Smart task captured!' : 'Task captured!');
      } else if (kind === 'goal') {
        await api('create_goal', {
          input: { title: title.trim(), category: 'Personal development', horizon: 'annual', planning_year: 2027, target_date: dueDate, color: 'blush' },
        });
        toast('Goal created!');
      } else if (kind === 'note') {
        await api('upsert_note', { title: title.trim(), content: extra || '' });
        toast('Note saved!');
      } else if (kind === 'expense') {
        const fin = await api<{ accounts: Array<{ id: string }> }>('get_finance_overview');
        const acctId = fin.accounts[0]?.id;
        if (!acctId) throw new Error('Create a financial account first');
        await api('create_transaction', {
          input: {
            account_id: acctId,
            tx_type: 'expense',
            category: 'Personal',
            amount_minor: parseMoneyToMinor(extra || '0'),
            tx_date: dueDate,
            merchant: title.trim(),
          },
        });
        toast('Expense logged!');
      }
      setTitle('');
      setExtra('');
      setEstimatedMinutes('');
      setQuickAddOpen(false);
      window.dispatchEvent(new CustomEvent('lifeos-data-changed'));
    } catch (err) {
      toast(String(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={quickAddOpen} onClose={() => setQuickAddOpen(false)} title="Quick Capture" subtitle="Save directly to your local SQLite database">
      <div className="flex flex-wrap gap-2 mb-4">
        {(['task', 'goal', 'note', 'expense'] as const).map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => setKind(k)}
            className={`px-3.5 py-1.5 rounded-full text-[12.5px] font-bold capitalize transition-all ${kind === k ? 'clay-btn-primary' : 'clay-btn-secondary'}`}
          >
            {k}
          </button>
        ))}
      </div>
      <form onSubmit={handleSubmit} className="space-y-3.5">
        <div>
          <label className="block text-[12px] font-bold text-ink-secondary mb-1">
            {kind === 'expense' ? 'Merchant / Description' : 'Title'}
          </label>
          <input
            autoFocus
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={
              kind === 'task'
                ? 'e.g., Submit OS lab tomorrow 6pm 45m #academics high'
                : kind === 'expense'
                ? 'e.g., Coffee & lunch'
                : 'Enter title...'
            }
            className="clay-input w-full px-3.5 py-2.5 text-[14px]"
          />
          {kind === 'task' && title.trim() && (() => {
            const p = parseNaturalTask(title);
            const chips = [
              p.due_date ? `Date: ${p.due_date}` : null,
              p.due_time ? `Time: ${p.due_time}` : null,
              p.estimated_minutes ? `${p.estimated_minutes}m` : null,
              p.category ? `#${p.category}` : null,
              p.priority ? `Priority: ${p.priority}` : null,
            ].filter(Boolean) as string[];
            if (chips.length === 0) return null;
            return (
              <div className="flex flex-wrap gap-1.5 mt-2">
                {chips.map((c) => (
                  <StatusPill key={c} color="lavender" className="text-[10.5px]">
                    {c}
                  </StatusPill>
                ))}
              </div>
            );
          })()}
        </div>
        {kind === 'note' && (
          <div>
            <label className="block text-[12px] font-bold text-ink-secondary mb-1">Quick Note Body (Markdown)</label>
            <textarea
              rows={3}
              value={extra}
              onChange={(e) => setExtra(e.target.value)}
              placeholder="Write your thoughts..."
              className="clay-input w-full px-3.5 py-2.5 text-[13.5px] resize-none"
            />
          </div>
        )}
        {kind === 'expense' && (
          <div>
            <label className="block text-[12px] font-bold text-ink-secondary mb-1">Amount</label>
            <input
              required
              value={extra}
              onChange={(e) => setExtra(e.target.value)}
              placeholder="e.g., 250.00"
              className="clay-input w-full px-3.5 py-2.5 text-[14px] font-mono"
            />
          </div>
        )}
        {kind !== 'note' && (
          <div className={kind === 'task' ? 'grid grid-cols-1 sm:grid-cols-2 gap-3' : ''}>
            <div>
              <label className="block text-[12px] font-bold text-ink-secondary mb-1">Date</label>
              <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="clay-input w-full px-3.5 py-2.5 text-[13.5px]" />
            </div>
            {kind === 'task' && (
              <div>
                <label className="block text-[12px] font-bold text-ink-secondary mb-1">Est. Time (min, optional)</label>
                <input
                  type="number"
                  min={1}
                  max={1440}
                  value={estimatedMinutes}
                  onChange={(e) => setEstimatedMinutes(e.target.value)}
                  placeholder="e.g., 45"
                  className="clay-input w-full px-3.5 py-2.5 text-[13.5px] tabular-nums"
                />
              </div>
            )}
          </div>
        )}
        <div className="flex justify-end gap-2.5 pt-2">
          <button type="button" onClick={() => setQuickAddOpen(false)} className="clay-btn-secondary px-4 py-2 text-[13px] font-bold">
            Cancel
          </button>
          <button type="submit" disabled={saving} className="clay-btn-primary inline-flex items-center gap-1.5 px-5 py-2 text-[13px] font-bold">
            <Plus size={15} /> {saving ? 'Saving...' : 'Save'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function ToastStack() {
  const { toasts, dismissToast } = useAppStore();
  if (toasts.length === 0) return null;
  return (
    <div className="fixed left-4 right-4 sm:left-auto sm:right-5 bottom-[max(1.25rem,calc(env(safe-area-inset-bottom)+1rem))] z-[60] flex flex-col gap-2 sm:max-w-sm">
      {toasts.map((t) => (
        <div
          key={t.id}
          className="clay-card px-4 py-3 flex items-center gap-2.5 text-[13px] font-bold leading-snug"
          style={{
            background: t.tone === 'error' ? '#FDE6E4' : t.tone === 'info' ? '#E8F2FE' : '#E6F6EC',
            color: t.tone === 'error' ? '#A32D27' : t.tone === 'info' ? '#1E5394' : '#1F6B43',
          }}
        >
          {t.tone === 'error' ? <AlertCircle size={16} /> : t.tone === 'info' ? <Info size={16} /> : <CheckCircle2 size={16} />}
          <span className="flex-1">{t.message}</span>
          {t.action && (
            <button
              type="button"
              onClick={() => {
                void t.action?.onClick();
                dismissToast(t.id);
              }}
              className="px-2.5 py-0.5 rounded-full text-[11.5px] font-extrabold bg-white/85 hover:bg-white transition-colors shrink-0"
              style={{ color: '#5B43C4', boxShadow: '0 2px 6px rgba(74,58,112,0.12)' }}
            >
              {t.action.label}
            </button>
          )}
          <button onClick={() => dismissToast(t.id)} aria-label="Dismiss toast" className="opacity-70 hover:opacity-100">
            <X size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}

export function AppLockOverlay() {
  const { isLocked, setLocked, toast } = useAppStore();
  const [pin, setPin] = useState('');
  const [err, setErr] = useState('');

  if (!isLocked) return null;

  const unlock = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api('unlock_app', { passphrase: pin });
      setPin('');
      setErr('');
      setLocked(false);
      toast('LIFE OS unlocked');
    } catch {
      setErr('Incorrect passphrase. Please try again.');
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-6" style={{ background: 'linear-gradient(145deg, #EFEAFD, #FBF7F3 55%, #FCEBE3)' }}>
      <form onSubmit={unlock} className="clay-card p-8 w-full max-w-sm text-center" style={{ borderRadius: 28 }}>
        <div className="w-16 h-16 rounded-[20px] mx-auto mb-4 flex items-center justify-center" style={{ background: '#EFEAFD', color: '#6B52D6', boxShadow: 'var(--shadow-clay-icon)' }}>
          <Lock size={28} />
        </div>
        <h2 className="text-[22px] font-extrabold text-ink mb-1">LIFE OS Locked</h2>
        <p className="text-[13px] text-ink-muted mb-5">Enter your local passphrase to resume.</p>
        <input
          autoFocus
          type="password"
          value={pin}
          onChange={(e) => setPin(e.target.value)}
          placeholder="Passphrase"
          className="clay-input w-full px-4 py-2.5 text-[14px] text-center mb-2"
        />
        {err && <p className="text-[12px] font-bold text-[#A32D27] mb-3">{err}</p>}
        <button type="submit" className="clay-btn-primary w-full py-2.5 text-[14px] font-bold inline-flex items-center justify-center gap-2 mt-2">
          <Sparkles size={15} /> Unlock Workspace
        </button>
      </form>
    </div>
  );
}
