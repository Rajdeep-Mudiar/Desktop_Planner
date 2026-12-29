import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  CheckCircle2,
  Circle,
  FolderKanban,
  Pencil,
  Plus,
  Rocket,
  Target,
  Trash2,
  X,
} from 'lucide-react';
import { api, isTauri } from '@/services/api';
import { useAppStore } from '@/stores/appStore';
import type { PastelColor, ProjectItem } from '@/types';
import {
  ColorPicker,
  ConfirmDialog,
  EmptyState,
  Modal,
  PageHeader,
  PastelBar,
  SquircleIcon,
  StatusPill,
} from '@/components/ui/Clay';

type ProjectStatus = 'active' | 'on_hold' | 'completed';

const STATUS_OPTIONS: Array<{ value: ProjectStatus; label: string; color: PastelColor }> = [
  { value: 'active', label: 'Active', color: 'sky' },
  { value: 'on_hold', label: 'On Hold', color: 'butter' },
  { value: 'completed', label: 'Completed', color: 'mint' },
];

const STATUS_CYCLE: Record<string, ProjectStatus> = {
  active: 'on_hold',
  on_hold: 'completed',
  completed: 'active',
};

function getStatusMeta(status: string) {
  return STATUS_OPTIONS.find((s) => s.value === status) ?? { value: 'active' as ProjectStatus, label: status || 'Active', color: 'sky' as PastelColor };
}

function todayStr(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatDueDate(dateStr: string): string {
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return dateStr;
  const [y, m, d] = parts;
  const dt = new Date(y, m - 1, d);
  const currentYear = new Date().getFullYear();
  return dt.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    ...(y !== currentYear ? { year: 'numeric' } : {}),
  });
}

const DEFAULT_FORM = {
  name: '',
  description: '',
  category: 'Coding',
  status: 'active' as ProjectStatus,
  end_date: '',
  color: 'lavender' as PastelColor,
};

