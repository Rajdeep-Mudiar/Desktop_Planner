import React, { useCallback, useEffect, useState } from 'react';
import { Trophy, Lock, Sparkles, CheckCircle2 } from 'lucide-react';
import { api, isTauri } from '@/services/api';
import type { PastelColor } from '@/types';
import { PageHeader, PastelBar, SquircleIcon, StatusPill } from '@/components/ui/Clay';

interface GameStatus {
  total_xp: number;
  level: number;
  xp_in_level: number;
  xp_per_level: number;
  achievements: Array<{ id: string; code: string; title: string; description: string; category: string; xp_reward: number; color: PastelColor; unlocked: boolean; unlocked_at?: string | null }>;
  recent_xp: Array<{ id: string; source_type: string; xp: number; created_at: string }>;
}

export default function AchievementsPage() {
  const [data, setData] = useState<GameStatus | null>(null);

  const load = useCallback(async () => {
    if (!isTauri()) return;
    api<GameStatus>('get_gamification_status').then(setData).catch(() => {});
  }, []);

  useEffect(() => { void load(); }, [load]);

  const pct = data ? Math.round((data.xp_in_level / Math.max(1, data.xp_per_level)) * 100) : 0;

  return (
    <div className="space-y-5 max-w-[1440px] mx-auto">
      <PageHeader title="Achievements & XP" subtitle="Optional rewards earned strictly from real tasks, habits, goals, focus, and reflections" />

      <div className="clay-tinted p-6 flex flex-wrap items-center gap-6" style={{ background: 'linear-gradient(135deg, #EFEAFD, #FEF3D4)' }}>
        <img src="/assets/happy-cloud.jpg" alt="Level companion" className="w-20 h-20 rounded-[20px] object-cover shadow-md" />
        <div className="flex-1 min-w-[220px]">
          <div className="flex items-center gap-2 mb-1">
            <h2 className="text-[24px] font-extrabold text-ink">Level {data?.level ?? 1}</h2>
            <StatusPill color="butter"><Sparkles size={12} /> {data?.total_xp ?? 0} Total XP</StatusPill>
          </div>
          <p className="text-[12.5px] font-bold text-ink-secondary mb-2">
            {data?.xp_in_level ?? 0} / {data?.xp_per_level ?? 250} XP to Level {(data?.level ?? 1) + 1}
          </p>
          <PastelBar value={pct} color="lavender" height={11} />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {(data?.achievements ?? []).map((a) => (
          <div key={a.id} className={`clay-card p-4 flex items-start gap-3.5 ${a.unlocked ? '' : 'opacity-70'}`}>
            <SquircleIcon icon={a.unlocked ? Trophy : Lock} color={a.unlocked ? a.color : 'lavender'} size="lg" />
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[14.5px] font-extrabold text-ink truncate">{a.title}</h3>
                {a.unlocked && <CheckCircle2 size={16} className="text-[#3DA56D] shrink-0" />}
              </div>
              <p className="text-[12px] text-ink-secondary mt-0.5">{a.description}</p>
              <div className="mt-2 flex items-center gap-2">
                <StatusPill color={a.unlocked ? 'mint' : 'sky'}>+{a.xp_reward} XP</StatusPill>
                <span className="text-[11px] text-ink-muted capitalize">{a.category}</span>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
