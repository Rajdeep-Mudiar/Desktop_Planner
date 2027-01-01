import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  CalendarCheck,
  CheckCircle2,
  Edit3,
  Plus,
  RotateCcw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { api, isTauri, todayStr } from '@/services/api';
import { useAppStore } from '@/stores/appStore';
import {
  ConfirmDialog,
  EmptyState,
  Modal,
  PageHeader,
  PastelBar,
  SquircleIcon,
  StatusPill,
} from '@/components/ui/Clay';

interface SubjectRow {
  id: string;
  semester: string;
  code: string;
  name: string;
  credits: number;
  instructor: string;
  target_attendance: number;
  attendance_present: number;
  attendance_total: number;
}

interface AcademicsData {
  subjects: SubjectRow[];
}

const DEFAULT_SUBJECT_FORM = {
  semester: 'Semester 1',
  code: '',
  name: '',
  credits: 3,
  target_attendance: 75,
  instructor: '',
};

function calcAttendanceInsight(present: number, total: number, targetPct: number): {
  status: 'empty' | 'safe' | 'warn';
  message: string;
} {
  if (total <= 0) {
    return { status: 'empty', message: 'Mark your first class to start tracking.' };
  }
  const t = Math.max(0.01, Math.min(1, targetPct / 100));
  const pct = (present * 100) / total;
  if (pct >= targetPct) {
    const canSkip = Math.max(0, Math.floor(present / t - total));
    if (canSkip === 0) {
      return { status: 'safe', message: `Right on target — attend the next class to stay safe.` };
    }
    return {
      status: 'safe',
      message: `Can skip ${canSkip} more class${canSkip === 1 ? '' : 'es'} and stay at or above ${targetPct}%.`,
    };
  }
  if (t >= 1) {
    return { status: 'warn', message: '100% target cannot be recovered once a class is missed.' };
  }
  const need = Math.max(1, Math.ceil((t * total - present) / (1 - t)));
  return {
    status: 'warn',
    message: `Attend the next ${need} class${need === 1 ? '' : 'es'} in a row to reach ${targetPct}%.`,
  };
}

