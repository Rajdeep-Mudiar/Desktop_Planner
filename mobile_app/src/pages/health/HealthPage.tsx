import React, { useCallback, useEffect, useState } from 'react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts';
import { Droplets, Moon, Dumbbell, Scale, Plus, Trash2, HeartPulse, Sparkles } from 'lucide-react';
import { api, isTauri, todayStr } from '@/services/api';
import { useAppStore } from '@/stores/appStore';
import type { PastelColor } from '@/types';
import { ColorPicker, Modal, PageHeader, PastelBar, SquircleIcon, StatusPill } from '@/components/ui/Clay';
import { WorkoutSplitsPanel } from '@/components/WorkoutSplitsPanel';

interface CustomMetric {
  id: string;
  name: string;
  unit: string;
  target_value: number;
  color: PastelColor;
  today_total: number;
  logs: Array<{ id: string; log_date: string; value: number; note: string }>;
}

interface HealthData {
  date: string;
  water_today_ml: number;
  water_target_ml: number;
  water_logs: Array<{ id: string; amount_ml: number; created_at: string }>;
  sleep_logs: Array<{ id: string; log_date: string; bedtime: string; wake_time: string; duration_minutes: number; quality: number; note: string }>;
  exercise_logs: Array<{ id: string; log_date: string; workout_type: string; duration_minutes: number; intensity: string; calories_est?: number | null; note: string }>;
  weight_logs: Array<{ id: string; log_date: string; weight_kg: number; note: string }>;
  custom_metrics: CustomMetric[];
}

const METRIC_PRESETS: Array<{ name: string; unit: string; target_value: number; color: PastelColor }> = [
  { name: 'Daily Steps', unit: 'steps', target_value: 8000, color: 'mint' },
  { name: 'Meditation', unit: 'min', target_value: 15, color: 'lavender' },
  { name: 'Protein Intake', unit: 'g', target_value: 80, color: 'peach' },
  { name: 'Calories', unit: 'kcal', target_value: 2000, color: 'butter' },
  { name: 'Screen Breaks', unit: 'breaks', target_value: 6, color: 'sky' },
  { name: 'Stretching', unit: 'min', target_value: 10, color: 'blush' },
];

