import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Sparkles,
  Send,
  Plus,
  Trash2,
  RefreshCw,
  Brain,
  History,
  Copy,
  Check,
  AlertTriangle,
  KeyRound,
  Settings,
  ChevronDown,
  ChevronUp,
  MessageSquare,
} from 'lucide-react';
import { api, isTauri } from '@/services/api';
import { useAppStore } from '@/stores/appStore';
import { PageHeader, SegmentedControl, StatusPill, formatDisplayDate } from '@/components/ui/Clay';

interface Conv {
  id: string;
  title: string;
  model: string;
  system_role: string;
  updated_at: string;
}

interface Msg {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  model?: string | null;
}

const MODES = [
  { id: 'assistant', label: 'Assistant', prompt: 'Summarize what matters most for me today.' },
  { id: 'planner', label: 'Daily Planner', prompt: 'Plan my day based on my open tasks, goals, and upcoming events.' },
  { id: 'goal_coach', label: 'Goal Coach', prompt: 'Analyze my current goals and suggest achievable milestones for this week.' },
  { id: 'finance', label: 'Finance Analyst', prompt: 'Summarize my spending this month and spot where I can save.' },
  { id: 'journal', label: 'Journal Analyst', prompt: 'Summarize recurring themes from my permitted journal entries.' },
  { id: 'coder', label: 'Coding', prompt: 'Help me design a clean, efficient algorithm.' },
];

function extractToolBlocks(content: string): Array<{ tool: string; args: Record<string, unknown> }> {
  const results: Array<{ tool: string; args: Record<string, unknown> }> = [];
  const regex = /```(?:lifeos_tool|json)\s*([\s\S]*?)```/g;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(content)) !== null) {
    try {
      const parsed = JSON.parse(m[1].trim());
      if (parsed && typeof parsed.tool === 'string' && parsed.args && typeof parsed.args === 'object') {
        results.push(parsed);
      }
    } catch {
      /* ignore non-tool JSON blocks */
    }
  }
  return results;
}

