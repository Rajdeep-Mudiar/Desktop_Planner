import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, CheckCircle2, Moon, Sparkles, Sun, Sunrise } from 'lucide-react';
import { api, isTauri, todayStr } from '@/services/api';
import { useAppStore } from '@/stores/appStore';
import type { Task } from '@/types';
import { MOOD_SCALE, Modal, StatusPill } from '@/components/ui/Clay';

function tomorrowStr(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function DailyRitualModal({
  open,
  mode,
  onClose,
}: {
  open: boolean;
  mode: 'morning' | 'evening';
  onClose: () => void;
}) {
  const { setSetting, toast } = useAppStore();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [moodScore, setMoodScore] = useState(4);
  const [priorityIds, setPriorityIds] = useState<string[]>([]);
  const [reflection, setReflection] = useState('');
  const [saving, setSaving] = useState(false);

  const today = todayStr();
  const tomorrow = useMemo(() => tomorrowStr(), []);

  useEffect(() => {
    if (!open || !isTauri()) return;
    setReflection('');
    setPriorityIds([]);
    api<Task[]>('list_tasks')
      .then((list) => setTasks(list))
      .catch(() => setTasks([]));
  }, [open]);

  const openTasks = useMemo(
    () => tasks.filter((t) => t.status !== 'done'),
    [tasks],
  );
  const unfinishedToday = useMemo(
    () => openTasks.filter((t) => t.due_date && t.due_date <= today),
    [openTasks, today],
  );
  const doneToday = useMemo(
    () => tasks.filter((t) => t.status === 'done' && (t.completed_at?.slice(0, 10) === today || t.due_date === today)),
    [tasks, today],
  );

  const togglePriority = (id: string) => {
    setPriorityIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : prev.length < 3 ? [...prev, id] : prev,
    );
  };

  const moveTaskToTomorrow = async (t: Task) => {
    try {
      await api('update_task', {
        id: t.id,
        input: {
          title: t.title,
          description: t.description,
          category: t.category,
          priority: t.priority,
          status: t.status,
          due_date: tomorrow,
          due_time: t.due_time,
          estimated_minutes: t.estimated_minutes,
        },
      });
      setTasks((prev) => prev.map((x) => (x.id === t.id ? { ...x, due_date: tomorrow } : x)));
      toast(`Moved "${t.title}" to tomorrow`);
      window.dispatchEvent(new CustomEvent('lifeos-data-changed'));
    } catch (err) {
      toast(String(err), 'error');
    }
  };

  const handleFinish = async () => {
    setSaving(true);
    try {
      const moodMeta = MOOD_SCALE.find((m) => m.score === moodScore) || MOOD_SCALE[3];
      await api('upsert_mood_log', {
        input: {
          log_date: today,
          mood_score: moodScore,
          mood_label: moodMeta.label,
          productivity: 3,
          energy: moodScore,
          happiness: moodScore,
          stress: 2,
          note: reflection.trim(),
          tags: mode === 'morning' ? 'morning-ritual' : 'evening-ritual',
        },
      }).catch(() => {});

      if (reflection.trim() || priorityIds.length > 0) {
        const pickedTitles = tasks
          .filter((t) => priorityIds.includes(t.id))
          .map((t) => `- ${t.title}`)
          .join('\n');
        const body =
          mode === 'morning'
            ? `## Morning Kickoff\n\n${pickedTitles ? `### Top Priorities\n${pickedTitles}\n\n` : ''}${reflection.trim() ? `### Intention\n${reflection.trim()}` : ''}`
            : `## Evening Wind-Down\n\n- Tasks completed today: ${doneToday.length}\n\n${reflection.trim() ? `### Gratitude & Reflection\n${reflection.trim()}` : ''}`;

        await api('create_journal_entry', {
          input: {
            entry_date: today,
            entry_type: mode === 'morning' ? 'morning' : 'gratitude',
            title: mode === 'morning' ? `Morning Plan · ${today}` : `Evening Reflection · ${today}`,
            content: body,
            mood: moodMeta.label,
            emotion_tags: mode === 'morning' ? 'morning, focus' : 'gratitude, evening',
            allow_ai: false,
          },
        }).catch(() => {});
      }

      await setSetting(
        mode === 'morning' ? 'ritual_morning_last_date' : 'ritual_evening_last_date',
        today,
      );
      window.dispatchEvent(new CustomEvent('lifeos-data-changed'));
      toast(mode === 'morning' ? 'Morning kickoff complete! Have a great day.' : 'Evening wind-down saved. Rest well!');
      onClose();
    } catch (err) {
      toast(String(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={mode === 'morning' ? 'Morning Kickoff' : 'Evening Wind-Down'}
      subtitle={
        mode === 'morning'
          ? 'Set your mood, pick up to 3 priorities, and start focused'
          : 'Wrap up leftovers, capture gratitude, and close the day calmly'
      }
      maxWidth="max-w-lg"
    >
      <div className="space-y-4">
        <div
          className="p-3.5 rounded-[16px] flex items-center gap-3"
          style={{
            background:
              mode === 'morning'
                ? 'linear-gradient(135deg, #FEF3D4, #EFEAFD)'
                : 'linear-gradient(135deg, #EFEAFD, #FCE8F0)',
          }}
        >
          <div className="w-10 h-10 rounded-[12px] bg-white/85 flex items-center justify-center text-[#6B52D6] shadow-sm shrink-0">
            {mode === 'morning' ? <Sunrise size={20} /> : <Moon size={20} />}
          </div>
          <div className="text-[12.5px] font-bold text-ink">
            {mode === 'morning'
              ? `${openTasks.length} open task${openTasks.length === 1 ? '' : 's'} waiting — pick your Top 3.`
              : `${doneToday.length} completed today · ${unfinishedToday.length} still open.`}
          </div>
        </div>

        {/* Mood Selector */}
        <div className="space-y-1.5">
          <label className="block text-[12px] font-bold text-ink-secondary">
            {mode === 'morning' ? 'How are you starting today?' : 'How did today feel overall?'}
          </label>
          <div className="grid grid-cols-5 gap-2">
            {MOOD_SCALE.map((m) => {
              const selected = moodScore === m.score;
              return (
                <button
                  key={m.score}
                  type="button"
                  onClick={() => setMoodScore(m.score)}
                  className={`py-2 rounded-[14px] text-center font-extrabold border-2 transition-all ${
                    selected ? 'scale-[1.04] shadow-sm opacity-100' : 'border-transparent opacity-60 hover:opacity-90'
                  }`}
                  style={{
                    background: m.bg,
                    color: m.text,
                    borderColor: selected ? m.accent : 'transparent',
                  }}
                >
                  <div className="text-[16px] leading-tight">{m.score}</div>
                  <div className="text-[10.5px]">{m.label}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Morning: Pick Top 3 | Evening: Move leftovers */}
        {mode === 'morning' ? (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-[12px] font-bold text-ink-secondary">Pick Top 3 Priorities</label>
              <StatusPill color="lavender" className="text-[10.5px]">
                {priorityIds.length} / 3
              </StatusPill>
            </div>
            <div className="space-y-1.5 max-h-40 overflow-y-auto pr-0.5">
              {openTasks.length === 0 ? (
                <p className="text-[12px] text-ink-muted py-3 text-center">No open tasks yet — add some anytime with + Quick Add.</p>
              ) : (
                openTasks.slice(0, 12).map((t) => {
                  const picked = priorityIds.includes(t.id);
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => togglePriority(t.id)}
                      className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-[12px] text-left text-[12.5px] font-bold transition-colors ${
                        picked ? 'bg-lavender-tint text-lavender-dark ring-1 ring-[#6B52D6]/40' : 'bg-canvas-alt/65 text-ink hover:bg-canvas-alt'
                      }`}
                    >
                      <span className="truncate">{t.title}</span>
                      {picked && <CheckCircle2 size={15} className="text-[#6B52D6] shrink-0" />}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        ) : (
          unfinishedToday.length > 0 && (
            <div className="space-y-1.5">
              <label className="text-[12px] font-bold text-ink-secondary">Unfinished Tasks</label>
              <div className="space-y-1.5 max-h-40 overflow-y-auto pr-0.5">
                {unfinishedToday.map((t) => (
                  <div
                    key={t.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-[12px] bg-canvas-alt/65 text-[12.5px]"
                  >
                    <span className="font-bold text-ink truncate">{t.title}</span>
                    <button
                      type="button"
                      onClick={() => void moveTaskToTomorrow(t)}
                      className="clay-btn-secondary px-2.5 py-1 text-[11px] font-bold inline-flex items-center gap-1 shrink-0 whitespace-nowrap"
                    >
                      Tomorrow <ArrowRight size={11} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )
        )}

        <div>
          <label className="block text-[12px] font-bold text-ink-secondary mb-1">
            {mode === 'morning' ? 'One intention for today (saved to Journal)' : 'Gratitude or highlight from today (saved to Journal)'}
          </label>
          <textarea
            rows={3}
            value={reflection}
            onChange={(e) => setReflection(e.target.value)}
            placeholder={
              mode === 'morning'
                ? 'e.g., Stay calm and finish my main project milestone.'
                : 'e.g., Grateful for a focused afternoon and a good workout.'
            }
            className="clay-input w-full px-3.5 py-2.5 text-[13.5px] resize-none"
          />
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="clay-btn-secondary px-4 py-2 text-[13px] font-bold">
            Later
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleFinish()}
            className="clay-btn-primary px-5 py-2 text-[13px] font-bold inline-flex items-center gap-1.5"
          >
            {mode === 'morning' ? <Sun size={14} /> : <Sparkles size={14} />}
            {saving ? 'Saving...' : mode === 'morning' ? 'Start My Day' : 'Complete Wind-Down'}
          </button>
        </div>
      </div>
    </Modal>
  );
}
