import React, { useCallback, useEffect, useState } from 'react';
import { Plus, BookMarked, Trash2, Clock } from 'lucide-react';
import { api, isTauri, todayStr } from '@/services/api';
import { useAppStore } from '@/stores/appStore';
import type { PastelColor } from '@/types';
import { EmptyState, Modal, PageHeader, PastelBar, StatusPill } from '@/components/ui/Clay';

interface LearningData {
  skills: Array<{ id: string; name: string; category: string; current_level: number; target_hours: number; logged_minutes: number; color: PastelColor }>;
  courses: Array<{ id: string; title: string; platform: string; total_lessons: number; completed_lessons: number; status: string }>;
  sessions: Array<{ id: string; session_date: string; duration_minutes: number; topic: string }>;
  total_minutes: number;
}

export default function LearningPage() {
  const { toast } = useAppStore();
  const [data, setData] = useState<LearningData | null>(null);
  const [skillModal, setSkillModal] = useState(false);
  const [courseModal, setCourseModal] = useState(false);
  const [sessionModal, setSessionModal] = useState(false);

  const [sf, setSf] = useState({ name: '', category: 'Programming', target_hours: 40, current_level: 10 });
  const [cf, setCf] = useState({ title: '', platform: '', total_lessons: 20 });
  const [ses, setSes] = useState({ skill_id: '', topic: '', duration_minutes: 45, session_date: todayStr() });

  const loadData = useCallback(async () => {
    if (!isTauri()) return;
    try {
      setData(await api<LearningData>('get_learning_overview'));
    } catch (err) {
      toast(String(err), 'error');
    }
  }, [toast]);

  useEffect(() => { void loadData(); }, [loadData]);

  return (
    <div className="space-y-5 max-w-[1440px] mx-auto">
      <PageHeader
        title="Learning & Skills"
        subtitle={`Total logged study time: ${((data?.total_minutes ?? 0) / 60).toFixed(1)} hrs`}
        actions={
          <>
            <button onClick={() => setSessionModal(true)} className="clay-btn-secondary px-3.5 py-2 text-[12.5px] font-bold inline-flex items-center gap-1"><Clock size={14} /> Log Study</button>
            <button onClick={() => setCourseModal(true)} className="clay-btn-secondary px-3.5 py-2 text-[12.5px] font-bold inline-flex items-center gap-1"><Plus size={14} /> Course</button>
            <button onClick={() => setSkillModal(true)} className="clay-btn-primary px-4 py-2 text-[13px] font-bold inline-flex items-center gap-1.5"><Plus size={15} /> Skill</button>
          </>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="clay-card p-5 space-y-3.5">
          <h2 className="text-[16px] font-extrabold text-ink">Skills & Mastery</h2>
          {(!data?.skills || data.skills.length === 0) ? (
            <EmptyState icon={BookMarked} color="sky" title="No skills tracked yet" description="Add C++, Python, DSA, React, AI/ML, or custom skills." />
          ) : (
            data.skills.map((sk) => (
              <div key={sk.id} className="p-3.5 rounded-[14px] bg-canvas-alt/65 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <span className="text-[14px] font-extrabold text-ink mr-2">{sk.name}</span>
                    <StatusPill color={sk.color || 'sky'}>{sk.category}</StatusPill>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[12px] font-bold text-ink-muted tabular-nums">{(sk.logged_minutes / 60).toFixed(1)}h / {sk.target_hours}h</span>
                    <button onClick={async () => { await api('delete_skill', { id: sk.id }); await loadData(); }} className="text-ink-muted hover:text-[#A32D27]" aria-label="Delete skill"><Trash2 size={14} /></button>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={sk.current_level}
                    onChange={async (e) => {
                      await api('update_skill_level', { id: sk.id, currentLevel: Number(e.target.value) });
                      await loadData();
                    }}
                    className="flex-1 accent-[#6B52D6]"
                  />
                  <span className="text-[12.5px] font-extrabold tabular-nums w-9 text-right">{sk.current_level}%</span>
                </div>
              </div>
            ))
          )}
        </section>

        <section className="clay-card p-5 space-y-3.5">
          <h2 className="text-[16px] font-extrabold text-ink">Courses</h2>
          {(!data?.courses || data.courses.length === 0) ? (
            <p className="text-[13px] text-ink-muted py-6 text-center">No active courses yet.</p>
          ) : (
            data.courses.map((c) => {
              const pct = c.total_lessons > 0 ? Math.round((c.completed_lessons / c.total_lessons) * 100) : 0;
              return (
                <div key={c.id} className="p-3.5 rounded-[14px] bg-canvas-alt/65 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-[14px] font-extrabold text-ink">{c.title}</div>
                      <div className="text-[11.5px] text-ink-muted">{c.platform || 'Self-paced'} · {c.completed_lessons}/{c.total_lessons} lessons</div>
                    </div>
                    <button
                      onClick={async () => {
                        await api('update_course_progress', { id: c.id, completedLessons: Math.min(c.total_lessons, c.completed_lessons + 1), totalLessons: c.total_lessons });
                        await loadData();
                      }}
                      className="clay-btn-secondary px-3 py-1 text-[11.5px] font-bold"
                    >
                      +1 Lesson
                    </button>
                  </div>
                  <PastelBar value={pct} color={pct >= 100 ? 'mint' : 'lavender'} />
                </div>
              );
            })
          )}
        </section>
      </div>

      <section className="clay-card p-5">
        <h2 className="text-[16px] font-extrabold text-ink mb-3">Recent Learning Sessions</h2>
        {(!data?.sessions || data.sessions.length === 0) ? (
          <p className="text-[13px] text-ink-muted py-4">Log study sessions to track real hours invested.</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {data.sessions.map((s) => (
              <div key={s.id} className="p-3 rounded-[14px] bg-canvas-alt/65 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[13px] font-extrabold text-ink truncate">{s.topic || 'Study session'}</div>
                  <div className="text-[11px] text-ink-muted">{s.session_date}</div>
                </div>
                <StatusPill color="sky">{s.duration_minutes}m</StatusPill>
              </div>
            ))}
          </div>
        )}
      </section>

      <Modal open={skillModal} onClose={() => setSkillModal(false)} title="Add Skill">
        <form className="space-y-3" onSubmit={async (e) => { e.preventDefault(); await api('create_skill', { name: sf.name, category: sf.category, targetHours: sf.target_hours, currentLevel: sf.current_level }); setSkillModal(false); setSf({ name: '', category: 'Programming', target_hours: 40, current_level: 10 }); toast('Skill added'); await loadData(); }}>
          <input required value={sf.name} onChange={(e) => setSf({ ...sf, name: e.target.value })} placeholder="e.g., Computer Vision" className="clay-input w-full px-3.5 py-2 text-[14px]" />
          <div className="grid grid-cols-2 gap-3">
            <input value={sf.category} onChange={(e) => setSf({ ...sf, category: e.target.value })} placeholder="Category" className="clay-input px-3 py-2 text-[13px]" />
            <input type="number" min={1} value={sf.target_hours} onChange={(e) => setSf({ ...sf, target_hours: Number(e.target.value) })} placeholder="Target hrs" className="clay-input px-3 py-2 text-[13px]" />
          </div>
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setSkillModal(false)} className="clay-btn-secondary px-4 py-2 text-[13px] font-bold">Cancel</button><button type="submit" className="clay-btn-primary px-4 py-2 text-[13px] font-bold">Add Skill</button></div>
        </form>
      </Modal>

      <Modal open={courseModal} onClose={() => setCourseModal(false)} title="Add Course">
        <form className="space-y-3" onSubmit={async (e) => { e.preventDefault(); await api('create_course', { title: cf.title, platform: cf.platform, totalLessons: cf.total_lessons }); setCourseModal(false); setCf({ title: '', platform: '', total_lessons: 20 }); toast('Course added'); await loadData(); }}>
          <input required value={cf.title} onChange={(e) => setCf({ ...cf, title: e.target.value })} placeholder="Course title" className="clay-input w-full px-3.5 py-2 text-[14px]" />
          <div className="grid grid-cols-2 gap-3">
            <input value={cf.platform} onChange={(e) => setCf({ ...cf, platform: e.target.value })} placeholder="Platform / Book" className="clay-input px-3 py-2 text-[13px]" />
            <input type="number" min={1} value={cf.total_lessons} onChange={(e) => setCf({ ...cf, total_lessons: Number(e.target.value) })} placeholder="Total lessons" className="clay-input px-3 py-2 text-[13px]" />
          </div>
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setCourseModal(false)} className="clay-btn-secondary px-4 py-2 text-[13px] font-bold">Cancel</button><button type="submit" className="clay-btn-primary px-4 py-2 text-[13px] font-bold">Save</button></div>
        </form>
      </Modal>

      <Modal open={sessionModal} onClose={() => setSessionModal(false)} title="Log Study Session">
        <form className="space-y-3" onSubmit={async (e) => { e.preventDefault(); await api('add_learning_session', { skillId: ses.skill_id || null, sessionDate: ses.session_date, durationMinutes: ses.duration_minutes, topic: ses.topic }); setSessionModal(false); setSes({ ...ses, topic: '' }); toast('Study session logged!'); await loadData(); }}>
          <input required value={ses.topic} onChange={(e) => setSes({ ...ses, topic: e.target.value })} placeholder="What did you study?" className="clay-input w-full px-3.5 py-2 text-[14px]" />
          <div className="grid grid-cols-2 gap-3">
            <select value={ses.skill_id} onChange={(e) => setSes({ ...ses, skill_id: e.target.value })} className="clay-input px-3 py-2 text-[13px]">
              <option value="">Any skill</option>
              {(data?.skills ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <input type="number" min={1} value={ses.duration_minutes} onChange={(e) => setSes({ ...ses, duration_minutes: Number(e.target.value) })} className="clay-input px-3 py-2 text-[13px]" />
          </div>
          <input type="date" value={ses.session_date} onChange={(e) => setSes({ ...ses, session_date: e.target.value })} className="clay-input w-full px-3 py-2 text-[13px]" />
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setSessionModal(false)} className="clay-btn-secondary px-4 py-2 text-[13px] font-bold">Cancel</button><button type="submit" className="clay-btn-primary px-4 py-2 text-[13px] font-bold">Log Session</button></div>
        </form>
      </Modal>
    </div>
  );
}