function claimsTaskCreatedWithoutTool(content: string, toolCount: number): boolean {
  if (toolCount > 0) return false;
  return /(i have created|have been created|i'?ve created|i created|tasks? (?:are|have been|will be) saved|added (?:your|the) tasks?)/i.test(content);
}

export default function AiAssistantPage() {
  const { toast } = useAppStore();
  const navigate = useNavigate();
  const [tab, setTab] = useState<'chat' | 'memory' | 'tools'>('chat');
  const [activeKeyCount, setActiveKeyCount] = useState(0);
  const [checking, setChecking] = useState(false);
  const [mode, setMode] = useState('assistant');
  const [convs, setConvs] = useState<Conv[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [memories, setMemories] = useState<Array<{ id: string; key: string; content: string; category: string; enabled: boolean }>>([]);
  const [memKey, setMemKey] = useState('');
  const [memContent, setMemContent] = useState('');
  const [toolHistory, setToolHistory] = useState<Array<{ id: string; tool_name: string; arguments_json: string; approved: boolean; result_summary: string; created_at: string }>>([]);
  const [resolvedTools, setResolvedTools] = useState<Record<string, string>>({});
  const [mobileHistoryOpen, setMobileHistoryOpen] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  const loadConvs = useCallback(async () => {
    if (!isTauri()) return;
    const list = await api<Conv[]>('list_ai_conversations').catch(() => []);
    setConvs(list);
  }, []);

  const loadSideData = useCallback(async () => {
    if (!isTauri()) return;
    setChecking(true);
    try {
      const [mem, th, keys] = await Promise.all([
        api<typeof memories>('list_ai_memory').catch(() => []),
        api<typeof toolHistory>('list_ai_tool_history').catch(() => []),
        api<Array<{ is_active: boolean }>>('list_api_keys').catch(() => []),
      ]);
      setMemories(mem);
      setToolHistory(th);
      setActiveKeyCount(keys.filter((k) => k.is_active).length);
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    void loadConvs();
    void loadSideData();
  }, [loadConvs, loadSideData]);

  useEffect(() => {
    if (!activeConvId || !isTauri()) {
      setMessages([]);
      return;
    }
    api<Array<{ id: string; role: 'user' | 'assistant' | 'system'; content: string; model?: string }>>('list_ai_messages', { conversationId: activeConvId })
      .then((list) =>
        setMessages(list.map((m) => ({ id: m.id, role: m.role, content: m.content, model: m.model }))),
      )
      .catch(() => {});
  }, [activeConvId]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, sending]);

  const handleSend = async (customPrompt?: string) => {
    const text = (customPrompt ?? input).trim();
    if (!text || sending) return;
    if (activeKeyCount === 0) {
      toast('Add an API key in Settings → AI Keys to start chatting.', 'error');
      return;
    }

    setInput('');
    setSending(true);
    try {
      let convId = activeConvId;
      const modelLabel = 'key-rotation';
      if (!convId) {
        convId = await api<string>('create_ai_conversation', { title: text.slice(0, 40), model: modelLabel, systemRole: mode });
        setActiveConvId(convId);
      }
      const tmpId = `tmp-${Date.now()}`;
      setMessages((prev) => [...prev, { id: tmpId, role: 'user', content: text }]);
      try {
        const res = await api<{ id: string; content: string; model?: string; rotated_from?: string[] }>('send_ai_message', {
          conversationId: convId,
          model: modelLabel,
          userMessage: text,
          mode,
          useRag: false,
          requestId: `${Date.now()}`,
          temperature: 0.6,
          providerMode: 'cloud_rotation',
        });
        if (res.rotated_from && res.rotated_from.length > 0) {
          toast(`Rotated past ${res.rotated_from.length} key(s) automatically!`, 'info');
        }
        setMessages((prev) => [...prev, { id: res.id, role: 'assistant', content: res.content, model: res.model || modelLabel }]);
        await loadConvs();
        await loadSideData();
      } catch (innerErr) {
        setMessages((prev) => prev.filter((m) => m.id !== tmpId));
        setInput(text);
        throw innerErr;
      }
    } catch (err) {
      toast(String(err), 'error');
    } finally {
      setSending(false);
    }
  };

  const handleToolAction = async (msgId: string, tool: string, args: Record<string, unknown>, approved: boolean) => {
    try {
      const res = await api<{ ok: boolean; summary: string }>('execute_ai_tool', {
        conversationId: activeConvId,
        toolName: tool,
        argsJson: JSON.stringify(args),
        approved,
      });
      setResolvedTools((p) => ({ ...p, [msgId]: res.summary }));
      toast(res.summary, approved ? 'success' : 'info');
      await loadSideData();
      window.dispatchEvent(new CustomEvent('lifeos-data-changed'));
    } catch (err) {
      toast(String(err), 'error');
    }
  };

  return (
    <div className="space-y-4 max-w-[1440px] mx-auto">
      <PageHeader
        title="LIFE OS AI"
        subtitle="Powered by your saved API keys with automatic rotation"
        actions={
          <>
            <StatusPill color={activeKeyCount > 0 ? 'mint' : 'peach'}>
              <KeyRound size={12} /> {activeKeyCount} active key{activeKeyCount === 1 ? '' : 's'}
            </StatusPill>
            <button
              onClick={() => navigate('/settings?tab=ai')}
              className="clay-btn-secondary px-3 py-1.5 text-[12px] font-bold inline-flex items-center gap-1"
            >
              <Settings size={13} /> Manage Keys
            </button>
            <button
              onClick={() => void loadSideData()}
              disabled={checking}
              className="clay-btn-secondary px-3 py-1.5 text-[12px] font-bold inline-flex items-center gap-1"
            >
              <RefreshCw size={13} className={checking ? 'animate-spin' : ''} /> Refresh
            </button>
          </>
        }
      />

      {/* Unified Segmented Navigation Tabs */}
      <div className="overflow-x-auto no-scrollbar pr-4 sm:pr-0">
        <SegmentedControl
          value={tab}
          onChange={setTab}
          options={[
            { id: 'chat', label: 'Chat', icon: Sparkles },
            { id: 'memory', label: 'AI Memory', icon: Brain },
            { id: 'tools', label: 'Tool Audit Log', icon: History },
          ]}
        />
      </div>

      {tab === 'chat' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 min-h-[520px]">
          {/* Conversations Rail (Collapsible accordion on mobile) */}
          <div className="clay-card p-3.5 lg:col-span-3 flex flex-col gap-2.5 lg:max-h-[620px]">
            <div className="flex items-center gap-2 lg:flex-col lg:items-stretch">
              <button
                type="button"
                onClick={() => setMobileHistoryOpen((v) => !v)}
                className="lg:hidden flex-1 flex items-center justify-between gap-2 px-3 py-2 rounded-[12px] bg-canvas-alt/70 text-[12.5px] font-bold text-ink"
              >
                <span className="inline-flex items-center gap-1.5 truncate">
                  <MessageSquare size={14} className="text-[#6B52D6] shrink-0" />
                  Chat History ({convs.length})
                </span>
                {mobileHistoryOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveConvId(null);
                  setMessages([]);
                  setMobileHistoryOpen(false);
                }}
                className="clay-btn-primary px-4 lg:w-full py-2 text-[12.5px] font-bold inline-flex items-center justify-center gap-1.5 shrink-0 whitespace-nowrap"
              >
                <Plus size={15} /> New Chat
              </button>
            </div>

            <div className={`${mobileHistoryOpen ? 'block' : 'hidden'} lg:block space-y-1.5 flex-1 overflow-y-auto max-h-56 lg:max-h-none`}>
              {convs.length === 0 ? (
                <p className="text-[12px] text-ink-muted text-center py-4 lg:py-6">No saved chats yet.</p>
              ) : (
                convs.map((c) => (
                  <div key={c.id} className={`flex items-center gap-1.5 p-2.5 rounded-[12px] transition-colors ${activeConvId === c.id ? 'bg-lavender-tint' : 'bg-canvas-alt/55 hover:bg-lavender-tint/50'}`}>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveConvId(c.id);
                        setMobileHistoryOpen(false);
                      }}
                      className="flex-1 text-left min-w-0"
                    >
                      <div className="text-[12.5px] font-extrabold text-ink truncate">{c.title}</div>
                      <div className="text-[10.5px] text-ink-muted truncate font-mono">{c.model}</div>
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await api('delete_ai_conversation', { id: c.id });
                        if (activeConvId === c.id) { setActiveConvId(null); setMessages([]); }
                        await loadConvs();
                      }}
                      className="text-ink-muted hover:text-[#A32D27] p-1 shrink-0"
                      aria-label="Delete chat"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Chat Pane */}
          <div className="clay-card p-3.5 sm:p-4 lg:col-span-9 flex flex-col max-h-[620px]">
            {/* Scrollable Persona Pills */}
            <div className="pb-3 border-b border-[rgba(60,48,92,0.08)]">
              <div className="flex flex-nowrap overflow-x-auto no-scrollbar items-center gap-1.5 pr-4">
                {MODES.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setMode(m.id)}
                    className={`px-3 py-1.5 rounded-full text-[11.5px] font-bold whitespace-nowrap shrink-0 transition-colors ${
                      mode === m.id ? 'bg-lavender-tint text-lavender-dark' : 'bg-canvas-alt text-ink-muted hover:text-ink'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            {activeKeyCount === 0 && messages.length > 0 && (
              <div className="my-2.5 p-3 rounded-[14px] bg-peach-tint text-peach-dark text-[12px] font-bold flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 min-w-0">
                  <AlertTriangle size={15} className="shrink-0" />
                  <span className="truncate">No active API keys — add one to continue chatting.</span>
                </span>
                <button
                  onClick={() => navigate('/settings?tab=ai')}
                  className="clay-btn-primary px-3 py-1 text-[11px] font-bold shrink-0 whitespace-nowrap"
                >
                  Manage
                </button>
              </div>
            )}

            {/* Messages */}
            <div ref={scrollRef} className="flex-1 overflow-y-auto py-4 space-y-3 min-h-[280px]">
              {messages.length === 0 && !sending && (
                <div className="h-full flex flex-col items-center justify-center text-center px-6 py-8">
                  <img src="/assets/happy-cloud.jpg" alt="LIFE OS AI" className="w-20 h-20 rounded-[22px] mb-3 shadow-md object-cover" />
                  <h3 className="text-[17px] font-extrabold text-ink">Ask LIFE OS AI</h3>
                  <p className="text-[13px] text-ink-muted max-w-md mt-1 mb-4">
                    Connect your own Gemini, OpenRouter, Groq, or OpenAI API keys. Multiple keys rotate automatically when one hits a limit.
                  </p>
                  {activeKeyCount > 0 ? (
                    <div className="flex flex-wrap justify-center gap-2">
                      {MODES.slice(0, 4).map((m) => (
                        <button key={m.id} onClick={() => { setMode(m.id); void handleSend(m.prompt); }} className="clay-btn-secondary px-3.5 py-2 text-[12px] font-bold">
                          {m.prompt}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <button
                      onClick={() => navigate('/settings?tab=ai')}
                      className="clay-btn-primary px-5 py-2.5 text-[13px] font-bold inline-flex items-center gap-1.5"
                    >
                      <KeyRound size={14} /> Set Up API Keys
                    </button>
                  )}
                </div>
              )}

              {messages.map((m) => {
                const toolCalls = m.role === 'assistant' ? extractToolBlocks(m.content) : [];
                const falseClaim = m.role === 'assistant' && claimsTaskCreatedWithoutTool(m.content, toolCalls.length);
                return (
                  <div key={m.id} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                    <div
                      className={`max-w-[85%] rounded-[18px] px-4 py-3 text-[13.5px] ${
                        m.role === 'user' ? 'bg-[#6B52D6] text-white' : 'bg-canvas-alt/80 text-ink lifeos-prose'
                      }`}
                    >
                      {m.role === 'user' ? (
                        <div className="whitespace-pre-wrap font-medium">{m.content}</div>
                      ) : (
                        <>
                          <ReactMarkdown remarkPlugins={[remarkGfm]}>{m.content}</ReactMarkdown>
                          {falseClaim && (
                            <div className="mt-3 p-3 rounded-[12px] bg-butter-tint text-butter-dark text-[12px] font-bold flex items-start gap-2">
                              <AlertTriangle size={15} className="shrink-0 mt-0.5" />
                              <div>
                                Nothing was actually saved yet because the model did not return a task action. Try a stronger model (e.g., <code>gemini-2.5-flash</code> or <code>llama-3.3</code>) in Settings → AI Keys, or add tasks directly via <strong>+ Quick Add</strong>.
                              </div>
                            </div>
                          )}
                          {toolCalls.map((tc, tIdx) => {
                            const key = `${m.id}-${tIdx}`;
                            const batchCount = tc.tool === 'create_tasks' && Array.isArray(tc.args.tasks) ? tc.args.tasks.length : 0;
                            return (
                              <div key={key} className="mt-3 p-3 rounded-[12px] bg-white shadow-sm">
                                <div className="text-[11.5px] font-extrabold text-[#5B43C4] mb-1">
                                  Proposed Action: {tc.tool}{batchCount > 0 ? ` (${batchCount} tasks)` : ''}
                                </div>
                                <pre className="text-[11px] font-mono bg-canvas-alt p-2 rounded-[8px] mb-2 overflow-x-auto">{JSON.stringify(tc.args, null, 2)}</pre>
                                {resolvedTools[key] ? (
                                  <div className="flex flex-wrap items-center gap-2">
                                    <StatusPill color="mint">{resolvedTools[key]}</StatusPill>
                                    <button onClick={() => navigate('/tasks')} className="text-[11.5px] font-bold text-[#6B52D6] hover:underline">
                                      View in Tasks →
                                    </button>
                                  </div>
                                ) : (
                                  <div className="flex gap-2">
                                    <button onClick={() => handleToolAction(key, tc.tool, tc.args, true)} className="clay-btn-primary px-3 py-1 text-[11.5px] font-bold">
                                      {batchCount > 0 ? `Approve & Create ${batchCount} Tasks` : 'Approve & Run'}
                                    </button>
                                    <button onClick={() => handleToolAction(key, tc.tool, tc.args, false)} className="clay-btn-secondary px-3 py-1 text-[11.5px] font-bold">Decline</button>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                          <div className="mt-2 flex items-center justify-between text-[10.5px] text-ink-muted">
                            <span>{m.model || 'API Key AI'}</span>
                            <button
                              onClick={() => {
                                void navigator.clipboard.writeText(m.content);
                                setCopiedId(m.id);
                                window.setTimeout(() => setCopiedId(null), 1500);
                              }}
                              className="inline-flex items-center gap-1 hover:text-[#6B52D6]"
                            >
                              {copiedId === m.id ? <Check size={12} /> : <Copy size={12} />} {copiedId === m.id ? 'Copied' : 'Copy'}
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}

              {sending && (
                <div className="flex justify-start">
                  <div className="max-w-[85%] rounded-[18px] px-4 py-3 bg-canvas-alt/80 text-ink lifeos-prose text-[13.5px]">
                    Thinking…
                  </div>
                </div>
              )}
            </div>

            {/* Composer */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSend();
              }}
              className="flex items-end gap-2 pt-3 border-t border-[rgba(60,48,92,0.08)]"
            >
              <textarea
                rows={1}
                value={input}
                onChange={(e) => {
                  setInput(e.target.value);
                  e.currentTarget.style.height = 'auto';
                  e.currentTarget.style.height = `${Math.min(e.currentTarget.scrollHeight, 140)}px`;
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSend();
                  }
                }}
                placeholder="Ask LIFE OS AI..."
                className="clay-input flex-1 min-w-0 px-3.5 py-2.5 text-[13.5px] resize-none leading-snug max-h-36 overflow-y-auto"
                style={{ overflowY: input.includes('\n') ? 'auto' : 'hidden' }}
              />
              <button
                type="submit"
                disabled={sending || activeKeyCount === 0 || !input.trim()}
                className="clay-btn-primary h-[42px] px-4 sm:px-5 inline-flex items-center justify-center gap-1.5 text-[13px] font-bold shrink-0 whitespace-nowrap disabled:opacity-45"
              >
                <Send size={14} /> <span className="hidden sm:inline">{sending ? 'Sending...' : 'Send'}</span>
              </button>
            </form>
            <div className="hidden sm:block text-[10.5px] text-ink-muted mt-1.5 pl-1">
              Shift+Enter for new line
            </div>
          </div>
        </div>
      )}

      {tab === 'memory' && (
        <div className="clay-card p-5 space-y-4">
          <h2 className="text-[16px] font-extrabold text-ink">AI Memory</h2>
          <p className="text-[13px] text-ink-muted">Preferences you want LIFE OS AI to remember. Fully inspectable and deletable.</p>
          <form
            className="grid grid-cols-1 sm:grid-cols-3 gap-2.5"
            onSubmit={async (e) => {
              e.preventDefault();
              await api('upsert_ai_memory', { key: memKey, content: memContent, category: 'preference', enabled: true });
              setMemKey('');
              setMemContent('');
              toast('Memory added');
              await loadSideData();
            }}
          >
            <input required value={memKey} onChange={(e) => setMemKey(e.target.value)} placeholder="Key (e.g., Study Schedule)" className="clay-input px-3 py-2 text-[13px]" />
            <input required value={memContent} onChange={(e) => setMemContent(e.target.value)} placeholder="Value (e.g., Prefer deep work 8–11 AM)" className="clay-input px-3 py-2 text-[13px]" />
            <button type="submit" className="clay-btn-primary px-4 py-2 text-[13px] font-bold">Add Memory</button>
          </form>
          <div className="space-y-2">
            {memories.map((m) => (
              <div key={m.id} className="flex items-center justify-between p-3 rounded-[14px] bg-canvas-alt/65">
                <div>
                  <div className="text-[13px] font-extrabold text-ink">{m.key}</div>
                  <div className="text-[12.5px] text-ink-secondary">{m.content}</div>
                </div>
                <button onClick={async () => { await api('delete_ai_memory', { id: m.id }); await loadSideData(); }} className="text-ink-muted hover:text-[#A32D27]" aria-label="Delete memory"><Trash2 size={14} /></button>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'tools' && (
        <div className="clay-card p-5 space-y-3">
          <h2 className="text-[16px] font-extrabold text-ink">AI Tool Call Audit Log</h2>
          <p className="text-[12.5px] text-ink-muted">Every approved, declined, or rejected action is recorded on your device.</p>
          {toolHistory.length === 0 ? (
            <p className="text-[13px] text-ink-muted py-6 text-center">No AI tool invocations yet.</p>
          ) : (
            toolHistory.map((h) => (
              <div key={h.id} className="p-3 rounded-[14px] bg-canvas-alt/65 flex items-center justify-between gap-3">
                <div>
                  <div className="text-[13px] font-extrabold text-ink">{h.tool_name}</div>
                  <div className="text-[12px] text-ink-secondary">{h.result_summary}</div>
                  <div className="text-[10.5px] text-ink-muted">{formatDisplayDate(h.created_at)}</div>
                </div>
                <StatusPill color={h.approved ? 'mint' : 'peach'}>{h.approved ? 'Approved' : 'Blocked/Declined'}</StatusPill>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
