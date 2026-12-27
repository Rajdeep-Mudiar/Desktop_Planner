import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Play, Pause, RotateCcw, CheckCircle2, Maximize2, Minimize2, Timer } from 'lucide-react';
import { api, isTauri } from '@/services/api';
import { useAppStore } from '@/stores/appStore';
import type { Task } from '@/types';
import { PageHeader, StatusPill } from '@/components/ui/Clay';

const MODES = [
  { id: 'pomodoro', label: 'Pomodoro', minutes: 25 },
  { id: 'deep_work', label: 'Deep Work', minutes: 50 },
  { id: 'short_break', label: 'Short Break', minutes: 5 },
  { id: 'long_break', label: 'Long Break', minutes: 15 },
] as const;

export default function FocusPage() {
  const { toast } = useAppStore();
  const [mode, setMode] = useState<(typeof MODES)[number]['id']>('pomodoro');
  const [customMin, setCustomMin] = useState(25);
  const [secondsLeft, setSecondsLeft] = useState(25 * 60);
  const [running, setRunning] = useState(false);
  const [startedAt, setStartedAt] = useState<string | null>(null);
  const [distraction, setDistraction] = useState('');
  const [taskId, setTaskId] = useState('');
  const [fullscreen, setFullscreen] = useState(false);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [sessions, setSessions] = useState<Array<{ id: string; session_type: string; planned_minutes: number; actual_minutes: number; status: string; started_at: string; distraction_notes: string }>>([]);
  const boxRef = useRef<HTMLDivElement>(null);

  const loadAll = useCallback(async () => {
    if (!isTauri()) return;
    try {
      const [s, t] = await Promise.all([api<typeof sessions>('list_focus_sessions'), api<Task[]>('list_tasks')]);
      setSessions(s);
      setTasks(t.filter((x) => x.status !== 'done'));
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => { void loadAll(); }, [loadAll]);

  const finishSession = useCallback(async (status: 'completed' | 'interrupted') => {
    setRunning(false);
    const elapsedMin = Math.max(1, Math.round((customMin * 60 - secondsLeft) / 60) || customMin);
    try {
      await api('record_focus_session', {
        taskId: taskId || null,
        sessionType: mode,
        plannedMinutes: customMin,
        actualMinutes: status === 'completed' ? customMin : elapsedMin,
        status,
        distractionNotes: distraction,
        startedAt: startedAt || new Date().toISOString(),
      });
      toast(status === 'completed' ? `Focus session saved! (+${customMin} min)` : 'Session saved as interrupted');
      setDistraction('');
      setStartedAt(null);
      setSecondsLeft(customMin * 60);
      await loadAll();
      window.dispatchEvent(new CustomEvent('lifeos-data-changed'));
    } catch (err) {
      toast(String(err), 'error');
    }
  }, [customMin, distraction, loadAll, mode, secondsLeft, startedAt, taskId, toast]);

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          void finishSession('completed');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [running, finishSession]);

  const selectMode = (m: (typeof MODES)[number]) => {
    setRunning(false);
    setMode(m.id);
    setCustomMin(m.minutes);
    setSecondsLeft(m.minutes * 60);
    setStartedAt(null);
  };

  const toggleFull = async () => {
    if (!document.fullscreenElement) {
      await boxRef.current?.requestFullscreen?.().catch(() => {});
      setFullscreen(true);
    } else {
      await document.exitFullscreen?.().catch(() => {});
      setFullscreen(false);
    }
  };

  const mins = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const secs = String(secondsLeft % 60).padStart(2, '0');
  const pct = customMin > 0 ? ((customMin * 60 - secondsLeft) / (customMin * 60)) * 100 : 0;

  return (
    <div ref={boxRef} className={`space-y-5 max-w-[1440px] mx-auto ${fullscreen ? 'bg-canvas p-10 flex flex-col justify-center min-h-screen' : ''}`}>
      <PageHeader
        title="Focus Mode"
        subtitle="Distraction-minimized Pomodoro & deep-work timer persisted locally"
        actions={
          <button onClick={toggleFull} className="clay-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-[12.5px] font-bold">
            {fullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />} {fullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
          </button>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="clay-card p-7 lg:col-span-2 flex flex-col items-center text-center">
          <div className="flex flex-wrap justify-center gap-2 mb-6">
            {MODES.map((m) => (
              <button key={m.id} onClick={() => selectMode(m)} className={`px-4 py-1.5 rounded-full text-[12.5px] font-extrabold ${mode === m.id ? 'clay-btn-primary' : 'clay-btn-secondary'}`}>
                {m.label} ({m.minutes}m)
              </button>
            ))}
          </div>

          <div
            className="w-64 h-64 rounded-full flex flex-col items-center justify-center relative mb-6"
            style={{
              background: `conic-gradient(#6B52D6 ${pct * 3.6}deg, #EFEAFD ${pct * 3.6}deg)`,
              boxShadow: 'var(--shadow-clay-card)',
            }}
          >
            <div className="w-[218px] h-[218px] rounded-full bg-white flex flex-col items-center justify-center" style={{ boxShadow: 'var(--shadow-clay-inset)' }}>
              <div className="text-[52px] font-extrabold text-ink tabular-nums leading-none">{mins}:{secs}</div>
              <div className="text-[12px] font-bold text-ink-muted uppercase tracking-wider mt-2">{mode.replace('_', ' ')}</div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 mb-5">
            <button
              onClick={() => {
                if (!running && !startedAt) setStartedAt(new Date().toISOString());
                setRunning((v) => !v);
              }}
              className="clay-btn-primary inline-flex items-center gap-2 px-7 py-3 text-[15px] font-bold"
            >
              {running ? <Pause size={18} /> : <Play size={18} />} {running ? 'Pause' : 'Start Focus'}
            </button>
            <button
              onClick={() => {
                setRunning(false);
                setSecondsLeft(customMin * 60);
                setStartedAt(null);
              }}
              className="clay-btn-secondary inline-flex items-center gap-1.5 px-4 py-3 text-[13.5px] font-bold"
            >
              <RotateCcw size={16} /> Reset
            </button>
            <button
              onClick={() => finishSession('completed')}
              className="clay-btn-secondary inline-flex items-center gap-1.5 px-4 py-3 text-[13.5px] font-bold text-mint-dark"
            >
              <CheckCircle2 size={16} /> Complete & Save
            </button>
          </div>

          <div className="w-full max-w-md grid grid-cols-1 sm:grid-cols-2 gap-3 text-left">
            <select value={taskId} onChange={(e) => setTaskId(e.target.value)} className="clay-input px-3 py-2 text-[13px]">
              <option value="">Link to task (optional)</option>
              {tasks.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
            </select>
            <input value={distraction} onChange={(e) => setDistraction(e.target.value)} placeholder="Distraction log (optional)" className="clay-input px-3 py-2 text-[13px]" />
          </div>
        </div>

        <div className="clay-card p-5 space-y-3">
          <h2 className="text-[16px] font-extrabold text-ink inline-flex items-center gap-2"><Timer size={17} className="text-[#6B52D6]" /> Session History</h2>
          <div className="space-y-2 max-h-[420px] overflow-y-auto">
            {sessions.length === 0 ? (
              <p className="text-[13px] text-ink-muted py-8 text-center">Complete your first focus session to build momentum.</p>
            ) : (
              sessions.map((s) => (
                <div key={s.id} className="p-3 rounded-[14px] bg-canvas-alt/65 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[13px] font-extrabold text-ink capitalize">{s.session_type.replace('_', ' ')}</div>
                    <div className="text-[11px] text-ink-muted">{s.started_at.slice(0, 16).replace('T', ' ')}</div>
                    {s.distraction_notes && <div className="text-[11px] text-ink-secondary truncate mt-0.5">{s.distraction_notes}</div>}
                  </div>
                  <StatusPill color={s.status === 'completed' ? 'mint' : 'butter'}>{s.actual_minutes}m</StatusPill>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
