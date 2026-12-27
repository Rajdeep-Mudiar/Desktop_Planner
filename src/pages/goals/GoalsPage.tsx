import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Plus, Mountain, Trash2, CheckCircle2, Circle, Flag, Sparkles, Edit3 } from 'lucide-react';
import { api, isTauri } from '@/services/api';
import { useAppStore } from '@/stores/appStore';
import type { Goal, PastelColor } from '@/types';
import { ColorPicker, ConfirmDialog, EmptyState, Modal, PageHeader, PastelBar, SquircleIcon, StatusPill } from '@/components/ui/Clay';

const CATEGORIES = ['Academic', 'Career', 'Programming', 'AI/ML', 'Health', 'Finance', 'Personal development', 'Relationships', 'Other'];
const HORIZONS = ['annual', 'quarterly', 'monthly', 'weekly', 'long_term'];

// Winding cream-stone trail waypoints matched directly to public/assets/goal-mountain.jpg
const TRAIL_POINTS: Array<[number, number]> = [
  [34.5, 80.5],
  [50.5, 76.5],
  [60.5, 70.0],
  [52.5, 62.5],
  [41.8, 57.5],
  [46.0, 50.5],
  [61.5, 45.8],
  [63.5, 39.2],
  [55.5, 33.5],
  [60.5, 28.0],
  [66.8, 22.0],
];

function pointAtProgress(progress: number): [number, number] {
  const clamped = Math.max(0, Math.min(100, progress)) / 100;
  const scaled = clamped * (TRAIL_POINTS.length - 1);
  const idx = Math.floor(scaled);
  const frac = scaled - idx;
  const a = TRAIL_POINTS[idx];
  const b = TRAIL_POINTS[Math.min(idx + 1, TRAIL_POINTS.length - 1)];
  return [a[0] + (b[0] - a[0]) * frac, a[1] + (b[1] - a[1]) * frac];
}

