import React, { useMemo, useState } from 'react';
import { BatteryLow, BatteryMedium, Edit3, Flame, Layers, Plus, Repeat, Trash2, Zap } from 'lucide-react';
import { api, todayStr } from '@/services/api';
import {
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
  const [panel, setPanel] = useState<'none' | 'energy' | 'templates' | 'recurring'>('none');
  const [energy, setEnergy] = useState<'low' | 'medium' | 'high'>('low');

  const [templates, saveTemplates] = useSyncedList<ChecklistTemplate>('ext_templates_json', []);
  const [tplName, setTplName] = useState('');
  const [tplCategory, setTplCategory] = useState('Personal');
  const [tplItemsText, setTplItemsText] = useState('');
  const [editingTplId, setEditingTplId] = useState<string | null>(null);

  const [rules, saveRules] = useSyncedList<RecurringRule>('ext_recurring_rules_json', []);
  const [rTitle, setRTitle] = useState('');
  const [rFreq, setRFreq] = useState<RecurringRule['frequency']>('daily');

  const today = todayStr();
  const openTasks = useMemo(() => tasks.filter((t) => t.status !== 'done'), [tasks]);

  const energyTasks = useMemo(() => {
    if (energy === 'low') return openTasks.filter((t) => (t.estimated_minutes ?? 25) <= 25 && t.priority !== 'urgent');
    if (energy === 'medium') return openTasks.filter((t) => (t.estimated_minutes ?? 30) <= 60);
    return openTasks.filter((t) => t.priority === 'high' || t.priority === 'urgent' || (t.estimated_minutes ?? 0) >= 45);
  }, [openTasks, energy]);

  const resetTemplateForm = () => {
    setTplName('');
    setTplCategory('Personal');
    setTplItemsText('');
    setEditingTplId(null);
  };

  const handleSaveTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = tplName.trim();
    const items = tplItemsText
      .split('\n')
      .map((line) => line.replace(/^[-*•]\s*/, '').trim())
      .filter(Boolean);
    if (!cleanName || items.length === 0) {
      toast('Enter a template name and at least one task line', 'error');
      return;
    }
    if (editingTplId) {
      await saveTemplates(
        templates.map((t) =>
          t.id === editingTplId ? { ...t, name: cleanName, category: tplCategory.trim() || 'Personal', items } : t,
        ),
      );
      toast(`Updated "${cleanName}" template!`);
    } else {
      await saveTemplates([
        { id: uid('tpl'), name: cleanName, category: tplCategory.trim() || 'Personal', items },
        ...templates,
      ]);
      toast(`Saved "${cleanName}" template!`);
    }
    resetTemplateForm();
  };

  const startEditTemplate = (tpl: ChecklistTemplate) => {
    setEditingTplId(tpl.id);
    setTplName(tpl.name);
    setTplCategory(tpl.category || 'Personal');
    setTplItemsText(tpl.items.join('\n'));
  };

  const runTemplate = async (tpl: ChecklistTemplate) => {
    try {
      for (const item of tpl.items) {
        await api('create_task', {
          input: { title: item, category: tpl.category, priority: 'medium', due_date: today, status: 'todo' },
        });
      }
      toast(`Created ${tpl.items.length} task${tpl.items.length === 1 ? '' : 's'} from "${tpl.name}"!`);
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
        <div className="space-y-3">
          {/* Create / Edit Custom Template Form */}
          <form onSubmit={handleSaveTemplate} className="clay-card p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[14px] font-extrabold text-ink">
                {editingTplId ? 'Edit Template' : 'Create Reusable Template'}
              </h3>
              {editingTplId && (
                <button
                  type="button"
                  onClick={resetTemplateForm}
                  className="text-[11.5px] font-bold text-ink-muted hover:text-ink"
                >
                  Cancel edit
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11.5px] font-bold text-ink-secondary mb-1">Template Name</label>
                <input
                  required
                  value={tplName}
                  onChange={(e) => setTplName(e.target.value)}
                  placeholder="e.g., Sunday Reset, Exam Prep"
                  className="clay-input w-full h-9 px-3 text-[12.5px]"
                />
              </div>
              <div>
                <label className="block text-[11.5px] font-bold text-ink-secondary mb-1">Category</label>
                <input
                  value={tplCategory}
                  onChange={(e) => setTplCategory(e.target.value)}
                  placeholder="e.g., Personal, GATE, Work"
                  className="clay-input w-full h-9 px-3 text-[12.5px]"
                />
              </div>
            </div>
            <div>
              <label className="block text-[11.5px] font-bold text-ink-secondary mb-1">Tasks (one per line)</label>
              <textarea
                required
                rows={3}
                value={tplItemsText}
                onChange={(e) => setTplItemsText(e.target.value)}
                placeholder={'Clear overdue tasks\nPlan Top 3 weekly priorities\nReview notes & flashcards'}
                className="clay-input w-full p-3 text-[12.5px]"
              />
            </div>
            <button
              type="submit"
              className="clay-btn-primary px-4 py-2 text-[12.5px] font-bold inline-flex items-center gap-1.5"
            >
              <Plus size={14} /> {editingTplId ? 'Save Changes' : 'Save Template'}
            </button>
          </form>

          {/* Saved Templates Grid */}
          {templates.length === 0 ? (
            <div className="rounded-[18px] border border-dashed border-[rgba(107,82,214,0.22)] bg-canvas-alt/40 px-4 py-7 text-center space-y-1">
              <div className="w-9 h-9 rounded-[12px] bg-white/85 text-lavender-dark flex items-center justify-center mx-auto shadow-sm mb-1.5">
                <Layers size={18} />
              </div>
              <p className="text-[13px] font-bold text-ink-secondary">No templates created yet</p>
              <p className="text-[11.5px] text-ink-muted">Build your own reusable checklist above and add all its tasks anytime in one click.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {templates.map((tpl) => (
                <div key={tpl.id} className="clay-card p-4 space-y-2.5 flex flex-col justify-between">
                  <div>
                    <div className="flex items-start justify-between gap-2 mb-1">
                      <div className="min-w-0">
                        <div className="text-[14px] font-extrabold text-ink truncate">{tpl.name}</div>
                        <StatusPill color="lavender" className="text-[10px] mt-1">{tpl.category}</StatusPill>
                      </div>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => startEditTemplate(tpl)}
                          title="Edit template"
                          aria-label={`Edit ${tpl.name}`}
                          className="w-7 h-7 rounded-full hover:bg-lavender-tint flex items-center justify-center text-ink-secondary"
                        >
                          <Edit3 size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            void saveTemplates(templates.filter((x) => x.id !== tpl.id));
                            if (editingTplId === tpl.id) resetTemplateForm();
                            toast(`Deleted "${tpl.name}" template`);
                          }}
                          title="Delete template"
                          aria-label={`Delete ${tpl.name}`}
                          className="w-7 h-7 rounded-full hover:bg-[#FDE6E4] flex items-center justify-center text-[#A32D27]"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                    <ul className="text-[12px] text-ink-secondary mt-2 space-y-1 list-disc pl-4">
                      {tpl.items.map((it, idx) => (
                        <li key={`${it}-${idx}`}>{it}</li>
                      ))}
                    </ul>
                  </div>
                  <button
                    type="button"
                    onClick={() => void runTemplate(tpl)}
                    className="clay-btn-primary py-2 text-[12.5px] font-bold mt-2 w-full"
                  >
                    Use Template ({tpl.items.length})
                  </button>
                </div>
              ))}
            </div>
          )}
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
