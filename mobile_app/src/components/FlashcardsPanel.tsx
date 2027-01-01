import React, { useMemo, useState } from 'react';
import { BookOpen, Check, Layers, Plus, RotateCw, Trash2, Upload } from 'lucide-react';
import { api, isTauri, todayStr } from '@/services/api';
import { useSyncedList, uid, type Flashcard } from '@/services/extraStore';
import { useAppStore } from '@/stores/appStore';
import type { NoteItem } from '@/types';
import { Modal, StatusPill } from '@/components/ui/Clay';

function addDays(ymd: string, days: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

function sm2Schedule(card: Flashcard, quality: 1 | 2 | 3 | 4): Flashcard {
  const today = todayStr();
  // quality: 1=Again, 2=Hard, 3=Good, 4=Easy
  if (quality === 1) {
    return { ...card, reps: 0, interval: 1, ease: Math.max(1.3, card.ease - 0.2), due_date: today };
  }
  const q = quality === 2 ? 3 : quality === 3 ? 4 : 5;
  const ease = Math.max(1.3, Math.round((card.ease + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02))) * 100) / 100);
  const reps = card.reps + 1;
  let interval = 1;
  if (reps === 1) interval = quality === 4 ? 4 : quality === 2 ? 1 : 2;
  else if (reps === 2) interval = quality === 4 ? 8 : 6;
  else interval = Math.max(1, Math.round(card.interval * ease * (quality === 2 ? 0.8 : quality === 4 ? 1.3 : 1)));
  return { ...card, reps, ease, interval, due_date: addDays(today, interval) };
}

