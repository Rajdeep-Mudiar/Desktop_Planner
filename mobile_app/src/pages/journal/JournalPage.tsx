import React, { useCallback, useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Bold,
  BookOpenText,
  CheckSquare,
  Eye,
  Heading2,
  Image as ImageIcon,
  Italic,
  Link2,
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
  X,
} from 'lucide-react';
import { api, isTauri, todayStr } from '@/services/api';
import { useAppStore } from '@/stores/appStore';
import type { JournalEntry } from '@/types';
import { ConfirmDialog, PageHeader, SegmentedControl, StatusPill, formatDisplayDate } from '@/components/ui/Clay';
import { DecisionJournalPanel } from '@/components/DecisionJournalPanel';

const TEMPLATES: Record<string, string> = {
  morning: '## Morning Intention\n\n- Top 1 priority today:\n- Something I am looking forward to:\n- How I want to feel tonight:\n',
  evening: '## Evening Reflection\n\n- Three wins from today:\n- What drained my energy?\n- One small improvement for tomorrow:\n',
  gratitude: '## Gratitude\n\n1. \n2. \n3. \n',
  daily: '',
};

const MOOD_PRESETS: Array<{ label: string; emoji: string }> = [
  { label: 'Calm', emoji: '😌' },
  { label: 'Good', emoji: '🙂' },
  { label: 'Happy', emoji: '😄' },
  { label: 'Grateful', emoji: '🙏' },
  { label: 'Focused', emoji: '🎯' },
  { label: 'Tired', emoji: '😴' },
  { label: 'Stressed', emoji: '😫' },
];

