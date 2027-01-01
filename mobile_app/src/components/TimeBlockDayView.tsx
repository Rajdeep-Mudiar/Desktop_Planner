import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  Check,
  CheckSquare,
  Clock,
  GripVertical,
  Minus,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { api, isTauri } from '@/services/api';
import { useAppStore } from '@/stores/appStore';
import {
  PASTEL_STYLES,
  type CalendarEvent,
  type PastelColor,
  type Task,
} from '@/types';
import {
  ColorPicker,
  Modal,
  SegmentedControl,
  StatusPill,
  formatDisplayDate,
} from '@/components/ui/Clay';
import { CategoryCombobox, saveTaskCategory } from '@/components/ui/CategoryCombobox';

const HOURS = Array.from({ length: 18 }, (_, i) => i + 6); // 6 AM -> 11 PM
const DURATION_PRESETS = [
  { label: '15m', minutes: 15 },
  { label: '30m', minutes: 30 },
  { label: '45m', minutes: 45 },
  { label: '1h', minutes: 60 },
  { label: '1.5h', minutes: 90 },
  { label: '2h', minutes: 120 },
];
const TASK_COLORS_KEY = 'lifeos_timeblock_task_colors';

type SlotKind = 'event' | 'task';

interface DragPayload {
  kind: SlotKind;
  id: string;
}

interface SlotFormState {
  kind: SlotKind;
  title: string;
  startTime: string;
  endTime: string;
  durationMins: number;
  category: string;
  color: PastelColor;
  notes: string;
}

function loadTaskColors(): Record<string, PastelColor> {
  try {
    const raw = localStorage.getItem(TASK_COLORS_KEY);
    return raw ? (JSON.parse(raw) as Record<string, PastelColor>) : {};
  } catch {
    return {};
  }
}

