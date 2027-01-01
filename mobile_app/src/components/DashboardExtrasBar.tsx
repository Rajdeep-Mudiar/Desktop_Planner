import React, { useState } from 'react';
import { Clock, Plus, Sparkles, X } from 'lucide-react';
import { todayStr } from '@/services/api';
import { useSyncedList, uid, type PinnedCountdown } from '@/services/extraStore';
import { useAppStore } from '@/stores/appStore';
import { SegmentedControl, StatusPill } from '@/components/ui/Clay';

function daysTo(ymd: string): number {
  const [ty, tm, td] = todayStr().split('-').map(Number);
  const [y, m, d] = ymd.split('-').map(Number);
  if ([y, m, d].some(Number.isNaN)) return 0;
  return Math.round((new Date(y, m - 1, d).getTime() - new Date(ty, tm - 1, td).getTime()) / 86400000);
}

export function DashboardExtrasBar({
  dailyProgress,
  level,
}: {
  dailyProgress: number;
  level: number;
}) {
  const { settings, setSetting, toast } = useAppStore();
  const [countdowns, saveCountdowns] = useSyncedList<PinnedCountdown>('ext_countdowns_json', []);
  const [adding, setAdding] = useState(false);
  const [label, setLabel] = useState('');
  const [date, setDate] = useState(todayStr());

  const mode = (settings.ext_life_mode || 'all') as 'all' | 'study' | 'build' | 'rest';

  const companionMsg =
    dailyProgress >= 80
      ? 'Crushing it today'
      : dailyProgress >= 40
      ? 'Great momentum'
      : 'Gentle start — one step at a time';

  return (
    <div className="clay-card p-3 sm:p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <SegmentedControl
          value={mode}
          onChange={(v) => void setSetting('ext_life_mode', v)}
          size="sm"
          options={[
            { id: 'all', label: 'All' },
            { id: 'study', label: 'Study' },
            { id: 'build', label: 'Build' },
            { id: 'rest', label: 'Rest' },
          ]}
        />
        <StatusPill color={dailyProgress >= 80 ? 'mint' : dailyProgress >= 40 ? 'sky' : 'lavender'} className="text-[11px]">
          <Sparkles size={11} /> Lv.{level} · {companionMsg}
        </StatusPill>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {countdowns.map((c) => {
          const left = daysTo(c.target_date);
          return (
            <span
              key={c.id}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-butter-tint text-butter-dark text-[11px] font-bold"
            >
              <Clock size={10} /> {c.label} · {left < 0 ? 'Done' : left === 0 ? 'Today' : `${left}d`}
              <button
                type="button"
                onClick={() => void saveCountdowns(countdowns.filter((x) => x.id !== c.id))}
                className="hover:opacity-70"
                aria-label={`Remove ${c.label}`}
              >
                <X size={10} />
              </button>
            </span>
          );
        })}

        {adding ? (
          <form
            className="inline-flex items-center gap-1"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!label.trim()) return;
              await saveCountdowns([...countdowns.slice(0, 3), { id: uid('cd'), label: label.trim(), target_date: date, color: 'butter' }]);
              setLabel('');
              setAdding(false);
              toast('Countdown pinned!');
            }}
          >
            <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Finals" className="clay-input h-7 w-24 px-2 text-[11px]" />
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="clay-input h-7 px-1.5 text-[11px]" />
            <button type="submit" className="clay-btn-primary h-7 px-2.5 text-[11px] font-bold">Pin</button>
            <button type="button" onClick={() => setAdding(false)} className="text-ink-muted p-1"><X size={12} /></button>
          </form>
        ) : (
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="px-2.5 py-1 rounded-full bg-canvas-alt text-ink-secondary text-[11px] font-bold inline-flex items-center gap-1 hover:bg-lavender-tint"
          >
            <Plus size={11} /> Countdown
          </button>
        )}
      </div>
    </div>
  );
}
