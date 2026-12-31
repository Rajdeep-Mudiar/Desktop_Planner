import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Award,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Compass,
  Crown,
  Droplets,
  Dumbbell,
  Feather,
  FileText,
  Flag,
  Flame,
  FolderKanban,
  GraduationCap,
  Heart,
  Lock,
  Moon,
  Mountain,
  PiggyBank,
  Smile,
  Sparkles,
  Target,
  Timer,
  Trophy,
  Wallet,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { api, isTauri } from '@/services/api';
import type { PastelColor } from '@/types';
import { PageHeader, PastelBar, SquircleIcon, StatusPill } from '@/components/ui/Clay';

interface XpEventRow {
  id: string;
  source_type: string;
  source_title?: string | null;
  category?: string;
  xp: number;
  created_at: string;
}

interface AchievementRow {
  id: string;
  code: string;
  title: string;
  description: string;
  category: string;
  xp_reward: number;
  icon: string;
  color: PastelColor;
  target_value: number;
  current_value: number;
  unlocked: boolean;
  unlocked_at?: string | null;
}

interface GameStatus {
  total_xp: number;
  level: number;
  xp_in_level: number;
  xp_per_level: number;
  achievements: AchievementRow[];
  recent_xp: XpEventRow[];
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

const XP_META: Record<string, { label: string; icon: LucideIcon; color: PastelColor; category: string }> = {
  task_done: { label: 'Task Done', icon: CheckCircle2, color: 'mint', category: 'Productivity' },
  subtask_done: { label: 'Subtask Done', icon: CheckCircle2, color: 'lavender', category: 'Productivity' },
  note_created: { label: 'Note Created', icon: FileText, color: 'sky', category: 'Knowledge' },
  achievement: { label: 'Achievement Unlocked', icon: Trophy, color: 'butter', category: 'Achievement' },
  goal_created: { label: 'Goal Created', icon: Target, color: 'blush', category: 'Goals' },
  goal_completed: { label: 'Goal Completed', icon: Mountain, color: 'butter', category: 'Goals' },
  milestone_done: { label: 'Milestone Done', icon: Flag, color: 'mint', category: 'Goals' },
  habit_log: { label: 'Habit Logged', icon: Flame, color: 'peach', category: 'Habits' },
  focus_session: { label: 'Focus Session', icon: Timer, color: 'lavender', category: 'Focus' },
  learning_session: { label: 'Study Session', icon: BookOpen, color: 'sky', category: 'Learning' },
  project_created: { label: 'Project Created', icon: FolderKanban, color: 'peach', category: 'Projects' },
  journal_entry: { label: 'Journal Entry', icon: Feather, color: 'blush', category: 'Wellness' },
  mood_log: { label: 'Mood Logged', icon: Smile, color: 'blush', category: 'Wellness' },
  water_log: { label: 'Water Logged', icon: Droplets, color: 'sky', category: 'Wellness' },
  sleep_log: { label: 'Sleep Logged', icon: Moon, color: 'lavender', category: 'Wellness' },
  exercise: { label: 'Exercise Logged', icon: Dumbbell, color: 'peach', category: 'Wellness' },
  health_metric: { label: 'Health Logged', icon: Heart, color: 'mint', category: 'Wellness' },
  transaction: { label: 'Transaction Logged', icon: Wallet, color: 'mint', category: 'Finance' },
  budget: { label: 'Budget Set', icon: Wallet, color: 'butter', category: 'Finance' },
  savings_goal: { label: 'Savings Goal', icon: PiggyBank, color: 'mint', category: 'Finance' },
};

function getRankTitle(level: number): string {
  if (level <= 1) return 'Fresh Spark';
  if (level === 2) return 'Steady Starter';
  if (level === 3) return 'Rising Builder';
  if (level <= 5) return 'Focused Climber';
  if (level <= 8) return 'Momentum Architect';
  if (level <= 12) return 'Deep Work Sage';
  return 'LIFE OS Legend';
}

function formatRelativeTime(iso: string): string {
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return iso.slice(0, 10);
  const diffSec = Math.floor((Date.now() - ts) / 1000);
  if (diffSec < 60) return 'Just now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins} min${mins === 1 ? '' : 's'} ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} hour${hrs === 1 ? '' : 's'} ago`;
  const days = Math.floor(hrs / 24);
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days} days ago`;
  return new Date(ts).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

function formatUnlockDate(iso: string): string {
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return iso.slice(0, 10);
  return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

const FILTERS = ['all', 'unlocked', 'locked', 'productivity', 'habits', 'goals', 'focus', 'wellness', 'knowledge', 'finance'];
const INITIAL_XP_LIMIT = 8;

export default function AchievementsPage() {
  const [data, setData] = useState<GameStatus | null>(null);
  const [filter, setFilter] = useState('all');
  const [showAllXp, setShowAllXp] = useState(false);

  const load = useCallback(async () => {
    if (!isTauri()) return;
    api<GameStatus>('get_gamification_status').then(setData).catch(() => {});
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const level = data?.level ?? 1;
  const xpInLevel = data?.xp_in_level ?? 0;
  const xpPerLevel = data?.xp_per_level ?? 250;
  const pct = Math.min(100, Math.round((xpInLevel / Math.max(1, xpPerLevel)) * 100));
  const xpRemaining = Math.max(0, xpPerLevel - xpInLevel);

  const unlockedCount = useMemo(() => (data?.achievements ?? []).filter((a) => a.unlocked).length, [data]);
  const totalCount = data?.achievements.length ?? 0;
  const lockedCount = Math.max(0, totalCount - unlockedCount);

  const filterCounts = useMemo(() => {
    const map: Record<string, number> = {
      all: totalCount,
      unlocked: unlockedCount,
      locked: lockedCount,
    };
    for (const a of data?.achievements ?? []) {
      const key = a.category.toLowerCase();
      map[key] = (map[key] ?? 0) + 1;
    }
    return map;
  }, [data, totalCount, unlockedCount, lockedCount]);

  const visible = useMemo(() => {
    const list = data?.achievements ?? [];
    if (filter === 'all') return list;
    if (filter === 'unlocked') return list.filter((a) => a.unlocked);
    if (filter === 'locked') return list.filter((a) => !a.unlocked);
    return list.filter((a) => a.category.toLowerCase() === filter);
  }, [data, filter]);

  const allXp = data?.recent_xp ?? [];
  const visibleXp = showAllXp ? allXp : allXp.slice(0, INITIAL_XP_LIMIT);

  return (
    <div className="space-y-5 max-w-[1440px] mx-auto">
      <PageHeader
        title="Achievements & XP"
        subtitle={`${unlockedCount} of ${totalCount} badges unlocked — earned strictly from real activity`}
      />

      {/* Upgraded Level Banner */}
      <div className="clay-tinted p-6 flex flex-wrap items-center gap-6" style={{ background: 'linear-gradient(135deg, #EFEAFD, #FEF3D4)' }}>
        <img src="/assets/happy-cloud.jpg" alt="Level companion" className="w-20 h-20 rounded-[20px] object-cover shadow-md" />
        <div className="flex-1 min-w-0 w-full">
          <div className="flex flex-wrap items-center gap-2 mb-1.5">
            <h2 className="text-[24px] font-extrabold text-ink">Level {level}</h2>
            <StatusPill color="lavender">{getRankTitle(level)}</StatusPill>
            <StatusPill color="butter">
              <Sparkles size={12} /> {data?.total_xp ?? 0} Total XP
            </StatusPill>
            <StatusPill color="mint">
              <Trophy size={12} /> {unlockedCount} / {totalCount} Badges
            </StatusPill>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-[12.5px] font-bold text-ink-secondary mb-2">
            <span>
              {xpInLevel} / {xpPerLevel} XP to Level {level + 1}
              <span className="text-ink-muted font-semibold ml-2">({xpRemaining} XP to go)</span>
            </span>
            <span className="text-lavender-dark font-extrabold tabular-nums">{pct}%</span>
          </div>
          <PastelBar value={pct} color="lavender" height={11} />
        </div>
      </div>

      {/* Category Filter Pills with Counts */}
      <div className="flex flex-wrap gap-1.5">
        {FILTERS.map((f) => {
          const count = filterCounts[f] ?? 0;
          const active = filter === f;
          return (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`px-3 py-1.5 rounded-full text-[12px] font-extrabold capitalize transition-all inline-flex items-center gap-1.5 ${
                active ? 'clay-btn-primary' : 'clay-btn-secondary'
              }`}
            >
              <span>{f}</span>
              <span
                className={`text-[10.5px] px-1.5 py-0.2 rounded-full tabular-nums ${
                  active ? 'bg-white/25 text-white' : 'bg-canvas-alt text-ink-muted'
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Badge Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {visible.map((a) => {
          const UniqueIcon = ICON_MAP[a.icon] || Trophy;
          const target = Math.max(1, a.target_value || 1);
          const current = Math.min(target, a.current_value ?? 0);
          const progressPct = Math.round((current / target) * 100);
          const showProgress = !a.unlocked && target > 1;

          return (
            <div
              key={a.id}
              className={`clay-card p-4 flex items-start gap-3.5 transition-transform ${
                a.unlocked ? 'clay-card-hover' : 'opacity-80'
              }`}
            >
              <div className="relative shrink-0">
                <div className={a.unlocked ? '' : 'grayscale opacity-55'}>
                  <SquircleIcon icon={UniqueIcon} color={a.unlocked ? a.color : 'lavender'} size="lg" />
                </div>
                {!a.unlocked && (
                  <span
                    className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-white flex items-center justify-center shadow-sm text-ink-muted"
                    title="Locked"
                  >
                    <Lock size={11} strokeWidth={2.5} />
                  </span>
                )}
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-[14.5px] font-extrabold text-ink truncate">{a.title}</h3>
                  {a.unlocked && <CheckCircle2 size={16} className="text-[#3DA56D] shrink-0" />}
                </div>
                <p className="text-[12px] text-ink-secondary mt-0.5">{a.description}</p>

                {showProgress && (
                  <div className="mt-2 space-y-1">
                    <div className="flex items-center justify-between text-[10.5px] font-bold text-ink-muted tabular-nums">
                      <span>Progress</span>
                      <span>
                        {current} / {target}
                      </span>
                    </div>
                    <PastelBar value={progressPct} color="lavender" height={5} />
                  </div>
                )}

                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <StatusPill color={a.unlocked ? 'mint' : 'sky'}>+{a.xp_reward} XP</StatusPill>
                  <span className="text-[11px] text-ink-muted capitalize">{a.category}</span>
                  {a.unlocked && a.unlocked_at && (
                    <span className="text-[10.5px] font-semibold text-ink-muted ml-auto">
                      Unlocked {formatUnlockDate(a.unlocked_at)}
                    </span>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Single-Column Recent XP Activity */}
      <div className="clay-card p-5">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div>
            <h3 className="text-[16.5px] font-extrabold text-ink">Recent XP Activity</h3>
            <p className="text-[12px] text-ink-muted">Your latest completed actions and rewards</p>
          </div>
          {allXp.length > 0 && (
            <span className="text-[12px] font-bold text-ink-muted tabular-nums">
              {allXp.length} recent event{allXp.length === 1 ? '' : 's'}
            </span>
          )}
        </div>

        {allXp.length === 0 ? (
          <div className="py-8 text-center">
            <p className="text-[13px] text-ink-muted">Complete a task, habit, focus session, or note to start earning XP.</p>
          </div>
        ) : (
          <>
            <div className={`divide-y divide-[rgba(60,48,92,0.07)] ${showAllXp ? 'max-h-[420px] overflow-y-auto pr-1' : ''}`}>
              {visibleXp.map((ev) => {
                const meta = XP_META[ev.source_type] || {
                  label: ev.source_type.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
                  icon: Sparkles,
                  color: 'lavender' as PastelColor,
                  category: ev.category || 'Activity',
                };
                const titleLine = ev.source_title ? `${meta.label}: ${ev.source_title}` : meta.label;
                const cat = ev.category || meta.category;
                return (
                  <div key={ev.id} className="flex items-center justify-between gap-3.5 py-3 px-1.5 rounded-[12px] hover:bg-canvas-alt/40 transition-colors">
                    <div className="flex items-center gap-3.5 min-w-0 flex-1">
                      <SquircleIcon icon={meta.icon} color={meta.color} size="md" />
                      <div className="min-w-0 flex-1">
                        <div className="text-[13.5px] font-extrabold text-ink truncate">{titleLine}</div>
                        <div className="flex flex-wrap items-center gap-2 text-[11.5px] font-semibold text-ink-muted mt-0.5">
                          <span>{cat}</span>
                          <span aria-hidden="true">·</span>
                          <span title={ev.created_at}>{formatRelativeTime(ev.created_at)}</span>
                        </div>
                      </div>
                    </div>
                    <StatusPill color="butter" className="shrink-0 tabular-nums px-3 py-1">
                      +{ev.xp} XP
                    </StatusPill>
                  </div>
                );
              })}
            </div>

            {allXp.length > INITIAL_XP_LIMIT && (
              <div className="pt-3 mt-1 border-t border-[rgba(60,48,92,0.06)] flex justify-center">
                <button
                  onClick={() => setShowAllXp((v) => !v)}
                  className="clay-btn-secondary px-4 py-1.5 text-[12px] font-bold inline-flex items-center gap-1.5"
                >
                  {showAllXp ? (
                    <>Show less <ChevronUp size={14} /></>
                  ) : (
                    <>View all ({allXp.length}) <ChevronDown size={14} /></>
                  )}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
