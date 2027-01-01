import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowDownRight,
  BookOpen,
  CheckCircle2,
  Clock,
  Download,
  Moon,
  PiggyBank,
  Printer,
  Repeat,
  Smile,
  Target,
  Timer,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { api, formatMoney, isTauri } from '@/services/api';
import { useAppStore } from '@/stores/appStore';
import type { PastelColor } from '@/types';
import {
  CompactEmptyState,
  PageHeader,
  PastelBar,
  SegmentedControl,
  SquircleIcon,
  StatusPill,
  formatDisplayDate,
} from '@/components/ui/Clay';
import { WrappedModal } from '@/components/WrappedModal';

interface Report {
  window_days: number;
  since: string;
  until: string;
  tasks_done: number;
  prev_tasks_done: number;
  tasks_open: number;
  focus_minutes: number;
  prev_focus_minutes: number;
  learning_minutes: number;
  prev_learning_minutes: number;
  habit_completions: number;
  prev_habit_completions: number;
  avg_mood: number;
  prev_avg_mood: number;
  avg_sleep_hours: number;
  prev_avg_sleep_hours: number;
  income_minor: number;
  prev_income_minor: number;
  expense_minor: number;
  prev_expense_minor: number;
  net_minor: number;
  prev_net_minor: number;
  daily_trend: Array<{
    date: string;
    label: string;
    tasks_done: number;
    focus_minutes: number;
    mood?: number | null;
    sleep_hours?: number | null;
    habits_done: number;
  }>;
  goal_breakdown: Array<{ category: string; count: number; avg_progress: number }>;
  expense_by_category: Array<{ category: string; amount_minor: number }>;
  learning_by_skill: Array<{ skill: string; minutes: number }>;
}

function pctDelta(cur: number, prev: number, days: number, invertGood = false): { text: string; tone: PastelColor } {
  if (cur === 0 && prev === 0) return { text: 'No change', tone: 'lavender' };
  if (prev === 0) return { text: `New vs prev ${days}d`, tone: invertGood ? 'peach' : 'mint' };
  const pct = Math.round(((cur - prev) / Math.abs(prev)) * 100);
  if (pct === 0) return { text: 'No change', tone: 'lavender' };
  const good = invertGood ? pct < 0 : pct > 0;
  return {
    text: `${pct > 0 ? '+' : ''}${pct}% vs prev ${days}d`,
    tone: good ? 'mint' : 'peach',
  };
}

function absDelta(cur: number, prev: number, unit: string, days: number): { text: string; tone: PastelColor } {
  if (cur === 0 && prev === 0) return { text: 'No change', tone: 'lavender' };
  if (prev === 0) return { text: `New vs prev ${days}d`, tone: 'mint' };
  const diff = Math.round((cur - prev) * 10) / 10;
  if (diff === 0) return { text: 'No change', tone: 'lavender' };
  return {
    text: `${diff > 0 ? '+' : ''}${diff}${unit} vs prev ${days}d`,
    tone: diff > 0 ? 'mint' : 'peach',
  };
}

function formatDuration(mins: number): string {
  if (mins >= 60) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return m > 0 ? `${h}h ${m}m` : `${h}h`;
  }
  return `${mins}m`;
}

