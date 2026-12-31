import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AnimatePresence,
  MotionConfig,
  animate,
  motion,
  useMotionValue,
  useSpring,
  useTransform,
} from 'framer-motion';
import {
  Check,
  CheckCircle2,
  Circle,
  Edit3,
  Eye,
  Flag,
  Mountain,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { api, isTauri } from '@/services/api';
import { useAppStore } from '@/stores/appStore';
import type { Goal, PastelColor } from '@/types';
import {
  ColorPicker,
  ConfirmDialog,
  EmptyState,
  Modal,
  PageHeader,
  PastelBar,
  SquircleIcon,
  StatusPill,
} from '@/components/ui/Clay';

const CATEGORIES = ['Academic', 'Career', 'Programming', 'AI/ML', 'Health', 'Finance', 'Personal development', 'Relationships', 'Other'];
const HORIZONS = ['annual', 'quarterly', 'monthly', 'weekly', 'long_term'];
const YEARS = [2026, 2027, 2028, 2029];

// Exact 16:9 SVG coordinate space (matches public/assets/goal-mountain.jpg)
const VB_W = 1000;
const VB_H = 562.5;

// Waypoints traced directly along the painted cream-stone winding trail (0% basecamp → 100% summit)
const TRAIL_WAYPOINTS_PCT: Array<[number, number]> = [
  [35.6, 81.2],
  [50.2, 77.2],
  [60.0, 70.6],
  [53.0, 63.2],
  [42.2, 57.5],
  [52.5, 50.8],
  [66.2, 44.8],
  [56.0, 38.0],
  [54.2, 31.8],
  [61.2, 26.8],
  [66.2, 21.2],
];

function buildSmoothSvgPath(pointsPct: Array<[number, number]>): string {
  const pts = pointsPct.map(([x, y]) => [x * (VB_W / 100), y * (VB_H / 100)]);
  if (pts.length < 2) return '';
  let d = `M ${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    const c1x = p1[0] + (p2[0] - p0[0]) / 6;
    const c1y = p1[1] + (p2[1] - p0[1]) / 6;
    const c2x = p2[0] - (p3[0] - p1[0]) / 6;
    const c2y = p2[1] - (p3[1] - p1[1]) / 6;
    d += ` C ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
  }
  return d;
}

const TRAIL_PATH_D = buildSmoothSvgPath(TRAIL_WAYPOINTS_PCT);

function fallbackPointAtPct(progress: number): [number, number] {
  const clamped = Math.max(0, Math.min(100, progress)) / 100;
  const scaled = clamped * (TRAIL_WAYPOINTS_PCT.length - 1);
  const idx = Math.floor(scaled);
  const frac = scaled - idx;
  const a = TRAIL_WAYPOINTS_PCT[idx];
  const b = TRAIL_WAYPOINTS_PCT[Math.min(idx + 1, TRAIL_WAYPOINTS_PCT.length - 1)];
  return [a[0] + (b[0] - a[0]) * frac, a[1] + (b[1] - a[1]) * frac];
}

const CONFETTI_COLORS = ['#6C5CE7', '#E68A5C', '#5F9E78', '#F8CA57', '#9B84F0', '#74C99A'];

interface ConfettiParticle {
  id: number;
  dx: number;
  dy: number;
  rot: number;
  color: string;
  size: number;
  isCircle: boolean;
}

function makeConfettiBurst(): ConfettiParticle[] {
  return Array.from({ length: 24 }, (_, i) => {
    const angle = (Math.PI * 2 * i) / 24 + (Math.random() - 0.5) * 0.28;
    const dist = 36 + Math.random() * 68;
    return {
      id: Date.now() + i,
      dx: Math.cos(angle) * dist,
      dy: Math.sin(angle) * dist - 22,
      rot: (Math.random() - 0.5) * 520,
      color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
      size: 6 + Math.round(Math.random() * 5),
      isCircle: i % 3 === 0,
    };
  });
}

function RollingPercent({ value, reduced }: { value: number; reduced: boolean }) {
  const [display, setDisplay] = useState(Math.round(value));
  const prevRef = useRef(Math.round(value));

  useEffect(() => {
    const from = prevRef.current;
    const to = Math.round(value);
    prevRef.current = to;
    if (reduced || from === to) {
      setDisplay(to);
      return;
    }
    const ctrl = animate(from, to, {
      duration: 0.55,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (latest) => setDisplay(Math.round(latest)),
    });
    return () => ctrl.stop();
  }, [value, reduced]);

  return <>{display}%</>;
}

