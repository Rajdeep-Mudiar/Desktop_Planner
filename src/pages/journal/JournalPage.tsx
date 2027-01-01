import React, { useCallback, useEffect, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Plus, Search, Lock, Trash2, Save, Eye, PenLine, ShieldAlert, ShieldCheck, BookOpenText } from 'lucide-react';
import { api, isTauri, todayStr } from '@/services/api';
import { useAppStore } from '@/stores/appStore';
import type { JournalEntry } from '@/types';
import { ConfirmDialog, EmptyState, PageHeader, StatusPill } from '@/components/ui/Clay';
import { DecisionJournalPanel } from '@/components/DecisionJournalPanel';

const TEMPLATES: Record<string, string> = {
  morning: '## Morning Intention\n\n- Top 1 priority today:\n- Something I am looking forward to:\n- How I want to feel tonight:\n',
  evening: '## Evening Reflection\n\n- Three wins from today:\n- What drained my energy?\n- One small improvement for tomorrow:\n',
  gratitude: '## Gratitude\n\n1. \n2. \n3. \n',
  daily: '',
};

export default function JournalPage() {
  const { toast } = useAppStore();
  const [entries, setEntries] = useState<JournalEntry[]>([]);
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [preview, setPreview] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<JournalEntry | null>(null);

  const [form, setForm] = useState({
    entry_date: todayStr(),
    entry_type: 'daily',
    title: '',
    content: '',
    mood: 'Good',
    emotion_tags: '',
    allow_ai: false,
  });

  const loadEntries = useCallback(async () => {
    if (!isTauri()) return;
    try {
      const list = await api<JournalEntry[]>('list_journal_entries', { search: search || undefined });
      setEntries(list);
    } catch (err) {
      toast(String(err), 'error');
    }
  }, [search, toast]);

  useEffect(() => {
    void loadEntries();
  }, [loadEntries]);

  const startNew = (type = 'daily') => {
    setSelectedId(null);
    setForm({ entry_date: todayStr(), entry_type: type, title: '', content: TEMPLATES[type] || '', mood: 'Good', emotion_tags: '', allow_ai: false });
    setPreview(false);
  };

  const selectEntry = (en: JournalEntry) => {
    setSelectedId(en.id);
    setForm({
      entry_date: en.entry_date,
      entry_type: en.entry_type,
      title: en.title,
      content: en.content,
      mood: en.mood,
      emotion_tags: en.emotion_tags,
      allow_ai: en.allow_ai,
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (selectedId) {
        await api('update_journal_entry', { id: selectedId, input: form });
        toast('Journal entry updated (encrypted at rest)');
      } else {
        const nid = await api<string>('create_journal_entry', { input: form });
        setSelectedId(nid);
        toast('Journal entry saved!');
      }
      await loadEntries();
      window.dispatchEvent(new CustomEvent('lifeos-data-changed'));
    } catch (err) {
      toast(String(err), 'error');
    }
  };

  return (
    <div className="space-y-5 max-w-[1440px] mx-auto">
      <PageHeader
        title="Private Journal"
        subtitle="Capture reflections, gratitude, and daily highlights"
        actions={
          <div className="flex flex-wrap gap-2">
            {(['morning', 'evening', 'gratitude'] as const).map((t) => (
              <button key={t} onClick={() => startNew(t)} className="clay-btn-secondary px-3 py-1.5 text-[12px] font-bold capitalize">
                + {t}
              </button>
            ))}
            <button onClick={() => startNew('daily')} className="clay-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-bold">
              <Plus size={16} /> New Entry
            </button>
          </div>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 min-h-[540px]">
        {/* Entry list */}
        <div className="clay-card p-4 flex flex-col gap-3">
          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search entries..." className="clay-input w-full pl-9 pr-3 py-2 text-[13px]" />
          </div>
          <div className="flex-1 overflow-y-auto space-y-2 max-h-[520px]">
            {entries.length === 0 ? (
              <EmptyState icon={BookOpenText} color="blush" title="Your private journal" description="Start writing your thoughts and daily reflections here." />
            ) : (
              entries.map((en) => (
                <button
                  key={en.id}
                  onClick={() => selectEntry(en)}
                  className={`w-full text-left p-3 rounded-[14px] transition-colors ${selectedId === en.id ? 'bg-lavender-tint ring-2 ring-[#6B52D6]/50' : 'bg-canvas-alt/65 hover:bg-lavender-tint/60'}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13px] font-extrabold text-ink truncate">{en.title || en.entry_date}</span>
                    {en.is_encrypted && <Lock size={12} className="text-[#1F6B43] shrink-0" />}
                  </div>
                  <div className="text-[11px] font-semibold text-ink-muted mt-0.5 flex items-center gap-2">
                    <span>{en.entry_date}</span>
                    <span className="capitalize">· {en.entry_type}</span>
                    {en.mood && <span>· {en.mood}</span>}
                  </div>
                </button>
              ))
            )}
          </div>
        </div>

        {/* Editor */}
        <form onSubmit={handleSave} className="clay-card p-5 lg:col-span-2 flex flex-col gap-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <StatusPill color="mint"><Lock size={12} /> Local Encrypted</StatusPill>
              <button
                type="button"
                onClick={() => setForm({ ...form, allow_ai: !form.allow_ai })}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11.5px] font-bold transition-colors ${form.allow_ai ? 'bg-lavender-tint text-lavender-dark' : 'bg-canvas-alt text-ink-muted'}`}
                title="Allow or block local AI from reading this entry"
              >
                {form.allow_ai ? <ShieldCheck size={13} /> : <ShieldAlert size={13} />}
                {form.allow_ai ? 'AI Allowed' : 'AI Private'}
              </button>
            </div>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setPreview((v) => !v)} className="clay-btn-secondary px-3 py-1.5 text-[12px] font-bold inline-flex items-center gap-1">
                {preview ? <PenLine size={13} /> : <Eye size={13} />} {preview ? 'Edit' : 'Preview'}
              </button>
              {selectedId && (
                <button
                  type="button"
                  onClick={() => {
                    const found = entries.find((e) => e.id === selectedId);
                    if (found) setDeleteTarget(found);
                  }}
                  className="w-8 h-8 rounded-full hover:bg-[#FDE6E4] flex items-center justify-center text-[#A32D27]"
                  aria-label="Delete entry"
                >
                  <Trash2 size={15} />
                </button>
              )}
              <button type="submit" className="clay-btn-primary inline-flex items-center gap-1.5 px-4 py-1.5 text-[13px] font-bold">
                <Save size={14} /> Save
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Entry title..." className="clay-input sm:col-span-2 px-3.5 py-2 text-[14px] font-bold" />
            <input type="date" value={form.entry_date} onChange={(e) => setForm({ ...form, entry_date: e.target.value })} className="clay-input px-3 py-2 text-[13px]" />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <select value={form.entry_type} onChange={(e) => setForm({ ...form, entry_type: e.target.value })} className="clay-input px-3 py-2 text-[13px]">
              <option value="daily">Daily Entry</option>
              <option value="morning">Morning Reflection</option>
              <option value="evening">Evening Reflection</option>
              <option value="gratitude">Gratitude</option>
              <option value="reflection">Weekly Reflection</option>
            </select>
            <input value={form.mood} onChange={(e) => setForm({ ...form, mood: e.target.value })} placeholder="Mood (e.g., Calm)" className="clay-input px-3 py-2 text-[13px]" />
            <input value={form.emotion_tags} onChange={(e) => setForm({ ...form, emotion_tags: e.target.value })} placeholder="Tags (comma separated)" className="clay-input px-3 py-2 text-[13px]" />
          </div>

          {preview ? (
            <div className="flex-1 p-4 rounded-[16px] bg-canvas-alt/50 lifeos-prose overflow-y-auto min-h-[300px]">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>{form.content || '*Nothing written yet.*'}</ReactMarkdown>
            </div>
          ) : (
            <textarea
              required
              value={form.content}
              onChange={(e) => setForm({ ...form, content: e.target.value })}
              placeholder="Write your reflection in Markdown..."
              className="clay-input flex-1 p-4 text-[14px] leading-relaxed resize-none min-h-[300px]"
            />
          )}
        </form>
      </div>

      <DecisionJournalPanel />

      <ConfirmDialog
        open={!!deleteTarget}
        title="Delete Journal Entry"
        message="Permanently remove this journal entry from your local database?"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (deleteTarget) {
            await api('delete_journal_entry', { id: deleteTarget.id });
            setDeleteTarget(null);
            startNew('daily');
            toast('Entry deleted');
            await loadEntries();
          }
        }}
      />
    </div>
  );
}
