import React, { useEffect, useState } from 'react';
import { BookOpen, CheckCircle2, Clock, Printer, Repeat, Smile, Sparkles, Wallet } from 'lucide-react';
import { api, formatMoney, isTauri } from '@/services/api';
import { useAppStore } from '@/stores/appStore';
import { Modal, PastelBar, StatusPill, formatDisplayDate } from '@/components/ui/Clay';

interface WeeklyReport {
  since: string;
  until: string;
  tasks_done: number;
  focus_minutes: number;
  learning_minutes: number;
  habit_completions: number;
  avg_mood: number;
  avg_sleep_hours: number;
  income_minor: number;
  expense_minor: number;
  net_minor: number;
  goal_breakdown: Array<{ category: string; count: number; avg_progress: number }>;
  learning_by_skill: Array<{ skill: string; minutes: number }>;
}

export function WeeklyReviewModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { settings } = useAppStore();
  const [rep, setRep] = useState<WeeklyReport | null>(null);
  const [loading, setLoading] = useState(false);
  const sym = settings.currency_symbol || '₹';

  useEffect(() => {
    if (!open || !isTauri()) return;
    setLoading(true);
    api<WeeklyReport>('get_analytics_report', { days: 7 })
      .then(setRep)
      .catch(() => setRep(null))
      .finally(() => setLoading(false));
  }, [open]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Weekly Review"
      subtitle={
        rep
          ? `${formatDisplayDate(rep.since)} – ${formatDisplayDate(rep.until)}`
          : 'Your last 7 days at a glance'
      }
      maxWidth="max-w-xl"
    >
      {loading ? (
        <p className="text-[13px] text-ink-muted text-center py-8">Compiling your weekly recap...</p>
      ) : !rep ? (
        <p className="text-[13px] text-ink-muted text-center py-8">No weekly data available yet.</p>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {[
              { label: 'Tasks Done', val: rep.tasks_done, icon: CheckCircle2, bg: '#EFEAFD', text: '#4832A8' },
              { label: 'Focus Time', val: `${(rep.focus_minutes / 60).toFixed(1)}h`, icon: Clock, bg: '#FEF3D4', text: '#7A5205' },
              { label: 'Habit Check-ins', val: rep.habit_completions, icon: Repeat, bg: '#E6F6EC', text: '#1F6B43' },
              { label: 'Learning', val: `${(rep.learning_minutes / 60).toFixed(1)}h`, icon: BookOpen, bg: '#E8F2FE', text: '#1E5394' },
              { label: 'Avg Mood', val: rep.avg_mood ? `${rep.avg_mood}/5` : '—', icon: Smile, bg: '#FCE8F0', text: '#8D2E55' },
              { label: 'Net Savings', val: formatMoney(rep.net_minor, sym), icon: Wallet, bg: '#E6F6EC', text: '#1F6B43' },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.label} className="p-3 rounded-[14px]" style={{ background: item.bg }}>
                  <div className="flex items-center gap-1.5 text-[11px] font-bold" style={{ color: item.text }}>
                    <Icon size={13} /> {item.label}
                  </div>
                  <div className="text-[20px] font-extrabold text-ink tabular-nums mt-1">{item.val}</div>
                </div>
              );
            })}
          </div>

          {rep.learning_by_skill.length > 0 && (
            <div className="p-3.5 rounded-[14px] bg-canvas-alt/60 space-y-2">
              <div className="text-[12.5px] font-extrabold text-ink">Top Skills Studied</div>
              {rep.learning_by_skill.slice(0, 4).map((s) => (
                <div key={s.skill} className="flex items-center justify-between text-[12px] font-bold">
                  <span className="text-ink-secondary truncate">{s.skill}</span>
                  <StatusPill color="sky">{(s.minutes / 60).toFixed(1)}h</StatusPill>
                </div>
              ))}
            </div>
          )}

          {rep.goal_breakdown.length > 0 && (
            <div className="p-3.5 rounded-[14px] bg-canvas-alt/60 space-y-2">
              <div className="text-[12.5px] font-extrabold text-ink">Goal Progress Snapshot</div>
              {rep.goal_breakdown.slice(0, 4).map((g) => (
                <div key={g.category} className="space-y-1">
                  <div className="flex justify-between text-[12px] font-bold">
                    <span className="text-ink-secondary">{g.category}</span>
                    <span className="tabular-nums text-lavender-dark">{g.avg_progress}%</span>
                  </div>
                  <PastelBar value={g.avg_progress} color="lavender" height={6} />
                </div>
              ))}
            </div>
          )}

          <div className="p-3.5 rounded-[14px] bg-lavender-tint/45 space-y-1.5">
            <div className="text-[12px] font-extrabold text-lavender-dark inline-flex items-center gap-1.5">
              <Sparkles size={13} /> Reflection Prompts
            </div>
            <ul className="text-[12px] text-ink-secondary space-y-1 list-disc pl-4">
              <li>What single win made this week feel meaningful?</li>
              <li>Which habit or task deserves less friction next week?</li>
              <li>What is the #1 priority to lock in before Monday?</li>
            </ul>
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button type="button" onClick={() => window.print()} className="clay-btn-secondary px-4 py-2 text-[12.5px] font-bold inline-flex items-center gap-1.5">
              <Printer size={14} /> Print / PDF
            </button>
            <button type="button" onClick={onClose} className="clay-btn-primary px-5 py-2 text-[12.5px] font-bold">
              Done
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
