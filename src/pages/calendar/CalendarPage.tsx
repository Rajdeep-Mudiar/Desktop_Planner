import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus, Trash2, Calendar as CalIcon } from 'lucide-react';
import { api, isTauri, todayStr } from '@/services/api';
import { useAppStore } from '@/stores/appStore';
import { PASTEL_STYLES, type CalendarEvent, type PastelColor, type Task } from '@/types';
import { ColorPicker, EmptyState, Modal, PageHeader, StatusPill } from '@/components/ui/Clay';

export default function CalendarPage() {
  const { toast } = useAppStore();
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [view, setView] = useState<'month' | 'agenda' | 'year'>('month');
  const [cursor, setCursor] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    title: '',
    description: '',
    calendar_type: 'personal',
    color: 'sky' as PastelColor,
    start_date: todayStr(),
    start_time: '10:00',
    end_time: '11:00',
    all_day: false,
    location: '',
    recurrence_frequency: 'none',
  });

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
  }, [loadAll]);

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

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api('create_event', {
        input: {
          title: form.title,
          description: form.description,
          calendar_type: form.calendar_type,
          color: form.color,
          start_at: form.all_day ? `${form.start_date}T00:00:00` : `${form.start_date}T${form.start_time}:00`,
          end_at: form.all_day ? `${form.start_date}T23:59:59` : `${form.start_date}T${form.end_time}:00`,
          all_day: form.all_day,
          location: form.location,
          recurrence_frequency: form.recurrence_frequency,
        },
      });
      toast('Event scheduled!');
      setModalOpen(false);
      setForm({ ...form, title: '', description: '', location: '' });
      await loadAll();
      window.dispatchEvent(new CustomEvent('lifeos-data-changed'));
    } catch (err) {
      toast(String(err), 'error');
    }
  };

  const today = todayStr();

  return (
    <div className="space-y-5 max-w-[1440px] mx-auto">
      <PageHeader
        title="Calendar"
        subtitle="Events, recurring series, and task deadlines in one place"
        actions={
          <>
            <div className="flex bg-canvas-alt p-1 rounded-full">
              {(['month', 'agenda', 'year'] as const).map((v) => (
                <button key={v} onClick={() => setView(v)} className={`px-3 py-1 rounded-full text-[12px] font-extrabold capitalize ${view === v ? 'bg-white text-[#5B43C4] shadow-sm' : 'text-ink-muted'}`}>
                  {v}
                </button>
              ))}
            </div>
            <button onClick={() => setModalOpen(true)} className="clay-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-bold">
              <Plus size={16} /> New Event
            </button>
          </>
        }
      />

      {view === 'month' && (
        <div className="clay-card p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-[18px] font-extrabold text-ink">
              {cursor.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
            </h2>
            <div className="flex items-center gap-2">
              <button onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1))} className="w-8 h-8 rounded-full bg-canvas-alt flex items-center justify-center"><ChevronLeft size={16} /></button>
              <button onClick={() => { const d = new Date(); setCursor(new Date(d.getFullYear(), d.getMonth(), 1)); }} className="clay-btn-secondary px-3 py-1 text-[12px] font-bold">Today</button>
              <button onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1))} className="w-8 h-8 rounded-full bg-canvas-alt flex items-center justify-center"><ChevronRight size={16} /></button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-2 mb-2 text-center text-[11.5px] font-extrabold text-ink-muted">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => <div key={d}>{d}</div>)}
          </div>
          <div className="grid grid-cols-7 gap-2">
            {monthGrid.map((c, i) => {
              const dayEvents = c.iso ? events.filter((e) => e.start_at.slice(0, 10) === c.iso) : [];
              const dayTasks = c.iso ? tasks.filter((t) => t.due_date === c.iso && t.status !== 'done') : [];
              const isToday = c.iso === today;
              return (
                <div
                  key={i}
                  className={`min-h-[92px] rounded-[14px] p-2 transition-colors ${!c.inMonth ? 'bg-canvas-alt/30' : isToday ? 'bg-lavender-tint ring-2 ring-[#6B52D6]/60' : 'bg-canvas-alt/55 hover:bg-canvas-alt'}`}
                >
                  {c.inMonth && (
                    <>
                      <button
                        onClick={() => {
                          setForm({ ...form, start_date: c.iso });
                          setModalOpen(true);
                        }}
                        className={`text-[12px] font-extrabold mb-1 inline-flex w-6 h-6 items-center justify-center rounded-full ${isToday ? 'bg-[#6B52D6] text-white' : 'text-ink-secondary hover:bg-white'}`}
                      >
                        {c.day}
                      </button>
                      <div className="space-y-1">
                        {dayEvents.slice(0, 2).map((ev) => {
                          const st = PASTEL_STYLES[ev.color || 'sky'];
                          return (
                            <div key={ev.id} className="px-1.5 py-0.5 rounded-[6px] text-[10.5px] font-bold truncate" style={{ background: st.mid, color: st.text }}>
                              {ev.title}
                            </div>
                          );
                        })}
                        {dayTasks.slice(0, 2).map((t) => (
                          <div key={t.id} className="px-1.5 py-0.5 rounded-[6px] text-[10.5px] font-bold truncate bg-peach-tint text-peach-dark">
                            • {t.title}
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {view === 'agenda' && (
        <div className="clay-card p-5 space-y-2.5">
          {events.length === 0 ? (
            <EmptyState icon={CalIcon} color="sky" title="No upcoming events" description="Schedule events, classes, or reminders to build your agenda." />
          ) : (
            events.map((ev) => (
              <div key={ev.id} className="flex items-center justify-between gap-3 p-3.5 rounded-[14px] bg-canvas-alt/60">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-[14px] font-extrabold text-ink">{ev.title}</span>
                    <StatusPill color={ev.color || 'sky'}>{ev.calendar_type}</StatusPill>
                    {ev.recurrence_frequency && <StatusPill color="butter">{ev.recurrence_frequency}</StatusPill>}
                  </div>
                  <div className="text-[12px] text-ink-muted mt-0.5">
                    {ev.start_at.replace('T', ' ').slice(0, 16)}{ev.location ? ` · ${ev.location}` : ''}
                  </div>
                </div>
                <button
                  onClick={async () => {
                    await api('delete_event', { id: ev.id });
                    toast('Event removed');
                    await loadAll();
                  }}
                  className="w-8 h-8 rounded-full hover:bg-[#FDE6E4] flex items-center justify-center text-[#A32D27]"
                  aria-label="Delete event"
                >
                  <Trash2 size={15} />
                </button>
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
            const count = events.filter((e) => e.start_at.startsWith(mk)).length;
            const monthName = new Date(y, m, 1).toLocaleDateString(undefined, { month: 'long' });
            return (
              <button
                key={m}
                onClick={() => { setCursor(new Date(y, m, 1)); setView('month'); }}
                className="clay-card clay-card-hover p-4 text-left"
              >
                <div className="text-[15px] font-extrabold text-ink">{monthName} {y}</div>
                <div className="text-[12px] text-ink-muted mt-1">{count} scheduled event{count === 1 ? '' : 's'}</div>
              </button>
            );
          })}
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Schedule Event">
        <form onSubmit={handleCreate} className="space-y-3.5">
          <div>
            <label className="block text-[12px] font-bold text-ink-secondary mb-1">Title</label>
            <input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="clay-input w-full px-3.5 py-2.5 text-[14px]" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[12px] font-bold text-ink-secondary mb-1">Date</label>
              <input type="date" required value={form.start_date} onChange={(e) => setForm({ ...form, start_date: e.target.value })} className="clay-input w-full px-3 py-2 text-[13px]" />
            </div>
            <div>
              <label className="block text-[12px] font-bold text-ink-secondary mb-1">Calendar</label>
              <select value={form.calendar_type} onChange={(e) => setForm({ ...form, calendar_type: e.target.value })} className="clay-input w-full px-3 py-2 text-[13px]">
                <option value="personal">Personal</option>
                <option value="academic">Academic</option>
                <option value="professional">Professional</option>
                <option value="custom">Custom</option>
              </select>
            </div>
          </div>
          <label className="inline-flex items-center gap-2 text-[13px] font-bold text-ink-secondary">
            <input type="checkbox" checked={form.all_day} onChange={(e) => setForm({ ...form, all_day: e.target.checked })} className="accent-[#6B52D6]" />
            All-day event
          </label>
          {!form.all_day && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[12px] font-bold text-ink-secondary mb-1">Start Time</label>
                <input type="time" value={form.start_time} onChange={(e) => setForm({ ...form, start_time: e.target.value })} className="clay-input w-full px-3 py-2 text-[13px]" />
              </div>
              <div>
                <label className="block text-[12px] font-bold text-ink-secondary mb-1">End Time</label>
                <input type="time" value={form.end_time} onChange={(e) => setForm({ ...form, end_time: e.target.value })} className="clay-input w-full px-3 py-2 text-[13px]" />
              </div>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[12px] font-bold text-ink-secondary mb-1">Repeat</label>
              <select value={form.recurrence_frequency} onChange={(e) => setForm({ ...form, recurrence_frequency: e.target.value })} className="clay-input w-full px-3 py-2 text-[13px]">
                <option value="none">Does not repeat</option>
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
                <option value="yearly">Yearly</option>
              </select>
            </div>
            <div>
              <label className="block text-[12px] font-bold text-ink-secondary mb-1">Location</label>
              <input value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} className="clay-input w-full px-3 py-2 text-[13px]" />
            </div>
          </div>
          <div>
            <label className="block text-[12px] font-bold text-ink-secondary mb-1.5">Color</label>
            <ColorPicker value={form.color} onChange={(color) => setForm({ ...form, color })} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="clay-btn-secondary px-4 py-2 text-[13px] font-bold">Cancel</button>
            <button type="submit" className="clay-btn-primary px-5 py-2 text-[13px] font-bold">Save Event</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
