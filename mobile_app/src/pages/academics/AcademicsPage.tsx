import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  GraduationCap,
  Plus,
  CheckCircle2,
  Circle,
  Trash2,
  Edit3,
  RotateCcw,
  BookOpen,
  CalendarClock,
  Award,
} from 'lucide-react';
import { api, isTauri, todayStr } from '@/services/api';
import { useAppStore } from '@/stores/appStore';
import type { PastelColor } from '@/types';
import { ConfirmDialog, EmptyState, Modal, PageHeader, PastelBar, SquircleIcon, StatusPill } from '@/components/ui/Clay';
import { GpaCalculatorPanel } from '@/components/GpaCalculatorPanel';
import { ExamCountdownPanel } from '@/components/ExamCountdownPanel';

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

interface AssignmentRow {
  id: string;
  subject_id: string;
  title: string;
  assignment_type: string;
  due_date?: string | null;
  status: string;
  score?: number | null;
  max_score?: number | null;
}

interface AcademicsData {
  subjects: SubjectRow[];
  assignments: AssignmentRow[];
}

const DEFAULT_SUBJECT_FORM = {
  semester: 'Semester 1',
  code: '',
  name: '',
  credits: 3,
  target_attendance: 75,
  instructor: '',
};

export default function AcademicsPage() {
  const { toast } = useAppStore();
  const [data, setData] = useState<AcademicsData | null>(null);
  const [semesterFilter, setSemesterFilter] = useState('all');

  const [subModal, setSubModal] = useState(false);
  const [editingSubject, setEditingSubject] = useState<SubjectRow | null>(null);
  const [sf, setSf] = useState(DEFAULT_SUBJECT_FORM);

  const [asnModal, setAsnModal] = useState(false);
  const [editingAsn, setEditingAsn] = useState<AssignmentRow | null>(null);
  const [af, setAf] = useState({ subject_id: '', title: '', assignment_type: 'assignment', due_date: todayStr() });

  const [deleteTarget, setDeleteTarget] = useState<{ kind: 'subject' | 'assignment'; id: string; title: string } | null>(null);

  const loadData = useCallback(async () => {
    if (!isTauri()) return;
    try {
      const res = await api<AcademicsData>('get_academics_overview');
      setData(res);
      if (res.subjects[0]?.id && !af.subject_id) {
        setAf((p) => ({ ...p, subject_id: res.subjects[0].id }));
      }
    } catch (err) {
      toast(String(err), 'error');
    }
  }, [toast, af.subject_id]);

  useEffect(() => { void loadData(); }, [loadData]);

  const semesters = useMemo(() => {
    const set = new Set<string>();
    for (const s of data?.subjects ?? []) {
      if (s.semester.trim()) set.add(s.semester.trim());
    }
    return Array.from(set).sort();
  }, [data]);

  const filteredSubjects = useMemo(() => {
    const list = data?.subjects ?? [];
    if (semesterFilter === 'all') return list;
    return list.filter((s) => s.semester.trim() === semesterFilter);
  }, [data, semesterFilter]);

  const today = todayStr();

  const summaryStats = useMemo(() => {
    const subs = filteredSubjects;
    const subIds = new Set(subs.map((s) => s.id));
    const totalCredits = subs.reduce((acc, s) => acc + (s.credits || 0), 0);
    const totalPresent = subs.reduce((acc, s) => acc + s.attendance_present, 0);
    const totalClasses = subs.reduce((acc, s) => acc + s.attendance_total, 0);
    const overallPct = totalClasses > 0 ? Math.round((totalPresent * 100) / totalClasses) : 100;
    const upcomingDeadlines = (data?.assignments ?? []).filter(
      (a) => subIds.has(a.subject_id) && a.status !== 'done' && (!a.due_date || a.due_date >= today),
    ).length;
    return { totalCredits, overallPct, totalClasses, upcomingDeadlines };
  }, [filteredSubjects, data, today]);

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

  const openNewAsn = (defaultSubId?: string) => {
    setEditingAsn(null);
    setAf({
      subject_id: defaultSubId || filteredSubjects[0]?.id || data?.subjects[0]?.id || '',
      title: '',
      assignment_type: 'assignment',
      due_date: today,
    });
    setAsnModal(true);
  };

  const openEditAsn = (a: AssignmentRow) => {
    setEditingAsn(a);
    setAf({
      subject_id: a.subject_id,
      title: a.title,
      assignment_type: a.assignment_type,
      due_date: a.due_date || '',
    });
    setAsnModal(true);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      if (deleteTarget.kind === 'subject') {
        await api('delete_academic_subject', { id: deleteTarget.id });
        toast('Subject deleted');
      } else {
        await api('delete_assignment', { id: deleteTarget.id });
        toast('Item deleted');
      }
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      toast(String(err), 'error');
    }
  };

  const typeBadgeColor = (t: string): PastelColor => {
    switch (t.toLowerCase()) {
      case 'exam': return 'blush';
      case 'quiz': return 'butter';
      case 'lab': return 'mint';
      default: return 'lavender';
    }
  };

  return (
    <div className="space-y-5 max-w-[1440px] mx-auto">
      <PageHeader
        title="Academics"
        subtitle="Subjects, semester tracking, assignments, exams & attendance"
        actions={
          <>
            {semesters.length > 0 && (
              <select
                value={semesterFilter}
                onChange={(e) => setSemesterFilter(e.target.value)}
                className="clay-input px-3.5 py-2 text-[12.5px] font-bold"
                aria-label="Filter by semester"
              >
                <option value="all">All Semesters</option>
                {semesters.map((sem) => (
                  <option key={sem} value={sem}>{sem}</option>
                ))}
              </select>
            )}
            <button onClick={() => openNewAsn()} disabled={!data?.subjects.length} className="clay-btn-secondary px-3.5 py-2 text-[12.5px] font-bold disabled:opacity-50">
              + Assignment / Exam
            </button>
            <button onClick={openNewSubject} className="clay-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-bold">
              <Plus size={15} /> Add Subject
            </button>
          </>
        }
      />

      {/* Summary Stat Row */}
      {(data?.subjects?.length ?? 0) > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="clay-tinted p-4 flex items-center gap-3.5" style={{ background: `linear-gradient(160deg,${summaryStats.overallPct < 75 ? '#FCEBE3' : '#E6F6EC'},#FFFFFF)` }}>
            <SquircleIcon icon={Award} color={summaryStats.overallPct < 75 ? 'peach' : 'mint'} size="md" />
            <div>
              <div className="text-[11.5px] font-bold text-ink-secondary">Overall Attendance</div>
              <div className={`text-[22px] font-extrabold tabular-nums leading-tight ${summaryStats.overallPct < 75 ? 'text-[#A32D27]' : 'text-mint-dark'}`}>
                {summaryStats.totalClasses > 0 ? `${summaryStats.overallPct}%` : '—'}
              </div>
            </div>
          </div>
          <div className="clay-tinted p-4 flex items-center gap-3.5" style={{ background: 'linear-gradient(160deg,#E8F2FE,#FFFFFF)' }}>
            <SquircleIcon icon={BookOpen} color="sky" size="md" />
            <div>
              <div className="text-[11.5px] font-bold text-ink-secondary">Total Credits</div>
              <div className="text-[22px] font-extrabold text-ink tabular-nums leading-tight">
                {summaryStats.totalCredits}
              </div>
            </div>
          </div>
          <div className="clay-tinted p-4 flex items-center gap-3.5" style={{ background: 'linear-gradient(160deg,#EFEAFD,#FFFFFF)' }}>
            <SquircleIcon icon={CalendarClock} color="lavender" size="md" />
            <div>
              <div className="text-[11.5px] font-bold text-ink-secondary">Upcoming Deadlines</div>
              <div className="text-[22px] font-extrabold text-ink tabular-nums leading-tight">
                {summaryStats.upcomingDeadlines}
              </div>
            </div>
          </div>
        </div>
      )}

      {(!data?.subjects || data.subjects.length === 0) ? (
        <div className="clay-card p-6">
          <EmptyState
            icon={GraduationCap}
            color="butter"
            title="Add your academic subjects"
            description="Track semesters, attendance percentage, assignments, and exams locally."
            action={
              <button onClick={openNewSubject} className="clay-btn-primary px-5 py-2 text-[13px] font-bold">
                Add First Subject
              </button>
            }
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filteredSubjects.map((sub) => {
            const target = sub.target_attendance || 75;
            const pct = sub.attendance_total > 0 ? Math.round((sub.attendance_present * 100) / sub.attendance_total) : 100;
            const isBelow = sub.attendance_total > 0 && pct < target;
            const subAsn = data.assignments.filter((a) => a.subject_id === sub.id);
            const metaParts = [sub.semester, `${sub.credits} credit${sub.credits === 1 ? '' : 's'}`];
            if (sub.code) metaParts.push(sub.code);
            if (sub.instructor) metaParts.push(sub.instructor);

            return (
              <div key={sub.id} className="clay-card p-5 space-y-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-[15.5px] font-extrabold text-ink">{sub.name}</h3>
                      {sub.code && <StatusPill color="sky">{sub.code}</StatusPill>}
                    </div>
                    <p className="text-[12px] text-ink-muted mt-0.5">{metaParts.join(' · ')}</p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      onClick={() => openEditSubject(sub)}
                      className="w-7 h-7 rounded-full hover:bg-lavender-tint flex items-center justify-center text-ink-secondary"
                      aria-label={`Edit ${sub.name}`}
                    >
                      <Edit3 size={14} />
                    </button>
                    <button
                      onClick={() => setDeleteTarget({ kind: 'subject', id: sub.id, title: sub.name })}
                      className="w-7 h-7 rounded-full hover:bg-[#FDE6E4] flex items-center justify-center text-[#A32D27]"
                      aria-label={`Delete ${sub.name}`}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>

                {/* Attendance Box */}
                <div className="p-3.5 rounded-[14px] bg-canvas-alt/60 space-y-2.5">
                  <div className="flex items-center justify-between text-[12px] font-bold">
                    <span>
                      Attendance: {sub.attendance_present} / {sub.attendance_total}
                      <span className="text-ink-muted font-semibold ml-1.5">(target {target}%)</span>
                    </span>
                    <span className={`tabular-nums font-extrabold ${isBelow ? 'text-[#A32D27]' : 'text-mint-dark'}`}>
                      {pct}%
                    </span>
                  </div>
                  <PastelBar value={pct} color={isBelow ? 'peach' : 'mint'} height={9} />
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      onClick={async () => {
                        await api('record_attendance', { subjectId: sub.id, recordDate: today, status: 'present' });
                        await loadData();
                      }}
                      className="px-3 py-1 rounded-full bg-mint-tint text-mint-dark text-[11.5px] font-bold hover:brightness-95 transition"
                    >
                      + Present
                    </button>
                    <button
                      onClick={async () => {
                        await api('record_attendance', { subjectId: sub.id, recordDate: today, status: 'absent' });
                        await loadData();
                      }}
                      className="px-3 py-1 rounded-full bg-peach-tint text-peach-dark text-[11.5px] font-bold hover:brightness-95 transition"
                    >
                      + Absent
                    </button>
                    <button
                      disabled={sub.attendance_total <= 0}
                      onClick={async () => {
                        const removed = await api<string | null>('undo_last_attendance', { subjectId: sub.id });
                        if (removed) toast(`Undid last "${removed}" mark`, 'info');
                        await loadData();
                      }}
                      className="px-2.5 py-1 rounded-full bg-white text-ink-secondary text-[11.5px] font-bold inline-flex items-center gap-1 shadow-sm disabled:opacity-40 hover:bg-lavender-tint transition ml-auto"
                      title="Undo most recent attendance entry"
                    >
                      <RotateCcw size={12} /> Undo
                    </button>
                  </div>
                </div>

                {/* Assignments & Exams */}
                {subAsn.length > 0 && (
                  <div className="divide-y divide-[rgba(60,48,92,0.06)]">
                    {subAsn.map((a) => {
                      const isDone = a.status === 'done';
                      const isOverdue = !isDone && !!a.due_date && a.due_date < today;
                      const dateColor: PastelColor = isDone ? 'mint' : isOverdue ? 'peach' : 'sky';
                      return (
                        <div key={a.id} className="flex items-center justify-between gap-2.5 py-2 px-1 group">
                          <div className="flex items-center gap-2 min-w-0 flex-1">
                            <button
                              onClick={async () => {
                                await api('set_assignment_status', { id: a.id, status: isDone ? 'pending' : 'done' });
                                await loadData();
                              }}
                              className="shrink-0"
                              aria-label="Toggle completed"
                            >
                              {isDone ? (
                                <CheckCircle2 size={17} className="text-[#3DA56D]" />
                              ) : (
                                <Circle size={17} className="text-ink-muted hover:text-[#6B52D6]" />
                              )}
                            </button>
                            <span className={`text-[13px] font-bold truncate ${isDone ? 'line-through text-ink-muted' : 'text-ink'}`}>
                              {a.title}
                            </span>
                            <StatusPill color={typeBadgeColor(a.assignment_type)} className="capitalize shrink-0">
                              {a.assignment_type}
                            </StatusPill>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {a.due_date && (
                              <StatusPill color={dateColor} className="tabular-nums">
                                {isOverdue ? `Overdue · ${a.due_date}` : a.due_date}
                              </StatusPill>
                            )}
                            <button
                              onClick={() => openEditAsn(a)}
                              className="w-6 h-6 rounded-full hover:bg-lavender-tint flex items-center justify-center text-ink-secondary opacity-70 hover:opacity-100"
                              aria-label={`Edit ${a.title}`}
                            >
                              <Edit3 size={12.5} />
                            </button>
                            <button
                              onClick={() => setDeleteTarget({ kind: 'assignment', id: a.id, title: a.title })}
                              className="w-6 h-6 rounded-full hover:bg-[#FDE6E4] flex items-center justify-center text-[#A32D27] opacity-70 hover:opacity-100"
                              aria-label={`Delete ${a.title}`}
                            >
                              <Trash2 size={12.5} />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* GPA & Weighted Grade Calculator */}
      <GpaCalculatorPanel subjects={filteredSubjects} />

      {/* Exam Countdowns & Revision Targets */}
      <ExamCountdownPanel />

      {/* Add / Edit Subject Modal with Persistent Labels */}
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

      {/* Add / Edit Assignment or Exam Modal */}
      <Modal
        open={asnModal}
        onClose={() => { setAsnModal(false); setEditingAsn(null); }}
        title={editingAsn ? 'Edit Assignment / Exam' : 'Add Assignment or Exam'}
      >
        <form
          className="space-y-3.5"
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              if (editingAsn) {
                await api('update_assignment', {
                  id: editingAsn.id,
                  subjectId: af.subject_id || editingAsn.subject_id,
                  title: af.title,
                  assignmentType: af.assignment_type,
                  dueDate: af.due_date || null,
                });
                toast('Updated!');
              } else {
                await api('create_assignment', {
                  subjectId: af.subject_id || data?.subjects[0]?.id,
                  title: af.title,
                  assignmentType: af.assignment_type,
                  dueDate: af.due_date || null,
                });
                toast('Added!');
              }
              setAsnModal(false);
              setEditingAsn(null);
              await loadData();
            } catch (err) {
              toast(String(err), 'error');
            }
          }}
        >
          <div>
            <label className="block text-[12px] font-bold text-ink-secondary mb-1">Subject</label>
            <select value={af.subject_id} onChange={(e) => setAf({ ...af, subject_id: e.target.value })} className="clay-input w-full px-3 py-2 text-[13px]">
              {(data?.subjects ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-[12px] font-bold text-ink-secondary mb-1">Title</label>
            <input required value={af.title} onChange={(e) => setAf({ ...af, title: e.target.value })} placeholder="e.g., Midterm Exam" className="clay-input w-full px-3.5 py-2 text-[14px]" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[12px] font-bold text-ink-secondary mb-1">Type</label>
              <select value={af.assignment_type} onChange={(e) => setAf({ ...af, assignment_type: e.target.value })} className="clay-input w-full px-3 py-2 text-[13px]">
                <option value="assignment">Assignment</option>
                <option value="exam">Exam</option>
                <option value="quiz">Quiz</option>
                <option value="lab">Lab</option>
              </select>
            </div>
            <div>
              <label className="block text-[12px] font-bold text-ink-secondary mb-1">Due Date</label>
              <input type="date" value={af.due_date} onChange={(e) => setAf({ ...af, due_date: e.target.value })} className="clay-input w-full px-3 py-2 text-[13px]" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setAsnModal(false)} className="clay-btn-secondary px-4 py-2 text-[13px] font-bold">Cancel</button>
            <button type="submit" className="clay-btn-primary px-5 py-2 text-[13px] font-bold">{editingAsn ? 'Update' : 'Add'}</button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={!!deleteTarget}
        title={`Delete ${deleteTarget?.kind === 'subject' ? 'Subject' : 'Item'}`}
        message={`Permanently remove "${deleteTarget?.title}"?`}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleConfirmDelete()}
      />
    </div>
  );
}
