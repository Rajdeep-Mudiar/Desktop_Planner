import React, { useCallback, useEffect, useState } from 'react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts';
import { Droplets, Moon, Dumbbell, Scale, Plus, Trash2 } from 'lucide-react';
import { api, isTauri, todayStr } from '@/services/api';
import { useAppStore } from '@/stores/appStore';
import { PageHeader, PastelBar, SquircleIcon, StatusPill } from '@/components/ui/Clay';

interface HealthData {
  date: string;
  water_today_ml: number;
  water_target_ml: number;
  water_logs: Array<{ id: string; amount_ml: number; created_at: string }>;
  sleep_logs: Array<{ id: string; log_date: string; bedtime: string; wake_time: string; duration_minutes: number; quality: number; note: string }>;
  exercise_logs: Array<{ id: string; log_date: string; workout_type: string; duration_minutes: number; intensity: string; note: string }>;
  weight_logs: Array<{ id: string; log_date: string; weight_kg: number; note: string }>;
}

export default function HealthPage() {
  const { toast } = useAppStore();
  const [data, setData] = useState<HealthData | null>(null);
  const [customWater, setCustomWater] = useState('350');
  const [bedtime, setBedtime] = useState('23:00');
  const [wakeTime, setWakeTime] = useState('07:00');
  const [sleepQuality, setSleepQuality] = useState(4);
  const [workoutType, setWorkoutType] = useState('');
  const [workoutMin, setWorkoutMin] = useState('30');
  const [weightKg, setWeightKg] = useState('');

  const loadHealth = useCallback(async () => {
    if (!isTauri()) return;
    try {
      setData(await api<HealthData>('get_health_summary'));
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
      });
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
        intensity: 'moderate',
      });
      setWorkoutType('');
      toast('Workout logged!');
      await loadHealth();
    } catch (err) {
      toast(String(err), 'error');
    }
  };

  const saveWeight = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = parseFloat(weightKg);
    if (Number.isNaN(num) || num <= 0) return;
    try {
      await api('add_weight_log', { logDate: todayStr(), weightKgX10: Math.round(num * 10) });
      setWeightKg('');
      toast('Weight recorded');
      await loadHealth();
    } catch (err) {
      toast(String(err), 'error');
    }
  };

  const waterPct = data ? Math.min(100, Math.round((data.water_today_ml / Math.max(1, data.water_target_ml)) * 100)) : 0;
  const sleepChart = (data?.sleep_logs ?? []).slice().reverse().map((s) => ({ day: s.log_date.slice(5), hrs: Number((s.duration_minutes / 60).toFixed(1)) }));

  return (
    <div className="space-y-5 max-w-[1440px] mx-auto">
      <PageHeader title="Health & Wellness" subtitle="Personal daily tracking for hydration, sleep, movement, and weight (not medical advice)" />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Water Tracker */}
        <section className="clay-card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <SquircleIcon icon={Droplets} color="sky" size="lg" />
              <div>
                <h2 className="text-[16.5px] font-extrabold text-ink">Water Intake</h2>
                <p className="text-[12.5px] text-ink-muted">{data?.water_today_ml ?? 0} / {data?.water_target_ml ?? 2500} ml ({waterPct}%)</p>
              </div>
            </div>
            <StatusPill color={waterPct >= 100 ? 'mint' : 'sky'}>{waterPct >= 100 ? 'Goal Hit!' : 'Hydrating'}</StatusPill>
          </div>
          <PastelBar value={waterPct} color="sky" height={12} />
          <div className="flex flex-wrap gap-2">
            {[250, 500, 750].map((ml) => (
              <button key={ml} onClick={() => addWater(ml)} className="clay-btn-secondary px-3.5 py-2 text-[12.5px] font-bold">
                + {ml} ml
              </button>
            ))}
            <div className="flex gap-1.5 ml-auto">
              <input value={customWater} onChange={(e) => setCustomWater(e.target.value)} className="clay-input w-20 px-2.5 py-1.5 text-[13px] tabular-nums" />
              <button onClick={() => addWater(parseInt(customWater || '250', 10))} className="clay-btn-primary px-3 py-1.5 text-[12px] font-bold">Add</button>
            </div>
          </div>
          <div className="space-y-1.5 max-h-36 overflow-y-auto">
            {(data?.water_logs ?? []).map((w) => (
              <div key={w.id} className="flex items-center justify-between px-3 py-1.5 rounded-[10px] bg-canvas-alt/65 text-[12.5px] font-bold">
                <span>+{w.amount_ml} ml</span>
                <button
                  onClick={async () => {
                    await api('delete_water_log', { id: w.id });
                    await loadHealth();
                  }}
                  className="text-ink-muted hover:text-[#A32D27]"
                  aria-label="Remove water entry"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
          </div>
        </section>

        {/* Sleep Tracker */}
        <section className="clay-card p-5 space-y-4">
          <div className="flex items-center gap-3">
            <SquircleIcon icon={Moon} color="lavender" size="lg" />
            <div>
              <h2 className="text-[16.5px] font-extrabold text-ink">Sleep Log</h2>
              <p className="text-[12.5px] text-ink-muted">Track bedtime, wake-up time, and rest quality</p>
            </div>
          </div>
          <form onSubmit={saveSleep} className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 items-end">
            <div>
              <label className="block text-[11px] font-bold text-ink-muted mb-1">Bedtime</label>
              <input type="time" value={bedtime} onChange={(e) => setBedtime(e.target.value)} className="clay-input w-full px-2.5 py-2 text-[13px]" />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-ink-muted mb-1">Wake Time</label>
              <input type="time" value={wakeTime} onChange={(e) => setWakeTime(e.target.value)} className="clay-input w-full px-2.5 py-2 text-[13px]" />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-ink-muted mb-1">Quality ({sleepQuality}/5)</label>
              <input type="range" min={1} max={5} value={sleepQuality} onChange={(e) => setSleepQuality(Number(e.target.value))} className="w-full accent-[#6B52D6]" />
            </div>
            <button type="submit" className="clay-btn-primary py-2 text-[12.5px] font-bold">Save</button>
          </form>
          {sleepChart.length > 0 && (
            <div className="h-[150px]">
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
        <section className="clay-card p-5 space-y-4">
          <div className="flex items-center gap-3">
            <SquircleIcon icon={Dumbbell} color="peach" size="lg" />
            <div>
              <h2 className="text-[16.5px] font-extrabold text-ink">Exercise & Movement</h2>
              <p className="text-[12.5px] text-ink-muted">Log workouts, walks, runs, or stretching</p>
            </div>
          </div>
          <form onSubmit={saveWorkout} className="flex gap-2">
            <input required value={workoutType} onChange={(e) => setWorkoutType(e.target.value)} placeholder="e.g., Running, Strength, Yoga" className="clay-input flex-1 px-3 py-2 text-[13px]" />
            <input type="number" min={1} value={workoutMin} onChange={(e) => setWorkoutMin(e.target.value)} className="clay-input w-20 px-2.5 py-2 text-[13px]" />
            <button type="submit" className="clay-btn-primary inline-flex items-center gap-1 px-3.5 py-2 text-[12.5px] font-bold"><Plus size={14} /> Log</button>
          </form>
          <div className="space-y-2 max-h-48 overflow-y-auto">
            {(data?.exercise_logs ?? []).map((ex) => (
              <div key={ex.id} className="flex items-center justify-between p-2.5 rounded-[12px] bg-canvas-alt/65">
                <div>
                  <div className="text-[13px] font-extrabold text-ink">{ex.workout_type}</div>
                  <div className="text-[11px] text-ink-muted">{ex.log_date}</div>
                </div>
                <StatusPill color="peach">{ex.duration_minutes} min</StatusPill>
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
          <form onSubmit={saveWeight} className="flex gap-2">
            <input required type="number" step="0.1" value={weightKg} onChange={(e) => setWeightKg(e.target.value)} placeholder="Weight (kg)" className="clay-input flex-1 px-3 py-2 text-[13px]" />
            <button type="submit" className="clay-btn-primary px-4 py-2 text-[12.5px] font-bold">Record</button>
          </form>
          <div className="space-y-1.5 max-h-48 overflow-y-auto">
            {(data?.weight_logs ?? []).map((wl) => (
              <div key={wl.id} className="flex items-center justify-between p-2.5 rounded-[12px] bg-canvas-alt/65 text-[13px] font-bold">
                <span className="text-ink-muted">{wl.log_date}</span>
                <span className="text-ink tabular-nums">{wl.weight_kg.toFixed(1)} kg</span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
