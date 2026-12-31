import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Award,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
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
import { PageHeader, PastelBar, SegmentedControl, SquircleIcon, StatusPill, formatDisplayDate } from '@/components/ui/Clay';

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

function getBadgeRoute(a: AchievementRow): string {
  const code = (a.code || '').toLowerCase();
  if (code.includes('water') || code.includes('sleep') || code.includes('exercise') || code.includes('health')) return '/health';
  if (code.includes('mood')) return '/mood';
  if (code.includes('journal')) return '/journal';
  if (code.includes('habit')) return '/habits';
  if (code.includes('goal') || code.includes('milestone')) return '/goals';
  if (code.includes('focus')) return '/focus';
  if (code.includes('note')) return '/notes';
  if (code.includes('learn')) return '/learning';
  if (code.includes('task') || code.includes('project')) return '/tasks';
  if (code.includes('finance') || code.includes('saving') || code.includes('budget')) return '/finance';
  const cat = a.category.toLowerCase();
  if (cat === 'habits') return '/habits';
  if (cat === 'goals') return '/goals';
  if (cat === 'focus') return '/focus';
  if (cat === 'wellness') return '/health';
  if (cat === 'knowledge') return '/learning';
  if (cat === 'finance') return '/finance';
  return '/tasks';
}

const CATEGORIES = ['productivity', 'habits', 'goals', 'focus', 'wellness', 'knowledge', 'finance'];
const INITIAL_XP_LIMIT = 8;

type StatusTab = 'all' | 'unlocked' | 'locked';
type SortMode = 'default' | 'recent' | 'xp' | 'closest';