export default function GoalsPage() {
  const { settings, toast } = useAppStore();
  const [year, setYear] = useState<number>(parseInt(settings.planning_year || '2027', 10));
  const [goals, setGoals] = useState<Goal[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Goal | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Goal | null>(null);
  const [milestoneTitle, setMilestoneTitle] = useState('');

  // Interactive Mountain state
  const [hoveredCheckpointId, setHoveredCheckpointId] = useState<string | null>(null);
  const [pinPopoverOpen, setPinPopoverOpen] = useState(false);
  const [previewMode, setPreviewMode] = useState(false);
  const [previewValue, setPreviewValue] = useState(0);
  const [pillPopKey, setPillPopKey] = useState(0);
  const [confetti, setConfetti] = useState<{ x: number; y: number; particles: ConfettiParticle[] } | null>(null);
  const [trailLength, setTrailLength] = useState(0);

  const stageRef = useRef<HTMLDivElement>(null);
  const trailPathRef = useRef<SVGPathElement>(null);

  const [form, setForm] = useState({
    title: '',
    description: '',
    category: 'Programming',
    horizon: 'annual',
    target_date: '',
    progress: 0,
    priority: 'medium',
    color: 'lavender' as PastelColor,
  });

  const reducedMotion = settings.reduced_motion === 'true';

  const loadGoals = useCallback(async () => {
    if (!isTauri()) return;
    try {
      const list = await api<Goal[]>('list_goals', { planningYear: year });
      setGoals(list);
      setSelectedId((prev) => {
        if (list.length === 0) return null;
        if (prev && list.some((g) => g.id === prev)) return prev;
        return list[0].id;
      });
    } catch (err) {
      toast(String(err), 'error');
    }
  }, [year, toast]);

  useEffect(() => {
    void loadGoals();
  }, [loadGoals]);

  useEffect(() => {
    if (trailPathRef.current) {
      setTrailLength(trailPathRef.current.getTotalLength());
    }
  }, []);

  // Close explorer popover on Escape
  useEffect(() => {
    if (!pinPopoverOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPinPopoverOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pinPopoverOpen]);

  const selected = useMemo(() => goals.find((g) => g.id === selectedId) || null, [goals, selectedId]);

  const overallStats = useMemo(() => {
    const overallProgress =
      goals.length === 0 ? 0 : Math.round(goals.reduce((acc, g) => acc + g.progress, 0) / goals.length);
    const totalMilestones = goals.reduce((acc, g) => acc + g.milestones.length, 0);
    const completedMilestones = goals.reduce(
      (acc, g) => acc + g.milestones.filter((m) => m.completed).length,
      0,
    );
    const nextGoal = goals.find((g) => g.progress < 100) ?? null;
    return { overallProgress, totalMilestones, completedMilestones, nextGoal };
  }, [goals]);

  const liveTargetProgress = selected ? selected.progress : overallStats.overallProgress;
  const activeProgress = previewMode ? previewValue : liveTargetProgress;

  // Pop the purple % pill whenever progress ticks upward
  const prevTargetRef = useRef(activeProgress);
  useEffect(() => {
    if (activeProgress !== prevTargetRef.current) {
      if (activeProgress > prevTargetRef.current && !reducedMotion) {
        setPillPopKey((k) => k + 1);
      }
      prevTargetRef.current = activeProgress;
    }
  }, [activeProgress, reducedMotion]);

  // Smooth spring-driven explorer position THAT FOLLOWS THE CURVED SVG TRAIL
  const progressSpring = useSpring(activeProgress, reducedMotion ? { stiffness: 900, damping: 90 } : { stiffness: 75, damping: 18, mass: 0.85 });
  const [pinCoords, setPinCoords] = useState<[number, number]>(() => fallbackPointAtPct(activeProgress));
  const [strokePct, setStrokePct] = useState(activeProgress);

  const sampleTrailPct = useCallback((pctVal: number): [number, number] => {
    const clamped = Math.max(0, Math.min(100, pctVal));
    const pathEl = trailPathRef.current;
    if (pathEl && trailLength > 0) {
      const pt = pathEl.getPointAtLength((clamped / 100) * trailLength);
      return [(pt.x / VB_W) * 100, (pt.y / VB_H) * 100];
    }
    return fallbackPointAtPct(clamped);
  }, [trailLength]);

  useEffect(() => {
    if (reducedMotion) {
      progressSpring.jump(activeProgress);
      setPinCoords(sampleTrailPct(activeProgress));
      setStrokePct(activeProgress);
    } else {
      progressSpring.set(activeProgress);
    }
  }, [activeProgress, progressSpring, reducedMotion, sampleTrailPct]);

  useEffect(() => {
    const unsub = progressSpring.on('change', (val) => {
      const clamped = Math.max(0, Math.min(100, val));
      setPinCoords(sampleTrailPct(clamped));
      setStrokePct(clamped);
    });
    // Sync once trailLength is measured
    setPinCoords(sampleTrailPct(progressSpring.get()));
    return unsub;
  }, [progressSpring, sampleTrailPct]);

  // Multi-layer pointer parallax (2–8px max)
  const pointerX = useMotionValue(0);
  const pointerY = useMotionValue(0);
  const smoothX = useSpring(pointerX, { stiffness: 120, damping: 22 });
  const smoothY = useSpring(pointerY, { stiffness: 120, damping: 22 });

  const skyX = useTransform(smoothX, [-1, 1], [-2.5, 2.5]);
  const skyY = useTransform(smoothY, [-1, 1], [-2, 2]);
  const cloudX = useTransform(smoothX, [-1, 1], [-4.5, 4.5]);
  const cloudY = useTransform(smoothY, [-1, 1], [-3, 3]);
  const mountainX = useTransform(smoothX, [-1, 1], [-5.5, 5.5]);
  const mountainY = useTransform(smoothY, [-1, 1], [-3.8, 3.8]);
  const pinParX = useTransform(smoothX, [-1, 1], [-8, 8]);
  const pinParY = useTransform(smoothY, [-1, 1], [-5.5, 5.5]);

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (reducedMotion || !stageRef.current) return;
    const rect = stageRef.current.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    pointerX.set(Math.max(-1, Math.min(1, nx)));
    pointerY.set(Math.max(-1, Math.min(1, ny)));
  };

  const handleStagePointerLeave = () => {
    pointerX.set(0);
    pointerY.set(0);
  };

  // Compute trail checkpoint nodes for every goal (spaced cleanly along the curve)
  const goalCheckpoints = useMemo(() => {
    if (goals.length === 0) return [];
    const sorted = [...goals].sort((a, b) => a.progress - b.progress || a.title.localeCompare(b.title));
    return sorted.map((g, i) => {
      const slotPct = goals.length === 1 ? 72 : 16 + (i / (goals.length - 1)) * 72;
      const [cx, cy] = sampleTrailPct(slotPct);
      const remaining = g.milestones.filter((m) => !m.completed).length;
      return { goal: g, slotPct, cx, cy, remaining };
    });
  }, [goals, sampleTrailPct]);

  const triggerCelebrationAt = useCallback((pctVal: number) => {
    if (reducedMotion) return;
    const [cx, cy] = sampleTrailPct(pctVal);
    setConfetti({ x: cx, y: cy, particles: makeConfettiBurst() });
    window.setTimeout(() => setConfetti(null), 1400);
  }, [reducedMotion, sampleTrailPct]);

  const openCreate = () => {
    setEditing(null);
    setForm({
      title: '',
      description: '',
      category: 'Programming',
      horizon: 'annual',
      target_date: `${year}-12-31`,
      progress: 0,
      priority: 'medium',
      color: 'lavender',
    });
    setModalOpen(true);
  };

  const openEdit = (g: Goal) => {
    setEditing(g);
    setForm({
      title: g.title,
      description: g.description,
      category: g.category,
      horizon: g.horizon,
      target_date: g.target_date || '',
      progress: g.progress,
      priority: g.priority,
      color: g.color || 'lavender',
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editing) {
        const hitSummit = editing.progress < 100 && form.progress >= 100;
        await api('update_goal', { id: editing.id, input: { ...form, planning_year: year, status: editing.status } });
        toast(hitSummit ? 'Summit reached! Goal completed!' : 'Goal updated');
        if (hitSummit) triggerCelebrationAt(100);
      } else {
        const nid = await api<string>('create_goal', { input: { ...form, planning_year: year } });
        setSelectedId(nid);
        toast('Goal created!');
        if (form.progress >= 100) triggerCelebrationAt(100);
      }
      setModalOpen(false);
      await loadGoals();
      window.dispatchEvent(new CustomEvent('lifeos-data-changed'));
    } catch (err) {
      toast(String(err), 'error');
    }
  };

  const addMilestone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || !milestoneTitle.trim()) return;
    try {
      await api('add_goal_milestone', { goalId: selected.id, title: milestoneTitle.trim() });
      setMilestoneTitle('');
      await loadGoals();
    } catch (err) {
      toast(String(err), 'error');
    }
  };

  const toggleMilestone = async (id: string, completed: boolean) => {
    try {
      const pct = await api<number>('toggle_goal_milestone', { id, completed });
      if (previewMode) setPreviewMode(false);
      if (completed && pct >= 100) {
        toast('Summit reached! Goal completed!');
        const cp = goalCheckpoints.find((c) => c.goal.id === selectedId);
        triggerCelebrationAt(cp ? cp.slotPct : 100);
      }
      await loadGoals();
      window.dispatchEvent(new CustomEvent('lifeos-data-changed'));
    } catch (err) {
      toast(String(err), 'error');
    }
  };

  const togglePreviewClimb = () => {
    if (!previewMode) {
      setPreviewValue(liveTargetProgress);
      setPreviewMode(true);
    } else {
      setPreviewMode(false);
    }
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="space-y-5 max-w-[1440px] mx-auto">
        <PageHeader
          title="Goals & Goal Mountain"
          subtitle={`Multi-year vision planning — viewing ${year}`}
          actions={
            <div className="flex items-center justify-between gap-2 w-full sm:w-auto">
              {/* Shared-element sliding white pill year switcher */}
              <div className="relative flex items-center gap-0.5 bg-canvas-alt p-1 rounded-full overflow-x-auto max-w-full" style={{ scrollbarWidth: 'none' }}>
                {YEARS.map((y) => {
                  const active = year === y;
                  return (
                    <button
                      key={y}
                      type="button"
                      onClick={() => {
                        setYear(y);
                        setPinPopoverOpen(false);
                      }}
                      className={`relative px-3 sm:px-3.5 py-1 rounded-full text-[12px] font-extrabold whitespace-nowrap transition-colors z-10 ${
                        active ? 'text-[#5B43C4]' : 'text-ink-muted hover:text-ink'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="activeYearPill"
                          transition={reducedMotion ? { duration: 0 } : { type: 'spring', stiffness: 420, damping: 32 }}
                          className="absolute inset-0 bg-white rounded-full shadow-sm -z-10"
                        />
                      )}
                      {y}
                    </button>
                  );
                })}
              </div>

              <motion.button
                type="button"
                whileHover={{ scale: 1.03 }}
                whileTap={{ scale: 0.96 }}
                onClick={openCreate}
                className="clay-btn-primary inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-2 text-[12.5px] sm:text-[13px] font-bold whitespace-nowrap shrink-0"
              >
                <Plus size={16} /> New Goal
              </motion.button>
            </div>
          }
        />

        {/* Interactive Goal Mountain Diorama */}
        <section className="clay-card p-3.5 sm:p-5 overflow-hidden">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 mb-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <SquircleIcon icon={Mountain} color="mint" size="md" />
              <div className="min-w-0">
                <h2 className="text-[15.5px] sm:text-[16px] font-extrabold text-ink truncate">
                  {previewMode ? 'Preview Climb' : `${year} Goal Mountain`}
                </h2>
                <p className="text-[11.5px] sm:text-[12px] text-ink-muted leading-snug">
                  {previewMode
                    ? `Scrubbing trail preview (${Math.round(previewValue)}%) — live progress untouched`
                    : `Tap checkpoints to inspect milestones · tap the pin for stats (${activeProgress}%)`}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
              {activeProgress >= 100 && (
                <StatusPill color="butter">
                  <Sparkles size={13} /> Summit Unlocked!
                </StatusPill>
              )}
              <motion.button
                type="button"
                whileHover={{ scale: 1.03 }}
                whileTap={{ scale: 0.96 }}
                onClick={togglePreviewClimb}
                className={`px-3 py-1.5 rounded-full text-[12px] font-bold whitespace-nowrap inline-flex items-center gap-1.5 transition-colors ml-auto sm:ml-0 ${
                  previewMode ? 'bg-[#6C5CE7] text-white' : 'clay-btn-secondary text-ink-secondary'
                }`}
                title="Scrub 0%–100% to preview the trail climb and tune checkpoints"
              >
                <Eye size={13} /> {previewMode ? 'Exit Preview' : 'Preview Climb'}
              </motion.button>
            </div>
          </div>

          {/* Subtle Preview Climb Scrubber */}
          <AnimatePresence>
            {previewMode && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="overflow-hidden"
              >
                <div className="flex flex-wrap items-center gap-3 mb-3 px-4 py-2.5 rounded-[14px] bg-lavender-tint/60">
                  <span className="text-[12px] font-extrabold text-lavender-dark whitespace-nowrap">
                    Trail Scrub: {Math.round(previewValue)}%
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={previewValue}
                    onChange={(e) => setPreviewValue(Number(e.target.value))}
                    className="flex-1 min-w-[160px] accent-[#6C5CE7]"
                    aria-label="Preview climb progress"
                  />
                  <button
                    type="button"
                    onClick={() => setPreviewValue(liveTargetProgress)}
                    className="inline-flex items-center gap-1 text-[11.5px] font-bold text-ink-secondary hover:text-lavender-dark"
                  >
                    <RotateCcw size={12} /> Reset
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Seamless 16:9 Centered Diorama Stage with Multi-layer Parallax */}
          <div
            ref={stageRef}
            onPointerMove={handleStagePointerMove}
            onPointerLeave={handleStagePointerLeave}
            onClick={() => pinPopoverOpen && setPinPopoverOpen(false)}
            className="relative w-full rounded-[20px] overflow-hidden select-none flex items-center justify-center"
            style={{
              background: 'linear-gradient(180deg, #CFE4F4 0%, #D9EAF6 74%, #EAE6F4 100%)',
              boxShadow: 'var(--shadow-clay-inset)',
            }}
          >
            {/* Sky Soft Ambient Drift Layer (Layer 1) */}
            <motion.div
              style={{ x: reducedMotion ? 0 : skyX, y: reducedMotion ? 0 : skyY }}
              className="pointer-events-none absolute inset-0"
            >
              <div
                className="absolute -top-8 left-[10%] w-64 h-28 rounded-full bg-white/30 blur-2xl gm-cloud"
              />
              <div
                className="absolute top-[8%] right-[12%] w-56 h-24 rounded-full bg-white/25 blur-2xl gm-cloud-alt"
              />
            </motion.div>

            {/* Exact 16:9 Stage keeping every SVG & pin pixel-locked to goal-mountain.jpg */}
            <div className="relative w-full max-w-[920px] aspect-[16/9]">
              {/* Mountain Artwork + SVG Trail Layer (Layer 2) */}
              <motion.div
                style={{ x: reducedMotion ? 0 : mountainX, y: reducedMotion ? 0 : mountainY }}
                className="absolute inset-0"
              >
                <img
                  src="/assets/goal-mountain.jpg"
                  alt="Pastel 3D Goal Mountain"
                  draggable={false}
                  className="w-full h-full object-cover pointer-events-none"
                />

                {/* Campfire Smoke Puffs near Basecamp Tents */}
                <div className="pointer-events-none absolute" style={{ left: '21.6%', top: '74.5%' }}>
                  <span className="gm-smoke absolute w-3 h-3 rounded-full bg-white/70 blur-[2px]" style={{ animationDelay: '0s' }} />
                  <span className="gm-smoke absolute w-2.5 h-2.5 rounded-full bg-white/60 blur-[2px]" style={{ left: 3, animationDelay: '1.2s' }} />
                  <span className="gm-smoke absolute w-3.5 h-3.5 rounded-full bg-white/55 blur-[3px]" style={{ left: -2, animationDelay: '2.4s' }} />
                </div>

                {/* Twinkling Summit Glint at the Flagpole Peak */}
                <div
                  className="pointer-events-none absolute gm-glint text-[#FFF7D6]"
                  style={{ left: '67.2%', top: '8.4%' }}
                >
                  <Sparkles size={19} strokeWidth={2.4} style={{ filter: 'drop-shadow(0 0 6px rgba(255, 224, 102, 0.95))' }} />
                </div>

                {/* Responsive SVG Trail Overlay */}
                <svg
                  viewBox={`0 0 ${VB_W} ${VB_H}`}
                  className="absolute inset-0 w-full h-full pointer-events-none"
                  aria-hidden="true"
                >
                  <defs>
                    <filter id="gmTrailGlow" x="-20%" y="-20%" width="140%" height="140%">
                      <feGaussianBlur stdDeviation="3.2" result="blur" />
                      <feMerge>
                        <feMergeNode in="blur" />
                        <feMergeNode in="SourceGraphic" />
                      </feMerge>
                    </filter>
                    <mask id="gmProgressMask">
                      <path
                        d={TRAIL_PATH_D}
                        fill="none"
                        stroke="#FFFFFF"
                        strokeWidth="12"
                        strokeLinecap="round"
                        pathLength={100}
                        strokeDasharray={100}
                        strokeDashoffset={Math.max(0, 100 - strokePct)}
                      />
                    </mask>
                  </defs>

                  {/* Subtle dashed guide along the entire dirt trail */}
                  <path
                    ref={trailPathRef}
                    d={TRAIL_PATH_D}
                    fill="none"
                    stroke="rgba(108, 92, 231, 0.28)"
                    strokeWidth="4.5"
                    strokeLinecap="round"
                    strokeDasharray="6 10"
                  />

                  {/* Glowing filled progress stroke behind the explorer pin */}
                  <path
                    d={TRAIL_PATH_D}
                    fill="none"
                    stroke="#6C5CE7"
                    strokeWidth="6"
                    strokeLinecap="round"
                    pathLength={100}
                    strokeDasharray={100}
                    strokeDashoffset={Math.max(0, 100 - strokePct)}
                    filter="url(#gmTrailGlow)"
                    opacity={strokePct > 0.5 ? 0.85 : 0}
                  />

                  {/* Animated flowing white dashes clipped inside completed progress */}
                  <path
                    d={TRAIL_PATH_D}
                    fill="none"
                    stroke="rgba(255,255,255,0.88)"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    strokeDasharray="6 12"
                    className="gm-dash-flow"
                    mask="url(#gmProgressMask)"
                    opacity={strokePct > 0.5 ? 0.92 : 0}
                  />
                </svg>

                {/* Clickable Goal Checkpoint Nodes with Frosted-Glass Hover Tooltips */}
                {goalCheckpoints.map(({ goal, cx, cy, remaining }) => {
                  const isSelected = selectedId === goal.id;
                  const isDone = goal.progress >= 100;
                  const isHovered = hoveredCheckpointId === goal.id;
                  return (
                    <div
                      key={goal.id}
                      className="absolute -translate-x-1/2 -translate-y-1/2 z-10"
                      style={{ left: `${cx}%`, top: `${cy}%` }}
                    >
                      <motion.button
                        type="button"
                        whileHover={{ scale: 1.18 }}
                        whileTap={{ scale: 0.92 }}
                        onMouseEnter={() => setHoveredCheckpointId(goal.id)}
                        onMouseLeave={() => setHoveredCheckpointId(null)}
                        onFocus={() => setHoveredCheckpointId(goal.id)}
                        onBlur={() => setHoveredCheckpointId(null)}
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedId(goal.id);
                          setPinPopoverOpen(false);
                        }}
                        aria-label={`Goal checkpoint: ${goal.title} (${goal.progress}%)`}
                        className={`w-7 h-7 rounded-full flex items-center justify-center border-[2.5px] border-white shadow-md transition-shadow ${
                          isSelected ? 'ring-[3px] ring-[#6C5CE7]/60' : ''
                        }`}
                        style={{
                          background: isDone
                            ? 'linear-gradient(145deg, #74C99A, #3DA56D)'
                            : isSelected
                              ? 'linear-gradient(145deg, #9B84F0, #6C5CE7)'
                              : '#FFFFFF',
                          color: isDone || isSelected ? '#FFFFFF' : '#6C5CE7',
                        }}
                      >
                        {isDone ? <Check size={13} strokeWidth={3} /> : <Flag size={12} strokeWidth={2.5} />}
                      </motion.button>

                      {/* Floating Frosted-Glass Tooltip */}
                      <AnimatePresence>
                        {isHovered && (
                          <motion.div
                            initial={{ opacity: 0, y: 6, scale: 0.95 }}
                            animate={{ opacity: 1, y: 0, scale: 1 }}
                            exit={{ opacity: 0, y: 4, scale: 0.95 }}
                            transition={{ duration: 0.16 }}
                            className="pointer-events-none absolute bottom-full left-1/2 -translate-x-1/2 mb-2.5 w-48 px-3 py-2 rounded-[14px] text-left z-30"
                            style={{
                              background: 'rgba(255, 253, 251, 0.86)',
                              backdropFilter: 'blur(10px)',
                              boxShadow: '0 10px 26px -6px rgba(35, 29, 54, 0.24), inset 0 1px 1px rgba(255,255,255,0.9)',
                              border: '1px solid rgba(108, 92, 231, 0.18)',
                            }}
                          >
                            <div className="text-[12px] font-extrabold text-ink truncate">{goal.title}</div>
                            <div className="flex items-center justify-between gap-2 mt-1 text-[11px] font-bold">
                              <span className={isDone ? 'text-[#2F8F5B]' : 'text-[#6C5CE7]'}>{goal.progress}% complete</span>
                              <span className="text-ink-muted">
                                {goal.milestones.length === 0
                                  ? 'No steps yet'
                                  : remaining === 0
                                    ? 'All done!'
                                    : `${remaining} left`}
                              </span>
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  );
                })}

                {/* Pastel Confetti Celebration Burst */}
                <AnimatePresence>
                  {confetti && (
                    <div
                      key={confetti.particles[0]?.id}
                      className="pointer-events-none absolute z-30"
                      style={{ left: `${confetti.x}%`, top: `${confetti.y}%` }}
                    >
                      {confetti.particles.map((p) => (
                        <motion.span
                          key={p.id}
                          initial={{ x: 0, y: 0, opacity: 1, scale: 0.5, rotate: 0 }}
                          animate={{ x: p.dx, y: p.dy, opacity: 0, scale: 1.05, rotate: p.rot }}
                          exit={{ opacity: 0 }}
                          transition={{ duration: 1.15, ease: [0.22, 1, 0.36, 1] }}
                          className={`absolute -translate-x-1/2 -translate-y-1/2 ${p.isCircle ? 'rounded-full' : 'rounded-[2px]'}`}
                          style={{
                            width: p.size,
                            height: p.isCircle ? p.size : p.size * 0.6,
                            backgroundColor: p.color,
                          }}
                        />
                      ))}
                    </div>
                  )}
                </AnimatePresence>
              </motion.div>

              {/* Soft Floating Cloud Highlights Layer (Layer 3) */}
              <motion.div
                style={{ x: reducedMotion ? 0 : cloudX, y: reducedMotion ? 0 : cloudY }}
                className="pointer-events-none absolute inset-0"
              >
                <div
                  className="gm-cloud absolute w-24 h-7 rounded-full bg-white/45 blur-md"
                  style={{ left: '34%', top: '31%' }}
                />
                <div
                  className="gm-cloud-alt absolute w-20 h-6 rounded-full bg-white/40 blur-md"
                  style={{ left: '53%', top: '17%' }}
                />
                <div
                  className="gm-cloud absolute w-24 h-7 rounded-full bg-white/40 blur-md"
                  style={{ left: '70%', top: '28%' }}
                />
              </motion.div>

              {/* Animated Explorer Pin Layer (Layer 4 — deepest parallax) */}
              <motion.div
                style={{
                  left: `${pinCoords[0]}%`,
                  top: `${pinCoords[1]}%`,
                  x: reducedMotion ? 0 : pinParX,
                  y: reducedMotion ? 0 : pinParY,
                }}
                className="absolute -translate-x-1/2 -translate-y-full z-20"
              >
                <div className="relative flex flex-col items-center gm-pin-bob">
                  {/* Purple Rolling % Pill with Spring Scale Pop */}
                  <motion.div
                    key={pillPopKey}
                    initial={pillPopKey > 0 && !reducedMotion ? { scale: 1 } : false}
                    animate={pillPopKey > 0 && !reducedMotion ? { scale: [1, 1.2, 1] } : { scale: 1 }}
                    transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
                    className="px-2.5 py-0.5 rounded-full text-[11px] font-extrabold text-white mb-1 whitespace-nowrap tabular-nums"
                    style={{ background: '#6C5CE7', boxShadow: '0 4px 12px rgba(35,29,54,0.3)' }}
                  >
                    <RollingPercent value={activeProgress} reduced={reducedMotion} />
                  </motion.div>

                  {/* Expanding Radar Pulse Ring behind Orange Explorer Pin */}
                  <div className="relative flex items-center justify-center">
                    <span
                      className="gm-radar pointer-events-none absolute top-1/2 left-1/2 w-9 h-9 rounded-full"
                      style={{ background: 'rgba(230, 138, 92, 0.42)' }}
                    />
                    <motion.button
                      type="button"
                      whileHover={{ scale: 1.12 }}
                      whileTap={{ scale: 0.94 }}
                      onClick={(e) => {
                        e.stopPropagation();
                        setPinPopoverOpen((v) => !v);
                      }}
                      title="Click for climb summary"
                      aria-label="Explorer pin — view climb stats"
                      className="relative w-9 h-9 rounded-full border-[3px] border-white flex items-center justify-center text-white cursor-pointer"
                      style={{
                        background: 'linear-gradient(145deg, #F2A58A, #E68A5C)',
                        boxShadow: '0 6px 16px rgba(35,29,54,0.32)',
                      }}
                    >
                      <Sparkles size={15} strokeWidth={2.4} />
                    </motion.button>
                  </div>

                  {/* Explorer Quick-Stats Popover */}
                  <AnimatePresence>
                    {pinPopoverOpen && (
                      <motion.div
                        initial={{ opacity: 0, y: 8, scale: 0.94 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 6, scale: 0.94 }}
                        transition={{ duration: 0.18 }}
                        onClick={(e) => e.stopPropagation()}
                        className="absolute bottom-full left-1/2 -translate-x-1/2 mb-3 w-64 p-3 rounded-[16px] text-left z-40"
                        style={{
                          background: 'rgba(255, 253, 251, 0.93)',
                          backdropFilter: 'blur(12px)',
                          boxShadow: '0 14px 32px -8px rgba(35, 29, 54, 0.28)',
                          border: '1px solid rgba(108, 92, 231, 0.2)',
                        }}
                      >
                        <div className="flex items-center justify-between gap-2 mb-1.5">
                          <span className="text-[11.5px] font-extrabold text-[#5B43C4] uppercase tracking-wider">
                            Climb Summary
                          </span>
                          <button
                            type="button"
                            onClick={() => setPinPopoverOpen(false)}
                            className="text-ink-muted hover:text-ink"
                            aria-label="Close summary"
                          >
                            <X size={13} />
                          </button>
                        </div>
                        <div className="space-y-1 text-[12px] font-bold text-ink">
                          <div className="flex justify-between">
                            <span className="text-ink-secondary">Overall Climb</span>
                            <span className="tabular-nums text-[#6C5CE7]">{overallStats.overallProgress}%</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-ink-secondary">Completed Milestones</span>
                            <span className="tabular-nums text-[#2F8F5B]">
                              {overallStats.completedMilestones}/{overallStats.totalMilestones}
                            </span>
                          </div>
                          <div className="flex justify-between gap-2 pt-1 border-t border-[rgba(60,48,92,0.08)]">
                            <span className="text-ink-secondary shrink-0">Next Checkpoint</span>
                            <span className="truncate text-ink">
                              {overallStats.nextGoal ? overallStats.nextGoal.title : 'Summit reached!'}
                            </span>
                          </div>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </motion.div>
            </div>
          </div>
        </section>

        {/* Crossfading Year Content: Goals List + Milestones Panel */}
        <AnimatePresence mode="wait">
          <motion.div
            key={year}
            initial={reducedMotion ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reducedMotion ? undefined : { opacity: 0, y: -8 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            className="grid grid-cols-1 lg:grid-cols-3 gap-4"
          >
            {/* Goals List */}
            <div className="lg:col-span-2 space-y-3">
              {goals.length === 0 ? (
                <div className="clay-card p-6">
                  <EmptyState
                    icon={Mountain}
                    title={`No goals set for ${year}`}
                    description="Add an annual, quarterly, monthly, or weekly goal to begin your climb."
                    action={
                      <motion.button
                        whileHover={{ scale: 1.03 }}
                        whileTap={{ scale: 0.96 }}
                        onClick={openCreate}
                        className="clay-btn-primary px-5 py-2 text-[13px] font-bold"
                      >
                        Create Your First Goal
                      </motion.button>
                    }
                  />
                </div>
              ) : (
                goals.map((g) => (
                  <motion.div
                    key={g.id}
                    layout
                    onClick={() => setSelectedId(g.id)}
                    className={`clay-card clay-card-hover p-4 cursor-pointer transition-shadow ${
                      selectedId === g.id ? 'ring-2 ring-[#6C5CE7]/65' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <div className="min-w-0 flex-1">
                        <h3 className="text-[15px] font-extrabold text-ink leading-snug break-words">{g.title}</h3>
                      </div>
                      <div className="flex items-center gap-0.5 shrink-0 -mr-1">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            openEdit(g);
                          }}
                          className="w-8 h-8 rounded-full hover:bg-lavender-tint flex items-center justify-center text-ink-secondary"
                          aria-label="Edit goal"
                        >
                          <Edit3 size={15} />
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setDeleteTarget(g);
                          }}
                          className="w-8 h-8 rounded-full hover:bg-[#FDE6E4] flex items-center justify-center text-[#A32D27]"
                          aria-label="Delete goal"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 mb-2">
                      <StatusPill color={g.color || 'lavender'}>{g.category}</StatusPill>
                      <StatusPill color={g.status === 'completed' ? 'mint' : 'sky'}>{g.horizon}</StatusPill>
                    </div>
                    {g.description && <p className="text-[12.5px] text-ink-secondary mb-2.5 leading-relaxed">{g.description}</p>}
                    <div className="flex items-center gap-3">
                      <div className="flex-1">
                        <PastelBar value={g.progress} color={g.color || 'lavender'} height={9} />
                      </div>
                      <span className="text-[13px] font-extrabold text-ink tabular-nums w-10 text-right">
                        {g.progress}%
                      </span>
                    </div>
                  </motion.div>
                ))
              )}
            </div>

            {/* Milestones Panel with AnimatePresence stagger */}
            <div className="clay-card p-5 h-fit">
              <h3 className="text-[16px] font-extrabold text-ink mb-1">Milestones</h3>
              <AnimatePresence mode="wait">
                {selected ? (
                  <motion.div
                    key={selected.id}
                    initial={reducedMotion ? false : { opacity: 0, x: 10 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={reducedMotion ? undefined : { opacity: 0, x: -8 }}
                    transition={{ duration: 0.2 }}
                  >
                    <p className="text-[12px] font-semibold text-ink-muted mb-3.5 tabular-nums">
                      {selected.milestones.length === 0
                        ? 'No milestone steps yet'
                        : `${selected.milestones.filter((m) => m.completed).length} of ${selected.milestones.length} completed`}
                    </p>
                    <form onSubmit={addMilestone} className="flex items-center gap-2 mb-4">
                      <input
                        value={milestoneTitle}
                        onChange={(e) => setMilestoneTitle(e.target.value)}
                        placeholder="Add milestone step..."
                        className="clay-input flex-1 min-w-0 h-10 px-3.5 text-[13px] rounded-[14px]"
                      />
                      <motion.button
                        type="submit"
                        whileHover={{ scale: 1.03 }}
                        whileTap={{ scale: 0.96 }}
                        className="clay-btn-primary h-10 px-4 text-[12.5px] font-bold rounded-[14px] shrink-0"
                      >
                        Add
                      </motion.button>
                    </form>
                    <div className="space-y-2">
                      {selected.milestones.length === 0 ? (
                        <motion.p
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          className="text-[12.5px] text-ink-muted py-3"
                        >
                          No milestones yet. Checking off milestones automatically updates goal progress!
                        </motion.p>
                      ) : (
                        selected.milestones.map((m, idx) => (
                          <motion.div
                            key={m.id}
                            initial={reducedMotion ? false : { opacity: 0, y: 8 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, scale: 0.96 }}
                            transition={{ duration: 0.2, delay: reducedMotion ? 0 : idx * 0.04 }}
                            className="flex items-center gap-2.5 p-2.5 rounded-[12px] bg-canvas-alt/70"
                          >
                            <motion.button
                              type="button"
                              whileHover={{ scale: 1.12 }}
                              whileTap={{ scale: 0.88 }}
                              onClick={() => void toggleMilestone(m.id, !m.completed)}
                              className="shrink-0"
                              aria-label={m.completed ? `Mark ${m.title} incomplete` : `Complete ${m.title}`}
                            >
                              {m.completed ? (
                                <CheckCircle2 size={19} className="text-[#3DA56D]" />
                              ) : (
                                <Circle size={19} className="text-ink-muted hover:text-[#6C5CE7]" />
                              )}
                            </motion.button>
                            <span
                              className={`text-[13px] font-bold flex-1 ${
                                m.completed ? 'line-through text-ink-muted' : 'text-ink'
                              }`}
                            >
                              {m.title}
                            </span>
                            <button
                              type="button"
                              onClick={async () => {
                                await api('delete_goal_milestone', { id: m.id });
                                await loadGoals();
                              }}
                              className="text-ink-muted hover:text-[#A32D27]"
                              aria-label="Delete milestone"
                            >
                              <Trash2 size={14} />
                            </button>
                          </motion.div>
                        ))
                      )}
                    </div>
                  </motion.div>
                ) : (
                  <motion.div
                    key="empty"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="py-6 text-center"
                  >
                    <p className="text-[12px] text-ink-muted mb-1">Select a goal to manage milestones</p>
                    <p className="text-[12.5px] text-ink-muted">Click any checkpoint node on the mountain trail.</p>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </motion.div>
        </AnimatePresence>

        {/* Create/Edit Modal */}
        <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Goal' : 'Create Goal'}>
          <form onSubmit={handleSave} className="space-y-3.5">
            <div>
              <label className="block text-[12px] font-bold text-ink-secondary mb-1">Goal Title</label>
              <input
                required
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                className="clay-input w-full px-3.5 py-2.5 text-[14px]"
              />
            </div>
            <div>
              <label className="block text-[12px] font-bold text-ink-secondary mb-1">Description</label>
              <textarea
                rows={2}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                className="clay-input w-full px-3.5 py-2 text-[13.5px]"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[12px] font-bold text-ink-secondary mb-1">Category</label>
                <select
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                  className="clay-input w-full px-3 py-2 text-[13px]"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[12px] font-bold text-ink-secondary mb-1">Horizon</label>
                <select
                  value={form.horizon}
                  onChange={(e) => setForm({ ...form, horizon: e.target.value })}
                  className="clay-input w-full px-3 py-2 text-[13px]"
                >
                  {HORIZONS.map((h) => (
                    <option key={h} value={h}>
                      {h.replace('_', ' ')}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[12px] font-bold text-ink-secondary mb-1">Target Date</label>
                <input
                  type="date"
                  value={form.target_date}
                  onChange={(e) => setForm({ ...form, target_date: e.target.value })}
                  className="clay-input w-full px-3 py-2 text-[13px]"
                />
              </div>
              <div>
                <label className="block text-[12px] font-bold text-ink-secondary mb-1">Progress: {form.progress}%</label>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={form.progress}
                  onChange={(e) => setForm({ ...form, progress: Number(e.target.value) })}
                  className="w-full accent-[#6C5CE7]"
                />
              </div>
            </div>
            <div>
              <label className="block text-[12px] font-bold text-ink-secondary mb-1.5">Color Theme</label>
              <ColorPicker value={form.color} onChange={(color) => setForm({ ...form, color })} />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="clay-btn-secondary px-4 py-2 text-[13px] font-bold"
              >
                Cancel
              </button>
              <motion.button
                type="submit"
                whileHover={{ scale: 1.03 }}
                whileTap={{ scale: 0.96 }}
                className="clay-btn-primary px-5 py-2 text-[13px] font-bold"
              >
                {editing ? 'Update Goal' : 'Create Goal'}
              </motion.button>
            </div>
          </form>
        </Modal>

        <ConfirmDialog
          open={!!deleteTarget}
          title="Delete Goal"
          message={`Remove "${deleteTarget?.title}"? Its milestones will be hidden with it.`}
          onCancel={() => setDeleteTarget(null)}
          onConfirm={async () => {
            if (deleteTarget) {
              await api('delete_goal', { id: deleteTarget.id });
              toast('Goal deleted');
              setDeleteTarget(null);
              await loadGoals();
              window.dispatchEvent(new CustomEvent('lifeos-data-changed'));
            }
          }}
        />
      </div>
    </MotionConfig>
  );
}
