import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  Clock,
  GripVertical,
  Play,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { Task, TaskSubtask } from '@/types';

export const COLLAPSED_SUBTASKS_STORAGE_KEY = 'lifeos_collapsed_subtasks';
const SUBTASK_EST_PRESETS = [
  { label: '15m', minutes: 15 },
  { label: '30m', minutes: 30 },
  { label: '45m', minutes: 45 },
  { label: '1h', minutes: 60 },
];

export function formatSubtaskEstimate(mins?: number | null): string | null {
  if (!mins || mins <= 0) return null;
  if (mins >= 60) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return m > 0 ? `${h}h ${m}m` : `${h}h`;
  }
  return `${mins}m`;
}

export function loadCollapsedSubtasks(): Record<string, boolean> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(COLLAPSED_SUBTASKS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, boolean>) : {};
  } catch {
    return {};
  }
}

export function saveCollapsedSubtasks(map: Record<string, boolean>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(COLLAPSED_SUBTASKS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    /* ignore storage errors */
  }
}

export function getSubtasksEstimateSum(subtasks: TaskSubtask[]): number {
  return subtasks.reduce((acc, s) => acc + (s.estimated_minutes && s.estimated_minutes > 0 ? s.estimated_minutes : 0), 0);
}

interface SubtaskMetaBarProps {
  task: Task;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onSyncParentEstimate: (totalMinutes: number) => void;
}