export default function HealthPage() {
  const { setSetting, toast } = useAppStore();
  const [data, setData] = useState<HealthData | null>(null);
  const [customWater, setCustomWater] = useState('350');
  const [waterTargetInput, setWaterTargetInput] = useState('');
  const [editWaterTarget, setEditWaterTarget] = useState(false);
  const [bedtime, setBedtime] = useState('23:00');
  const [wakeTime, setWakeTime] = useState('07:00');
  const [sleepQuality, setSleepQuality] = useState(4);
  const [sleepNote, setSleepNote] = useState('');
  const [workoutType, setWorkoutType] = useState('');
  const [workoutMin, setWorkoutMin] = useState('30');
  const [workoutIntensity, setWorkoutIntensity] = useState('moderate');
  const [workoutCals, setWorkoutCals] = useState('');
  const [weightKg, setWeightKg] = useState('');
  const [weightNote, setWeightNote] = useState('');

  const [metricModal, setMetricModal] = useState(false);
  const [newMetric, setNewMetric] = useState({ name: '', unit: '', target_value: '10', color: 'mint' as PastelColor });
  const [metricValInputs, setMetricValInputs] = useState<Record<string, string>>({});

  const loadHealth = useCallback(async () => {
    if (!isTauri()) return;
    try {
      const res = await api<HealthData>('get_health_summary');
      setData(res);
      setWaterTargetInput(String(res.water_target_ml));
    } catch (err) {
      toast(String(err), 'error');
    }
  }, [toast]);

  useEffect(() => {
    void loadHealth();
  }, [loadHealth]);

  const addWater = async (ml: number) => {
    try {
      await api('add_water_log', { logDate: todayStr(), amountMl: ml });
      await loadHealth();
      window.dispatchEvent(new CustomEvent('lifeos-data-changed'));
    } catch (err) {
      toast(String(err), 'error');
    }
  };

  const saveSleep = async (e: React.FormEvent) => {
    e.preventDefault();
    const [bh, bm] = bedtime.split(':').map(Number);
    const [wh, wm] = wakeTime.split(':').map(Number);
    let diff = (wh * 60 + wm) - (bh * 60 + bm);
    if (diff <= 0) diff += 24 * 60;
    try {
      await api('upsert_sleep_log', {
        logDate: todayStr(),
        bedtime,
        wakeTime,
        durationMinutes: diff,
        quality: sleepQuality,
        note: sleepNote || null,
      });
      setSleepNote('');
      toast(`Sleep logged (${Math.floor(diff / 60)}h ${diff % 60}m)`);
      await loadHealth();
      window.dispatchEvent(new CustomEvent('lifeos-data-changed'));
    } catch (err) {
      toast(String(err), 'error');
    }
  };

  const saveWorkout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!workoutType.trim()) return;
    try {
      await api('add_exercise_log', {
        logDate: todayStr(),
        workoutType: workoutType.trim(),
        durationMinutes: parseInt(workoutMin || '30', 10),
        intensity: workoutIntensity,
        caloriesEst: workoutCals ? parseInt(workoutCals, 10) : null,
      });
      setWorkoutType('');
      setWorkoutCals('');
      toast('Workout logged!');
      await loadHealth();
      window.dispatchEvent(new CustomEvent('lifeos-data-changed'));
    } catch (err) {
      toast(String(err), 'error');
    }
  };

  const saveWeight = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = parseFloat(weightKg);
    if (Number.isNaN(num) || num <= 0) return;
    try {
      await api('add_weight_log', { logDate: todayStr(), weightKgX10: Math.round(num * 10), note: weightNote || null });
      setWeightKg('');
      setWeightNote('');
      toast('Weight recorded');
      await loadHealth();
    } catch (err) {
      toast(String(err), 'error');
    }
  };

  const createMetric = async (name: string, unit: string, target: number, color: PastelColor) => {
    try {
      await api('create_health_metric', { name, unit, targetValue: target, color });
      toast(`Added "${name}" tracker!`);
      await loadHealth();
    } catch (err) {
      toast(String(err), 'error');
    }
  };

  const waterPct = data ? Math.min(100, Math.round((data.water_today_ml / Math.max(1, data.water_target_ml)) * 100)) : 0;
  const waterBadge =
    (data?.water_today_ml ?? 0) <= 0
      ? { label: 'Not started', color: 'lavender' as PastelColor }
      : waterPct >= 100
        ? { label: 'Goal reached!', color: 'mint' as PastelColor }
        : { label: 'Hydrating', color: 'sky' as PastelColor };

  const sleepDurationMin = (() => {
    const [bh, bm] = bedtime.split(':').map(Number);
    const [wh, wm] = wakeTime.split(':').map(Number);
    if ([bh, bm, wh, wm].some((n) => Number.isNaN(n))) return 0;
    let diff = wh * 60 + wm - (bh * 60 + bm);
    if (diff <= 0) diff += 24 * 60;
    return diff;
  })();
  const sleepDurationLabel = `${Math.floor(sleepDurationMin / 60)}h ${sleepDurationMin % 60}m`;

  const undoLastWater = async () => {
    const latest = data?.water_logs?.[0];
    if (!latest) return;
    try {
      await api('delete_water_log', { id: latest.id });
      toast(`Undid +${latest.amount_ml} ml`);
      await loadHealth();
      window.dispatchEvent(new CustomEvent('lifeos-data-changed'));
    } catch (err) {
      toast(String(err), 'error');
    }
  };

  const resetTodayWater = async () => {
    const logs = data?.water_logs ?? [];
    if (logs.length === 0) return;
    try {
      for (const w of logs) {
        await api('delete_water_log', { id: w.id });
      }
      toast('Water log cleared for today');
      await loadHealth();
      window.dispatchEvent(new CustomEvent('lifeos-data-changed'));
    } catch (err) {
      toast(String(err), 'error');
    }
  };

  const sleepChart = (data?.sleep_logs ?? []).slice().reverse().map((s) => ({ day: s.log_date.slice(5), hrs: Number((s.duration_minutes / 60).toFixed(1)) }));

  return (
    <div className="space-y-4 sm:space-y-5 max-w-[1440px] mx-auto">
      <PageHeader
        title="Health & Wellness"
        subtitle="Personal daily tracking for hydration, sleep, movement, weight & custom trackers (not medical advice)"
        actions={
          <button
            onClick={() => setMetricModal(true)}
            className="clay-btn-primary inline-flex items-center justify-center gap-1.5 px-4 py-2 text-[13px] font-bold w-full sm:w-auto"
          >
            <Plus size={16} /> Add Custom Tracker
          </button>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 sm:gap-4">
        {/* Water Tracker */}
        <section className="clay-card p-4 sm:p-5 space-y-3.5">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-3 min-w-0">
              <SquircleIcon icon={Droplets} color="sky" size="lg" />
              <div className="min-w-0">
                <h2 className="text-[16px] sm:text-[16.5px] font-extrabold text-ink">Water Intake</h2>
                <div className="text-[12.5px] text-ink-muted flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className="tabular-nums whitespace-nowrap">{data?.water_today_ml ?? 0} / {data?.water_target_ml ?? 2500} ml ({waterPct}%)</span>
                  <button onClick={() => setEditWaterTarget((v) => !v)} className="text-[#6B52D6] font-bold text-[11px] hover:underline whitespace-nowrap">
                    {editWaterTarget ? 'Close' : 'Edit target'}
                  </button>
                </div>
              </div>
            </div>
            <StatusPill color={waterBadge.color} className="shrink-0 whitespace-nowrap">{waterBadge.label}</StatusPill>
          </div>
          {editWaterTarget && (
            <form
              className="flex gap-2"
              onSubmit={async (e) => {
                e.preventDefault();
                await setSetting('daily_water_target_ml', String(Math.max(250, parseInt(waterTargetInput || '2500', 10))));
                setEditWaterTarget(false);
                toast('Water target updated!');
                await loadHealth();
              }}
            >
              <input type="number" min={250} step={50} value={waterTargetInput} onChange={(e) => setWaterTargetInput(e.target.value)} className="clay-input flex-1 min-w-0 px-3 py-1.5 text-[13px]" placeholder="Daily target (ml)" />
              <button type="submit" className="clay-btn-primary px-3.5 py-1.5 text-[12px] font-bold whitespace-nowrap">Save Target</button>
            </form>
          )}
          <PastelBar value={waterPct} color={waterPct >= 100 ? 'mint' : 'sky'} height={11} />
          <div className="space-y-2">
            <div className="grid grid-cols-3 gap-2">
              {[250, 500, 750].map((ml) => (
                <button
                  key={ml}
                  type="button"
                  onClick={() => addWater(ml)}
                  className="clay-btn-secondary py-2 px-2 text-[12.5px] font-bold text-center whitespace-nowrap"
                >
                  + {ml} ml
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2 w-full">
              <div className="relative flex-1 min-w-0">
                <input
                  type="number"
                  min={1}
                  inputMode="numeric"
                  value={customWater}
                  onChange={(e) => setCustomWater(e.target.value)}
                  aria-label="Custom water amount in ml"
                  className="clay-input w-full h-10 pl-3 pr-9 text-[13px] font-semibold tabular-nums"
                />
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11.5px] font-bold text-ink-muted">
                  ml
                </span>
              </div>
              <button
                type="button"
                onClick={() => addWater(parseInt(customWater || '250', 10))}
                className="clay-btn-primary h-10 px-5 text-[12.5px] font-bold shrink-0 whitespace-nowrap"
              >
                Add
              </button>
            </div>
          </div>
          {(data?.water_logs ?? []).length > 0 && (
            <div className="space-y-2 pt-0.5">
              <div className="flex items-center justify-between text-[11.5px] font-bold text-ink-muted">
                <span>Today&apos;s logs ({data?.water_logs.length})</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void undoLastWater()}
                    className="px-2.5 py-1 rounded-full bg-canvas-alt text-ink-secondary hover:bg-lavender-tint hover:text-lavender-dark text-[11px] font-bold transition-colors whitespace-nowrap"
                  >
                    − Undo last
                  </button>
                  {(data?.water_logs ?? []).length > 1 && (
                    <button
                      type="button"
                      onClick={() => void resetTodayWater()}
                      className="px-2 py-1 rounded-full text-ink-muted hover:text-[#A32D27] text-[11px] font-bold transition-colors whitespace-nowrap"
                    >
                      Reset
                    </button>
                  )}
                </div>
              </div>
              <div className="space-y-1.5 max-h-32 overflow-y-auto">
                {(data?.water_logs ?? []).map((w) => (
                  <div key={w.id} className="flex items-center justify-between px-3 py-1.5 rounded-[10px] bg-canvas-alt/65 text-[12.5px] font-bold">
                    <span className="tabular-nums">+{w.amount_ml} ml</span>
                    <button onClick={async () => { await api('delete_water_log', { id: w.id }); await loadHealth(); }} className="text-ink-muted hover:text-[#A32D27]" aria-label="Remove water entry">
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Sleep Tracker */}
        <section className="clay-card p-4 sm:p-5 space-y-3.5">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-3 min-w-0">
              <SquircleIcon icon={Moon} color="lavender" size="lg" />
              <div className="min-w-0">
                <h2 className="text-[16px] sm:text-[16.5px] font-extrabold text-ink">Sleep Log</h2>
                <p className="text-[12px] sm:text-[12.5px] text-ink-muted">Track bedtime, wake-up time, quality & notes</p>
              </div>
            </div>
            <StatusPill color="lavender" className="shrink-0 whitespace-nowrap tabular-nums">{sleepDurationLabel}</StatusPill>
          </div>
          <form onSubmit={saveSleep} className="space-y-3">
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-bold text-ink-muted mb-1">Bedtime</label>
                <input type="time" value={bedtime} onChange={(e) => setBedtime(e.target.value)} className="clay-input w-full h-10 px-2.5 text-[13px] tabular-nums" />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-ink-muted mb-1">Wake Time</label>
                <input type="time" value={wakeTime} onChange={(e) => setWakeTime(e.target.value)} className="clay-input w-full h-10 px-2.5 text-[13px] tabular-nums" />
              </div>
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11.5px] font-bold">
                <span className="text-ink-muted">Sleep Quality</span>
                <span className="text-lavender-dark tabular-nums">{sleepQuality} / 5</span>
              </div>
              <input
                type="range"
                min={1}
                max={5}
                step={1}
                value={sleepQuality}
                onChange={(e) => setSleepQuality(Number(e.target.value))}
                className="w-full accent-[#6B52D6] cursor-pointer"
                aria-label="Sleep quality"
              />
              <div className="flex items-center justify-between px-0.5 text-[10.5px] font-bold text-ink-muted">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setSleepQuality(n)}
                    className={`w-5 h-5 rounded-full flex items-center justify-center transition-colors ${
                      sleepQuality === n ? 'bg-lavender-tint text-lavender-dark' : 'hover:text-ink'
                    }`}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>
            <input
              value={sleepNote}
              onChange={(e) => setSleepNote(e.target.value)}
              placeholder="Sleep note (optional, e.g., woke up rested)"
              className="clay-input w-full h-10 px-3 text-[12.5px]"
            />
            <button type="submit" className="clay-btn-primary w-full sm:w-auto sm:px-6 h-10 text-[13px] font-bold">
              Save Sleep Log
            </button>
          </form>
          {sleepChart.length > 0 && (
            <div className="h-[140px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={sleepChart}>
                  <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#6B6284' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#6B6284' }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ borderRadius: 12, border: 'none', boxShadow: '0 8px 20px rgba(74,58,112,0.16)' }} />
                  <Bar dataKey="hrs" name="Hours" fill="#B5A0F0" radius={[8, 8, 4, 4]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        {/* Fitness */}
        <section className="clay-card p-4 sm:p-5 space-y-3.5">
          <div className="flex items-center gap-3">
            <SquircleIcon icon={Dumbbell} color="peach" size="lg" />
            <div>
              <h2 className="text-[16px] sm:text-[16.5px] font-extrabold text-ink">Exercise & Movement</h2>
              <p className="text-[12px] sm:text-[12.5px] text-ink-muted">Log workouts, intensity, duration & estimated calories</p>
            </div>
          </div>
          <form onSubmit={saveWorkout} className="space-y-2.5">
            <div className="flex gap-2">
              <input required value={workoutType} onChange={(e) => setWorkoutType(e.target.value)} placeholder="e.g., Running, Strength, Yoga" className="clay-input flex-1 min-w-0 h-10 px-3 text-[13px]" />
              <input type="number" min={1} value={workoutMin} onChange={(e) => setWorkoutMin(e.target.value)} className="clay-input w-[68px] h-10 px-2 text-[13px] text-center tabular-nums shrink-0" placeholder="Min" />
              <button type="submit" className="clay-btn-primary inline-flex items-center gap-1 h-10 px-3.5 text-[12.5px] font-bold shrink-0 whitespace-nowrap"><Plus size={14} /> Log</button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <select value={workoutIntensity} onChange={(e) => setWorkoutIntensity(e.target.value)} className="clay-input px-3 py-1.5 text-[12.5px]">
                <option value="light">Light intensity</option>
                <option value="moderate">Moderate intensity</option>
                <option value="high">High intensity</option>
              </select>
              <input type="number" min={0} value={workoutCals} onChange={(e) => setWorkoutCals(e.target.value)} placeholder="Est. kcal (optional)" className="clay-input px-3 py-1.5 text-[12.5px]" />
            </div>
          </form>
          <div className="space-y-2 max-h-48 overflow-y-auto">
            {(data?.exercise_logs ?? []).map((ex) => (
              <div key={ex.id} className="flex items-center justify-between p-2.5 rounded-[12px] bg-canvas-alt/65">
                <div>
                  <div className="text-[13px] font-extrabold text-ink">{ex.workout_type}</div>
                  <div className="text-[11px] text-ink-muted">{ex.log_date} · {ex.intensity}{ex.calories_est ? ` · ${ex.calories_est} kcal` : ''}</div>
                </div>
                <div className="flex items-center gap-2">
                  <StatusPill color="peach">{ex.duration_minutes} min</StatusPill>
                  <button onClick={async () => { await api('delete_exercise_log', { id: ex.id }); await loadHealth(); }} className="text-ink-muted hover:text-[#A32D27]" aria-label="Delete workout">
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Weight */}
        <section className="clay-card p-5 space-y-4">
          <div className="flex items-center gap-3">
            <SquircleIcon icon={Scale} color="mint" size="lg" />
            <div>
              <h2 className="text-[16.5px] font-extrabold text-ink">Weight Log</h2>
              <p className="text-[12.5px] text-ink-muted">Stored with exact tenth-kg integer precision</p>
            </div>
          </div>
          <form onSubmit={saveWeight} className="space-y-2.5">
            <div className="flex gap-2">
              <input required type="number" step="0.1" value={weightKg} onChange={(e) => setWeightKg(e.target.value)} placeholder="Weight (kg)" className="clay-input flex-1 px-3 py-2 text-[13px]" />
              <button type="submit" className="clay-btn-primary px-4 py-2 text-[12.5px] font-bold">Record</button>
            </div>
            <input value={weightNote} onChange={(e) => setWeightNote(e.target.value)} placeholder="Note (optional, e.g., morning weigh-in)" className="clay-input w-full px-3 py-1.5 text-[12.5px]" />
          </form>
          <div className="space-y-1.5 max-h-48 overflow-y-auto">
            {(data?.weight_logs ?? []).map((wl) => (
              <div key={wl.id} className="flex items-center justify-between p-2.5 rounded-[12px] bg-canvas-alt/65 text-[13px] font-bold">
                <div>
                  <span className="text-ink-muted">{wl.log_date}</span>
                  {wl.note && <span className="text-[11px] text-ink-muted font-normal ml-2">{wl.note}</span>}
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-ink tabular-nums">{wl.weight_kg.toFixed(1)} kg</span>
                  <button onClick={async () => { await api('delete_weight_log', { id: wl.id }); await loadHealth(); }} className="text-ink-muted hover:text-[#A32D27]" aria-label="Delete weight">
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Custom Trackers Section */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[17px] font-extrabold text-ink inline-flex items-center gap-2">
            <HeartPulse size={18} className="text-[#D85A8B]" /> Custom Health Trackers
          </h2>
          <div className="flex flex-wrap gap-1.5">
            {METRIC_PRESETS.filter((p) => !(data?.custom_metrics ?? []).some((m) => m.name.toLowerCase() === p.name.toLowerCase())).map((preset) => (
              <button
                key={preset.name}
                onClick={() => void createMetric(preset.name, preset.unit, preset.target_value, preset.color)}
                className="clay-btn-secondary px-3 py-1 text-[11.5px] font-bold"
              >
                + {preset.name}
              </button>
            ))}
          </div>
        </div>

        {(data?.custom_metrics ?? []).length === 0 ? (
          <div className="clay-card p-6 text-center">
            <p className="text-[13px] text-ink-muted mb-3">
              Click any quick preset above (Steps, Meditation, Protein, Calories, Screen Breaks, Stretching) or create your own tracker!
            </p>
            <button onClick={() => setMetricModal(true)} className="clay-btn-primary px-4 py-2 text-[12.5px] font-bold inline-flex items-center gap-1.5">
              <Plus size={14} /> Create Custom Tracker
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {(data?.custom_metrics ?? []).map((m) => {
              const pct = m.target_value > 0 ? Math.min(100, Math.round((m.today_total / m.target_value) * 100)) : 0;
              return (
                <div key={m.id} className="clay-card p-5 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <SquircleIcon icon={Sparkles} color={m.color || 'mint'} size="md" />
                      <div>
                        <h3 className="text-[15px] font-extrabold text-ink">{m.name}</h3>
                        <p className="text-[12px] text-ink-muted">{m.today_total} / {m.target_value} {m.unit} ({pct}%)</p>
                      </div>
                    </div>
                    <button
                      onClick={async () => {
                        await api('delete_health_metric', { id: m.id });
                        toast(`Removed "${m.name}"`);
                        await loadHealth();
                      }}
                      className="text-ink-muted hover:text-[#A32D27]"
                      aria-label={`Delete ${m.name}`}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                  <PastelBar value={pct} color={m.color || 'mint'} height={9} />
                  <form
                    className="flex gap-2"
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const v = parseFloat(metricValInputs[m.id] || '');
                      if (Number.isNaN(v) || v <= 0) return;
                      await api('add_health_metric_log', { metricId: m.id, logDate: todayStr(), value: v });
                      setMetricValInputs((prev) => ({ ...prev, [m.id]: '' }));
                      toast(`Logged ${v} ${m.unit} for ${m.name}`);
                      await loadHealth();
                      window.dispatchEvent(new CustomEvent('lifeos-data-changed'));
                    }}
                  >
                    <input
                      type="number"
                      step="any"
                      value={metricValInputs[m.id] || ''}
                      onChange={(e) => setMetricValInputs((prev) => ({ ...prev, [m.id]: e.target.value }))}
                      placeholder={`Add ${m.unit}...`}
                      className="clay-input flex-1 px-3 py-1.5 text-[13px]"
                    />
                    <button type="submit" className="clay-btn-primary px-3.5 py-1.5 text-[12px] font-bold">+ Log</button>
                  </form>
                  {m.logs.length > 0 && (
                    <div className="space-y-1 max-h-24 overflow-y-auto">
                      {m.logs.slice(0, 4).map((lg) => (
                        <div key={lg.id} className="flex items-center justify-between text-[11.5px] px-2.5 py-1 rounded-[8px] bg-canvas-alt/60">
                          <span className="text-ink-muted">{lg.log_date}</span>
                          <div className="flex items-center gap-2 font-bold">
                            <span>{lg.value} {m.unit}</span>
                            <button onClick={async () => { await api('delete_health_metric_log', { id: lg.id }); await loadHealth(); }} className="text-ink-muted hover:text-[#A32D27]">
                              <Trash2 size={11} />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      <WorkoutSplitsPanel />

      <Modal open={metricModal} onClose={() => setMetricModal(false)} title="Create Custom Health Tracker">
        <form
          className="space-y-3.5"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!newMetric.name.trim()) return;
            await createMetric(newMetric.name.trim(), newMetric.unit.trim(), parseFloat(newMetric.target_value || '1'), newMetric.color);
            setNewMetric({ name: '', unit: '', target_value: '10', color: 'mint' });
            setMetricModal(false);
          }}
        >
          <div>
            <label className="block text-[12px] font-bold text-ink-secondary mb-1">Tracker Name</label>
            <input required value={newMetric.name} onChange={(e) => setNewMetric({ ...newMetric, name: e.target.value })} placeholder="e.g., Sunlight Exposure, Posture Checks, Fiber" className="clay-input w-full px-3.5 py-2 text-[14px]" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[12px] font-bold text-ink-secondary mb-1">Unit</label>
              <input value={newMetric.unit} onChange={(e) => setNewMetric({ ...newMetric, unit: e.target.value })} placeholder="min, g, steps, cups" className="clay-input w-full px-3 py-2 text-[13px]" />
            </div>
            <div>
              <label className="block text-[12px] font-bold text-ink-secondary mb-1">Daily Target</label>
              <input required type="number" step="any" min={0.1} value={newMetric.target_value} onChange={(e) => setNewMetric({ ...newMetric, target_value: e.target.value })} className="clay-input w-full px-3 py-2 text-[13px]" />
            </div>
          </div>
          <div>
            <label className="block text-[12px] font-bold text-ink-secondary mb-1.5">Card Color</label>
            <ColorPicker value={newMetric.color} onChange={(color) => setNewMetric({ ...newMetric, color })} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setMetricModal(false)} className="clay-btn-secondary px-4 py-2 text-[13px] font-bold">Cancel</button>
            <button type="submit" className="clay-btn-primary px-5 py-2 text-[13px] font-bold">Add Tracker</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
