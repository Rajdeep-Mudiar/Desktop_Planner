import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import {
  Bell,
  BellOff,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Timer,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { api, isTauri } from '@/services/api';
import { useAppStore } from '@/stores/appStore';
import type { ProjectItem, Task } from '@/types';
import { PageHeader, PastelBar, StatusPill, ToggleSwitch } from '@/components/ui/Clay';
import { AmbientSoundMixer } from '@/components/AmbientSoundMixer';
import { PeakFocusCard } from '@/components/PeakFocusCard';

type FocusModeId = 'pomodoro' | 'deep_work' | 'short_break' | 'long_break' | 'custom';

const MODES: Array<{ id: Exclude<FocusModeId, 'custom'>; label: string; minutes: number }> = [
  { id: 'pomodoro', label: 'Pomodoro', minutes: 25 },
  { id: 'deep_work', label: 'Deep Work', minutes: 50 },
  { id: 'short_break', label: 'Short Break', minutes: 5 },
  { id: 'long_break', label: 'Long Break', minutes: 15 },
];

interface FocusSessionRow {
  id: string;
  task_id?: string | null;
  project_id?: string | null;
  skill_id?: string | null;
  session_type: string;
  planned_minutes: number;
  actual_minutes: number;
  status: string;
  distraction_notes: string;
  started_at: string;
  task_title?: string | null;
  project_name?: string | null;
  skill_name?: string | null;
}

interface SkillOption {
  id: string;
  name: string;
}

interface DistractionChip {
  id: string;
  time: string;
  text: string;
}

function formatDuration(mins: number): string {
  if (mins >= 60) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return m > 0 ? `${h}h ${m}m` : `${h}h`;
  }
  return `${mins}m`;
}

function todayPrefix(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function playCompletionChime() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const tones = [523.25, 659.25, 783.99];
    tones.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const start = ctx.currentTime + idx * 0.14;
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.12, start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.38);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.4);
    });
  } catch {
    /* ignore audio errors on restricted devices */
  }
}