export default function GoalsPage() {
  const { settings, toast } = useAppStore();
  const [year, setYear] = useState<number>(parseInt(settings.planning_year || '2027', 10));
  const [goals, setGoals] = useState<Goal[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Goal | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Goal | null>(null);
  const [milestoneTitle, setMilestoneTitle] = useState('');

  const [form, setForm] = useState({
    title: '',
    description: '',
    category: 'Programming',
    horizon: 'annual',
    target_date: '',
    progress: 0,
    priority: 'medium',
    color: 'lavender' as PastelColor,
  });

  const loadGoals = useCallback(async () => {
    if (!isTauri()) return;
    try {
      const list = await api<Goal[]>('list_goals', { planningYear: year });
      setGoals(list);
      if (list.length > 0 && (!selectedId || !list.some((g) => g.id === selectedId))) {
        setSelectedId(list[0].id);
      }
    } catch (err) {
      toast(String(err), 'error');
    }
  }, [year, selectedId, toast]);

  useEffect(() => {
    void loadGoals();
  }, [loadGoals]);

  const selected = useMemo(() => goals.find((g) => g.id === selectedId) || null, [goals, selectedId]);
  const avgProgress = useMemo(
    () => (goals.length === 0 ? 0 : Math.round(goals.reduce((acc, g) => acc + g.progress, 0) / goals.length)),
    [goals],
  );
  const activeProgress = selected ? selected.progress : avgProgress;
  const [mx, my] = pointAtProgress(activeProgress);
  const reducedMotion = settings.reduced_motion === 'true';

  const openCreate = () => {
    setEditing(null);
    setForm({ title: '', description: '', category: 'Programming', horizon: 'annual', target_date: `${year}-12-31`, progress: 0, priority: 'medium', color: 'lavender' });
    setModalOpen(true);
  };

  const openEdit = (g: Goal) => {
    setEditing(g);
    setForm({
      title: g.title,
      description: g.description,
      category: g.category,
      horizon: g.horizon,
      target_date: g.target_date || '',
      progress: g.progress,
      priority: g.priority,
      color: g.color || 'lavender',
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editing) {
        await api('update_goal', { id: editing.id, input: { ...form, planning_year: year, status: editing.status } });
        toast('Goal updated');
      } else {
        const nid = await api<string>('create_goal', { input: { ...form, planning_year: year } });
        setSelectedId(nid);
        toast('Goal created!');
      }
      setModalOpen(false);
      await loadGoals();
      window.dispatchEvent(new CustomEvent('lifeos-data-changed'));
    } catch (err) {
      toast(String(err), 'error');
    }
  };

  const addMilestone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || !milestoneTitle.trim()) return;
    try {
      await api('add_goal_milestone', { goalId: selected.id, title: milestoneTitle.trim() });
      setMilestoneTitle('');
      await loadGoals();
    } catch (err) {
      toast(String(err), 'error');
    }
  };

  const toggleMilestone = async (id: string, completed: boolean) => {
    try {
      const pct = await api<number>('toggle_goal_milestone', { id, completed });
      if (pct >= 100) toast('Summit reached! Goal completed!');
      await loadGoals();
      window.dispatchEvent(new CustomEvent('lifeos-data-changed'));
    } catch (err) {
      toast(String(err), 'error');
    }
  };

  return (
    <div className="space-y-5 max-w-[1440px] mx-auto">
      <PageHeader
        title="Goals & Goal Mountain"
        subtitle={`Multi-year vision planning — viewing ${year}`}
        actions={
          <>
            <div className="flex items-center gap-1 bg-canvas-alt p-1 rounded-full">
              {[2026, 2027, 2028, 2029].map((y) => (
                <button
                  key={y}
                  onClick={() => setYear(y)}
                  className={`px-3 py-1 rounded-full text-[12px] font-extrabold transition-all ${year === y ? 'bg-white text-[#5B43C4] shadow-sm' : 'text-ink-muted hover:text-ink'}`}
                >
                  {y}
                </button>
              ))}
            </div>
            <button onClick={openCreate} className="clay-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-bold">
              <Plus size={16} /> New Goal
            </button>
          </>
        }
      />

      {/* Interactive Goal Mountain */}
      <section className="clay-card p-5 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2.5">
            <SquircleIcon icon={Mountain} color="mint" size="md" />
            <div>
              <h2 className="text-[16px] font-extrabold text-ink">
                {selected ? selected.title : `${year} Overall Climb`}
              </h2>
              <p className="text-[12px] text-ink-muted">
                Explorer position tied directly to live goal progress ({activeProgress}%)
              </p>
            </div>
          </div>
          {activeProgress >= 100 && (
            <StatusPill color="butter">
              <Sparkles size={13} /> Summit Unlocked!
            </StatusPill>
          )}
        </div>

        <div className="relative w-full aspect-[16/9] max-h-[380px] rounded-[20px] overflow-hidden" style={{ boxShadow: 'var(--shadow-clay-inset)' }}>
          <img src="/assets/goal-mountain.jpg" alt="Pastel 3D Goal Mountain" className="w-full h-full object-cover select-none" />
          {/* Milestone cairn dots */}
          {selected?.milestones.map((m, i) => {
            const pct = ((i + 1) / (selected.milestones.length + 1)) * 100;
            const [px, py] = pointAtProgress(pct);
            return (
              <div
                key={m.id}
                title={`${m.title}${m.completed ? ' (Completed)' : ''}`}
                className="absolute -translate-x-1/2 -translate-y-1/2 w-5 h-5 rounded-full flex items-center justify-center border-2 border-white shadow-md"
                style={{
                  left: `${px}%`,
                  top: `${py}%`,
                  background: m.completed ? '#3DA56D' : '#FFFFFF',
                  color: m.completed ? '#FFFFFF' : '#6B52D6',
                }}
              >
                <Flag size={10} />
              </div>
            );
          })}
          {/* Animated Explorer Character */}
          <motion.div
            animate={{ left: `${mx}%`, top: `${my}%` }}
            transition={reducedMotion ? { duration: 0 } : { type: 'spring', stiffness: 110, damping: 18 }}
            className="absolute -translate-x-1/2 -translate-y-full z-10 pointer-events-none"
          >
            <div className="flex flex-col items-center">
              <div
                className="px-2 py-0.5 rounded-full text-[11px] font-extrabold text-white mb-1 whitespace-nowrap"
                style={{ background: '#6B52D6', boxShadow: '0 4px 10px rgba(35,29,54,0.28)' }}
              >
                {activeProgress}%
              </div>
              <div
                className="w-8 h-8 rounded-full border-[3px] border-white flex items-center justify-center text-white"
                style={{ background: 'linear-gradient(145deg, #F2A58A, #E07A57)', boxShadow: '0 6px 14px rgba(35,29,54,0.3)' }}
              >
                <Sparkles size={14} />
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* Goals Grid + Selected Detail */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 space-y-3">
          {goals.length === 0 ? (
            <div className="clay-card p-6">
              <EmptyState
                icon={Mountain}
                title={`No goals set for ${year}`}
                description="Add an annual, quarterly, monthly, or weekly goal to begin your climb."
                action={
                  <button onClick={openCreate} className="clay-btn-primary px-5 py-2 text-[13px] font-bold">
                    Create Your First Goal
                  </button>
                }
              />
            </div>
          ) : (
            goals.map((g) => (
              <div
                key={g.id}
                onClick={() => setSelectedId(g.id)}
                className={`clay-card clay-card-hover p-4 cursor-pointer transition-all ${
                  selectedId === g.id ? 'ring-2 ring-[#6B52D6]/60' : ''
                }`}
              >
                <div className="flex items-start justify-between gap-3 mb-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-[15px] font-extrabold text-ink">{g.title}</h3>
                      <StatusPill color={g.color || 'lavender'}>{g.category}</StatusPill>
                      <StatusPill color={g.status === 'completed' ? 'mint' : 'sky'}>{g.horizon}</StatusPill>
                    </div>
                    {g.description && <p className="text-[12.5px] text-ink-secondary mt-1">{g.description}</p>}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        openEdit(g);
                      }}
                      className="w-8 h-8 rounded-full hover:bg-lavender-tint flex items-center justify-center text-ink-secondary"
                      aria-label="Edit goal"
                    >
                      <Edit3 size={15} />
                    </button>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setDeleteTarget(g);
                      }}
                      className="w-8 h-8 rounded-full hover:bg-[#FDE6E4] flex items-center justify-center text-[#A32D27]"
                      aria-label="Delete goal"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <div className="flex-1">
                    <PastelBar value={g.progress} color={g.color || 'lavender'} height={9} />
                  </div>
                  <span className="text-[13px] font-extrabold text-ink tabular-nums w-10 text-right">{g.progress}%</span>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Milestones Panel */}
        <div className="clay-card p-5 h-fit">
          <h3 className="text-[16px] font-extrabold text-ink mb-1">Milestones</h3>
          <p className="text-[12px] text-ink-muted mb-4">
            {selected ? selected.title : 'Select a goal to manage milestones'}
          </p>
          {selected ? (
            <>
              <form onSubmit={addMilestone} className="flex gap-2 mb-4">
                <input
                  value={milestoneTitle}
                  onChange={(e) => setMilestoneTitle(e.target.value)}
                  placeholder="Add milestone step..."
                  className="clay-input flex-1 px-3 py-2 text-[13px]"
                />
                <button type="submit" className="clay-btn-primary px-3.5 py-2 text-[12.5px] font-bold">
                  Add
                </button>
              </form>
              <div className="space-y-2">
                {selected.milestones.length === 0 ? (
                  <p className="text-[12.5px] text-ink-muted py-3">No milestones yet. Checking off milestones automatically updates goal progress!</p>
                ) : (
                  selected.milestones.map((m) => (
                    <div key={m.id} className="flex items-center gap-2.5 p-2.5 rounded-[12px] bg-canvas-alt/70">
                      <button onClick={() => toggleMilestone(m.id, !m.completed)} className="shrink-0">
                        {m.completed ? <CheckCircle2 size={18} className="text-[#3DA56D]" /> : <Circle size={18} className="text-ink-muted" />}
                      </button>
                      <span className={`text-[13px] font-bold flex-1 ${m.completed ? 'line-through text-ink-muted' : 'text-ink'}`}>{m.title}</span>
                      <button
                        onClick={async () => {
                          await api('delete_goal_milestone', { id: m.id });
                          await loadGoals();
                        }}
                        className="text-ink-muted hover:text-[#A32D27]"
                        aria-label="Delete milestone"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </>
          ) : (
            <p className="text-[12.5px] text-ink-muted py-6 text-center">No goal selected.</p>
          )}
        </div>
      </div>

      {/* Create/Edit Modal */}
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Goal' : 'Create Goal'}>
        <form onSubmit={handleSave} className="space-y-3.5">
          <div>
            <label className="block text-[12px] font-bold text-ink-secondary mb-1">Goal Title</label>
            <input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="clay-input w-full px-3.5 py-2.5 text-[14px]" />
          </div>
          <div>
            <label className="block text-[12px] font-bold text-ink-secondary mb-1">Description</label>
            <textarea rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="clay-input w-full px-3.5 py-2 text-[13.5px]" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[12px] font-bold text-ink-secondary mb-1">Category</label>
              <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="clay-input w-full px-3 py-2 text-[13px]">
                {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-[12px] font-bold text-ink-secondary mb-1">Horizon</label>
              <select value={form.horizon} onChange={(e) => setForm({ ...form, horizon: e.target.value })} className="clay-input w-full px-3 py-2 text-[13px]">
                {HORIZONS.map((h) => <option key={h} value={h}>{h.replace('_', ' ')}</option>)}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[12px] font-bold text-ink-secondary mb-1">Target Date</label>
              <input type="date" value={form.target_date} onChange={(e) => setForm({ ...form, target_date: e.target.value })} className="clay-input w-full px-3 py-2 text-[13px]" />
            </div>
            <div>
              <label className="block text-[12px] font-bold text-ink-secondary mb-1">Progress: {form.progress}%</label>
              <input type="range" min={0} max={100} value={form.progress} onChange={(e) => setForm({ ...form, progress: Number(e.target.value) })} className="w-full accent-[#6B52D6]" />
            </div>
          </div>
          <div>
            <label className="block text-[12px] font-bold text-ink-secondary mb-1.5">Color Theme</label>
            <ColorPicker value={form.color} onChange={(color) => setForm({ ...form, color })} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="clay-btn-secondary px-4 py-2 text-[13px] font-bold">Cancel</button>
            <button type="submit" className="clay-btn-primary px-5 py-2 text-[13px] font-bold">{editing ? 'Update Goal' : 'Create Goal'}</button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={!!deleteTarget}
        title="Delete Goal"
        message={`Remove "${deleteTarget?.title}"? Its milestones will be hidden with it.`}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (deleteTarget) {
            await api('delete_goal', { id: deleteTarget.id });
            toast('Goal deleted');
            setDeleteTarget(null);
            await loadGoals();
            window.dispatchEvent(new CustomEvent('lifeos-data-changed'));
          }
        }}
      />
    </div>
  );
}