export function SubtaskMetaBar({
  task,
  collapsed,
  onToggleCollapse,
  onSyncParentEstimate,
}: SubtaskMetaBarProps) {
  const prefersReducedMotion = useReducedMotion();
  const total = task.subtasks.length;
  if (total === 0) return null;

  const doneCount = task.subtasks.filter((s) => s.completed).length;
  const pct = Math.round((doneCount / total) * 100);
  const allDone = doneCount === total;
  const sumMins = getSubtasksEstimateSum(task.subtasks);
  const showSync = sumMins > 0 && task.estimated_minutes !== sumMins;

  return (
    <div className="inline-flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={onToggleCollapse}
        aria-expanded={!collapsed}
        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#EFEAFD] text-[#4832A8] hover:bg-[#E4DCFB] transition-colors"
      >
        {collapsed ? <ChevronRight size={12} strokeWidth={2.5} /> : <ChevronDown size={12} strokeWidth={2.5} />}
        <span>
          {total} {total === 1 ? 'subtask' : 'subtasks'}
        </span>
      </button>

      <div className="inline-flex items-center gap-1.5" title={`${doneCount} of ${total} subtasks completed (${pct}%)`}>
        <span
          className={`px-1.5 py-0.5 rounded-full text-[10.5px] font-extrabold tabular-nums ${
            allDone ? 'bg-[#E6F6EC] text-[#1F6B43]' : 'bg-canvas-alt text-ink-secondary'
          }`}
        >
          {doneCount}/{total}
        </span>
        <div
          className="w-16 h-1.5 rounded-full overflow-hidden bg-[#EFEAFD]"
          style={{ boxShadow: 'inset 0 1px 2px rgba(74,58,112,0.12)' }}
        >
          <motion.div
            initial={false}
            animate={{ width: `${pct}%` }}
            transition={prefersReducedMotion ? { duration: 0 } : { duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            className="h-full rounded-full"
            style={{
              background: allDone
                ? 'linear-gradient(90deg, #4FB981, #2E9560)'
                : 'linear-gradient(90deg, #9A84E3, #6B52D6)',
            }}
          />
        </div>
      </div>

      {showSync && (
        <button
          type="button"
          onClick={() => onSyncParentEstimate(sumMins)}
          title={`Subtasks total ${formatSubtaskEstimate(sumMins)}. Click to update parent task Est. Time.`}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-[#FEF3D4] text-[#7A5205] hover:bg-[#FDE6AA] transition-colors tabular-nums"
        >
          <Clock size={10} />
          Sync {formatSubtaskEstimate(sumMins)}
        </button>
      )}
    </div>
  );
}

interface SubtaskSectionProps {
  task: Task;
  expanded: boolean;
  showInput: boolean;
  draft: string;
  onDraftChange: (value: string) => void;
  onAddOne: (taskId: string, title: string) => Promise<void>;
  onAddMany: (taskId: string, titles: string[]) => Promise<void>;
  onToggle: (task: Task, subtask: TaskSubtask) => Promise<boolean>;
  onUpdateTitle: (subtaskId: string, title: string) => Promise<void>;
  onSetEstimate: (subtaskId: string, minutes: number | null) => Promise<void>;
  onReorder: (taskId: string, orderedIds: string[]) => Promise<void>;
  onPromote: (subtask: TaskSubtask) => Promise<void>;
  onDelete: (subtaskId: string) => Promise<void>;
  onStartFocus: (task: Task, subtask: TaskSubtask) => void;
  onMarkParentDone: (task: Task) => Promise<void>;
  autoFocusTrigger?: number;
}

export function SubtaskSection({
  task,
  expanded,
  showInput,
  draft,
  onDraftChange,
  onAddOne,
  onAddMany,
  onToggle,
  onUpdateTitle,
  onSetEstimate,
  onReorder,
  onPromote,
  onDelete,
  onStartFocus,
  onMarkParentDone,
  autoFocusTrigger,
}: SubtaskSectionProps) {
  const prefersReducedMotion = useReducedMotion();
  const addInputRef = useRef<HTMLInputElement>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [estPickerId, setEstPickerId] = useState<string | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const [xpPop, setXpPop] = useState<Record<string, number>>({});
  const [promptVisible, setPromptVisible] = useState(false);

  useEffect(() => {
    if (autoFocusTrigger && expanded && showInput) {
      window.setTimeout(() => addInputRef.current?.focus(), 40);
    }
  }, [autoFocusTrigger, expanded, showInput]);

  useEffect(() => {
    if (task.status === 'done' || task.subtasks.some((s) => !s.completed)) {
      setPromptVisible(false);
    }
  }, [task.status, task.subtasks]);

  const commitEdit = async (sub: TaskSubtask) => {
    const trimmed = editingTitle.trim();
    setEditingId(null);
    if (!trimmed || trimmed === sub.title) return;
    await onUpdateTitle(sub.id, trimmed);
  };

  const handleToggleRow = async (sub: TaskSubtask) => {
    const willComplete = !sub.completed;
    const awarded = await onToggle(task, sub);
    if (willComplete && awarded) {
      const stamp = Date.now();
      setXpPop((prev) => ({ ...prev, [sub.id]: stamp }));
      window.setTimeout(() => {
        setXpPop((prev) => {
          if (prev[sub.id] !== stamp) return prev;
          const next = { ...prev };
          delete next[sub.id];
          return next;
        });
      }, 950);
    }
    if (willComplete && task.status !== 'done') {
      const remainingAfter = task.subtasks.filter((s) => s.id !== sub.id && !s.completed).length;
      if (remainingAfter === 0) {
        setPromptVisible(true);
      }
    }
  };

  const handleDrop = async (targetId: string) => {
    const sourceId = draggingId;
    setDraggingId(null);
    setDragOverId(null);
    if (!sourceId || sourceId === targetId) return;
    const currentIds = task.subtasks.map((s) => s.id);
    const fromIdx = currentIds.indexOf(sourceId);
    const toIdx = currentIds.indexOf(targetId);
    if (fromIdx === -1 || toIdx === -1) return;
    const nextIds = [...currentIds];
    const [moved] = nextIds.splice(fromIdx, 1);
    nextIds.splice(toIdx, 0, moved);
    await onReorder(task.id, nextIds);
  };

  const handlePaste = async (e: React.ClipboardEvent<HTMLInputElement>) => {
    const text = e.clipboardData.getData('text');
    if (!text.includes('\n')) return;
    const lines = text
      .split(/\r?\n/)
      .map((line) => line.replace(/^[-*•]\s+|\d+[.)]\s+/, '').trim())
      .filter(Boolean);
    if (lines.length < 2) return;
    e.preventDefault();
    onDraftChange('');
    await onAddMany(task.id, lines);
    addInputRef.current?.focus();
  };

  const shouldShowBody = expanded && (task.subtasks.length > 0 || showInput);

  return (
    <AnimatePresence initial={false}>
      {shouldShowBody && (
        <motion.div
          key="subtask-body"
          initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: 'auto' }}
          exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
          transition={prefersReducedMotion ? { duration: 0 } : { duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
          className="overflow-hidden"
        >
          {/* Soft vertical connector line aligned beneath the parent checkbox */}
          <div className="mt-2.5 ml-[10px] pl-4 border-l-2 border-[#E3DAF5] space-y-1">
            <AnimatePresence initial={false}>
              {task.subtasks.map((s) => {
                const isEditing = editingId === s.id;
                const estLabel = formatSubtaskEstimate(s.estimated_minutes);
                const isDragOver = dragOverId === s.id && draggingId !== s.id;
                const hasXpPop = Boolean(xpPop[s.id]);

                return (
                  <motion.div
                    key={s.id}
                    layout={!prefersReducedMotion}
                    initial={prefersReducedMotion ? false : { opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, x: -8 }}
                    transition={prefersReducedMotion ? { duration: 0 } : { duration: 0.16 }}
                    draggable={!isEditing}
                    onDragStart={(e) => {
                      const dt = (e as unknown as React.DragEvent).dataTransfer;
                      if (dt) {
                        dt.effectAllowed = 'move';
                        dt.setData('text/x-lifeos-subtask', s.id);
                      }
                      setDraggingId(s.id);
                    }}
                    onDragOver={(e) => {
                      if (!draggingId || draggingId === s.id) return;
                      e.preventDefault();
                      setDragOverId(s.id);
                    }}
                    onDragLeave={() => {
                      if (dragOverId === s.id) setDragOverId(null);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      void handleDrop(s.id);
                    }}
                    onDragEnd={() => {
                      setDraggingId(null);
                      setDragOverId(null);
                    }}
                    className={`relative rounded-xl transition-colors ${
                      isDragOver ? 'border-t-2 border-[#6B52D6]' : ''
                    } ${draggingId === s.id ? 'opacity-50' : ''}`}
                  >
                    <div className="group flex items-center justify-between gap-2 px-2 py-1.5 rounded-xl hover:bg-[#F7F3FB] transition-colors">
                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        {/* Drag Handle */}
                        <span
                          title="Drag to reorder"
                          className="cursor-grab active:cursor-grabbing text-ink-muted/60 hover:text-[#6B52D6] opacity-40 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity shrink-0 -ml-1"
                        >
                          <GripVertical size={13} />
                        </span>

                        {/* Checkbox + floating +5 XP pop */}
                        <div className="relative shrink-0">
                          <button
                            type="button"
                            onClick={() => void handleToggleRow(s)}
                            aria-label={s.completed ? `Mark "${s.title}" incomplete` : `Complete "${s.title}"`}
                            className="flex items-center justify-center"
                          >
                            {s.completed ? (
                              <CheckCircle2 size={16} className="text-[#3DA56D]" />
                            ) : (
                              <Circle size={16} className="text-ink-muted hover:text-[#6B52D6]" />
                            )}
                          </button>

                          <AnimatePresence>
                            {hasXpPop && (
                              <motion.span
                                key={xpPop[s.id]}
                                initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 2, scale: 0.7 }}
                                animate={prefersReducedMotion ? { opacity: 1 } : { opacity: [0, 1, 1, 0], y: -24, scale: 1 }}
                                exit={{ opacity: 0 }}
                                transition={prefersReducedMotion ? { duration: 0.3 } : { duration: 0.9, ease: 'easeOut' }}
                                className="pointer-events-none absolute -top-2 left-1/2 -translate-x-1/2 z-20 whitespace-nowrap px-1.5 py-0.5 rounded-full bg-[#FEF3D4] text-[#7A5205] text-[10px] font-extrabold shadow-sm"
                              >
                                +5 XP
                              </motion.span>
                            )}
                          </AnimatePresence>
                        </div>

                        {/* Title / Inline Editor */}
                        {isEditing ? (
                          <input
                            autoFocus
                            value={editingTitle}
                            onChange={(e) => setEditingTitle(e.target.value)}
                            onBlur={() => void commitEdit(s)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                void commitEdit(s);
                              } else if (e.key === 'Escape') {
                                e.preventDefault();
                                e.stopPropagation();
                                setEditingId(null);
                              }
                            }}
                            aria-label="Edit subtask title"
                            className="clay-input flex-1 min-w-0 px-2 py-0.5 text-[12.5px] font-semibold"
                          />
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(s.id);
                              setEditingTitle(s.title);
                            }}
                            title="Click to edit subtask"
                            className={`text-left text-[12.5px] truncate transition-colors ${
                              s.completed
                                ? 'line-through text-ink-muted font-medium'
                                : 'text-ink-secondary font-semibold hover:text-ink'
                            }`}
                          >
                            {s.title}
                          </button>
                        )}
                      </div>

                      {/* Right side: Estimate badge + hover actions */}
                      <div className="flex items-center gap-1 shrink-0">
                        {estLabel ? (
                          <button
                            type="button"
                            onClick={() => setEstPickerId(estPickerId === s.id ? null : s.id)}
                            title="Change time estimate"
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10.5px] font-bold bg-[#EFEAFD] text-[#4832A8] hover:bg-[#E1D8FA] tabular-nums transition-colors"
                          >
                            <Clock size={10} />
                            {estLabel}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setEstPickerId(estPickerId === s.id ? null : s.id)}
                            title="Add time estimate"
                            aria-label={`Set estimate for ${s.title}`}
                            className="w-6 h-6 rounded-full flex items-center justify-center text-ink-muted hover:text-[#5B43C4] hover:bg-[#EFEAFD] opacity-60 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 transition-all"
                          >
                            <Clock size={12} />
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => onStartFocus(task, s)}
                          title={`Start Focus Mode for "${s.title}"`}
                          aria-label={`Start Focus Mode for ${s.title}`}
                          className="w-6 h-6 rounded-full flex items-center justify-center text-ink-muted hover:text-[#1F6B43] hover:bg-[#E6F6EC] opacity-70 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 transition-all"
                        >
                          <Play size={11} className="ml-0.5" fill="currentColor" />
                        </button>

                        <button
                          type="button"
                          onClick={() => void onPromote(s)}
                          title="Promote to standalone task"
                          aria-label={`Promote ${s.title} to task`}
                          className="w-6 h-6 rounded-full flex items-center justify-center text-ink-muted hover:text-[#5B43C4] hover:bg-[#EFEAFD] opacity-60 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 transition-all"
                        >
                          <ArrowUpRight size={13} />
                        </button>

                        <button
                          type="button"
                          onClick={() => void onDelete(s.id)}
                          title="Delete subtask"
                          aria-label={`Delete subtask ${s.title}`}
                          className="w-6 h-6 rounded-full flex items-center justify-center text-ink-muted hover:text-[#A32D27] hover:bg-[#FDE6E4] opacity-60 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 transition-all"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </div>

                    {/* Inline Estimate Picker */}
                    <AnimatePresence>
                      {estPickerId === s.id && (
                        <motion.div
                          initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: 'auto' }}
                          exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
                          transition={{ duration: 0.14 }}
                          className="overflow-hidden"
                        >
                          <div className="flex flex-wrap items-center gap-1.5 px-7 pb-1.5 pt-0.5">
                            <span className="text-[10.5px] font-bold text-ink-muted">Est:</span>
                            {SUBTASK_EST_PRESETS.map((p) => {
                              const active = s.estimated_minutes === p.minutes;
                              return (
                                <button
                                  key={p.minutes}
                                  type="button"
                                  onClick={() => {
                                    void onSetEstimate(s.id, active ? null : p.minutes);
                                    setEstPickerId(null);
                                  }}
                                  className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold transition-colors ${
                                    active
                                      ? 'bg-[#6B52D6] text-white'
                                      : 'bg-canvas-alt text-ink-secondary hover:bg-[#EFEAFD] hover:text-[#4832A8]'
                                  }`}
                                >
                                  {p.label}
                                </button>
                              );
                            })}
                            {s.estimated_minutes ? (
                              <button
                                type="button"
                                onClick={() => {
                                  void onSetEstimate(s.id, null);
                                  setEstPickerId(null);
                                }}
                                className="px-2 py-0.5 rounded-full text-[10.5px] font-bold text-[#8D2E55] bg-[#FCE8F0] hover:bg-[#FAD6E5] transition-colors"
                              >
                                Clear
                              </button>
                            ) : null}
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </motion.div>
                );
              })}
            </AnimatePresence>

            {/* All Subtasks Complete Prompt */}
            <AnimatePresence>
              {promptVisible && task.status !== 'done' && (
                <motion.div
                  initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: -4, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -4, scale: 0.98 }}
                  transition={{ duration: 0.18 }}
                  className="mt-1.5 flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-2xl bg-[#E6F6EC] text-[#1F6B43]"
                >
                  <span className="inline-flex items-center gap-1.5 text-[12px] font-bold min-w-0">
                    <Sparkles size={13} className="shrink-0" />
                    <span className="truncate">
                      All subtasks done! Mark &ldquo;{task.title}&rdquo; complete?
                    </span>
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setPromptVisible(false);
                        void onMarkParentDone(task);
                      }}
                      className="px-2.5 py-1 rounded-full bg-[#1F6B43] text-white text-[11px] font-bold hover:bg-[#175534] transition-colors"
                    >
                      Mark complete
                    </button>
                    <button
                      type="button"
                      onClick={() => setPromptVisible(false)}
                      className="px-2 py-1 rounded-full text-[11px] font-bold text-[#1F6B43] hover:bg-white/60 transition-colors"
                    >
                      Dismiss
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Quick Entry Input (keeps focus + multi-line bulk paste) */}
            {showInput && (
              <form
                className="flex items-center gap-2 pt-1"
                onSubmit={async (e) => {
                  e.preventDefault();
                  const txt = draft.trim();
                  if (!txt) return;
                  onDraftChange('');
                  await onAddOne(task.id, txt);
                  addInputRef.current?.focus();
                }}
              >
                <input
                  ref={addInputRef}
                  value={draft}
                  onChange={(e) => onDraftChange(e.target.value)}
                  onPaste={(e) => void handlePaste(e)}
                  placeholder="Add subtask... (paste multiple lines to bulk add)"
                  className="clay-input px-2.5 py-1 text-[12px] w-full max-w-xs"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11.5px] font-bold bg-[#EFEAFD] text-[#5B43C4] hover:bg-[#E2D9FA] transition-colors shrink-0"
                >
                  <Plus size={12} strokeWidth={2.5} /> Add
                </button>
              </form>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
