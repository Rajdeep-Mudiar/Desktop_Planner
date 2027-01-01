import React, { useMemo, useState } from 'react';
import { Calculator, Plus, Trash2 } from 'lucide-react';
import { useAppStore } from '@/stores/appStore';
import { PastelBar, StatusPill } from '@/components/ui/Clay';

interface GradeItem {
  id: string;
  label: string;
  score: number;
  max: number;
  weight: number;
}

type GradesMap = Record<string, GradeItem[]>;

function letterFromPct(pct: number): { letter: string; gp: number; color: 'mint' | 'sky' | 'butter' | 'peach' } {
  if (pct >= 90) return { letter: 'O / A+', gp: 10, color: 'mint' };
  if (pct >= 80) return { letter: 'A', gp: 9, color: 'mint' };
  if (pct >= 70) return { letter: 'B+', gp: 8, color: 'sky' };
  if (pct >= 60) return { letter: 'B', gp: 7, color: 'butter' };
  if (pct >= 50) return { letter: 'C', gp: 6, color: 'butter' };
  return { letter: 'D / F', gp: pct >= 40 ? 5 : 0, color: 'peach' };
}

export function GpaCalculatorPanel({
  subjects,
}: {
  subjects: Array<{ id: string; name: string; credits: number }>;
}) {
  const { settings, setSetting, toast } = useAppStore();
  const [selectedSubId, setSelectedSubId] = useState<string>(subjects[0]?.id || '');
  const [targetPct, setTargetPct] = useState('80');
  const [draft, setDraft] = useState({ label: '', score: '', max: '100', weight: '20' });

  const gradesMap: GradesMap = useMemo(() => {
    try {
      const parsed = JSON.parse(settings.academics_grades_json || '{}');
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }, [settings.academics_grades_json]);

  const activeSubId = subjects.some((s) => s.id === selectedSubId) ? selectedSubId : subjects[0]?.id || '';
  const items = gradesMap[activeSubId] || [];

  const saveMap = async (next: GradesMap) => {
    await setSetting('academics_grades_json', JSON.stringify(next));
  };

  const subjectStats = (subId: string) => {
    const list = gradesMap[subId] || [];
    const totalWeight = list.reduce((acc, i) => acc + i.weight, 0);
    const weightedEarned = list.reduce((acc, i) => acc + (i.max > 0 ? (i.score / i.max) * i.weight : 0), 0);
    const currentPct = totalWeight > 0 ? (weightedEarned / totalWeight) * 100 : null;
    return { totalWeight, weightedEarned, currentPct };
  };

  const activeStats = subjectStats(activeSubId);
  const remainingWeight = Math.max(0, 100 - activeStats.totalWeight);
  const goalNum = Math.max(0, Math.min(100, parseFloat(targetPct) || 80));
  const neededPct =
    remainingWeight > 0
      ? Math.round(((goalNum - activeStats.weightedEarned) / remainingWeight) * 1000) / 10
      : null;

  const overallGpa = useMemo(() => {
    let creditSum = 0;
    let pointSum = 0;
    for (const s of subjects) {
      const st = subjectStats(s.id);
      if (st.currentPct === null) continue;
      const cr = Math.max(1, s.credits || 3);
      creditSum += cr;
      pointSum += cr * letterFromPct(st.currentPct).gp;
    }
    return creditSum > 0 ? (pointSum / creditSum).toFixed(2) : null;
  }, [subjects, gradesMap]);

  if (subjects.length === 0) return null;

  const addItem = async (e: React.FormEvent) => {
    e.preventDefault();
    const score = parseFloat(draft.score);
    const max = parseFloat(draft.max);
    const weight = parseFloat(draft.weight);
    if (!draft.label.trim() || Number.isNaN(score) || Number.isNaN(max) || max <= 0 || Number.isNaN(weight) || weight <= 0) {
      toast('Enter valid score, max, and weight', 'error');
      return;
    }
    const nextItem: GradeItem = {
      id: `${Date.now()}`,
      label: draft.label.trim(),
      score,
      max,
      weight,
    };
    await saveMap({ ...gradesMap, [activeSubId]: [...items, nextItem] });
    setDraft({ label: '', score: '', max: '100', weight: '20' });
    toast('Grade component saved');
  };

  const activeMeta = activeStats.currentPct !== null ? letterFromPct(activeStats.currentPct) : null;

  return (
    <div className="clay-card p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Calculator size={17} className="text-[#6B52D6]" />
          <h2 className="text-[16px] font-extrabold text-ink">GPA &amp; Grade Calculator</h2>
        </div>
        {overallGpa && (
          <StatusPill color="mint">Est. GPA: {overallGpa} / 10</StatusPill>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-[11.5px] font-bold text-ink-secondary mb-1">Subject</label>
          <select
            value={activeSubId}
            onChange={(e) => setSelectedSubId(e.target.value)}
            className="clay-input w-full h-10 px-3 text-[13px] font-bold"
          >
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>{s.name} ({s.credits} cr)</option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-[11.5px] font-bold text-ink-secondary mb-1">Target Grade (%)</label>
          <input
            type="number"
            min={0}
            max={100}
            value={targetPct}
            onChange={(e) => setTargetPct(e.target.value)}
            className="clay-input w-full h-10 px-3 text-[13px] tabular-nums"
          />
        </div>
      </div>

      {activeStats.currentPct !== null && activeMeta && (
        <div className="p-3.5 rounded-[14px] bg-lavender-tint/45 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[13px] font-extrabold text-ink tabular-nums">
              Current Weighted Score: {activeStats.currentPct.toFixed(1)}%
            </span>
            <StatusPill color={activeMeta.color}>{activeMeta.letter}</StatusPill>
          </div>
          <PastelBar value={activeStats.currentPct} color={activeMeta.color} height={7} />
          <div className="text-[11.5px] font-semibold text-ink-secondary">
            {remainingWeight > 0 && neededPct !== null
              ? neededPct <= 0
                ? `You've already locked in ${goalNum}%!`
                : neededPct > 100
                ? `Need ${neededPct}% on remaining ${remainingWeight}% weight — target may be out of reach.`
                : `Need ${neededPct}% across remaining ${remainingWeight}% weight to reach ${goalNum}%.`
              : `100% of weight entered.`}
          </div>
        </div>
      )}

      <form onSubmit={addItem} className="grid grid-cols-2 sm:grid-cols-5 gap-2 items-end">
        <div className="col-span-2 sm:col-span-2">
          <label className="block text-[11px] font-bold text-ink-muted mb-1">Component</label>
          <input required value={draft.label} onChange={(e) => setDraft({ ...draft, label: e.target.value })} placeholder="Midterm, Quiz 1, Lab" className="clay-input w-full h-9 px-3 text-[12.5px]" />
        </div>
        <div>
          <label className="block text-[11px] font-bold text-ink-muted mb-1">Score / Max</label>
          <div className="flex gap-1">
            <input required type="number" step="any" value={draft.score} onChange={(e) => setDraft({ ...draft, score: e.target.value })} placeholder="42" className="clay-input w-full h-9 px-2 text-[12px] text-center tabular-nums" />
            <input required type="number" step="any" value={draft.max} onChange={(e) => setDraft({ ...draft, max: e.target.value })} placeholder="50" className="clay-input w-full h-9 px-2 text-[12px] text-center tabular-nums" />
          </div>
        </div>
        <div>
          <label className="block text-[11px] font-bold text-ink-muted mb-1">Weight %</label>
          <input required type="number" step="any" min="1" value={draft.weight} onChange={(e) => setDraft({ ...draft, weight: e.target.value })} placeholder="20" className="clay-input w-full h-9 px-2.5 text-[12.5px] tabular-nums" />
        </div>
        <button type="submit" className="clay-btn-primary h-9 px-3 text-[12px] font-bold inline-flex items-center justify-center gap-1 col-span-2 sm:col-span-1">
          <Plus size={14} /> Add
        </button>
      </form>

      {items.length > 0 && (
        <div className="space-y-1.5">
          {items.map((it) => (
            <div key={it.id} className="flex items-center justify-between gap-2 px-3 py-2 rounded-[12px] bg-canvas-alt/60 text-[12.5px]">
              <span className="font-bold text-ink truncate">{it.label}</span>
              <div className="flex items-center gap-2 shrink-0">
                <span className="tabular-nums font-semibold text-ink-secondary">
                  {it.score}/{it.max} ({it.weight}%)
                </span>
                <button
                  type="button"
                  onClick={() => void saveMap({ ...gradesMap, [activeSubId]: items.filter((x) => x.id !== it.id) })}
                  className="text-ink-muted hover:text-[#A32D27] p-1"
                  aria-label={`Remove ${it.label}`}
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
