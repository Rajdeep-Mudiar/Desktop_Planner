import React, { useState } from 'react';
import { BookMarked, Plus, Star, Trash2 } from 'lucide-react';
import { useSyncedList, uid, type ReadingItem } from '@/services/extraStore';
import { useAppStore } from '@/stores/appStore';
import { Modal, PastelBar, StatusPill } from '@/components/ui/Clay';

export function ReadingListPanel() {
  const { toast } = useAppStore();
  const [items, saveItems] = useSyncedList<ReadingItem>('ext_reading_json', []);
  const [modalOpen, setModalOpen] = useState(false);
  const [filter, setFilter] = useState<'all' | 'want' | 'reading' | 'done'>('all');
  const [form, setForm] = useState({
    title: '',
    author: '',
    media_type: 'book' as ReadingItem['media_type'],
    total: '200',
  });

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) return;
    await saveItems([
      {
        id: uid('rd'),
        title: form.title.trim(),
        author: form.author.trim(),
        media_type: form.media_type,
        status: 'reading',
        progress: 0,
        total: Math.max(1, parseInt(form.total || '1', 10)),
        rating: 0,
      },
      ...items,
    ]);
    setForm({ title: '', author: '', media_type: 'book', total: '200' });
    setModalOpen(false);
    toast('Added to reading & media list');
  };

  const visible = items.filter((i) => filter === 'all' || i.status === filter);

  return (
    <div className="clay-card p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <BookMarked size={17} className="text-[#6B52D6]" />
          <h2 className="text-[16px] font-extrabold text-ink">Reading &amp; Media Tracker</h2>
        </div>
        <button type="button" onClick={() => setModalOpen(true)} className="clay-btn-primary px-3.5 py-1.5 text-[12px] font-bold inline-flex items-center gap-1">
          <Plus size={14} /> Add Item
        </button>
      </div>

      <div className="flex flex-nowrap overflow-x-auto no-scrollbar items-center gap-1.5">
        {(['all', 'reading', 'want', 'done'] as const).map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setFilter(st)}
            className={`px-3 py-1 rounded-full text-[11.5px] font-bold capitalize whitespace-nowrap shrink-0 ${
              filter === st ? 'bg-lavender-tint text-lavender-dark' : 'bg-canvas-alt text-ink-muted'
            }`}
          >
            {st} ({items.filter((i) => st === 'all' || i.status === st).length})
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <div className="rounded-[14px] border border-dashed border-[rgba(107,82,214,0.22)] bg-canvas-alt/40 px-4 py-6 text-center text-[12.5px] font-semibold text-ink-muted">
          Track books, research papers, podcasts, or YouTube playlists here.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {visible.map((it) => {
            const pct = Math.min(100, Math.round((it.progress / Math.max(1, it.total)) * 100));
            return (
              <div key={it.id} className="p-3.5 rounded-[14px] bg-canvas-alt/65 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[13.5px] font-extrabold text-ink truncate">{it.title}</span>
                      <StatusPill color="sky" className="text-[10px] capitalize">{it.media_type}</StatusPill>
                    </div>
                    {it.author && <div className="text-[11.5px] text-ink-muted">{it.author}</div>}
                  </div>
                  <button type="button" onClick={() => void saveItems(items.filter((x) => x.id !== it.id))} className="text-ink-muted hover:text-[#A32D27] p-1">
                    <Trash2 size={13} />
                  </button>
                </div>
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] font-bold text-ink-muted tabular-nums">
                    <span>{it.progress} / {it.total}</span>
                    <span>{pct}%</span>
                  </div>
                  <PastelBar value={pct} color={it.status === 'done' ? 'mint' : 'lavender'} height={6} />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                  <div className="flex items-center gap-1">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        key={star}
                        type="button"
                        onClick={() => void saveItems(items.map((x) => (x.id === it.id ? { ...x, rating: star } : x)))}
                        aria-label={`Rate ${star}`}
                      >
                        <Star size={12} className={star <= it.rating ? 'text-[#D89614] fill-[#F8CA57]' : 'text-ink-muted/40'} />
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        const next = Math.min(it.total, it.progress + Math.max(1, Math.round(it.total * 0.1)));
                        void saveItems(items.map((x) => (x.id === it.id ? { ...x, progress: next, status: next >= it.total ? 'done' : 'reading' } : x)));
                      }}
                      className="clay-btn-secondary px-2.5 py-0.5 text-[10.5px] font-bold"
                    >
                      +10%
                    </button>
                    <select
                      value={it.status}
                      onChange={(e) => void saveItems(items.map((x) => (x.id === it.id ? { ...x, status: e.target.value as ReadingItem['status'] } : x)))}
                      className="clay-input h-6 px-1.5 text-[10.5px] font-bold"
                    >
                      <option value="want">Want</option>
                      <option value="reading">Reading</option>
                      <option value="done">Done</option>
                    </select>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Add Book or Media" maxWidth="max-w-md">
        <form onSubmit={handleAdd} className="space-y-3">
          <div>
            <label className="block text-[12px] font-bold text-ink-secondary mb-1">Title</label>
            <input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g., Designing Data-Intensive Applications" className="clay-input w-full h-10 px-3 text-[13px]" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[12px] font-bold text-ink-secondary mb-1">Author / Channel</label>
              <input value={form.author} onChange={(e) => setForm({ ...form, author: e.target.value })} placeholder="Optional" className="clay-input w-full h-10 px-3 text-[13px]" />
            </div>
            <div>
              <label className="block text-[12px] font-bold text-ink-secondary mb-1">Type</label>
              <select value={form.media_type} onChange={(e) => setForm({ ...form, media_type: e.target.value as ReadingItem['media_type'] })} className="clay-input w-full h-10 px-3 text-[13px]">
                <option value="book">Book</option>
                <option value="paper">Paper</option>
                <option value="course">Course</option>
                <option value="podcast">Podcast</option>
                <option value="video">Playlist / Video</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-[12px] font-bold text-ink-secondary mb-1">Total Pages / Episodes / Minutes</label>
            <input required type="number" min={1} value={form.total} onChange={(e) => setForm({ ...form, total: e.target.value })} className="clay-input w-full h-10 px-3 text-[13px] tabular-nums" />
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
