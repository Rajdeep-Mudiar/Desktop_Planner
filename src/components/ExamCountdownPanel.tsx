import React, { useState } from 'react';
import { CalendarClock, CheckCircle2, Circle, Plus, Trash2 } from 'lucide-react';
import { todayStr } from '@/services/api';
import { useSyncedList, uid, type ExamCountdown } from '@/services/extraStore';
import { useAppStore } from '@/stores/appStore';
import { Modal, PastelBar, StatusPill, formatDisplayDate } from '@/components/ui/Clay';

function daysLeft(ymd: string): number {
  const [ty, tm, td] = todayStr().split('-').map(Number);
  const [y, m, d] = ymd.split('-').map(Number);
  if ([y, m, d].some(Number.isNaN)) return 0;
  return Math.round((new Date(y, m - 1, d).getTime() - new Date(ty, tm - 1, td).getTime()) / 86400000);
}

export function ExamCountdownPanel() {
  const { toast } = useAppStore();
  const [exams, saveExams] = useSyncedList<ExamCountdown>('ext_exams_json', []);
  const [modalOpen, setModalOpen] = useState(false);
  const [topicDrafts, setTopicDrafts] = useState<Record<string, string>>({});
  const [form, setForm] = useState({ subject: '', title: 'Final Exam', exam_date: todayStr() });

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.subject.trim()) return;
    await saveExams([
      ...exams,
      { id: uid('ex'), subject: form.subject.trim(), title: form.title.trim() || 'Exam', exam_date: form.exam_date, topics: [] },
    ]);
    setForm({ subject: '', title: 'Final Exam', exam_date: todayStr() });
    setModalOpen(false);
    toast('Exam countdown added!');
  };

  const addTopic = async (examId: string) => {
    const label = (topicDrafts[examId] || '').trim();
    if (!label) return;
    await saveExams(
      exams.map((ex) =>
        ex.id === examId ? { ...ex, topics: [...ex.topics, { id: uid('tp'), title: label, done: false }] } : ex,
      ),
    );
    setTopicDrafts((prev) => ({ ...prev, [examId]: '' }));
  };

  return (
    <div className="clay-card p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <CalendarClock size={17} className="text-[#6B52D6]" />
          <h2 className="text-[16px] font-extrabold text-ink">Exam Countdowns &amp; Revision Targets</h2>
        </div>
        <button type="button" onClick={() => setModalOpen(true)} className="clay-btn-primary px-3.5 py-1.5 text-[12px] font-bold inline-flex items-center gap-1">
          <Plus size={14} /> Add Exam
        </button>
      </div>

      {exams.length === 0 ? (
        <div className="rounded-[14px] border border-dashed border-[rgba(107,82,214,0.22)] bg-canvas-alt/40 px-4 py-6 text-center text-[12.5px] font-semibold text-ink-muted">
          Add upcoming exams with syllabus topics to track your daily revision pace.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {exams.map((ex) => {
            const left = daysLeft(ex.exam_date);
            const doneCount = ex.topics.filter((t) => t.done).length;
            const remaining = ex.topics.length - doneCount;
            const pct = ex.topics.length > 0 ? Math.round((doneCount / ex.topics.length) * 100) : 0;
            const pace = left > 0 && remaining > 0 ? (remaining / left).toFixed(1) : null;
            return (
              <div key={ex.id} className="p-4 rounded-[16px] bg-canvas-alt/65 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-[14.5px] font-extrabold text-ink">{ex.subject} · {ex.title}</div>
                    <div className="text-[11.5px] text-ink-muted">{formatDisplayDate(ex.exam_date)}</div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <StatusPill color={left < 0 ? 'lavender' : left <= 7 ? 'peach' : left <= 21 ? 'butter' : 'mint'}>
                      {left < 0 ? 'Passed' : left === 0 ? 'Today!' : `In ${left}d`}
                    </StatusPill>
                    <button type="button" onClick={() => void saveExams(exams.filter((x) => x.id !== ex.id))} className="text-ink-muted hover:text-[#A32D27] p-1">
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>

                {ex.topics.length > 0 && (
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px] font-bold text-ink-secondary tabular-nums">
                      <span>{doneCount} / {ex.topics.length} topics ({pct}%)</span>
                      {pace && <span className="text-lavender-dark">{pace} topics/day needed</span>}
                    </div>
                    <PastelBar value={pct} color={pct === 100 ? 'mint' : 'lavender'} height={6} />
                  </div>
                )}

                <div className="space-y-1 max-h-36 overflow-y-auto">
                  {ex.topics.map((tp) => (
                    <div key={tp.id} className="flex items-center justify-between gap-2 text-[12px] py-1">
                      <button
                        type="button"
                        onClick={() =>
                          void saveExams(
                            exams.map((x) =>
                              x.id === ex.id
                                ? { ...x, topics: x.topics.map((t) => (t.id === tp.id ? { ...t, done: !t.done } : t)) }
                                : x,
                            ),
                          )
                        }
                        className="inline-flex items-center gap-2 min-w-0 text-left"
                      >
                        {tp.done ? <CheckCircle2 size={14} className="text-mint-dark shrink-0" /> : <Circle size={14} className="text-ink-muted shrink-0" />}
                        <span className={`truncate ${tp.done ? 'line-through text-ink-muted' : 'font-semibold text-ink'}`}>{tp.title}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void saveExams(
                            exams.map((x) =>
                              x.id === ex.id ? { ...x, topics: x.topics.filter((t) => t.id !== tp.id) } : x,
                            ),
                          )
                        }
                        className="text-ink-muted/70 hover:text-[#A32D27]"
                      >
                        <Trash2 size={11} />
                      </button>
                    </div>
                  ))}
                </div>

                <div className="flex gap-1.5">
                  <input
                    value={topicDrafts[ex.id] || ''}
                    onChange={(e) => setTopicDrafts((p) => ({ ...p, [ex.id]: e.target.value }))}
                    onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void addTopic(ex.id); } }}
                    placeholder="Add syllabus topic..."
                    className="clay-input flex-1 min-w-0 h-8 px-2.5 text-[12px]"
                  />
                  <button type="button" onClick={() => void addTopic(ex.id)} className="clay-btn-secondary h-8 px-2.5 text-[11.5px] font-bold">
                    Add
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Add Exam Countdown" maxWidth="max-w-sm">
        <form onSubmit={handleAdd} className="space-y-3">
          <div>
            <label className="block text-[12px] font-bold text-ink-secondary mb-1">Subject</label>
            <input required value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} placeholder="e.g., Operating Systems" className="clay-input w-full h-10 px-3 text-[13px]" />
          </div>
          <div>
            <label className="block text-[12px] font-bold text-ink-secondary mb-1">Exam Title</label>
            <input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Final Exam / Midterm" className="clay-input w-full h-10 px-3 text-[13px]" />
          </div>
          <div>
            <label className="block text-[12px] font-bold text-ink-secondary mb-1">Exam Date</label>
            <input required type="date" value={form.exam_date} onChange={(e) => setForm({ ...form, exam_date: e.target.value })} className="clay-input w-full h-10 px-3 text-[13px]" />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setModalOpen(false)} className="clay-btn-secondary px-4 py-2 text-[13px] font-bold">Cancel</button>
            <button type="submit" className="clay-btn-primary px-5 py-2 text-[13px] font-bold">Add</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
