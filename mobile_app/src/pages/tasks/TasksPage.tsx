import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Plus,
  CheckCircle2,
  Circle,
  Trash2,
  Edit3,
  List,
  Columns3,
  Search,
  Clock,
  Hourglass,
  Tag,
  Calendar,
  CalendarClock,
  AlertTriangle,
} from 'lucide-react';
import { api, isTauri, todayStr, tomorrowStr } from '@/services/api';
import { useAppStore } from '@/stores/appStore';
import type { Goal, PastelColor, ProjectItem, Task, TaskSubtask } from '@/types';
import { ConfirmDialog, EmptyState, Modal, PageHeader, StatusPill } from '@/components/ui/Clay';
import { CategoryCombobox, saveTaskCategory } from '@/components/ui/CategoryCombobox';
import { TasksExtrasPanel } from '@/components/TasksExtrasPanel';
import {
  SubtaskMetaBar,
  SubtaskSection,
  loadCollapsedSubtasks,
  saveCollapsedSubtasks,
} from '@/components/tasks/SubtaskSection';

const PRIORITY_COLOR: Record<string, PastelColor> = {
  low: 'mint',
  medium: 'sky',
  high: 'peach',
  urgent: 'blush',
};

const EST_TIME_PRESETS = [
  { label: '15m', minutes: 15 },
  { label: '30m', minutes: 30 },
  { label: '45m', minutes: 45 },
  { label: '1h', minutes: 60 },
  { label: '2h', minutes: 120 },
  { label: '3h', minutes: 180 },
];

function formatEstimate(mins?: number | null): string | null {
  if (!mins || mins <= 0) return null;
  if (mins >= 60) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return m > 0 ? `${h}h ${m}m` : `${h}h`;
  }
  return `${mins}m`;
}

