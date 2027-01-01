import React, { useMemo, useState } from 'react';
import { BatteryLow, BatteryMedium, Flame, Grid2x2, Layers, Plus, Repeat, Trash2, Zap } from 'lucide-react';
import { api, todayStr } from '@/services/api';
import {
  DEFAULT_CHECKLIST_TEMPLATES,
  useSyncedList,
  uid,
  type ChecklistTemplate,
  type RecurringRule,
} from '@/services/extraStore';
import { useAppStore } from '@/stores/appStore';
import type { Task } from '@/types';
import { SegmentedControl, StatusPill } from '@/components/ui/Clay';

export function TasksExtrasPanel({
  tasks,
  onReload,
}: {
  tasks: Task[];
  onReload: () => void;
}) {
  const { toast } = useAppStore();
  const [panel, setPanel] = useState<'none' | 'matrix' | 'energy' | 'templates' | 'recurring'>('none');
  const [energy, setEnergy] = useState<'low' | 'medium' | 'high'>('low');
  const [templates] = useSyncedList<ChecklistTemplate>('ext_templates_json', DEFAULT_CHECKLIST_TEMPLATES);
  const [rules, saveRules] = useSyncedList<RecurringRule>('ext_recurring_rules_json', []);
  const [rTitle, setRTitle] = useState('');
  const [rFreq, setRFreq] = useState<RecurringRule['frequency']>('daily');

  const today = todayStr();
  const openTasks = useMemo(() => tasks.filter((t) => t.status !== 'done'), [tasks]);

  const quadrants = useMemo(() => {
    const isUrgent = (t: Task) => Boolean(t.due_date && t.due_date <= today) || t.priority === 'urgent';
    const isImportant = (t: Task) => t.priority === 'high' || t.priority === 'urgent';
    return {
      doNow: openTasks.filter((t) => isUrgent(t) && isImportant(t)),
      schedule: openTasks.filter((t) => !isUrgent(t) && isImportant(t)),
      delegate: openTasks.filter((t) => isUrgent(t) && !isImportant(t)),
      drop: openTasks.filter((t) => !isUrgent(t) && !isImportant(t)),
    };
  }, [openTasks, today]);

  const energyTasks = useMemo(() => {
    if (energy === 'low') return openTasks.filter((t) => (t.estimated_minutes ?? 25) <= 25 && t.priority !== 'urgent');
    if (energy === 'medium') return openTasks.filter((t) => (t.estimated_minutes ?? 30) <= 60);
    return openTasks.filter((t) => t.priority === 'high' || t.priority === 'urgent' || (t.estimated_minutes ?? 0) >= 45);
  }, [openTasks, energy]);

  const runTemplate = async (tpl: ChecklistTemplate) => {
    try {
      for (const item of tpl.items) {
        await api('create_task', {
          input: { title: item, category: tpl.category, priority: 'medium', due_date: today, status: 'todo' },
        });
      }
      toast(`Created ${tpl.items.length} tasks from "${tpl.name}"!`);
      onReload();
      window.dispatchEvent(new CustomEvent('lifeos-data-changed'));
    } catch (err) {
      toast(String(err), 'error');
    }
  };

  const spawnRule = async (r: RecurringRule) => {
    try {
      await api('create_task', {
        input: {
          title: r.title,
          category: r.category,
          priority: r.priority,
          due_date: today,
          estimated_minutes: r.estimated_minutes ?? null,
          status: 'todo',
        },
      });
      await saveRules(rules.map((x) => (x.id === r.id ? { ...x, last_spawned_date: today } : x)));
      toast(`Spawned "${r.title}" for today!`);
      onReload();
      window.dispatchEvent(new CustomEvent('lifeos-data-changed'));
    } catch (err) {
      toast(String(err), 'error');
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-nowrap overflow-x-auto no-scrollbar items-center gap-1.5 pr-4 sm:pr-0">
        {[
          { id: 'matrix', label: 'Eisenhower Matrix', icon: Grid2x2 },
          { id: 'energy', label: 'Energy Picker', icon: Zap },
          { id: 'templates', label: 'Templates', icon: Layers },
          { id: 'recurring', label: 'Recurring', icon: Repeat },
        ].map((btn) => {
          const Icon = btn.icon;
          const active = panel === btn.id;
          return (
            <button
              key={btn.id}
              type="button"
              onClick={() => setPanel(active ? 'none' : (btn.id as typeof panel))}
              className={`px-3 py-1.5 rounded-full text-[11.5px] font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                active ? 'bg-lavender-tint text-lavender-dark' : 'clay-btn-secondary text-ink-secondary'
              }`}
            >
              <Icon size={13} /> {btn.label}
            </button>
          );
        })}
      </div>

      {panel === 'matrix' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {[
            { label: 'Do Now (Urgent & Important)', list: quadrants.doNow, bg: '#FDE6E4', text: '#A32D27' },
            { label: 'Schedule (Important)', list: quadrants.schedule, bg: '#EFEAFD', text: '#4832A8' },
            { label: 'Quick / Delegate (Urgent)', list: quadrants.delegate, bg: '#FEF3D4', text: '#7A5205' },
            { label: 'Someday / Drop', list: quadrants.drop, bg: '#E6F6EC', text: '#1F6B43' },
          ].map((q) => (
            <div key={q.label} className="rounded-[18px] p-3.5 space-y-2" style={{ background: q.bg }}>
              <div className="flex items-center justify-between text-[12px] font-extrabold" style={{ color: q.text }}>
                <span>{q.label}</span>
                <span>{q.list.length}</span>
              </div>
              {q.list.length === 0 ? (
                <div className="text-[11.5px] opacity-70" style={{ color: q.text }}>Clear!</div>
              ) : (
                <div className="space-y-1 max-h-36 overflow-y-auto">
                  {q.list.map((t) => (
                    <div key={t.id} className="bg-white/80 rounded-[10px] px-2.5 py-1.5 text-[12px] font-bold text-ink truncate">
                      {t.title}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {panel === 'energy' && (
        <div className="clay-card p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[13px] font-extrabold text-ink">How&apos;s your energy right now?</span>
            <SegmentedControl
              value={energy}
              onChange={setEnergy}
              size="sm"
              options={[
                { id: 'low', label: 'Low', icon: BatteryLow },
                { id: 'medium', label: 'Medium', icon: BatteryMedium },
                { id: 'high', label: 'High Focus', icon: Flame },
              ]}
            />
          </div>
          {energyTasks.length === 0 ? (
            <p className="text-[12px] text-ink-muted">No matching open tasks for this energy level.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {energyTasks.slice(0, 8).map((t) => (
                <StatusPill key={t.id} color={energy === 'low' ? 'mint' : energy === 'medium' ? 'sky' : 'peach'} className="text-[11.5px] py-1">
                  {t.title}{t.estimated_minutes ? ` · ${t.estimated_minutes}m` : ''}
                </StatusPill>
              ))}
            </div>
          )}
        </div>
      )}

      {panel === 'templates' && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {templates.map((tpl) => (
            <div key={tpl.id} className="clay-card p-4 space-y-2 flex flex-col justify-between">
              <div>
                <div className="text-[13.5px] font-extrabold text-ink">{tpl.name}</div>
                <ul className="text-[11.5px] text-ink-muted mt-1 space-y-0.5 list-disc pl-4">
                  {tpl.items.map((it) => <li key={it}>{it}</li>)}
                </ul>
              </div>
              <button type="button" onClick={() => void runTemplate(tpl)} className="clay-btn-primary py-1.5 text-[12px] font-bold mt-2">
                Use Template
              </button>
            </div>
          ))}
        </div>
      )}

      {panel === 'recurring' && (
        <div className="clay-card p-4 space-y-3">
          <form
            className="flex flex-wrap gap-2"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!rTitle.trim()) return;
              await saveRules([
                ...rules,
                { id: uid('rr'), title: rTitle.trim(), category: 'Personal', priority: 'medium', frequency: rFreq, last_spawned_date: '' },
              ]);
              setRTitle('');
              toast('Recurring task rule saved!');
            }}
          >
            <input required value={rTitle} onChange={(e) => setRTitle(e.target.value)} placeholder="Repeating task title..." className="clay-input flex-1 min-w-[160px] h-9 px-3 text-[12.5px]" />
            <select value={rFreq} onChange={(e) => setRFreq(e.target.value as RecurringRule['frequency'])} className="clay-input h-9 px-2.5 text-[12px] font-bold">
              <option value="daily">Daily</option>
              <option value="weekdays">Weekdays</option>
              <option value="weekly">Weekly</option>
              <option value="monthly">Monthly</option>
            </select>
            <button type="submit" className="clay-btn-primary h-9 px-3.5 text-[12px] font-bold inline-flex items-center gap-1">
              <Plus size={13} /> Add Rule
            </button>
          </form>
          {rules.length === 0 ? (
            <p className="text-[12px] text-ink-muted">Add repeating tasks and spawn today&apos;s copy in one tap.</p>
          ) : (
            <div className="space-y-1.5">
              {rules.map((r) => (
                <div key={r.id} className="p-2.5 rounded-[12px] bg-canvas-alt/65 flex items-center justify-between gap-2 text-[12.5px]">
                  <div className="min-w-0">
                    <span className="font-extrabold text-ink truncate">{r.title}</span>
                    <StatusPill color="lavender" className="text-[10px] ml-2 capitalize">{r.frequency}</StatusPill>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button type="button" onClick={() => void spawnRule(r)} className="clay-btn-secondary px-2.5 py-1 text-[11px] font-bold">
                      {r.last_spawned_date === today ? 'Spawn Again' : 'Spawn Today'}
                    </button>
                    <button type="button" onClick={() => void saveRules(rules.filter((x) => x.id !== r.id))} className="text-ink-muted hover:text-[#A32D27]">
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
