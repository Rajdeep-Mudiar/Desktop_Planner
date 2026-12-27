import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Trophy,
  Lock,
  Sparkles,
  CheckCircle2,
  Zap,
  Award,
  Crown,
  Flame,
  Compass,
  Flag,
  Mountain,
  Timer,
  BookOpen,
  GraduationCap,
  FolderKanban,
  Feather,
  Smile,
  Droplets,
  Moon,
  Dumbbell,
  Heart,
  Wallet,
  PiggyBank,
  type LucideIcon,
} from 'lucide-react';
import { api, isTauri } from '@/services/api';
import type { PastelColor } from '@/types';
import { PageHeader, PastelBar, SquircleIcon, StatusPill } from '@/components/ui/Clay';

interface GameStatus {
  total_xp: number;
  level: number;
  xp_in_level: number;
  xp_per_level: number;
  achievements: Array<{ id: string; code: string; title: string; description: string; category: string; xp_reward: number; icon: string; color: PastelColor; unlocked: boolean; unlocked_at?: string | null }>;
  recent_xp: Array<{ id: string; source_type: string; xp: number; created_at: string }>;
}

const ICON_MAP: Record<string, LucideIcon> = {
  'check-circle': CheckCircle2,
  zap: Zap,
  award: Award,
  crown: Crown,
  flame: Flame,
  sparkles: Sparkles,
  compass: Compass,
  flag: Flag,
  mountain: Mountain,
  timer: Timer,
  'book-open': BookOpen,
  'graduation-cap': GraduationCap,
  folder: FolderKanban,
  feather: Feather,
  smile: Smile,
  droplets: Droplets,
  moon: Moon,
  dumbbell: Dumbbell,
  heart: Heart,
  wallet: Wallet,
  'piggy-bank': PiggyBank,
  trophy: Trophy,
};

const FILTERS = ['all', 'unlocked', 'productivity', 'habits', 'goals', 'focus', 'wellness', 'knowledge', 'finance'];

export default function AchievementsPage() {
  const [data, setData] = useState<GameStatus | null>(null);
  const [filter, setFilter] = useState('all');

  const load = useCallback(async () => {
    if (!isTauri()) return;
    api<GameStatus>('get_gamification_status').then(setData).catch(() => {});
  }, []);

  useEffect(() => { void load(); }, [load]);

  const pct = data ? Math.round((data.xp_in_level / Math.max(1, data.xp_per_level)) * 100) : 0;
  const unlockedCount = useMemo(() => (data?.achievements ?? []).filter((a) => a.unlocked).length, [data]);
  const totalCount = data?.achievements.length ?? 0;

  const visible = useMemo(() => {
    const list = data?.achievements ?? [];
    if (filter === 'all') return list;
    if (filter === 'unlocked') return list.filter((a) => a.unlocked);
    return list.filter((a) => a.category.toLowerCase() === filter);
  }, [data, filter]);

  return (
    <div className="space-y-5 max-w-[1440px] mx-auto">
      <PageHeader
        title="Achievements & XP"
        subtitle={`${unlockedCount} of ${totalCount} badges unlocked — earned strictly from real activity`}
      />

      <div className="clay-tinted p-6 flex flex-wrap items-center gap-6" style={{ background: 'linear-gradient(135deg, #EFEAFD, #FEF3D4)' }}>
        <img src="/assets/happy-cloud.jpg" alt="Level companion" className="w-20 h-20 rounded-[20px] object-cover shadow-md" />
        <div className="flex-1 min-w-[220px]">
          <div className="flex flex-wrap items-center gap-2 mb-1">
            <h2 className="text-[24px] font-extrabold text-ink">Level {data?.level ?? 1}</h2>
            <StatusPill color="butter"><Sparkles size={12} /> {data?.total_xp ?? 0} Total XP</StatusPill>
            <StatusPill color="mint"><Trophy size={12} /> {unlockedCount} / {totalCount} Badges</StatusPill>
          </div>
          <p className="text-[12.5px] font-bold text-ink-secondary mb-2">
            {data?.xp_in_level ?? 0} / {data?.xp_per_level ?? 250} XP to Level {(data?.level ?? 1) + 1}
          </p>
          <PastelBar value={pct} color="lavender" height={11} />
        </div>
      </div>

      {/* Category Filter Pills */}
      <div className="flex flex-wrap gap-1.5">
        {FILTERS.map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`px-3.5 py-1.5 rounded-full text-[12px] font-extrabold capitalize transition-all ${filter === f ? 'clay-btn-primary' : 'clay-btn-secondary'}`}
          >
            {f}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {visible.map((a) => {
          const BadgeIcon = a.unlocked ? (ICON_MAP[a.icon] || Trophy) : Lock;
          return (
            <div key={a.id} className={`clay-card p-4 flex items-start gap-3.5 transition-transform ${a.unlocked ? 'clay-card-hover' : 'opacity-72'}`}>
              <SquircleIcon icon={BadgeIcon} color={a.unlocked ? a.color : 'lavender'} size="lg" />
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
          );
        })}
      </div>

      {(data?.recent_xp ?? []).length > 0 && (
        <div className="clay-card p-5 space-y-2.5">
          <h3 className="text-[15.5px] font-extrabold text-ink">Recent XP Activity</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
            {data!.recent_xp.slice(0, 8).map((ev) => (
              <div key={ev.id} className="flex items-center justify-between px-3 py-2 rounded-[12px] bg-canvas-alt/65 text-[12px]">
                <span className="font-bold text-ink capitalize">{ev.source_type.replace(/_/g, ' ')}</span>
                <StatusPill color="butter">+{ev.xp} XP</StatusPill>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
