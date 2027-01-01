import React, { useState } from 'react';
import { Plus, Scale, Trash2 } from 'lucide-react';
import { todayStr } from '@/services/api';
import { useSyncedList, uid, type DecisionItem } from '@/services/extraStore';
import { useAppStore } from '@/stores/appStore';
import { Modal, StatusPill, formatDisplayDate } from '@/components/ui/Clay';

export function DecisionJournalPanel() {
  const { toast } = useAppStore();
  const [decisions, saveDecisions] = useSyncedList<DecisionItem>('ext_decisions_json', []);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    title: '',
    context: '',
    prosText: '',
    consText: '',
    confidence: 70,
    review_date: todayStr(),
  });

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) return;
    const parseLines = (txt: string) =>
      txt
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)
        .map((text) => ({ text, weight: 3 }));
    await saveDecisions([
      {
        id: uid('dec'),
        title: form.title.trim(),
        context: form.context.trim(),
        pros: parseLines(form.prosText),
        cons: parseLines(form.consText),
        confidence: form.confidence,
        review_date: form.review_date,
        created_at: todayStr(),
      },
      ...decisions,
    ]);
    setForm({ title: '', context: '', prosText: '', consText: '', confidence: 70, review_date: todayStr() });
    setModalOpen(false);
    toast('Decision logged for future review!');
  };

  return (
    <div className="clay-card p-4 sm:p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Scale size={17} className="text-[#6B52D6]" />
          <h2 className="text-[16px] font-extrabold text-ink">Decision Journal</h2>
        </div>
        <button type="button" onClick={() => setModalOpen(true)} className="clay-btn-secondary px-3 py-1.5 text-[12px] font-bold inline-flex items-center gap-1">
          <Plus size={14} /> Log Decision
        </button>
      </div>

      {decisions.length === 0 ? (
        <div className="rounded-[14px] border border-dashed border-[rgba(107,82,214,0.22)] bg-canvas-alt/40 px-4 py-5 text-center text-[12px] font-semibold text-ink-muted">
          Record big choices (internships, purchases, projects) with pros, cons, confidence &amp; a review date.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {decisions.map((d) => (
            <div key={d.id} className="p-3.5 rounded-[14px] bg-canvas-alt/65 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-[13.5px] font-extrabold text-ink">{d.title}</div>
                  <div className="text-[11px] text-ink-muted">Review: {formatDisplayDate(d.review_date)}</div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <StatusPill color="lavender" className="text-[10.5px]">{d.confidence}% sure</StatusPill>
                  <button type="button" onClick={() => void saveDecisions(decisions.filter((x) => x.id !== d.id))} className="text-ink-muted hover:text-[#A32D27]">
                    <Trash2 size={12} />
                  </button>
                </div>
              </div>
              {d.context && <p className="text-[12px] text-ink-secondary">{d.context}</p>}
              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <div className="p-2 rounded-[10px] bg-mint-tint/50">
                  <div className="font-extrabold text-mint-dark mb-0.5">Pros ({d.pros.length})</div>
                  {d.pros.slice(0, 3).map((p, i) => <div key={i} className="truncate">• {p.text}</div>)}
                </div>
                <div className="p-2 rounded-[10px] bg-peach-tint/50">
                  <div className="font-extrabold text-peach-dark mb-0.5">Cons ({d.cons.length})</div>
                  {d.cons.slice(0, 3).map((c, i) => <div key={i} className="truncate">• {c.text}</div>)}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Log a Decision" maxWidth="max-w-md">
        <form onSubmit={handleAdd} className="space-y-3">
          <div>
            <label className="block text-[12px] font-bold text-ink-secondary mb-1">Decision Title</label>
            <input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g., Accept summer internship?" className="clay-input w-full h-10 px-3 text-[13px]" />
          </div>
          <div>
            <label className="block text-[12px] font-bold text-ink-secondary mb-1">Context</label>
            <input value={form.context} onChange={(e) => setForm({ ...form, context: e.target.value })} placeholder="Key constraints or goal" className="clay-input w-full h-10 px-3 text-[13px]" />
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11.5px] font-bold text-mint-dark mb-1">Pros (one per line)</label>
              <textarea rows={3} value={form.prosText} onChange={(e) => setForm({ ...form, prosText: e.target.value })} className="clay-input w-full p-2.5 text-[12px]" />
            </div>
            <div>
              <label className="block text-[11.5px] font-bold text-peach-dark mb-1">Cons (one per line)</label>
              <textarea rows={3} value={form.consText} onChange={(e) => setForm({ ...form, consText: e.target.value })} className="clay-input w-full p-2.5 text-[12px]" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11.5px] font-bold text-ink-secondary mb-1">Confidence ({form.confidence}%)</label>
              <input type="range" min={10} max={100} step={5} value={form.confidence} onChange={(e) => setForm({ ...form, confidence: Number(e.target.value) })} className="clay-slider w-full" style={{ '--slider-color': '#6B52D6', '--slider-pct': `${((form.confidence - 10) / 90) * 100}%` } as React.CSSProperties} />
            </div>
            <div>
              <label className="block text-[11.5px] font-bold text-ink-secondary mb-1">Review Outcome Date</label>
              <input type="date" value={form.review_date} onChange={(e) => setForm({ ...form, review_date: e.target.value })} className="clay-input w-full h-9 px-2.5 text-[12px]" />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setModalOpen(false)} className="clay-btn-secondary px-4 py-2 text-[13px] font-bold">Cancel</button>
            <button type="submit" className="clay-btn-primary px-5 py-2 text-[13px] font-bold">Save</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
