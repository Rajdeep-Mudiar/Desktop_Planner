import React, { useCallback, useEffect, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Folder,
  FolderPlus,
  Plus,
  Search,
  Pin,
  Star,
  Trash2,
  Save,
  Eye,
  PenLine,
  Link2,
  ShieldOff,
  FileText,
} from 'lucide-react';
import { api, isTauri } from '@/services/api';
import { useAppStore } from '@/stores/appStore';
import type { NoteFolder, NoteItem } from '@/types';
import { ConfirmDialog, EmptyState, Modal, PageHeader, StatusPill } from '@/components/ui/Clay';

export default function NotesPage() {
  const { toast } = useAppStore();
  const [folders, setFolders] = useState<NoteFolder[]>([]);
  const [notes, setNotes] = useState<NoteItem[]>([]);
  const [activeFolder, setActiveFolder] = useState<string>('');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [preview, setPreview] = useState(false);
  const [folderModal, setFolderModal] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<NoteItem | null>(null);

  const [form, setForm] = useState({
    folder_id: '',
    title: '',
    content: '',
    is_pinned: false,
    is_favorite: false,
    tags: '',
  });

  const loadAll = useCallback(async () => {
    if (!isTauri()) return;
    try {
      const [f, n] = await Promise.all([
        api<NoteFolder[]>('list_note_folders'),
        api<NoteItem[]>('list_notes', { folderId: activeFolder || undefined, search: search || undefined }),
      ]);
      setFolders(f);
      setNotes(n);
    } catch (err) {
      toast(String(err), 'error');
    }
  }, [activeFolder, search, toast]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const selectedNote = notes.find((n) => n.id === selectedId) || null;

  const startNew = () => {
    setSelectedId(null);
    setForm({ folder_id: activeFolder, title: '', content: '', is_pinned: false, is_favorite: false, tags: '' });
    setPreview(false);
  };

  const selectNote = (n: NoteItem) => {
    setSelectedId(n.id);
    setForm({
      folder_id: n.folder_id || '',
      title: n.title,
      content: n.content,
      is_pinned: n.is_pinned,
      is_favorite: n.is_favorite,
      tags: (n.tags || []).join(', '),
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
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
      toast('Note saved locally!');
      await loadAll();
      window.dispatchEvent(new CustomEvent('lifeos-data-changed'));
    } catch (err) {
      toast(String(err), 'error');
    }
  };

  return (
    <div className="space-y-5 max-w-[1440px] mx-auto">
      <PageHeader
        title="Notes & Knowledge"
        subtitle="Markdown, folders, [[wikilinks]], backlinks & local AI RAG indexing controls"
        actions={
          <>
            <button onClick={() => setFolderModal(true)} className="clay-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-[12.5px] font-bold">
              <FolderPlus size={15} /> Folder
            </button>
            <button onClick={startNew} className="clay-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-bold">
              <Plus size={16} /> New Note
            </button>
          </>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 min-h-[560px]">
        {/* Folders Sidebar */}
        <div className="clay-card p-3.5 lg:col-span-2 flex flex-col gap-1 overflow-y-auto max-h-[600px]">
          <button
            onClick={() => setActiveFolder('')}
            className={`flex items-center gap-2 px-3 py-2 rounded-[12px] text-[12.5px] font-bold text-left ${activeFolder === '' ? 'bg-lavender-tint text-lavender-dark' : 'text-ink-secondary hover:bg-canvas-alt'}`}
          >
            <FileText size={14} /> All Notes
          </button>
          {folders.map((f) => (
            <div key={f.id} className="flex items-center gap-1">
              <button
                onClick={() => setActiveFolder(f.id)}
                className={`flex-1 flex items-center gap-2 px-2.5 py-1.5 rounded-[12px] text-[12px] font-bold text-left truncate ${activeFolder === f.id ? 'bg-lavender-tint text-lavender-dark' : 'text-ink-secondary hover:bg-canvas-alt'}`}
              >
                <Folder size={13} className="shrink-0" />
                <span className="truncate">{f.name}</span>
              </button>
              <button
                onClick={async () => {
                  await api('toggle_folder_rag_exclusion', { id: f.id, exclude: !f.exclude_from_rag });
                  toast(f.exclude_from_rag ? `${f.name} enabled for local RAG` : `${f.name} excluded from local RAG`);
                  await loadAll();
                }}
                title={f.exclude_from_rag ? 'Excluded from AI RAG (click to include)' : 'Indexed by AI RAG (click to exclude)'}
                className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 ${f.exclude_from_rag ? 'bg-peach-tint text-peach-dark' : 'text-ink-muted/60 hover:bg-canvas-alt'}`}
              >
                <ShieldOff size={11} />
              </button>
            </div>
          ))}
        </div>

        {/* Notes List */}
        <div className="clay-card p-3.5 lg:col-span-3 flex flex-col gap-3 max-h-[600px]">
          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search notes..." className="clay-input w-full pl-9 pr-3 py-2 text-[12.5px]" />
          </div>
          <div className="flex-1 overflow-y-auto space-y-2">
            {notes.length === 0 ? (
              <EmptyState icon={FileText} color="sky" title="No notes here" description="Capture code snippets, study guides, or project docs with [[wikilinks]]." />
            ) : (
              notes.map((n) => (
                <button
                  key={n.id}
                  onClick={() => selectNote(n)}
                  className={`w-full text-left p-3 rounded-[14px] transition-colors ${selectedId === n.id ? 'bg-lavender-tint ring-2 ring-[#6B52D6]/50' : 'bg-canvas-alt/65 hover:bg-lavender-tint/50'}`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-[13px] font-extrabold text-ink truncate">{n.title}</span>
                    <div className="flex items-center gap-1 shrink-0">
                      {n.is_pinned && <Pin size={11} className="text-[#6B52D6]" />}
                      {n.is_favorite && <Star size={11} className="text-[#D89614]" />}
                    </div>
                  </div>
                  <div className="text-[11.5px] text-ink-muted line-clamp-1 mt-0.5">{n.content || 'Empty note'}</div>
                </button>
              ))
            )}
          </div>
        </div>

        {/* Editor */}
        <form onSubmit={handleSave} className="clay-card p-5 lg:col-span-7 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setForm({ ...form, is_pinned: !form.is_pinned })}
                className={`px-2.5 py-1 rounded-full text-[11.5px] font-bold inline-flex items-center gap-1 ${form.is_pinned ? 'bg-lavender-tint text-lavender-dark' : 'bg-canvas-alt text-ink-muted'}`}
              >
                <Pin size={12} /> Pin
              </button>
              <button
                type="button"
                onClick={() => setForm({ ...form, is_favorite: !form.is_favorite })}
                className={`px-2.5 py-1 rounded-full text-[11.5px] font-bold inline-flex items-center gap-1 ${form.is_favorite ? 'bg-butter-tint text-butter-dark' : 'bg-canvas-alt text-ink-muted'}`}
              >
                <Star size={12} /> Fav
              </button>
            </div>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setPreview((v) => !v)} className="clay-btn-secondary px-3 py-1.5 text-[12px] font-bold inline-flex items-center gap-1">
                {preview ? <PenLine size={13} /> : <Eye size={13} />} {preview ? 'Edit' : 'Preview'}
              </button>
              {selectedId && (
                <button
                  type="button"
                  onClick={() => { if (selectedNote) setDeleteTarget(selectedNote); }}
                  className="w-8 h-8 rounded-full hover:bg-[#FDE6E4] flex items-center justify-center text-[#A32D27]"
                  aria-label="Delete note"
                >
                  <Trash2 size={15} />
                </button>
              )}
              <button type="submit" className="clay-btn-primary inline-flex items-center gap-1.5 px-4 py-1.5 text-[13px] font-bold">
                <Save size={14} /> Save
              </button>
            </div>
          </div>

          <input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Note title..." className="clay-input px-3.5 py-2.5 text-[15px] font-extrabold" />
          <div className="grid grid-cols-2 gap-3">
            <select value={form.folder_id} onChange={(e) => setForm({ ...form, folder_id: e.target.value })} className="clay-input px-3 py-1.5 text-[12.5px]">
              <option value="">No folder</option>
              {folders.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
            </select>
            <input value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} placeholder="Tags (comma separated)" className="clay-input px-3 py-1.5 text-[12.5px]" />
          </div>

          {preview ? (
            <div className="flex-1 p-4 rounded-[16px] bg-canvas-alt/50 lifeos-prose overflow-y-auto min-h-[300px]">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>{form.content || '*Empty note*'}</ReactMarkdown>
            </div>
          ) : (
            <textarea
              value={form.content}
              onChange={(e) => setForm({ ...form, content: e.target.value })}
              placeholder="Write Markdown here... Link other notes with [[Note Title]]"
              className="clay-input flex-1 p-4 text-[13.5px] font-mono leading-relaxed resize-none min-h-[300px]"
            />
          )}

          {selectedNote && selectedNote.backlinks.length > 0 && (
            <div className="pt-2 border-t border-[rgba(60,48,92,0.08)] flex flex-wrap items-center gap-2">
              <span className="text-[11.5px] font-bold text-ink-muted inline-flex items-center gap-1"><Link2 size={12} /> Backlinks:</span>
              {selectedNote.backlinks.map((bl) => (
                <button
                  key={bl.id}
                  type="button"
                  onClick={() => {
                    const target = notes.find((x) => x.id === bl.id);
                    if (target) selectNote(target);
                  }}
                >
                  <StatusPill color="sky">{bl.title}</StatusPill>
                </button>
              ))}
            </div>
          )}
        </form>
      </div>

      <Modal open={folderModal} onClose={() => setFolderModal(false)} title="Create Folder" maxWidth="max-w-sm">
        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!newFolderName.trim()) return;
            await api('create_note_folder', { name: newFolderName.trim() });
            setNewFolderName('');
            setFolderModal(false);
            toast('Folder created');
            await loadAll();
          }}
        >
          <input autoFocus required value={newFolderName} onChange={(e) => setNewFolderName(e.target.value)} placeholder="e.g., System Design" className="clay-input w-full px-3.5 py-2 text-[14px]" />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setFolderModal(false)} className="clay-btn-secondary px-4 py-2 text-[13px] font-bold">Cancel</button>
            <button type="submit" className="clay-btn-primary px-4 py-2 text-[13px] font-bold">Create</button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={!!deleteTarget}
        title="Delete Note"
        message={`Delete "${deleteTarget?.title}"?`}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (deleteTarget) {
            await api('delete_note', { id: deleteTarget.id });
            setDeleteTarget(null);
            startNew();
            toast('Note deleted');
            await loadAll();
          }
        }}
      />
    </div>
  );
}
