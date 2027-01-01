import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CheckSquare,
  Target,
  Timer,
  Flame,
  Plus,
  Calendar as CalIcon,
  Droplets,
  Moon,
  Wallet,
  Smile,
  FileText,
  SlidersHorizontal,
  ArrowUp,
  ArrowDown,
  Eye,
  EyeOff,
  CheckCircle2,
  Circle,
  ChevronLeft,
  ChevronRight,
  Repeat,
  type LucideIcon,
} from 'lucide-react';
import { AreaChart, Area, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api, formatMoney, isTauri, todayStr } from '@/services/api';
import { useAppStore } from '@/stores/appStore';
import { PASTEL_STYLES, type CalendarEvent, type Goal, type Habit, type PastelColor, type Task } from '@/types';
import { EmptyState, Modal, PastelBar, SquircleIcon, StatusPill } from '@/components/ui/Clay';
import { DashboardExtrasBar } from '@/components/DashboardExtrasBar';

interface Summary {
  today: string;
  daily_progress: number;
  tasks_total_today: number;
  tasks_done_today: number;
  tasks_completed_total: number;
  tasks_overdue: number;
  goals_active: number;
  habits_total: number;
  habits_done_today: number;
  best_current_streak: number;
  focus_today_min: number;
  focus_week_min: number;
  water_today_ml: number;
  sleep_last_min: number;
  mood_today?: { mood_score: number; mood_label: string; energy: number; stress: number; productivity: number } | null;
  income_month_minor: number;
  expense_month_minor: number;
  total_xp: number;
  level: number;
  weekly_series: Array<{ date: string; day: string; tasks: number; focus_minutes: number }>;
  recent_notes: Array<{ id: string; title: string; updated_at: string }>;
}

interface WidgetCfg {
  id: string;
  visible: boolean;
  order: number;
}

const WIDGET_LABELS: Record<string, string> = {
  hero: 'Greeting Hero Banner',
  kpis: '4 Pastel KPI Cards',
  tasks_calendar: "Today's Tasks & Mini Calendar",
  goals_upcoming: 'Current Goals & Upcoming Events',
  habits: 'Habit Cards Row',
  activity_chart: 'Weekly Productivity Chart',
  wellness_finance: 'Wellness, Finance & Recent Notes',
  motivation: 'Daily Encouragement Card',
};

const DEFAULT_WIDGETS: WidgetCfg[] = [
  { id: 'hero', visible: true, order: 0 },
  { id: 'kpis', visible: true, order: 1 },
  { id: 'tasks_calendar', visible: true, order: 2 },
  { id: 'goals_upcoming', visible: true, order: 3 },
  { id: 'habits', visible: true, order: 4 },
  { id: 'activity_chart', visible: true, order: 5 },
  { id: 'wellness_finance', visible: true, order: 6 },
  { id: 'motivation', visible: true, order: 7 },
];

