import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  Trash2,
  Edit3,
  Calendar as CalIcon,
  Check,
  CheckCircle2,
  Circle,
  Clock,
  Hourglass,
  MapPin,
  X,
} from 'lucide-react';
import { api, isTauri, todayStr } from '@/services/api';
import { useAppStore } from '@/stores/appStore';
import { PASTEL_STYLES, type CalendarEvent, type PastelColor, type Task } from '@/types';
import { ColorPicker, ConfirmDialog, EmptyState, Modal, PageHeader, StatusPill } from '@/components/ui/Clay';
import { TimeBlockDayView } from '@/components/TimeBlockDayView';
import { CategoryCombobox, saveTaskCategory } from '@/components/ui/CategoryCombobox';

const DEFAULT_EVENT_FORM = (date: string) => ({
  title: '',
  description: '',
  calendar_type: 'personal',
  color: 'sky' as PastelColor,
  start_date: date,
  start_time: '10:00',
  end_time: '11:00',
  all_day: false,
  location: '',
  recurrence_frequency: 'none',
});

const DEFAULT_TASK_FORM = (date: string) => ({
  title: '',
  description: '',
  priority: 'medium' as Task['priority'],
  category: 'Personal',
  due_date: date,
  due_time: '',
  estimated_minutes: '',
  status: 'todo' as Task['status'],
});

function formatEstimate(mins?: number | null): string | null {
  if (!mins || mins <= 0) return null;
  if (mins >= 60) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return m > 0 ? `${h}h ${m}m` : `${h}h`;
  }
  return `${mins}m`;
}

