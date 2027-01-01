import React from 'react';
import { Clock, Plus } from 'lucide-react';
import type { CalendarEvent, Task } from '@/types';
import { StatusPill, formatDisplayDate } from '@/components/ui/Clay';

const HOURS = Array.from({ length: 18 }, (_, i) => i + 6); // 6 AM -> 11 PM

function fmtHour(h: number): string {
  const hr = h > 12 ? h - 12 : h;
  return `${hr}:00 ${h < 12 ? 'AM' : 'PM'}`;
}

export function TimeBlockDayView({
  date,
  events,
  tasks,
  onSlotClick,
}: {
  date: string;
  events: CalendarEvent[];
  tasks: Task[];
  onSlotClick: (hourStr: string) => void;
}) {
  const dayEvents = events.filter((e) => e.start_at.slice(0, 10) === date);
  const dayTasks = tasks.filter((t) => t.due_date === date);

  return (
    <div className="clay-card p-4 sm:p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Clock size={16} className="text-[#6B52D6]" />
          <h3 className="text-[15.5px] font-extrabold text-ink">Time-Blocking Timeline · {formatDisplayDate(date)}</h3>
        </div>
        <div className="flex items-center gap-2 text-[11px] font-bold">
          <StatusPill color="lavender">{dayEvents.length} events</StatusPill>
          <StatusPill color="sky">{dayTasks.length} tasks</StatusPill>
        </div>
      </div>

      <div className="space-y-1 max-h-[520px] overflow-y-auto pr-1">
        {HOURS.map((h) => {
          const hh = String(h).padStart(2, '0');
          const slotEvents = dayEvents.filter((e) => e.start_at.slice(11, 13) === hh);
          const slotTasks = dayTasks.filter((t) => (t.due_time || '').slice(0, 2) === hh);
          const count = slotEvents.length + slotTasks.length;
          return (
            <div key={h} className="flex items-start gap-2.5 min-h-[40px] border-t border-[rgba(60,48,92,0.06)] pt-1">
              <span className="w-16 text-[11px] font-bold text-ink-muted shrink-0 tabular-nums pt-1">
                {fmtHour(h)}
              </span>
              <div className="flex-1 min-w-0 flex flex-wrap gap-1.5 pb-1">
                {slotEvents.map((ev) => (
                  <div key={ev.id} className="px-2.5 py-1 rounded-[10px] bg-lavender-tint text-lavender-dark text-[11.5px] font-extrabold">
                    {ev.title}
                  </div>
                ))}
                {slotTasks.map((tk) => (
                  <div key={tk.id} className={`px-2.5 py-1 rounded-[10px] bg-sky-tint text-sky-dark text-[11.5px] font-bold ${tk.status === 'done' ? 'line-through opacity-60' : ''}`}>
                    {tk.title}{tk.estimated_minutes ? ` · ${tk.estimated_minutes}m` : ''}
                  </div>
                ))}
                {count >= 2 && <StatusPill color="peach" className="text-[10px]">Busy</StatusPill>}
                <button
                  type="button"
                  onClick={() => onSlotClick(`${hh}:00`)}
                  className="px-2 py-0.5 rounded-full text-[10.5px] font-bold text-ink-muted/70 hover:bg-canvas-alt hover:text-[#6B52D6] inline-flex items-center gap-0.5"
                >
                  <Plus size={10} /> Slot
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
