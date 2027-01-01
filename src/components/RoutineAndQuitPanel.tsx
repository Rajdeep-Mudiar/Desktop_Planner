import React, { useEffect, useState } from 'react';
import { Check, Pause, Play, Plus, ShieldCheck, Timer, Trash2, X } from 'lucide-react';
import { todayStr } from '@/services/api';
import { DEFAULT_ROUTINES, useSyncedList, uid, type QuitHabit, type RoutineDef } from '@/services/extraStore';
import { useAppStore } from '@/stores/appStore';
import { Modal, StatusPill } from '@/components/ui/Clay';

function daysSince(ymd: string): number {
  const [ty, tm, td] = todayStr().split('-').map(Number);
  const [y, m, d] = ymd.split('-').map(Number);
  if ([y, m, d].some(Number.isNaN)) return 0;
  return Math.max(0, Math.round((new Date(ty, tm - 1, td).getTime() - new Date(y, m - 1, d).getTime()) / 86400000));
}

export function RoutineAndQuitPanel() {
  const { settings, toast } = useAppStore();
  const sym = settings.currency_symbol || '₹';
  const [routines] = useSyncedList<RoutineDef>('ext_routines_json', DEFAULT_ROUTINES);
  const [activeRoutine, setActiveRoutine] = useState<RoutineDef | null>(null);
  const [stepIdx, setStepIdx] = useState(0);
  const [secsLeft, setSecsLeft] = useState(0);
  const [running, setRunning] = useState(false);

  const [quits, saveQuits] = useSyncedList<QuitHabit>('ext_quit_habits_json', []);
  const [quitModal, setQuitModal] = useState(false);
  const [qForm, setQForm] = useState({ name: '', start_date: todayStr(), money: '0', minutes: '30' });

  useEffect(() => {
    if (!running || !activeRoutine) return;
    const id = window.setInterval(() => {
      setSecsLeft((s) => {
        if (s <= 1) {
          setRunning(false);
          toast(`Completed: ${activeRoutine.steps[stepIdx]?.label}!`);
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [running, activeRoutine, stepIdx, toast]);

  const startRoutine = (rt: RoutineDef) => {
    setActiveRoutine(rt);
    setStepIdx(0);
    setSecsLeft((rt.steps[0]?.minutes || 5) * 60);
    setRunning(false);
  };

  const nextStep = () => {
    if (!activeRoutine) return;
    if (stepIdx + 1 >= activeRoutine.steps.length) {
      toast(`Finished "${activeRoutine.name}"!`);
      setActiveRoutine(null);
      setRunning(false);
      return;
    }
    const ni = stepIdx + 1;
    setStepIdx(ni);
    setSecsLeft((activeRoutine.steps[ni]?.minutes || 5) * 60);
    setRunning(false);
  };

  const addQuit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!qForm.name.trim()) return;
    await saveQuits([
      ...quits,
      {
        id: uid('qh'),
        name: qForm.name.trim(),
        start_date: qForm.start_date,
        saved_per_day_money: Math.max(0, parseFloat(qForm.money) || 0),
        saved_per_day_minutes: Math.max(0, parseInt(qForm.minutes || '0', 10)),
      },
    ]);
    setQForm({ name: '', start_date: todayStr(), money: '0', minutes: '30' });
    setQuitModal(false);
    toast('Tracking saved time & money!');
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      {/* Guided Routine Runner */}
      <div className="clay-card p-4 sm:p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Timer size={17} className="text-[#6B52D6]" />
          <h2 className="text-[16px] font-extrabold text-ink">Routine Runner</h2>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {routines.map((rt) => {
            const totalMin = rt.steps.reduce((acc, s) => acc + s.minutes, 0);
            return (
              <button
                key={rt.id}
                type="button"
                onClick={() => startRoutine(rt)}
                className="p-3.5 rounded-[14px] bg-canvas-alt/65 hover:bg-lavender-tint/60 text-left transition-colors space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13.5px] font-extrabold text-ink">{rt.name}</span>
                  <StatusPill color="lavender" className="text-[10.5px]">{totalMin}m</StatusPill>
                </div>
                <div className="text-[11.5px] text-ink-muted">{rt.steps.length} guided steps</div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Quit-Habit Savings Counter */}
      <div className="clay-card p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck size={17} className="text-[#1F6B43]" />
            <h2 className="text-[16px] font-extrabold text-ink">Cut-Back Savings Counter</h2>
          </div>
          <button type="button" onClick={() => setQuitModal(true)} className="clay-btn-secondary px-3 py-1 text-[11.5px] font-bold inline-flex items-center gap-1">
            <Plus size={13} /> Track
          </button>
        </div>

        {quits.length === 0 ? (
          <div className="rounded-[14px] border border-dashed border-[rgba(61,165,109,0.28)] bg-canvas-alt/40 px-4 py-5 text-center text-[12px] font-semibold text-ink-muted">
            Track cutting back on doomscrolling, junk food, or impulse coffee — watch time &amp; {sym} saved climb.
          </div>
        ) : (
          <div className="space-y-2">
            {quits.map((q) => {
              const d = daysSince(q.start_date);
              const hrs = ((d * q.saved_per_day_minutes) / 60).toFixed(1);
              const money = Math.round(d * q.saved_per_day_money);
              return (
                <div key={q.id} className="p-3 rounded-[14px] bg-mint-tint/50 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[13px] font-extrabold text-ink truncate">{q.name}</div>
                    <div className="text-[11px] font-bold text-mint-dark">
                      {d}d · {hrs}h saved{money > 0 ? ` · ${sym}${money} saved` : ''}
                    </div>
                  </div>
                  <button type="button" onClick={() => void saveQuits(quits.filter((x) => x.id !== q.id))} className="text-ink-muted hover:text-[#A32D27] p-1">
                    <Trash2 size={13} />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Active Routine Modal */}
      <Modal
        open={!!activeRoutine}
        onClose={() => { setActiveRoutine(null); setRunning(false); }}
        title={activeRoutine?.name || 'Routine'}
        subtitle={activeRoutine ? `Step ${stepIdx + 1} of ${activeRoutine.steps.length}` : ''}
        maxWidth="max-w-sm"
      >
        {activeRoutine && (
          <div className="space-y-4 text-center">
            <div className="text-[16px] font-extrabold text-ink">{activeRoutine.steps[stepIdx]?.label}</div>
            <div className="text-[44px] font-extrabold text-lavender-dark tabular-nums">
              {String(Math.floor(secsLeft / 60)).padStart(2, '0')}:{String(secsLeft % 60).padStart(2, '0')}
            </div>
            <div className="flex justify-center gap-2">
              <button type="button" onClick={() => setRunning((v) => !v)} className="clay-btn-primary px-5 py-2 text-[13px] font-bold inline-flex items-center gap-1.5">
                {running ? <Pause size={15} /> : <Play size={15} />} {running ? 'Pause' : 'Start'}
              </button>
              <button type="button" onClick={nextStep} className="clay-btn-secondary px-4 py-2 text-[13px] font-bold inline-flex items-center gap-1">
                <Check size={15} /> {stepIdx + 1 === activeRoutine.steps.length ? 'Finish' : 'Next Step'}
              </button>
              <button type="button" onClick={() => { setActiveRoutine(null); setRunning(false); }} className="w-9 h-9 rounded-full bg-canvas-alt flex items-center justify-center text-ink-muted">
                <X size={15} />
              </button>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={quitModal} onClose={() => setQuitModal(false)} title="Track Time & Money Saved" maxWidth="max-w-sm">
        <form onSubmit={addQuit} className="space-y-3">
          <div>
            <label className="block text-[12px] font-bold text-ink-secondary mb-1">Habit to Cut Back</label>
            <input required value={qForm.name} onChange={(e) => setQForm({ ...qForm, name: e.target.value })} placeholder="e.g., Late-night scrolling" className="clay-input w-full h-10 px-3 text-[13px]" />
          </div>
          <div>
            <label className="block text-[12px] font-bold text-ink-secondary mb-1">Start Date</label>
            <input required type="date" value={qForm.start_date} onChange={(e) => setQForm({ ...qForm, start_date: e.target.value })} className="clay-input w-full h-10 px-3 text-[13px]" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[12px] font-bold text-ink-secondary mb-1">Min Saved / Day</label>
              <input type="number" min={0} value={qForm.minutes} onChange={(e) => setQForm({ ...qForm, minutes: e.target.value })} className="clay-input w-full h-10 px-3 text-[13px]" />
            </div>
            <div>
              <label className="block text-[12px] font-bold text-ink-secondary mb-1">{sym} Saved / Day</label>
              <input type="number" min={0} value={qForm.money} onChange={(e) => setQForm({ ...qForm, money: e.target.value })} className="clay-input w-full h-10 px-3 text-[13px]" />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setQuitModal(false)} className="clay-btn-secondary px-4 py-2 text-[13px] font-bold">Cancel</button>
            <button type="submit" className="clay-btn-primary px-5 py-2 text-[13px] font-bold">Save</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