export default function CalendarPage() {
  const { toast } = useAppStore();
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [view, setView] = useState<'month' | 'agenda' | 'year'>('month');
  const [cursor, setCursor] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });

  // Day Drawer Modal (shows & manages all events + tasks on a clicked date)
  const [selectedDate, setSelectedDate] = useState<string | null>(null);

  // Event Create / Edit Modal
  const [eventModalOpen, setEventModalOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<CalendarEvent | null>(null);
  const [eventForm, setEventForm] = useState(() => DEFAULT_EVENT_FORM(todayStr()));

  // Task Create / Edit Modal
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [taskForm, setTaskForm] = useState(() => DEFAULT_TASK_FORM(todayStr()));

  // Delete Confirmation
  const [deleteTarget, setDeleteTarget] = useState<{ kind: 'event' | 'task'; id: string; title: string } | null>(null);

  // Inline Subtask CRUD inside Day Details Modal
  const [newSubtaskText, setNewSubtaskText] = useState<Record<string, string>>({});
  const [addingSubtaskFor, setAddingSubtaskFor] = useState<Record<string, boolean>>({});
  const [editingSubtaskId, setEditingSubtaskId] = useState<string | null>(null);
  const [editingSubtaskTitle, setEditingSubtaskTitle] = useState('');

  const loadAll = useCallback(async () => {
    if (!isTauri()) return;
    try {
      const [ev, t] = await Promise.all([api<CalendarEvent[]>('list_events'), api<Task[]>('list_tasks')]);
      setEvents(ev);
      setTasks(t);
    } catch (err) {
      toast(String(err), 'error');
    }
  }, [toast]);

  useEffect(() => {
    void loadAll();
    const h = () => void loadAll();
    window.addEventListener('lifeos-data-changed', h);
    return () => window.removeEventListener('lifeos-data-changed', h);
  }, [loadAll]);

  const existingTaskCategories = useMemo(
    () => tasks.map((t) => t.category).filter(Boolean),
    [tasks],
  );

  const monthGrid = useMemo(() => {
    const y = cursor.getFullYear();
    const m = cursor.getMonth();
    const first = new Date(y, m, 1).getDay();
    const dim = new Date(y, m + 1, 0).getDate();
    const cells: Array<{ iso: string; day: number; inMonth: boolean }> = [];
    for (let i = 0; i < first; i++) cells.push({ iso: '', day: 0, inMonth: false });
    for (let d = 1; d <= dim; d++) {
      cells.push({ iso: `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`, day: d, inMonth: true });
    }
    while (cells.length % 7 !== 0) cells.push({ iso: '', day: 0, inMonth: false });
    return cells;
  }, [cursor]);

  const notifyChange = () => window.dispatchEvent(new CustomEvent('lifeos-data-changed'));

  const openNewEvent = (date: string) => {
    setEditingEvent(null);
    setEventForm(DEFAULT_EVENT_FORM(date));
    setEventModalOpen(true);
  };

  const openEditEvent = (ev: CalendarEvent) => {
    const startDate = ev.start_at.slice(0, 10);
    const startTime = ev.start_at.length >= 16 ? ev.start_at.slice(11, 16) : '10:00';
    const endTime = ev.end_at.length >= 16 ? ev.end_at.slice(11, 16) : '11:00';
    setEditingEvent(ev);
    setEventForm({
      title: ev.title,
      description: ev.description || '',
      calendar_type: ev.calendar_type || 'personal',
      color: (ev.color || 'sky') as PastelColor,
      start_date: startDate,
      start_time: startTime,
      end_time: endTime,
      all_day: !!ev.all_day,
      location: ev.location || '',
      recurrence_frequency: ev.recurrence_frequency || 'none',
    });
    setEventModalOpen(true);
  };

  const handleSaveEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      title: eventForm.title,
      description: eventForm.description,
      calendar_type: eventForm.calendar_type,
      color: eventForm.color,
      start_at: eventForm.all_day ? `${eventForm.start_date}T00:00:00` : `${eventForm.start_date}T${eventForm.start_time}:00`,
      end_at: eventForm.all_day ? `${eventForm.start_date}T23:59:59` : `${eventForm.start_date}T${eventForm.end_time}:00`,
      all_day: eventForm.all_day,
      location: eventForm.location,
      recurrence_frequency: eventForm.recurrence_frequency,
    };
    try {
      if (editingEvent) {
        await api('update_event', { id: editingEvent.id, input: payload });
        toast('Event updated!');
      } else {
        await api('create_event', { input: payload });
        toast('Event scheduled!');
      }
      setEventModalOpen(false);
      setEditingEvent(null);
      await loadAll();
      notifyChange();
    } catch (err) {
      toast(String(err), 'error');
    }
  };

  const openNewTask = (date: string) => {
    setEditingTask(null);
    setTaskForm(DEFAULT_TASK_FORM(date));
    setTaskModalOpen(true);
  };

  const openEditTask = (t: Task) => {
    setEditingTask(t);
    setTaskForm({
      title: t.title,
      description: t.description || '',
      priority: t.priority,
      category: t.category || 'Personal',
      due_date: t.due_date || selectedDate || todayStr(),
      due_time: t.due_time || '',
      estimated_minutes: t.estimated_minutes && t.estimated_minutes > 0 ? String(t.estimated_minutes) : '',
      status: t.status,
    });
    setTaskModalOpen(true);
  };

  const handleSaveTask = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedEst = parseInt(taskForm.estimated_minutes, 10);
    const savedCategory = saveTaskCategory(taskForm.category || 'Personal');
    const payload = {
      title: taskForm.title,
      description: taskForm.description,
      priority: taskForm.priority,
      category: savedCategory,
      due_date: taskForm.due_date || null,
      due_time: taskForm.due_time || null,
      estimated_minutes: Number.isFinite(parsedEst) && parsedEst > 0 ? parsedEst : null,
      status: taskForm.status,
    };
    try {
      if (editingTask) {
        await api('update_task', {
          id: editingTask.id,
          input: {
            ...payload,
            goal_id: editingTask.goal_id || null,
            project_id: editingTask.project_id || null,
            tags: editingTask.tags || [],
          },
        });
        toast('Task updated!');
      } else {
        await api('create_task', { input: payload });
        toast('Task added!');
      }
      setTaskModalOpen(false);
      setEditingTask(null);
      await loadAll();
      notifyChange();
    } catch (err) {
      toast(String(err), 'error');
    }
  };

  const toggleTaskDone = async (t: Task) => {
    try {
      await api('set_task_status', { id: t.id, status: t.status === 'done' ? 'todo' : 'done' });
      await loadAll();
      notifyChange();
    } catch (err) {
      toast(String(err), 'error');
    }
  };

  const handleAddSubtask = async (taskId: string) => {
    const txt = (newSubtaskText[taskId] || '').trim();
    if (!txt) return;
    try {
      await api('add_task_subtask', { taskId, title: txt });
      setNewSubtaskText((prev) => ({ ...prev, [taskId]: '' }));
      await loadAll();
      notifyChange();
    } catch (err) {
      toast(String(err), 'error');
    }
  };

  const handleToggleSubtask = async (subId: string, completed: boolean) => {
    try {
      await api('toggle_task_subtask', { id: subId, completed: !completed });
      await loadAll();
      notifyChange();
    } catch (err) {
      toast(String(err), 'error');
    }
  };

  const handleSaveSubtaskEdit = async (subId: string) => {
    const trimmed = editingSubtaskTitle.trim();
    if (!trimmed) {
      toast('Subtask title cannot be empty', 'error');
      return;
    }
    try {
      await api('update_task_subtask', { id: subId, title: trimmed });
      setEditingSubtaskId(null);
      setEditingSubtaskTitle('');
      await loadAll();
      notifyChange();
    } catch (err) {
      toast(String(err), 'error');
    }
  };

  const handleDeleteSubtask = async (subId: string) => {
    try {
      await api('delete_task_subtask', { id: subId });
      if (editingSubtaskId === subId) {
        setEditingSubtaskId(null);
        setEditingSubtaskTitle('');
      }
      toast('Subtask removed');
      await loadAll();
      notifyChange();
    } catch (err) {
      toast(String(err), 'error');
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      if (deleteTarget.kind === 'event') {
        await api('delete_event', { id: deleteTarget.id });
        toast('Event deleted');
      } else {
        await api('delete_task', { id: deleteTarget.id });
        toast('Task deleted');
      }
      setDeleteTarget(null);
      await loadAll();
      notifyChange();
    } catch (err) {
      toast(String(err), 'error');
    }
  };

  // Inline day selection on mobile (shows agenda card right beneath month grid)
  const [inlineDate, setInlineDate] = useState<string>(() => todayStr());

  const today = todayStr();
  const inlineDayEvents = useMemo(
    () => events.filter((e) => e.start_at.slice(0, 10) === inlineDate),
    [events, inlineDate],
  );
  const inlineDayTasks = useMemo(
    () => tasks.filter((t) => t.due_date === inlineDate),
    [tasks, inlineDate],
  );
  const selectedDayEvents = useMemo(
    () => (selectedDate ? events.filter((e) => e.start_at.slice(0, 10) === selectedDate) : []),
    [events, selectedDate],
  );
  const selectedDayTasks = useMemo(
    () => (selectedDate ? tasks.filter((t) => t.due_date === selectedDate) : []),
    [tasks, selectedDate],
  );

  const formattedSelectedDate = useMemo(() => {
    if (!selectedDate) return '';
    const [y, m, d] = selectedDate.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  }, [selectedDate]);

  const formattedInlineDate = useMemo(() => {
    const [y, m, d] = inlineDate.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
  }, [inlineDate]);

  return (
    <div className="space-y-4 sm:space-y-5 max-w-[1440px] mx-auto">
      <PageHeader
        title="Calendar"
        subtitle="Events & tasks"
        actions={
          <>
            <div className="flex bg-canvas-alt p-1 rounded-full">
              {(['month', 'agenda', 'year'] as const).map((v) => (
                <button key={v} onClick={() => setView(v)} className={`px-3 py-1 rounded-full text-[12px] font-extrabold capitalize ${view === v ? 'bg-white text-[#5B43C4] shadow-sm' : 'text-ink-muted'}`}>
                  {v}
                </button>
              ))}
            </div>
            <button onClick={() => openNewEvent(inlineDate || today)} className="clay-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-bold">
              <Plus size={16} /> New Event
            </button>
          </>
        }
      />

      {view === 'month' && (
        <>
          <div className="clay-card p-3.5 sm:p-5">
            <div className="flex items-center justify-between mb-3 sm:mb-4 gap-2">
              <h2 className="text-[16.5px] sm:text-[18px] font-extrabold text-ink truncate">
                {cursor.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
              </h2>
              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                <button onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1))} className="w-8 h-8 rounded-full bg-canvas-alt flex items-center justify-center hover:bg-lavender-tint transition-colors" aria-label="Previous month"><ChevronLeft size={16} /></button>
                <button onClick={() => { const d = new Date(); setCursor(new Date(d.getFullYear(), d.getMonth(), 1)); setInlineDate(today); }} className="clay-btn-secondary px-3 py-1 text-[12px] font-bold">Today</button>
                <button onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1))} className="w-8 h-8 rounded-full bg-canvas-alt flex items-center justify-center hover:bg-lavender-tint transition-colors" aria-label="Next month"><ChevronRight size={16} /></button>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1 sm:gap-2 mb-1.5 sm:mb-2 text-center text-[11px] sm:text-[11.5px] font-extrabold text-ink-muted">
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                <div key={d}>
                  <span className="sm:hidden">{d.slice(0, 2)}</span>
                  <span className="hidden sm:inline">{d}</span>
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1 sm:gap-2">
              {monthGrid.map((c, i) => {
                const dayEvents = c.iso ? events.filter((e) => e.start_at.slice(0, 10) === c.iso) : [];
                const dayTasks = c.iso ? tasks.filter((t) => t.due_date === c.iso) : [];
                const combinedCount = dayEvents.length + dayTasks.length;
                const dotItems = [
                  ...dayEvents.map((ev) => PASTEL_STYLES[ev.color || 'sky'].accent),
                  ...dayTasks.map((t) => (t.status === 'done' ? '#3DA56D' : '#E07A57')),
                ];
                const shownDots = dotItems.slice(0, 3);
                const extraDots = Math.max(0, dotItems.length - 3);
                const shownEvents = dayEvents.slice(0, 2);
                const shownTasks = dayTasks.slice(0, Math.max(0, 3 - shownEvents.length));
                const hiddenCount = combinedCount - shownEvents.length - shownTasks.length;
                const isToday = c.iso === today;
                const isSelected = c.iso === inlineDate;
                return (
                  <div
                    key={i}
                    onClick={() => {
                      if (!c.inMonth) return;
                      setInlineDate(c.iso);
                      if (window.innerWidth >= 640) setSelectedDate(c.iso);
                    }}
                    role={c.inMonth ? 'button' : undefined}
                    tabIndex={c.inMonth ? 0 : undefined}
                    onKeyDown={(e) => {
                      if (c.inMonth && (e.key === 'Enter' || e.key === ' ')) {
                        e.preventDefault();
                        setInlineDate(c.iso);
                        if (window.innerWidth >= 640) setSelectedDate(c.iso);
                      }
                    }}
                    className={`min-h-[50px] sm:min-h-[98px] rounded-[12px] sm:rounded-[14px] p-1.5 sm:p-2 transition-all flex flex-col items-center sm:items-stretch justify-between sm:justify-start ${
                      !c.inMonth
                        ? 'bg-canvas-alt/20'
                        : isToday
                        ? 'bg-lavender-tint ring-2 ring-[#6B52D6]/65 cursor-pointer hover:bg-[#E7DFFC]'
                        : isSelected
                        ? 'bg-[#EFEAFD]/80 ring-2 ring-[#6B52D6]/40 cursor-pointer sm:bg-[#F8F3EE]/80 sm:ring-0'
                        : 'bg-[#F8F3EE]/80 cursor-pointer hover:bg-lavender-tint/55 sm:hover:-translate-y-0.5'
                    }`}
                  >
                    {c.inMonth && (
                      <>
                        <div className="flex items-center justify-center sm:justify-between w-full sm:mb-1">
                          <span className={`text-[12px] font-extrabold inline-flex w-6 h-6 items-center justify-center rounded-full ${isToday ? 'bg-[#6B52D6] text-white' : isSelected ? 'text-[#4832A8] sm:text-ink-secondary' : 'text-ink-secondary'}`}>
                            {c.day}
                          </span>
                          {combinedCount > 0 && (
                            <span className="hidden sm:inline text-[10px] font-extrabold text-ink-muted">{combinedCount}</span>
                          )}
                        </div>

                        {/* Mobile: crisp colored indicator dots (max 3 + +N) */}
                        <div className="flex sm:hidden items-center justify-center gap-1 min-h-[10px] mt-0.5">
                          {shownDots.map((color, idx) => (
                            <span
                              key={idx}
                              className="w-1.5 h-1.5 rounded-full shrink-0"
                              style={{ backgroundColor: color }}
                            />
                          ))}
                          {extraDots > 0 && (
                            <span className="text-[8.5px] font-extrabold text-[#5B43C4] leading-none">+{extraDots}</span>
                          )}
                        </div>

                        {/* Desktop: full text event & task pills */}
                        <div className="hidden sm:block space-y-1">
                          {shownEvents.map((ev) => {
                            const st = PASTEL_STYLES[ev.color || 'sky'];
                            return (
                              <div key={ev.id} className="px-1.5 py-0.5 rounded-[6px] text-[10.5px] font-bold truncate" style={{ background: st.mid, color: st.text }}>
                                {ev.title}
                              </div>
                            );
                          })}
                          {shownTasks.map((t) => (
                            <div
                              key={t.id}
                              className={`px-1.5 py-0.5 rounded-[6px] text-[10.5px] font-bold truncate ${
                                t.status === 'done'
                                  ? 'bg-mint-tint text-mint-dark line-through opacity-75'
                                  : 'bg-peach-tint text-peach-dark'
                              }`}
                            >
                              • {t.title}
                            </div>
                          ))}
                          {hiddenCount > 0 && (
                            <div className="text-[10px] font-extrabold text-[#5B43C4] pl-1">+{hiddenCount} more</div>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Mobile Selected Day Agenda Card beneath Month Grid */}
          <div className="sm:hidden clay-card p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-[15px] font-extrabold text-ink truncate">
                  {inlineDate === today ? `Today · ${formattedInlineDate}` : formattedInlineDate}
                </h3>
                <p className="text-[11.5px] font-semibold text-ink-muted">
                  {inlineDayEvents.length} {inlineDayEvents.length === 1 ? 'event' : 'events'} · {inlineDayTasks.length} {inlineDayTasks.length === 1 ? 'task' : 'tasks'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDate(inlineDate)}
                className="clay-btn-primary px-3 py-1.5 text-[12px] font-bold whitespace-nowrap shrink-0 inline-flex items-center gap-1"
              >
                <Plus size={13} /> Add for {formattedInlineDate.split(',')[1]?.trim() || 'Day'}
              </button>
            </div>

            {inlineDayEvents.length === 0 && inlineDayTasks.length === 0 ? (
              <p className="text-[12.5px] font-semibold text-ink-muted py-3 text-center bg-canvas-alt/50 rounded-[14px]">
                Nothing scheduled for this day.
              </p>
            ) : (
              <div className="space-y-2">
                {inlineDayEvents.map((ev) => {
                  const st = PASTEL_STYLES[ev.color || 'sky'];
                  return (
                    <button
                      key={ev.id}
                      type="button"
                      onClick={() => openEditEvent(ev)}
                      className="w-full text-left flex items-center gap-2.5 p-2.5 rounded-[14px] bg-canvas-alt/60 hover:bg-lavender-tint/50 transition-colors"
                    >
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: st.accent }} />
                      <div className="min-w-0 flex-1">
                        <div className="text-[13px] font-extrabold text-ink truncate">{ev.title}</div>
                        <div className="text-[11px] font-semibold text-ink-muted">
                          {ev.all_day ? 'All day' : ev.start_at.slice(11, 16)}{ev.location ? ` · ${ev.location}` : ''}
                        </div>
                      </div>
                      <StatusPill color={ev.color || 'sky'}>{ev.calendar_type}</StatusPill>
                    </button>
                  );
                })}
                {inlineDayTasks.map((t) => (
                  <div key={t.id} className="flex items-center gap-2.5 p-2.5 rounded-[14px] bg-canvas-alt/60">
                    <button
                      type="button"
                      onClick={() => void toggleTaskDone(t)}
                      aria-label="Toggle task complete"
                      className="shrink-0"
                    >
                      {t.status === 'done' ? <CheckCircle2 size={18} className="text-[#3DA56D]" /> : <Circle size={18} className="text-ink-muted" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditTask(t)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className={`text-[13px] font-extrabold truncate ${t.status === 'done' ? 'line-through text-ink-muted' : 'text-ink'}`}>{t.title}</div>
                      <div className="text-[11px] font-semibold text-ink-muted">
                        {t.category}{t.due_time ? ` · ${t.due_time}` : ''}{formatEstimate(t.estimated_minutes) ? ` · ~${formatEstimate(t.estimated_minutes)}` : ''}
                      </div>
                    </button>
                    <StatusPill color={t.status === 'done' ? 'mint' : 'peach'}>{t.priority}</StatusPill>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}

      {view === 'agenda' && (
        <div className="clay-card p-5 space-y-2.5">
          {events.length === 0 ? (
            <EmptyState icon={CalIcon} color="sky" title="No upcoming events" description="Schedule events, classes, or reminders to build your agenda." />
          ) : (
            events.map((ev) => (
              <div key={ev.id} className="flex items-center justify-between gap-3 p-3.5 rounded-[14px] bg-canvas-alt/60">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[14px] font-extrabold text-ink">{ev.title}</span>
                    <StatusPill color={ev.color || 'sky'}>{ev.calendar_type}</StatusPill>
                    {ev.recurrence_frequency && <StatusPill color="butter">{ev.recurrence_frequency}</StatusPill>}
                  </div>
                  <div className="text-[12px] text-ink-muted mt-0.5">
                    {ev.start_at.replace('T', ' ').slice(0, 16)}{ev.location ? ` · ${ev.location}` : ''}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    onClick={() => openEditEvent(ev)}
                    className="w-8 h-8 rounded-full hover:bg-lavender-tint flex items-center justify-center text-ink-secondary"
                    aria-label="Edit event"
                  >
                    <Edit3 size={15} />
                  </button>
                  <button
                    onClick={() => setDeleteTarget({ kind: 'event', id: ev.id, title: ev.title })}
                    className="w-8 h-8 rounded-full hover:bg-[#FDE6E4] flex items-center justify-center text-[#A32D27]"
                    aria-label="Delete event"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {view === 'year' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {Array.from({ length: 12 }, (_, m) => {
            const y = cursor.getFullYear();
            const mk = `${y}-${String(m + 1).padStart(2, '0')}`;
            const evCount = events.filter((e) => e.start_at.startsWith(mk)).length;
            const tCount = tasks.filter((t) => (t.due_date || '').startsWith(mk)).length;
            const monthName = new Date(y, m, 1).toLocaleDateString(undefined, { month: 'long' });
            return (
              <button
                key={m}
                onClick={() => { setCursor(new Date(y, m, 1)); setView('month'); }}
                className="clay-card clay-card-hover p-4 text-left"
              >
                <div className="text-[15px] font-extrabold text-ink">{monthName} {y}</div>
                <div className="text-[12px] text-ink-muted mt-1">{evCount} event{evCount === 1 ? '' : 's'} · {tCount} task{tCount === 1 ? '' : 's'}</div>
              </button>
            );
          })}
        </div>
      )}

      {/* Day Details Modal — View / Add / Edit / Complete / Delete everything on clicked date */}
      <Modal
        open={!!selectedDate}
        onClose={() => setSelectedDate(null)}
        title={formattedSelectedDate}
        subtitle={`${selectedDayEvents.length} event${selectedDayEvents.length === 1 ? '' : 's'} · ${selectedDayTasks.length} task${selectedDayTasks.length === 1 ? '' : 's'}`}
        maxWidth="max-w-xl"
      >
        <div className="space-y-4">
          <div className="mobile-scroll-pills">
            <button onClick={() => selectedDate && openNewEvent(selectedDate)} className="clay-btn-primary px-4 py-2 text-[12.5px] font-bold inline-flex items-center gap-1.5">
              <Plus size={14} /> Add Event
            </button>
            <button onClick={() => selectedDate && openNewTask(selectedDate)} className="clay-btn-secondary px-4 py-2 text-[12.5px] font-bold inline-flex items-center gap-1.5">
              <Plus size={14} /> Add Task
            </button>
          </div>

          {/* Events List */}
          <div>
            <h3 className="text-[13px] font-extrabold text-ink-secondary uppercase tracking-wider mb-2">Events</h3>
            {selectedDayEvents.length === 0 ? (
              <p className="text-[12.5px] text-ink-muted p-3 rounded-[12px] bg-canvas-alt/50">No events scheduled on this date.</p>
            ) : (
              <div className="space-y-2">
                {selectedDayEvents.map((ev) => (
                  <div key={ev.id} className="p-3 rounded-[14px] bg-canvas-alt/70 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[14px] font-extrabold text-ink">{ev.title}</span>
                        <StatusPill color={ev.color || 'sky'}>{ev.calendar_type}</StatusPill>
                      </div>
                      <div className="text-[11.5px] text-ink-muted mt-1 flex flex-wrap items-center gap-3">
                        <span className="inline-flex items-center gap-1">
                          <Clock size={12} /> {ev.all_day ? 'All day' : `${ev.start_at.slice(11, 16)} – ${ev.end_at.slice(11, 16)}`}
                        </span>
                        {ev.location && (
                          <span className="inline-flex items-center gap-1"><MapPin size={12} /> {ev.location}</span>
                        )}
                      </div>
                      {ev.description && <p className="text-[12px] text-ink-secondary mt-1">{ev.description}</p>}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button onClick={() => openEditEvent(ev)} className="w-8 h-8 rounded-full hover:bg-lavender-tint flex items-center justify-center text-ink-secondary" aria-label="Edit event">
                        <Edit3 size={14} />
                      </button>
                      <button onClick={() => setDeleteTarget({ kind: 'event', id: ev.id, title: ev.title })} className="w-8 h-8 rounded-full hover:bg-[#FDE6E4] flex items-center justify-center text-[#A32D27]" aria-label="Delete event">
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Tasks List */}
          <div>
            <h3 className="text-[13px] font-extrabold text-ink-secondary uppercase tracking-wider mb-2">Tasks Due</h3>
            {selectedDayTasks.length === 0 ? (
              <p className="text-[12.5px] text-ink-muted p-3 rounded-[12px] bg-canvas-alt/50">No tasks due on this date.</p>
            ) : (
              <div className="space-y-2.5">
                {selectedDayTasks.map((t) => {
                  const pColor: PastelColor = t.priority === 'urgent' || t.priority === 'high' ? 'peach' : t.priority === 'low' ? 'mint' : 'lavender';
                  const subs = t.subtasks || [];
                  const doneSubs = subs.filter((s) => s.completed).length;
                  const showAddInput = !!addingSubtaskFor[t.id];
                  const estLabel = formatEstimate(t.estimated_minutes);
                  return (
                    <div key={t.id} className="p-3 rounded-[14px] bg-canvas-alt/70 space-y-2">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-2.5 min-w-0 flex-1">
                          <button onClick={() => toggleTaskDone(t)} className="mt-0.5 shrink-0" aria-label="Toggle task complete">
                            {t.status === 'done' ? <CheckCircle2 size={18} className="text-[#3DA56D]" /> : <Circle size={18} className="text-ink-muted hover:text-[#6B52D6]" />}
                          </button>
                          <div className="min-w-0 flex-1">
                            <div className={`text-[13.5px] font-extrabold ${t.status === 'done' ? 'line-through text-ink-muted' : 'text-ink'}`}>{t.title}</div>
                            <div className="flex flex-wrap items-center gap-2 mt-1">
                              <StatusPill color={t.status === 'done' ? 'mint' : pColor}>{t.status === 'done' ? 'Done' : t.priority}</StatusPill>
                              <span className="text-[11px] font-semibold text-ink-muted">{t.category}{t.due_time ? ` · ${t.due_time}` : ''}</span>
                              {estLabel && (
                                <span className="inline-flex items-center gap-1 text-[10.5px] font-bold text-lavender-dark bg-lavender-tint/80 px-2 py-0.5 rounded-full tabular-nums">
                                  <Hourglass size={10} /> ~{estLabel}
                                </span>
                              )}
                              {subs.length > 0 && (
                                <span className="text-[10.5px] font-bold text-ink-muted tabular-nums">
                                  {doneSubs}/{subs.length} subtasks
                                </span>
                              )}
                            </div>
                            {t.description && <p className="text-[12px] text-ink-secondary mt-1">{t.description}</p>}
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => setAddingSubtaskFor((prev) => ({ ...prev, [t.id]: !prev[t.id] }))}
                            className="px-2 py-1 rounded-full text-[11px] font-bold bg-white/80 text-ink-secondary hover:bg-lavender-tint hover:text-lavender-dark transition-colors"
                          >
                            + Subtask
                          </button>
                          <button onClick={() => openEditTask(t)} className="w-8 h-8 rounded-full hover:bg-lavender-tint flex items-center justify-center text-ink-secondary" aria-label="Edit task">
                            <Edit3 size={14} />
                          </button>
                          <button onClick={() => setDeleteTarget({ kind: 'task', id: t.id, title: t.title })} className="w-8 h-8 rounded-full hover:bg-[#FDE6E4] flex items-center justify-center text-[#A32D27]" aria-label="Delete task">
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>

                      {/* Subtasks list + inline add/edit/delete */}
                      {(subs.length > 0 || showAddInput) && (
                        <div className="pl-7 space-y-1.5 pt-1 border-t border-[rgba(60,48,92,0.06)]">
                          {subs.map((s) => {
                            const isEditingSub = editingSubtaskId === s.id;
                            if (isEditingSub) {
                              return (
                                <div key={s.id} className="flex items-center gap-1.5">
                                  <input
                                    autoFocus
                                    value={editingSubtaskTitle}
                                    onChange={(e) => setEditingSubtaskTitle(e.target.value)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') {
                                        e.preventDefault();
                                        void handleSaveSubtaskEdit(s.id);
                                      } else if (e.key === 'Escape') {
                                        setEditingSubtaskId(null);
                                        setEditingSubtaskTitle('');
                                      }
                                    }}
                                    className="clay-input flex-1 px-2.5 py-1 text-[12px]"
                                    aria-label="Edit subtask title"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => void handleSaveSubtaskEdit(s.id)}
                                    className="w-6 h-6 rounded-full hover:bg-mint-tint flex items-center justify-center text-mint-dark"
                                    aria-label="Save subtask"
                                  >
                                    <Check size={13} strokeWidth={2.5} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingSubtaskId(null);
                                      setEditingSubtaskTitle('');
                                    }}
                                    className="w-6 h-6 rounded-full hover:bg-canvas-alt flex items-center justify-center text-ink-muted"
                                    aria-label="Cancel subtask edit"
                                  >
                                    <X size={13} />
                                  </button>
                                </div>
                              );
                            }

                            return (
                              <div key={s.id} className="group flex items-center justify-between gap-2 text-[12.5px] py-0.5">
                                <button
                                  type="button"
                                  onClick={() => void handleToggleSubtask(s.id, s.completed)}
                                  className="flex items-center gap-2 min-w-0 flex-1 text-left"
                                >
                                  {s.completed ? (
                                    <CheckCircle2 size={15} className="text-[#3DA56D] shrink-0" />
                                  ) : (
                                    <Circle size={15} className="text-ink-muted hover:text-[#6B52D6] shrink-0" />
                                  )}
                                  <span className={`break-words ${s.completed ? 'line-through text-ink-muted font-medium' : 'text-ink-secondary font-semibold'}`}>
                                    {s.title}
                                  </span>
                                </button>
                                <div className="flex items-center gap-0.5 shrink-0 opacity-60 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingSubtaskId(s.id);
                                      setEditingSubtaskTitle(s.title);
                                    }}
                                    className="w-6 h-6 rounded-full hover:bg-lavender-tint flex items-center justify-center text-ink-muted hover:text-lavender-dark"
                                    aria-label={`Edit subtask ${s.title}`}
                                  >
                                    <Edit3 size={12} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void handleDeleteSubtask(s.id)}
                                    className="w-6 h-6 rounded-full hover:bg-[#FDE6E4] flex items-center justify-center text-ink-muted hover:text-[#A32D27]"
                                    aria-label={`Delete subtask ${s.title}`}
                                  >
                                    <Trash2 size={12} />
                                  </button>
                                </div>
                              </div>
                            );
                          })}

                          {showAddInput && (
                            <form
                              className="flex items-center gap-2 pt-1"
                              onSubmit={(e) => {
                                e.preventDefault();
                                void handleAddSubtask(t.id);
                              }}
                            >
                              <input
                                autoFocus
                                value={newSubtaskText[t.id] || ''}
                                onChange={(e) => setNewSubtaskText((prev) => ({ ...prev, [t.id]: e.target.value }))}
                                placeholder="Add subtask..."
                                className="clay-input flex-1 px-2.5 py-1 text-[12px]"
                              />
                              <button type="submit" className="clay-btn-primary px-3 py-1 text-[11.5px] font-bold">
                                Add
                              </button>
                              <button
                                type="button"
                                onClick={() => setAddingSubtaskFor((prev) => ({ ...prev, [t.id]: false }))}
                                className="text-[11.5px] font-bold text-ink-muted hover:text-ink px-1"
                              >
                                Done
                              </button>
                            </form>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </Modal>

      <TimeBlockDayView
        date={selectedDate || inlineDate || today}
        events={events}
        tasks={tasks}
        onChanged={loadAll}
        onSlotClick={(hourStr) => {
          setTaskForm({ ...DEFAULT_TASK_FORM(selectedDate || inlineDate || today), due_time: hourStr });
          setEditingTask(null);
          setTaskModalOpen(true);
        }}
      />

      {/* Create / Edit Event Modal */}
      <Modal open={eventModalOpen} onClose={() => { setEventModalOpen(false); setEditingEvent(null); }} title={editingEvent ? 'Edit Event' : 'Schedule Event'}>
        <form onSubmit={handleSaveEvent} className="space-y-3.5">
          <div>
            <label className="block text-[12px] font-bold text-ink-secondary mb-1">Title</label>
            <input required value={eventForm.title} onChange={(e) => setEventForm({ ...eventForm, title: e.target.value })} className="clay-input w-full px-3.5 py-2.5 text-[14px]" />
          </div>
          <div>
            <label className="block text-[12px] font-bold text-ink-secondary mb-1">Description</label>
            <textarea rows={2} value={eventForm.description} onChange={(e) => setEventForm({ ...eventForm, description: e.target.value })} className="clay-input w-full px-3.5 py-2 text-[13px]" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[12px] font-bold text-ink-secondary mb-1">Date</label>
              <input type="date" required value={eventForm.start_date} onChange={(e) => setEventForm({ ...eventForm, start_date: e.target.value })} className="clay-input w-full px-3 py-2 text-[13px]" />
            </div>
            <div>
              <label className="block text-[12px] font-bold text-ink-secondary mb-1">Calendar</label>
              <select value={eventForm.calendar_type} onChange={(e) => setEventForm({ ...eventForm, calendar_type: e.target.value })} className="clay-input w-full px-3 py-2 text-[13px]">
                <option value="personal">Personal</option>
                <option value="academic">Academic</option>
                <option value="professional">Professional</option>
                <option value="custom">Custom</option>
              </select>
            </div>
          </div>
          <label className="inline-flex items-center gap-2 text-[13px] font-bold text-ink-secondary">
            <input type="checkbox" checked={eventForm.all_day} onChange={(e) => setEventForm({ ...eventForm, all_day: e.target.checked })} className="accent-[#6B52D6]" />
            All-day event
          </label>
          {!eventForm.all_day && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[12px] font-bold text-ink-secondary mb-1">Start Time</label>
                <input type="time" value={eventForm.start_time} onChange={(e) => setEventForm({ ...eventForm, start_time: e.target.value })} className="clay-input w-full px-3 py-2 text-[13px]" />
              </div>
              <div>
                <label className="block text-[12px] font-bold text-ink-secondary mb-1">End Time</label>
                <input type="time" value={eventForm.end_time} onChange={(e) => setEventForm({ ...eventForm, end_time: e.target.value })} className="clay-input w-full px-3 py-2 text-[13px]" />
              </div>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[12px] font-bold text-ink-secondary mb-1">Repeat</label>
              <select value={eventForm.recurrence_frequency} onChange={(e) => setEventForm({ ...eventForm, recurrence_frequency: e.target.value })} className="clay-input w-full px-3 py-2 text-[13px]">
                <option value="none">Does not repeat</option>
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
                <option value="yearly">Yearly</option>
              </select>
            </div>
            <div>
              <label className="block text-[12px] font-bold text-ink-secondary mb-1">Location</label>
              <input value={eventForm.location} onChange={(e) => setEventForm({ ...eventForm, location: e.target.value })} className="clay-input w-full px-3 py-2 text-[13px]" />
            </div>
          </div>
          <div>
            <label className="block text-[12px] font-bold text-ink-secondary mb-1.5">Color</label>
            <ColorPicker value={eventForm.color} onChange={(color) => setEventForm({ ...eventForm, color })} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setEventModalOpen(false)} className="clay-btn-secondary px-4 py-2 text-[13px] font-bold">Cancel</button>
            <button type="submit" className="clay-btn-primary px-5 py-2 text-[13px] font-bold">{editingEvent ? 'Update Event' : 'Save Event'}</button>
          </div>
        </form>
      </Modal>

      {/* Create / Edit Task Modal */}
      <Modal open={taskModalOpen} onClose={() => { setTaskModalOpen(false); setEditingTask(null); }} title={editingTask ? 'Edit Task' : 'Add Task'}>
        <form onSubmit={handleSaveTask} className="space-y-3.5">
          <div>
            <label className="block text-[12px] font-bold text-ink-secondary mb-1">Task Title</label>
            <input required value={taskForm.title} onChange={(e) => setTaskForm({ ...taskForm, title: e.target.value })} className="clay-input w-full px-3.5 py-2.5 text-[14px]" />
          </div>
          <div>
            <label className="block text-[12px] font-bold text-ink-secondary mb-1">Description</label>
            <textarea rows={2} value={taskForm.description} onChange={(e) => setTaskForm({ ...taskForm, description: e.target.value })} className="clay-input w-full px-3.5 py-2 text-[13px]" />
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[12px] font-bold text-ink-secondary mb-1">Status</label>
              <select value={taskForm.status} onChange={(e) => setTaskForm({ ...taskForm, status: e.target.value as Task['status'] })} className="clay-input w-full h-[38px] px-2.5 text-[13px] rounded-2xl">
                <option value="todo">To Do</option>
                <option value="in_progress">In Progress</option>
                <option value="done">Done</option>
              </select>
            </div>
            <div>
              <label className="block text-[12px] font-bold text-ink-secondary mb-1">Priority</label>
              <select value={taskForm.priority} onChange={(e) => setTaskForm({ ...taskForm, priority: e.target.value as Task['priority'] })} className="clay-input w-full h-[38px] px-2.5 text-[13px] rounded-2xl">
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>
            </div>
            <div className="col-span-2 sm:col-span-1">
              <label htmlFor="calendar-task-category-combobox" className="block text-[12px] font-bold text-ink-secondary mb-1">Category</label>
              <CategoryCombobox
                id="calendar-task-category-combobox"
                value={taskForm.category}
                onChange={(category) => setTaskForm({ ...taskForm, category })}
                existingCategories={existingTaskCategories}
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[12px] font-bold text-ink-secondary mb-1">Due Date (Reschedule)</label>
              <input type="date" value={taskForm.due_date} onChange={(e) => setTaskForm({ ...taskForm, due_date: e.target.value })} className="clay-input w-full px-3 py-2 text-[13px]" />
            </div>
            <div>
              <label className="block text-[12px] font-bold text-ink-secondary mb-1">Due Time</label>
              <input type="time" value={taskForm.due_time} onChange={(e) => setTaskForm({ ...taskForm, due_time: e.target.value })} className="clay-input w-full px-3 py-2 text-[13px]" />
            </div>
            <div>
              <label className="block text-[12px] font-bold text-ink-secondary mb-1">Est. Time (min)</label>
              <input
                type="number"
                min={1}
                max={1440}
                value={taskForm.estimated_minutes}
                onChange={(e) => setTaskForm({ ...taskForm, estimated_minutes: e.target.value })}
                placeholder="e.g., 45"
                className="clay-input w-full px-3 py-2 text-[13px] tabular-nums"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setTaskModalOpen(false)} className="clay-btn-secondary px-4 py-2 text-[13px] font-bold">Cancel</button>
            <button type="submit" className="clay-btn-primary px-5 py-2 text-[13px] font-bold">{editingTask ? 'Update Task' : 'Add Task'}</button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={!!deleteTarget}
        title={`Delete ${deleteTarget?.kind === 'event' ? 'Event' : 'Task'}`}
        message={`Permanently remove "${deleteTarget?.title}"?`}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void confirmDelete()}
      />
    </div>
  );
}