function formatDateChip(iso: string, today: string, tomorrow: string): string {
  if (iso === today) return 'Today';
  if (iso === tomorrow) return 'Tomorrow';
  const parts = iso.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return iso;
  const dt = new Date(parts[0], parts[1] - 1, parts[2]);
  return dt.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function buildUpdatePayload(t: Task, dueDate: string | null) {
  return {
    title: t.title,
    description: t.description || '',
    status: t.status,
    priority: t.priority,
    category: t.category || 'Personal',
    start_date: t.start_date || null,
    due_date: dueDate,
    due_time: t.due_time || null,
    estimated_minutes: t.estimated_minutes ?? null,
    goal_id: t.goal_id || null,
    project_id: t.project_id || null,
    roadmap_id: t.roadmap_id || null,
    event_id: t.event_id || null,
    recurrence_rule: t.recurrence_rule || null,
    notes: t.notes || '',
    tags: t.tags || [],
  };
}

export default function TasksPage() {
  const { toast } = useAppStore();
  const navigate = useNavigate();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [goals, setGoals] = useState<Goal[]>([]);
  const [projects, setProjects] = useState<ProjectItem[]>([]);
  const [view, setView] = useState<'list' | 'kanban'>('list');
  const [filter, setFilter] = useState<'all' | 'today' | 'upcoming' | 'overdue' | 'completed'>('all');
  const [search, setSearch] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Task | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Task | null>(null);
  const [subtaskText, setSubtaskText] = useState<Record<string, string>>({});
  const [subtaskFocusTick, setSubtaskFocusTick] = useState<Record<string, number>>({});
  const [collapsedSubtasks, setCollapsedSubtasks] = useState<Record<string, boolean>>(() =>
    loadCollapsedSubtasks(),
  );
  const [bulkDate, setBulkDate] = useState('');
  const [bulkBusy, setBulkBusy] = useState(false);

  const [form, setForm] = useState({
    title: '',
    description: '',
    status: 'todo' as 'todo' | 'in_progress' | 'done',
    priority: 'medium' as 'low' | 'medium' | 'high' | 'urgent',
    category: 'Personal',
    due_date: todayStr(),
    due_time: '',
    estimated_minutes: '',
    goal_id: '',
    project_id: '',
    recurrence_rule: '',
    tags: '',
  });

  const loadData = useCallback(async () => {
    if (!isTauri()) return;
    try {
      const [t, g, p] = await Promise.all([
        api<Task[]>('list_tasks'),
        api<Goal[]>('list_goals'),
        api<ProjectItem[]>('list_projects'),
      ]);
      setTasks(t);
      setGoals(g);
      setProjects(p);
    } catch (err) {
      toast(String(err), 'error');
    }
  }, [toast]);

  useEffect(() => {
    void loadData();
    const h = () => void loadData();
    window.addEventListener('lifeos-data-changed', h);
    return () => window.removeEventListener('lifeos-data-changed', h);
  }, [loadData]);

  const today = todayStr();
  const tomorrow = tomorrowStr();

  const overdueTasks = useMemo(
    () => tasks.filter((t) => Boolean(t.due_date && t.due_date < today && t.status !== 'done')),
    [tasks, today],
  );

  const existingTaskCategories = useMemo(
    () => tasks.map((t) => t.category).filter(Boolean),
    [tasks],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tasks.filter((t) => {
      if (filter === 'today' && t.due_date !== today) return false;
      if (filter === 'upcoming' && (!t.due_date || t.due_date <= today || t.status === 'done')) return false;
      if (filter === 'overdue' && (!t.due_date || t.due_date >= today || t.status === 'done')) return false;
      if (filter === 'completed' && t.status !== 'done') return false;
      if (priorityFilter !== 'all' && t.priority !== priorityFilter) return false;
      if (q && !t.title.toLowerCase().includes(q) && !t.description.toLowerCase().includes(q) && !t.category.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [tasks, filter, search, priorityFilter, today]);

  const openCreate = () => {
    setEditing(null);
    setForm({ title: '', description: '', status: 'todo', priority: 'medium', category: 'Personal', due_date: today, due_time: '', estimated_minutes: '', goal_id: '', project_id: '', recurrence_rule: '', tags: '' });
    setModalOpen(true);
  };

  const openEdit = (t: Task) => {
    setEditing(t);
    setForm({
      title: t.title,
      description: t.description,
      status: t.status,
      priority: t.priority,
      category: t.category,
      due_date: t.due_date || '',
      due_time: t.due_time || '',
      estimated_minutes: t.estimated_minutes && t.estimated_minutes > 0 ? String(t.estimated_minutes) : '',
      goal_id: t.goal_id || '',
      project_id: t.project_id || '',
      recurrence_rule: t.recurrence_rule || '',
      tags: (t.tags || []).join(', '),
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedEst = parseInt(form.estimated_minutes, 10);
    const savedCategory = saveTaskCategory(form.category || 'Personal');
    const payload = {
      title: form.title,
      description: form.description,
      status: form.status,
      priority: form.priority,
      category: savedCategory,
      due_date: form.due_date || null,
      due_time: form.due_time || null,
      estimated_minutes: Number.isFinite(parsedEst) && parsedEst > 0 ? parsedEst : null,
      goal_id: form.goal_id || null,
      project_id: form.project_id || null,
      recurrence_rule: form.recurrence_rule || null,
      tags: form.tags.split(',').map((s) => s.trim()).filter(Boolean),
    };
    try {
      if (editing) {
        await api('update_task', { id: editing.id, input: payload });
        toast('Task updated');
      } else {
        await api('create_task', { input: payload });
        toast('Task created!');
      }
      setModalOpen(false);
      await loadData();
      window.dispatchEvent(new CustomEvent('lifeos-data-changed'));
    } catch (err) {
      toast(String(err), 'error');
    }
  };

  const setStatus = async (id: string, status: 'todo' | 'in_progress' | 'done') => {
    try {
      await api('set_task_status', { id, status });
      await loadData();
      window.dispatchEvent(new CustomEvent('lifeos-data-changed'));
    } catch (err) {
      toast(String(err), 'error');
    }
  };

  const toggleSubtasksCollapsed = (taskId: string) => {
    setCollapsedSubtasks((prev) => {
      const next = { ...prev, [taskId]: !prev[taskId] };
      saveCollapsedSubtasks(next);
      return next;
    });
  };

  const handleAddSubtask = async (taskId: string, title: string) => {
    try {
      await api('add_task_subtask', { taskId, title });
      await loadData();
    } catch (err) {
      toast(String(err), 'error');
    }
  };

  const handleAddManySubtasks = async (taskId: string, titles: string[]) => {
    try {
      for (const title of titles) {
        await api('add_task_subtask', { taskId, title });
      }
      await loadData();
      toast(`Added ${titles.length} subtasks`);
    } catch (err) {
      toast(String(err), 'error');
    }
  };

  const handleToggleSubtask = async (_task: Task, sub: TaskSubtask): Promise<boolean> => {
    try {
      const awarded = await api<boolean>('toggle_task_subtask', {
        id: sub.id,
        completed: !sub.completed,
      });
      if (awarded) {
        toast('+5 XP · Subtask completed!');
        window.dispatchEvent(new CustomEvent('lifeos-data-changed'));
      }
      await loadData();
      return Boolean(awarded);
    } catch (err) {
      toast(String(err), 'error');
      return false;
    }
  };

  const handleUpdateSubtaskTitle = async (subtaskId: string, title: string) => {
    try {
      await api('update_task_subtask', { id: subtaskId, title });
      await loadData();
    } catch (err) {
      toast(String(err), 'error');
    }
  };

  const handleSetSubtaskEstimate = async (subtaskId: string, minutes: number | null) => {
    try {
      await api('set_task_subtask_estimate', { id: subtaskId, estimatedMinutes: minutes });
      await loadData();
    } catch (err) {
      toast(String(err), 'error');
    }
  };

  const handleReorderSubtasks = async (taskId: string, orderedIds: string[]) => {
    // Optimistically update order locally for crisp drag-and-drop feel
    setTasks((prev) =>
      prev.map((task) => {
        if (task.id !== taskId) return task;
        const map = new Map(task.subtasks.map((s) => [s.id, s]));
        const reordered = orderedIds
          .map((id, idx) => {
            const item = map.get(id);
            return item ? { ...item, sort_order: idx } : null;
          })
          .filter((x): x is TaskSubtask => Boolean(x));
        return { ...task, subtasks: reordered };
      }),
    );
    try {
      await api('reorder_task_subtasks', { taskId, orderedIds });
    } catch (err) {
      await loadData();
      toast(String(err), 'error');
    }
  };

  const handlePromoteSubtask = async (sub: TaskSubtask) => {
    try {
      await api('promote_subtask_to_task', { id: sub.id });
      toast(`Promoted "${sub.title}" to a standalone task`);
      await loadData();
      window.dispatchEvent(new CustomEvent('lifeos-data-changed'));
    } catch (err) {
      toast(String(err), 'error');
    }
  };

  const handleDeleteSubtask = async (subtaskId: string) => {
    try {
      await api('delete_task_subtask', { id: subtaskId });
      await loadData();
    } catch (err) {
      toast(String(err), 'error');
    }
  };

  const handleSyncParentEstimate = async (t: Task, totalMinutes: number) => {
    try {
      await api('update_task', {
        id: t.id,
        input: {
          ...buildUpdatePayload(t, t.due_date ?? null),
          estimated_minutes: totalMinutes,
        },
      });
      toast(`Synced Est. Time to ${formatEstimate(totalMinutes) || `${totalMinutes}m`}`);
      await loadData();
      window.dispatchEvent(new CustomEvent('lifeos-data-changed'));
    } catch (err) {
      toast(String(err), 'error');
    }
  };

  const handleStartSubtaskFocus = (t: Task, sub: TaskSubtask) => {
    navigate('/focus', {
      state: {
        taskId: t.id,
        subtaskId: sub.id,
        subtaskTitle: sub.title,
        plannedMinutes: sub.estimated_minutes ?? null,
      },
    });
  };

  const rescheduleTask = async (t: Task, newDate: string) => {
    if (!newDate || t.due_date === newDate) return;
    const prevDate = t.due_date ?? null;
    // Optimistic local state update so Overdue badge & filter clear instantly
    setTasks((prev) => prev.map((item) => (item.id === t.id ? { ...item, due_date: newDate } : item)));
    try {
      await api('update_task', { id: t.id, input: buildUpdatePayload(t, newDate) });
      window.dispatchEvent(new CustomEvent('lifeos-data-changed'));
      const label = formatDateChip(newDate, today, tomorrow);
      toast(`Moved "${t.title}" to ${label}`, 'success', {
        label: 'Undo',
        onClick: async () => {
          setTasks((prev) => prev.map((item) => (item.id === t.id ? { ...item, due_date: prevDate } : item)));
          try {
            await api('update_task', { id: t.id, input: buildUpdatePayload(t, prevDate) });
            await loadData();
            window.dispatchEvent(new CustomEvent('lifeos-data-changed'));
            toast('Reschedule undone', 'info');
          } catch (err) {
            toast(String(err), 'error');
          }
        },
      });
    } catch (err) {
      setTasks((prev) => prev.map((item) => (item.id === t.id ? { ...item, due_date: prevDate } : item)));
      toast(String(err), 'error');
    }
  };

  const rescheduleAllOverdue = async (newDate: string) => {
    if (!newDate || overdueTasks.length === 0 || bulkBusy) return;
    const snapshot = overdueTasks.map((t) => ({ task: t, prevDate: t.due_date ?? null }));
    const idSet = new Set(snapshot.map((x) => x.task.id));
    setBulkBusy(true);
    setTasks((prev) => prev.map((item) => (idSet.has(item.id) ? { ...item, due_date: newDate } : item)));
    try {
      await Promise.all(
        snapshot.map(({ task }) => api('update_task', { id: task.id, input: buildUpdatePayload(task, newDate) })),
      );
      setBulkDate('');
      window.dispatchEvent(new CustomEvent('lifeos-data-changed'));
      const label = formatDateChip(newDate, today, tomorrow);
      toast(`Moved ${snapshot.length} overdue ${snapshot.length === 1 ? 'task' : 'tasks'} to ${label}`, 'success', {
        label: 'Undo',
        onClick: async () => {
          const prevMap = new Map(snapshot.map((x) => [x.task.id, x.prevDate]));
          setTasks((prev) =>
            prev.map((item) => (prevMap.has(item.id) ? { ...item, due_date: prevMap.get(item.id) ?? null } : item)),
          );
          try {
            await Promise.all(
              snapshot.map(({ task, prevDate }) =>
                api('update_task', { id: task.id, input: buildUpdatePayload(task, prevDate) }),
              ),
            );
            await loadData();
            window.dispatchEvent(new CustomEvent('lifeos-data-changed'));
            toast('Bulk reschedule undone', 'info');
          } catch (err) {
            toast(String(err), 'error');
          }
        },
      });
    } catch (err) {
      await loadData();
      toast(String(err), 'error');
    } finally {
      setBulkBusy(false);
    }
  };

  return (
    <div className="space-y-5 max-w-[1440px] mx-auto">
      <PageHeader
        title="Task Manager"
        subtitle={`${tasks.filter((t) => t.status !== 'done').length} open · ${tasks.filter((t) => t.status === 'done').length} completed`}
        actions={
          <>
            <div className="flex bg-canvas-alt p-1 rounded-full">
              <button onClick={() => setView('list')} className={`px-3 py-1 rounded-full text-[12px] font-bold inline-flex items-center gap-1 ${view === 'list' ? 'bg-white text-[#5B43C4] shadow-sm' : 'text-ink-muted'}`}>
                <List size={14} /> List
              </button>
              <button onClick={() => setView('kanban')} className={`px-3 py-1 rounded-full text-[12px] font-bold inline-flex items-center gap-1 ${view === 'kanban' ? 'bg-white text-[#5B43C4] shadow-sm' : 'text-ink-muted'}`}>
                <Columns3 size={14} /> Board
              </button>
            </div>
            <button onClick={openCreate} className="clay-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-bold">
              <Plus size={16} /> New Task
            </button>
          </>
        }
      />

      {/* Filter Bar */}
      <div className="clay-card p-3.5 space-y-2.5 sm:space-y-0 sm:flex sm:flex-wrap sm:items-center sm:justify-between sm:gap-3">
        <div className="mobile-scroll-pills items-center">
          {(['all', 'today', 'upcoming', 'overdue', 'completed'] as const).map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`px-3.5 py-1.5 rounded-full text-[12px] font-extrabold capitalize whitespace-nowrap transition-all inline-flex items-center gap-1.5 ${
                filter === f ? 'bg-[#6B52D6] text-white' : 'bg-canvas-alt text-ink-secondary hover:bg-lavender-tint'
              }`}
            >
              <span>{f}</span>
              {f === 'overdue' && overdueTasks.length > 0 && (
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] leading-none font-extrabold tabular-nums ${
                    filter === f ? 'bg-white/25 text-white' : 'bg-peach-tint text-peach-dark'
                  }`}
                >
                  {overdueTasks.length}
                </span>
              )}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-[1fr_auto] sm:flex sm:items-center gap-2 w-full sm:w-auto">
          <div className="relative min-w-0">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search tasks..." className="clay-input h-9 pl-8 pr-3 text-[12.5px] w-full sm:w-48" />
          </div>
          <select value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)} className="clay-input h-9 px-3 text-[12.5px] w-auto whitespace-nowrap">
            <option value="all">All priorities</option>
            <option value="urgent">Urgent</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
        </div>
      </div>

      {/* Eisenhower Matrix, Energy Picker, Templates & Recurring Rules */}
      <TasksExtrasPanel tasks={tasks} onReload={() => void loadData()} />

      {/* Bulk Rescheduling Bar for Overdue Tab */}
      {filter === 'overdue' && overdueTasks.length > 0 && (
        <div
          className="clay-tinted p-3.5 flex flex-wrap items-center justify-between gap-3"
          style={{ background: 'linear-gradient(135deg, #FCEBE3 0%, #FFFDFB 60%, #EFEAFD 100%)' }}
        >
          <div className="flex items-center gap-2.5">
            <span
              className="w-8 h-8 rounded-[10px] inline-flex items-center justify-center shrink-0"
              style={{ background: '#F9D5C4', color: '#8F3F24', boxShadow: 'var(--shadow-clay-icon)' }}
            >
              <AlertTriangle size={16} />
            </span>
            <div>
              <div className="text-[13px] font-extrabold text-ink tabular-nums">
                {overdueTasks.length} overdue {overdueTasks.length === 1 ? 'task' : 'tasks'}
              </div>
              <div className="text-[11.5px] font-semibold text-ink-muted">
                Move all overdue tasks to catch up quickly
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={bulkBusy}
              onClick={() => void rescheduleAllOverdue(today)}
              className="clay-btn-primary px-3.5 py-1.5 text-[12px] font-bold inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              <Calendar size={13} /> Move all to Today
            </button>
            <button
              type="button"
              disabled={bulkBusy}
              onClick={() => void rescheduleAllOverdue(tomorrow)}
              className="clay-btn-secondary px-3.5 py-1.5 text-[12px] font-bold text-[#5B43C4] inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              <CalendarClock size={13} /> Move all to Tomorrow
            </button>
            <div className="inline-flex items-center gap-1.5 bg-white/80 rounded-full pl-2.5 pr-1 py-1" style={{ boxShadow: 'var(--shadow-clay-inset)' }}>
              <input
                type="date"
                value={bulkDate}
                onChange={(e) => setBulkDate(e.target.value)}
                aria-label="Pick date for all overdue tasks"
                className="bg-transparent text-[12px] font-bold text-ink outline-none"
              />
              <button
                type="button"
                disabled={!bulkDate || bulkBusy}
                onClick={() => void rescheduleAllOverdue(bulkDate)}
                className="px-3 py-1 rounded-full text-[11.5px] font-bold bg-[#6B52D6] text-white disabled:opacity-40 transition-opacity"
              >
                Move all
              </button>
            </div>
          </div>
        </div>
      )}

      {view === 'list' ? (
        <div className="space-y-2.5">
          {filtered.length === 0 ? (
            <div className="clay-card p-6">
              <EmptyState icon={CheckCircle2} title="No matching tasks" description="Create a new task or adjust your filters." action={<button onClick={openCreate} className="clay-btn-primary px-5 py-2 text-[13px] font-bold">Add Task</button>} />
            </div>
          ) : (
            filtered.map((t) => {
              const isOverdue = t.due_date && t.due_date < today && t.status !== 'done';
              return (
                <div key={t.id} className="clay-card p-3.5 sm:p-4 flex flex-col gap-2">
                  {/* Row 1: Checkbox + Title + Edit/Delete pinned top right */}
                  <div className="flex items-start gap-2.5">
                    <button onClick={() => setStatus(t.id, t.status === 'done' ? 'todo' : 'done')} className="mt-0.5 shrink-0" aria-label="Toggle complete">
                      {t.status === 'done' ? <CheckCircle2 size={21} className="text-[#3DA56D]" /> : <Circle size={21} className="text-ink-muted hover:text-[#6B52D6]" />}
                    </button>
                    <div className="min-w-0 flex-1 pt-0.5">
                      <span className={`block text-[14.5px] font-extrabold leading-snug break-words ${t.status === 'done' ? 'line-through text-ink-muted' : 'text-ink'}`}>
                        {t.title}
                      </span>
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0 -mr-1 -mt-0.5">
                      <button onClick={() => openEdit(t)} className="w-8 h-8 rounded-full hover:bg-lavender-tint flex items-center justify-center text-ink-secondary" aria-label="Edit task"><Edit3 size={15} /></button>
                      <button onClick={() => setDeleteTarget(t)} className="w-8 h-8 rounded-full hover:bg-[#FDE6E4] flex items-center justify-center text-[#A32D27]" aria-label="Delete task"><Trash2 size={15} /></button>
                    </div>
                  </div>

                  {/* Row 2: Description aligned beneath title */}
                  {t.description && (
                    <p className="text-[12.5px] text-ink-secondary leading-relaxed pl-[31px] -mt-0.5 break-words">
                      {t.description}
                    </p>
                  )}

                  {/* Row 3: Metadata & Badges (clean nowrap pills) */}
                  <div className="flex flex-wrap items-center gap-1.5 pl-[31px] text-[11.5px] font-semibold text-ink-muted">
                    <StatusPill color={PRIORITY_COLOR[t.priority] || 'lavender'}>{t.priority}</StatusPill>
                    <StatusPill color={t.status === 'done' ? 'mint' : t.status === 'in_progress' ? 'butter' : 'sky'}>{t.status.replace('_', ' ')}</StatusPill>
                    {isOverdue && <StatusPill color="peach">Overdue</StatusPill>}
                    <span className="px-2 py-0.5 rounded-full bg-canvas-alt text-ink-secondary font-bold text-[11px] whitespace-nowrap">{t.category}</span>
                    {t.due_date && (
                      <span className="inline-flex items-center gap-1 whitespace-nowrap px-1.5 py-0.5">
                        <Clock size={11} /> {t.due_date}{t.due_time ? ` ${t.due_time}` : ''}
                      </span>
                    )}
                    {formatEstimate(t.estimated_minutes) && (
                      <span className="inline-flex items-center gap-1 text-lavender-dark bg-lavender-tint/70 px-2 py-0.5 rounded-full font-bold tabular-nums whitespace-nowrap">
                        <Hourglass size={11} /> ~{formatEstimate(t.estimated_minutes)}
                      </span>
                    )}
                    <SubtaskMetaBar
                      task={t}
                      collapsed={Boolean(collapsedSubtasks[t.id])}
                      onToggleCollapse={() => toggleSubtasksCollapsed(t.id)}
                      onSyncParentEstimate={(mins) => void handleSyncParentEstimate(t, mins)}
                    />
                    {(t.tags || []).map((tag) => (
                      <span key={tag} className="inline-flex items-center gap-1 text-[#5B43C4] whitespace-nowrap"><Tag size={11} /> {tag}</span>
                    ))}
                  </div>

                  {/* Subtasks */}
                  <SubtaskSection
                    task={t}
                    expanded={!collapsedSubtasks[t.id]}
                    showInput={subtaskText[t.id] !== undefined}
                    draft={subtaskText[t.id] || ''}
                    onDraftChange={(val) => setSubtaskText((prev) => ({ ...prev, [t.id]: val }))}
                    onAddOne={handleAddSubtask}
                    onAddMany={handleAddManySubtasks}
                    onToggle={handleToggleSubtask}
                    onUpdateTitle={handleUpdateSubtaskTitle}
                    onSetEstimate={handleSetSubtaskEstimate}
                    onReorder={handleReorderSubtasks}
                    onPromote={handlePromoteSubtask}
                    onDelete={handleDeleteSubtask}
                    onStartFocus={handleStartSubtaskFocus}
                    onMarkParentDone={(parent) => setStatus(parent.id, 'done')}
                    autoFocusTrigger={subtaskFocusTick[t.id]}
                  />

                  {/* Row 4: Quick Actions Footer */}
                  <div className="flex flex-wrap items-center gap-1.5 pt-2 mt-0.5 border-t border-[rgba(60,48,92,0.06)]">
                    {t.status !== 'done' && t.due_date !== today && (
                      <button
                        type="button"
                        onClick={() => void rescheduleTask(t, today)}
                        title={`Set due date to Today (${today})`}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-bold whitespace-nowrap transition-colors ${
                          isOverdue
                            ? 'bg-[#6B52D6] text-white hover:bg-[#5A41C4]'
                            : 'bg-lavender-tint/80 text-lavender-dark hover:bg-lavender-tint'
                        }`}
                      >
                        Today
                      </button>
                    )}
                    {t.status !== 'done' && t.due_date !== tomorrow && (
                      <button
                        type="button"
                        onClick={() => void rescheduleTask(t, tomorrow)}
                        title={`Set due date to Tomorrow (${tomorrow})`}
                        className="px-2.5 py-1 rounded-full text-[11px] font-bold whitespace-nowrap bg-lavender-tint/80 text-lavender-dark hover:bg-[#DDD3FB] transition-colors"
                      >
                        Tomorrow
                      </button>
                    )}
                    {t.status !== 'done' && (
                      <label
                        title="Pick a specific due date"
                        onClick={(e) => {
                          const input = e.currentTarget.querySelector('input');
                          try {
                            input?.showPicker?.();
                          } catch {
                            /* fallback to native input click */
                          }
                        }}
                        className="relative inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold whitespace-nowrap bg-canvas-alt text-ink-secondary hover:bg-lavender-tint hover:text-lavender-dark transition-colors cursor-pointer"
                      >
                        <Calendar size={11} />
                        <span>Pick date</span>
                        <input
                          type="date"
                          value={t.due_date || ''}
                          onChange={(e) => {
                            if (e.target.value) void rescheduleTask(t, e.target.value);
                          }}
                          aria-label={`Pick due date for ${t.title}`}
                          className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                        />
                      </label>
                    )}
                    <button
                      onClick={() => {
                        setCollapsedSubtasks((prev) => {
                          if (!prev[t.id]) return prev;
                          const next = { ...prev, [t.id]: false };
                          saveCollapsedSubtasks(next);
                          return next;
                        });
                        setSubtaskText((p) => ({ ...p, [t.id]: p[t.id] ?? '' }));
                        setSubtaskFocusTick((p) => ({ ...p, [t.id]: (p[t.id] || 0) + 1 }));
                      }}
                      className="px-2.5 py-1 rounded-full text-[11px] font-bold whitespace-nowrap bg-canvas-alt text-ink-secondary hover:bg-lavender-tint ml-auto"
                    >
                      + Subtask
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {(['todo', 'in_progress', 'done'] as const).map((col) => {
            const colTasks = filtered.filter((t) => t.status === col);
            const label = col === 'todo' ? 'To Do' : col === 'in_progress' ? 'In Progress' : 'Completed';
            return (
              <div
                key={col}
                onDragOver={(e) => e.preventDefault()}
                onDrop={async (e) => {
                  const id = e.dataTransfer.getData('text/plain');
                  if (id) await setStatus(id, col);
                }}
                className="clay-tinted p-4 min-h-[340px]"
                style={{ background: col === 'done' ? '#E6F6EC' : col === 'in_progress' ? '#FEF3D4' : '#EFEAFD' }}
              >
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-[14px] font-extrabold text-ink">{label}</h3>
                  <span className="px-2 py-0.5 rounded-full bg-white/80 text-[11.5px] font-extrabold text-ink">{colTasks.length}</span>
                </div>
                <div className="space-y-2.5">
                  {colTasks.map((t) => (
                    <div
                      key={t.id}
                      draggable
                      onDragStart={(e) => e.dataTransfer.setData('text/plain', t.id)}
                      className="clay-card p-3.5 cursor-grab active:cursor-grabbing"
                    >
                      <div className="text-[13.5px] font-extrabold text-ink">{t.title}</div>
                      <div className="flex items-center justify-between gap-2 mt-2">
                        <div className="flex items-center gap-1.5">
                          <StatusPill color={PRIORITY_COLOR[t.priority] || 'lavender'}>{t.priority}</StatusPill>
                          {formatEstimate(t.estimated_minutes) && (
                            <span className="text-[10.5px] font-bold text-lavender-dark bg-lavender-tint/70 px-1.5 py-0.5 rounded-full inline-flex items-center gap-1 tabular-nums">
                              <Hourglass size={10} /> {formatEstimate(t.estimated_minutes)}
                            </span>
                          )}
                        </div>
                        {t.due_date && <span className="text-[11px] font-bold text-ink-muted">{t.due_date}</span>}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Task' : 'New Task'}>
        <form onSubmit={handleSave} className="space-y-3.5">
          <div>
            <label className="block text-[12px] font-bold text-ink-secondary mb-1">Title</label>
            <input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="clay-input w-full px-3.5 py-2.5 text-[14px]" />
          </div>
          <div>
            <label className="block text-[12px] font-bold text-ink-secondary mb-1">Description</label>
            <textarea rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="clay-input w-full px-3.5 py-2 text-[13.5px]" />
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[12px] font-bold text-ink-secondary mb-1">Status</label>
              <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as never })} className="clay-input w-full h-[38px] px-2.5 text-[13px] rounded-2xl">
                <option value="todo">To Do</option>
                <option value="in_progress">In Progress</option>
                <option value="done">Done</option>
              </select>
            </div>
            <div>
              <label className="block text-[12px] font-bold text-ink-secondary mb-1">Priority</label>
              <select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value as never })} className="clay-input w-full h-[38px] px-2.5 text-[13px] rounded-2xl">
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>
            </div>
            <div className="col-span-2 sm:col-span-1">
              <label htmlFor="task-category-combobox" className="block text-[12px] font-bold text-ink-secondary mb-1">Category</label>
              <CategoryCombobox
                id="task-category-combobox"
                value={form.category}
                onChange={(category) => setForm({ ...form, category })}
                existingCategories={existingTaskCategories}
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[12px] font-bold text-ink-secondary mb-1">Due Date</label>
              <input type="date" value={form.due_date} onChange={(e) => setForm({ ...form, due_date: e.target.value })} className="clay-input w-full px-3 py-2 text-[13px]" />
            </div>
            <div>
              <label className="block text-[12px] font-bold text-ink-secondary mb-1">Due Time</label>
              <input type="time" value={form.due_time} onChange={(e) => setForm({ ...form, due_time: e.target.value })} className="clay-input w-full px-3 py-2 text-[13px]" />
            </div>
            <div>
              <label htmlFor="task-est-minutes" className="block text-[12px] font-bold text-ink-secondary mb-1">
                Est. Time (min)
                {parseInt(form.estimated_minutes, 10) >= 60 && (
                  <span className="text-lavender-dark font-semibold ml-1.5">
                    = {formatEstimate(parseInt(form.estimated_minutes, 10))}
                  </span>
                )}
              </label>
              <input
                id="task-est-minutes"
                type="number"
                min={1}
                max={1440}
                value={form.estimated_minutes}
                onChange={(e) => setForm({ ...form, estimated_minutes: e.target.value })}
                placeholder="e.g., 45"
                className="clay-input w-full px-3 py-2 text-[13px] tabular-nums"
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 -mt-1">
            <span className="text-[11px] font-bold text-ink-muted mr-1">Quick estimate:</span>
            {EST_TIME_PRESETS.map((p) => {
              const active = parseInt(form.estimated_minutes, 10) === p.minutes;
              return (
                <button
                  key={p.minutes}
                  type="button"
                  onClick={() => setForm({ ...form, estimated_minutes: active ? '' : String(p.minutes) })}
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold transition-colors ${
                    active
                      ? 'bg-[#6B52D6] text-white'
                      : 'bg-canvas-alt text-ink-secondary hover:bg-lavender-tint hover:text-lavender-dark'
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[12px] font-bold text-ink-secondary mb-1">Link Goal</label>
              <select value={form.goal_id} onChange={(e) => setForm({ ...form, goal_id: e.target.value })} className="clay-input w-full px-3 py-2 text-[13px]">
                <option value="">None</option>
                {goals.map((g) => <option key={g.id} value={g.id}>{g.title}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-[12px] font-bold text-ink-secondary mb-1">Link Project</label>
              <select value={form.project_id} onChange={(e) => setForm({ ...form, project_id: e.target.value })} className="clay-input w-full px-3 py-2 text-[13px]">
                <option value="">None</option>
                {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className="block text-[12px] font-bold text-ink-secondary mb-1">Tags (comma separated)</label>
            <input value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} placeholder="dsa, urgent, deep-work" className="clay-input w-full px-3 py-2 text-[13px]" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="clay-btn-secondary px-4 py-2 text-[13px] font-bold">Cancel</button>
            <button type="submit" className="clay-btn-primary px-5 py-2 text-[13px] font-bold">{editing ? 'Save Changes' : 'Create Task'}</button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={!!deleteTarget}
        title="Delete Task"
        message={`Delete "${deleteTarget?.title}"?`}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (deleteTarget) {
            await api('delete_task', { id: deleteTarget.id });
            toast('Task deleted');
            setDeleteTarget(null);
            await loadData();
            window.dispatchEvent(new CustomEvent('lifeos-data-changed'));
          }
        }}
      />
    </div>
  );
}