function parseEmotionTags(raw: string): string[] {
  return Array.from(
    new Set(
      raw
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  );
}

function countWords(text: string): number {
  const t = text.trim();
  return t ? t.split(/\s+/).length : 0;
}

export default function JournalPage() {
  const { toast } = useAppStore();
  const [entries, setEntries] = useState<JournalEntry[]>([]);
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [preview, setPreview] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<JournalEntry | null>(null);
  const [mobilePane, setMobilePane] = useState<'entries' | 'write'>('write');
  const [tagDraft, setTagDraft] = useState('');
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

  const tagList = parseEmotionTags(form.emotion_tags);
  const wordCount = countWords(form.content);

  const addJournalTag = () => {
    const clean = tagDraft.trim();
    if (!clean) return;
    if (!tagList.some((t) => t.toLowerCase() === clean.toLowerCase())) {
      setForm((prev) => ({ ...prev, emotion_tags: [...tagList, clean].join(', ') }));
    }
    setTagDraft('');
  };

  const removeJournalTag = (tag: string) => {
    setForm((prev) => ({
      ...prev,
      emotion_tags: tagList.filter((t) => t !== tag).join(', '),
    }));
  };

  return (
    <div className="space-y-4 max-w-[1440px] mx-auto">
      <PageHeader
        title="Private Journal"
        subtitle="Capture reflections, gratitude, and daily highlights"
        actions={
          <div className="flex flex-nowrap overflow-x-auto no-scrollbar items-center gap-2 w-full sm:w-auto pr-4 sm:pr-0 pb-0.5">
            {(['morning', 'evening', 'gratitude'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => startNew(t)}
                className="clay-btn-secondary h-9 px-3 text-[12px] font-bold capitalize whitespace-nowrap shrink-0"
              >
                + {t}
              </button>
            ))}
            <button
              type="button"
              onClick={() => startNew('daily')}
              className="clay-btn-primary h-9 inline-flex items-center gap-1 px-3.5 text-[12px] font-bold whitespace-nowrap shrink-0"
            >
              <Plus size={14} /> New Entry
            </button>
          </div>
        }
      />

      {/* Mobile Entries | Write Switcher */}
      <div className="lg:hidden">
        <SegmentedControl
          value={mobilePane}
          onChange={setMobilePane}
          options={[
            { id: 'entries', label: 'Entries', count: entries.length },
            { id: 'write', label: 'Write' },
          ]}
        />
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
                  <div className="text-[11px] font-semibold text-ink-muted mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span>{formatDisplayDate(en.entry_date)}</span>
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
          {/* Non-overlapping Status & Actions Header */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-1 border-b border-[rgba(60,48,92,0.06)]">
            <div className="flex flex-wrap items-center gap-1.5">
              <StatusPill color="mint" className="text-[11px] px-2.5">
                <Lock size={11} /> Local Encrypted
              </StatusPill>
              <button
                type="button"
                onClick={() => setForm({ ...form, allow_ai: !form.allow_ai })}
                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold whitespace-nowrap transition-colors ${
                  form.allow_ai ? 'bg-lavender-tint text-lavender-dark' : 'bg-canvas-alt text-ink-muted'
                }`}
                title="Allow or block AI from reading this entry"
              >
                {form.allow_ai ? <ShieldCheck size={12} /> : <ShieldAlert size={12} />}
                {form.allow_ai ? 'AI Allowed' : 'AI Private'}
              </button>
            </div>
            <div className="flex items-center justify-end gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setPreview((v) => !v)}
                className="clay-btn-secondary h-8 px-3 text-[11.5px] font-bold inline-flex items-center gap-1 whitespace-nowrap"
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
                  className="w-8 h-8 rounded-full hover:bg-[#FDE6E4] flex items-center justify-center text-[#A32D27] shrink-0"
                  aria-label="Delete entry"
                >
                  <Trash2 size={14} />
                </button>
              )}
              <button
                type="submit"
                className="clay-btn-primary h-8 inline-flex items-center gap-1 px-4 text-[12px] font-bold whitespace-nowrap"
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

          {/* 2-col Mood dropdown with emoji + Tags */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-bold text-ink-muted mb-1">Mood</label>
              <select
                value={MOOD_PRESETS.some((m) => m.label === form.mood) ? form.mood : 'Good'}
                onChange={(e) => setForm({ ...form, mood: e.target.value })}
                className="clay-input w-full h-10 px-3 text-[12.5px]"
              >
                {MOOD_PRESETS.map((m) => (
                  <option key={m.label} value={m.label}>{m.emoji} {m.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-ink-muted mb-1">Tags</label>
              <div className="clay-input min-h-[40px] px-2 py-1.5 flex flex-wrap items-center gap-1.5">
                {tagList.map((tag) => (
                  <span
                    key={tag}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-lavender-tint text-lavender-dark text-[11px] font-bold"
                  >
                    {tag}
                    <button
                      type="button"
                      onClick={() => removeJournalTag(tag)}
                      aria-label={`Remove ${tag}`}
                      className="hover:opacity-70"
                    >
                      <X size={10} />
                    </button>
                  </span>
                ))}
                <input
                  value={tagDraft}
                  onChange={(e) => setTagDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ',') {
                      e.preventDefault();
                      addJournalTag();
                    }
                  }}
                  placeholder={tagList.length === 0 ? 'Add tag...' : ''}
                  className="flex-1 min-w-[72px] bg-transparent outline-none text-[12px] px-1"
                />
                <button
                  type="button"
                  onClick={addJournalTag}
                  aria-label="Add tag"
                  className="w-6 h-6 rounded-full bg-white text-lavender-dark flex items-center justify-center shadow-sm hover:bg-lavender-tint shrink-0"
                >
                  <Plus size={12} />
                </button>
              </div>
            </div>
          </div>

          {/* Markdown Toolbar */}
          {!preview && (
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              {[
                { icon: Bold, label: 'Bold', action: () => insertMarkdown('**', '**', 'bold') },
                { icon: Italic, label: 'Italic', action: () => insertMarkdown('*', '*', 'italic') },
                { icon: Heading2, label: 'Heading', action: () => insertMarkdown('## ', '', 'Heading') },
                { icon: List, label: 'Bullet list', action: () => insertMarkdown('- ', '', 'Item') },
                { icon: Quote, label: 'Quote', action: () => insertMarkdown('> ', '', 'Quote') },
                { icon: Link2, label: 'Link', action: () => insertMarkdown('[', '](https://)', 'link text') },
                { icon: ImageIcon, label: 'Image', action: () => insertMarkdown('![', '](image-path)', 'caption') },
                { icon: CheckSquare, label: 'Checkbox', action: () => insertMarkdown('- [ ] ', '', 'Task') },
              ].map((btn) => {
                const Icon = btn.icon;
                return (
                  <button
                    key={btn.label}
                    type="button"
                    onClick={btn.action}
                    className="bg-gray-50 border border-gray-200 rounded-lg p-2 text-ink-secondary hover:bg-lavender-tint hover:text-lavender-dark hover:border-purple-300 transition-colors"
                    aria-label={btn.label}
                    title={btn.label}
                  >
                    <Icon size={14} />
                  </button>
                );
              })}
            </div>
          )}

          {preview ? (
            <div className="flex-1 p-4 rounded-[16px] bg-canvas-alt/50 lifeos-prose overflow-y-auto min-h-[260px]">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>{form.content || '*Nothing written yet.*'}</ReactMarkdown>
            </div>
          ) : (
            <div className="clay-input flex-1 flex flex-col overflow-hidden min-h-[260px]">
              <textarea
                ref={editorRef}
                required
                value={form.content}
                onChange={(e) => setForm({ ...form, content: e.target.value })}
                placeholder="Write your reflection in Markdown..."
                className="flex-1 w-full p-3.5 text-[14px] leading-relaxed bg-transparent outline-none resize-none min-h-[224px]"
              />
              <div className="px-3.5 py-1.5 border-t border-[rgba(60,48,92,0.08)] flex items-center justify-between text-[11px] font-semibold text-ink-muted bg-white/40">
                <span>Markdown supported</span>
                <span className="tabular-nums">{wordCount} {wordCount === 1 ? 'word' : 'words'}</span>
              </div>
            </div>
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