export default function AchievementsPage() {
  const navigate = useNavigate();
  const [data, setData] = useState<GameStatus | null>(null);
  const [statusTab, setStatusTab] = useState<StatusTab>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('');
  const [sortMode, setSortMode] = useState<SortMode>('default');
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
    let list = [...(data?.achievements ?? [])];
    if (statusTab === 'unlocked') list = list.filter((a) => a.unlocked);
    else if (statusTab === 'locked') list = list.filter((a) => !a.unlocked);
    if (categoryFilter) list = list.filter((a) => a.category.toLowerCase() === categoryFilter);

    if (sortMode === 'recent') {
      list.sort((a, b) => {
        if (a.unlocked !== b.unlocked) return a.unlocked ? -1 : 1;
        return (b.unlocked_at || '').localeCompare(a.unlocked_at || '');
      });
    } else if (sortMode === 'xp') {
      list.sort((a, b) => b.xp_reward - a.xp_reward);
    } else if (sortMode === 'closest') {
      list.sort((a, b) => {
        if (a.unlocked !== b.unlocked) return a.unlocked ? 1 : -1;
        const pa = (a.current_value || 0) / Math.max(1, a.target_value || 1);
        const pb = (b.current_value || 0) / Math.max(1, b.target_value || 1);
        return pb - pa;
      });
    }
    return list;
  }, [data, statusTab, categoryFilter, sortMode]);

  const allXp = data?.recent_xp ?? [];
  const visibleXp = showAllXp ? allXp : allXp.slice(0, INITIAL_XP_LIMIT);

  return (
    <div className="space-y-4 sm:space-y-5 max-w-[1440px] mx-auto">
      <PageHeader
        title="Achievements & XP"
        subtitle={`${unlockedCount} of ${totalCount} badges unlocked — earned strictly from real activity`}
      />

      {/* Level Hero Banner */}
      <div className="clay-tinted p-4 sm:p-6 flex items-center gap-4 sm:gap-5" style={{ background: 'linear-gradient(135deg, #EFEAFD, #FEF3D4)' }}>
        <img
          src="/assets/happy-cloud.jpg"
          alt="Level companion"
          className="w-16 h-16 sm:w-20 sm:h-20 rounded-[18px] object-cover shadow-sm shrink-0"
        />
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 mb-2">
            <h2 className="text-[21px] sm:text-[24px] font-extrabold text-ink leading-none">Level {level}</h2>
            <StatusPill color="lavender">{getRankTitle(level)}</StatusPill>
            <StatusPill color="butter">
              <Sparkles size={11} /> {data?.total_xp ?? 0} XP
            </StatusPill>
          </div>
          <div className="flex items-center justify-between gap-2 text-[12px] font-bold text-ink-secondary mb-1.5">
            <span className="truncate tabular-nums">
              {xpInLevel} / {xpPerLevel} XP to Level {level + 1}
            </span>
            <span className="text-lavender-dark font-extrabold tabular-nums shrink-0">{pct}%</span>
          </div>
          <PastelBar value={pct} color="lavender" height={8} />
          <div className="text-[11px] font-semibold text-ink-muted mt-1 tabular-nums">
            ({xpRemaining} XP to go)
          </div>
        </div>
      </div>

      {/* Streamlined 2-Row Filter Bar */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <SegmentedControl
            value={statusTab}
            onChange={setStatusTab}
            size="sm"
            options={[
              { id: 'all', label: 'All', count: totalCount },
              { id: 'unlocked', label: 'Unlocked', count: unlockedCount },
              { id: 'locked', label: 'Locked', count: lockedCount },
            ]}
          />
          <select
            value={sortMode}
            onChange={(e) => setSortMode(e.target.value as SortMode)}
            aria-label="Sort achievements"
            className="clay-input h-8 px-2.5 text-[11.5px] font-bold shrink-0"
          >
            <option value="default">Sort: Default</option>
            <option value="recent">Recently Unlocked</option>
            <option value="xp">Highest XP</option>
            <option value="closest">Closest to Unlock</option>
          </select>
        </div>

        <div className="flex flex-nowrap overflow-x-auto no-scrollbar items-center gap-1.5 pr-4 sm:pr-0">
          <button
            type="button"
            onClick={() => setCategoryFilter('')}
            className={`px-3 py-1.5 rounded-full text-[11.5px] font-bold whitespace-nowrap shrink-0 transition-colors ${
              !categoryFilter ? 'bg-lavender-tint text-lavender-dark' : 'bg-canvas-alt text-ink-muted hover:text-ink'
            }`}
          >
            All categories
          </button>
          {CATEGORIES.map((cat) => {
            const active = categoryFilter === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(active ? '' : cat)}
                className={`px-3 py-1.5 rounded-full text-[11.5px] font-bold capitalize whitespace-nowrap shrink-0 inline-flex items-center gap-1 transition-colors ${
                  active ? 'bg-lavender-tint text-lavender-dark' : 'bg-canvas-alt text-ink-muted hover:text-ink'
                }`}
              >
                <span>{cat}</span>
                <span className="text-[10px] opacity-75 tabular-nums">{filterCounts[cat] ?? 0}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Badge Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 sm:gap-4">
        {visible.map((a) => {
          const UniqueIcon = ICON_MAP[a.icon] || Trophy;
          const target = Math.max(1, a.target_value || 1);
          const current = Math.min(target, a.current_value ?? 0);
          const progressPct = Math.round((current / target) * 100);
          const showProgress = !a.unlocked && target > 1;
          const actionRoute = !a.unlocked ? getBadgeRoute(a) : null;

          return (
            <div
              key={a.id}
              onClick={actionRoute ? () => navigate(actionRoute) : undefined}
              role={actionRoute ? 'button' : undefined}
              tabIndex={actionRoute ? 0 : undefined}
              onKeyDown={
                actionRoute
                  ? (e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        navigate(actionRoute);
                      }
                    }
                  : undefined
              }
              className={`rounded-[20px] p-4 flex items-start gap-3.5 transition-all ${
                a.unlocked
                  ? 'clay-card clay-card-hover bg-gradient-to-br from-white to-[#F2FBF5] border border-[#3DA56D]/20'
                  : 'bg-gray-50/70 border border-gray-200/70 opacity-85 hover:opacity-100 cursor-pointer'
              }`}
            >
              <div className="relative shrink-0">
                <div className={a.unlocked ? '' : 'grayscale opacity-50'}>
                  <SquircleIcon icon={UniqueIcon} color={a.unlocked ? a.color : 'lavender'} size="lg" />
                </div>
                {!a.unlocked && (
                  <span
                    className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-white ring-2 ring-white flex items-center justify-center shadow-sm text-ink-muted"
                    title="Locked"
                  >
                    <Lock size={11} strokeWidth={2.5} />
                  </span>
                )}
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-[14px] font-extrabold text-ink truncate">{a.title}</h3>
                  {a.unlocked ? (
                    <CheckCircle2 size={16} className="text-[#3DA56D] shrink-0" />
                  ) : (
                    <ChevronRight size={14} className="text-ink-muted shrink-0" />
                  )}
                </div>
                <p className="text-[12px] text-ink-secondary mt-0.5 leading-snug">{a.description}</p>

                {showProgress && (
                  <div className="mt-2 space-y-1">
                    <div className="flex items-center justify-between text-[10.5px] font-bold text-ink-muted tabular-nums">
                      <span>Progress</span>
                      <span>
                        {current} / {target}
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full overflow-hidden bg-gray-200/80">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{ width: `${progressPct}%`, background: 'linear-gradient(90deg, #9B84F0, #6B52D6)' }}
                      />
                    </div>
                  </div>
                )}

                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <StatusPill color={a.unlocked ? 'mint' : 'sky'}>+{a.xp_reward} XP</StatusPill>
                  <span className="text-[11px] text-ink-muted capitalize">{a.category}</span>
                  {a.unlocked && a.unlocked_at && (
                    <span className="text-[10.5px] font-semibold text-ink-muted ml-auto">
                      {formatDisplayDate(a.unlocked_at, false)}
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
