import React, { useMemo, useState } from 'react';
import { Award, Briefcase, Check, Code2, Copy, ExternalLink, Plus, Trash2 } from 'lucide-react';
import { todayStr } from '@/services/api';
import {
  useSyncedList,
  uid,
  type BragEntry,
  type CodeSnippet,
  type DsaProblem,
  type JobApplication,
} from '@/services/extraStore';
import { useAppStore } from '@/stores/appStore';
import { PageHeader, SegmentedControl, StatusPill, formatDisplayDate } from '@/components/ui/Clay';

function addDays(ymd: string, d: number): string {
  const [y, m, day] = ymd.split('-').map(Number);
  const dt = new Date(y, m - 1, day);
  dt.setDate(dt.getDate() + d);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

const JOB_STAGES: Array<{ id: JobApplication['stage']; label: string }> = [
  { id: 'saved', label: 'Saved' },
  { id: 'applied', label: 'Applied' },
  { id: 'oa', label: 'OA' },
  { id: 'interview', label: 'Interview' },
  { id: 'offer', label: 'Offer' },
];

export default function CareerHubPage() {
  const { toast } = useAppStore();
  const [tab, setTab] = useState<'dsa' | 'jobs' | 'brag' | 'snippets'>('dsa');

  const [dsaList, saveDsa] = useSyncedList<DsaProblem>('ext_dsa_json', []);
  const [dsaDraft, setDsaDraft] = useState({ title: '', topic: 'Arrays', difficulty: 'Medium' as DsaProblem['difficulty'], link: '' });

  const [jobs, saveJobs] = useSyncedList<JobApplication>('ext_jobs_json', []);
  const [jobDraft, setJobDraft] = useState({ company: '', role: '', stage: 'applied' as JobApplication['stage'], follow_up: '' });

  const [brags, saveBrags] = useSyncedList<BragEntry>('ext_brag_json', []);
  const [bragDraft, setBragDraft] = useState({ title: '', impact: '', category: 'Project' });

  const [snippets, saveSnippets] = useSyncedList<CodeSnippet>('ext_snippets_json', []);
  const [snipDraft, setSnipDraft] = useState({ title: '', language: 'SQL', code: '', tags: '' });
  const [snipSearch, setSnipSearch] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const today = todayStr();
  const dsaDueCount = useMemo(() => dsaList.filter((p) => p.stage < 3 && p.next_review <= today).length, [dsaList, today]);

  const advanceDsa = async (p: DsaProblem) => {
    const nextStage = Math.min(3, p.stage + 1);
    const days = nextStage === 1 ? 7 : nextStage === 2 ? 21 : 365;
    await saveDsa(
      dsaList.map((x) =>
        x.id === p.id
          ? { ...x, stage: nextStage, next_review: nextStage === 3 ? 'done' : addDays(today, days) }
          : x,
      ),
    );
    toast(nextStage === 3 ? `Mastered "${p.title}"!` : `Next revision in ${days} days!`);
  };

  return (
    <div className="space-y-4 sm:space-y-5 max-w-[1440px] mx-auto">
      <PageHeader
        title="Career & Coding Hub"
        subtitle="DSA spaced revisions, job pipeline, resume brag doc & offline code/formula snippets"
      />

      <div className="overflow-x-auto no-scrollbar pr-4 sm:pr-0">
        <SegmentedControl
          value={tab}
          onChange={setTab}
          options={[
            { id: 'dsa', label: 'DSA Tracker', icon: Code2, count: dsaDueCount || undefined },
            { id: 'jobs', label: 'Jobs Pipeline', icon: Briefcase, count: jobs.length },
            { id: 'brag', label: 'Brag Doc', icon: Award, count: brags.length },
            { id: 'snippets', label: 'Snippets', icon: Code2, count: snippets.length },
          ]}
        />
      </div>

      {/* DSA Tracker */}
      {tab === 'dsa' && (
        <div className="clay-card p-4 sm:p-5 space-y-4">
          <form
            className="grid grid-cols-1 sm:grid-cols-[1.5fr_0.8fr_0.7fr_1fr_auto] gap-2"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!dsaDraft.title.trim()) return;
              await saveDsa([
                {
                  id: uid('dsa'),
                  title: dsaDraft.title.trim(),
                  topic: dsaDraft.topic.trim() || 'General',
                  difficulty: dsaDraft.difficulty,
                  link: dsaDraft.link.trim() || undefined,
                  solved_date: today,
                  next_review: addDays(today, 3),
                  stage: 0,
                },
                ...dsaList,
              ]);
              setDsaDraft({ ...dsaDraft, title: '', link: '' });
              toast('Logged! First revision scheduled in 3 days.');
            }}
          >
            <input required value={dsaDraft.title} onChange={(e) => setDsaDraft({ ...dsaDraft, title: e.target.value })} placeholder="Problem title (e.g., LRU Cache)" className="clay-input h-10 px-3 text-[13px]" />
            <input value={dsaDraft.topic} onChange={(e) => setDsaDraft({ ...dsaDraft, topic: e.target.value })} placeholder="Topic (DP, Graph)" className="clay-input h-10 px-3 text-[13px]" />
            <select value={dsaDraft.difficulty} onChange={(e) => setDsaDraft({ ...dsaDraft, difficulty: e.target.value as DsaProblem['difficulty'] })} className="clay-input h-10 px-2.5 text-[12.5px] font-bold">
              <option>Easy</option>
              <option>Medium</option>
              <option>Hard</option>
            </select>
            <input value={dsaDraft.link} onChange={(e) => setDsaDraft({ ...dsaDraft, link: e.target.value })} placeholder="Link (optional)" className="clay-input h-10 px-3 text-[12.5px]" />
            <button type="submit" className="clay-btn-primary h-10 px-4 text-[12.5px] font-bold inline-flex items-center justify-center gap-1">
              <Plus size={14} /> Log
            </button>
          </form>

          {dsaList.length === 0 ? (
            <p className="text-[13px] text-ink-muted py-6 text-center">Log solved problems to get automatic 3d / 7d / 21d spaced revision reminders.</p>
          ) : (
            <div className="space-y-2">
              {dsaList.map((p) => {
                const isDue = p.stage < 3 && p.next_review <= today;
                return (
                  <div key={p.id} className="p-3 rounded-[14px] bg-canvas-alt/65 flex flex-wrap items-center justify-between gap-2.5">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[13.5px] font-extrabold text-ink truncate">{p.title}</span>
                        <StatusPill color={p.difficulty === 'Hard' ? 'peach' : p.difficulty === 'Medium' ? 'butter' : 'mint'} className="text-[10px]">
                          {p.difficulty}
                        </StatusPill>
                        <StatusPill color="lavender" className="text-[10px]">{p.topic}</StatusPill>
                        {isDue && <StatusPill color="peach" className="text-[10px]">Review Due</StatusPill>}
                      </div>
                      <div className="text-[11px] text-ink-muted mt-0.5">
                        {p.stage === 3 ? 'Mastered' : `Next review: ${formatDisplayDate(p.next_review)} · Stage ${p.stage + 1}/3`}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {p.link && (
                        <a href={p.link} target="_blank" rel="noreferrer" className="clay-btn-secondary w-8 h-8 inline-flex items-center justify-center" aria-label="Open link">
                          <ExternalLink size={13} />
                        </a>
                      )}
                      {p.stage < 3 && (
                        <button type="button" onClick={() => void advanceDsa(p)} className="clay-btn-secondary px-3 py-1.5 text-[11.5px] font-bold inline-flex items-center gap-1 text-mint-dark">
                          <Check size={12} /> Revised
                        </button>
                      )}
                      <button type="button" onClick={() => void saveDsa(dsaList.filter((x) => x.id !== p.id))} className="text-ink-muted hover:text-[#A32D27] p-1.5">
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Job / Internship Pipeline */}
      {tab === 'jobs' && (
        <div className="space-y-4">
          <form
            className="clay-card p-4 grid grid-cols-1 sm:grid-cols-[1.2fr_1.2fr_0.9fr_0.9fr_auto] gap-2"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!jobDraft.company.trim()) return;
              await saveJobs([
                {
                  id: uid('job'),
                  company: jobDraft.company.trim(),
                  role: jobDraft.role.trim() || 'SWE Intern',
                  stage: jobDraft.stage,
                  follow_up: jobDraft.follow_up || undefined,
                },
                ...jobs,
              ]);
              setJobDraft({ company: '', role: '', stage: 'applied', follow_up: '' });
              toast('Application added!');
            }}
          >
            <input required value={jobDraft.company} onChange={(e) => setJobDraft({ ...jobDraft, company: e.target.value })} placeholder="Company" className="clay-input h-10 px-3 text-[13px]" />
            <input value={jobDraft.role} onChange={(e) => setJobDraft({ ...jobDraft, role: e.target.value })} placeholder="Role" className="clay-input h-10 px-3 text-[13px]" />
            <select value={jobDraft.stage} onChange={(e) => setJobDraft({ ...jobDraft, stage: e.target.value as JobApplication['stage'] })} className="clay-input h-10 px-2.5 text-[12.5px] font-bold">
              {JOB_STAGES.map((st) => <option key={st.id} value={st.id}>{st.label}</option>)}
            </select>
            <input type="date" value={jobDraft.follow_up} onChange={(e) => setJobDraft({ ...jobDraft, follow_up: e.target.value })} className="clay-input h-10 px-2.5 text-[12.5px]" />
            <button type="submit" className="clay-btn-primary h-10 px-4 text-[12.5px] font-bold inline-flex items-center justify-center gap-1">
              <Plus size={14} /> Add
            </button>
          </form>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {JOB_STAGES.map((st) => {
              const col = jobs.filter((j) => j.stage === st.id);
              return (
                <div key={st.id} className="clay-card p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[12.5px] font-extrabold text-ink">{st.label}</span>
                    <StatusPill color="lavender" className="text-[10px]">{col.length}</StatusPill>
                  </div>
                  {col.map((j) => (
                    <div key={j.id} className="p-2.5 rounded-[12px] bg-canvas-alt/65 space-y-1.5">
                      <div className="flex items-start justify-between gap-1">
                        <div className="min-w-0">
                          <div className="text-[12.5px] font-extrabold text-ink truncate">{j.company}</div>
                          <div className="text-[11px] text-ink-muted truncate">{j.role}</div>
                        </div>
                        <button type="button" onClick={() => void saveJobs(jobs.filter((x) => x.id !== j.id))} className="text-ink-muted hover:text-[#A32D27]">
                          <Trash2 size={11} />
                        </button>
                      </div>
                      <select
                        value={j.stage}
                        onChange={(e) => void saveJobs(jobs.map((x) => (x.id === j.id ? { ...x, stage: e.target.value as JobApplication['stage'] } : x)))}
                        className="clay-input w-full h-7 px-1.5 text-[10.5px] font-bold"
                      >
                        {JOB_STAGES.map((opt) => <option key={opt.id} value={opt.id}>{opt.label}</option>)}
                      </select>
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Brag Doc / Wins Log */}
      {tab === 'brag' && (
        <div className="clay-card p-4 sm:p-5 space-y-4">
          <form
            className="grid grid-cols-1 sm:grid-cols-[1.2fr_1.6fr_0.8fr_auto] gap-2"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!bragDraft.title.trim()) return;
              await saveBrags([
                { id: uid('br'), title: bragDraft.title.trim(), impact: bragDraft.impact.trim(), category: bragDraft.category, date: today },
                ...brags,
              ]);
              setBragDraft({ title: '', impact: '', category: 'Project' });
              toast('Win added to your Brag Doc!');
            }}
          >
            <input required value={bragDraft.title} onChange={(e) => setBragDraft({ ...bragDraft, title: e.target.value })} placeholder="Win / achievement title" className="clay-input h-10 px-3 text-[13px]" />
            <input value={bragDraft.impact} onChange={(e) => setBragDraft({ ...bragDraft, impact: e.target.value })} placeholder="Impact / metrics for resume" className="clay-input h-10 px-3 text-[13px]" />
            <select value={bragDraft.category} onChange={(e) => setBragDraft({ ...bragDraft, category: e.target.value })} className="clay-input h-10 px-2.5 text-[12.5px] font-bold">
              <option>Project</option>
              <option>Award</option>
              <option>Academics</option>
              <option>Leadership</option>
            </select>
            <button type="submit" className="clay-btn-primary h-10 px-4 text-[12.5px] font-bold inline-flex items-center justify-center gap-1">
              <Plus size={14} /> Save Win
            </button>
          </form>

          {brags.length === 0 ? (
            <p className="text-[13px] text-ink-muted py-6 text-center">Capture shipped projects, awards &amp; metrics so writing resumes takes 2 minutes.</p>
          ) : (
            <div className="space-y-2">
              {brags.map((b) => (
                <div key={b.id} className="p-3.5 rounded-[14px] bg-butter-tint/40 flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[13.5px] font-extrabold text-ink">{b.title}</span>
                      <StatusPill color="butter" className="text-[10px]">{b.category}</StatusPill>
                      <span className="text-[11px] text-ink-muted">{formatDisplayDate(b.date)}</span>
                    </div>
                    {b.impact && <p className="text-[12.5px] text-ink-secondary mt-0.5">{b.impact}</p>}
                  </div>
                  <button type="button" onClick={() => void saveBrags(brags.filter((x) => x.id !== b.id))} className="text-ink-muted hover:text-[#A32D27] p-1">
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Code & Formula Snippet Vault */}
      {tab === 'snippets' && (
        <div className="clay-card p-4 sm:p-5 space-y-4">
          <form
            className="space-y-2.5 p-3.5 rounded-[16px] bg-canvas-alt/55"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!snipDraft.title.trim() || !snipDraft.code.trim()) return;
              await saveSnippets([
                {
                  id: uid('sn'),
                  title: snipDraft.title.trim(),
                  language: snipDraft.language.trim() || 'Text',
                  code: snipDraft.code,
                  tags: snipDraft.tags.trim(),
                },
                ...snippets,
              ]);
              setSnipDraft({ title: '', language: snipDraft.language, code: '', tags: '' });
              toast('Snippet saved locally!');
            }}
          >
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input required value={snipDraft.title} onChange={(e) => setSnipDraft({ ...snipDraft, title: e.target.value })} placeholder="Snippet title (e.g., Dijkstra template)" className="clay-input h-9 px-3 text-[12.5px]" />
              <input value={snipDraft.language} onChange={(e) => setSnipDraft({ ...snipDraft, language: e.target.value })} placeholder="Language (SQL, Python, Math)" className="clay-input h-9 px-3 text-[12.5px]" />
              <input value={snipDraft.tags} onChange={(e) => setSnipDraft({ ...snipDraft, tags: e.target.value })} placeholder="Tags" className="clay-input h-9 px-3 text-[12.5px]" />
            </div>
            <textarea required rows={3} value={snipDraft.code} onChange={(e) => setSnipDraft({ ...snipDraft, code: e.target.value })} placeholder="Paste code, Git command, SQL query, or formula..." className="clay-input w-full p-3 text-[12.5px] font-mono" />
            <button type="submit" className="clay-btn-primary px-4 py-1.5 text-[12px] font-bold inline-flex items-center gap-1">
              <Plus size={13} /> Save Snippet
            </button>
          </form>

          <input
            value={snipSearch}
            onChange={(e) => setSnipSearch(e.target.value)}
            placeholder="Search snippets..."
            className="clay-input w-full h-9 px-3 text-[12.5px]"
          />

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {snippets
              .filter((s) => !snipSearch.trim() || `${s.title} ${s.language} ${s.tags} ${s.code}`.toLowerCase().includes(snipSearch.toLowerCase()))
              .map((s) => (
                <div key={s.id} className="p-3.5 rounded-[14px] bg-canvas-alt/65 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-[13px] font-extrabold text-ink truncate">{s.title}</span>
                      <StatusPill color="sky" className="text-[10px]">{s.language}</StatusPill>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard.writeText(s.code);
                          setCopiedId(s.id);
                          toast('Copied snippet!');
                          window.setTimeout(() => setCopiedId(null), 1500);
                        }}
                        className="clay-btn-secondary px-2.5 py-1 text-[10.5px] font-bold inline-flex items-center gap-1"
                      >
                        {copiedId === s.id ? <Check size={11} /> : <Copy size={11} />} Copy
                      </button>
                      <button type="button" onClick={() => void saveSnippets(snippets.filter((x) => x.id !== s.id))} className="text-ink-muted hover:text-[#A32D27] p-1">
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                  <pre className="bg-[#231D36] text-[#F6F3FF] text-[11.5px] font-mono p-3 rounded-[12px] overflow-x-auto max-h-40">
                    <code>{s.code}</code>
                  </pre>
                </div>
              ))}
          </div>
        </div>
      )}
    </div>
  );
}