export default function ProjectsPage() {
  const { toast } = useAppStore();
  const [projects, setProjects] = useState<ProjectItem[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<ProjectItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ProjectItem | null>(null);
  const [taskInput, setTaskInput] = useState<Record<string, string>>({});
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [editingTaskTitle, setEditingTaskTitle] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | ProjectStatus>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [form, setForm] = useState(DEFAULT_FORM);

  const loadProjects = useCallback(async () => {
    if (!isTauri()) return;
    try {
      setProjects(await api<ProjectItem[]>('list_projects'));
    } catch (err) {
      toast(String(err), 'error');
    }
  }, [toast]);

  useEffect(() => {
    void loadProjects();
  }, [loadProjects]);

  const today = todayStr();

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const p of projects) {
      if (p.category?.trim()) set.add(p.category.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [projects]);

  const statusCounts = useMemo(() => {
    const counts = { all: projects.length, active: 0, on_hold: 0, completed: 0 };
    for (const p of projects) {
      if (p.status === 'active') counts.active += 1;
      else if (p.status === 'on_hold') counts.on_hold += 1;
      else if (p.status === 'completed') counts.completed += 1;
    }
    return counts;
  }, [projects]);

  const summaryStats = useMemo(() => {
    let totalTasks = 0;
    let doneTasks = 0;
    for (const p of projects) {
      totalTasks += p.tasks.length;
      doneTasks += p.tasks.filter((t) => t.status === 'done').length;
    }
    const overallPct = totalTasks > 0 ? Math.round((doneTasks * 100) / totalTasks) : 0;
    return {
      activeCount: statusCounts.active,
      completedCount: statusCounts.completed,
      totalTasks,
      doneTasks,
      overallPct,
    };
  }, [projects, statusCounts]);

  const filteredProjects = useMemo(() => {
    return projects.filter((p) => {
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (categoryFilter !== 'all' && (p.category || '').trim() !== categoryFilter) return false;
      return true;
    });
  }, [projects, statusFilter, categoryFilter]);

  const openCreateModal = () => {
    setEditingProject(null);
    setForm(DEFAULT_FORM);
    setModalOpen(true);
  };

  const openEditModal = (p: ProjectItem) => {
    setEditingProject(p);
    setForm({
      name: p.name,
      description: p.description || '',
      category: p.category || 'Personal',
      status: (['active', 'on_hold', 'completed'].includes(p.status) ? p.status : 'active') as ProjectStatus,
      end_date: p.end_date || '',
      color: p.color || 'lavender',
    });
    setModalOpen(true);
  };

  const handleSaveProject = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = form.name.trim();
    if (!trimmedName) {
      toast('Project name is required', 'error');
      return;
    }
    try {
      if (editingProject) {
        await api('update_project', {
          id: editingProject.id,
          input: {
            name: trimmedName,
            description: form.description.trim(),
            category: form.category.trim() || 'Personal',
            status: form.status,
            start_date: editingProject.start_date ?? null,
            end_date: form.end_date || null,
            progress: editingProject.progress,
            goal_id: editingProject.goal_id ?? null,
            color: form.color,
            notes: editingProject.notes || '',
          },
        });
        toast('Project updated');
      } else {
        await api('create_project', {
          input: {
            name: trimmedName,
            description: form.description.trim(),
            category: form.category.trim() || 'Personal',
            status: form.status,
            end_date: form.end_date || null,
            color: form.color,
          },
        });
        toast('Project created!');
      }
      setModalOpen(false);
      setEditingProject(null);
      setForm(DEFAULT_FORM);
      await loadProjects();
    } catch (err) {
      toast(String(err), 'error');
    }
  };

  const handleCycleStatus = async (p: ProjectItem) => {
    const nextStatus = STATUS_CYCLE[p.status] ?? 'active';
    try {
      await api('update_project', {
        id: p.id,
        input: {
          name: p.name,
          description: p.description || '',
          category: p.category || 'Personal',
          status: nextStatus,
          start_date: p.start_date ?? null,
          end_date: p.end_date ?? null,
          progress: p.progress,
          goal_id: p.goal_id ?? null,
          color: p.color || 'lavender',
          notes: p.notes || '',
        },
      });
      toast(`Status set to ${getStatusMeta(nextStatus).label}`);
      await loadProjects();
    } catch (err) {
      toast(String(err), 'error');
    }
  };

  const handleStartEditTask = (taskId: string, currentTitle: string) => {
    setEditingTaskId(taskId);
    setEditingTaskTitle(currentTitle);
  };

  const handleCancelEditTask = () => {
    setEditingTaskId(null);
    setEditingTaskTitle('');
  };

  const handleSaveTaskEdit = async (taskId: string) => {
    const trimmed = editingTaskTitle.trim();
    if (!trimmed) {
      toast('Task title cannot be empty', 'error');
      return;
    }
    try {
      await api('update_project_task', { id: taskId, title: trimmed });
      setEditingTaskId(null);
      setEditingTaskTitle('');
      await loadProjects();
    } catch (err) {
      toast(String(err), 'error');
    }
  };

  const handleDeleteTask = async (taskId: string) => {
    try {
      await api('delete_project_task', { id: taskId });
      if (editingTaskId === taskId) handleCancelEditTask();
      toast('Task removed');
      await loadProjects();
    } catch (err) {
      toast(String(err), 'error');
    }
  };

  const hasFilters = statusFilter !== 'all' || categoryFilter !== 'all';

  return (
    <div className="space-y-5 max-w-[1440px] mx-auto">
      <PageHeader
        title="Projects"
        subtitle="Manage builds, coursework, and milestones with auto-tracked task progress"
        actions={
          <button
            onClick={openCreateModal}
            className="clay-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-bold"
          >
            <Plus size={16} /> New Project
          </button>
        }
      />

      {projects.length > 0 && (
        <>
          {/* Summary Stat Row */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div
              className="clay-tinted p-4 flex items-center gap-3.5"
              style={{ background: 'linear-gradient(160deg,#E8F2FE,#FFFFFF)' }}
            >
              <SquircleIcon icon={Rocket} color="sky" size="md" />
              <div>
                <div className="text-[11.5px] font-bold text-ink-secondary">Active Projects</div>
                <div className="text-[22px] font-extrabold text-ink tabular-nums leading-tight">
                  {summaryStats.activeCount}
                </div>
              </div>
            </div>
            <div
              className="clay-tinted p-4 flex items-center gap-3.5"
              style={{ background: 'linear-gradient(160deg,#E6F6EC,#FFFFFF)' }}
            >
              <SquircleIcon icon={CheckCircle2} color="mint" size="md" />
              <div>
                <div className="text-[11.5px] font-bold text-ink-secondary">Completed Projects</div>
                <div className="text-[22px] font-extrabold text-mint-dark tabular-nums leading-tight">
                  {summaryStats.completedCount}
                </div>
              </div>
            </div>
            <div
              className="clay-tinted p-4 flex items-center gap-3.5"
              style={{ background: 'linear-gradient(160deg,#EFEAFD,#FFFFFF)' }}
            >
              <SquircleIcon icon={Target} color="lavender" size="md" />
              <div>
                <div className="text-[11.5px] font-bold text-ink-secondary">Overall Task Progress</div>
                <div className="flex items-baseline gap-2 leading-tight">
                  <span className="text-[22px] font-extrabold text-ink tabular-nums">
                    {summaryStats.overallPct}%
                  </span>
                  <span className="text-[11.5px] font-bold text-ink-muted tabular-nums">
                    {summaryStats.doneTasks} / {summaryStats.totalTasks} tasks
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Filter Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Filter projects by status">
              {(
                [
                  { value: 'all', label: 'All', count: statusCounts.all },
                  { value: 'active', label: 'Active', count: statusCounts.active },
                  { value: 'on_hold', label: 'On Hold', count: statusCounts.on_hold },
                  { value: 'completed', label: 'Completed', count: statusCounts.completed },
                ] as const
              ).map((opt) => {
                const active = statusFilter === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setStatusFilter(opt.value)}
                    className={`px-3 py-1.5 rounded-full text-[12.5px] font-bold transition-all inline-flex items-center gap-1.5 ${
                      active ? 'clay-btn-primary' : 'clay-btn-secondary text-ink-secondary'
                    }`}
                  >
                    <span>{opt.label}</span>
                    <span
                      className={`text-[11px] px-1.5 py-0.2 rounded-full tabular-nums ${
                        active ? 'bg-white/25 text-white' : 'bg-canvas-alt text-ink-muted'
                      }`}
                    >
                      {opt.count}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2">
              {categories.length > 0 && (
                <select
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  className="clay-input px-3.5 py-1.5 text-[12.5px] font-bold"
                  aria-label="Filter by category"
                >
                  <option value="all">All Categories</option>
                  {categories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              )}
              {hasFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setStatusFilter('all');
                    setCategoryFilter('all');
                  }}
                  className="text-[12px] font-bold text-ink-muted hover:text-lavender-dark px-2 py-1"
                >
                  Clear
                </button>
              )}
            </div>
          </div>
        </>
      )}

      {projects.length === 0 ? (
        <div className="clay-card p-6">
          <EmptyState
            icon={FolderKanban}
            color="peach"
            title="No active projects"
            description="Track coding projects, research, or creative launches from idea to done."
            action={
              <button onClick={openCreateModal} className="clay-btn-primary px-5 py-2 text-[13px] font-bold">
                Create Project
              </button>
            }
          />
        </div>
      ) : filteredProjects.length === 0 ? (
        <div className="clay-card p-6">
          <EmptyState
            icon={FolderKanban}
            color="lavender"
            title="No matching projects"
            description="Try adjusting your status or category filters to see more projects."
            action={
              <button
                onClick={() => {
                  setStatusFilter('all');
                  setCategoryFilter('all');
                }}
                className="clay-btn-secondary px-4 py-2 text-[13px] font-bold"
              >
                Clear Filters
              </button>
            }
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filteredProjects.map((p) => {
            const totalTasks = p.tasks.length;
            const doneTasks = p.tasks.filter((t) => t.status === 'done').length;
            const statusMeta = getStatusMeta(p.status);
            const nextStatusMeta = getStatusMeta(STATUS_CYCLE[p.status] ?? 'active');
            const isOverdue = Boolean(p.end_date && p.status !== 'completed' && p.end_date < today);
            const dueDateColor: PastelColor = p.status === 'completed' ? 'mint' : isOverdue ? 'peach' : 'sky';
            const accentColor: PastelColor = p.color || 'lavender';

            return (
              <div key={p.id} className="clay-card p-5 space-y-3.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-[16px] font-extrabold text-ink break-words">{p.name}</h3>
                      <StatusPill color={accentColor}>{p.category || 'Personal'}</StatusPill>
                      <button
                        type="button"
                        onClick={() => void handleCycleStatus(p)}
                        title={`Click to change status to ${nextStatusMeta.label}`}
                        aria-label={`Status ${statusMeta.label}. Click to change to ${nextStatusMeta.label}`}
                        className="rounded-full transition-transform hover:scale-105 active:scale-95 focus:outline-none focus:ring-2 focus:ring-offset-1 focus:ring-[#6B52D6]"
                      >
                        <StatusPill color={statusMeta.color} className="cursor-pointer">
                          {statusMeta.label}
                        </StatusPill>
                      </button>
                      {p.end_date && (
                        <StatusPill color={dueDateColor}>
                          <Calendar size={11} />
                          <span>{isOverdue ? `Overdue · ${formatDueDate(p.end_date)}` : `Due ${formatDueDate(p.end_date)}`}</span>
                        </StatusPill>
                      )}
                    </div>
                    {p.description && <p className="text-[12.5px] text-ink-secondary mt-1.5 leading-relaxed">{p.description}</p>}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditModal(p)}
                      className="p-1.5 rounded-[9px] text-ink-muted hover:text-lavender-dark hover:bg-lavender-tint/60 transition-colors"
                      aria-label={`Edit ${p.name}`}
                      title="Edit project"
                    >
                      <Pencil size={15} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(p)}
                      className="p-1.5 rounded-[9px] text-ink-muted hover:text-[#A32D27] hover:bg-peach-tint/60 transition-colors"
                      aria-label={`Delete ${p.name}`}
                      title="Delete project"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <div className="flex-1">
                    <PastelBar value={p.progress} color={accentColor} />
                  </div>
                  <span className="text-[12px] font-extrabold text-ink tabular-nums whitespace-nowrap">
                    <span className="font-bold text-ink-secondary">
                      {doneTasks} / {totalTasks} {totalTasks === 1 ? 'task' : 'tasks'}
                    </span>
                    <span className="text-ink-muted mx-1.5">·</span>
                    {p.progress}%
                  </span>
                </div>

                <div className="space-y-1.5">
                  {p.tasks.map((t) => {
                    const isDone = t.status === 'done';
                    const isEditing = editingTaskId === t.id;

                    if (isEditing) {
                      return (
                        <div
                          key={t.id}
                          className="flex items-center gap-1.5 p-1.5 rounded-[10px] bg-lavender-tint/40"
                        >
                          <input
                            autoFocus
                            value={editingTaskTitle}
                            onChange={(e) => setEditingTaskTitle(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                void handleSaveTaskEdit(t.id);
                              } else if (e.key === 'Escape') {
                                handleCancelEditTask();
                              }
                            }}
                            className="clay-input flex-1 px-2.5 py-1 text-[12.5px]"
                            aria-label="Edit task title"
                          />
                          <button
                            type="button"
                            onClick={() => void handleSaveTaskEdit(t.id)}
                            className="p-1.5 rounded-[8px] text-mint-dark hover:bg-mint-tint transition-colors"
                            aria-label="Save task"
                            title="Save"
                          >
                            <Check size={14} strokeWidth={2.5} />
                          </button>
                          <button
                            type="button"
                            onClick={handleCancelEditTask}
                            className="p-1.5 rounded-[8px] text-ink-muted hover:bg-canvas-alt transition-colors"
                            aria-label="Cancel edit"
                            title="Cancel"
                          >
                            <X size={14} />
                          </button>
                        </div>
                      );
                    }

                    return (
                      <div
                        key={t.id}
                        className="group flex items-center gap-2 p-2 rounded-[10px] bg-canvas-alt/60 hover:bg-lavender-tint/45 transition-colors"
                      >
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await api('set_project_task_status', {
                                id: t.id,
                                status: isDone ? 'todo' : 'done',
                              });
                              await loadProjects();
                            } catch (err) {
                              toast(String(err), 'error');
                            }
                          }}
                          className="flex-1 min-w-0 flex items-center gap-2 text-left text-[13px]"
                        >
                          {isDone ? (
                            <CheckCircle2 size={16} className="text-[#3DA56D] shrink-0" />
                          ) : (
                            <Circle size={16} className="text-ink-muted shrink-0" />
                          )}
                          <span
                            className={`break-words ${
                              isDone ? 'line-through text-ink-muted font-medium' : 'font-bold text-ink'
                            }`}
                          >
                            {t.title}
                          </span>
                        </button>
                        <div className="flex items-center gap-0.5 shrink-0 opacity-60 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                          <button
                            type="button"
                            onClick={() => handleStartEditTask(t.id, t.title)}
                            className="p-1 rounded-[7px] text-ink-muted hover:text-lavender-dark hover:bg-white/70 transition-colors"
                            aria-label={`Edit task ${t.title}`}
                            title="Edit task"
                          >
                            <Pencil size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteTask(t.id)}
                            className="p-1 rounded-[7px] text-ink-muted hover:text-[#A32D27] hover:bg-white/70 transition-colors"
                            aria-label={`Delete task ${t.title}`}
                            title="Delete task"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <form
                  className="flex gap-2"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const txt = (taskInput[p.id] || '').trim();
                    if (!txt) return;
                    try {
                      await api('add_project_task', { projectId: p.id, title: txt });
                      setTaskInput((prev) => ({ ...prev, [p.id]: '' }));
                      await loadProjects();
                    } catch (err) {
                      toast(String(err), 'error');
                    }
                  }}
                >
                  <input
                    value={taskInput[p.id] || ''}
                    onChange={(e) => setTaskInput((prev) => ({ ...prev, [p.id]: e.target.value }))}
                    placeholder="Add project task..."
                    className="clay-input flex-1 px-3 py-1.5 text-[12.5px]"
                  />
                  <button type="submit" className="clay-btn-secondary px-3 py-1.5 text-[12px] font-bold">
                    Add
                  </button>
                </form>
              </div>
            );
          })}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditingProject(null);
        }}
        title={editingProject ? 'Edit Project' : 'Create Project'}
      >
        <form className="space-y-4" onSubmit={handleSaveProject}>
          <div className="space-y-1.5">
            <label htmlFor="project-name" className="block text-[12px] font-bold text-ink-secondary">
              Project Name
            </label>
            <input
              id="project-name"
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="e.g., Personal Portfolio Redesign"
              className="clay-input w-full px-3.5 py-2.5 text-[14px]"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="project-description" className="block text-[12px] font-bold text-ink-secondary">
              Description
            </label>
            <textarea
              id="project-description"
              rows={2}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Briefly describe goals, scope, or deliverables..."
              className="clay-input w-full px-3.5 py-2 text-[13px]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="space-y-1.5">
              <label htmlFor="project-category" className="block text-[12px] font-bold text-ink-secondary">
                Category
              </label>
              <input
                id="project-category"
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                placeholder="e.g., Coding, Academics"
                className="clay-input w-full px-3 py-2 text-[13px]"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="project-due-date" className="block text-[12px] font-bold text-ink-secondary">
                Due Date (optional)
              </label>
              <input
                id="project-due-date"
                type="date"
                value={form.end_date}
                onChange={(e) => setForm({ ...form, end_date: e.target.value })}
                className="clay-input w-full px-3 py-2 text-[13px]"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="project-status" className="block text-[12px] font-bold text-ink-secondary">
              Status
            </label>
            <select
              id="project-status"
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value as ProjectStatus })}
              className="clay-input w-full px-3 py-2 text-[13px] font-semibold"
            >
              {STATUS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2">
            <span className="block text-[12px] font-bold text-ink-secondary">Accent Color</span>
            <ColorPicker value={form.color} onChange={(color) => setForm({ ...form, color })} />
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                setModalOpen(false);
                setEditingProject(null);
              }}
              className="clay-btn-secondary px-4 py-2 text-[13px] font-bold"
            >
              Cancel
            </button>
            <button type="submit" className="clay-btn-primary px-5 py-2 text-[13px] font-bold">
              {editingProject ? 'Save Changes' : 'Create Project'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={!!deleteTarget}
        title="Delete Project"
        message={`Delete "${deleteTarget?.name}" and its tasks?`}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (deleteTarget) {
            try {
              await api('delete_project', { id: deleteTarget.id });
              setDeleteTarget(null);
              toast('Project deleted');
              await loadProjects();
            } catch (err) {
              toast(String(err), 'error');
            }
          }
        }}
      />
    </div>
  );
}