export default function AnalyticsPage() {
  const { settings, toast } = useAppStore();
  const navigate = useNavigate();
  const [days, setDays] = useState(30);
  const [wrappedOpen, setWrappedOpen] = useState(false);
  const [rep, setRep] = useState<Report | null>(null);
  const sym = settings.currency_symbol || '₹';

  const load = useCallback(async () => {
    if (!isTauri()) return;
    try {
      setRep(await api<Report>('get_analytics_report', { days }));
    } catch (err) {
      toast(String(err), 'error');
    }
  }, [days, toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const hasActivityTrend = useMemo(
    () => (rep?.daily_trend ?? []).some((d) => d.tasks_done > 0 || d.habits_done > 0),
    [rep],
  );

  const hasFocusTrend = useMemo(
    () => (rep?.daily_trend ?? []).some((d) => d.focus_minutes > 0),
    [rep],
  );

  const hasMoodSleepTrend = useMemo(
    () => (rep?.daily_trend ?? []).some((d) => (d.mood ?? 0) > 0 || (d.sleep_hours ?? 0) > 0),
    [rep],
  );

  const hasSleepData = useMemo(
    () => (rep?.daily_trend ?? []).some((d) => (d.sleep_hours ?? 0) > 0),
    [rep],
  );

  const kpis: Array<{
    label: string;
    val: string | number;
    bg: string;
    icon: LucideIcon;
    color: PastelColor;
    delta: { text: string; tone: PastelColor };
  }> = [
    {
      label: 'Tasks Completed',
      val: rep?.tasks_done ?? 0,
      bg: '#EFEAFD',
      icon: CheckCircle2,
      color: 'lavender',
      delta: pctDelta(rep?.tasks_done ?? 0, rep?.prev_tasks_done ?? 0, days),
    },
    {
      label: 'Focus Hours',
      val: `${((rep?.focus_minutes ?? 0) / 60).toFixed(1)}h`,
      bg: '#FEF3D4',
      icon: Clock,
      color: 'butter',
      delta: pctDelta(rep?.focus_minutes ?? 0, rep?.prev_focus_minutes ?? 0, days),
    },
    {
      label: 'Habit Check-ins',
      val: rep?.habit_completions ?? 0,
      bg: '#E6F6EC',
      icon: Repeat,
      color: 'mint',
      delta: pctDelta(rep?.habit_completions ?? 0, rep?.prev_habit_completions ?? 0, days),
    },
    {
      label: 'Learning Hours',
      val: `${((rep?.learning_minutes ?? 0) / 60).toFixed(1)}h`,
      bg: '#E8F2FE',
      icon: BookOpen,
      color: 'sky',
      delta: pctDelta(rep?.learning_minutes ?? 0, rep?.prev_learning_minutes ?? 0, days),
    },
    {
      label: 'Average Mood',
      val: rep?.avg_mood ? `${rep.avg_mood}/5` : '—',
      bg: '#FCE8F0',
      icon: Smile,
      color: 'blush',
      delta: absDelta(rep?.avg_mood ?? 0, rep?.prev_avg_mood ?? 0, '', days),
    },
    {
      label: 'Average Sleep',
      val: rep?.avg_sleep_hours ? `${rep.avg_sleep_hours}h` : '—',
      bg: '#EFEAFD',
      icon: Moon,
      color: 'lavender',
      delta: absDelta(rep?.avg_sleep_hours ?? 0, rep?.prev_avg_sleep_hours ?? 0, 'h', days),
    },
    {
      label: 'Income',
      val: formatMoney(rep?.income_minor ?? 0, sym),
      bg: '#E6F6EC',
      icon: Wallet,
      color: 'mint',
      delta: pctDelta(rep?.income_minor ?? 0, rep?.prev_income_minor ?? 0, days),
    },
    {
      label: 'Expenses',
      val: formatMoney(rep?.expense_minor ?? 0, sym),
      bg: '#FCEBE3',
      icon: ArrowDownRight,
      color: 'peach',
      delta: pctDelta(rep?.expense_minor ?? 0, rep?.prev_expense_minor ?? 0, days, true),
    },
    {
      label: 'Net Savings',
      val: formatMoney(rep?.net_minor ?? 0, sym),
      bg: '#E8F2FE',
      icon: PiggyBank,
      color: 'sky',
      delta: pctDelta(rep?.net_minor ?? 0, rep?.prev_net_minor ?? 0, days),
    },
  ];

  const handleExportJson = async () => {
    try {
      const p = await api<string>('export_all_json');
      toast(`JSON backup saved to ${p}`, 'success');
    } catch (err) {
      toast(String(err), 'error');
    }
  };

  const handleExportCsv = async () => {
    try {
      const p = await api<string>('export_transactions_csv');
      toast(`CSV export saved to ${p}`, 'success');
    } catch (err) {
      toast(String(err), 'error');
    }
  };

  return (
    <div className="space-y-4 sm:space-y-5 max-w-[1440px] mx-auto">
      <PageHeader
        title="Analytics & Reports"
        subtitle={
          rep
            ? `Live data from ${formatDisplayDate(rep.since)} to ${formatDisplayDate(rep.until)}`
            : 'Aggregated directly from your local database'
        }
        actions={
          <div className="no-print flex flex-col sm:flex-row sm:items-center gap-2 w-full sm:w-auto">
            <SegmentedControl
              value={String(days)}
              onChange={(v) => setDays(Number(v))}
              fullWidth
              size="sm"
              options={[
                { id: '7', label: '7d' },
                { id: '30', label: '30d' },
                { id: '90', label: '90d' },
                { id: '365', label: '365d' },
              ]}
            />
            <div className="grid grid-cols-3 sm:flex gap-2 shrink-0">
              <button
                onClick={() => void handleExportJson()}
                className="bg-white border border-gray-200/90 shadow-sm rounded-full px-3 h-9 text-[12px] font-bold text-ink inline-flex items-center justify-center gap-1 hover:bg-canvas-alt"
              >
                <Download size={13} /> JSON
              </button>
              <button
                onClick={() => void handleExportCsv()}
                className="bg-white border border-gray-200/90 shadow-sm rounded-full px-3 h-9 text-[12px] font-bold text-ink inline-flex items-center justify-center gap-1 hover:bg-canvas-alt"
              >
                <Download size={13} /> CSV
              </button>
              <button
                onClick={() => window.print()}
                className="clay-btn-primary px-3 h-9 text-[12px] font-bold inline-flex items-center justify-center gap-1 whitespace-nowrap"
              >
                <Printer size={13} /> PDF
              </button>
            </div>
            <button
              type="button"
              onClick={() => setWrappedOpen(true)}
              className="clay-btn-secondary px-3.5 h-9 text-[12px] font-bold whitespace-nowrap"
            >
              Wrapped
            </button>
          </div>
        }
      />

      {/* Compact 2-Column KPI Grid (Net Savings spans full width on mobile) */}
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
        {kpis.map((k) => {
          const isNet = k.label === 'Net Savings';
          return (
            <div
              key={k.label}
              className={`clay-tinted p-3.5 sm:p-4 flex items-start justify-between gap-2 ${
                isNet ? 'col-span-2 lg:col-span-1' : ''
              }`}
              style={{ background: `linear-gradient(160deg,${k.bg},#FFFFFF)` }}
            >
              <div className="min-w-0 space-y-1">
                <div className="text-[11px] sm:text-[12px] font-bold text-ink-secondary truncate">{k.label}</div>
                <div className="text-[20px] sm:text-[23px] font-extrabold text-ink tabular-nums leading-tight">{k.val}</div>
                <StatusPill color={k.delta.tone} className="text-[10px] px-2 py-0.5">
                  {k.delta.text}
                </StatusPill>
              </div>
              <SquircleIcon icon={k.icon} color={k.color} size="sm" />
            </div>
          );
        })}
      </div>

      {/* Main Trend Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="clay-card p-4 sm:p-5 space-y-3">
          <div className="space-y-1.5">
            <h2 className="text-[16px] font-extrabold text-ink">Tasks & Habits Trend</h2>
            <div className="flex items-center gap-3 text-[11.5px] font-bold text-ink-secondary">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#6B52D6]" /> Tasks Done
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#3DA56D]" /> Habits Done
              </span>
            </div>
          </div>

          {!hasActivityTrend ? (
            <CompactEmptyState
              icon={CheckCircle2}
              message="No tasks or habits logged in this range"
              actionLabel="Open Tasks"
              onAction={() => navigate('/tasks')}
              className="h-[210px]"
            />
          ) : (
            <div className="h-[220px]">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={rep?.daily_trend ?? []} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke="#E5E7EB" strokeDasharray="3 3" />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#6B6284' }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#6B6284' }} axisLine={false} tickLine={false} width={30} />
                  <Tooltip
                    contentStyle={{ borderRadius: 12, border: 'none', boxShadow: '0 8px 20px rgba(74,58,112,0.16)' }}
                    labelStyle={{ fontWeight: 800, color: '#231D36', marginBottom: 4 }}
                  />
                  <Area type="monotone" dataKey="tasks_done" name="Tasks Done" stroke="#6B52D6" strokeWidth={2.5} fill="#DDD3FB" />
                  <Area type="monotone" dataKey="habits_done" name="Habits Done" stroke="#3DA56D" strokeWidth={2} fill="#C7ECD5" fillOpacity={0.55} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="clay-card p-4 sm:p-5 space-y-3">
          <div className="space-y-1.5">
            <h2 className="text-[16px] font-extrabold text-ink">Focus Minutes by Day</h2>
            <div className="flex items-center gap-3 text-[11.5px] font-bold text-ink-secondary">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#F8CA57]" /> Focus (min)
              </span>
            </div>
          </div>

          {!hasFocusTrend ? (
            <CompactEmptyState
              icon={Timer}
              message="No focus sessions in this range"
              actionLabel="Open Focus Mode"
              onAction={() => navigate('/focus')}
              className="h-[210px]"
            />
          ) : (
            <div className="h-[220px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={rep?.daily_trend ?? []} margin={{ top: 8, right: 8, left: -4, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke="#E5E7EB" strokeDasharray="3 3" />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#6B6284' }} axisLine={false} tickLine={false} />
                  <YAxis
                    allowDecimals={false}
                    tickFormatter={(v) => `${v}m`}
                    tick={{ fontSize: 11, fill: '#6B6284' }}
                    axisLine={false}
                    tickLine={false}
                    width={42}
                  />
                  <Tooltip
                    formatter={(value: number) => [`${value} min`, 'Focus Time']}
                    contentStyle={{ borderRadius: 12, border: 'none', boxShadow: '0 8px 20px rgba(74,58,112,0.16)' }}
                    labelStyle={{ fontWeight: 800, color: '#231D36', marginBottom: 4 }}
                  />
                  <Bar dataKey="focus_minutes" name="Focus (min)" fill="#F8CA57" radius={[8, 8, 4, 4]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Mood & Sleep Trend + Learning Hours by Skill */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="clay-card p-4 sm:p-5 space-y-3">
          <div className="space-y-1.5">
            <h2 className="text-[16px] font-extrabold text-ink">Mood & Sleep Trend</h2>
            <div className="flex flex-wrap items-center gap-3 text-[11.5px] font-bold text-ink-secondary">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#D85A8B]" /> Mood (1–5)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#3B82D6]" /> Sleep (hrs)
              </span>
            </div>
          </div>

          {!hasMoodSleepTrend ? (
            <CompactEmptyState
              icon={Smile}
              message="No mood or sleep entries in this range"
              actionLabel="Open Mood Tracker"
              onAction={() => navigate('/mood')}
              className="h-[200px]"
            />
          ) : (
            <>
              <div className="h-[210px]">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={rep?.daily_trend ?? []} margin={{ top: 8, right: hasSleepData ? 4 : 12, left: -10, bottom: 0 }}>
                    <CartesianGrid vertical={false} stroke="#E5E7EB" strokeDasharray="3 3" />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#6B6284' }} axisLine={false} tickLine={false} padding={{ left: 10, right: 10 }} />
                    <YAxis
                      yAxisId="mood"
                      domain={[1, 5]}
                      ticks={[1, 2, 3, 4, 5]}
                      tick={{ fontSize: 10.5, fill: '#D85A8B' }}
                      axisLine={false}
                      tickLine={false}
                      width={26}
                    />
                    {hasSleepData && (
                      <YAxis
                        yAxisId="sleep"
                        orientation="right"
                        tickFormatter={(v) => `${v}h`}
                        tick={{ fontSize: 10.5, fill: '#3B82D6' }}
                        axisLine={false}
                        tickLine={false}
                        width={32}
                      />
                    )}
                    <Tooltip
                      contentStyle={{ borderRadius: 12, border: 'none', boxShadow: '0 8px 20px rgba(74,58,112,0.16)' }}
                      labelStyle={{ fontWeight: 800, color: '#231D36', marginBottom: 4 }}
                    />
                    <Line yAxisId="mood" type="monotone" dataKey="mood" name="Mood (1–5)" stroke="#D85A8B" strokeWidth={2.5} dot={{ r: 3.5 }} connectNulls />
                    {hasSleepData && (
                      <Line yAxisId="sleep" type="monotone" dataKey="sleep_hours" name="Sleep (hrs)" stroke="#3B82D6" strokeWidth={2.5} dot={{ r: 3 }} connectNulls />
                    )}
                  </LineChart>
                </ResponsiveContainer>
              </div>
              {!hasSleepData && (
                <p className="text-[11.5px] text-ink-muted font-medium">
                  No sleep logs yet in this period — add entries in Health &amp; Wellness to overlay sleep hours.
                </p>
              )}
            </>
          )}
        </div>

        <div className="clay-card p-4 sm:p-5 space-y-3">
          <h2 className="text-[16px] font-extrabold text-ink">Learning Hours by Skill</h2>
          {(rep?.learning_by_skill ?? []).length === 0 ? (
            <CompactEmptyState
              icon={BookOpen}
              message="No learning sessions logged in this range"
              actionLabel="Open Learning"
              onAction={() => navigate('/learning')}
              className="h-[200px]"
            />
          ) : (
            <div className="space-y-3">
              {(() => {
                const maxMins = Math.max(1, ...(rep?.learning_by_skill ?? []).map((x) => x.minutes));
                return rep!.learning_by_skill.map((sk) => (
                  <div key={sk.skill} className="space-y-1">
                    <div className="flex items-center justify-between text-[13px] font-bold">
                      <span className="text-ink truncate">{sk.skill}</span>
                      <span className="text-sky-dark tabular-nums">{formatDuration(sk.minutes)}</span>
                    </div>
                    <PastelBar value={(sk.minutes / maxMins) * 100} color="sky" height={7} />
                  </div>
                ));
              })()}
            </div>
          )}
        </div>
      </div>

      {/* Breakdowns */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="clay-card p-4 sm:p-5 space-y-3">
          <h2 className="text-[16px] font-extrabold text-ink">Goals by Category</h2>
          {(rep?.goal_breakdown ?? []).length === 0 ? (
            <CompactEmptyState
              icon={Target}
              message="No goals recorded yet"
              actionLabel="Open Goals"
              onAction={() => navigate('/goals')}
            />
          ) : (
            <div className="space-y-2">
              {rep!.goal_breakdown.map((g) => (
                <div key={g.category} className="flex items-center justify-between p-3 rounded-[12px] bg-canvas-alt/60 text-[13px] font-bold">
                  <span>
                    {g.category} ({g.count})
                  </span>
                  <StatusPill color="lavender">{g.avg_progress}% avg</StatusPill>
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="clay-card p-4 sm:p-5 space-y-3">
          <h2 className="text-[16px] font-extrabold text-ink">Expenses by Category</h2>
          {(rep?.expense_by_category ?? []).length === 0 ? (
            <CompactEmptyState
              icon={Wallet}
              message="No expenses recorded in this window"
              actionLabel="Open Finance"
              onAction={() => navigate('/finance')}
            />
          ) : (
            <div className="space-y-2">
              {rep!.expense_by_category.map((e) => (
                <div key={e.category} className="flex items-center justify-between p-3 rounded-[12px] bg-canvas-alt/60 text-[13px] font-bold">
                  <span>{e.category}</span>
                  <span className="tabular-nums text-peach-dark">{formatMoney(e.amount_minor, sym)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Personal Correlations Insight */}
      {rep && rep.daily_trend.length > 0 && (() => {
        const goodSleep = rep.daily_trend.filter((d) => (d.sleep_hours ?? 0) >= 7);
        const lowSleep = rep.daily_trend.filter((d) => (d.sleep_hours ?? 0) > 0 && (d.sleep_hours ?? 0) < 7);
        const avg = (arr: number[]) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0);
        const gsTasks = avg(goodSleep.map((d) => d.tasks_done));
        const lsTasks = avg(lowSleep.map((d) => d.tasks_done));
        return (
          <div className="clay-card p-4 sm:p-5 space-y-1.5">
            <h3 className="text-[14.5px] font-extrabold text-ink">Personal Insights</h3>
            <p className="text-[12.5px] text-ink-secondary">
              {goodSleep.length > 0 && lowSleep.length > 0
                ? `On days you sleep 7h+, you complete ${gsTasks.toFixed(1)} tasks vs ${lsTasks.toFixed(1)} on shorter sleep days.`
                : `You averaged ${(rep.focus_minutes / Math.max(1, days)).toFixed(0)} focus min/day and ${((rep.tasks_done) / Math.max(1, days)).toFixed(1)} completed tasks/day over the last ${days} days.`}
            </p>
          </div>
        );
      })()}

      <WrappedModal open={wrappedOpen} onClose={() => setWrappedOpen(false)} />
    </div>
  );
}