export default function FocusPage() {
  const { toast } = useAppStore();
  const location = useLocation();
  const [mode, setMode] = useState<FocusModeId>('pomodoro');
  const [customMin, setCustomMin] = useState(25);
  const [customInput, setCustomInput] = useState('35');
  const [secondsLeft, setSecondsLeft] = useState(25 * 60);
  const [running, setRunning] = useState(false);
  const [startedAt, setStartedAt] = useState<string | null>(null);
  const [subtaskTitle, setSubtaskTitle] = useState<string | null>(null);

  const [autoStartBreaks, setAutoStartBreaks] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [notifyEnabled, setNotifyEnabled] = useState(true);
  const [dailyGoal, setDailyGoal] = useState(4);

  const [distractionInput, setDistractionInput] = useState('');
  const [distractions, setDistractions] = useState<DistractionChip[]>([]);
  const [detailsOpen, setDetailsOpen] = useState(false);

  const [taskId, setTaskId] = useState('');
  const [projectId, setProjectId] = useState('');
  const [skillId, setSkillId] = useState('');
  const [fullscreen, setFullscreen] = useState(false);

  const [tasks, setTasks] = useState<Task[]>([]);
  const [projects, setProjects] = useState<ProjectItem[]>([]);
  const [skills, setSkills] = useState<SkillOption[]>([]);
  const [sessions, setSessions] = useState<FocusSessionRow[]>([]);
  const boxRef = useRef<HTMLDivElement>(null);

  const loadAll = useCallback(async () => {
    if (!isTauri()) return;
    try {
      const [s, t, p, l] = await Promise.all([
        api<FocusSessionRow[]>('list_focus_sessions'),
        api<Task[]>('list_tasks'),
        api<ProjectItem[]>('list_projects'),
        api<{ skills: SkillOption[] }>('get_learning_overview'),
      ]);
      setSessions(s);
      setTasks(t.filter((x) => x.status !== 'done'));
      setProjects(p.filter((x) => x.status !== 'completed'));
      setSkills(l.skills || []);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    const st = location.state as {
      taskId?: string;
      subtaskTitle?: string;
      plannedMinutes?: number | null;
    } | null;
    if (!st) return;
    if (st.taskId) {
      setTaskId(st.taskId);
      setDetailsOpen(true);
    }
    if (st.subtaskTitle) setSubtaskTitle(st.subtaskTitle);
    if (st.plannedMinutes && st.plannedMinutes > 0) {
      const clamped = Math.max(1, Math.min(180, Math.round(st.plannedMinutes)));
      const preset = MODES.find((m) => m.minutes === clamped);
      if (preset) {
        setMode(preset.id);
      } else {
        setMode('custom');
        setCustomInput(String(clamped));
      }
      setCustomMin(clamped);
      setSecondsLeft(clamped * 60);
      setRunning(false);
    }
  }, [location.state]);

  const today = todayPrefix();
  const todayStats = useMemo(() => {
    const todaysCompleted = sessions.filter(
      (s) =>
        s.status === 'completed' &&
        (s.session_type === 'pomodoro' || s.session_type === 'deep_work' || s.session_type === 'custom') &&
        s.started_at.slice(0, 10) === today,
    );
    const totalMins = todaysCompleted.reduce((acc, s) => acc + s.actual_minutes, 0);
    return {
      minutes: totalMins,
      count: todaysCompleted.length,
    };
  }, [sessions, today]);

  const cycleRound = (todayStats.count % 4) + 1;
  const completedInCycle = todayStats.count % 4;
  const dailyGoalPct = Math.min(100, Math.round((todayStats.count / Math.max(1, dailyGoal)) * 100));

  const triggerEndAlerts = useCallback(
    (endedMode: FocusModeId, mins: number) => {
      if (soundEnabled) playCompletionChime();
      if (notifyEnabled && typeof Notification !== 'undefined') {
        const title = endedMode.includes('break') ? 'Break finished!' : 'Focus session complete!';
        const body = `${formatDuration(mins)} ${endedMode.replace('_', ' ')} saved to LIFE OS.`;
        if (Notification.permission === 'granted') {
          new Notification(title, { body });
        } else if (Notification.permission === 'default') {
          void Notification.requestPermission().then((perm) => {
            if (perm === 'granted') new Notification(title, { body });
          });
        }
      }
    },
    [notifyEnabled, soundEnabled],
  );

  const finishSession = useCallback(
    async (status: 'completed' | 'interrupted', autoEnded = false) => {
      setRunning(false);
      const elapsedMin = Math.max(1, Math.round((customMin * 60 - secondsLeft) / 60) || customMin);
      const finalMin = status === 'completed' ? customMin : elapsedMin;
      const compiledDistractions = [
        ...distractions.map((d) => `[${d.time}] ${d.text}`),
        ...(distractionInput.trim() ? [distractionInput.trim()] : []),
      ].join(' · ');

      try {
        await api('record_focus_session', {
          taskId: taskId || null,
          projectId: projectId || null,
          skillId: skillId || null,
          sessionType: mode,
          plannedMinutes: customMin,
          actualMinutes: finalMin,
          status,
          distractionNotes: compiledDistractions,
          startedAt: startedAt || new Date().toISOString(),
        });

        if (status === 'completed') {
          triggerEndAlerts(mode, finalMin);
          toast(
            subtaskTitle
              ? `Focus saved (+${formatDuration(finalMin)}) for "${subtaskTitle}"!`
              : skillId && !mode.includes('break')
              ? `Focus saved (+${formatDuration(finalMin)}) & logged to skill!`
              : `Focus session saved! (+${formatDuration(finalMin)})`,
          );
        } else {
          toast('Session saved as interrupted');
        }

        setDistractionInput('');
        setDistractions([]);
        setStartedAt(null);
        await loadAll();
        window.dispatchEvent(new CustomEvent('lifeos-data-changed'));

        if (autoEnded && status === 'completed' && autoStartBreaks && !mode.includes('break')) {
          const nextBreak = (todayStats.count + 1) % 4 === 0 ? 15 : 5;
          setMode(nextBreak === 15 ? 'long_break' : 'short_break');
          setCustomMin(nextBreak);
          setSecondsLeft(nextBreak * 60);
          setStartedAt(new Date().toISOString());
          setRunning(true);
        } else {
          setSecondsLeft(customMin * 60);
        }
      } catch (err) {
        toast(String(err), 'error');
      }
    },
    [
      autoStartBreaks,
      customMin,
      distractionInput,
      distractions,
      loadAll,
      mode,
      projectId,
      secondsLeft,
      skillId,
      startedAt,
      subtaskTitle,
      taskId,
      toast,
      todayStats.count,
      triggerEndAlerts,
    ],
  );

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          void finishSession('completed', true);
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

  const applyCustomDuration = (raw: string) => {
    setCustomInput(raw);
    const parsed = Math.max(1, Math.min(180, parseInt(raw, 10) || 25));
    setRunning(false);
    setMode('custom');
    setCustomMin(parsed);
    setSecondsLeft(parsed * 60);
    setStartedAt(null);
  };

  const addDistraction = () => {
    const txt = distractionInput.trim();
    if (!txt) return;
    const timeLabel = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    setDistractions((prev) => [...prev, { id: `${Date.now()}-${Math.random()}`, time: timeLabel, text: txt }]);
    setDistractionInput('');
  };

  const deleteSession = async (id: string) => {
    try {
      await api('delete_focus_session', { id });
      toast('Session removed');
      await loadAll();
      window.dispatchEvent(new CustomEvent('lifeos-data-changed'));
    } catch (err) {
      toast(String(err), 'error');
    }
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
    <div
      ref={boxRef}
      className={`space-y-5 max-w-[1440px] mx-auto ${fullscreen ? 'bg-canvas p-10 flex flex-col justify-center min-h-screen' : ''}`}
    >
      <PageHeader
        title="Focus Mode"
        subtitle="Distraction-minimized Pomodoro & deep-work timer persisted locally"
        actions={
          <div className="flex items-center gap-2 flex-nowrap">
            <button
              type="button"
              onClick={() => setSoundEnabled((v) => !v)}
              title={soundEnabled ? 'Mute completion chime' : 'Unmute completion chime'}
              aria-label={soundEnabled ? 'Mute completion chime' : 'Unmute completion chime'}
              className={`w-9 h-9 rounded-full clay-btn-secondary flex items-center justify-center shrink-0 ${
                soundEnabled ? 'text-lavender-dark' : 'text-ink-muted'
              }`}
            >
              {soundEnabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
            </button>
            <button
              type="button"
              onClick={() => setNotifyEnabled((v) => !v)}
              title={notifyEnabled ? 'Desktop notifications enabled' : 'Desktop notifications disabled'}
              aria-label={notifyEnabled ? 'Disable desktop notifications' : 'Enable desktop notifications'}
              className={`w-9 h-9 rounded-full clay-btn-secondary flex items-center justify-center shrink-0 ${
                notifyEnabled ? 'text-lavender-dark' : 'text-ink-muted'
              }`}
            >
              {notifyEnabled ? <Bell size={16} /> : <BellOff size={16} />}
            </button>
            <button
              type="button"
              onClick={toggleFull}
              className="clay-btn-secondary inline-flex items-center gap-1.5 px-3.5 h-9 text-[12.5px] font-bold whitespace-nowrap shrink-0"
            >
              {fullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />} {fullscreen ? 'Exit' : 'Fullscreen'}
            </button>
          </div>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-5">
        {/* Timer Card */}
        <div className="clay-card p-4 sm:p-6 lg:col-span-2 flex flex-col items-center text-center">
          <div className="flex flex-nowrap overflow-x-auto no-scrollbar sm:justify-center items-center gap-1.5 w-full px-1 pb-0.5 mb-3 sm:mb-4">
            {MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => selectMode(m)}
                className={`px-3 py-1.5 rounded-full text-[12px] font-extrabold whitespace-nowrap shrink-0 transition-all ${
                  mode === m.id ? 'clay-btn-primary' : 'clay-btn-secondary'
                }`}
              >
                {m.label}
                <span className="hidden sm:inline"> ({m.minutes}m)</span>
              </button>
            ))}
            <button
              type="button"
              onClick={() => applyCustomDuration(customInput)}
              className={`px-3 py-1.5 rounded-full text-[12px] font-extrabold whitespace-nowrap shrink-0 transition-all ${
                mode === 'custom' ? 'clay-btn-primary' : 'clay-btn-secondary'
              }`}
            >
              Custom
            </button>
          </div>
          {mode === 'custom' && (
            <div className="inline-flex items-center gap-2 mb-3 px-3 py-1 rounded-full bg-canvas-alt/80">
              <span className="text-[12px] font-bold text-ink-secondary">Duration:</span>
              <input
                type="number"
                min={1}
                max={180}
                value={customInput}
                onChange={(e) => applyCustomDuration(e.target.value)}
                aria-label="Custom minutes"
                className="clay-input w-16 px-2 py-1 text-[12.5px] font-bold text-center tabular-nums"
              />
              <span className="text-[11.5px] font-bold text-ink-muted">min</span>
            </div>
          )}

          {/* Linked Subtask Banner */}
          {subtaskTitle && (
            <div className="mb-2.5 inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-[#EFEAFD] text-[#4832A8] text-[12px] font-bold">
              <Timer size={13} className="shrink-0" />
              <span className="truncate max-w-[240px]">Focused on: {subtaskTitle}</span>
              <button
                type="button"
                onClick={() => setSubtaskTitle(null)}
                aria-label="Clear focused subtask"
                className="w-4 h-4 rounded-full flex items-center justify-center hover:bg-white/70 text-[#4832A8]"
              >
                <X size={11} />
              </button>
            </div>
          )}

          {/* Rounded-Cap SVG Progress Ring */}
          {(() => {
            const radius = 98;
            const circumference = 2 * Math.PI * radius;
            const dashOffset = circumference * (1 - Math.max(0, Math.min(100, pct)) / 100);
            return (
              <div className="relative w-56 h-56 sm:w-60 sm:h-60 mb-3 flex items-center justify-center">
                <svg className="w-full h-full -rotate-90" viewBox="0 0 220 220" aria-hidden="true">
                  <circle
                    cx="110"
                    cy="110"
                    r={radius}
                    fill="none"
                    stroke="#EFEAFD"
                    strokeWidth="12"
                  />
                  <circle
                    cx="110"
                    cy="110"
                    r={radius}
                    fill="none"
                    stroke="#6B52D6"
                    strokeWidth="12"
                    strokeLinecap="round"
                    strokeDasharray={circumference}
                    strokeDashoffset={dashOffset}
                    className="transition-[stroke-dashoffset] duration-300"
                  />
                  {/* Subtle 12 o'clock anchor dot */}
                  <circle cx="208" cy="110" r="4" fill="#FFFFFF" stroke="#6B52D6" strokeWidth="2.5" />
                </svg>
                <div
                  className="absolute inset-[20px] rounded-full bg-white flex flex-col items-center justify-center"
                  style={{ boxShadow: 'var(--shadow-clay-inset)' }}
                >
                  <div className="text-[46px] sm:text-[50px] font-extrabold text-ink tabular-nums leading-none">
                    {mins}:{secs}
                  </div>
                  <div className="text-[11.5px] font-bold text-ink-muted uppercase tracking-wider mt-1.5">
                    {mode.replace('_', ' ')}
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Cycle indicator & auto-start breaks toggle */}
          <div className="w-full max-w-md flex flex-col gap-2.5 mb-4">
            <div className="flex items-center justify-center gap-2 text-[12px] font-bold text-ink-secondary">
              <span>Round {cycleRound} of 4</span>
              <div className="flex items-center gap-1.5" aria-hidden="true">
                {[0, 1, 2, 3].map((i) => (
                  <span
                    key={i}
                    className={`w-2.5 h-2.5 rounded-full transition-colors ${
                      i < completedInCycle
                        ? 'bg-[#6B52D6]'
                        : i === completedInCycle && running
                          ? 'bg-[#9B84F0] ring-2 ring-[#DDD3FB]'
                          : 'bg-[#E5DCF9]'
                    }`}
                  />
                ))}
              </div>
            </div>
            <div className="flex items-center justify-between gap-4 px-3.5 py-2 rounded-[12px] bg-canvas-alt/60">
              <span className="text-[12.5px] font-bold text-ink-secondary">Auto-start breaks</span>
              <ToggleSwitch
                checked={autoStartBreaks}
                onChange={setAutoStartBreaks}
                label="Auto-start breaks"
              />
            </div>
          </div>

          {/* Primary & Secondary Controls */}
          <div className="w-full max-w-md space-y-2.5 mb-3">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  if (!running && !startedAt) setStartedAt(new Date().toISOString());
                  setRunning((v) => !v);
                }}
                className="clay-btn-primary flex-1 inline-flex items-center justify-center gap-2 h-11 px-4 text-[14.5px] font-bold whitespace-nowrap"
              >
                {running ? <Pause size={17} /> : <Play size={17} />} {running ? 'Pause' : 'Start Focus'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setRunning(false);
                  setSecondsLeft(customMin * 60);
                  setStartedAt(null);
                }}
                className="clay-btn-secondary inline-flex items-center justify-center gap-1.5 h-11 px-4 text-[13px] font-bold whitespace-nowrap shrink-0"
              >
                <RotateCcw size={15} /> Reset
              </button>
            </div>
            <button
              type="button"
              onClick={() => void finishSession('completed')}
              className="mx-auto inline-flex items-center justify-center gap-1.5 px-4 py-1.5 rounded-full text-[12px] font-bold text-mint-dark hover:bg-mint-tint/60 transition-colors"
            >
              <CheckCircle2 size={14} /> Complete &amp; Save
            </button>
          </div>

          {/* Collapsible Context Linking */}
          <div className="w-full max-w-xl text-left mb-3">
            <button
              type="button"
              onClick={() => setDetailsOpen((v) => !v)}
              className="w-full flex items-center justify-between px-3.5 py-2 rounded-[12px] bg-canvas-alt/70 hover:bg-canvas-alt text-[12px] font-bold text-ink-secondary transition-colors"
            >
              <span className="truncate">
                Session details (optional)
                {(taskId || projectId || skillId) && (
                  <span className="ml-1.5 text-lavender-dark">
                    · {[taskId && 'Task', projectId && 'Project', skillId && 'Skill'].filter(Boolean).join(', ')} linked
                  </span>
                )}
              </span>
              {detailsOpen ? <ChevronUp size={15} className="shrink-0" /> : <ChevronDown size={15} className="shrink-0" />}
            </button>
            {detailsOpen && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2">
                <select
                  value={taskId}
                  onChange={(e) => setTaskId(e.target.value)}
                  className="clay-input h-10 px-3 text-[12.5px]"
                  aria-label="Link to task"
                >
                  <option value="">Link to task (optional)</option>
                  {tasks.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                    </option>
                  ))}
                </select>
                <select
                  value={projectId}
                  onChange={(e) => setProjectId(e.target.value)}
                  className="clay-input h-10 px-3 text-[12.5px]"
                  aria-label="Link to project"
                >
                  <option value="">Project (optional)</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                <select
                  value={skillId}
                  onChange={(e) => setSkillId(e.target.value)}
                  className="clay-input h-10 px-3 text-[12.5px]"
                  aria-label="Link to learning skill"
                >
                  <option value="">Learning skill (optional)</option>
                  {skills.map((sk) => (
                    <option key={sk.id} value={sk.id}>
                      {sk.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Distraction Log — shown only while a session is active/running */}
          {(running || startedAt || distractions.length > 0) && (
            <div className="w-full max-w-xl text-left space-y-2">
              <div className="flex gap-2">
                <input
                  value={distractionInput}
                  onChange={(e) => setDistractionInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addDistraction();
                    }
                  }}
                  placeholder="Log a distraction..."
                  className="clay-input flex-1 min-w-0 h-10 px-3 text-[12.5px]"
                />
                <button
                  type="button"
                  onClick={addDistraction}
                  className="clay-btn-secondary h-10 px-3.5 text-[12px] font-bold inline-flex items-center gap-1 shrink-0 whitespace-nowrap"
                >
                  <Plus size={13} /> Log
                </button>
              </div>
              {distractions.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {distractions.map((d) => (
                    <span
                      key={d.id}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-peach-tint text-peach-dark text-[11.5px] font-bold"
                    >
                      <span className="opacity-75 tabular-nums">{d.time}</span>
                      <span>{d.text}</span>
                      <button
                        type="button"
                        onClick={() => setDistractions((prev) => prev.filter((x) => x.id !== d.id))}
                        aria-label={`Remove distraction ${d.text}`}
                        className="hover:opacity-70"
                      >
                        <X size={12} />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Summary & Session History */}
        <div className="clay-card p-5 space-y-4 flex flex-col">
          <div className="space-y-3 pb-3 border-b border-[rgba(60,48,92,0.08)]">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[16px] font-extrabold text-ink inline-flex items-center gap-2">
                <Timer size={17} className="text-[#6B52D6]" /> Today&apos;s Focus
              </h2>
              <div className="inline-flex items-center gap-1 rounded-full border border-gray-200/90 bg-white px-1 py-0.5 shadow-sm">
                <span className="text-[10.5px] font-bold text-ink-muted pl-1.5 pr-0.5">Goal</span>
                <button
                  type="button"
                  onClick={() => setDailyGoal((g) => Math.max(1, g - 1))}
                  aria-label="Decrease daily goal"
                  className="w-5 h-5 rounded-full bg-canvas-alt text-ink-secondary hover:bg-lavender-tint hover:text-lavender-dark flex items-center justify-center text-[12px] font-extrabold"
                >
                  −
                </button>
                <span className="min-w-[18px] text-center text-[11.5px] font-extrabold text-ink tabular-nums">
                  {dailyGoal}
                </span>
                <button
                  type="button"
                  onClick={() => setDailyGoal((g) => Math.min(16, g + 1))}
                  aria-label="Increase daily goal"
                  className="w-5 h-5 rounded-full bg-canvas-alt text-ink-secondary hover:bg-lavender-tint hover:text-lavender-dark flex items-center justify-center text-[12px] font-extrabold"
                >
                  +
                </button>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div className="p-2.5 rounded-[12px] bg-lavender-tint/70">
                <div className="text-[10.5px] font-bold text-lavender-dark">Focus Time</div>
                <div className="text-[17px] font-extrabold text-ink tabular-nums">
                  {formatDuration(todayStats.minutes)}
                </div>
              </div>
              <div className="p-2.5 rounded-[12px] bg-mint-tint/70">
                <div className="text-[10.5px] font-bold text-mint-dark">Sessions</div>
                <div className="text-[17px] font-extrabold text-ink tabular-nums">
                  {todayStats.count} / {dailyGoal}
                </div>
              </div>
            </div>
            <div className="space-y-1">
              <div className="flex justify-between text-[11px] font-bold text-ink-muted">
                <span>Daily Goal Progress</span>
                <span className="tabular-nums">{dailyGoalPct}%</span>
              </div>
              <PastelBar value={dailyGoalPct} color={dailyGoalPct >= 100 ? 'mint' : 'lavender'} height={7} />
            </div>
          </div>

          <h3 className="text-[14px] font-extrabold text-ink">Session History</h3>
          <div className="space-y-2 max-h-[380px] overflow-y-auto pr-0.5 flex-1">
            {sessions.length === 0 ? (
              <div className="rounded-[16px] border border-dashed border-[rgba(107,82,214,0.28)] bg-canvas-alt/40 px-4 py-8 text-center space-y-2">
                <div className="w-10 h-10 rounded-[12px] bg-lavender-tint text-lavender-dark flex items-center justify-center mx-auto">
                  <Clock size={18} />
                </div>
                <p className="text-[13px] font-bold text-ink">No focus sessions yet</p>
                <p className="text-[12px] text-ink-muted">Complete your first session to build momentum.</p>
              </div>
            ) : (
              sessions.map((s) => {
                const badgeColor =
                  s.session_type === 'deep_work'
                    ? 'lavender'
                    : s.session_type === 'short_break' || s.session_type === 'long_break'
                      ? 'sky'
                      : s.status === 'completed'
                        ? 'mint'
                        : 'butter';
                const linkedLabel = s.task_title || s.skill_name || s.project_name || null;
                return (
                  <div
                    key={s.id}
                    className="group p-3 rounded-[14px] bg-canvas-alt/65 hover:bg-lavender-tint/35 transition-colors flex items-start justify-between gap-2"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <StatusPill color={badgeColor} className="capitalize">
                          {s.session_type.replace('_', ' ')}
                        </StatusPill>
                        {linkedLabel && (
                          <span className="text-[11px] font-bold text-ink truncate max-w-[140px]" title={linkedLabel}>
                            {linkedLabel}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-ink-muted tabular-nums">
                        {s.started_at.slice(0, 16).replace('T', ' ')}
                      </div>
                      {s.distraction_notes && (
                        <div className="text-[11px] text-peach-dark font-semibold break-words">
                          Distractions: {s.distraction_notes}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <StatusPill color={s.status === 'completed' ? 'mint' : 'butter'} className="tabular-nums">
                        {formatDuration(s.actual_minutes)}
                      </StatusPill>
                      <button
                        type="button"
                        onClick={() => void deleteSession(s.id)}
                        title="Delete session"
                        aria-label="Delete session"
                        className="p-1 rounded-[7px] text-ink-muted opacity-50 group-hover:opacity-100 hover:text-[#A32D27] hover:bg-white/70 transition-all"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Offline Web Audio Ambient Sound Mixer & Peak Focus Heatmap */}
      <AmbientSoundMixer />
      <PeakFocusCard sessions={sessions} />
    </div>
  );
}
