import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, Flame, Trash2, Check, Coffee, Repeat, Snowflake } from 'lucide-react';
import { api, isTauri, todayStr } from '@/services/api';
import { useAppStore } from '@/stores/appStore';
import { PASTEL_STYLES, type Habit, type PastelColor } from '@/types';
import { ColorPicker, ConfirmDialog, EmptyState, Modal, PageHeader, PastelBar, StatusPill } from '@/components/ui/Clay';
import { RoutineAndQuitPanel } from '@/components/RoutineAndQuitPanel';

export default function HabitsPage() {
  const { toast } = useAppStore();
  const [habits, setHabits] = useState<Habit[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Habit | null>(null);
  const [form, setForm] = useState({
    name: '',
    description: '',
    category: 'Health',
    habit_type: 'binary' as 'binary' | 'measurable',
    target_value: 1,
    unit: '',
    color: 'mint' as PastelColor,
    frequency: 'daily',
  });

  const loadHabits = useCallback(async () => {
    if (!isTauri()) return;
    try {
      setHabits(await api<Habit[]>('list_habits'));
    } catch (err) {
      toast(String(err), 'error');
    }
  }, [toast]);

  useEffect(() => {
    void loadHabits();
  }, [loadHabits]);

  const last7Days = useMemo(() => {
    const out: Array<{ iso: string; label: string }> = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      out.push({ iso, label: d.toLocaleDateString(undefined, { weekday: 'short' }).slice(0, 2) });
    }
    return out;
  }, []);

  const last28Days = useMemo(() => {
    const out: string[] = [];
    for (let i = 27; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
    }
    return out;
  }, []);

  const toggleDay = async (h: Habit, iso: string, forceRest = false) => {
    const cur = h.logs.find((l) => l.log_date === iso);
    const nextStatus = forceRest ? 'rest' : cur?.status === 'completed' ? 'missed' : 'completed';
    try {
      await api('log_habit', {
        habitId: h.id,
        logDate: iso,
        value: nextStatus === 'completed' ? h.target_value : 0,
        status: nextStatus,
      });
      await loadHabits();
      window.dispatchEvent(new CustomEvent('lifeos-data-changed'));
    } catch (err) {
      toast(String(err), 'error');
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api('create_habit', { input: form });
      toast('Habit created!');
      setModalOpen(false);
      setForm({ name: '', description: '', category: 'Health', habit_type: 'binary', target_value: 1, unit: '', color: 'mint', frequency: 'daily' });
      await loadHabits();
      window.dispatchEvent(new CustomEvent('lifeos-data-changed'));
    } catch (err) {
      toast(String(err), 'error');
    }
  };

  const today = todayStr();

  return (
    <div className="space-y-5 max-w-[1440px] mx-auto">
      <PageHeader
        title="Habit Tracker"
        subtitle="Gentle, consistent routines with streaks, rest days, and 28-day heatmaps"
        actions={
          <button onClick={() => setModalOpen(true)} className="clay-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-bold">
            <Plus size={16} /> New Habit
          </button>
        }
      />

      {habits.length === 0 ? (
        <div className="clay-card p-6">
          <EmptyState
            icon={Repeat}
            color="mint"
            title="Start building gentle habits"
            description="Track coding hours, DSA problems, reading, hydration, workouts — rest days protect your streak!"
            action={<button onClick={() => setModalOpen(true)} className="clay-btn-primary px-5 py-2 text-[13px] font-bold">Create First Habit</button>}
          />
        </div>
      ) : (
        <div className="space-y-4">
          {/* Weekly Checklist Grid */}
          <div className="clay-card p-5 overflow-x-auto">
            <h2 className="text-[16px] font-extrabold text-ink mb-3">Weekly Habit Grid</h2>
            <table className="w-full min-w-[640px] border-separate border-spacing-y-2">
              <thead>
                <tr className="text-[11.5px] font-bold text-ink-muted">
                  <th className="text-left pb-1">Habit</th>
                  {last7Days.map((d) => (
                    <th key={d.iso} className="text-center pb-1 w-12">
                      <span className={d.iso === today ? 'text-[#6B52D6]' : ''}>{d.label}</span>
                    </th>
                  ))}
                  <th className="text-center pb-1 w-24">Streak</th>
                  <th className="w-16" />
                </tr>
              </thead>
              <tbody>
                {habits.map((h) => {
                  const st = PASTEL_STYLES[h.color || 'mint'];
                  return (
                    <tr key={h.id}>
                      <td className="pr-3">
                        <div className="font-extrabold text-[14px] text-ink">{h.name}</div>
                        <div className="text-[11.5px] text-ink-muted">
                          {h.habit_type === 'measurable' ? `${h.target_value} ${h.unit}` : h.category} · {h.completion_rate_30d}% (30d)
                        </div>
                      </td>
                      {last7Days.map((d) => {
                        const log = h.logs.find((l) => l.log_date === d.iso);
                        const done = log?.status === 'completed';
                        const rest = log?.status === 'rest';
                        return (
                          <td key={d.iso} className="text-center">
                            <button
                              onClick={() => toggleDay(h, d.iso)}
                              onContextMenu={(e) => { e.preventDefault(); void toggleDay(h, d.iso, true); }}
                              title="Click to complete · Right-click for rest day"
                              className="w-9 h-9 rounded-[12px] mx-auto flex items-center justify-center transition-all hover:scale-105"
                              style={{
                                background: done ? st.accent : rest ? '#FEF3D4' : st.tint,
                                color: done ? '#FFFFFF' : rest ? '#7A5205' : st.text,
                                boxShadow: done ? 'var(--shadow-clay-icon)' : undefined,
                              }}
                            >
                              {done ? <Check size={16} strokeWidth={3} /> : rest ? <Coffee size={14} /> : null}
                            </button>
                          </td>
                        );
                      })}
                      <td className="text-center">
                        <StatusPill color="peach">
                          <Flame size={12} /> {h.current_streak}d (best {h.best_streak})
                        </StatusPill>
                      </td>
                      <td className="text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void toggleDay(h, today, true)}
                            title="Freeze / Rest Day for today (protects your streak)"
                            aria-label={`Freeze streak for ${h.name} today`}
                            className={`w-8 h-8 rounded-full inline-flex items-center justify-center transition-colors ${
                              h.logs.find((l) => l.log_date === today)?.status === 'rest'
                                ? 'bg-butter-tint text-butter-dark'
                                : 'hover:bg-sky-tint text-sky-dark'
                            }`}
                          >
                            <Snowflake size={14} />
                          </button>
                          <button onClick={() => setDeleteTarget(h)} className="w-8 h-8 rounded-full hover:bg-[#FDE6E4] inline-flex items-center justify-center text-[#A32D27]" aria-label="Delete habit">
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="text-[11.5px] text-ink-muted mt-2 inline-flex items-center gap-1.5">
              <Snowflake size={12} className="text-sky-dark" /> Tap the snowflake button (or right-click any day) to use a gentle Streak Freeze / Rest Day.
            </p>
          </div>

          {/* 28-Day Heatmaps */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {habits.map((h) => {
              const st = PASTEL_STYLES[h.color || 'mint'];
              return (
                <div key={h.id} className="clay-card p-4">
                  <div className="flex items-center justify-between mb-2.5">
                    <span className="font-extrabold text-[14.5px] text-ink">{h.name}</span>
                    <span className="text-[12px] font-bold" style={{ color: st.text }}>{h.completion_rate_30d}%</span>
                  </div>
                  <div className="mb-3"><PastelBar value={h.completion_rate_30d} color={h.color || 'mint'} /></div>
                  <div className="grid grid-cols-14 gap-1.5" style={{ gridTemplateColumns: 'repeat(14, minmax(0, 1fr))' }}>
                    {last28Days.map((iso) => {
                      const log = h.logs.find((l) => l.log_date === iso);
                      const done = log?.status === 'completed';
                      const rest = log?.status === 'rest';
                      return (
                        <button
                          key={iso}
                          title={`${iso}: ${log?.status || 'none'}`}
                          onClick={() => toggleDay(h, iso)}
                          className="aspect-square rounded-[6px] transition-transform hover:scale-110"
                          style={{ background: done ? st.accent : rest ? '#FCE29F' : '#F3EDE7' }}
                        />
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Create Habit">
        <form onSubmit={handleCreate} className="space-y-3.5">
          <div>
            <label className="block text-[12px] font-bold text-ink-secondary mb-1">Habit Name</label>
            <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g., Solve 2 DSA problems" className="clay-input w-full px-3.5 py-2.5 text-[14px]" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[12px] font-bold text-ink-secondary mb-1">Category</label>
              <input value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="clay-input w-full px-3 py-2 text-[13px]" />
            </div>
            <div>
              <label className="block text-[12px] font-bold text-ink-secondary mb-1">Type</label>
              <select value={form.habit_type} onChange={(e) => setForm({ ...form, habit_type: e.target.value as never })} className="clay-input w-full px-3 py-2 text-[13px]">
                <option value="binary">Checkmark (Yes/No)</option>
                <option value="measurable">Measurable target</option>
              </select>
            </div>
          </div>
          {form.habit_type === 'measurable' && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[12px] font-bold text-ink-secondary mb-1">Daily Target</label>
                <input type="number" min={1} value={form.target_value} onChange={(e) => setForm({ ...form, target_value: Number(e.target.value) })} className="clay-input w-full px-3 py-2 text-[13px]" />
              </div>
              <div>
                <label className="block text-[12px] font-bold text-ink-secondary mb-1">Unit</label>
                <input value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} placeholder="pages, hrs, mins" className="clay-input w-full px-3 py-2 text-[13px]" />
              </div>
            </div>
          )}
          <div>
            <label className="block text-[12px] font-bold text-ink-secondary mb-1.5">Color</label>
            <ColorPicker value={form.color} onChange={(color) => setForm({ ...form, color })} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="clay-btn-secondary px-4 py-2 text-[13px] font-bold">Cancel</button>
            <button type="submit" className="clay-btn-primary px-5 py-2 text-[13px] font-bold">Create Habit</button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={!!deleteTarget}
        title="Archive Habit"
        message={`Archive "${deleteTarget?.name}"?`}
        confirmLabel="Archive"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (deleteTarget) {
            await api('delete_habit', { id: deleteTarget.id });
            toast('Habit archived');
            setDeleteTarget(null);
            await loadHabits();
          }
        }}
      />
      <RoutineAndQuitPanel />
    </div>
  );
}