function persistTaskColors(map: Record<string, PastelColor>) {
  try {
    localStorage.setItem(TASK_COLORS_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}

function fmtHour(h: number): string {
  const hr = h > 12 ? h - 12 : h === 0 ? 12 : h;
  return `${hr}:00 ${h < 12 ? 'AM' : 'PM'}`;
}

function toMinutes(hhmm: string): number {
  const [hStr, mStr] = (hhmm || '09:00').split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 9 * 60;
  return Math.max(0, Math.min(23 * 60 + 59, h * 60 + m));
}

function fromMinutes(total: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(total)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function fmtTimeShort(hhmm: string): string {
  const mins = toMinutes(hhmm);
  const h24 = Math.floor(mins / 60);
  const m = mins % 60;
  const suffix = h24 < 12 ? 'AM' : 'PM';
  const h12 = h24 > 12 ? h24 - 12 : h24 === 0 ? 12 : h24;
  return m === 0 ? `${h12}:00 ${suffix}` : `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
}

function fmtDuration(mins: number): string {
  if (mins <= 0) return '30m';
  if (mins >= 60) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return m > 0 ? `${h}h ${m}m` : `${h}h`;
  }
  return `${mins}m`;
}

function eventDurationMins(ev: CalendarEvent): number {
  if (ev.all_day || ev.start_at.length < 16 || ev.end_at.length < 16) return 60;
  const diff = toMinutes(ev.end_at.slice(11, 16)) - toMinutes(ev.start_at.slice(11, 16));
  return diff > 0 ? diff : 60;
}

function notifyDataChanged() {
  window.dispatchEvent(new CustomEvent('lifeos-data-changed'));
}

export function TimeBlockDayView({
  date,
  events,
  tasks,
  onChanged,
  onSlotClick,
}: {
  date: string;
  events: CalendarEvent[];
  tasks: Task[];
  onChanged?: () => void | Promise<void>;
  onSlotClick?: (hourStr: string) => void;
}) {
  const { toast } = useAppStore();
  const [taskColors, setTaskColors] = useState<Record<string, PastelColor>>(() => loadTaskColors());
  const [dragOverHour, setDragOverHour] = useState<number | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);

  // Modal state for creating or editing a slot
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<
    | { kind: 'event'; item: CalendarEvent }
    | { kind: 'task'; item: Task }
    | null
  >(null);
  const [form, setForm] = useState<SlotFormState>({
    kind: 'event',
    title: '',
    startTime: '09:00',
    endTime: '10:00',
    durationMins: 60,
    category: 'Personal',
    color: 'lavender',
    notes: '',
  });
  const [saving, setSaving] = useState(false);
  const titleInputRef = useRef<HTMLInputElement | null>(null);

  // Inline drag-to-resize state
  const resizeStateRef = useRef<{
    kind: SlotKind;
    id: string;
    startX: number;
    baseMins: number;
  } | null>(null);
  const [resizePreview, setResizePreview] = useState<{ id: string; mins: number } | null>(null);

  useEffect(() => {
    if (modalOpen) {
      window.setTimeout(() => titleInputRef.current?.focus(), 40);
    }
  }, [modalOpen]);

  const setTaskColor = (taskId: string, color: PastelColor | null) => {
    setTaskColors((prev) => {
      const next = { ...prev };
      if (color) next[taskId] = color;
      else delete next[taskId];
      persistTaskColors(next);
      return next;
    });
  };

  const dayEvents = useMemo(
    () => events.filter((e) => e.start_at.slice(0, 10) === date),
    [events, date],
  );
  const dayTasks = useMemo(
    () => tasks.filter((t) => t.due_date === date),
    [tasks, date],
  );
  const allDayEvents = useMemo(
    () =>
      dayEvents.filter(
        (e) =>
          e.all_day ||
          e.start_at.length < 16 ||
          Number(e.start_at.slice(11, 13)) < 6,
      ),
    [dayEvents],
  );
  const unscheduledTasks = useMemo(
    () =>
      dayTasks.filter(
        (t) => !t.due_time || Number(t.due_time.slice(0, 2)) < 6,
      ),
    [dayTasks],
  );
  const existingTaskCategories = useMemo(
    () => tasks.map((t) => t.category).filter(Boolean),
    [tasks],
  );

  const refreshAll = async () => {
    notifyDataChanged();
    if (onChanged) await onChanged();
  };

  const openAddSlot = (hourStr: string) => {
    if (!isTauri() && onSlotClick) {
      onSlotClick(hourStr);
      return;
    }
    const startMins = toMinutes(hourStr);
    const endTime = fromMinutes(startMins + 60);
    setEditing(null);
    setForm({
      kind: 'event',
      title: '',
      startTime: hourStr,
      endTime,
      durationMins: 60,
      category: 'Personal',
      color: 'lavender',
      notes: '',
    });
    setModalOpen(true);
  };

  const openEditEvent = (ev: CalendarEvent) => {
    const startTime = ev.start_at.length >= 16 ? ev.start_at.slice(11, 16) : '09:00';
    const dur = eventDurationMins(ev);
    const endTime = fromMinutes(toMinutes(startTime) + dur);
    setEditing({ kind: 'event', item: ev });
    setForm({
      kind: 'event',
      title: ev.title,
      startTime,
      endTime,
      durationMins: dur,
      category: ev.calendar_type || 'personal',
      color: (ev.color || 'lavender') as PastelColor,
      notes: ev.description || '',
    });
    setModalOpen(true);
  };

  const openEditTask = (tk: Task) => {
    const startTime = tk.due_time && tk.due_time.length >= 5 ? tk.due_time.slice(0, 5) : '09:00';
    const dur = tk.estimated_minutes && tk.estimated_minutes > 0 ? tk.estimated_minutes : 30;
    const endTime = fromMinutes(toMinutes(startTime) + dur);
    setEditing({ kind: 'task', item: tk });
    setForm({
      kind: 'task',
      title: tk.title,
      startTime,
      endTime,
      durationMins: dur,
      category: tk.category || 'Personal',
      color: taskColors[tk.id] || 'sky',
      notes: tk.description || tk.notes || '',
    });
    setModalOpen(true);
  };

  const applyDuration = (mins: number) => {
    const clamped = Math.max(15, Math.min(480, mins));
    setForm((prev) => ({
      ...prev,
      durationMins: clamped,
      endTime: fromMinutes(toMinutes(prev.startTime) + clamped),
    }));
  };

  const handleStartTimeChange = (val: string) => {
    setForm((prev) => ({
      ...prev,
      startTime: val,
      endTime: fromMinutes(toMinutes(val) + prev.durationMins),
    }));
  };

  const handleEndTimeChange = (val: string) => {
    setForm((prev) => {
      const diff = toMinutes(val) - toMinutes(prev.startTime);
      return {
        ...prev,
        endTime: val,
        durationMins: diff > 0 ? diff : prev.durationMins,
      };
    });
  };

  const handleKindChange = (nextKind: SlotKind) => {
    setForm((prev) => ({
      ...prev,
      kind: nextKind,
      color:
        prev.color === 'lavender' && nextKind === 'task'
          ? 'sky'
          : prev.color === 'sky' && nextKind === 'event'
            ? 'lavender'
            : prev.color,
    }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = form.title.trim();
    if (!title) {
      toast('Please enter a title for the slot', 'error');
      return;
    }
    if (!isTauri()) {
      toast('Connect desktop/mobile storage to save changes', 'info');
      setModalOpen(false);
      return;
    }
    setSaving(true);
    try {
      const startMins = toMinutes(form.startTime);
      const rawEndMins = toMinutes(form.endTime);
      const finalDuration = rawEndMins > startMins ? rawEndMins - startMins : Math.max(15, form.durationMins);
      const finalEndTime = fromMinutes(startMins + finalDuration);
      const cleanCategory = saveTaskCategory(form.category.trim() || 'Personal');

      const eventPayload = {
        title,
        description: form.notes.trim(),
        calendar_type: cleanCategory.toLowerCase() === 'personal' ? 'personal' : cleanCategory,
        color: form.color,
        start_at: `${date}T${form.startTime}:00`,
        end_at: `${date}T${finalEndTime}:00`,
        all_day: false,
        location: editing?.kind === 'event' ? editing.item.location || '' : '',
        recurrence_frequency: editing?.kind === 'event' ? editing.item.recurrence_frequency || 'none' : 'none',
      };

      const taskPayload = {
        title,
        description: form.notes.trim(),
        priority: editing?.kind === 'task' ? editing.item.priority : 'medium',
        category: cleanCategory,
        due_date: date,
        due_time: form.startTime,
        estimated_minutes: finalDuration,
        status: editing?.kind === 'task' ? editing.item.status : 'todo',
        goal_id: editing?.kind === 'task' ? editing.item.goal_id || null : null,
        project_id: editing?.kind === 'task' ? editing.item.project_id || null : null,
        tags: editing?.kind === 'task' ? editing.item.tags || [] : [],
      };

      if (!editing) {
        if (form.kind === 'event') {
          await api('create_event', { input: eventPayload });
          toast(`Event "${title}" added!`);
        } else {
          const newId = await api<string>('create_task', { input: taskPayload });
          if (newId && form.color !== 'sky') setTaskColor(newId, form.color);
          toast(`Task "${title}" added!`);
        }
      } else if (editing.kind === form.kind) {
        if (form.kind === 'event') {
          await api('update_event', { id: editing.item.id, input: eventPayload });
          toast(`Event "${title}" updated!`);
        } else {
          await api('update_task', { id: editing.item.id, input: taskPayload });
          setTaskColor(editing.item.id, form.color === 'sky' ? null : form.color);
          toast(`Task "${title}" updated!`);
        }
      } else {
        // Switched between Event <-> Task
        if (form.kind === 'task') {
          const newId = await api<string>('create_task', { input: taskPayload });
          await api('delete_event', { id: editing.item.id });
          if (newId && form.color !== 'sky') setTaskColor(newId, form.color);
          toast(`Moved "${title}" to Tasks!`);
        } else {
          await api('create_event', { input: eventPayload });
          await api('delete_task', { id: editing.item.id });
          setTaskColor(editing.item.id, null);
          toast(`Moved "${title}" to Events!`);
        }
      }

      setModalOpen(false);
      setEditing(null);
      await refreshAll();
    } catch (err) {
      toast(String(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const deleteEventWithUndo = async (ev: CalendarEvent) => {
    if (!isTauri()) return;
    try {
      await api('delete_event', { id: ev.id });
      await refreshAll();
      toast(`Deleted "${ev.title}"`, 'info', {
        label: 'Undo',
        onClick: async () => {
          try {
            await api('create_event', {
              input: {
                title: ev.title,
                description: ev.description || '',
                calendar_type: ev.calendar_type || 'personal',
                color: ev.color || 'lavender',
                start_at: ev.start_at,
                end_at: ev.end_at,
                all_day: !!ev.all_day,
                location: ev.location || '',
                reminder_minutes: ev.reminder_minutes ?? null,
                recurrence_frequency: ev.recurrence_frequency || 'none',
              },
            });
            await refreshAll();
            toast(`Restored "${ev.title}"`);
          } catch (err) {
            toast(String(err), 'error');
          }
        },
      });
    } catch (err) {
      toast(String(err), 'error');
    }
  };

  const deleteTaskWithUndo = async (tk: Task) => {
    if (!isTauri()) return;
    const savedColor = taskColors[tk.id] || null;
    try {
      await api('delete_task', { id: tk.id });
      setTaskColor(tk.id, null);
      await refreshAll();
      toast(`Deleted "${tk.title}"`, 'info', {
        label: 'Undo',
        onClick: async () => {
          try {
            const restoredId = await api<string>('create_task', {
              input: {
                title: tk.title,
                description: tk.description || '',
                priority: tk.priority,
                category: tk.category || 'Personal',
                due_date: tk.due_date || date,
                due_time: tk.due_time || null,
                estimated_minutes: tk.estimated_minutes ?? null,
                status: tk.status,
                goal_id: tk.goal_id || null,
                project_id: tk.project_id || null,
                tags: tk.tags || [],
              },
            });
            if (restoredId && savedColor) setTaskColor(restoredId, savedColor);
            await refreshAll();
            toast(`Restored "${tk.title}"`);
          } catch (err) {
            toast(String(err), 'error');
          }
        },
      });
    } catch (err) {
      toast(String(err), 'error');
    }
  };

  const handleDeleteFromModal = async () => {
    if (!editing) return;
    const target = editing;
    setModalOpen(false);
    setEditing(null);
    if (target.kind === 'event') await deleteEventWithUndo(target.item);
    else await deleteTaskWithUndo(target.item);
  };

  const toggleTaskDone = async (tk: Task) => {
    if (!isTauri()) return;
    try {
      await api('set_task_status', {
        id: tk.id,
        status: tk.status === 'done' ? 'todo' : 'done',
      });
      await refreshAll();
    } catch (err) {
      toast(String(err), 'error');
    }
  };

  const handleDropOnHour = async (targetHour: number, raw: string) => {
    setDragOverHour(null);
    setDraggingId(null);
    if (!raw || !isTauri()) return;
    let payload: DragPayload;
    try {
      payload = JSON.parse(raw) as DragPayload;
    } catch {
      return;
    }
    const hh = String(targetHour).padStart(2, '0');
    try {
      if (payload.kind === 'event') {
        const ev = dayEvents.find((x) => x.id === payload.id);
        if (!ev) return;
        const oldStart = ev.start_at.length >= 16 ? ev.start_at.slice(11, 16) : '09:00';
        const mm = oldStart.slice(3, 5);
        const dur = eventDurationMins(ev);
        const newStart = `${hh}:${mm}`;
        const newEnd = fromMinutes(toMinutes(newStart) + dur);
        if (!ev.all_day && ev.start_at.slice(11, 16) === newStart) return;
        await api('update_event', {
          id: ev.id,
          input: {
            title: ev.title,
            description: ev.description || '',
            calendar_type: ev.calendar_type || 'personal',
            color: ev.color || 'lavender',
            start_at: `${date}T${newStart}:00`,
            end_at: `${date}T${newEnd}:00`,
            all_day: false,
            location: ev.location || '',
            reminder_minutes: ev.reminder_minutes ?? null,
            recurrence_frequency: ev.recurrence_frequency || 'none',
          },
        });
        toast(`Moved "${ev.title}" to ${fmtTimeShort(newStart)}`);
      } else {
        const tk = dayTasks.find((x) => x.id === payload.id);
        if (!tk) return;
        const mm = tk.due_time && tk.due_time.length >= 5 ? tk.due_time.slice(3, 5) : '00';
        const newTime = `${hh}:${mm}`;
        if (tk.due_time === newTime) return;
        await api('update_task', {
          id: tk.id,
          input: {
            title: tk.title,
            description: tk.description || '',
            priority: tk.priority,
            category: tk.category || 'Personal',
            due_date: date,
            due_time: newTime,
            estimated_minutes: tk.estimated_minutes ?? null,
            status: tk.status,
            goal_id: tk.goal_id || null,
            project_id: tk.project_id || null,
            tags: tk.tags || [],
          },
        });
        toast(`Moved "${tk.title}" to ${fmtTimeShort(newTime)}`);
      }
      await refreshAll();
    } catch (err) {
      toast(String(err), 'error');
    }
  };

  const startResize = (
    e: React.PointerEvent,
    kind: SlotKind,
    id: string,
    baseMins: number,
  ) => {
    e.stopPropagation();
    e.preventDefault();
    resizeStateRef.current = { kind, id, startX: e.clientX, baseMins };
    setResizePreview({ id, mins: baseMins });

    const onMove = (ev: PointerEvent) => {
      if (!resizeStateRef.current) return;
      const dx = ev.clientX - resizeStateRef.current.startX;
      const deltaSteps = Math.round(dx / 24);
      const nextMins = Math.max(15, Math.min(480, resizeStateRef.current.baseMins + deltaSteps * 15));
      setResizePreview({ id: resizeStateRef.current.id, mins: nextMins });
    };

    const onUp = async (ev: PointerEvent) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      const st = resizeStateRef.current;
      resizeStateRef.current = null;
      if (!st) {
        setResizePreview(null);
        return;
      }
      const dx = ev.clientX - st.startX;
      const nextMins = Math.max(15, Math.min(480, st.baseMins + Math.round(dx / 24) * 15));
      setResizePreview(null);
      if (nextMins === st.baseMins || !isTauri()) return;
      try {
        if (st.kind === 'event') {
          const item = dayEvents.find((x) => x.id === st.id);
          if (!item) return;
          const startTime = item.start_at.length >= 16 ? item.start_at.slice(11, 16) : '09:00';
          const endTime = fromMinutes(toMinutes(startTime) + nextMins);
          await api('update_event', {
            id: item.id,
            input: {
              title: item.title,
              description: item.description || '',
              calendar_type: item.calendar_type || 'personal',
              color: item.color || 'lavender',
              start_at: `${date}T${startTime}:00`,
              end_at: `${date}T${endTime}:00`,
              all_day: false,
              location: item.location || '',
              reminder_minutes: item.reminder_minutes ?? null,
              recurrence_frequency: item.recurrence_frequency || 'none',
            },
          });
          toast(`Resized "${item.title}" to ${fmtDuration(nextMins)}`);
        } else {
          const item = dayTasks.find((x) => x.id === st.id);
          if (!item) return;
          await api('update_task', {
            id: item.id,
            input: {
              title: item.title,
              description: item.description || '',
              priority: item.priority,
              category: item.category || 'Personal',
              due_date: item.due_date || date,
              due_time: item.due_time || null,
              estimated_minutes: nextMins,
              status: item.status,
              goal_id: item.goal_id || null,
              project_id: item.project_id || null,
              tags: item.tags || [],
            },
          });
          toast(`Updated "${item.title}" estimate to ${fmtDuration(nextMins)}`);
        }
        await refreshAll();
      } catch (err) {
        toast(String(err), 'error');
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const renderEventChip = (ev: CalendarEvent) => {
    const color = (ev.color || 'lavender') as PastelColor;
    const st = PASTEL_STYLES[color] || PASTEL_STYLES.lavender;
    const dur = resizePreview?.id === ev.id ? resizePreview.mins : eventDurationMins(ev);
    const showTime = !ev.all_day && ev.start_at.length >= 16;
    const timeLabel = showTime ? fmtDuration(dur) : 'All day';

    return (
      <div
        key={ev.id}
        draggable
        onDragStart={(e) => {
          e.dataTransfer.setData('text/plain', JSON.stringify({ kind: 'event', id: ev.id } satisfies DragPayload));
          e.dataTransfer.effectAllowed = 'move';
          setDraggingId(ev.id);
        }}
        onDragEnd={() => {
          setDraggingId(null);
          setDragOverHour(null);
        }}
        onClick={() => openEditEvent(ev)}
        title={ev.description ? `${ev.title} — ${ev.description}` : `Click to edit · Drag to reschedule`}
        className={`group relative flex items-center gap-1.5 pl-1.5 pr-1.5 py-1 rounded-[10px] text-[11.5px] font-extrabold cursor-pointer select-none max-w-full transition-all hover:shadow-sm ${
          draggingId === ev.id ? 'opacity-45 scale-[0.98]' : ''
        }`}
        style={{ backgroundColor: st.tint, color: st.text }}
      >
        <GripVertical size={11} className="hidden sm:block opacity-35 group-hover:opacity-75 shrink-0 cursor-grab" />
        <span
          className="w-1.5 h-1.5 rounded-full shrink-0"
          style={{ backgroundColor: st.accent }}
        />
        <span className="truncate max-w-[180px] sm:max-w-[240px]">{ev.title}</span>
        <span
          className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-white/70 shrink-0 tabular-nums"
          style={{ color: st.text }}
        >
          {timeLabel}
        </span>
        {ev.calendar_type && ev.calendar_type !== 'personal' && (
          <span className="hidden md:inline text-[10px] font-bold opacity-70 capitalize shrink-0">
            · {ev.calendar_type}
          </span>
        )}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            void deleteEventWithUndo(ev);
          }}
          aria-label={`Delete ${ev.title}`}
          title="Delete slot"
          className="w-4 h-4 rounded-full flex items-center justify-center opacity-70 sm:opacity-0 sm:group-hover:opacity-100 hover:bg-black/10 transition-opacity shrink-0"
        >
          <X size={11} />
        </button>
        {showTime && (
          <span
            onPointerDown={(e) => startResize(e, 'event', ev.id, eventDurationMins(ev))}
            title="Drag horizontally to adjust duration"
            className="hidden sm:block absolute -right-0.5 top-1 bottom-1 w-1.5 rounded-r cursor-ew-resize opacity-0 group-hover:opacity-60"
            style={{ backgroundColor: st.accent }}
          />
        )}
      </div>
    );
  };

  const renderTaskChip = (tk: Task) => {
    const color = taskColors[tk.id] || 'sky';
    const st = PASTEL_STYLES[color] || PASTEL_STYLES.sky;
    const isDone = tk.status === 'done';
    const baseDur = tk.estimated_minutes && tk.estimated_minutes > 0 ? tk.estimated_minutes : 30;
    const dur = resizePreview?.id === tk.id ? resizePreview.mins : baseDur;

    return (
      <div
        key={tk.id}
        draggable
        onDragStart={(e) => {
          e.dataTransfer.setData('text/plain', JSON.stringify({ kind: 'task', id: tk.id } satisfies DragPayload));
          e.dataTransfer.effectAllowed = 'move';
          setDraggingId(tk.id);
        }}
        onDragEnd={() => {
          setDraggingId(null);
          setDragOverHour(null);
        }}
        onClick={() => openEditTask(tk)}
        title={tk.description ? `${tk.title} — ${tk.description}` : `Click to edit · Drag to reschedule`}
        className={`group relative flex items-center gap-1.5 pl-1.5 pr-1.5 py-1 rounded-[10px] text-[11.5px] font-bold cursor-pointer select-none max-w-full transition-all hover:shadow-sm ${
          isDone ? 'opacity-60' : ''
        } ${draggingId === tk.id ? 'opacity-45 scale-[0.98]' : ''}`}
        style={{ backgroundColor: st.tint, color: st.text }}
      >
        <GripVertical size={11} className="hidden sm:block opacity-35 group-hover:opacity-75 shrink-0 cursor-grab" />
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            void toggleTaskDone(tk);
          }}
          aria-label={isDone ? `Mark ${tk.title} incomplete` : `Mark ${tk.title} complete`}
          className="w-4 h-4 rounded-[5px] flex items-center justify-center shrink-0 transition-colors border"
          style={{
            backgroundColor: isDone ? st.accent : 'rgba(255,255,255,0.85)',
            borderColor: st.accent,
            color: '#fff',
          }}
        >
          {isDone && <Check size={10} strokeWidth={3} />}
        </button>
        <span className={`truncate max-w-[180px] sm:max-w-[240px] ${isDone ? 'line-through' : ''}`}>
          {tk.title}
        </span>
        {(tk.estimated_minutes || resizePreview?.id === tk.id) && (
          <span
            className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-white/70 shrink-0 tabular-nums"
            style={{ color: st.text }}
          >
            {fmtDuration(dur)}
          </span>
        )}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            void deleteTaskWithUndo(tk);
          }}
          aria-label={`Delete ${tk.title}`}
          title="Delete slot"
          className="w-4 h-4 rounded-full flex items-center justify-center opacity-70 sm:opacity-0 sm:group-hover:opacity-100 hover:bg-black/10 transition-opacity shrink-0"
        >
          <X size={11} />
        </button>
        <span
          onPointerDown={(e) => startResize(e, 'task', tk.id, baseDur)}
          title="Drag horizontally to adjust duration"
          className="hidden sm:block absolute -right-0.5 top-1 bottom-1 w-1.5 rounded-r cursor-ew-resize opacity-0 group-hover:opacity-60"
          style={{ backgroundColor: st.accent }}
        />
      </div>
    );
  };

  return (
    <div className="clay-card p-4 sm:p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Clock size={16} className="text-[#6B52D6] shrink-0" />
          <h3 className="text-[15.5px] font-extrabold text-ink truncate">
            Time-Blocking Timeline · {formatDisplayDate(date)}
          </h3>
        </div>
        <div className="flex items-center gap-2 text-[11px] font-bold">
          <span className="hidden lg:inline text-[11px] font-semibold text-ink-muted mr-1">
            Drag to move · Resize right edge
          </span>
          <StatusPill color="lavender">{dayEvents.length} {dayEvents.length === 1 ? 'event' : 'events'}</StatusPill>
          <StatusPill color="sky">{dayTasks.length} {dayTasks.length === 1 ? 'task' : 'tasks'}</StatusPill>
        </div>
      </div>

      {(allDayEvents.length > 0 || unscheduledTasks.length > 0) && (
        <div className="rounded-[14px] bg-canvas-alt/65 px-3 py-2 flex flex-wrap items-center gap-1.5">
          <span className="text-[10.5px] font-extrabold uppercase tracking-wider text-ink-muted mr-1 shrink-0">
            Anytime
          </span>
          {allDayEvents.map(renderEventChip)}
          {unscheduledTasks.map(renderTaskChip)}
        </div>
      )}

      <div className="space-y-1 max-h-[520px] overflow-y-auto pr-1">
        {HOURS.map((h) => {
          const hh = String(h).padStart(2, '0');
          const slotEvents = dayEvents.filter(
            (e) => !e.all_day && e.start_at.length >= 16 && e.start_at.slice(11, 13) === hh,
          );
          const slotTasks = dayTasks.filter(
            (t) => t.due_time && t.due_time.slice(0, 2) === hh,
          );
          const count = slotEvents.length + slotTasks.length;
          const isOver = dragOverHour === h;

          return (
            <div
              key={h}
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                if (dragOverHour !== h) setDragOverHour(h);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                  setDragOverHour((prev) => (prev === h ? null : prev));
                }
              }}
              onDrop={(e) => {
                e.preventDefault();
                const raw = e.dataTransfer.getData('text/plain');
                void handleDropOnHour(h, raw);
              }}
              className={`flex items-start gap-2.5 min-h-[42px] border-t border-[rgba(60,48,92,0.06)] pt-1 rounded-[12px] px-1 transition-colors ${
                isOver ? 'bg-lavender-tint/60 ring-2 ring-dashed ring-[#6B52D6]/45' : ''
              }`}
            >
              <span className="w-16 text-[11px] font-bold text-ink-muted shrink-0 tabular-nums pt-1">
                {fmtHour(h)}
              </span>
              <div className="flex-1 min-w-0 flex flex-wrap items-center gap-1.5 pb-1">
                {slotEvents.map(renderEventChip)}
                {slotTasks.map(renderTaskChip)}
                {count >= 2 && (
                  <StatusPill color="peach" className="text-[10px]">
                    Busy
                  </StatusPill>
                )}
                <button
                  type="button"
                  onClick={() => openAddSlot(`${hh}:00`)}
                  className="px-2 py-0.5 rounded-full text-[10.5px] font-bold text-ink-muted/75 hover:bg-canvas-alt hover:text-[#6B52D6] inline-flex items-center gap-0.5 shrink-0 transition-colors"
                >
                  <Plus size={10} /> Slot
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Add / Edit Time Slot Modal */}
      <Modal
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditing(null);
        }}
        title={editing ? (editing.kind === 'event' ? 'Edit Event Slot' : 'Edit Task Slot') : 'Add Time Slot'}
        subtitle={formatDisplayDate(date)}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleSave} className="space-y-3.5">
          <div>
            <label className="block text-[12px] font-bold text-ink-secondary mb-1">Type</label>
            <SegmentedControl
              value={form.kind}
              onChange={handleKindChange}
              fullWidth
              options={[
                { id: 'event', label: 'Event', icon: Calendar },
                { id: 'task', label: 'Task', icon: CheckSquare },
              ]}
            />
          </div>

          <div>
            <label className="block text-[12px] font-bold text-ink-secondary mb-1">Title</label>
            <input
              ref={titleInputRef}
              required
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder={form.kind === 'event' ? 'e.g., Team standup, Study block' : 'e.g., Finish OS lab report'}
              className="clay-input w-full px-3.5 py-2.5 text-[14px]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[12px] font-bold text-ink-secondary mb-1">Start Time</label>
              <input
                type="time"
                required
                value={form.startTime}
                onChange={(e) => handleStartTimeChange(e.target.value)}
                className="clay-input w-full px-3 py-2 text-[13px] font-mono"
              />
            </div>
            <div>
              <label className="block text-[12px] font-bold text-ink-secondary mb-1">End Time</label>
              <input
                type="time"
                required
                value={form.endTime}
                onChange={(e) => handleEndTimeChange(e.target.value)}
                className="clay-input w-full px-3 py-2 text-[13px] font-mono"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-[12px] font-bold text-ink-secondary">
                Duration ({fmtDuration(form.durationMins)})
              </label>
              <div className="inline-flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => applyDuration(form.durationMins - 15)}
                  aria-label="Decrease duration 15 minutes"
                  className="w-6 h-6 rounded-full bg-canvas-alt hover:bg-lavender-tint text-ink-secondary flex items-center justify-center"
                >
                  <Minus size={11} />
                </button>
                <button
                  type="button"
                  onClick={() => applyDuration(form.durationMins + 15)}
                  aria-label="Increase duration 15 minutes"
                  className="w-6 h-6 rounded-full bg-canvas-alt hover:bg-lavender-tint text-ink-secondary flex items-center justify-center"
                >
                  <Plus size={11} />
                </button>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {DURATION_PRESETS.map((p) => {
                const active = form.durationMins === p.minutes;
                return (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => applyDuration(p.minutes)}
                    className={`px-2.5 py-1 rounded-full text-[11.5px] font-bold transition-colors ${
                      active
                        ? 'bg-[#6B52D6] text-white shadow-sm'
                        : 'bg-canvas-alt text-ink-secondary hover:bg-lavender-tint hover:text-lavender-dark'
                    }`}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-[12px] font-bold text-ink-secondary mb-1">
              Category / Tag (optional)
            </label>
            <CategoryCombobox
              value={form.category}
              onChange={(val) => setForm({ ...form, category: val })}
              existingCategories={existingTaskCategories}
              placeholder="e.g., Personal, GATE, Work"
            />
          </div>

          <div>
            <label className="block text-[12px] font-bold text-ink-secondary mb-1.5">Color</label>
            <ColorPicker
              value={form.color}
              onChange={(c) => setForm({ ...form, color: c })}
            />
          </div>

          <div>
            <label className="block text-[12px] font-bold text-ink-secondary mb-1">
              Quick Notes (optional)
            </label>
            <textarea
              rows={2}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              placeholder="Links, prep steps, reminders..."
              className="clay-input w-full px-3.5 py-2 text-[13px] resize-none"
            />
          </div>

          <div className="flex items-center justify-between gap-2 pt-2">
            {editing ? (
              <button
                type="button"
                onClick={() => void handleDeleteFromModal()}
                className="px-3.5 py-2 rounded-full text-[12.5px] font-bold bg-[#FDE6E4] text-[#A32D27] hover:bg-[#FBD1CC] inline-flex items-center gap-1.5 transition-colors"
              >
                <Trash2 size={13} /> Delete
              </button>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setModalOpen(false);
                  setEditing(null);
                }}
                className="clay-btn-secondary px-4 py-2 text-[12.5px] font-bold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="clay-btn-primary px-5 py-2 text-[12.5px] font-bold disabled:opacity-60"
              >
                {saving ? 'Saving...' : 'Save'}
              </button>
            </div>
          </div>
        </form>
      </Modal>
    </div>
  );
}
