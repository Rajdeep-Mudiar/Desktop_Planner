import React, { useEffect, useState } from 'react';
import { Award, BookOpen, CheckCircle2, Clock, Printer, Repeat, Smile, Sparkles, Wallet } from 'lucide-react';
import { api, formatMoney, isTauri } from '@/services/api';
import { useAppStore } from '@/stores/appStore';
import { Modal } from '@/components/ui/Clay';

interface YearRep {
  tasks_done: number;
  focus_minutes: number;
  learning_minutes: number;
  habit_completions: number;
  avg_mood: number;
  net_minor: number;
  income_minor: number;
  expense_minor: number;
}

export function WrappedModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { settings } = useAppStore();
  const [rep, setRep] = useState<YearRep | null>(null);
  const sym = settings.currency_symbol || '₹';
  const year = new Date().getFullYear();

  useEffect(() => {
    if (!open || !isTauri()) return;
    api<YearRep>('get_analytics_report', { days: 365 }).then(setRep).catch(() => setRep(null));
  }, [open]);

  const exportHtmlSummary = () => {
    if (!rep) return;
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>LIFE OS Wrapped ${year}</title>
<style>body{font-family:system-ui,sans-serif;background:#FBF7F3;color:#231D36;padding:32px;max-width:720px;margin:auto}
h1{font-size:32px;margin:0 0 8px}.grid{display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-top:20px}
.card{background:#fff;border-radius:18px;padding:18px;box-shadow:0 8px 20px rgba(74,58,112,.1)}.val{font-size:28px;font-weight:800;margin-top:4px;color:#5B43C4}</style>
</head><body><h1>LIFE OS ${year} Wrapped</h1><p>A private, locally generated snapshot of your year.</p>
<div class="grid">
<div class="card"><div>Tasks Completed</div><div class="val">${rep.tasks_done}</div></div>
<div class="card"><div>Focus Hours</div><div class="val">${(rep.focus_minutes / 60).toFixed(1)}h</div></div>
<div class="card"><div>Habit Check-ins</div><div class="val">${rep.habit_completions}</div></div>
<div class="card"><div>Learning Hours</div><div class="val">${(rep.learning_minutes / 60).toFixed(1)}h</div></div>
<div class="card"><div>Average Mood</div><div class="val">${rep.avg_mood ? `${rep.avg_mood}/5` : '—'}</div></div>
<div class="card"><div>Net Savings</div><div class="val">${formatMoney(rep.net_minor, sym)}</div></div>
</div></body></html>`;
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `LIFE-OS-Wrapped-${year}.html`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Modal open={open} onClose={onClose} title={`LIFE OS ${year} Wrapped`} subtitle="Your year in real local milestones" maxWidth="max-w-lg">
      {!rep ? (
        <p className="text-[13px] text-ink-muted py-8 text-center">Loading your year...</p>
      ) : (
        <div className="space-y-4">
          <div className="p-5 rounded-[22px] text-center space-y-1" style={{ background: 'linear-gradient(135deg, #EFEAFD, #FCE8F0, #FEF3D4)' }}>
            <Award size={28} className="text-[#6B52D6] mx-auto" />
            <div className="text-[22px] font-extrabold text-ink">What a year, {settings.user_name || 'Friend'}!</div>
            <div className="text-[12.5px] font-semibold text-ink-secondary">100% locally calculated from your own data</div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            {[
              { label: 'Tasks Crushed', val: rep.tasks_done, icon: CheckCircle2, bg: '#EFEAFD' },
              { label: 'Deep Focus', val: `${(rep.focus_minutes / 60).toFixed(1)}h`, icon: Clock, bg: '#FEF3D4' },
              { label: 'Habits Logged', val: rep.habit_completions, icon: Repeat, bg: '#E6F6EC' },
              { label: 'Hours Learned', val: `${(rep.learning_minutes / 60).toFixed(1)}h`, icon: BookOpen, bg: '#E8F2FE' },
              { label: 'Avg Mood', val: rep.avg_mood ? `${rep.avg_mood}/5` : '—', icon: Smile, bg: '#FCE8F0' },
              { label: 'Net Savings', val: formatMoney(rep.net_minor, sym), icon: Wallet, bg: '#E6F6EC' },
            ].map((card) => {
              const Icon = card.icon;
              return (
                <div key={card.label} className="p-3.5 rounded-[16px]" style={{ background: card.bg }}>
                  <div className="flex items-center gap-1.5 text-[11px] font-bold text-ink-secondary">
                    <Icon size={13} /> {card.label}
                  </div>
                  <div className="text-[22px] font-extrabold text-ink tabular-nums mt-1">{card.val}</div>
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap justify-end gap-2 pt-1">
            <button type="button" onClick={exportHtmlSummary} className="clay-btn-secondary px-4 py-2 text-[12.5px] font-bold inline-flex items-center gap-1.5">
              <Sparkles size={14} /> Export HTML Recap
            </button>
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
