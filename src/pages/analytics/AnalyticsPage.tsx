import React, { useCallback, useEffect, useState } from 'react';
import { BarChart, Bar, AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts';
import { Download, Printer } from 'lucide-react';
import { api, formatMoney, isTauri } from '@/services/api';
import { useAppStore } from '@/stores/appStore';
import { PageHeader, StatusPill } from '@/components/ui/Clay';

interface Report {
  window_days: number;
  since: string;
  until: string;
  tasks_done: number;
  tasks_open: number;
  focus_minutes: number;
  learning_minutes: number;
  habit_completions: number;
  avg_mood: number;
  avg_sleep_hours: number;
  income_minor: number;
  expense_minor: number;
  net_minor: number;
  daily_trend: Array<{ date: string; label: string; tasks_done: number; focus_minutes: number; mood?: number | null; habits_done: number }>;
  goal_breakdown: Array<{ category: string; count: number; avg_progress: number }>;
  expense_by_category: Array<{ category: string; amount_minor: number }>;
}

export default function AnalyticsPage() {
  const { settings, toast } = useAppStore();
  const [days, setDays] = useState(30);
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

  useEffect(() => { void load(); }, [load]);

  return (
    <div className="space-y-5 max-w-[1440px] mx-auto">
      <PageHeader
        title="Analytics & Reports"
        subtitle={rep ? `Live SQLite records from ${rep.since} to ${rep.until}` : 'Aggregated directly from your local database'}
        actions={
          <>
            <div className="flex bg-canvas-alt p-1 rounded-full">
              {[7, 30, 90, 365].map((d) => (
                <button key={d} onClick={() => setDays(d)} className={`px-3 py-1 rounded-full text-[12px] font-extrabold ${days === d ? 'bg-white text-[#5B43C4] shadow-sm' : 'text-ink-muted'}`}>
                  {d}d
                </button>
              ))}
            </div>
            <button onClick={async () => { const p = await api<string>('export_all_json'); toast(`Exported JSON to ${p}`); }} className="clay-btn-secondary px-3.5 py-2 text-[12.5px] font-bold inline-flex items-center gap-1.5">
              <Download size={14} /> JSON
            </button>
            <button onClick={async () => { const p = await api<string>('export_transactions_csv'); toast(`Exported CSV to ${p}`); }} className="clay-btn-secondary px-3.5 py-2 text-[12.5px] font-bold inline-flex items-center gap-1.5">
              <Download size={14} /> CSV
            </button>
            <button onClick={() => window.print()} className="clay-btn-primary px-4 py-2 text-[12.5px] font-bold inline-flex items-center gap-1.5">
              <Printer size={14} /> Print / PDF
            </button>
          </>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Tasks Completed', val: rep?.tasks_done ?? 0, bg: '#EFEAFD' },
          { label: 'Focus Hours', val: `${((rep?.focus_minutes ?? 0) / 60).toFixed(1)}h`, bg: '#FEF3D4' },
          { label: 'Habit Check-ins', val: rep?.habit_completions ?? 0, bg: '#E6F6EC' },
          { label: 'Learning Hours', val: `${((rep?.learning_minutes ?? 0) / 60).toFixed(1)}h`, bg: '#E8F2FE' },
          { label: 'Average Mood', val: rep?.avg_mood ? `${rep.avg_mood}/5` : '—', bg: '#FCE8F0' },
          { label: 'Average Sleep', val: rep?.avg_sleep_hours ? `${rep.avg_sleep_hours}h` : '—', bg: '#EFEAFD' },
          { label: 'Income', val: formatMoney(rep?.income_minor ?? 0, sym), bg: '#E6F6EC' },
          { label: 'Net Savings', val: formatMoney(rep?.net_minor ?? 0, sym), bg: '#FCEBE3' },
        ].map((k) => (
          <div key={k.label} className="clay-tinted p-4" style={{ background: `linear-gradient(160deg,${k.bg},#FFFFFF)` }}>
            <div className="text-[12px] font-bold text-ink-secondary">{k.label}</div>
            <div className="text-[24px] font-extrabold text-ink tabular-nums mt-1">{k.val}</div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="clay-card p-5">
          <h2 className="text-[16px] font-extrabold text-ink mb-3">Tasks & Habits Trend</h2>
          <div className="h-[240px]">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={rep?.daily_trend ?? []}>
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#6B6284' }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#6B6284' }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ borderRadius: 12, border: 'none', boxShadow: '0 8px 20px rgba(74,58,112,0.16)' }} />
                <Area type="monotone" dataKey="tasks_done" name="Tasks Done" stroke="#6B52D6" strokeWidth={2.5} fill="#DDD3FB" />
                <Area type="monotone" dataKey="habits_done" name="Habits Done" stroke="#3DA56D" strokeWidth={2} fill="#C7ECD5" fillOpacity={0.5} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="clay-card p-5">
          <h2 className="text-[16px] font-extrabold text-ink mb-3">Focus Minutes by Day</h2>
          <div className="h-[240px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={rep?.daily_trend ?? []}>
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#6B6284' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#6B6284' }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ borderRadius: 12, border: 'none', boxShadow: '0 8px 20px rgba(74,58,112,0.16)' }} />
                <Bar dataKey="focus_minutes" name="Focus (min)" fill="#F8CA57" radius={[8, 8, 4, 4]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="clay-card p-5">
          <h2 className="text-[16px] font-extrabold text-ink mb-3">Goals by Category</h2>
          {(rep?.goal_breakdown ?? []).length === 0 ? (
            <p className="text-[13px] text-ink-muted py-4">No goals recorded yet.</p>
          ) : (
            <div className="space-y-2">
              {rep!.goal_breakdown.map((g) => (
                <div key={g.category} className="flex items-center justify-between p-3 rounded-[12px] bg-canvas-alt/60 text-[13px] font-bold">
                  <span>{g.category} ({g.count})</span>
                  <StatusPill color="lavender">{g.avg_progress}% avg</StatusPill>
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="clay-card p-5">
          <h2 className="text-[16px] font-extrabold text-ink mb-3">Expenses by Category</h2>
          {(rep?.expense_by_category ?? []).length === 0 ? (
            <p className="text-[13px] text-ink-muted py-4">No expenses recorded in this window.</p>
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
    </div>
  );
}
