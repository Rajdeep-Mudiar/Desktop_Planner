import React, { useCallback, useEffect, useState } from 'react';
import { FolderKanban, Plus, Trash2, CheckCircle2, Circle } from 'lucide-react';
import { api, isTauri } from '@/services/api';
import { useAppStore } from '@/stores/appStore';
import type { PastelColor, ProjectItem } from '@/types';
import { ColorPicker, ConfirmDialog, EmptyState, Modal, PageHeader, PastelBar, StatusPill } from '@/components/ui/Clay';

export default function ProjectsPage() {
  const { toast } = useAppStore();
  const [projects, setProjects] = useState<ProjectItem[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ProjectItem | null>(null);
  const [taskInput, setTaskInput] = useState<Record<string, string>>({});
  const [form, setForm] = useState({ name: '', description: '', category: 'Coding', status: 'active', end_date: '', color: 'lavender' as PastelColor });

  const loadProjects = useCallback(async () => {
    if (!isTauri()) return;
    try {
      setProjects(await api<ProjectItem[]>('list_projects'));
    } catch (err) {
      toast(String(err), 'error');
    }
  }, [toast]);

  useEffect(() => { void loadProjects(); }, [loadProjects]);

  return (
    <div className="space-y-5 max-w-[1440px] mx-auto">
      <PageHeader
        title="Projects"
        subtitle="Manage builds, coursework, and milestones with auto-tracked task progress"
        actions={<button onClick={() => setModalOpen(true)} className="clay-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-bold"><Plus size={16} /> New Project</button>}
      />

      {projects.length === 0 ? (
        <div className="clay-card p-6">
          <EmptyState icon={FolderKanban} color="peach" title="No active projects" description="Track coding projects, research, or creative launches from idea to done." action={<button onClick={() => setModalOpen(true)} className="clay-btn-primary px-5 py-2 text-[13px] font-bold">Create Project</button>} />
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {projects.map((p) => (
            <div key={p.id} className="clay-card p-5 space-y-3.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-[16px] font-extrabold text-ink">{p.name}</h3>
                    <StatusPill color={p.color || 'lavender'}>{p.category}</StatusPill>
                    <StatusPill color={p.status === 'completed' ? 'mint' : 'butter'}>{p.status}</StatusPill>
                  </div>
                  {p.description && <p className="text-[12.5px] text-ink-secondary mt-1">{p.description}</p>}
                </div>
                <button onClick={() => setDeleteTarget(p)} className="text-ink-muted hover:text-[#A32D27]" aria-label="Delete project"><Trash2 size={15} /></button>
              </div>

              <div className="flex items-center gap-3">
                <div className="flex-1"><PastelBar value={p.progress} color={p.color || 'lavender'} /></div>
                <span className="text-[12.5px] font-extrabold tabular-nums">{p.progress}%</span>
              </div>

              <div className="space-y-1.5">
                {p.tasks.map((t) => (
                  <button
                    key={t.id}
                    onClick={async () => {
                      await api('set_project_task_status', { id: t.id, status: t.status === 'done' ? 'todo' : 'done' });
                      await loadProjects();
                    }}
                    className="w-full flex items-center gap-2 p-2 rounded-[10px] bg-canvas-alt/60 hover:bg-lavender-tint/50 text-left text-[13px]"
                  >
                    {t.status === 'done' ? <CheckCircle2 size={16} className="text-[#3DA56D] shrink-0" /> : <Circle size={16} className="text-ink-muted shrink-0" />}
                    <span className={t.status === 'done' ? 'line-through text-ink-muted font-semibold' : 'font-bold text-ink'}>{t.title}</span>
                  </button>
                ))}
              </div>

              <form
                className="flex gap-2"
                onSubmit={async (e) => {
                  e.preventDefault();
                  const txt = (taskInput[p.id] || '').trim();
                  if (!txt) return;
                  await api('add_project_task', { projectId: p.id, title: txt });
                  setTaskInput((prev) => ({ ...prev, [p.id]: '' }));
                  await loadProjects();
                }}
              >
                <input value={taskInput[p.id] || ''} onChange={(e) => setTaskInput((prev) => ({ ...prev, [p.id]: e.target.value }))} placeholder="Add project task..." className="clay-input flex-1 px-3 py-1.5 text-[12.5px]" />
                <button type="submit" className="clay-btn-secondary px-3 py-1.5 text-[12px] font-bold">Add</button>
              </form>
            </div>
          ))}
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Create Project">
        <form className="space-y-3.5" onSubmit={async (e) => { e.preventDefault(); await api('create_project', { input: { ...form, end_date: form.end_date || null } }); setModalOpen(false); setForm({ name: '', description: '', category: 'Coding', status: 'active', end_date: '', color: 'lavender' }); toast('Project created!'); await loadProjects(); }}>
          <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Project name" className="clay-input w-full px-3.5 py-2.5 text-[14px]" />
          <textarea rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Description" className="clay-input w-full px-3.5 py-2 text-[13px]" />
          <div className="grid grid-cols-2 gap-3">
            <input value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} placeholder="Category" className="clay-input px-3 py-2 text-[13px]" />
            <input type="date" value={form.end_date} onChange={(e) => setForm({ ...form, end_date: e.target.value })} className="clay-input px-3 py-2 text-[13px]" />
          </div>
          <ColorPicker value={form.color} onChange={(color) => setForm({ ...form, color })} />
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setModalOpen(false)} className="clay-btn-secondary px-4 py-2 text-[13px] font-bold">Cancel</button><button type="submit" className="clay-btn-primary px-5 py-2 text-[13px] font-bold">Create</button></div>
        </form>
      </Modal>

      <ConfirmDialog
        open={!!deleteTarget}
        title="Delete Project"
        message={`Delete "${deleteTarget?.name}"?`}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (deleteTarget) {
            await api('delete_project', { id: deleteTarget.id });
            setDeleteTarget(null);
            toast('Project deleted');
            await loadProjects();
          }
        }}
      />
    </div>
  );
}
