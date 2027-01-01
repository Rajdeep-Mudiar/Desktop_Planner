import React, { useState } from 'react';
import { Award, Dumbbell, Plus, Trash2 } from 'lucide-react';
import { useSyncedList, uid, type WorkoutTemplate } from '@/services/extraStore';
import { useAppStore } from '@/stores/appStore';
import { StatusPill } from '@/components/ui/Clay';

const DEFAULT_SPLITS: WorkoutTemplate[] = [
  {
    id: 'sp_push',
    name: 'Push Day',
    exercises: [
      { id: 'e1', name: 'Bench Press', sets: 3, reps: 10, weight_kg: 40, best_kg: 40 },
      { id: 'e2', name: 'Overhead Press', sets: 3, reps: 10, weight_kg: 20, best_kg: 20 },
    ],
  },
  {
    id: 'sp_pull',
    name: 'Pull Day',
    exercises: [
      { id: 'e3', name: 'Lat Pulldown', sets: 3, reps: 12, weight_kg: 35, best_kg: 35 },
      { id: 'e4', name: 'Barbell Row', sets: 3, reps: 10, weight_kg: 30, best_kg: 30 },
    ],
  },
];

export function WorkoutSplitsPanel() {
  const { toast } = useAppStore();
  const [splits, saveSplits] = useSyncedList<WorkoutTemplate>('ext_workouts_json', DEFAULT_SPLITS);
  const [activeId, setActiveId] = useState(splits[0]?.id || DEFAULT_SPLITS[0].id);
  const [newExName, setNewExName] = useState('');

  const active = splits.find((s) => s.id === activeId) || splits[0];

  const updateExercise = async (exId: string, field: 'sets' | 'reps' | 'weight_kg', value: number) => {
    if (!active) return;
    let hitPr = false;
    const next = splits.map((sp) => {
      if (sp.id !== active.id) return sp;
      return {
        ...sp,
        exercises: sp.exercises.map((ex) => {
          if (ex.id !== exId) return ex;
          if (field === 'weight_kg' && value > ex.best_kg) {
            hitPr = true;
            return { ...ex, weight_kg: value, best_kg: value };
          }
          return { ...ex, [field]: value };
        }),
      };
    });
    await saveSplits(next);
    if (hitPr) toast('New Personal Record!');
  };

  return (
    <div className="clay-card p-4 sm:p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Dumbbell size={17} className="text-[#E07A57]" />
          <h2 className="text-[16px] font-extrabold text-ink">Workout Splits &amp; PR Log</h2>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {splits.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setActiveId(s.id)}
              className={`px-3 py-1 rounded-full text-[11.5px] font-bold ${active?.id === s.id ? 'bg-peach-tint text-peach-dark' : 'bg-canvas-alt text-ink-muted'}`}
            >
              {s.name}
            </button>
          ))}
        </div>
      </div>

      {active && (
        <div className="space-y-2">
          {active.exercises.map((ex) => (
            <div key={ex.id} className="p-3 rounded-[14px] bg-canvas-alt/65 flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="text-[13px] font-extrabold text-ink truncate">{ex.name}</span>
                  <StatusPill color="butter" className="text-[10px]">
                    <Award size={10} /> PR {ex.best_kg}kg
                  </StatusPill>
                </div>
              </div>
              <div className="flex items-center gap-1.5 text-[11.5px] font-bold shrink-0">
                <input
                  type="number"
                  min={1}
                  value={ex.sets}
                  onChange={(e) => void updateExercise(ex.id, 'sets', Math.max(1, Number(e.target.value) || 1))}
                  className="clay-input w-12 h-7 text-center tabular-nums"
                  title="Sets"
                />
                <span>×</span>
                <input
                  type="number"
                  min={1}
                  value={ex.reps}
                  onChange={(e) => void updateExercise(ex.id, 'reps', Math.max(1, Number(e.target.value) || 1))}
                  className="clay-input w-12 h-7 text-center tabular-nums"
                  title="Reps"
                />
                <input
                  type="number"
                  min={0}
                  step="0.5"
                  value={ex.weight_kg}
                  onChange={(e) => void updateExercise(ex.id, 'weight_kg', Math.max(0, Number(e.target.value) || 0))}
                  className="clay-input w-16 h-7 text-center tabular-nums"
                  title="Weight (kg)"
                />
                <span className="text-ink-muted">kg</span>
                <button
                  type="button"
                  onClick={() =>
                    void saveSplits(splits.map((s) => (s.id === active.id ? { ...s, exercises: s.exercises.filter((x) => x.id !== ex.id) } : s)))
                  }
                  className="text-ink-muted hover:text-[#A32D27] p-1"
                >
                  <Trash2 size={12} />
                </button>
              </div>
            </div>
          ))}
          <form
            className="flex gap-2"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!newExName.trim()) return;
              await saveSplits(
                splits.map((s) =>
                  s.id === active.id
                    ? { ...s, exercises: [...s.exercises, { id: uid('exr'), name: newExName.trim(), sets: 3, reps: 10, weight_kg: 10, best_kg: 10 }] }
                    : s,
                ),
              );
              setNewExName('');
            }}
          >
            <input value={newExName} onChange={(e) => setNewExName(e.target.value)} placeholder={`Add exercise to ${active.name}...`} className="clay-input flex-1 h-9 px-3 text-[12.5px]" />
            <button type="submit" className="clay-btn-secondary h-9 px-3 text-[12px] font-bold inline-flex items-center gap-1">
              <Plus size={13} /> Add
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
