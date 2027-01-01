import React, { useMemo } from 'react';
import { Flame } from 'lucide-react';
import { StatusPill } from '@/components/ui/Clay';

export function PeakFocusCard({
  sessions,
}: {
  sessions: Array<{ started_at: string; actual_minutes: number; status: string; distraction_notes?: string }>;
}) {
  const stats = useMemo(() => {
    const byHour = Array.from({ length: 24 }, () => 0);
    const distractions: Record<string, number> = {};
    for (const s of sessions) {
      if (s.status !== 'completed') continue;
      const d = new Date(s.started_at);
      if (!Number.isNaN(d.getTime())) {
        byHour[d.getHours()] += s.actual_minutes;
      }
      if (s.distraction_notes) {
        const cleaned = s.distraction_notes.replace(/\[\d{1,2}:\d{2}(?:\s?[AP]M)?\]/gi, '').split('·');
        cleaned.forEach((raw) => {
          const tok = raw.trim().toLowerCase();
          if (tok) distractions[tok] = (distractions[tok] ?? 0) + 1;
        });
      }
    }
    const maxMin = Math.max(1, ...byHour);
    let peakHour = -1;
    let peakMin = 0;
    byHour.forEach((m, h) => {
      if (m > peakMin) {
        peakMin = m;
        peakHour = h;
      }
    });
    const topDistraction = Object.entries(distractions).sort((a, b) => b[1] - a[1])[0]?.[0] || null;
    return { byHour, maxMin, peakHour, peakMin, topDistraction };
  }, [sessions]);

  if (stats.peakMin === 0) return null;

  const fmtHour = (h: number) => `${h === 0 ? 12 : h > 12 ? h - 12 : h}${h < 12 ? 'am' : 'pm'}`;

  return (
    <div className="clay-card p-4 sm:p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Flame size={16} className="text-[#E07A57]" />
          <h3 className="text-[15px] font-extrabold text-ink">Peak Focus Heatmap</h3>
        </div>
        <StatusPill color="peach">Peak: {fmtHour(stats.peakHour)} ({stats.peakMin}m)</StatusPill>
      </div>
      <div className="grid grid-cols-12 sm:grid-cols-24 gap-1 items-end h-14" style={{ gridTemplateColumns: 'repeat(24, minmax(0, 1fr))' }}>
        {stats.byHour.map((m, h) => {
          const pct = Math.max(m > 0 ? 18 : 6, Math.round((m / stats.maxMin) * 100));
          return (
            <div
              key={h}
              title={`${fmtHour(h)}: ${m} min`}
              className="rounded-t-[4px] transition-all"
              style={{
                height: `${pct}%`,
                background: m === 0 ? '#F3EDE7' : h === stats.peakHour ? '#6B52D6' : '#B5A0F0',
              }}
            />
          );
        })}
      </div>
      <div className="flex justify-between text-[10px] font-bold text-ink-muted">
        <span>12am</span><span>6am</span><span>12pm</span><span>6pm</span><span>11pm</span>
      </div>
      {stats.topDistraction && (
        <div className="text-[11.5px] text-ink-secondary">
          Top distraction trigger: <strong className="text-peach-dark capitalize">{stats.topDistraction}</strong>
        </div>
      )}
    </div>
  );
}
