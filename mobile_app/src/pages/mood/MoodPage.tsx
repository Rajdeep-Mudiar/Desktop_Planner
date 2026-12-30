import React, { useCallback, useEffect, useState } from 'react';
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts';
import { Smile, Save } from 'lucide-react';
import { api, isTauri, todayStr } from '@/services/api';
import { useAppStore } from '@/stores/appStore';
import type { MoodLog } from '@/types';
import { PageHeader, StatusPill } from '@/components/ui/Clay';

const MOODS = [
  { score: 1, label: 'Tough', bg: '#FDE6E4', text: '#A32D27' },
  { score: 2, label: 'Low', bg: '#FCEBE3', text: '#8F3F24' },
  { score: 3, label: 'Okay', bg: '#FEF3D4', text: '#7A5205' },
  { score: 4, label: 'Good', bg: '#E8F2FE', text: '#1E5394' },
  { score: 5, label: 'Great', bg: '#E6F6EC', text: '#1F6B43' },
];

export default function MoodPage() {
  const { toast } = useAppStore();
  const [logs, setLogs] = useState<MoodLog[]>([]);
  const [date, setDate] = useState(todayStr());
  const [moodScore, setMoodScore] = useState(4);
  const [productivity, setProductivity] = useState(4);
  const [energy, setEnergy] = useState(4);
  const [happiness, setHappiness] = useState(4);
  const [stress, setStress] = useState(2);
  const [note, setNote] = useState('');
  const [tags, setTags] = useState('');

  const loadLogs = useCallback(async () => {
    if (!isTauri()) return;
    try {
      const list = await api<MoodLog[]>('list_mood_logs');
      setLogs(list);
      const found = list.find((l) => l.log_date === date);
      if (found) {
        setMoodScore(found.mood_score);
        setProductivity(found.productivity);
        setEnergy(found.energy);
        setHappiness(found.happiness);
        setStress(found.stress);
        setNote(found.note);
        setTags(found.tags);
      }
    } catch (err) {
      toast(String(err), 'error');
    }
  }, [date, toast]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const label = MOODS.find((m) => m.score === moodScore)?.label || 'Good';
    try {
      await api('upsert_mood_log', {
        input: { log_date: date, mood_score: moodScore, mood_label: label, productivity, energy, happiness, stress, note, tags },
      });
      toast('Mood check-in saved!');
      await loadLogs();
      window.dispatchEvent(new CustomEvent('lifeos-data-changed'));
    } catch (err) {
      toast(String(err), 'error');
    }
  };

  const chartData = [...logs].slice(0, 14).reverse().map((l) => ({ date: l.log_date.slice(5), mood: l.mood_score, energy: l.energy, stress: l.stress }));

  return (
    <div className="space-y-5 max-w-[1440px] mx-auto">
      <PageHeader title="Mood Tracker" subtitle="Log daily mood, energy, stress, and happiness — synced automatically to Year in Pixels" />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <form onSubmit={handleSave} className="clay-card p-5 space-y-4 lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[16.5px] font-extrabold text-ink inline-flex items-center gap-2"><Smile size={18} className="text-[#D85A8B]" /> Daily Check-In</h2>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="clay-input px-3 py-1.5 text-[13px]" />
          </div>

          <div className="grid grid-cols-5 gap-2.5">
            {MOODS.map((m) => (
              <button
                key={m.score}
                type="button"
                onClick={() => setMoodScore(m.score)}
                className={`py-3 rounded-[16px] text-center font-extrabold transition-all ${moodScore === m.score ? 'ring-2 ring-[#6B52D6] scale-[1.03]' : 'opacity-80 hover:opacity-100'}`}
                style={{ background: m.bg, color: m.text, boxShadow: 'var(--shadow-clay-tinted)' }}
              >
                <div className="text-[20px]">{m.score}</div>
                <div className="text-[11.5px]">{m.label}</div>
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {[
              { label: 'Productivity', value: productivity, set: setProductivity, color: '#6B52D6' },
              { label: 'Energy', value: energy, set: setEnergy, color: '#3DA56D' },
              { label: 'Happiness', value: happiness, set: setHappiness, color: '#D89614' },
              { label: 'Stress', value: stress, set: setStress, color: '#E07A57' },
            ].map((s) => (
              <div key={s.label} className="p-3 rounded-[14px] bg-canvas-alt/65">
                <div className="flex justify-between text-[12.5px] font-bold text-ink mb-1">
                  <span>{s.label}</span>
                  <span>{s.value}/5</span>
                </div>
                <input type="range" min={1} max={5} value={s.value} onChange={(e) => s.set(Number(e.target.value))} className="w-full" style={{ accentColor: s.color }} />
              </div>
            ))}
          </div>

          <div>
            <label className="block text-[12px] font-bold text-ink-secondary mb-1">Tags</label>
            <input value={tags} onChange={(e) => setTags(e.target.value)} placeholder="calm, focused, tired, grateful" className="clay-input w-full px-3.5 py-2 text-[13px]" />
          </div>
          <div>
            <label className="block text-[12px] font-bold text-ink-secondary mb-1">Note</label>
            <textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="What shaped your mood today?" className="clay-input w-full px-3.5 py-2 text-[13.5px]" />
          </div>
          <button type="submit" className="clay-btn-primary inline-flex items-center gap-1.5 px-5 py-2.5 text-[13.5px] font-bold">
            <Save size={15} /> Save Check-In
          </button>
        </form>

        <div className="clay-card p-5 space-y-4">
          <h2 className="text-[16px] font-extrabold text-ink">Recent Mood Trend</h2>
          {chartData.length === 0 ? (
            <p className="text-[13px] text-ink-muted py-10 text-center">Save check-ins to visualize your mood and energy trends.</p>
          ) : (
            <div className="h-[220px]">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData}>
                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#6B6284' }} axisLine={false} tickLine={false} />
                  <YAxis domain={[1, 5]} ticks={[1, 2, 3, 4, 5]} tick={{ fontSize: 11, fill: '#6B6284' }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ borderRadius: 12, border: 'none', boxShadow: '0 8px 20px rgba(74,58,112,0.16)' }} />
                  <Line type="monotone" dataKey="mood" name="Mood" stroke="#6B52D6" strokeWidth={3} dot={{ r: 3 }} />
                  <Line type="monotone" dataKey="energy" name="Energy" stroke="#3DA56D" strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
          <div className="space-y-2 max-h-64 overflow-y-auto">
            {logs.slice(0, 10).map((l) => (
              <div key={l.id} className="flex items-center justify-between gap-2 p-2.5 rounded-[12px] bg-canvas-alt/65">
                <div>
                  <div className="text-[12.5px] font-extrabold text-ink">{l.log_date}</div>
                  {l.note && <div className="text-[11.5px] text-ink-muted line-clamp-1">{l.note}</div>}
                </div>
                <StatusPill color={l.mood_score >= 4 ? 'mint' : l.mood_score === 3 ? 'butter' : 'peach'}>{l.mood_score}/5 · {l.mood_label || 'Log'}</StatusPill>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
