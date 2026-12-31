import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ChevronRight, Plus, Save, Smile, X } from 'lucide-react';
import { api, isTauri, todayStr } from '@/services/api';
import { useAppStore } from '@/stores/appStore';
import type { MoodLog } from '@/types';
import { MOOD_SCALE, PageHeader, StatusPill, formatDisplayDate, getMoodMeta } from '@/components/ui/Clay';

const PRESET_TAGS = ['calm', 'focused', 'tired', 'grateful', 'stressed', 'energized'];

function parseTags(raw: string): string[] {
  return Array.from(
    new Set(
      raw
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean),
    ),
  );
}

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
  const [customTag, setCustomTag] = useState('');
  const formRef = useRef<HTMLFormElement>(null);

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

  const activeTags = useMemo(() => parseTags(tags), [tags]);

  const toggleTag = (tag: string) => {
    const clean = tag.trim().toLowerCase();
    if (!clean) return;
    const next = activeTags.includes(clean)
      ? activeTags.filter((t) => t !== clean)
      : [...activeTags, clean];
    setTags(next.join(', '));
  };

  const addCustomTag = () => {
    const clean = customTag.trim().toLowerCase();
    if (!clean) return;
    if (!activeTags.includes(clean)) {
      setTags([...activeTags, clean].join(', '));
    }
    setCustomTag('');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const label = getMoodMeta(moodScore).label;
    try {
      await api('upsert_mood_log', {
        input: {
          log_date: date,
          mood_score: moodScore,
          mood_label: label,
          productivity,
          energy,
          happiness,
          stress,
          note,
          tags,
        },
      });
      toast('Mood check-in saved!');
      await loadLogs();
      window.dispatchEvent(new CustomEvent('lifeos-data-changed'));
    } catch (err) {
      toast(String(err), 'error');
    }
  };

  const chartData = useMemo(
    () =>
      [...logs]
        .slice(0, 14)
        .reverse()
        .map((l) => ({
          date: formatDisplayDate(l.log_date, false),
          mood: l.mood_score,
          energy: l.energy,
          stress: l.stress,
        })),
    [logs],
  );

  const selectedMoodMeta = getMoodMeta(moodScore);

  return (
    <div className="space-y-4 sm:space-y-5 max-w-[1440px] mx-auto">
      <PageHeader title="Mood Tracker" subtitle="Log daily mood, energy, stress, and happiness — synced automatically to Year in Pixels" />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-5">
        <form ref={formRef} onSubmit={handleSave} className="clay-card p-4 sm:p-5 space-y-4 lg:col-span-2 scroll-mt-16">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[16px] sm:text-[16.5px] font-extrabold text-ink inline-flex items-center gap-2 min-w-0">
              <Smile size={18} className="text-[#D85A8B] shrink-0" /> Daily Check-In
            </h2>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="clay-input h-9 px-3 text-[12.5px] shrink-0"
            />
          </div>

          <div className="space-y-2">
            <label className="block text-[12.5px] font-bold text-ink-secondary">
              How are you feeling overall?
            </label>
            <div className="grid grid-cols-5 gap-2">
              {MOOD_SCALE.map((m) => {
                const selected = moodScore === m.score;
                return (
                  <button
                    key={m.score}
                    type="button"
                    onClick={() => setMoodScore(m.score)}
                    aria-pressed={selected}
                    className={`py-2.5 sm:py-3 rounded-[16px] text-center font-extrabold transition-all border-2 ${
                      selected
                        ? 'scale-[1.04] shadow-md opacity-100'
                        : 'border-transparent opacity-60 hover:opacity-90'
                    }`}
                    style={{
                      background: m.bg,
                      color: m.text,
                      borderColor: selected ? m.accent : 'transparent',
                    }}
                  >
                    <div className="text-[19px] leading-tight">{m.score}</div>
                    <div className="text-[11px] mt-0.5">{m.label}</div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {[
              { label: 'Productivity', value: productivity, set: setProductivity, color: '#6B52D6' },
              { label: 'Energy', value: energy, set: setEnergy, color: '#3DA56D' },
              { label: 'Happiness', value: happiness, set: setHappiness, color: '#D89614' },
              { label: 'Stress', value: stress, set: setStress, color: '#E07A57' },
            ].map((s) => {
              const pct = ((s.value - 1) / 4) * 100;
              return (
                <div key={s.label} className="p-3.5 rounded-[14px] bg-canvas-alt/65 space-y-2">
                  <div className="flex justify-between text-[12.5px] font-bold text-ink">
                    <span>{s.label}</span>
                    <span className="tabular-nums" style={{ color: s.color }}>{s.value}/5</span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={5}
                    step={1}
                    value={s.value}
                    onChange={(e) => s.set(Number(e.target.value))}
                    className="clay-slider w-full"
                    style={
                      {
                        '--slider-color': s.color,
                        '--slider-pct': `${pct}%`,
                      } as React.CSSProperties
                    }
                    aria-label={s.label}
                  />
                </div>
              );
            })}
          </div>

          <div className="space-y-2">
            <label className="block text-[12px] font-bold text-ink-secondary">Tags</label>
            <div className="flex flex-wrap gap-1.5">
              {PRESET_TAGS.map((t) => {
                const active = activeTags.includes(t);
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() => toggleTag(t)}
                    className={`px-3 py-1 rounded-full text-[12px] font-bold capitalize transition-all border ${
                      active
                        ? 'bg-lavender-tint text-lavender-dark border-[#6B52D6]/50 shadow-sm'
                        : 'bg-canvas-alt/70 text-ink-secondary border-transparent hover:bg-canvas-alt'
                    }`}
                  >
                    {t}
                  </button>
                );
              })}
              {activeTags
                .filter((t) => !PRESET_TAGS.includes(t))
                .map((t) => (
                  <span
                    key={t}
                    className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-[12px] font-bold bg-sky-tint text-sky-dark"
                  >
                    {t}
                    <button
                      type="button"
                      onClick={() => toggleTag(t)}
                      aria-label={`Remove tag ${t}`}
                      className="hover:opacity-70"
                    >
                      <X size={11} />
                    </button>
                  </span>
                ))}
            </div>
            <div className="flex gap-2">
              <input
                value={customTag}
                onChange={(e) => setCustomTag(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addCustomTag();
                  }
                }}
                placeholder="Add a custom tag..."
                className="clay-input flex-1 min-w-0 h-9 px-3 text-[12.5px]"
              />
              <button
                type="button"
                onClick={addCustomTag}
                className="clay-btn-secondary h-9 px-3 text-[12px] font-bold inline-flex items-center gap-1 shrink-0"
              >
                <Plus size={13} /> Add
              </button>
            </div>
          </div>

          <div>
            <label className="block text-[12px] font-bold text-ink-secondary mb-1">Note</label>
            <textarea
              rows={3}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="What shaped your mood today?"
              className="clay-input w-full px-3.5 py-2.5 text-[13.5px] resize-none"
            />
          </div>

          <button
            type="submit"
            className="clay-btn-primary w-full sm:w-auto sm:px-7 py-3.5 inline-flex items-center justify-center gap-2 text-[14px] font-bold"
          >
            <Save size={16} /> Save Check-In
          </button>
        </form>

        <div className="clay-card p-4 sm:p-5 space-y-4">
          <div className="space-y-1.5">
            <h2 className="text-[16px] font-extrabold text-ink">Recent Mood Trend</h2>
            {chartData.length > 0 && (
              <div className="flex items-center gap-4 text-[11.5px] font-bold text-ink-secondary">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: selectedMoodMeta.accent }} />
                  Mood
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#3DA56D]" />
                  Energy
                </span>
              </div>
            )}
          </div>

          {chartData.length === 0 ? (
            <p className="text-[13px] text-ink-muted py-10 text-center">Save check-ins to visualize your mood and energy trends.</p>
          ) : (
            <div className="h-[220px]">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData} margin={{ top: 10, right: 16, left: -12, bottom: 2 }}>
                  <defs>
                    <linearGradient id="moodAreaFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#6B52D6" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#6B52D6" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid vertical={false} stroke="#E5E7EB" strokeDasharray="3 3" />
                  <XAxis
                    dataKey="date"
                    tick={{ fontSize: 10.5, fill: '#6B6284' }}
                    axisLine={false}
                    tickLine={false}
                    padding={{ left: 12, right: 12 }}
                  />
                  <YAxis
                    domain={[1, 5]}
                    ticks={[1, 2, 3, 4, 5]}
                    tick={{ fontSize: 10.5, fill: '#6B6284' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{ borderRadius: 12, border: 'none', boxShadow: '0 8px 20px rgba(74,58,112,0.16)' }}
                    labelStyle={{ fontWeight: 800, color: '#231D36', marginBottom: 4 }}
                  />
                  <Area
                    type="monotone"
                    dataKey="mood"
                    name="Mood"
                    stroke="#6B52D6"
                    strokeWidth={3}
                    fill="url(#moodAreaFill)"
                    dot={(dotProps) => {
                      const { cx, cy, payload } = dotProps;
                      if (cx == null || cy == null) return <g key={`empty-${payload?.date}`} />;
                      const m = getMoodMeta(payload?.mood ?? 3);
                      return (
                        <circle
                          key={`dot-${payload.date}-${cx}`}
                          cx={cx}
                          cy={cy}
                          r={4.5}
                          fill={m.accent}
                          stroke="#FFFFFF"
                          strokeWidth={2}
                        />
                      );
                    }}
                  />
                  <Line type="monotone" dataKey="energy" name="Energy" stroke="#3DA56D" strokeWidth={2} dot={false} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}

          <div className="space-y-2 max-h-64 overflow-y-auto">
            {logs.slice(0, 10).map((l) => {
              const meta = getMoodMeta(l.mood_score);
              return (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => {
                    setDate(l.log_date);
                    setMoodScore(l.mood_score);
                    setProductivity(l.productivity);
                    setEnergy(l.energy);
                    setHappiness(l.happiness);
                    setStress(l.stress);
                    setNote(l.note);
                    setTags(l.tags);
                    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }}
                  className="w-full text-left flex items-center justify-between gap-2 p-2.5 rounded-[12px] bg-canvas-alt/65 hover:bg-lavender-tint/50 transition-colors"
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-[12.5px] font-extrabold text-ink">{formatDisplayDate(l.log_date)}</div>
                    <div className="text-[11.5px] text-ink-muted line-clamp-1">
                      {l.note || (l.tags ? l.tags : 'Tap to view or edit check-in')}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <StatusPill color={meta.pillColor}>
                      {l.mood_score}/5 · {l.mood_label || meta.label}
                    </StatusPill>
                    <ChevronRight size={14} className="text-ink-muted" />
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
