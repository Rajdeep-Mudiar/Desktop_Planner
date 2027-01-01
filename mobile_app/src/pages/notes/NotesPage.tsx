import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Bold,
  ChevronDown,
  ChevronUp,
  Code,
  Columns2,
  Eye,
  FileText,
  Folder,
  FolderPlus,
  Heading2,
  Italic,
  Link2,
  List,
  Maximize2,
  Minimize2,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  PenLine,
  Pin,
  Plus,
  Save,
  Search,
  ShieldCheck,
  ShieldOff,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { api, isTauri } from '@/services/api';
import { useAppStore } from '@/stores/appStore';
import type { NoteFolder, NoteItem } from '@/types';
import { ConfirmDialog, EmptyState, Modal, PageHeader, SegmentedControl, StatusPill } from '@/components/ui/Clay';
import { KnowledgeGraphView } from '@/components/KnowledgeGraphView';

type EditorView = 'edit' | 'split' | 'preview';
type QuickFilter = 'all' | 'pinned' | 'favorites' | 'folder';
type SortMode = 'updated' | 'title';

function formatRelativeTime(iso: string): string {
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return iso.slice(0, 10);
  const diffSec = Math.floor((Date.now() - ts) / 1000);
  if (diffSec < 60) return 'Just now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days}d ago`;
  return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

const SIDEBAR_STORAGE_KEY = 'lifeos_notes_sidebar_collapsed';

export default function NotesPage() {
  const { settings, toast } = useAppStore();
  const reducedMotion = settings.reduced_motion === 'true';
  const [folders, setFolders] = useState<NoteFolder[]>([]);
  const [allNotes, setAllNotes] = useState<NoteItem[]>([]);
  const [quickFilter, setQuickFilter] = useState<QuickFilter>('all');
  const [activeFolder, setActiveFolder] = useState<string>('');
  const [search, setSearch] = useState('');
  const [sortMode, setSortMode] = useState<SortMode>('updated');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editorView, setEditorView] = useState<EditorView>('edit');
  const [pageMode, setPageMode] = useState<'notes' | 'graph'>('notes');
  const [backlinksOpen, setBacklinksOpen] = useState(true);
  const [focusWriting, setFocusWriting] = useState(false);
  const [isDesktop, setIsDesktop] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 1024px)').matches : true,
  );
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SIDEBAR_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const editorRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const onChange = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    setIsDesktop(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    if (!isDesktop && editorView === 'split') {
      setEditorView('edit');
    }
  }, [isDesktop, editorView]);

  const toggleNotesSidebar = useCallback(() => {
    if (!isDesktop) {
      setMobileDrawerOpen((v) => !v);
      return;
    }
    setFocusWriting(false);
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_STORAGE_KEY, String(next));
      } catch {
        /* ignore storage errors */
      }
      return next;
    });
  }, [isDesktop]);

  const scrollToEditorOnMobile = useCallback(() => {
    if (!isDesktop) {
      window.setTimeout(() => {
        editorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
    }
  }, [isDesktop]);

  const [folderModal, setFolderModal] = useState(false);
  const [editingFolder, setEditingFolder] = useState<NoteFolder | null>(null);
  const [folderNameInput, setFolderNameInput] = useState('');
  const [deleteFolderTarget, setDeleteFolderTarget] = useState<NoteFolder | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<NoteItem | null>(null);

  // Keyboard shortcuts: Ctrl+B toggles Folders sidebar; Escape exits distraction-free Focus mode
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        toggleNotesSidebar();
      } else if (e.key === 'Escape' && focusWriting && !folderModal && !deleteFolderTarget && !deleteTarget) {
        setFocusWriting(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggleNotesSidebar, focusWriting, folderModal, deleteFolderTarget, deleteTarget]);

  const [form, setForm] = useState({
    folder_id: '',
    title: '',
    content: '',
    is_pinned: false,
    is_favorite: false,
    tags: '',
  });
  const [saveState, setSaveState] = useState<'saved' | 'dirty' | 'saving'>('saved');
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const lastSavedSnapshotRef = useRef<string>('');

  const snapshotOf = (f: typeof form) =>
    JSON.stringify({
      folder_id: f.folder_id,
      title: f.title,
      content: f.content,
      is_pinned: f.is_pinned,
      is_favorite: f.is_favorite,
      tags: f.tags,
    });

  const loadAll = useCallback(async () => {
    if (!isTauri()) return;
    try {
      const [rawFolders, n] = await Promise.all([
        api<NoteFolder[]>('list_note_folders'),
        api<NoteItem[]>('list_notes'),
      ]);
      // Defensive deduplication by case-insensitive folder name
      const byName = new Map<string, NoteFolder>();
      for (const item of rawFolders) {
        const key = item.name.trim().toLowerCase();
        const existing = byName.get(key);
        if (!existing) {
          byName.set(key, { ...item });
        } else {
          const combined = (existing.note_count ?? 0) + (item.note_count ?? 0);
          if ((item.note_count ?? 0) > (existing.note_count ?? 0)) {
            byName.set(key, { ...item, note_count: combined });
          } else {
            byName.set(key, { ...existing, note_count: combined });
          }
        }
      }
      setFolders(Array.from(byName.values()));
      setAllNotes(n);
    } catch (err) {
      toast(String(err), 'error');
    }
  }, [toast]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const pinnedCount = useMemo(() => allNotes.filter((n) => n.is_pinned).length, [allNotes]);
  const favoriteCount = useMemo(() => allNotes.filter((n) => n.is_favorite).length, [allNotes]);

  const visibleNotes = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = allNotes.filter((n) => {
      if (quickFilter === 'pinned' && !n.is_pinned) return false;
      if (quickFilter === 'favorites' && !n.is_favorite) return false;
      if (quickFilter === 'folder' && activeFolder && n.folder_id !== activeFolder) return false;
      if (q) {
        const hitTitle = n.title.toLowerCase().includes(q);
        const hitContent = n.content.toLowerCase().includes(q);
        const hitTags = (n.tags || []).some((t) => t.toLowerCase().includes(q));
        if (!hitTitle && !hitContent && !hitTags) return false;
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      if (a.is_pinned !== b.is_pinned) return a.is_pinned ? -1 : 1;
      if (sortMode === 'title') return a.title.localeCompare(b.title);
      return new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime();
    });
  }, [allNotes, quickFilter, activeFolder, search, sortMode]);

  const selectedNote = useMemo(
    () => allNotes.find((n) => n.id === selectedId) || null,
    [allNotes, selectedId],
  );

  const startNew = () => {
    const nextForm = {
      folder_id: quickFilter === 'folder' ? activeFolder : '',
      title: '',
      content: '',
      is_pinned: false,
      is_favorite: false,
      tags: '',
    };
    setSelectedId(null);
    setForm(nextForm);
    lastSavedSnapshotRef.current = snapshotOf(nextForm);
    setSaveState('saved');
    setLastSavedAt(null);
    setEditorView('edit');
    scrollToEditorOnMobile();
  };

  const selectNote = (n: NoteItem) => {
    const nextForm = {
      folder_id: n.folder_id || '',
      title: n.title,
      content: n.content,
      is_pinned: n.is_pinned,
      is_favorite: n.is_favorite,
      tags: (n.tags || []).join(', '),
    };
    setSelectedId(n.id);
    setForm(nextForm);
    lastSavedSnapshotRef.current = snapshotOf(nextForm);
    setSaveState('saved');
    setLastSavedAt(n.updated_at);
    scrollToEditorOnMobile();
  };

  const updateForm = (patch: Partial<typeof form>) => {
    setForm((prev) => {
      const next = { ...prev, ...patch };
      if (snapshotOf(next) !== lastSavedSnapshotRef.current) {
        setSaveState('dirty');
      }
      return next;
    });
  };

  const persistNote = useCallback(
    async (silent = false) => {
      if (!isTauri()) return;
      if (!form.title.trim()) {
        if (!silent) toast('Note title is required', 'error');
        return;
      }
      setSaveState('saving');
      try {
        const id = await api<string>('upsert_note', {
          id: selectedId,
          folderId: form.folder_id || null,
          title: form.title,
          content: form.content,
          isPinned: form.is_pinned,
          isFavorite: form.is_favorite,
          tags: form.tags.split(',').map((s) => s.trim()).filter(Boolean),
        });
        setSelectedId(id);
        lastSavedSnapshotRef.current = snapshotOf(form);
        setSaveState('saved');
        setLastSavedAt(new Date().toISOString());
        if (!silent) toast('Note saved locally!');
        await loadAll();
        window.dispatchEvent(new CustomEvent('lifeos-data-changed'));
      } catch (err) {
        setSaveState('dirty');
        if (!silent) toast(String(err), 'error');
      }
    },
    [form, selectedId, toast, loadAll],
  );

  // Debounced autosave for existing notes with a title
  useEffect(() => {
    if (!selectedId || saveState !== 'dirty' || !form.title.trim()) return;
    const t = window.setTimeout(() => {
      void persistNote(true);
    }, 1200);
    return () => window.clearTimeout(t);
  }, [selectedId, saveState, form, persistNote]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await persistNote(false);
  };

  const applyFormat = (before: string, after = '', placeholder = 'text') => {
    const el = textareaRef.current;
    if (!el) {
      updateForm({ content: `${form.content}${before}${placeholder}${after}` });
      return;
    }
    const start = el.selectionStart ?? form.content.length;
    const end = el.selectionEnd ?? form.content.length;
    const selected = form.content.slice(start, end) || placeholder;
    const nextContent = `${form.content.slice(0, start)}${before}${selected}${after}${form.content.slice(end)}`;
    updateForm({ content: nextContent });
    window.requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + before.length, start + before.length + selected.length);
    });
  };

  const openCreateFolder = () => {
    setEditingFolder(null);
    setFolderNameInput('');
    setFolderModal(true);
  };

  const openEditFolder = (f: NoteFolder) => {
    setEditingFolder(f);
    setFolderNameInput(f.name);
    setFolderModal(true);
  };

  const words = useMemo(() => countWords(form.content), [form.content]);

  const panelTransition = reducedMotion
    ? { duration: 0 }
    : { duration: 0.28, ease: [0.22, 1, 0.36, 1] as const };

  const renderLibraryBody = (collapsed: boolean, inMobileDrawer = false) => (
    <>
      <div className={`flex items-center ${collapsed && !inMobileDrawer ? 'justify-center w-full pb-1.5' : 'justify-between gap-2 pb-1.5 px-1'} border-b border-[rgba(60,48,92,0.08)]`}>
        {(!collapsed || inMobileDrawer) && (
          <span className="text-[11px] font-extrabold tracking-wider uppercase text-ink-muted whitespace-nowrap">
            Library
          </span>
        )}
        {inMobileDrawer && (
          <button
            type="button"
            onClick={() => setMobileDrawerOpen(false)}
            aria-label="Close library"
            className="w-8 h-8 rounded-full flex items-center justify-center text-ink-secondary hover:bg-lavender-tint hover:text-lavender-dark transition-colors shrink-0"
          >
            <X size={16} />
          </button>
        )}
      </div>

      {/* Quick Filters */}
      <div className={`space-y-0.5 py-1.5 border-b border-[rgba(60,48,92,0.08)] ${collapsed && !inMobileDrawer ? 'w-full flex flex-col items-center' : ''}`}>
        <button
          type="button"
          title={`All Notes (${allNotes.length})`}
          onClick={() => {
            setQuickFilter('all');
            setActiveFolder('');
            if (inMobileDrawer) setMobileDrawerOpen(false);
          }}
          className={`flex items-center rounded-[12px] text-[12.5px] font-bold transition-colors whitespace-nowrap ${
            collapsed && !inMobileDrawer ? 'justify-center w-9 h-9 p-0' : 'w-full justify-between gap-2 px-3 py-2 text-left'
          } ${quickFilter === 'all' ? 'bg-lavender-tint text-lavender-dark' : 'text-ink-secondary hover:bg-canvas-alt'}`}
        >
          <span className="inline-flex items-center gap-2 min-w-0">
            <FileText size={14} className="shrink-0" />
            {(!collapsed || inMobileDrawer) && <span className="truncate">All Notes</span>}
          </span>
          {(!collapsed || inMobileDrawer) && (
            <span className="text-[11px] font-extrabold px-2 py-0.5 rounded-full bg-white/75 text-ink-muted tabular-nums shrink-0">
              {allNotes.length}
            </span>
          )}
        </button>
        <button
          type="button"
          title={`Pinned (${pinnedCount})`}
          onClick={() => {
            setQuickFilter('pinned');
            setActiveFolder('');
            if (inMobileDrawer) setMobileDrawerOpen(false);
          }}
          className={`flex items-center rounded-[12px] text-[12.5px] font-bold transition-colors whitespace-nowrap ${
            collapsed && !inMobileDrawer ? 'justify-center w-9 h-9 p-0' : 'w-full justify-between gap-2 px-3 py-1.5 text-left'
          } ${quickFilter === 'pinned' ? 'bg-lavender-tint text-lavender-dark' : 'text-ink-secondary hover:bg-canvas-alt'}`}
        >
          <span className="inline-flex items-center gap-2 min-w-0">
            <Pin size={13} className="shrink-0" />
            {(!collapsed || inMobileDrawer) && <span className="truncate">Pinned</span>}
          </span>
          {(!collapsed || inMobileDrawer) && (
            <span className="text-[11px] font-extrabold px-2 py-0.5 rounded-full bg-white/75 text-ink-muted tabular-nums shrink-0">
              {pinnedCount}
            </span>
          )}
        </button>
        <button
          type="button"
          title={`Favorites (${favoriteCount})`}
          onClick={() => {
            setQuickFilter('favorites');
            setActiveFolder('');
            if (inMobileDrawer) setMobileDrawerOpen(false);
          }}
          className={`flex items-center rounded-[12px] text-[12.5px] font-bold transition-colors whitespace-nowrap ${
            collapsed && !inMobileDrawer ? 'justify-center w-9 h-9 p-0' : 'w-full justify-between gap-2 px-3 py-1.5 text-left'
          } ${quickFilter === 'favorites' ? 'bg-butter-tint text-butter-dark' : 'text-ink-secondary hover:bg-canvas-alt'}`}
        >
          <span className="inline-flex items-center gap-2 min-w-0">
            <Star size={13} className="shrink-0" />
            {(!collapsed || inMobileDrawer) && <span className="truncate">Favorites</span>}
          </span>
          {(!collapsed || inMobileDrawer) && (
            <span className="text-[11px] font-extrabold px-2 py-0.5 rounded-full bg-white/75 text-ink-muted tabular-nums shrink-0">
              {favoriteCount}
            </span>
          )}
        </button>
      </div>

      {(!collapsed || inMobileDrawer) && (
        <div className="px-2 pt-1.5 pb-0.5 text-[10.5px] font-extrabold tracking-wider uppercase text-ink-muted whitespace-nowrap">
          Folders
        </div>
      )}

      <div className={`flex-1 overflow-y-auto space-y-0.5 ${collapsed && !inMobileDrawer ? 'w-full flex flex-col items-center pt-1' : 'pr-0.5'}`}>
        {folders.map((f) => {
          const isSelected = quickFilter === 'folder' && activeFolder === f.id;
          const ragLabel = f.exclude_from_rag ? 'Excluded from AI RAG' : 'Indexed by AI RAG';
          if (collapsed && !inMobileDrawer) {
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => {
                  setQuickFilter('folder');
                  setActiveFolder(f.id);
                }}
                title={`${f.name} (${f.note_count ?? 0}) · ${ragLabel}`}
                aria-label={`${f.name} (${f.note_count ?? 0})`}
                className={`relative w-9 h-9 rounded-[12px] flex items-center justify-center transition-colors shrink-0 ${
                  isSelected ? 'bg-lavender-tint text-lavender-dark' : 'text-ink-secondary hover:bg-canvas-alt'
                }`}
              >
                <Folder size={15} />
                <span
                  className="absolute bottom-1 right-1 w-2 h-2 rounded-full ring-1 ring-white"
                  style={{ backgroundColor: f.exclude_from_rag ? '#E07A57' : '#3DA56D' }}
                />
              </button>
            );
          }

          return (
            <div key={f.id} className="group flex items-center gap-1 whitespace-nowrap">
              <button
                type="button"
                onClick={() => {
                  setQuickFilter('folder');
                  setActiveFolder(f.id);
                  if (inMobileDrawer) setMobileDrawerOpen(false);
                }}
                title={f.name}
                className={`flex-1 min-w-0 flex items-center justify-between gap-1.5 px-2.5 py-2 rounded-[12px] text-[12.5px] font-bold text-left transition-colors ${
                  isSelected ? 'bg-lavender-tint text-lavender-dark' : 'text-ink-secondary hover:bg-canvas-alt'
                }`}
              >
                <span className="inline-flex items-center gap-2 min-w-0">
                  <Folder size={13} className="shrink-0" />
                  <span className="truncate">{f.name}</span>
                </span>
                <span className="text-[10.5px] font-extrabold px-1.5 py-0.5 rounded-full bg-white/70 text-ink-muted tabular-nums shrink-0">
                  {f.note_count ?? 0}
                </span>
              </button>

              <div className={`${inMobileDrawer ? 'flex' : 'hidden group-hover:flex'} items-center shrink-0`}>
                <button
                  type="button"
                  onClick={() => openEditFolder(f)}
                  title={`Rename ${f.name}`}
                  aria-label={`Rename ${f.name}`}
                  className="w-6 h-6 rounded-full flex items-center justify-center text-ink-muted hover:text-lavender-dark hover:bg-lavender-tint/70"
                >
                  <Pencil size={11} />
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteFolderTarget(f)}
                  title={`Delete ${f.name}`}
                  aria-label={`Delete ${f.name}`}
                  className="w-6 h-6 rounded-full flex items-center justify-center text-ink-muted hover:text-[#A32D27] hover:bg-peach-tint/70"
                >
                  <Trash2 size={11} />
                </button>
              </div>

              <button
                type="button"
                onClick={async () => {
                  try {
                    await api('toggle_folder_rag_exclusion', { id: f.id, exclude: !f.exclude_from_rag });
                    toast(f.exclude_from_rag ? `${f.name} included in local AI RAG` : `${f.name} excluded from local AI RAG`);
                    await loadAll();
                  } catch (err) {
                    toast(String(err), 'error');
                  }
                }}
                title={f.exclude_from_rag ? 'Excluded from local AI RAG — click to index' : 'Indexed by local AI RAG — click to exclude'}
                aria-label={f.exclude_from_rag ? `Include ${f.name} in AI RAG` : `Exclude ${f.name} from AI RAG`}
                className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                  f.exclude_from_rag
                    ? 'bg-peach-tint text-peach-dark hover:opacity-90'
                    : 'text-mint-dark/80 hover:bg-mint-tint/70'
                }`}
              >
                {f.exclude_from_rag ? <ShieldOff size={12} /> : <ShieldCheck size={12} />}
              </button>
            </div>
          );
        })}
      </div>

      {(!collapsed || inMobileDrawer) && (
        <div className="pt-2.5 mt-1 border-t border-[rgba(60,48,92,0.08)] flex flex-wrap items-center gap-x-3 gap-y-1 px-1.5 text-[10.5px] font-semibold text-ink-muted whitespace-nowrap">
          <span className="inline-flex items-center gap-1">
            <ShieldCheck size={11} className="text-mint-dark" /> AI indexed
          </span>
          <span className="inline-flex items-center gap-1">
            <ShieldOff size={11} className="text-peach-dark" /> Excluded
          </span>
        </div>
      )}
    </>
  );

  return (
    <MotionConfig reducedMotion="user">
    <div className="space-y-4 sm:space-y-5 max-w-[1440px] mx-auto">
      <PageHeader
        title="Notes & Knowledge"
        subtitle="Markdown, folders, [[wikilinks]], backlinks & local AI RAG indexing controls"
        actions={
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto">
            <SegmentedControl
              value={pageMode}
              onChange={setPageMode}
              size="sm"
              options={[
                { id: 'notes', label: 'Notes' },
                { id: 'graph', label: 'Graph' },
              ]}
            />
            <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto">
            <motion.button
              type="button"
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.96 }}
              onClick={toggleNotesSidebar}
              title={isDesktop ? (sidebarCollapsed ? 'Expand folders sidebar (Ctrl+B)' : 'Minimize folders sidebar (Ctrl+B)') : 'Open folders library'}
              aria-label={isDesktop ? (sidebarCollapsed ? 'Expand folders sidebar' : 'Minimize folders sidebar') : 'Open folders library'}
              className="clay-btn-secondary inline-flex items-center justify-center gap-1.5 px-3 h-10 text-[12.5px] font-bold text-ink-secondary hover:text-lavender-dark whitespace-nowrap"
            >
              {!isDesktop || sidebarCollapsed ? <PanelLeftOpen size={15} /> : <PanelLeftClose size={15} />}
              <span>{!isDesktop ? 'Library' : sidebarCollapsed ? 'Folders' : 'Hide'}</span>
              <kbd className="hidden md:inline-block px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-canvas-alt text-ink-muted">
                Ctrl+B
              </kbd>
            </motion.button>
            <button onClick={openCreateFolder} className="clay-btn-secondary inline-flex items-center justify-center gap-1.5 px-3 h-10 text-[12.5px] font-bold whitespace-nowrap">
              <FolderPlus size={15} /> Folder
            </button>
            <button
              type="button"
              onClick={() => {
                if (allNotes.length === 0) {
                  toast('No notes to export yet', 'info');
                  return;
                }
                const mdBundle = allNotes
                  .map(
                    (n) =>
                      `---\ntitle: "${n.title.replace(/"/g, '\\"')}"\ntags: [${(n.tags || []).join(', ')}]\nupdated: ${n.updated_at}\n---\n\n${n.content || ''}`,
                  )
                  .join('\n\n\n---\n\n\n');
                const blob = new Blob([mdBundle], { type: 'text/markdown;charset=utf-8' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `LIFE-OS-Notes-Export.md`;
                a.click();
                URL.revokeObjectURL(url);
                toast(`Exported ${allNotes.length} notes as Markdown!`);
              }}
              className="clay-btn-secondary inline-flex items-center justify-center gap-1.5 px-3 h-10 text-[12.5px] font-bold whitespace-nowrap"
              title="Export notes as Obsidian-compatible Markdown"
            >
              Export .md
            </button>
            <button onClick={startNew} className="clay-btn-primary inline-flex items-center justify-center gap-1.5 px-3.5 h-10 text-[12.5px] font-bold whitespace-nowrap">
              <Plus size={15} /> New Note
            </button>
            </div>
          </div>
        }
      />

      {/* Mobile Slide-Over Library Drawer */}
      <AnimatePresence>
        {!isDesktop && mobileDrawerOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              onClick={() => setMobileDrawerOpen(false)}
              className="fixed inset-0 bg-[#2C214A]/35 backdrop-blur-[2px]"
            />
            <motion.aside
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={panelTransition}
              className="relative z-10 w-[82vw] max-w-[300px] h-full bg-white p-4 shadow-2xl flex flex-col gap-1 overflow-hidden"
            >
              {renderLibraryBody(false, true)}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {pageMode === 'graph' ? (
        <KnowledgeGraphView
          notes={allNotes}
          selectedId={selectedId}
          onSelectNote={(n) => {
            selectNote(n);
            setPageMode('notes');
          }}
        />
      ) : (
      <div className="flex flex-col lg:flex-row gap-3.5 sm:gap-4 min-h-[560px] items-stretch w-full">
        {/* Desktop Collapsible Folders & Filters Sidebar */}
        {isDesktop && (
          <motion.aside
            initial={false}
            animate={{
              width: focusWriting ? 0 : sidebarCollapsed ? 56 : 268,
              opacity: focusWriting ? 0 : 1,
              marginRight: focusWriting ? -16 : 0,
            }}
            transition={panelTransition}
            aria-hidden={focusWriting}
            className={`clay-card flex flex-col gap-1 max-h-[660px] shrink-0 overflow-hidden ${
              focusWriting ? 'pointer-events-none p-0' : sidebarCollapsed ? 'p-2 items-center' : 'p-3.5'
            }`}
          >
            {renderLibraryBody(sidebarCollapsed, false)}
          </motion.aside>
        )}

        {/* Notes List (full-width on mobile; hides cleanly in Focus mode on desktop) */}
        <motion.div
          initial={false}
          animate={
            isDesktop
              ? {
                  width: focusWriting ? 0 : 280,
                  opacity: focusWriting ? 0 : 1,
                  marginRight: focusWriting ? -16 : 0,
                }
              : { width: '100%', opacity: 1, marginRight: 0 }
          }
          transition={panelTransition}
          aria-hidden={isDesktop && focusWriting}
          className={`clay-card flex flex-col gap-2.5 max-h-[320px] lg:max-h-[660px] w-full shrink-0 overflow-hidden ${
            isDesktop && focusWriting ? 'pointer-events-none p-0' : 'p-3.5'
          }`}
        >
          <div className="flex items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search notes..."
                className="clay-input w-full pl-9 pr-3 py-2 text-[12.5px]"
              />
            </div>
            <select
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value as SortMode)}
              className="clay-input px-2.5 py-2 text-[11.5px] font-bold shrink-0"
              aria-label="Sort notes"
            >
              <option value="updated">Recent</option>
              <option value="title">Title A–Z</option>
            </select>
          </div>

          <div className="flex-1 overflow-y-auto space-y-2 pr-0.5">
            {visibleNotes.length === 0 ? (
              <EmptyState icon={FileText} color="sky" title="No notes here" description="Capture code snippets, study guides, or project docs with [[wikilinks]]." />
            ) : (
              visibleNotes.map((n) => (
                <button
                  key={n.id}
                  onClick={() => selectNote(n)}
                  className={`w-full text-left p-3 rounded-[14px] transition-colors space-y-1.5 ${
                    selectedId === n.id
                      ? 'bg-lavender-tint ring-2 ring-[#6B52D6]/45'
                      : 'bg-canvas-alt/65 hover:bg-lavender-tint/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-[13px] font-extrabold text-ink truncate">{n.title}</span>
                    <div className="flex items-center gap-1 shrink-0">
                      {n.is_pinned && <Pin size={11} className="text-[#6B52D6]" />}
                      {n.is_favorite && <Star size={11} className="text-[#D89614]" />}
                    </div>
                  </div>
                  <div className="text-[11.5px] text-ink-muted line-clamp-1">{n.content || 'Empty note'}</div>
                  <div className="flex flex-wrap items-center justify-between gap-1.5 pt-0.5">
                    <div className="flex flex-wrap items-center gap-1 min-w-0">
                      {(n.tags || []).slice(0, 2).map((tag) => (
                        <span
                          key={tag}
                          className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-white/80 text-lavender-dark truncate max-w-[90px]"
                        >
                          #{tag}
                        </span>
                      ))}
                      {(n.tags || []).length > 2 && (
                        <span className="text-[10px] font-bold text-ink-muted">+{n.tags.length - 2}</span>
                      )}
                    </div>
                    <span className="text-[10.5px] font-semibold text-ink-muted shrink-0">
                      {formatRelativeTime(n.updated_at)}
                    </span>
                  </div>
                </button>
              ))
            )}
          </div>
        </motion.div>

        {/* Editor (fluidly expands to fill freed width) */}
        <form ref={editorRef} onSubmit={handleSave} className="clay-card p-4 sm:p-5 w-full flex-1 min-w-0 flex flex-col gap-3 min-h-[480px] lg:min-h-[600px] scroll-mt-16">
          {/* Row 1: Edit | Preview (Split on desktop) + Save right-aligned */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex bg-canvas-alt p-0.5 rounded-full shrink-0">
                {(
                  [
                    { id: 'edit', label: 'Edit', icon: PenLine, desktopOnly: false },
                    { id: 'split', label: 'Split', icon: Columns2, desktopOnly: true },
                    { id: 'preview', label: 'Preview', icon: Eye, desktopOnly: false },
                  ] as const
                ).map((mode) => {
                  const Icon = mode.icon;
                  const active = editorView === mode.id;
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => setEditorView(mode.id)}
                      className={`px-3 py-1.5 rounded-full text-[12px] font-bold items-center gap-1 transition-colors whitespace-nowrap ${
                        mode.desktopOnly ? 'hidden sm:inline-flex' : 'inline-flex'
                      } ${active ? 'bg-white text-[#5B43C4] shadow-sm' : 'text-ink-muted hover:text-ink'}`}
                    >
                      <Icon size={13} /> {mode.label}
                    </button>
                  );
                })}
              </div>

              <button type="submit" className="clay-btn-primary inline-flex items-center gap-1.5 px-4 h-9 text-[12.5px] font-bold shrink-0 ml-auto whitespace-nowrap">
                <Save size={14} /> Save
              </button>
            </div>

            {/* Row 2: Pin, Fav, Fullscreen, Delete + Status */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => updateForm({ is_pinned: !form.is_pinned })}
                  title="Pin note"
                  aria-label="Pin note"
                  className={`w-8 h-8 rounded-full inline-flex items-center justify-center transition-colors ${
                    form.is_pinned ? 'bg-lavender-tint text-lavender-dark' : 'bg-canvas-alt text-ink-muted hover:text-ink'
                  }`}
                >
                  <Pin size={13} />
                </button>
                <button
                  type="button"
                  onClick={() => updateForm({ is_favorite: !form.is_favorite })}
                  title="Favorite note"
                  aria-label="Favorite note"
                  className={`w-8 h-8 rounded-full inline-flex items-center justify-center transition-colors ${
                    form.is_favorite ? 'bg-butter-tint text-butter-dark' : 'bg-canvas-alt text-ink-muted hover:text-ink'
                  }`}
                >
                  <Star size={13} />
                </button>
                <button
                  type="button"
                  onClick={() => setFocusWriting((v) => !v)}
                  title={focusWriting ? 'Exit Focus Mode (Esc)' : 'Distraction-free full-width writing'}
                  aria-label={focusWriting ? 'Exit Focus Mode' : 'Focus writing mode'}
                  className={`h-8 px-2.5 rounded-full text-[11.5px] font-bold inline-flex items-center gap-1 transition-colors ${
                    focusWriting ? 'bg-lavender-tint text-lavender-dark' : 'bg-canvas-alt text-ink-secondary hover:text-lavender-dark'
                  }`}
                >
                  {focusWriting ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
                  <span className="hidden sm:inline">{focusWriting ? 'Exit Focus' : 'Focus'}</span>
                </button>
                {selectedId && (
                  <button
                    type="button"
                    onClick={() => {
                      if (selectedNote) setDeleteTarget(selectedNote);
                    }}
                    className="w-8 h-8 rounded-full bg-canvas-alt hover:bg-[#FDE6E4] flex items-center justify-center text-[#A32D27] transition-colors"
                    aria-label="Delete note"
                    title="Delete note"
                  >
                    <Trash2 size={14} />
                  </button>
                )}
              </div>

              <span
                className={`text-[11px] font-bold whitespace-nowrap ${
                  saveState === 'dirty'
                    ? 'text-peach-dark'
                    : saveState === 'saving'
                      ? 'text-lavender-dark'
                      : 'text-mint-dark'
                }`}
              >
                {saveState === 'saving'
                  ? 'Saving…'
                  : saveState === 'dirty'
                    ? 'Unsaved'
                    : lastSavedAt
                      ? `Saved ${formatRelativeTime(lastSavedAt)}`
                      : 'Ready'}
              </span>
            </div>
          </div>

          <input
            required
            value={form.title}
            onChange={(e) => updateForm({ title: e.target.value })}
            placeholder="Note title..."
            className="clay-input w-full h-11 px-3.5 text-[15px] font-extrabold"
          />

          <div className="grid grid-cols-2 gap-2">
            <select
              value={form.folder_id}
              onChange={(e) => updateForm({ folder_id: e.target.value })}
              className="clay-input w-full h-10 px-2.5 text-[12.5px] min-w-0"
              aria-label="Folder"
            >
              <option value="">No folder</option>
              {folders.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
            <input
              value={form.tags}
              onChange={(e) => updateForm({ tags: e.target.value })}
              placeholder="Tags (comma separated)"
              className="clay-input w-full h-10 px-3 text-[12.5px] min-w-0"
              aria-label="Tags"
            />
          </div>

          {/* Markdown Toolbar */}
          {editorView !== 'preview' && (
            <div className="flex flex-wrap items-center gap-1 px-2 py-1.5 rounded-[12px] bg-canvas-alt/70">
              <button
                type="button"
                onClick={() => applyFormat('**', '**', 'bold')}
                title="Bold"
                className="p-1.5 rounded-[8px] text-ink-secondary hover:bg-white hover:text-ink transition-colors"
              >
                <Bold size={14} />
              </button>
              <button
                type="button"
                onClick={() => applyFormat('*', '*', 'italic')}
                title="Italic"
                className="p-1.5 rounded-[8px] text-ink-secondary hover:bg-white hover:text-ink transition-colors"
              >
                <Italic size={14} />
              </button>
              <button
                type="button"
                onClick={() => applyFormat('## ', '', 'Heading')}
                title="Heading"
                className="p-1.5 rounded-[8px] text-ink-secondary hover:bg-white hover:text-ink transition-colors"
              >
                <Heading2 size={14} />
              </button>
              <button
                type="button"
                onClick={() => applyFormat('- ', '', 'List item')}
                title="Bullet list"
                className="p-1.5 rounded-[8px] text-ink-secondary hover:bg-white hover:text-ink transition-colors"
              >
                <List size={14} />
              </button>
              <button
                type="button"
                onClick={() => applyFormat('`', '`', 'code')}
                title="Inline code"
                className="p-1.5 rounded-[8px] text-ink-secondary hover:bg-white hover:text-ink transition-colors"
              >
                <Code size={14} />
              </button>
              <div className="w-px h-4 bg-[rgba(60,48,92,0.12)] mx-1" />
              <button
                type="button"
                onClick={() => applyFormat('[[', ']]', 'Note Title')}
                title="Insert [[Wikilink]]"
                className="px-2 py-1 rounded-[8px] text-[11.5px] font-bold text-lavender-dark hover:bg-lavender-tint inline-flex items-center gap-1 transition-colors"
              >
                <Link2 size={13} /> Wikilink
              </button>
            </div>
          )}

          {/* Editor / Split / Preview Area */}
          <div className={`flex-1 min-h-[240px] sm:min-h-[300px] ${editorView === 'split' ? 'grid grid-cols-1 md:grid-cols-2 gap-3' : 'flex flex-col'}`}>
            {editorView !== 'preview' && (
              <textarea
                ref={textareaRef}
                value={form.content}
                onChange={(e) => updateForm({ content: e.target.value })}
                placeholder="Write Markdown here... Link other notes with [[Note Title]]"
                className="clay-input flex-1 p-3.5 sm:p-4 text-[13.5px] font-mono leading-relaxed resize-none min-h-[240px] sm:min-h-[300px]"
              />
            )}
            {editorView !== 'edit' && (
              <div className="flex-1 p-3.5 sm:p-4 rounded-[16px] bg-canvas-alt/50 lifeos-prose overflow-y-auto min-h-[240px] sm:min-h-[300px]">
                <ReactMarkdown remarkPlugins={[remarkGfm]}>{form.content || '*Empty note*'}</ReactMarkdown>
              </div>
            )}
          </div>

          {/* Footer: Word Count & Last Edited */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px] font-semibold text-ink-muted pt-1">
            <span>
              {words} {words === 1 ? 'word' : 'words'} · {form.content.length} chars
            </span>
            <span>
              {lastSavedAt ? `Last edited ${formatRelativeTime(lastSavedAt)}` : 'Not yet saved'}
            </span>
          </div>

          {/* Collapsible Backlinks & Linked Mentions */}
          {selectedNote && (
            <div className="pt-2 border-t border-[rgba(60,48,92,0.08)]">
              <button
                type="button"
                onClick={() => setBacklinksOpen((v) => !v)}
                className="w-full flex items-center justify-between gap-2 text-[12px] font-extrabold text-ink-secondary hover:text-ink py-1"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Link2 size={13} className="text-[#6B52D6]" />
                  Backlinks & Linked Mentions ({selectedNote.backlinks.length})
                </span>
                {backlinksOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              </button>
              {backlinksOpen && (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  {selectedNote.backlinks.length === 0 ? (
                    <span className="text-[11.5px] text-ink-muted">
                      No other notes link here yet. Reference this note using <code className="text-lavender-dark">[[{selectedNote.title}]]</code>.
                    </span>
                  ) : (
                    selectedNote.backlinks.map((bl) => (
                      <button
                        key={bl.id}
                        type="button"
                        onClick={() => {
                          const target = allNotes.find((x) => x.id === bl.id);
                          if (target) selectNote(target);
                        }}
                      >
                        <StatusPill color="sky">{bl.title}</StatusPill>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>
          )}
        </form>
      </div>
      )}

      {/* Create / Rename Folder Modal */}
      <Modal
        open={folderModal}
        onClose={() => {
          setFolderModal(false);
          setEditingFolder(null);
        }}
        title={editingFolder ? 'Rename Folder' : 'Create Folder'}
        maxWidth="max-w-sm"
      >
        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            const trimmed = folderNameInput.trim();
            if (!trimmed) return;
            try {
              if (editingFolder) {
                await api('update_note_folder', { id: editingFolder.id, name: trimmed });
                toast('Folder renamed');
              } else {
                await api('create_note_folder', { name: trimmed });
                toast('Folder created');
              }
              setFolderNameInput('');
              setEditingFolder(null);
              setFolderModal(false);
              await loadAll();
            } catch (err) {
              toast(String(err), 'error');
            }
          }}
        >
          <div className="space-y-1.5">
            <label htmlFor="folder-name-input" className="block text-[12px] font-bold text-ink-secondary">
              Folder Name
            </label>
            <input
              id="folder-name-input"
              autoFocus
              required
              value={folderNameInput}
              onChange={(e) => setFolderNameInput(e.target.value)}
              placeholder="e.g., System Design"
              className="clay-input w-full px-3.5 py-2 text-[14px]"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setFolderModal(false);
                setEditingFolder(null);
              }}
              className="clay-btn-secondary px-4 py-2 text-[13px] font-bold"
            >
              Cancel
            </button>
            <button type="submit" className="clay-btn-primary px-4 py-2 text-[13px] font-bold">
              {editingFolder ? 'Save' : 'Create'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={!!deleteFolderTarget}
        title="Delete Folder"
        message={`Delete folder "${deleteFolderTarget?.name}"? Notes inside will be kept and moved to "No folder".`}
        onCancel={() => setDeleteFolderTarget(null)}
        onConfirm={async () => {
          if (deleteFolderTarget) {
            try {
              await api('delete_note_folder', { id: deleteFolderTarget.id });
              if (activeFolder === deleteFolderTarget.id) {
                setActiveFolder('');
                setQuickFilter('all');
              }
              setDeleteFolderTarget(null);
              toast('Folder deleted (notes preserved)');
              await loadAll();
            } catch (err) {
              toast(String(err), 'error');
            }
          }
        }}
      />

      <ConfirmDialog
        open={!!deleteTarget}
        title="Delete Note"
        message={`Delete "${deleteTarget?.title}"?`}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (deleteTarget) {
            try {
              await api('delete_note', { id: deleteTarget.id });
              setDeleteTarget(null);
              startNew();
              toast('Note deleted');
              await loadAll();
            } catch (err) {
              toast(String(err), 'error');
            }
          }
        }}
      />
    </div>
    </MotionConfig>
  );
}
