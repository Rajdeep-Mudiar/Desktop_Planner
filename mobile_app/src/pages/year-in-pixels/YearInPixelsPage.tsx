import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Grid3x3, Save } from 'lucide-react';
import { api, isTauri } from '@/services/api';
import { useAppStore } from '@/stores/appStore';
import type { MoodLog } from '@/types';
import { Modal, PageHeader } from '@/components/ui/Clay';

const METRICS = [
  { id: 'mood_score', label: 'Mood' },
  { id: 'productivity', label: 'Productivity' },
  { id: 'energy', label: 'Energy' },
  { id: 'happiness', label: 'Happiness' },
  { id: 'stress', label: 'Stress' },
] as const;

type MetricKey = (typeof METRICS)[number]['id'];

const SCORE_COLORS: Record<number, { bg: string; label: string }> = {
  1: { bg: '#F4A9A4', label: '1 · Tough' },
  2: { bg: '#F7C9B4', label: '2 · Low' },
  3: { bg: '#FCE29F', label: '3 · Okay' },
  4: { bg: '#BBD6FA', label: '4 · Good' },
  5: { bg: '#9FE0BA', label: '5 · Great' },
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export default function YearInPixelsPage() {
  const { settings, toast } = useAppStore();
  const [year, setYear] = useState<number>(parseInt(settings.planning_year || '2027', 10));
  const [metric, setMetric] = useState<MetricKey>('mood_score');
  const [logs, setLogs] = useState<MoodLog[]>([]);
  const [activeDay, setActiveDay] = useState<string | null>(null);
  const [editScore, setEditScore] = useState(4);
  const [editProd, setEditProd] = useState(3);
  const [editEnergy, setEditEnergy] = useState(3);
  const [editHappy, setEditHappy] = useState(3);
  const [editStress, setEditStress] = useState(2);
  const [editNote, setEditNote] = useState('');

  const loadYear = useCallback(async () => {
    if (!isTauri()) return;
    try {
      setLogs(await api<MoodLog[]>('list_mood_logs', { year }));
    } catch (err) {
      toast(String(err), 'error');
    }
  }, [year, toast]);

  useEffect(() => {
    void loadYear();
  }, [loadYear]);

  const logMap = useMemo(() => new Map(logs.map((l) => [l.log_date, l])), [logs]);

  const openDay = (iso: string) => {
    const existing = logMap.get(iso);
    setActiveDay(iso);
    setEditScore(existing?.mood_score ?? 4);
    setEditProd(existing?.productivity ?? 3);
    setEditEnergy(existing?.energy ?? 3);
    setEditHappy(existing?.happiness ?? 3);
    setEditStress(existing?.stress ?? 2);
    setEditNote(existing?.note ?? '');
  };

  const saveDay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDay) return;
    try {
      await api('upsert_mood_log', {
        input: {
          log_date: activeDay,
          mood_score: editScore,
          mood_label: SCORE_COLORS[editScore]?.label.split(' · ')[1] || '',
          productivity: editProd,
          energy: editEnergy,
          happiness: editHappy,
          stress: editStress,
          note: editNote,
        },
      });
      toast(`Saved ${activeDay}`);
      setActiveDay(null);
      await loadYear();
    } catch (err) {
      toast(String(err), 'error');
    }
  };

  const totalDays = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0 ? 366 : 365;

  return (
    <div className="space-y-5 max-w-[1440px] mx-auto">
      <PageHeader
        title={`Year in Pixels · ${year}`}
        subtitle={`All ${totalDays} days of ${year} — ${logs.length} day${logs.length === 1 ? '' : 's'} logged locally`}
        actions={
          <>
            <div className="flex bg-canvas-alt p-1 rounded-full">
              {[2026, 2027, 2028].map((y) => (
                <button key={y} onClick={() => setYear(y)} className={`px-3 py-1 rounded-full text-[12px] font-extrabold ${year === y ? 'bg-white text-[#5B43C4] shadow-sm' : 'text-ink-muted'}`}>
                  {y}
                </button>
              ))}
            </div>
            <select value={metric} onChange={(e) => setMetric(e.target.value as MetricKey)} className="clay-input px-3.5 py-2 text-[13px] font-bold">
              {METRICS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
            </select>
          </>
        }
      />

      {/* Color Legend */}
      <div className="clay-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-[13px] font-extrabold text-ink">
          <Grid3x3 size={16} className="text-[#6B52D6]" />
          Click any square to log or edit that day&apos;s record
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {Object.entries(SCORE_COLORS).map(([score, meta]) => (
            <div key={score} className="flex items-center gap-1.5 text-[11.5px] font-bold text-ink-secondary">
              <span className="w-4 h-4 rounded-[5px]" style={{ background: meta.bg }} />
              {meta.label}
            </div>
          ))}
          <div className="flex items-center gap-1.5 text-[11.5px] font-bold text-ink-muted">
            <span className="w-4 h-4 rounded-[5px] bg-[#F3EDE7]" /> Empty
          </div>
        </div>
      </div>

      {/* Full 12x31 Grid */}
      <div className="clay-card p-5 overflow-x-auto">
        <table className="mx-auto border-separate border-spacing-1">
          <thead>
            <tr>
              <th className="w-8" />
              {MONTHS.map((m) => (
                <th key={m} className="text-[11.5px] font-extrabold text-ink-secondary pb-1 px-1">{m}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: 31 }, (_, dIdx) => {
              const day = dIdx + 1;
              return (
                <tr key={day}>
                  <td className="text-[10.5px] font-bold text-ink-muted text-right pr-2 tabular-nums">{day}</td>
                  {MONTHS.map((_, mIdx) => {
                    const maxD = new Date(year, mIdx + 1, 0).getDate();
                    if (day > maxD) return <td key={mIdx} className="w-6 h-5" />;
                    const iso = `${year}-${String(mIdx + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
                    const entry = logMap.get(iso);
                    const val = entry ? (entry[metric] as number) : 0;
                    const bg = val ? SCORE_COLORS[val]?.bg || '#F3EDE7' : '#F3EDE7';
                    return (
                      <td key={mIdx}>
                        <button
                          onClick={() => openDay(iso)}
                          title={`${iso}${entry ? ` · ${METRICS.find((x) => x.id === metric)?.label}: ${val}/5` : ' (click to log)'}`}
                          className="w-7 h-5 rounded-[6px] block transition-transform hover:scale-125"
                          style={{ background: bg }}
                        />
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <Modal open={!!activeDay} onClose={() => setActiveDay(null)} title={`Daily Record · ${activeDay}`}>
        <form onSubmit={saveDay} className="space-y-3.5">
          {[
            { label: 'Mood', v: editScore, set: setEditScore },
            { label: 'Productivity', v: editProd, set: setEditProd },
            { label: 'Energy', v: editEnergy, set: setEditEnergy },
            { label: 'Happiness', v: editHappy, set: setEditHappy },
            { label: 'Stress', v: editStress, set: setEditStress },
          ].map((row) => (
            <div key={row.label}>
              <div className="flex justify-between text-[12.5px] font-bold text-ink mb-1">
                <span>{row.label}</span>
                <span>{row.v}/5</span>
              </div>
              <input type="range" min={1} max={5} value={row.v} onChange={(e) => row.set(Number(e.target.value))} className="w-full accent-[#6B52D6]" />
            </div>
          ))}
          <div>
            <label className="block text-[12px] font-bold text-ink-secondary mb-1">Note</label>
            <textarea rows={3} value={editNote} onChange={(e) => setEditNote(e.target.value)} className="clay-input w-full px-3 py-2 text-[13px]" />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setActiveDay(null)} className="clay-btn-secondary px-4 py-2 text-[13px] font-bold">Cancel</button>
            <button type="submit" className="clay-btn-primary inline-flex items-center gap-1.5 px-5 py-2 text-[13px] font-bold"><Save size={14} /> Save Day</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
