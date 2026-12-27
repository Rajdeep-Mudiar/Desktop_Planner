import React, { useCallback, useEffect, useState } from 'react';
import { GraduationCap, Plus, CheckCircle2, Trash2 } from 'lucide-react';
import { api, isTauri, todayStr } from '@/services/api';
import { useAppStore } from '@/stores/appStore';
import { EmptyState, Modal, PageHeader, PastelBar, StatusPill } from '@/components/ui/Clay';

interface AcademicsData {
  subjects: Array<{ id: string; semester: string; code: string; name: string; credits: number; instructor: string; attendance_present: number; attendance_total: number }>;
  assignments: Array<{ id: string; subject_id: string; title: string; assignment_type: string; due_date?: string | null; status: string; score?: number | null; max_score?: number | null }>;
}

export default function AcademicsPage() {
  const { toast } = useAppStore();
  const [data, setData] = useState<AcademicsData | null>(null);
  const [subModal, setSubModal] = useState(false);
  const [asnModal, setAsnModal] = useState(false);
  const [sf, setSf] = useState({ semester: 'Semester 1', code: '', name: '', credits: 3, instructor: '' });
  const [af, setAf] = useState({ subject_id: '', title: '', assignment_type: 'assignment', due_date: todayStr() });

  const loadData = useCallback(async () => {
    if (!isTauri()) return;
    try {
      const res = await api<AcademicsData>('get_academics_overview');
      setData(res);
      if (res.subjects[0]?.id && !af.subject_id) setAf((p) => ({ ...p, subject_id: res.subjects[0].id }));
    } catch (err) {
      toast(String(err), 'error');
    }
  }, [toast, af.subject_id]);

  useEffect(() => { void loadData(); }, [loadData]);

  return (
    <div className="space-y-5 max-w-[1440px] mx-auto">
      <PageHeader
        title="Academics"
        subtitle="Subjects, semester tracking, assignments, exams & attendance"
        actions={
          <>
            <button onClick={() => setAsnModal(true)} disabled={!data?.subjects.length} className="clay-btn-secondary px-3.5 py-2 text-[12.5px] font-bold disabled:opacity-50">+ Assignment / Exam</button>
            <button onClick={() => setSubModal(true)} className="clay-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-bold"><Plus size={15} /> Add Subject</button>
          </>
        }
      />

      {(!data?.subjects || data.subjects.length === 0) ? (
        <div className="clay-card p-6">
          <EmptyState icon={GraduationCap} color="butter" title="Add your academic subjects" description="Track semesters, attendance percentage, assignments, and exams locally." action={<button onClick={() => setSubModal(true)} className="clay-btn-primary px-5 py-2 text-[13px] font-bold">Add First Subject</button>} />
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {data.subjects.map((sub) => {
            const pct = sub.attendance_total > 0 ? Math.round((sub.attendance_present * 100) / sub.attendance_total) : 100;
            const subAsn = data.assignments.filter((a) => a.subject_id === sub.id);
            return (
              <div key={sub.id} className="clay-card p-5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-[15.5px] font-extrabold text-ink">{sub.name}</h3>
                      {sub.code && <StatusPill color="sky">{sub.code}</StatusPill>}
                    </div>
                    <p className="text-[12px] text-ink-muted">{sub.semester} · {sub.credits} credits{sub.instructor ? ` · ${sub.instructor}` : ''}</p>
                  </div>
                  <button onClick={async () => { await api('delete_academic_subject', { id: sub.id }); await loadData(); }} className="text-ink-muted hover:text-[#A32D27]" aria-label="Delete subject"><Trash2 size={14} /></button>
                </div>

                <div className="p-3 rounded-[14px] bg-canvas-alt/60 space-y-2">
                  <div className="flex items-center justify-between text-[12px] font-bold">
                    <span>Attendance: {sub.attendance_present} / {sub.attendance_total}</span>
                    <span className={pct < 75 ? 'text-[#A32D27]' : 'text-mint-dark'}>{pct}%</span>
                  </div>
                  <PastelBar value={pct} color={pct < 75 ? 'peach' : 'mint'} />
                  <div className="flex gap-2">
                    <button onClick={async () => { await api('record_attendance', { subjectId: sub.id, recordDate: todayStr(), status: 'present' }); await loadData(); }} className="px-3 py-1 rounded-full bg-mint-tint text-mint-dark text-[11.5px] font-bold">+ Present</button>
                    <button onClick={async () => { await api('record_attendance', { subjectId: sub.id, recordDate: todayStr(), status: 'absent' }); await loadData(); }} className="px-3 py-1 rounded-full bg-peach-tint text-peach-dark text-[11.5px] font-bold">+ Absent</button>
                  </div>
                </div>

                {subAsn.length > 0 && (
                  <div className="space-y-1.5">
                    {subAsn.map((a) => (
                      <div key={a.id} className="flex items-center justify-between gap-2 text-[12.5px] p-2 rounded-[10px] bg-canvas-alt/45">
                        <button
                          onClick={async () => {
                            await api('set_assignment_status', { id: a.id, status: a.status === 'done' ? 'pending' : 'done' });
                            await loadData();
                          }}
                          className="flex items-center gap-2 font-bold text-left"
                        >
                          <CheckCircle2 size={15} className={a.status === 'done' ? 'text-[#3DA56D]' : 'text-ink-muted'} />
                          <span className={a.status === 'done' ? 'line-through text-ink-muted' : 'text-ink'}>{a.title}</span>
                        </button>
                        <StatusPill color={a.assignment_type === 'exam' ? 'blush' : 'lavender'}>{a.due_date || a.assignment_type}</StatusPill>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <Modal open={subModal} onClose={() => setSubModal(false)} title="Add Subject">
        <form className="space-y-3" onSubmit={async (e) => { e.preventDefault(); await api('create_academic_subject', { semester: sf.semester, code: sf.code, name: sf.name, credits: sf.credits, instructor: sf.instructor }); setSubModal(false); setSf({ semester: 'Semester 1', code: '', name: '', credits: 3, instructor: '' }); toast('Subject added'); await loadData(); }}>
          <input required value={sf.name} onChange={(e) => setSf({ ...sf, name: e.target.value })} placeholder="Subject Name" className="clay-input w-full px-3.5 py-2 text-[14px]" />
          <div className="grid grid-cols-3 gap-2.5">
            <input value={sf.semester} onChange={(e) => setSf({ ...sf, semester: e.target.value })} placeholder="Semester" className="clay-input px-3 py-2 text-[13px]" />
            <input value={sf.code} onChange={(e) => setSf({ ...sf, code: e.target.value })} placeholder="Code" className="clay-input px-3 py-2 text-[13px]" />
            <input type="number" min={1} value={sf.credits} onChange={(e) => setSf({ ...sf, credits: Number(e.target.value) })} className="clay-input px-3 py-2 text-[13px]" />
          </div>
          <input value={sf.instructor} onChange={(e) => setSf({ ...sf, instructor: e.target.value })} placeholder="Instructor (optional)" className="clay-input w-full px-3 py-2 text-[13px]" />
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setSubModal(false)} className="clay-btn-secondary px-4 py-2 text-[13px] font-bold">Cancel</button><button type="submit" className="clay-btn-primary px-4 py-2 text-[13px] font-bold">Save</button></div>
        </form>
      </Modal>

      <Modal open={asnModal} onClose={() => setAsnModal(false)} title="Add Assignment or Exam">
        <form className="space-y-3" onSubmit={async (e) => { e.preventDefault(); await api('create_assignment', { subjectId: af.subject_id || data?.subjects[0]?.id, title: af.title, assignmentType: af.assignment_type, dueDate: af.due_date || null }); setAsnModal(false); setAf({ ...af, title: '' }); toast('Added!'); await loadData(); }}>
          <select value={af.subject_id} onChange={(e) => setAf({ ...af, subject_id: e.target.value })} className="clay-input w-full px-3 py-2 text-[13px]">
            {(data?.subjects ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <input required value={af.title} onChange={(e) => setAf({ ...af, title: e.target.value })} placeholder="Title (e.g., Midterm Exam)" className="clay-input w-full px-3.5 py-2 text-[14px]" />
          <div className="grid grid-cols-2 gap-3">
            <select value={af.assignment_type} onChange={(e) => setAf({ ...af, assignment_type: e.target.value })} className="clay-input px-3 py-2 text-[13px]">
              <option value="assignment">Assignment</option>
              <option value="exam">Exam</option>
              <option value="quiz">Quiz</option>
              <option value="lab">Lab</option>
            </select>
            <input type="date" value={af.due_date} onChange={(e) => setAf({ ...af, due_date: e.target.value })} className="clay-input px-3 py-2 text-[13px]" />
          </div>
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setAsnModal(false)} className="clay-btn-secondary px-4 py-2 text-[13px] font-bold">Cancel</button><button type="submit" className="clay-btn-primary px-4 py-2 text-[13px] font-bold">Add</button></div>
        </form>
      </Modal>
    </div>
  );
}