export default function AttendancePage() {
  const { toast } = useAppStore();
  const [subjects, setSubjects] = useState<SubjectRow[]>([]);
  const [semesterFilter, setSemesterFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'safe' | 'below'>('all');
  const [logDate, setLogDate] = useState(() => todayStr());

  const [subModal, setSubModal] = useState(false);
  const [editingSubject, setEditingSubject] = useState<SubjectRow | null>(null);
  const [sf, setSf] = useState(DEFAULT_SUBJECT_FORM);
  const [deleteTarget, setDeleteTarget] = useState<SubjectRow | null>(null);

  const loadData = useCallback(async () => {
    if (!isTauri()) return;
    try {
      const res = await api<AcademicsData>('get_academics_overview');
      setSubjects(res.subjects || []);
    } catch (err) {
      toast(String(err), 'error');
    }
  }, [toast]);

  useEffect(() => {
    void loadData();
    const h = () => void loadData();
    window.addEventListener('lifeos-data-changed', h);
    return () => window.removeEventListener('lifeos-data-changed', h);
  }, [loadData]);

  const semesters = useMemo(() => {
    const set = new Set<string>();
    for (const s of subjects) {
      if (s.semester.trim()) set.add(s.semester.trim());
    }
    return Array.from(set).sort();
  }, [subjects]);

  const semesterSubjects = useMemo(() => {
    if (semesterFilter === 'all') return subjects;
    return subjects.filter((s) => s.semester.trim() === semesterFilter);
  }, [subjects, semesterFilter]);

  const visibleSubjects = useMemo(() => {
    if (statusFilter === 'all') return semesterSubjects;
    return semesterSubjects.filter((s) => {
      const target = s.target_attendance || 75;
      const pct = s.attendance_total > 0 ? (s.attendance_present * 100) / s.attendance_total : 100;
      return statusFilter === 'below' ? s.attendance_total > 0 && pct < target : s.attendance_total === 0 || pct >= target;
    });
  }, [semesterSubjects, statusFilter]);

  const stats = useMemo(() => {
    const totalPresent = semesterSubjects.reduce((acc, s) => acc + s.attendance_present, 0);
    const totalClasses = semesterSubjects.reduce((acc, s) => acc + s.attendance_total, 0);
    const overallPct = totalClasses > 0 ? Math.round((totalPresent * 100) / totalClasses) : 100;
    let safeCount = 0;
    let belowCount = 0;
    for (const s of semesterSubjects) {
      const target = s.target_attendance || 75;
      const pct = s.attendance_total > 0 ? (s.attendance_present * 100) / s.attendance_total : 100;
      if (s.attendance_total > 0 && pct < target) belowCount++;
      else safeCount++;
    }
    return { totalPresent, totalClasses, overallPct, safeCount, belowCount };
  }, [semesterSubjects]);

  const notify = () => window.dispatchEvent(new CustomEvent('lifeos-data-changed'));

  const openNewSubject = () => {
    setEditingSubject(null);
    setSf({
      ...DEFAULT_SUBJECT_FORM,
      semester: semesterFilter !== 'all' ? semesterFilter : semesters[semesters.length - 1] || 'Semester 1',
    });
    setSubModal(true);
  };

  const openEditSubject = (sub: SubjectRow) => {
    setEditingSubject(sub);
    setSf({
      semester: sub.semester,
      code: sub.code || '',
      name: sub.name,
      credits: Math.max(1, sub.credits || 3),
      target_attendance: sub.target_attendance || 75,
      instructor: sub.instructor || '',
    });
    setSubModal(true);
  };

  const handleMark = async (sub: SubjectRow, status: 'present' | 'absent') => {
    try {
      await api('record_attendance', { subjectId: sub.id, recordDate: logDate || todayStr(), status });
      toast(`Marked ${status} for ${sub.name}`);
      await loadData();
      notify();
    } catch (err) {
      toast(String(err), 'error');
    }
  };

  const handleUndo = async (sub: SubjectRow) => {
    try {
      const removed = await api<string | null>('undo_last_attendance', { subjectId: sub.id });
      if (removed) toast(`Undid last "${removed}" mark for ${sub.name}`, 'info');
      await loadData();
      notify();
    } catch (err) {
      toast(String(err), 'error');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await api('delete_academic_subject', { id: deleteTarget.id });
      toast(`Deleted "${deleteTarget.name}"`);
      setDeleteTarget(null);
      await loadData();
      notify();
    } catch (err) {
      toast(String(err), 'error');
    }
  };

  return (
    <div className="space-y-4 sm:space-y-5 max-w-[1440px] mx-auto">
      <PageHeader
        title="Attendance"
        subtitle="Track daily classes, safe skip buffer & recovery targets per subject"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              value={logDate}
              onChange={(e) => setLogDate(e.target.value)}
              aria-label="Attendance date"
              className="clay-input h-9 px-3 text-[12.5px] font-bold"
            />
            {semesters.length > 0 && (
              <select
                value={semesterFilter}
                onChange={(e) => setSemesterFilter(e.target.value)}
                aria-label="Filter by semester"
                className="clay-input h-9 px-3 text-[12.5px] font-bold"
              >
                <option value="all">All Semesters</option>
                {semesters.map((sem) => (
                  <option key={sem} value={sem}>{sem}</option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={openNewSubject}
              className="clay-btn-primary h-9 inline-flex items-center gap-1.5 px-4 text-[12.5px] font-bold"
            >
              <Plus size={14} /> Add Subject
            </button>
          </div>
        }
      />

      {/* Summary Stat Strip */}
      {semesterSubjects.length > 0 && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <div
            className="clay-tinted p-4 flex items-center gap-3"
            style={{
              background: `linear-gradient(160deg,${stats.overallPct < 75 && stats.totalClasses > 0 ? '#FCEBE3' : '#E6F6EC'},#FFFFFF)`,
            }}
          >
            <SquircleIcon icon={Award} color={stats.overallPct < 75 && stats.totalClasses > 0 ? 'peach' : 'mint'} size="md" />
            <div className="min-w-0">
              <div className="text-[11px] font-bold text-ink-secondary truncate">Overall</div>
              <div className={`text-[20px] sm:text-[22px] font-extrabold tabular-nums leading-tight ${stats.overallPct < 75 && stats.totalClasses > 0 ? 'text-[#A32D27]' : 'text-mint-dark'}`}>
                {stats.totalClasses > 0 ? `${stats.overallPct}%` : '—'}
              </div>
            </div>
          </div>

          <div className="clay-tinted p-4 flex items-center gap-3" style={{ background: 'linear-gradient(160deg,#E8F2FE,#FFFFFF)' }}>
            <SquircleIcon icon={CalendarCheck} color="sky" size="md" />
            <div className="min-w-0">
              <div className="text-[11px] font-bold text-ink-secondary truncate">Classes Attended</div>
              <div className="text-[20px] sm:text-[22px] font-extrabold text-ink tabular-nums leading-tight">
                {stats.totalPresent}/{stats.totalClasses}
              </div>
            </div>
          </div>

          <div className="clay-tinted p-4 flex items-center gap-3" style={{ background: 'linear-gradient(160deg,#E6F6EC,#FFFFFF)' }}>
            <SquircleIcon icon={ShieldCheck} color="mint" size="md" />
            <div className="min-w-0">
              <div className="text-[11px] font-bold text-ink-secondary truncate">On Target</div>
              <div className="text-[20px] sm:text-[22px] font-extrabold text-mint-dark tabular-nums leading-tight">
                {stats.safeCount}
              </div>
            </div>
          </div>

          <div className="clay-tinted p-4 flex items-center gap-3" style={{ background: 'linear-gradient(160deg,#FCEBE3,#FFFFFF)' }}>
            <SquircleIcon icon={AlertTriangle} color="peach" size="md" />
            <div className="min-w-0">
              <div className="text-[11px] font-bold text-ink-secondary truncate">Below Target</div>
              <div className={`text-[20px] sm:text-[22px] font-extrabold tabular-nums leading-tight ${stats.belowCount > 0 ? 'text-[#A32D27]' : 'text-ink-muted'}`}>
                {stats.belowCount}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Status Filter Pills */}
      {semesterSubjects.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {[
            { id: 'all', label: `All (${semesterSubjects.length})` },
            { id: 'safe', label: `On Target (${stats.safeCount})` },
            { id: 'below', label: `Below Target (${stats.belowCount})` },
          ].map((f) => {
            const active = statusFilter === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => setStatusFilter(f.id as typeof statusFilter)}
                className={`px-3.5 py-1.5 rounded-full text-[12px] font-bold transition-colors ${
                  active ? 'clay-btn-primary' : 'clay-btn-secondary text-ink-secondary'
                }`}
              >
                {f.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Subject Attendance Cards */}
      {subjects.length === 0 ? (
        <div className="clay-card p-6">
          <EmptyState
            icon={CalendarCheck}
            color="mint"
            title="Start tracking attendance"
            description="Add your subjects once to track daily present/absent marks, safe skip buffers, and recovery targets. Subjects stay synced with Academics."
            action={
              <button type="button" onClick={openNewSubject} className="clay-btn-primary px-5 py-2 text-[13px] font-bold">
                Add First Subject
              </button>
            }
          />
        </div>
      ) : visibleSubjects.length === 0 ? (
        <div className="clay-card p-8 text-center">
          <p className="text-[13.5px] font-bold text-ink-secondary">No subjects match this filter.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {visibleSubjects.map((sub) => {
            const target = sub.target_attendance || 75;
            const pct = sub.attendance_total > 0 ? Math.round((sub.attendance_present * 100) / sub.attendance_total) : 100;
            const isBelow = sub.attendance_total > 0 && pct < target;
            const insight = calcAttendanceInsight(sub.attendance_present, sub.attendance_total, target);
            const metaParts = [sub.semester, `${sub.credits} credit${sub.credits === 1 ? '' : 's'}`];
            if (sub.instructor) metaParts.push(sub.instructor);

            return (
              <div key={sub.id} className="clay-card p-4 sm:p-5 space-y-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-[15.5px] font-extrabold text-ink truncate">{sub.name}</h3>
                      {sub.code && <StatusPill color="sky">{sub.code}</StatusPill>}
                      <StatusPill color={isBelow ? 'peach' : 'mint'}>Target {target}%</StatusPill>
                    </div>
                    <p className="text-[12px] text-ink-muted mt-0.5">{metaParts.join(' · ')}</p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditSubject(sub)}
                      className="w-7 h-7 rounded-full hover:bg-lavender-tint flex items-center justify-center text-ink-secondary"
                      aria-label={`Edit ${sub.name}`}
                    >
                      <Edit3 size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(sub)}
                      className="w-7 h-7 rounded-full hover:bg-[#FDE6E4] flex items-center justify-center text-[#A32D27]"
                      aria-label={`Delete ${sub.name}`}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>

                {/* Progress Bar & Ratio */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-[12.5px] font-bold">
                    <span className="text-ink-secondary tabular-nums">
                      {sub.attendance_present} present / {sub.attendance_total} total
                    </span>
                    <span className={`text-[16px] font-extrabold tabular-nums ${isBelow ? 'text-[#A32D27]' : 'text-mint-dark'}`}>
                      {sub.attendance_total > 0 ? `${pct}%` : '—'}
                    </span>
                  </div>
                  <PastelBar value={sub.attendance_total > 0 ? pct : 0} color={isBelow ? 'peach' : 'mint'} height={10} />
                </div>

                {/* Smart Buffer / Recovery Pill */}
                <div
                  className="rounded-[12px] px-3 py-2 text-[12px] font-bold flex items-center gap-2"
                  style={{
                    backgroundColor: insight.status === 'warn' ? '#FCEBE3' : insight.status === 'safe' ? '#E6F6EC' : '#F3EDE7',
                    color: insight.status === 'warn' ? '#8F3F24' : insight.status === 'safe' ? '#1F6B43' : '#5D5670',
                  }}
                >
                  {insight.status === 'warn' ? (
                    <AlertTriangle size={14} className="shrink-0" />
                  ) : (
                    <CheckCircle2 size={14} className="shrink-0" />
                  )}
                  <span>{insight.message}</span>
                </div>

                {/* Quick Actions */}
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => void handleMark(sub, 'present')}
                    className="flex-1 sm:flex-none px-4 py-1.5 rounded-full bg-mint-tint text-mint-dark text-[12px] font-extrabold hover:brightness-95 transition"
                  >
                    + Present
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleMark(sub, 'absent')}
                    className="flex-1 sm:flex-none px-4 py-1.5 rounded-full bg-peach-tint text-peach-dark text-[12px] font-extrabold hover:brightness-95 transition"
                  >
                    + Absent
                  </button>
                  <button
                    type="button"
                    disabled={sub.attendance_total <= 0}
                    onClick={() => void handleUndo(sub)}
                    className="px-3 py-1.5 rounded-full bg-canvas-alt text-ink-secondary text-[12px] font-bold inline-flex items-center gap-1 disabled:opacity-40 hover:bg-lavender-tint transition ml-auto"
                    title="Undo last attendance mark"
                  >
                    <RotateCcw size={12} /> Undo
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add / Edit Subject Modal */}
      <Modal
        open={subModal}
        onClose={() => { setSubModal(false); setEditingSubject(null); }}
        title={editingSubject ? 'Edit Subject' : 'Add Subject'}
      >
        <form
          className="space-y-3.5"
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              if (editingSubject) {
                await api('update_academic_subject', {
                  id: editingSubject.id,
                  semester: sf.semester,
                  code: sf.code,
                  name: sf.name,
                  credits: Math.max(1, sf.credits),
                  instructor: sf.instructor,
                  targetAttendance: Math.max(1, Math.min(100, sf.target_attendance)),
                });
                toast('Subject updated!');
              } else {
                await api('create_academic_subject', {
                  semester: sf.semester,
                  code: sf.code,
                  name: sf.name,
                  credits: Math.max(1, sf.credits),
                  instructor: sf.instructor,
                  targetAttendance: Math.max(1, Math.min(100, sf.target_attendance)),
                });
                toast('Subject added!');
              }
              setSubModal(false);
              setEditingSubject(null);
              await loadData();
              notify();
            } catch (err) {
              toast(String(err), 'error');
            }
          }}
        >
          <div>
            <label className="block text-[12px] font-bold text-ink-secondary mb-1">Subject Name</label>
            <input
              required
              value={sf.name}
              onChange={(e) => setSf({ ...sf, name: e.target.value })}
              placeholder="e.g., Operating Systems"
              className="clay-input w-full px-3.5 py-2 text-[14px]"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[12px] font-bold text-ink-secondary mb-1">Semester</label>
              <input
                required
                value={sf.semester}
                onChange={(e) => setSf({ ...sf, semester: e.target.value })}
                placeholder="e.g., Semester 6"
                className="clay-input w-full px-3 py-2 text-[13px]"
              />
            </div>
            <div>
              <label className="block text-[12px] font-bold text-ink-secondary mb-1">Subject Code (optional)</label>
              <input
                value={sf.code}
                onChange={(e) => setSf({ ...sf, code: e.target.value })}
                placeholder="e.g., CS601"
                className="clay-input w-full px-3 py-2 text-[13px]"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[12px] font-bold text-ink-secondary mb-1">Credits</label>
              <input
                required
                type="number"
                min={1}
                value={sf.credits}
                onChange={(e) => setSf({ ...sf, credits: Math.max(1, Number(e.target.value) || 1) })}
                className="clay-input w-full px-3 py-2 text-[13px] tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[12px] font-bold text-ink-secondary mb-1">Target Attendance (%)</label>
              <input
                required
                type="number"
                min={1}
                max={100}
                value={sf.target_attendance}
                onChange={(e) => setSf({ ...sf, target_attendance: Math.max(1, Math.min(100, Number(e.target.value) || 75)) })}
                className="clay-input w-full px-3 py-2 text-[13px] tabular-nums"
              />
            </div>
          </div>
          <div>
            <label className="block text-[12px] font-bold text-ink-secondary mb-1">Instructor (optional)</label>
            <input
              value={sf.instructor}
              onChange={(e) => setSf({ ...sf, instructor: e.target.value })}
              placeholder="e.g., Prof. Sharma"
              className="clay-input w-full px-3.5 py-2 text-[13px]"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setSubModal(false)} className="clay-btn-secondary px-4 py-2 text-[13px] font-bold">Cancel</button>
            <button type="submit" className="clay-btn-primary px-5 py-2 text-[13px] font-bold">
              {editingSubject ? 'Update Subject' : 'Save Subject'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={!!deleteTarget}
        title="Delete Subject"
        message={`Permanently remove "${deleteTarget?.name}" and its attendance records?`}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleConfirmDelete()}
      />
    </div>
  );
}