export function FlashcardsPanel() {
  const { toast } = useAppStore();
  const [cards, saveCards] = useSyncedList<Flashcard>('ext_flashcards_json', []);
  const [activeDeck, setActiveDeck] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [form, setForm] = useState({ deck: 'GATE', front: '', back: '' });

  const today = todayStr();
  const decks = useMemo(() => Array.from(new Set(cards.map((c) => c.deck))).sort(), [cards]);
  const dueCards = useMemo(
    () => cards.filter((c) => (!activeDeck || c.deck === activeDeck) && c.due_date <= today),
    [cards, activeDeck, today],
  );
  const currentCard = dueCards[0] || null;

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.front.trim() || !form.back.trim()) return;
    const item: Flashcard = {
      id: uid('fc'),
      deck: form.deck.trim() || 'General',
      front: form.front.trim(),
      back: form.back.trim(),
      ease: 2.5,
      interval: 0,
      reps: 0,
      due_date: today,
    };
    await saveCards([...cards, item]);
    setForm({ ...form, front: '', back: '' });
    setAddOpen(false);
    toast('Flashcard added!');
  };

  const handleImportFromNotes = async () => {
    if (!isTauri()) return;
    try {
      const notes = await api<NoteItem[]>('list_notes');
      const existingKeys = new Set(cards.map((c) => `${c.front.toLowerCase()}|${c.back.toLowerCase()}`));
      const imported: Flashcard[] = [];
      for (const n of notes) {
        const lines = (n.content || '').split('\n');
        for (const raw of lines) {
          const clean = raw.replace(/^[-*]\s+/, '').trim();
          const idx = clean.indexOf('::');
          if (idx > 0 && idx < clean.length - 2) {
            const front = clean.slice(0, idx).trim();
            const back = clean.slice(idx + 2).trim();
            const key = `${front.toLowerCase()}|${back.toLowerCase()}`;
            if (front && back && !existingKeys.has(key)) {
              existingKeys.add(key);
              imported.push({
                id: uid('fc'),
                deck: n.title || 'Notes',
                front,
                back,
                ease: 2.5,
                interval: 0,
                reps: 0,
                due_date: today,
              });
            }
          }
        }
      }
      if (imported.length === 0) {
        toast('No new "Q :: A" lines found in your Notes.', 'info');
      } else {
        await saveCards([...cards, ...imported]);
        toast(`Imported ${imported.length} flashcard${imported.length === 1 ? '' : 's'} from Notes!`);
      }
    } catch (err) {
      toast(String(err), 'error');
    }
  };

  const handleRate = async (quality: 1 | 2 | 3 | 4) => {
    if (!currentCard) return;
    const updated = sm2Schedule(currentCard, quality);
    await saveCards(cards.map((c) => (c.id === currentCard.id ? updated : c)));
    setRevealed(false);
    if (quality >= 3) toast(`Scheduled in ${updated.interval}d (+5 XP mindset!)`);
  };

  return (
    <div className="clay-card p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Layers size={17} className="text-[#6B52D6] shrink-0" />
          <h2 className="text-[16px] font-extrabold text-ink truncate">Spaced-Repetition Flashcards</h2>
          <StatusPill color={dueCards.length > 0 ? 'peach' : 'mint'} className="text-[10.5px]">
            {dueCards.length} due today
          </StatusPill>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => void handleImportFromNotes()} className="clay-btn-secondary px-3 py-1.5 text-[12px] font-bold inline-flex items-center gap-1">
            <Upload size={13} /> Import Q :: A
          </button>
          <button type="button" onClick={() => setAddOpen(true)} className="clay-btn-secondary px-3 py-1.5 text-[12px] font-bold inline-flex items-center gap-1">
            <Plus size={13} /> Card
          </button>
          <button
            type="button"
            disabled={dueCards.length === 0}
            onClick={() => { setRevealed(false); setReviewOpen(true); }}
            className="clay-btn-primary px-3.5 py-1.5 text-[12px] font-bold inline-flex items-center gap-1 disabled:opacity-45"
          >
            <BookOpen size={13} /> Review ({dueCards.length})
          </button>
        </div>
      </div>

      {decks.length > 0 && (
        <div className="flex flex-nowrap overflow-x-auto no-scrollbar items-center gap-1.5 pr-2">
          <button
            type="button"
            onClick={() => setActiveDeck('')}
            className={`px-3 py-1 rounded-full text-[11.5px] font-bold whitespace-nowrap shrink-0 ${!activeDeck ? 'bg-lavender-tint text-lavender-dark' : 'bg-canvas-alt text-ink-muted'}`}
          >
            All Decks ({cards.length})
          </button>
          {decks.map((d) => {
            const count = cards.filter((c) => c.deck === d).length;
            const due = cards.filter((c) => c.deck === d && c.due_date <= today).length;
            return (
              <button
                key={d}
                type="button"
                onClick={() => setActiveDeck(d)}
                className={`px-3 py-1 rounded-full text-[11.5px] font-bold whitespace-nowrap shrink-0 ${activeDeck === d ? 'bg-lavender-tint text-lavender-dark' : 'bg-canvas-alt text-ink-muted'}`}
              >
                {d} ({due}/{count})
              </button>
            );
          })}
        </div>
      )}

      {cards.length === 0 ? (
        <div className="rounded-[14px] border border-dashed border-[rgba(107,82,214,0.22)] bg-canvas-alt/40 px-4 py-6 text-center space-y-1">
          <p className="text-[12.5px] font-bold text-ink-secondary">No flashcards yet</p>
          <p className="text-[11.5px] text-ink-muted">Add cards manually or put <code>Question :: Answer</code> lines inside any Note and tap Import.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-60 overflow-y-auto pr-0.5">
          {cards
            .filter((c) => !activeDeck || c.deck === activeDeck)
            .map((c) => (
              <div key={c.id} className="p-3 rounded-[14px] bg-canvas-alt/60 space-y-1.5 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <StatusPill color="lavender" className="text-[10px]">{c.deck}</StatusPill>
                    <button
                      type="button"
                      onClick={() => void saveCards(cards.filter((x) => x.id !== c.id))}
                      className="text-ink-muted hover:text-[#A32D27]"
                      aria-label="Delete card"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                  <div className="text-[12.5px] font-extrabold text-ink line-clamp-2">{c.front}</div>
                </div>
                <div className="text-[11px] font-semibold text-ink-muted">
                  {c.due_date <= today ? 'Due now' : `Next: ${c.due_date}`} · Interval {c.interval}d
                </div>
              </div>
            ))}
        </div>
      )}

      {/* Add Card Modal */}
      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Add Flashcard" maxWidth="max-w-md">
        <form onSubmit={handleAdd} className="space-y-3">
          <div>
            <label className="block text-[12px] font-bold text-ink-secondary mb-1">Deck</label>
            <input required value={form.deck} onChange={(e) => setForm({ ...form, deck: e.target.value })} placeholder="e.g., Operating Systems, GATE" className="clay-input w-full h-10 px-3 text-[13px]" />
          </div>
          <div>
            <label className="block text-[12px] font-bold text-ink-secondary mb-1">Front (Question)</label>
            <textarea required rows={2} value={form.front} onChange={(e) => setForm({ ...form, front: e.target.value })} placeholder="What is Belady's anomaly?" className="clay-input w-full p-3 text-[13px]" />
          </div>
          <div>
            <label className="block text-[12px] font-bold text-ink-secondary mb-1">Back (Answer)</label>
            <textarea required rows={3} value={form.back} onChange={(e) => setForm({ ...form, back: e.target.value })} placeholder="Increasing page frames can increase page faults (e.g., FIFO)." className="clay-input w-full p-3 text-[13px]" />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setAddOpen(false)} className="clay-btn-secondary px-4 py-2 text-[13px] font-bold">Cancel</button>
            <button type="submit" className="clay-btn-primary px-5 py-2 text-[13px] font-bold">Save Card</button>
          </div>
        </form>
      </Modal>

      {/* Review Modal */}
      <Modal open={reviewOpen} onClose={() => setReviewOpen(false)} title="SM-2 Flashcard Review" maxWidth="max-w-md">
        {!currentCard ? (
          <div className="text-center py-6 space-y-2">
            <Check size={28} className="text-mint-dark mx-auto" />
            <div className="text-[15px] font-extrabold text-ink">All caught up!</div>
            <p className="text-[12.5px] text-ink-muted">No more cards due in this deck today.</p>
            <button type="button" onClick={() => setReviewOpen(false)} className="clay-btn-primary px-5 py-2 text-[13px] font-bold mt-2">
              Done
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center justify-between text-[11.5px] font-bold text-ink-muted">
              <StatusPill color="lavender">{currentCard.deck}</StatusPill>
              <span>{dueCards.length} remaining</span>
            </div>
            <div
              onClick={() => setRevealed((v) => !v)}
              className="min-h-[160px] p-5 rounded-[18px] bg-canvas-alt/70 border border-[rgba(107,82,214,0.16)] flex flex-col items-center justify-center text-center gap-3 cursor-pointer"
            >
              <div className="text-[15px] font-extrabold text-ink">{currentCard.front}</div>
              {revealed ? (
                <div className="pt-3 border-t border-[rgba(60,48,92,0.1)] text-[13.5px] text-ink-secondary leading-relaxed">
                  {currentCard.back}
                </div>
              ) : (
                <span className="inline-flex items-center gap-1 text-[11.5px] font-bold text-lavender-dark">
                  <RotateCw size={12} /> Tap to reveal answer
                </span>
              )}
            </div>
            {revealed && (
              <div className="grid grid-cols-4 gap-2">
                {[
                  { q: 1 as const, label: 'Again', bg: '#FDE6E4', text: '#A32D27' },
                  { q: 2 as const, label: 'Hard', bg: '#FCEBE3', text: '#8F3F24' },
                  { q: 3 as const, label: 'Good', bg: '#E8F2FE', text: '#1E5394' },
                  { q: 4 as const, label: 'Easy', bg: '#E6F6EC', text: '#1F6B43' },
                ].map((b) => (
                  <button
                    key={b.q}
                    type="button"
                    onClick={() => void handleRate(b.q)}
                    className="py-2 rounded-[12px] text-[12px] font-extrabold transition-transform active:scale-95"
                    style={{ background: b.bg, color: b.text }}
                  >
                    {b.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