export default function DashboardPage() {
  const { settings, setQuickAddOpen, toast } = useAppStore();
  const navigate = useNavigate();
  const [summary, setSummary] = useState<Summary | null>(null);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [goals, setGoals] = useState<Goal[]>([]);
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [habits, setHabits] = useState<Habit[]>([]);
  const [clock, setClock] = useState(() => new Date());
  const [calMonth, setCalMonth] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [widgets, setWidgets] = useState<WidgetCfg[]>(DEFAULT_WIDGETS);
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [taskTab, setTaskTab] = useState<'today' | 'tomorrow' | 'open'>('today');

  const loadAll = useCallback(async () => {
    if (!isTauri()) return;
    try {
      const [s, t, g, e, h, rawLayout] = await Promise.all([
        api<Summary>('get_dashboard_summary'),
        api<Task[]>('list_tasks'),
        api<Goal[]>('list_goals'),
        api<CalendarEvent[]>('list_events'),
        api<Habit[]>('list_habits'),
        api<string>('get_dashboard_layout').catch(() => '[]'),
      ]);
      setSummary(s);
      setTasks(t);
      setGoals(g);
      setEvents(e);
      setHabits(h);
      try {
        const parsed = JSON.parse(rawLayout) as WidgetCfg[];
        if (Array.isArray(parsed) && parsed.some((w) => w.id in WIDGET_LABELS)) {
          const map = new Map(parsed.map((w) => [w.id, w]));
          const merged = DEFAULT_WIDGETS.map((dw) => map.get(dw.id) || dw).sort((a, b) => a.order - b.order);
          setWidgets(merged);
        }
      } catch {
        /* keep default */
      }
    } catch (err) {
      toast(String(err), 'error');
    }
  }, [toast]);

  useEffect(() => {
    void loadAll();
    const handler = () => void loadAll();
    window.addEventListener('lifeos-data-changed', handler);
    const tick = window.setInterval(() => setClock(new Date()), 30000);
    return () => {
      window.removeEventListener('lifeos-data-changed', handler);
      window.clearInterval(tick);
    };
  }, [loadAll]);

  const greeting = useMemo(() => {
    const h = clock.getHours();
    if (h < 12) return 'Good morning';
    if (h < 17) return 'Good afternoon';
    return 'Good evening';
  }, [clock]);

  const today = todayStr();
  const tomorrow = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }, []);
  const displayedTasks = useMemo(() => {
    if (taskTab === 'tomorrow') return tasks.filter((t) => t.due_date === tomorrow).slice(0, 6);
    if (taskTab === 'open') return tasks.filter((t) => t.status !== 'done').slice(0, 6);
    return tasks.filter((t) => t.due_date === today || (t.status !== 'done' && !t.due_date)).slice(0, 6);
  }, [tasks, taskTab, today, tomorrow]);
  const upcomingEvents = useMemo(
    () => events.filter((e) => e.start_at.slice(0, 10) >= today).slice(0, 4),
    [events, today],
  );
  const activeGoals = useMemo(() => goals.filter((g) => g.status !== 'archived').slice(0, 4), [goals]);

  const eventDates = useMemo(() => new Set(events.map((e) => e.start_at.slice(0, 10))), [events]);
  const taskDates = useMemo(() => new Set(tasks.filter((t) => t.due_date && t.status !== 'done').map((t) => t.due_date!)), [tasks]);

  const miniCalDays = useMemo(() => {
    const year = calMonth.getFullYear();
    const month = calMonth.getMonth();
    const firstDow = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: Array<{ day: number; iso: string; inMonth: boolean }> = [];
    const prevDays = new Date(year, month, 0).getDate();
    for (let i = firstDow - 1; i >= 0; i--) {
      const d = prevDays - i;
      cells.push({ day: d, iso: '', inMonth: false });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells.push({ day: d, iso, inMonth: true });
    }
    while (cells.length % 7 !== 0) {
      cells.push({ day: cells.length % 7, iso: '', inMonth: false });
    }
    return cells;
  }, [calMonth]);

  const toggleTaskDone = async (t: Task) => {
    const next = t.status === 'done' ? 'todo' : 'done';
    try {
      await api('set_task_status', { id: t.id, status: next });
      await loadAll();
    } catch (err) {
      toast(String(err), 'error');
    }
  };

  const toggleHabitToday = async (h: Habit) => {
    const existing = h.logs.find((l) => l.log_date === today && l.status === 'completed');
    try {
      await api('log_habit', {
        habitId: h.id,
        logDate: today,
        value: existing ? 0 : h.target_value,
        status: existing ? 'missed' : 'completed',
      });
      await loadAll();
    } catch (err) {
      toast(String(err), 'error');
    }
  };

  const saveLayout = async (next: WidgetCfg[]) => {
    const normalized = next.map((w, i) => ({ ...w, order: i }));
    setWidgets(normalized);
    try {
      await api('save_dashboard_layout', { layoutJson: JSON.stringify(normalized) });
      toast('Dashboard layout saved');
    } catch (err) {
      toast(String(err), 'error');
    }
  };

  const moveWidget = (idx: number, dir: -1 | 1) => {
    const copy = [...widgets];
    const target = idx + dir;
    if (target < 0 || target >= copy.length) return;
    [copy[idx], copy[target]] = [copy[target], copy[idx]];
    void saveLayout(copy);
  };

  const weeklySeries = summary?.weekly_series ?? [];
  const sym = settings.currency_symbol || '₹';

  const renderWidget = (id: string) => {
    switch (id) {
      case 'hero':
        return (
          <section
            key="hero"
            className="relative overflow-hidden rounded-[24px] p-6 md:p-7 flex flex-col justify-center min-h-[178px]"
            style={{
              backgroundImage: 'url("/assets/hero-banner.jpg")',
              backgroundSize: 'cover',
              backgroundPosition: 'right center',
              boxShadow: 'var(--shadow-clay-card)',
            }}
          >
            <div
              className="absolute inset-0 pointer-events-none"
              style={{ background: 'linear-gradient(90deg, rgba(252,235,227,0.92) 0%, rgba(251,244,238,0.78) 46%, rgba(251,244,238,0.08) 78%)' }}
            />
            <div className="relative z-10 max-w-md">
              <div className="text-[12px] font-bold text-[#8F3F24] mb-1">
                {clock.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} ·{' '}
                {clock.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}
              </div>
              <h1 className="text-[28px] md:text-[31px] font-display font-extrabold text-[#231D36] leading-tight tracking-tight">
                {greeting}, {settings.user_name || 'Friend'}
              </h1>
              <p className="text-[13.5px] font-medium text-[#4E4668] mt-1.5 mb-4">
                Turn plans into progress. Daily completion today: <strong className="text-[#231D36]">{summary?.daily_progress ?? 0}%</strong>
                {summary && settings.gamification_enabled !== 'false' && (
                  <span> · Level {summary.level} ({summary.total_xp} XP)</span>
                )}
              </p>
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  onClick={() => setQuickAddOpen(true)}
                  className="clay-btn-primary inline-flex items-center gap-1.5 px-5 py-2.5 text-[13.5px] font-bold"
                >
                  <Plus size={16} strokeWidth={2.5} /> Create New Task
                </button>
                <button
                  type="button"
                  onClick={() =>
                    window.dispatchEvent(
                      new CustomEvent('lifeos-open-ritual', {
                        detail: { mode: clock.getHours() < 16 ? 'morning' : 'evening' },
                      }),
                    )
                  }
                  className="clay-btn-secondary inline-flex items-center gap-1.5 px-4 py-2.5 text-[13px] font-bold"
                >
                  {clock.getHours() < 16 ? 'Morning Kickoff' : 'Evening Wind-Down'}
                </button>
                <button
                  type="button"
                  onClick={() => window.dispatchEvent(new CustomEvent('lifeos-open-weekly-review'))}
                  className="clay-btn-secondary inline-flex items-center gap-1.5 px-4 py-2.5 text-[13px] font-bold"
                >
                  Weekly Review
                </button>
                <button
                  onClick={() => setCustomizeOpen(true)}
                  className="clay-btn-secondary inline-flex items-center gap-1.5 px-4 py-2.5 text-[13px] font-bold"
                >
                  <SlidersHorizontal size={15} /> Customize
                </button>
              </div>
            </div>
          </section>
        );

      case 'kpis':
        return (
          <section key="kpis" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <KpiCard
              title="Tasks Completed"
              value={`${summary?.tasks_completed_total ?? 0}`}
              sub={summary?.tasks_overdue ? `${summary.tasks_overdue} overdue` : `${summary?.tasks_done_today ?? 0} of ${summary?.tasks_total_today ?? 0} today`}
              color="lavender"
              icon={CheckSquare}
              spark={weeklySeries.map((d) => ({ v: d.tasks }))}
              onClick={() => navigate('/tasks')}
            />
            <KpiCard
              title="Goals in Progress"
              value={`${summary?.goals_active ?? 0}`}
              sub={`Planning ${settings.planning_year || '2027'}`}
              color="blush"
              icon={Target}
              spark={activeGoals.length ? activeGoals.map((g) => ({ v: g.progress })) : [{ v: 0 }, { v: 0 }]}
              onClick={() => navigate('/goals')}
            />
            <KpiCard
              title="Focus Time"
              value={`${((summary?.focus_week_min ?? 0) / 60).toFixed(1)} hrs`}
              sub={`${summary?.focus_today_min ?? 0} min today`}
              color="butter"
              icon={Timer}
              spark={weeklySeries.map((d) => ({ v: d.focus_minutes }))}
              onClick={() => navigate('/focus')}
            />
            <KpiCard
              title="Habit Streak"
              value={`${summary?.best_current_streak ?? 0} days`}
              sub={`${summary?.habits_done_today ?? 0} / ${summary?.habits_total ?? 0} today`}
              color="mint"
              icon={Flame}
              spark={weeklySeries.map((_, i) => ({ v: Math.max(0, (summary?.best_current_streak ?? 0) - (6 - i)) }))}
              onClick={() => navigate('/habits')}
            />
          </section>
        );

      case 'tasks_calendar':
        return (
          <section key="tasks_calendar" className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Today's / Tomorrow's Tasks */}
            <div className="clay-card p-5 lg:col-span-2 flex flex-col">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3.5">
                <div className="flex items-center gap-2.5">
                  <h2 className="text-[16.5px] font-extrabold text-ink">Tasks</h2>
                  <div className="flex bg-canvas-alt p-0.5 rounded-full text-[11px] font-bold">
                    {([
                      { id: 'today', label: 'Today' },
                      { id: 'tomorrow', label: 'Tomorrow' },
                      { id: 'open', label: 'All Open' },
                    ] as const).map((tab) => (
                      <button
                        key={tab.id}
                        onClick={() => setTaskTab(tab.id)}
                        className={`px-2.5 py-0.5 rounded-full transition-colors ${taskTab === tab.id ? 'bg-white text-[#5B43C4] shadow-sm' : 'text-ink-muted hover:text-ink'}`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                </div>
                <button onClick={() => navigate('/tasks')} className="text-[12.5px] font-bold text-[#6B52D6] hover:underline">
                  View All
                </button>
              </div>
              {displayedTasks.length === 0 ? (
                <EmptyState
                  icon={CheckSquare}
                  title={taskTab === 'tomorrow' ? 'No tasks scheduled for tomorrow' : 'No tasks scheduled here'}
                  description="Capture your priorities and watch your progress build smoothly."
                  action={
                    <button onClick={() => navigate('/tasks')} className="clay-btn-primary px-4 py-2 text-[12.5px] font-bold inline-flex items-center gap-1.5">
                      <Plus size={14} /> Add Task
                    </button>
                  }
                />
              ) : (
                <div className="divide-y divide-[rgba(60,48,92,0.06)]">
                  {displayedTasks.map((t) => {
                    const pColor: PastelColor = t.priority === 'urgent' || t.priority === 'high' ? 'peach' : t.priority === 'low' ? 'mint' : 'lavender';
                    return (
                      <div key={t.id} className="flex items-center justify-between gap-3 py-2.5">
                        <button onClick={() => toggleTaskDone(t)} className="flex items-center gap-3 min-w-0 text-left flex-1 group">
                          {t.status === 'done' ? (
                            <CheckCircle2 size={20} className="text-[#3DA56D] shrink-0" />
                          ) : (
                            <Circle size={20} className="text-ink-muted group-hover:text-[#6B52D6] shrink-0" />
                          )}
                          <div className="min-w-0">
                            <div className={`text-[13.5px] font-bold truncate ${t.status === 'done' ? 'line-through text-ink-muted' : 'text-ink'}`}>
                              {t.title}
                            </div>
                            <div className="text-[11.5px] text-ink-muted">
                              {t.category}{t.due_time ? ` · ${t.due_time}` : t.due_date ? ` · ${t.due_date}` : ''}
                            </div>
                          </div>
                        </button>
                        <StatusPill color={t.status === 'done' ? 'mint' : pColor}>{t.status === 'done' ? 'Done' : t.priority}</StatusPill>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Mini Calendar */}
            <div className="clay-card p-5">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-[15.5px] font-extrabold text-ink">
                  {calMonth.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
                </h2>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => setCalMonth(new Date(calMonth.getFullYear(), calMonth.getMonth() - 1, 1))}
                    className="w-7 h-7 rounded-full flex items-center justify-center hover:bg-lavender-tint text-ink-secondary"
                    aria-label="Previous month"
                  >
                    <ChevronLeft size={16} />
                  </button>
                  <button
                    onClick={() => setCalMonth(new Date(calMonth.getFullYear(), calMonth.getMonth() + 1, 1))}
                    className="w-7 h-7 rounded-full flex items-center justify-center hover:bg-lavender-tint text-ink-secondary"
                    aria-label="Next month"
                  >
                    <ChevronRight size={16} />
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-bold text-ink-muted mb-1.5">
                {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => (
                  <div key={i}>{d}</div>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-1 text-center">
                {miniCalDays.map((c, idx) => {
                  const isToday = c.iso === today;
                  const hasEv = c.iso && eventDates.has(c.iso);
                  const hasTask = c.iso && taskDates.has(c.iso);
                  return (
                    <button
                      key={idx}
                      disabled={!c.inMonth}
                      onClick={() => navigate('/calendar')}
                      className={`h-8 rounded-full text-[12px] font-bold flex flex-col items-center justify-center transition-colors relative ${
                        !c.inMonth
                          ? 'text-ink-muted/35'
                          : isToday
                          ? 'bg-[#6B52D6] text-white'
                          : hasEv
                          ? 'bg-[#E8F2FE] text-[#1E5394]'
                          : 'text-ink hover:bg-lavender-tint'
                      }`}
                      style={isToday ? { boxShadow: '0 4px 10px -2px rgba(107,82,214,0.45)' } : undefined}
                    >
                      {c.day}
                      {hasTask && !isToday && <span className="w-1 h-1 rounded-full bg-[#E07A57] absolute bottom-1" />}
                    </button>
                  );
                })}
              </div>
            </div>
          </section>
        );

      case 'goals_upcoming':
        return (
          <section key="goals_upcoming" className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="clay-card p-5 lg:col-span-2">
              <div className="flex items-center justify-between mb-3.5">
                <h2 className="text-[16.5px] font-extrabold text-ink">Current Goals</h2>
                <button onClick={() => navigate('/goals')} className="text-[12.5px] font-bold text-[#6B52D6] hover:underline">
                  See Goal Mountain
                </button>
              </div>
              {activeGoals.length === 0 ? (
                <EmptyState
                  icon={Target}
                  color="blush"
                  title="No goals added yet"
                  description="Set your first milestone-driven goal and climb the interactive Goal Mountain."
                  action={
                    <button onClick={() => navigate('/goals')} className="clay-btn-primary px-4 py-2 text-[12.5px] font-bold">
                      Create Goal
                    </button>
                  }
                />
              ) : (
                <div className="space-y-3.5">
                  {activeGoals.map((g) => (
                    <div key={g.id} className="flex items-center gap-3.5">
                      <SquircleIcon icon={Target} color={g.color || 'lavender'} size="md" />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2 mb-1.5">
                          <span className="text-[13.5px] font-bold text-ink truncate">{g.title}</span>
                          <span className="text-[12.5px] font-extrabold text-ink-secondary tabular-nums">{g.progress}%</span>
                        </div>
                        <PastelBar value={g.progress} color={g.color || 'lavender'} height={9} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="clay-card p-5">
              <div className="flex items-center justify-between mb-3.5">
                <h2 className="text-[15.5px] font-extrabold text-ink">Upcoming</h2>
                <button onClick={() => navigate('/calendar')} className="text-[12.5px] font-bold text-[#6B52D6] hover:underline">
                  See All
                </button>
              </div>
              {upcomingEvents.length === 0 ? (
                <EmptyState icon={CalIcon} color="sky" title="Clear schedule" description="Add deadlines or calendar events to see them here." />
              ) : (
                <div className="space-y-3">
                  {upcomingEvents.map((ev) => {
                    const d = new Date(ev.start_at);
                    const mon = isNaN(d.getTime()) ? ev.start_at.slice(5, 7) : d.toLocaleDateString(undefined, { month: 'short' }).toUpperCase();
                    const dayNum = isNaN(d.getTime()) ? ev.start_at.slice(8, 10) : String(d.getDate());
                    const st = PASTEL_STYLES[ev.color || 'sky'] || PASTEL_STYLES.sky;
                    return (
                      <div key={ev.id} className="flex items-center gap-3">
                        <div className="w-11 h-11 rounded-[12px] flex flex-col items-center justify-center shrink-0" style={{ background: st.tint, color: st.text }}>
                          <span className="text-[9.5px] font-extrabold leading-none">{mon}</span>
                          <span className="text-[15px] font-extrabold leading-tight tabular-nums">{dayNum}</span>
                        </div>
                        <div className="min-w-0">
                          <div className="text-[13.5px] font-bold text-ink truncate">{ev.title}</div>
                          <div className="text-[11.5px] text-ink-muted truncate">{ev.all_day ? 'All day' : ev.start_at.slice(11, 16) || ev.calendar_type}</div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        );

      case 'habits':
        return (
          <section key="habits" className="clay-card p-5">
            <div className="flex items-center justify-between mb-3.5">
              <h2 className="text-[16.5px] font-extrabold text-ink">Build Better Habits</h2>
              <button onClick={() => navigate('/habits')} className="text-[12.5px] font-bold text-[#6B52D6] hover:underline">
                Manage Habits
              </button>
            </div>
            {habits.length === 0 ? (
              <EmptyState
                icon={Repeat}
                color="mint"
                title="No habits tracked yet"
                description="Add daily or weekly habits like coding, reading, hydration, or workouts."
                action={
                  <button onClick={() => navigate('/habits')} className="clay-btn-primary px-4 py-2 text-[12.5px] font-bold">
                    Create Habit
                  </button>
                }
              />
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
                {habits.slice(0, 4).map((h) => {
                  const st = PASTEL_STYLES[h.color || 'mint'] || PASTEL_STYLES.mint;
                  const doneToday = h.logs.some((l) => l.log_date === today && l.status === 'completed');
                  return (
                    <button
                      key={h.id}
                      onClick={() => toggleHabitToday(h)}
                      className="clay-tinted p-4 text-left hover:-translate-y-0.5 transition-transform"
                      style={{ background: st.tint }}
                    >
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-[13.5px] font-extrabold text-ink truncate">{h.name}</span>
                        <span className="w-6 h-6 rounded-full flex items-center justify-center" style={{ background: doneToday ? st.accent : '#FFFFFF', color: doneToday ? '#FFFFFF' : st.text }}>
                          <CheckCircle2 size={14} />
                        </span>
                      </div>
                      <div className="text-[12px] font-bold mb-2" style={{ color: st.text }}>
                        {h.current_streak} day streak · {h.completion_rate_30d}% (30d)
                      </div>
                      <PastelBar value={h.completion_rate_30d} color={h.color || 'mint'} height={7} />
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        );

      case 'activity_chart':
        return (
          <section key="activity_chart" className="clay-card p-5">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h2 className="text-[16.5px] font-extrabold text-ink">Weekly Productivity Overview</h2>
                <p className="text-[12px] text-ink-muted">Completed tasks across the last 7 days (live SQLite records)</p>
              </div>
              <StatusPill color="lavender">Last 7 Days</StatusPill>
            </div>
            <div className="h-[200px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={weeklySeries} margin={{ top: 10, right: 12, left: -18, bottom: 0 }}>
                  <defs>
                    <linearGradient id="lifeosLav" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#8E75EA" stopOpacity={0.38} />
                      <stop offset="95%" stopColor="#8E75EA" stopOpacity={0.03} />
                    </linearGradient>
                  </defs>
                  <XAxis dataKey="day" axisLine={false} tickLine={false} tick={{ fill: '#6B6284', fontSize: 12, fontWeight: 700 }} />
                  <YAxis allowDecimals={false} axisLine={false} tickLine={false} tick={{ fill: '#6B6284', fontSize: 12 }} />
                  <Tooltip
                    contentStyle={{
                      background: '#FFFFFF',
                      border: 'none',
                      borderRadius: 14,
                      boxShadow: '0 8px 20px rgba(74,58,112,0.16)',
                      fontWeight: 700,
                      color: '#231D36',
                    }}
                  />
                  <Area type="monotone" dataKey="tasks" name="Tasks Done" stroke="#6B52D6" strokeWidth={3} fill="url(#lifeosLav)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </section>
        );

      case 'wellness_finance':
        return (
          <section key="wellness_finance" className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
            <button onClick={() => navigate('/health')} className="clay-card clay-card-hover p-4 text-left flex items-center gap-3.5">
              <SquircleIcon icon={Droplets} color="sky" size="lg" />
              <div>
                <div className="text-[12px] font-bold text-ink-muted">Water Today</div>
                <div className="text-[19px] font-extrabold text-ink tabular-nums">{summary?.water_today_ml ?? 0} ml</div>
                <div className="text-[11px] font-semibold text-ink-secondary">Target {settings.daily_water_target_ml || '2500'} ml</div>
              </div>
            </button>

            <button onClick={() => navigate('/health')} className="clay-card clay-card-hover p-4 text-left flex items-center gap-3.5">
              <SquircleIcon icon={Moon} color="lavender" size="lg" />
              <div>
                <div className="text-[12px] font-bold text-ink-muted">Last Sleep</div>
                <div className="text-[19px] font-extrabold text-ink tabular-nums">
                  {summary?.sleep_last_min ? `${Math.floor(summary.sleep_last_min / 60)}h ${summary.sleep_last_min % 60}m` : '—'}
                </div>
                <div className="text-[11px] font-semibold text-ink-secondary">Tap to log rest</div>
              </div>
            </button>

            <button onClick={() => navigate('/mood')} className="clay-card clay-card-hover p-4 text-left flex items-center gap-3.5">
              <SquircleIcon icon={Smile} color="blush" size="lg" />
              <div>
                <div className="text-[12px] font-bold text-ink-muted">Mood Today</div>
                <div className="text-[19px] font-extrabold text-ink">
                  {summary?.mood_today ? `${summary.mood_today.mood_score}/5` : 'Not logged'}
                </div>
                <div className="text-[11px] font-semibold text-ink-secondary">{summary?.mood_today?.mood_label || 'Check in now'}</div>
              </div>
            </button>

            <button onClick={() => navigate('/finance')} className="clay-card clay-card-hover p-4 text-left flex items-center gap-3.5">
              <SquircleIcon icon={Wallet} color="mint" size="lg" />
              <div className="min-w-0">
                <div className="text-[12px] font-bold text-ink-muted">Month Net</div>
                <div className="text-[19px] font-extrabold text-ink tabular-nums truncate">
                  {formatMoney((summary?.income_month_minor ?? 0) - (summary?.expense_month_minor ?? 0), sym)}
                </div>
                <div className="text-[11px] font-semibold text-ink-secondary truncate">
                  Spent {formatMoney(summary?.expense_month_minor ?? 0, sym)}
                </div>
              </div>
            </button>
          </section>
        );

      case 'motivation':
        return (
          <section key="motivation" className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="clay-card p-5 lg:col-span-2">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-[15.5px] font-extrabold text-ink">Recent Notes</h2>
                <button onClick={() => navigate('/notes')} className="text-[12.5px] font-bold text-[#6B52D6] hover:underline">
                  Open Notes
                </button>
              </div>
              {(!summary?.recent_notes || summary.recent_notes.length === 0) ? (
                <p className="text-[13px] text-ink-muted py-4">No notes yet. Capture ideas, study notes, and project docs locally.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {summary.recent_notes.map((n) => (
                    <button
                      key={n.id}
                      onClick={() => navigate('/notes')}
                      className="flex items-center gap-2.5 p-3 rounded-[14px] bg-canvas-alt/70 hover:bg-lavender-tint transition-colors text-left"
                    >
                      <FileText size={16} className="text-[#6B52D6] shrink-0" />
                      <div className="min-w-0">
                        <div className="text-[13px] font-bold text-ink truncate">{n.title}</div>
                        <div className="text-[11px] text-ink-muted">{n.updated_at.slice(0, 10)}</div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="clay-tinted p-5 flex items-center gap-4" style={{ background: '#FEF1CC' }}>
              <img src="/assets/happy-cloud.jpg" alt="Smiling pastel cloud" className="w-20 h-20 rounded-[18px] object-cover shrink-0" />
              <div>
                <h3 className="text-[17px] font-extrabold text-[#231D36] leading-snug">Small steps every day.</h3>
                <p className="text-[12.5px] font-semibold text-[#5E4A1D] mt-1">
                  Everything here stays private on your device. Focus on one meaningful win right now.
                </p>
              </div>
            </div>
          </section>
        );

      default:
        return null;
    }
  };

  return (
    <div className="space-y-5 max-w-[1440px] mx-auto">
      <DashboardExtrasBar dailyProgress={summary?.daily_progress ?? 0} level={summary?.level ?? 1} />
      {widgets.filter((w) => w.visible).map((w) => renderWidget(w.id))}

      <Modal open={customizeOpen} onClose={() => setCustomizeOpen(false)} title="Customize Dashboard" subtitle="Show, hide, or reorder dashboard sections">
        <div className="space-y-2">
          {widgets.map((w, idx) => (
            <div key={w.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-[14px] bg-canvas-alt/70">
              <span className="text-[13.5px] font-bold text-ink">{WIDGET_LABELS[w.id] || w.id}</span>
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => moveWidget(idx, -1)}
                  disabled={idx === 0}
                  className="w-7 h-7 rounded-full bg-white flex items-center justify-center disabled:opacity-35"
                  aria-label="Move up"
                >
                  <ArrowUp size={14} />
                </button>
                <button
                  onClick={() => moveWidget(idx, 1)}
                  disabled={idx === widgets.length - 1}
                  className="w-7 h-7 rounded-full bg-white flex items-center justify-center disabled:opacity-35"
                  aria-label="Move down"
                >
                  <ArrowDown size={14} />
                </button>
                <button
                  onClick={() => {
                    const next = widgets.map((item) => (item.id === w.id ? { ...item, visible: !item.visible } : item));
                    void saveLayout(next);
                  }}
                  className={`px-3 py-1 rounded-full text-[11.5px] font-bold inline-flex items-center gap-1 ${w.visible ? 'bg-mint-tint text-mint-dark' : 'bg-white text-ink-muted'}`}
                >
                  {w.visible ? <Eye size={13} /> : <EyeOff size={13} />} {w.visible ? 'Shown' : 'Hidden'}
                </button>
              </div>
            </div>
          ))}
        </div>
      </Modal>
    </div>
  );
}

function KpiCard({
  title,
  value,
  sub,
  color,
  icon,
  spark,
  onClick,
}: {
  title: string;
  value: string;
  sub: string;
  color: PastelColor;
  icon: LucideIcon;
  spark: Array<{ v: number }>;
  onClick?: () => void;
}) {
  const st = PASTEL_STYLES[color];
  return (
    <button
      onClick={onClick}
      className="clay-tinted clay-card-hover p-4 text-left flex flex-col justify-between"
      style={{ background: `linear-gradient(160deg, ${st.tint} 0%, #FFFFFF 100%)` }}
    >
      <div className="flex items-start justify-between gap-2 mb-2">
        <SquircleIcon icon={icon} color={color} size="md" />
        <div className="w-24 h-10">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={spark.length ? spark : [{ v: 0 }, { v: 0 }]}>
              <Area type="monotone" dataKey="v" stroke={st.accent} strokeWidth={2.5} fill={st.mid} fillOpacity={0.35} dot={false} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>
      <div className="text-[12px] font-bold text-ink-secondary">{title}</div>
      <div className="text-[26px] font-extrabold text-ink leading-tight tabular-nums">{value}</div>
      <div className="text-[11.5px] font-bold mt-0.5" style={{ color: st.text }}>{sub}</div>
    </button>
  );
}
