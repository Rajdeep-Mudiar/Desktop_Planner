import React, { useCallback, useEffect, useState } from 'react';
import {
  Plus,
  BookMarked,
  Trash2,
  Clock,
  Edit3,
  Flame,
  GraduationCap,
  CalendarClock,
  Minus,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { api, isTauri, todayStr } from '@/services/api';
import { useAppStore } from '@/stores/appStore';
import type { PastelColor } from '@/types';
import { ColorPicker, ConfirmDialog, EmptyState, Modal, PageHeader, PastelBar, SquircleIcon, StatusPill } from '@/components/ui/Clay';
import { FlashcardsPanel } from '@/components/FlashcardsPanel';
import { ReadingListPanel } from '@/components/ReadingListPanel';

interface SkillRow {
  id: string;
  name: string;
  category: string;
  current_level: number;
  calculated_level?: number;
  target_hours: number;
  logged_minutes: number;
  color: PastelColor;
}

interface CourseRow {
  id: string;
  title: string;
  platform: string;
  total_lessons: number;
  completed_lessons: number;
  status: string;
}

interface SessionRow {
  id: string;
  skill_id?: string | null;
  course_id?: string | null;
  skill_name?: string | null;
  course_title?: string | null;
  session_date: string;
  duration_minutes: number;
  topic: string;
  notes?: string;
}

interface LearningData {
  skills: SkillRow[];
  courses: CourseRow[];
  sessions: SessionRow[];
  total_minutes: number;
  week_minutes: number;
  active_courses: number;
  study_streak: number;
}

export function formatStudyDuration(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  if (m < 60) return `${m}m`;
  const hrs = Math.floor(m / 60);
  const rem = m % 60;
  return rem === 0 ? `${hrs}h` : `${hrs}h ${rem}m`;
}

export function calcSkillPct(loggedMinutes: number, targetHours: number): number {
  const denom = Math.max(1, targetHours) * 60;
  return Math.max(0, Math.min(100, Math.round((loggedMinutes / denom) * 100)));
}

const INITIAL_SESSION_LIMIT = 8;

export default function LearningPage() {
  const { toast } = useAppStore();
  const [data, setData] = useState<LearningData | null>(null);
  const [showAllSessions, setShowAllSessions] = useState(false);

  const [skillModal, setSkillModal] = useState(false);
  const [editingSkill, setEditingSkill] = useState<SkillRow | null>(null);
  const [sf, setSf] = useState({ name: '', category: 'Programming', target_hours: 40, color: 'sky' as PastelColor });

  const [courseModal, setCourseModal] = useState(false);
  const [editingCourse, setEditingCourse] = useState<CourseRow | null>(null);
  const [cf, setCf] = useState({ title: '', platform: '', total_lessons: 20, completed_lessons: 0 });

  const [sessionModal, setSessionModal] = useState(false);
  const [editingSession, setEditingSession] = useState<SessionRow | null>(null);
  const [ses, setSes] = useState({ skill_id: '', course_id: '', topic: '', duration_minutes: 45, session_date: todayStr(), notes: '' });

  const [deleteTarget, setDeleteTarget] = useState<{ kind: 'skill' | 'course' | 'session'; id: string; title: string } | null>(null);

  const loadData = useCallback(async () => {
    if (!isTauri()) return;
    try {
      setData(await api<LearningData>('get_learning_overview'));
    } catch (err) {
      toast(String(err), 'error');
    }
  }, [toast]);

  useEffect(() => { void loadData(); }, [loadData]);

  const notifyChange = () => window.dispatchEvent(new CustomEvent('lifeos-data-changed'));

  const openNewSkill = () => {
    setEditingSkill(null);
    setSf({ name: '', category: 'Programming', target_hours: 40, color: 'sky' });
    setSkillModal(true);
  };

  const openEditSkill = (sk: SkillRow) => {
    setEditingSkill(sk);
    setSf({ name: sk.name, category: sk.category, target_hours: sk.target_hours, color: sk.color || 'sky' });
    setSkillModal(true);
  };

  const openNewCourse = () => {
    setEditingCourse(null);
    setCf({ title: '', platform: '', total_lessons: 20, completed_lessons: 0 });
    setCourseModal(true);
  };

  const openEditCourse = (c: CourseRow) => {
    setEditingCourse(c);
    setCf({ title: c.title, platform: c.platform, total_lessons: c.total_lessons, completed_lessons: c.completed_lessons });
    setCourseModal(true);
  };

  const openNewSession = () => {
    setEditingSession(null);
    setSes({ skill_id: '', course_id: '', topic: '', duration_minutes: 45, session_date: todayStr(), notes: '' });
    setSessionModal(true);
  };

  const openEditSession = (s: SessionRow) => {
    setEditingSession(s);
    setSes({
      skill_id: s.skill_id || '',
      course_id: s.course_id || '',
      topic: s.topic || '',
      duration_minutes: s.duration_minutes,
      session_date: s.session_date,
      notes: s.notes || '',
    });
    setSessionModal(true);
  };

  const quickLogHour = async (sk: SkillRow) => {
    try {
      await api('add_learning_session', {
        skillId: sk.id,
        courseId: null,
        sessionDate: todayStr(),
        durationMinutes: 60,
        topic: `${sk.name} practice`,
        notes: null,
      });
      toast(`Logged +1h for ${sk.name}!`);
      await loadData();
      notifyChange();
    } catch (err) {
      toast(String(err), 'error');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      if (deleteTarget.kind === 'skill') {
        await api('delete_skill', { id: deleteTarget.id });
        toast('Skill deleted');
      } else if (deleteTarget.kind === 'course') {
        await api('delete_course', { id: deleteTarget.id });
        toast('Course deleted');
      } else {
        await api('delete_learning_session', { id: deleteTarget.id });
        toast('Session deleted');
      }
      setDeleteTarget(null);
      await loadData();
      notifyChange();
    } catch (err) {
      toast(String(err), 'error');
    }
  };

  const allSessions = data?.sessions ?? [];
  const visibleSessions = showAllSessions ? allSessions : allSessions.slice(0, INITIAL_SESSION_LIMIT);

  return (
    <div className="space-y-5 max-w-[1440px] mx-auto">
      <PageHeader
        title="Learning & Skills"
        subtitle="Track skill mastery, courses, and daily study sessions"
        actions={
          <>
            <button onClick={openNewSession} className="clay-btn-secondary px-3.5 py-2 text-[12.5px] font-bold inline-flex items-center gap-1.5"><Clock size={14} /> Log Study</button>
            <button onClick={openNewCourse} className="clay-btn-secondary px-3.5 py-2 text-[12.5px] font-bold inline-flex items-center gap-1"><Plus size={14} /> Course</button>
            <button onClick={openNewSkill} className="clay-btn-primary px-4 py-2 text-[13px] font-bold inline-flex items-center gap-1.5"><Plus size={15} /> Skill</button>
          </>
        }
      />

      {/* Summary Stat Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="clay-tinted p-4 flex items-center gap-3.5" style={{ background: 'linear-gradient(160deg,#EFEAFD,#FFFFFF)' }}>
          <SquircleIcon icon={Clock} color="lavender" size="md" />
          <div>
            <div className="text-[11.5px] font-bold text-ink-secondary">Total Logged</div>
            <div className="text-[22px] font-extrabold text-ink tabular-nums leading-tight">
              {((data?.total_minutes ?? 0) / 60).toFixed(1)} hrs
            </div>
          </div>
        </div>
        <div className="clay-tinted p-4 flex items-center gap-3.5" style={{ background: 'linear-gradient(160deg,#E8F2FE,#FFFFFF)' }}>
          <SquircleIcon icon={CalendarClock} color="sky" size="md" />
          <div>
            <div className="text-[11.5px] font-bold text-ink-secondary">Hours This Week</div>
            <div className="text-[22px] font-extrabold text-ink tabular-nums leading-tight">
              {((data?.week_minutes ?? 0) / 60).toFixed(1)} hrs
            </div>
          </div>
        </div>
        <div className="clay-tinted p-4 flex items-center gap-3.5" style={{ background: 'linear-gradient(160deg,#FEF3D4,#FFFFFF)' }}>
          <SquircleIcon icon={GraduationCap} color="butter" size="md" />
          <div>
            <div className="text-[11.5px] font-bold text-ink-secondary">Active Courses</div>
            <div className="text-[22px] font-extrabold text-ink tabular-nums leading-tight">
              {data?.active_courses ?? 0}
            </div>
          </div>
        </div>
        <div className="clay-tinted p-4 flex items-center gap-3.5" style={{ background: 'linear-gradient(160deg,#E6F6EC,#FFFFFF)' }}>
          <SquircleIcon icon={Flame} color="mint" size="md" />
          <div>
            <div className="text-[11.5px] font-bold text-ink-secondary">Study Streak</div>
            <div className="text-[22px] font-extrabold text-ink tabular-nums leading-tight">
              {data?.study_streak ?? 0} day{(data?.study_streak ?? 0) === 1 ? '' : 's'}
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Skills & Mastery */}
        <section className="clay-card p-5 space-y-3.5">
          <h2 className="text-[16px] font-extrabold text-ink">Skills &amp; Mastery</h2>
          {(!data?.skills || data.skills.length === 0) ? (
            <EmptyState icon={BookMarked} color="sky" title="No skills tracked yet" description="Add C++, Python, DSA, React, AI/ML, or custom skills." />
          ) : (
            data.skills.map((sk) => {
              const actualPct = calcSkillPct(sk.logged_minutes, sk.target_hours);
              const hoursLogged = (sk.logged_minutes / 60).toFixed(1);
              return (
                <div key={sk.id} className="p-3.5 rounded-[14px] bg-canvas-alt/65 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <span className="text-[14px] font-extrabold text-ink truncate">{sk.name}</span>
                      <StatusPill color={sk.color || 'sky'}>{sk.category}</StatusPill>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-[12px] font-bold text-ink-muted tabular-nums mr-1">
                        {hoursLogged}h / {sk.target_hours}h
                      </span>
                      <button
                        type="button"
                        onClick={() => void quickLogHour(sk)}
                        title="Quick log +1 hour today"
                        className="clay-btn-secondary px-2.5 py-1 text-[11.5px] font-bold text-[#5B43C4]"
                      >
                        +1h
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditSkill(sk)}
                        className="w-7 h-7 rounded-full hover:bg-lavender-tint flex items-center justify-center text-ink-secondary"
                        aria-label={`Edit ${sk.name}`}
                      >
                        <Edit3 size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget({ kind: 'skill', id: sk.id, title: sk.name })}
                        className="w-7 h-7 rounded-full hover:bg-[#FDE6E4] flex items-center justify-center text-[#A32D27]"
                        aria-label={`Delete ${sk.name}`}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="flex-1">
                      <PastelBar value={actualPct} color={actualPct >= 100 ? 'mint' : (sk.color || 'sky')} height={9} />
                    </div>
                    <span className="text-[12.5px] font-extrabold text-ink tabular-nums w-10 text-right">{actualPct}%</span>
                  </div>
                </div>
              );
            })
          )}
        </section>

        {/* Courses */}
        <section className="clay-card p-5 space-y-3.5">
          <h2 className="text-[16px] font-extrabold text-ink">Courses</h2>
          {(!data?.courses || data.courses.length === 0) ? (
            <p className="text-[13px] text-ink-muted py-6 text-center">No active courses yet.</p>
          ) : (
            data.courses.map((c) => {
              const pct = c.total_lessons > 0 ? Math.min(100, Math.round((c.completed_lessons / c.total_lessons) * 100)) : 0;
              return (
                <div key={c.id} className="p-3.5 rounded-[14px] bg-canvas-alt/65 space-y-2.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[14px] font-extrabold text-ink">{c.title}</span>
                        {pct >= 100 && <StatusPill color="mint">Completed</StatusPill>}
                      </div>
                      <div className="text-[11.5px] text-ink-muted mt-0.5">
                        {c.platform || 'Self-paced'} · {c.completed_lessons}/{c.total_lessons} lessons
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={c.completed_lessons <= 0}
                        onClick={async () => {
                          await api('update_course_progress', {
                            id: c.id,
                            completedLessons: Math.max(0, c.completed_lessons - 1),
                            totalLessons: c.total_lessons,
                          });
                          await loadData();
                        }}
                        title="Undo 1 lesson"
                        aria-label="Undo 1 lesson"
                        className="w-7 h-7 rounded-full bg-white shadow-sm flex items-center justify-center text-ink-secondary disabled:opacity-35 hover:bg-lavender-tint"
                      >
                        <Minus size={13} />
                      </button>
                      <button
                        type="button"
                        disabled={c.completed_lessons >= c.total_lessons}
                        onClick={async () => {
                          await api('update_course_progress', {
                            id: c.id,
                            completedLessons: Math.min(c.total_lessons, c.completed_lessons + 1),
                            totalLessons: c.total_lessons,
                          });
                          await loadData();
                        }}
                        className="clay-btn-secondary px-3 py-1 text-[11.5px] font-bold disabled:opacity-45"
                      >
                        +1 Lesson
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditCourse(c)}
                        className="w-7 h-7 rounded-full hover:bg-lavender-tint flex items-center justify-center text-ink-secondary"
                        aria-label={`Edit ${c.title}`}
                      >
                        <Edit3 size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget({ kind: 'course', id: c.id, title: c.title })}
                        className="w-7 h-7 rounded-full hover:bg-[#FDE6E4] flex items-center justify-center text-[#A32D27]"
                        aria-label={`Delete ${c.title}`}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="flex-1">
                      <PastelBar value={pct} color={pct >= 100 ? 'mint' : 'lavender'} height={9} />
                    </div>
                    <span className="text-[12.5px] font-extrabold text-ink tabular-nums w-10 text-right">{pct}%</span>
                  </div>
                </div>
              );
            })
          )}
        </section>
      </div>

      {/* Redesigned Single-Column Recent Learning Sessions */}
      <section className="clay-card p-5">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div>
            <h2 className="text-[16.5px] font-extrabold text-ink">Recent Learning Sessions</h2>
            <p className="text-[12px] text-ink-muted">Your latest recorded study sessions</p>
          </div>
          {allSessions.length > 0 && (
            <span className="text-[12px] font-bold text-ink-muted tabular-nums">
              {allSessions.length} session{allSessions.length === 1 ? '' : 's'}
            </span>
          )}
        </div>

        {allSessions.length === 0 ? (
          <p className="text-[13px] text-ink-muted py-6 text-center">Log study sessions to track real hours invested.</p>
        ) : (
          <>
            <div className={`divide-y divide-[rgba(60,48,92,0.07)] ${showAllSessions ? 'max-h-[420px] overflow-y-auto pr-1' : ''}`}>
              {visibleSessions.map((s) => (
                <div key={s.id} className="flex items-center justify-between gap-3 py-3 px-1.5 rounded-[12px] hover:bg-canvas-alt/40 transition-colors">
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <SquircleIcon icon={BookMarked} color="sky" size="md" />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[13.5px] font-extrabold text-ink truncate">{s.topic || 'Study session'}</span>
                        {s.skill_name && <StatusPill color="lavender">{s.skill_name}</StatusPill>}
                        {s.course_title && <StatusPill color="butter">{s.course_title}</StatusPill>}
                      </div>
                      <div className="text-[11.5px] font-semibold text-ink-muted mt-0.5 flex flex-wrap items-center gap-2">
                        <span>{s.session_date}</span>
                        {s.notes && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="truncate max-w-md">{s.notes}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <StatusPill color="sky" className="tabular-nums px-3 py-1">
                      {formatStudyDuration(s.duration_minutes)}
                    </StatusPill>
                    <button
                      type="button"
                      onClick={() => openEditSession(s)}
                      className="w-7 h-7 rounded-full hover:bg-lavender-tint flex items-center justify-center text-ink-secondary"
                      aria-label="Edit session"
                    >
                      <Edit3 size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget({ kind: 'session', id: s.id, title: s.topic || 'Study session' })}
                      className="w-7 h-7 rounded-full hover:bg-[#FDE6E4] flex items-center justify-center text-[#A32D27]"
                      aria-label="Delete session"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {allSessions.length > INITIAL_SESSION_LIMIT && (
              <div className="pt-3 mt-1 border-t border-[rgba(60,48,92,0.06)] flex justify-center">
                <button
                  onClick={() => setShowAllSessions((v) => !v)}
                  className="clay-btn-secondary px-4 py-1.5 text-[12px] font-bold inline-flex items-center gap-1.5"
                >
                  {showAllSessions ? (
                    <>Show less <ChevronUp size={14} /></>
                  ) : (
                    <>View all ({allSessions.length}) <ChevronDown size={14} /></>
                  )}
                </button>
              </div>
            )}
          </>
        )}
      </section>

      {/* Spaced-Repetition Flashcards & Reading/Media Tracker */}
      <FlashcardsPanel />
      <ReadingListPanel />

      {/* Create / Edit Skill Modal */}
      <Modal open={skillModal} onClose={() => { setSkillModal(false); setEditingSkill(null); }} title={editingSkill ? 'Edit Skill' : 'Add Skill'}>
        <form
          className="space-y-3.5"
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              if (editingSkill) {
                await api('update_skill', {
                  id: editingSkill.id,
                  name: sf.name,
                  category: sf.category,
                  targetHours: sf.target_hours,
                  color: sf.color,
                });
                toast('Skill updated');
              } else {
                await api('create_skill', {
                  name: sf.name,
                  category: sf.category,
                  targetHours: sf.target_hours,
                  currentLevel: 0,
                  color: sf.color,
                });
                toast('Skill added');
              }
              setSkillModal(false);
              setEditingSkill(null);
              await loadData();
            } catch (err) {
              toast(String(err), 'error');
            }
          }}
        >
          <div>
            <label className="block text-[12px] font-bold text-ink-secondary mb-1">Skill Name</label>
            <input required value={sf.name} onChange={(e) => setSf({ ...sf, name: e.target.value })} placeholder="e.g., Computer Vision" className="clay-input w-full px-3.5 py-2 text-[14px]" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[12px] font-bold text-ink-secondary mb-1">Category</label>
              <input value={sf.category} onChange={(e) => setSf({ ...sf, category: e.target.value })} placeholder="Category" className="clay-input w-full px-3 py-2 text-[13px]" />
            </div>
            <div>
              <label className="block text-[12px] font-bold text-ink-secondary mb-1">Target Hours</label>
              <input type="number" min={1} value={sf.target_hours} onChange={(e) => setSf({ ...sf, target_hours: Number(e.target.value) })} className="clay-input w-full px-3 py-2 text-[13px]" />
            </div>
          </div>
          <div>
            <label className="block text-[12px] font-bold text-ink-secondary mb-1.5">Color</label>
            <ColorPicker value={sf.color} onChange={(color) => setSf({ ...sf, color })} />
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <button type="button" onClick={() => setSkillModal(false)} className="clay-btn-secondary px-4 py-2 text-[13px] font-bold">Cancel</button>
            <button type="submit" className="clay-btn-primary px-5 py-2 text-[13px] font-bold">{editingSkill ? 'Update Skill' : 'Add Skill'}</button>
          </div>
        </form>
      </Modal>

      {/* Create / Edit Course Modal */}
      <Modal open={courseModal} onClose={() => { setCourseModal(false); setEditingCourse(null); }} title={editingCourse ? 'Edit Course' : 'Add Course'}>
        <form
          className="space-y-3.5"
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              if (editingCourse) {
                await api('update_course', {
                  id: editingCourse.id,
                  title: cf.title,
                  platform: cf.platform,
                  totalLessons: cf.total_lessons,
                  completedLessons: cf.completed_lessons,
                });
                toast('Course updated');
              } else {
                await api('create_course', {
                  title: cf.title,
                  platform: cf.platform,
                  totalLessons: cf.total_lessons,
                });
                toast('Course added');
              }
              setCourseModal(false);
              setEditingCourse(null);
              await loadData();
            } catch (err) {
              toast(String(err), 'error');
            }
          }}
        >
          <div>
            <label className="block text-[12px] font-bold text-ink-secondary mb-1">Course Title</label>
            <input required value={cf.title} onChange={(e) => setCf({ ...cf, title: e.target.value })} placeholder="Course title" className="clay-input w-full px-3.5 py-2 text-[14px]" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[12px] font-bold text-ink-secondary mb-1">Platform / Book</label>
              <input value={cf.platform} onChange={(e) => setCf({ ...cf, platform: e.target.value })} placeholder="Platform / Book" className="clay-input w-full px-3 py-2 text-[13px]" />
            </div>
            <div>
              <label className="block text-[12px] font-bold text-ink-secondary mb-1">Total Lessons</label>
              <input type="number" min={1} value={cf.total_lessons} onChange={(e) => setCf({ ...cf, total_lessons: Number(e.target.value) })} className="clay-input w-full px-3 py-2 text-[13px]" />
            </div>
          </div>
          {editingCourse && (
            <div>
              <label className="block text-[12px] font-bold text-ink-secondary mb-1">Completed Lessons</label>
              <input type="number" min={0} max={cf.total_lessons} value={cf.completed_lessons} onChange={(e) => setCf({ ...cf, completed_lessons: Number(e.target.value) })} className="clay-input w-full px-3 py-2 text-[13px]" />
            </div>
          )}
          <div className="flex justify-end gap-2 pt-1">
            <button type="button" onClick={() => setCourseModal(false)} className="clay-btn-secondary px-4 py-2 text-[13px] font-bold">Cancel</button>
            <button type="submit" className="clay-btn-primary px-5 py-2 text-[13px] font-bold">{editingCourse ? 'Update Course' : 'Save'}</button>
          </div>
        </form>
      </Modal>

      {/* Create / Edit Study Session Modal */}
      <Modal open={sessionModal} onClose={() => { setSessionModal(false); setEditingSession(null); }} title={editingSession ? 'Edit Study Session' : 'Log Study Session'}>
        <form
          className="space-y-3.5"
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              if (editingSession) {
                await api('update_learning_session', {
                  id: editingSession.id,
                  skillId: ses.skill_id || null,
                  courseId: ses.course_id || null,
                  sessionDate: ses.session_date,
                  durationMinutes: ses.duration_minutes,
                  topic: ses.topic,
                  notes: ses.notes || null,
                });
                toast('Study session updated!');
              } else {
                await api('add_learning_session', {
                  skillId: ses.skill_id || null,
                  courseId: ses.course_id || null,
                  sessionDate: ses.session_date,
                  durationMinutes: ses.duration_minutes,
                  topic: ses.topic,
                  notes: ses.notes || null,
                });
                toast('Study session logged!');
              }
              setSessionModal(false);
              setEditingSession(null);
              await loadData();
              notifyChange();
            } catch (err) {
              toast(String(err), 'error');
            }
          }}
        >
          <div>
            <label className="block text-[12px] font-bold text-ink-secondary mb-1">Topic</label>
            <input required value={ses.topic} onChange={(e) => setSes({ ...ses, topic: e.target.value })} placeholder="What did you study?" className="clay-input w-full px-3.5 py-2 text-[14px]" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[12px] font-bold text-ink-secondary mb-1">Skill (optional)</label>
              <select value={ses.skill_id} onChange={(e) => setSes({ ...ses, skill_id: e.target.value })} className="clay-input w-full px-3 py-2 text-[13px]">
                <option value="">None</option>
                {(data?.skills ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-[12px] font-bold text-ink-secondary mb-1">Course (optional)</label>
              <select value={ses.course_id} onChange={(e) => setSes({ ...ses, course_id: e.target.value })} className="clay-input w-full px-3 py-2 text-[13px]">
                <option value="">None</option>
                {(data?.courses ?? []).map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[12px] font-bold text-ink-secondary mb-1">Duration (minutes)</label>
              <input type="number" min={1} value={ses.duration_minutes} onChange={(e) => setSes({ ...ses, duration_minutes: Number(e.target.value) })} className="clay-input w-full px-3 py-2 text-[13px]" />
            </div>
            <div>
              <label className="block text-[12px] font-bold text-ink-secondary mb-1">Date</label>
              <input type="date" value={ses.session_date} onChange={(e) => setSes({ ...ses, session_date: e.target.value })} className="clay-input w-full px-3 py-2 text-[13px]" />
            </div>
          </div>
          <div>
            <label className="block text-[12px] font-bold text-ink-secondary mb-1">Notes (optional)</label>
            <input value={ses.notes} onChange={(e) => setSes({ ...ses, notes: e.target.value })} placeholder="Key takeaways..." className="clay-input w-full px-3 py-2 text-[13px]" />
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <button type="button" onClick={() => setSessionModal(false)} className="clay-btn-secondary px-4 py-2 text-[13px] font-bold">Cancel</button>
            <button type="submit" className="clay-btn-primary px-5 py-2 text-[13px] font-bold">{editingSession ? 'Update Session' : 'Log Session'}</button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={!!deleteTarget}
        title={`Delete ${deleteTarget?.kind === 'skill' ? 'Skill' : deleteTarget?.kind === 'course' ? 'Course' : 'Session'}`}
        message={`Permanently remove "${deleteTarget?.title}"?`}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleConfirmDelete()}
      />
    </div>
  );
}
