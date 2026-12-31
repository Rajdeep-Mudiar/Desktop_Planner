import React, { useCallback, useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Bold,
  BookOpenText,
  Eye,
  Heading2,
  Italic,
  List,
  Lock,
  PenLine,
  Plus,
  Quote,
  Save,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { api, isTauri, todayStr } from '@/services/api';
import { useAppStore } from '@/stores/appStore';
import type { JournalEntry } from '@/types';
import { ConfirmDialog, PageHeader, StatusPill } from '@/components/ui/Clay';

const TEMPLATES: Record<string, string> = {
  morning: '## Morning Intention\n\n- Top 1 priority today:\n- Something I am looking forward to:\n- How I want to feel tonight:\n',
  evening: '## Evening Reflection\n\n- Three wins from today:\n- What drained my energy?\n- One small improvement for tomorrow:\n',
  gratitude: '## Gratitude\n\n1. \n2. \n3. \n',
  daily: '',
};

const MOOD_PRESETS = ['Calm', 'Good', 'Happy', 'Grateful', 'Focused', 'Tired', 'Stressed'];

export default function JournalPage() {
  const { toast } = useAppStore();
  const [entries, setEntries] = useState<JournalEntry[]>([]);
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [preview, setPreview] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<JournalEntry | null>(null);
  const [mobilePane, setMobilePane] = useState<'entries' | 'write'>('write');
  const editorRef = useRef<HTMLTextAreaElement>(null);
  const formRef = useRef<HTMLFormElement>(null);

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

  const focusEditor = () => {
    setMobilePane('write');
    window.setTimeout(() => {
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      editorRef.current?.focus();
    }, 60);
  };

  const startNew = (type = 'daily') => {
    setSelectedId(null);
    setForm({
      entry_date: todayStr(),
      entry_type: type,
      title: '',
      content: TEMPLATES[type] || '',
      mood: 'Good',
      emotion_tags: '',
      allow_ai: false,
    });
    setPreview(false);
    focusEditor();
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
    setPreview(false);
    setMobilePane('write');
    window.setTimeout(() => formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
  };

  const insertMarkdown = (prefix: string, suffix = '', placeholder = 'text') => {
    const el = editorRef.current;
    if (!el) return;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const selected = form.content.slice(start, end) || placeholder;
    const next = form.content.slice(0, start) + prefix + selected + suffix + form.content.slice(end);
    setForm((prev) => ({ ...prev, content: next }));
    window.setTimeout(() => {
      el.focus();
      el.setSelectionRange(start + prefix.length, start + prefix.length + selected.length);
    }, 20);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (selectedId) {
        await api('update_journal_entry', { id: selectedId, input: form });
        toast('Journal entry updated!');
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
    <div className="space-y-4 max-w-[1440px] mx-auto">
      <PageHeader
        title="Private Journal"
        subtitle="Capture reflections, gratitude, and daily highlights"
        actions={
          <div className="mobile-scroll-pills items-center w-full sm:w-auto">
            {(['morning', 'evening', 'gratitude'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => startNew(t)}
                className="clay-btn-secondary h-9 px-3.5 text-[12px] font-bold capitalize whitespace-nowrap"
              >
                + {t}
              </button>
            ))}
            <button
              type="button"
              onClick={() => startNew('daily')}
              className="clay-btn-primary h-9 inline-flex items-center gap-1.5 px-4 text-[12.5px] font-bold whitespace-nowrap"
            >
              <Plus size={15} /> New Entry
            </button>
          </div>
        }
      />

      {/* Mobile Entries | Write Switcher */}
      <div className="flex lg:hidden bg-canvas-alt p-1 rounded-full w-fit">
        <button
          type="button"
          onClick={() => setMobilePane('entries')}
          className={`px-4 py-1.5 rounded-full text-[12px] font-extrabold transition-all ${
            mobilePane === 'entries' ? 'bg-white text-[#5B43C4] shadow-sm' : 'text-ink-muted'
          }`}
        >
          Entries ({entries.length})
        </button>
        <button
          type="button"
          onClick={() => setMobilePane('write')}
          className={`px-4 py-1.5 rounded-full text-[12px] font-extrabold transition-all ${
            mobilePane === 'write' ? 'bg-white text-[#5B43C4] shadow-sm' : 'text-ink-muted'
          }`}
        >
          Write
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 lg:min-h-[540px]">
        {/* Entry list */}
        <div className={`${mobilePane === 'entries' ? 'flex' : 'hidden lg:flex'} clay-card p-4 flex-col gap-3`}>
          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search entries..."
              className="clay-input w-full h-10 pl-9 pr-3 text-[13px]"
            />
          </div>
          <div className="flex-1 overflow-y-auto space-y-2 max-h-[520px]">
            {entries.length === 0 ? (
              <div className="rounded-[16px] bg-blush-tint/45 p-3.5 flex items-center gap-3">
                <div className="w-9 h-9 rounded-[12px] bg-blush-tint text-blush-dark flex items-center justify-center shrink-0">
                  <BookOpenText size={17} />
                </div>
                <div className="min-w-0">
                  <div className="text-[13px] font-extrabold text-ink">Your private journal</div>
                  <div className="text-[11.5px] text-ink-secondary">No entries yet — tap Write to begin.</div>
                </div>
              </div>
            ) : (
              entries.map((en) => (
                <button
                  key={en.id}
                  onClick={() => selectEntry(en)}
                  className={`w-full text-left p-3 rounded-[14px] transition-colors ${
                    selectedId === en.id ? 'bg-lavender-tint ring-2 ring-[#6B52D6]/50' : 'bg-canvas-alt/65 hover:bg-lavender-tint/60'
                  }`}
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
        <form
          ref={formRef}
          onSubmit={handleSave}
          className={`${mobilePane === 'write' ? 'flex' : 'hidden lg:flex'} clay-card p-4 sm:p-5 lg:col-span-2 flex-col gap-3`}
        >
          {/* Compact Top Status & Save Row */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <StatusPill color="mint" className="text-[10.5px] px-2">
                <Lock size={11} /> Local Encrypted
              </StatusPill>
              <button
                type="button"
                onClick={() => setForm({ ...form, allow_ai: !form.allow_ai })}
                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10.5px] font-bold whitespace-nowrap transition-colors ${
                  form.allow_ai ? 'bg-lavender-tint text-lavender-dark' : 'bg-canvas-alt text-ink-muted'
                }`}
                title="Allow or block AI from reading this entry"
              >
                {form.allow_ai ? <ShieldCheck size={12} /> : <ShieldAlert size={12} />}
                {form.allow_ai ? 'AI Allowed' : 'AI Private'}
              </button>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setPreview((v) => !v)}
                className="clay-btn-secondary h-8 px-2.5 text-[11.5px] font-bold inline-flex items-center gap-1"
              >
                {preview ? <PenLine size={12} /> : <Eye size={12} />} {preview ? 'Edit' : 'Preview'}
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
                  <Trash2 size={14} />
                </button>
              )}
              <button
                type="submit"
                className="clay-btn-primary h-8 inline-flex items-center gap-1 px-3.5 text-[12px] font-bold"
              >
                <Save size={13} /> Save
              </button>
            </div>
          </div>

          <input
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            placeholder="Entry title..."
            className="clay-input h-10 px-3.5 text-[14px] font-bold w-full"
          />

          {/* 2-col Date + Entry Type */}
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-bold text-ink-muted mb-1">Date</label>
              <input
                type="date"
                value={form.entry_date}
                onChange={(e) => setForm({ ...form, entry_date: e.target.value })}
                className="clay-input w-full h-10 px-3 text-[12.5px]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-ink-muted mb-1">Entry Type</label>
              <select
                value={form.entry_type}
                onChange={(e) => setForm({ ...form, entry_type: e.target.value })}
                className="clay-input w-full h-10 px-3 text-[12.5px]"
              >
                <option value="daily">Daily Entry</option>
                <option value="morning">Morning Reflection</option>
                <option value="evening">Evening Reflection</option>
                <option value="gratitude">Gratitude</option>
                <option value="reflection">Weekly Reflection</option>
              </select>
            </div>
          </div>

          {/* 2-col Mood dropdown + Tags */}
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-bold text-ink-muted mb-1">Mood</label>
              <select
                value={MOOD_PRESETS.includes(form.mood) ? form.mood : 'Good'}
                onChange={(e) => setForm({ ...form, mood: e.target.value })}
                className="clay-input w-full h-10 px-3 text-[12.5px]"
              >
                {MOOD_PRESETS.map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-ink-muted mb-1">Tags</label>
              <input
                value={form.emotion_tags}
                onChange={(e) => setForm({ ...form, emotion_tags: e.target.value })}
                placeholder="calm, focus..."
                className="clay-input w-full h-10 px-3 text-[12.5px]"
              />
            </div>
          </div>

          {/* Lightweight Markdown Mini-Toolbar */}
          {!preview && (
            <div className="flex items-center gap-1 pt-0.5 border-t border-[rgba(60,48,92,0.06)]">
              <button type="button" onClick={() => insertMarkdown('**', '**', 'bold')} className="w-8 h-8 rounded-lg hover:bg-lavender-tint flex items-center justify-center text-ink-secondary" aria-label="Bold" title="Bold"><Bold size={14} /></button>
              <button type="button" onClick={() => insertMarkdown('*', '*', 'italic')} className="w-8 h-8 rounded-lg hover:bg-lavender-tint flex items-center justify-center text-ink-secondary" aria-label="Italic" title="Italic"><Italic size={14} /></button>
              <button type="button" onClick={() => insertMarkdown('## ', '', 'Heading')} className="w-8 h-8 rounded-lg hover:bg-lavender-tint flex items-center justify-center text-ink-secondary" aria-label="Heading" title="Heading"><Heading2 size={14} /></button>
              <button type="button" onClick={() => insertMarkdown('- ', '', 'Item')} className="w-8 h-8 rounded-lg hover:bg-lavender-tint flex items-center justify-center text-ink-secondary" aria-label="Bullet list" title="Bullet list"><List size={14} /></button>
              <button type="button" onClick={() => insertMarkdown('> ', '', 'Quote')} className="w-8 h-8 rounded-lg hover:bg-lavender-tint flex items-center justify-center text-ink-secondary" aria-label="Quote" title="Quote"><Quote size={14} /></button>
            </div>
          )}

          {preview ? (
            <div className="flex-1 p-4 rounded-[16px] bg-canvas-alt/50 lifeos-prose overflow-y-auto min-h-[260px]">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>{form.content || '*Nothing written yet.*'}</ReactMarkdown>
            </div>
          ) : (
            <textarea
              ref={editorRef}
              required
              value={form.content}
              onChange={(e) => setForm({ ...form, content: e.target.value })}
              placeholder="Write your reflection in Markdown..."
              className="clay-input flex-1 p-3.5 text-[14px] leading-relaxed resize-none min-h-[260px]"
            />
          )}
        </form>
      </div>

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
