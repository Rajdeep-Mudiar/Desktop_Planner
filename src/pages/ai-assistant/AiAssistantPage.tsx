import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { listen } from '@tauri-apps/api/event';
import {
  Sparkles,
  Send,
  Plus,
  Trash2,
  RefreshCw,
  Database,
  Brain,
  History,
  ShieldCheck,
  Mic,
  Copy,
  Check,
  AlertTriangle,
  WifiOff,
  KeyRound,
} from 'lucide-react';
import { api, isTauri } from '@/services/api';
import { useAppStore } from '@/stores/appStore';
import type { OllamaStatus } from '@/types';
import { PageHeader, StatusPill } from '@/components/ui/Clay';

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
  sources?: Array<{ source_type: string; source_title: string; excerpt: string; score: number }>;
}

const MODES = [
  { id: 'assistant', label: 'Assistant', prompt: 'Summarize what matters most for me today.' },
  { id: 'planner', label: 'Daily Planner', prompt: 'Plan my day based on my open tasks, goals, and upcoming events.' },
  { id: 'goal_coach', label: 'Goal Coach', prompt: 'Analyze my current goals and suggest achievable milestones for this week.' },
  { id: 'finance', label: 'Finance Analyst', prompt: 'Summarize my exact spending this month and spot where I can save.' },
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
  const { settings, setSetting, toast } = useAppStore();
  const navigate = useNavigate();
  const [tab, setTab] = useState<'chat' | 'memory' | 'tools' | 'voice'>('chat');
  const [ollama, setOllama] = useState<OllamaStatus | null>(null);
  const [activeKeyCount, setActiveKeyCount] = useState(0);
  const [checking, setChecking] = useState(false);
  const providerMode = settings.ai_provider_mode || 'ollama';
  const [selectedModel, setSelectedModel] = useState(settings.ai_primary_model || 'qwen3:latest');
  const [mode, setMode] = useState('assistant');
  const [useRag, setUseRag] = useState(false);
  const [convs, setConvs] = useState<Conv[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [ragIndexing, setRagIndexing] = useState(false);
  const [ragMeta, setRagMeta] = useState<Array<{ model_name: string; dimensions: number; chunk_count: number; last_indexed_at: string }>>([]);
  const [memories, setMemories] = useState<Array<{ id: string; key: string; content: string; category: string; enabled: boolean }>>([]);
  const [memKey, setMemKey] = useState('');
  const [memContent, setMemContent] = useState('');
  const [toolHistory, setToolHistory] = useState<Array<{ id: string; tool_name: string; arguments_json: string; approved: boolean; result_summary: string; created_at: string }>>([]);
  const [resolvedTools, setResolvedTools] = useState<Record<string, string>>({});
  const scrollRef = useRef<HTMLDivElement>(null);

  const checkStatus = useCallback(async () => {
    if (!isTauri()) return;
    setChecking(true);
    try {
      const st = await api<OllamaStatus>('get_ollama_status');
      setOllama(st);
      const chatModels = st.models.filter((m) => !m.is_embedding);
      if (chatModels.length > 0 && !chatModels.some((m) => m.name === selectedModel)) {
        const preferred = chatModels.find((m) => m.name === settings.ai_primary_model) || chatModels[0];
        setSelectedModel(preferred.name);
      }
    } catch (err) {
      setOllama({ available: false, url: settings.ollama_url || 'http://127.0.0.1:11434', models: [], excluded_cloud_models: [], error: String(err) });
    } finally {
      setChecking(false);
    }
  }, [selectedModel, settings.ai_primary_model, settings.ollama_url]);

  const loadConvs = useCallback(async () => {
    if (!isTauri()) return;
    const list = await api<Conv[]>('list_ai_conversations').catch(() => []);
    setConvs(list);
  }, []);

  const loadSideData = useCallback(async () => {
    if (!isTauri()) return;
    const [rm, mem, th, keys] = await Promise.all([
      api<typeof ragMeta>('get_rag_status').catch(() => []),
      api<typeof memories>('list_ai_memory').catch(() => []),
      api<typeof toolHistory>('list_ai_tool_history').catch(() => []),
      api<Array<{ is_active: boolean }>>('list_api_keys').catch(() => []),
    ]);
    setRagMeta(rm);
    setMemories(mem);
    setToolHistory(th);
    setActiveKeyCount(keys.filter((k) => k.is_active).length);
  }, []);

  useEffect(() => {
    void checkStatus();
    void loadConvs();
    void loadSideData();
  }, [checkStatus, loadConvs, loadSideData]);

  useEffect(() => {
    if (!activeConvId || !isTauri()) {
      setMessages([]);
      return;
    }
    api<Array<{ id: string; role: 'user' | 'assistant' | 'system'; content: string; model?: string; sources_json?: string }>>('list_ai_messages', { conversationId: activeConvId })
      .then((list) =>
        setMessages(
          list.map((m) => {
            let sources;
            try { sources = m.sources_json ? JSON.parse(m.sources_json) : undefined; } catch { sources = undefined; }
            return { id: m.id, role: m.role, content: m.content, model: m.model, sources };
          }),
        ),
      )
      .catch(() => {});
  }, [activeConvId]);

  useEffect(() => {
    if (!isTauri()) return;
    let unlisten: (() => void) | undefined;
    listen<{ request_id: string; conversation_id: string; token: string; done: boolean; error?: string }>('ai-stream-chunk', (ev) => {
      if (ev.payload.token) setStreamingText((prev) => prev + ev.payload.token);
    }).then((fn) => { unlisten = fn; });
    return () => { if (unlisten) unlisten(); };
  }, []);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, streamingText]);

  const handleSend = async (customPrompt?: string) => {
    const text = (customPrompt ?? input).trim();
    if (!text || streaming) return;
    if (providerMode === 'ollama' && !ollama?.available) {
      toast('Ollama is offline. Start Ollama locally or switch to API Key Rotation.', 'error');
      return;
    }
    if (providerMode === 'cloud_rotation' && activeKeyCount === 0) {
      toast('No active API keys configured. Add keys in Settings → AI & RAG.', 'error');
      return;
    }

    setInput('');
    setStreaming(true);
    setStreamingText('');
    try {
      let convId = activeConvId;
      const modelLabel = providerMode === 'cloud_rotation' ? 'key-rotation' : selectedModel;
      if (!convId) {
        convId = await api<string>('create_ai_conversation', { title: text.slice(0, 40), model: modelLabel, systemRole: mode });
        setActiveConvId(convId);
      }
      const tmpId = `tmp-${Date.now()}`;
      setMessages((prev) => [...prev, { id: tmpId, role: 'user', content: text }]);
      try {
        const res = await api<{ id: string; content: string; model?: string; rotated_from?: string[]; sources: Msg['sources'] }>('send_ai_message', {
          conversationId: convId,
          model: modelLabel,
          userMessage: text,
          mode,
          useRag,
          requestId: `${Date.now()}`,
          temperature: 0.6,
          providerMode,
        });
        if (res.rotated_from && res.rotated_from.length > 0) {
          toast(`Rotated past ${res.rotated_from.length} key(s) automatically!`, 'info');
        }
        setMessages((prev) => [...prev, { id: res.id, role: 'assistant', content: res.content, model: res.model || modelLabel, sources: res.sources }]);
        setStreamingText('');
        await loadConvs();
        await loadSideData();
      } catch (innerErr) {
        // Remove optimistic user message so failed attempts don't duplicate in chat
        setMessages((prev) => prev.filter((m) => m.id !== tmpId));
        setInput(text);
        throw innerErr;
      }
    } catch (err) {
      toast(String(err), 'error');
    } finally {
      setStreaming(false);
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

  const chatModels = ollama?.models.filter((m) => !m.is_embedding) ?? [];

  return (
    <div className="space-y-4 max-w-[1440px] mx-auto">
      <PageHeader
        title="LIFE OS AI"
        subtitle={providerMode === 'cloud_rotation' ? 'Opt-in API Key Rotation mode (encrypted DPAPI keys)' : '100% local Ollama assistant · optional API Key Rotation in Settings'}
        actions={
          <>
            <div className="flex bg-canvas-alt p-1 rounded-full">
              <button
                onClick={() => void setSetting('ai_provider_mode', 'ollama')}
                className={`px-3 py-1 rounded-full text-[11.5px] font-extrabold ${providerMode === 'ollama' ? 'bg-white text-[#5B43C4] shadow-sm' : 'text-ink-muted'}`}
              >
                Local Ollama
              </button>
              <button
                onClick={() => void setSetting('ai_provider_mode', 'cloud_rotation')}
                className={`px-3 py-1 rounded-full text-[11.5px] font-extrabold inline-flex items-center gap-1 ${providerMode === 'cloud_rotation' ? 'bg-white text-[#5B43C4] shadow-sm' : 'text-ink-muted'}`}
              >
                <KeyRound size={12} /> API Keys ({activeKeyCount})
              </button>
            </div>
            {providerMode === 'ollama' ? (
              <StatusPill color={ollama?.available ? 'mint' : 'peach'}>
                {ollama?.available ? <ShieldCheck size={12} /> : <WifiOff size={12} />}
                {ollama?.available ? `Ollama Online (${chatModels.length} local)` : 'Ollama Offline'}
              </StatusPill>
            ) : (
              <StatusPill color={activeKeyCount > 0 ? 'mint' : 'peach'}>
                <KeyRound size={12} /> {activeKeyCount} active key{activeKeyCount === 1 ? '' : 's'}
              </StatusPill>
            )}
            <button onClick={() => { void checkStatus(); void loadSideData(); }} disabled={checking} className="clay-btn-secondary px-3 py-1.5 text-[12px] font-bold inline-flex items-center gap-1">
              <RefreshCw size={13} className={checking ? 'animate-spin' : ''} /> Refresh
            </button>
          </>
        }
      />

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'chat', label: 'Chat', icon: Sparkles },
          { id: 'memory', label: 'AI Memory', icon: Brain },
          { id: 'tools', label: 'Tool Audit Log', icon: History },
          { id: 'voice', label: 'Local Voice', icon: Mic },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id as never)}
            className={`px-4 py-1.5 rounded-full text-[12.5px] font-extrabold inline-flex items-center gap-1.5 ${tab === t.id ? 'clay-btn-primary' : 'clay-btn-secondary'}`}
          >
            <t.icon size={14} /> {t.label}
          </button>
        ))}
      </div>

      {tab === 'chat' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 min-h-[560px]">
          {/* Conversations Rail */}
          <div className="clay-card p-3.5 lg:col-span-3 flex flex-col gap-3 max-h-[620px]">
            <button onClick={() => { setActiveConvId(null); setMessages([]); }} className="clay-btn-primary w-full py-2 text-[13px] font-bold inline-flex items-center justify-center gap-1.5">
              <Plus size={15} /> New Chat
            </button>

            <div className="space-y-1.5 flex-1 overflow-y-auto">
              {convs.length === 0 ? (
                <p className="text-[12px] text-ink-muted text-center py-6">No saved chats yet.</p>
              ) : (
                convs.map((c) => (
                  <div key={c.id} className={`flex items-center gap-1 p-2.5 rounded-[12px] transition-colors ${activeConvId === c.id ? 'bg-lavender-tint' : 'bg-canvas-alt/55 hover:bg-lavender-tint/50'}`}>
                    <button onClick={() => setActiveConvId(c.id)} className="flex-1 text-left min-w-0">
                      <div className="text-[12.5px] font-extrabold text-ink truncate">{c.title}</div>
                      <div className="text-[10.5px] text-ink-muted truncate">{c.model}</div>
                    </button>
                    <button
                      onClick={async () => {
                        await api('delete_ai_conversation', { id: c.id });
                        if (activeConvId === c.id) { setActiveConvId(null); setMessages([]); }
                        await loadConvs();
                      }}
                      className="text-ink-muted hover:text-[#A32D27] p-1"
                      aria-label="Delete chat"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))
              )}
            </div>

            {/* RAG Indexer Card */}
            <div className="p-3 rounded-[14px] bg-sky-tint/70 space-y-2">
              <div className="flex items-center justify-between text-[12px] font-extrabold text-sky-dark">
                <span className="inline-flex items-center gap-1"><Database size={13} /> Local RAG Index</span>
                <span>{ragMeta[0]?.chunk_count ?? 0} chunks</span>
              </div>
              <button
                disabled={ragIndexing || !ollama?.available}
                onClick={async () => {
                  setRagIndexing(true);
                  try {
                    const res = await api<{ chunks: number; model: string }>('index_knowledge_rag');
                    toast(`Indexed ${res.chunks} chunks with ${res.model}`);
                    await loadSideData();
                  } catch (err) {
                    toast(String(err), 'error');
                  } finally {
                    setRagIndexing(false);
                  }
                }}
                className="clay-btn-secondary w-full py-1.5 text-[11.5px] font-bold"
              >
                {ragIndexing ? 'Indexing notes...' : 'Re-index Local Knowledge'}
              </button>
            </div>
          </div>

          {/* Chat Pane */}
          <div className="clay-card p-4 lg:col-span-9 flex flex-col max-h-[620px]">
            {/* Model & Role Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[rgba(60,48,92,0.08)]">
              <div className="flex flex-wrap items-center gap-1.5">
                {MODES.map((m) => (
                  <button
                    key={m.id}
                    onClick={() => {
                      setMode(m.id);
                      if (m.id === 'coder' && chatModels.some((x) => x.name.includes('coder'))) {
                        setSelectedModel(chatModels.find((x) => x.name.includes('coder'))!.name);
                      }
                    }}
                    className={`px-3 py-1 rounded-full text-[11.5px] font-bold ${mode === m.id ? 'bg-lavender-tint text-lavender-dark' : 'bg-canvas-alt text-ink-muted hover:text-ink'}`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <label className="inline-flex items-center gap-1.5 text-[11.5px] font-bold text-ink-secondary cursor-pointer">
                  <input type="checkbox" checked={useRag} onChange={(e) => setUseRag(e.target.checked)} className="accent-[#6B52D6]" />
                  Use RAG
                </label>
                {providerMode === 'ollama' ? (
                  <select value={selectedModel} onChange={(e) => setSelectedModel(e.target.value)} className="clay-input px-3 py-1.5 text-[12px] font-bold">
                    {chatModels.length === 0 ? <option value={selectedModel}>{selectedModel}</option> : chatModels.map((m) => (
                      <option key={m.name} value={m.name}>{m.name} ({m.role})</option>
                    ))}
                  </select>
                ) : (
                  <StatusPill color="lavender">
                    <KeyRound size={12} /> Rotation Queue ({activeKeyCount} active)
                  </StatusPill>
                )}
              </div>
            </div>

            {providerMode === 'ollama' && ollama && !ollama.available && (
              <div className="my-3 p-3 rounded-[14px] bg-peach-tint text-peach-dark text-[12.5px] font-bold flex items-center gap-2">
                <AlertTriangle size={16} className="shrink-0" />
                <span>{ollama.error || 'Ollama is unavailable on 127.0.0.1:11434.'} All other LIFE OS modules continue working normally offline.</span>
              </div>
            )}

            {/* Messages */}
            <div ref={scrollRef} className="flex-1 overflow-y-auto py-4 space-y-3 min-h-[280px]">
              {messages.length === 0 && !streaming && (
                <div className="h-full flex flex-col items-center justify-center text-center px-6 py-8">
                  <img src="/assets/happy-cloud.jpg" alt="LIFE OS AI" className="w-20 h-20 rounded-[22px] mb-3 shadow-md object-cover" />
                  <h3 className="text-[17px] font-extrabold text-ink">Ask your local LIFE OS AI</h3>
                  <p className="text-[13px] text-ink-muted max-w-md mt-1 mb-4">
                    Powered solely by your installed Ollama models on localhost. Cloud models{ollama?.excluded_cloud_models?.length ? ` (${ollama.excluded_cloud_models.join(', ')})` : ''} are automatically excluded.
                  </p>
                  <div className="flex flex-wrap justify-center gap-2">
                    {MODES.slice(0, 4).map((m) => (
                      <button key={m.id} onClick={() => { setMode(m.id); void handleSend(m.prompt); }} className="clay-btn-secondary px-3.5 py-2 text-[12px] font-bold">
                        {m.prompt}
                      </button>
                    ))}
                  </div>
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
                          {m.sources && m.sources.length > 0 && (
                            <div className="mt-2.5 pt-2 border-t border-[rgba(60,48,92,0.1)] flex flex-wrap gap-1.5">
                              {m.sources.map((s, idx) => (
                                <StatusPill key={idx} color="sky">{s.source_title} ({Math.round(s.score * 100)}%)</StatusPill>
                              ))}
                            </div>
                          )}
                          {falseClaim && (
                            <div className="mt-3 p-3 rounded-[12px] bg-butter-tint text-butter-dark text-[12px] font-bold flex items-start gap-2">
                              <AlertTriangle size={15} className="shrink-0 mt-0.5" />
                              <div>
                                Nothing was actually saved to your database because this model did not emit a structured <code>lifeos_tool</code> action. Switch to a stronger model (e.g., <code>openai/gpt-oss-20b</code>, <code>llama-3.3</code>, <code>qwen</code>, or <code>gemini-2.5-flash</code>) in Settings → AI &amp; RAG, or add tasks directly via <strong>+ Quick Add</strong>.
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
                            <span>{m.model || selectedModel}</span>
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

              {streaming && (
                <div className="flex justify-start">
                  <div className="max-w-[85%] rounded-[18px] px-4 py-3 bg-canvas-alt/80 text-ink lifeos-prose text-[13.5px]">
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>{streamingText || 'Thinking locally...'}</ReactMarkdown>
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
              className="flex items-end gap-2.5 pt-3 border-t border-[rgba(60,48,92,0.08)]"
            >
              <textarea
                rows={1}
                value={input}
                onChange={(e) => {
                  setInput(e.target.value);
                  e.currentTarget.style.height = 'auto';
                  e.currentTarget.style.height = `${Math.min(e.currentTarget.scrollHeight, 160)}px`;
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSend();
                  }
                }}
                placeholder={
                  providerMode === 'cloud_rotation'
                    ? `Ask via API Key Rotation (${activeKeyCount} active) · Shift+Enter for new line`
                    : `Ask ${selectedModel} (localhost) · Shift+Enter for new line`
                }
                className="clay-input flex-1 px-4 py-2.5 text-[14px] resize-none leading-relaxed max-h-40 overflow-y-auto"
              />
              <button type="submit" disabled={streaming || !input.trim()} className="clay-btn-primary px-5 py-2.5 inline-flex items-center gap-1.5 text-[13.5px] font-bold shrink-0">
                <Send size={15} /> {streaming ? 'Generating...' : 'Send'}
              </button>
            </form>
          </div>
        </div>
      )}

      {tab === 'memory' && (
        <div className="clay-card p-5 space-y-4">
          <h2 className="text-[16px] font-extrabold text-ink">Local AI Memory</h2>
          <p className="text-[13px] text-ink-muted">Explicit preferences you want your local assistant to remember. Fully inspectable and deletable.</p>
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
          <p className="text-[12.5px] text-ink-muted">Every approved, declined, or rejected tool invocation is recorded locally.</p>
          {toolHistory.length === 0 ? (
            <p className="text-[13px] text-ink-muted py-6 text-center">No AI tool invocations yet.</p>
          ) : (
            toolHistory.map((h) => (
              <div key={h.id} className="p-3 rounded-[14px] bg-canvas-alt/65 flex items-center justify-between gap-3">
                <div>
                  <div className="text-[13px] font-extrabold text-ink">{h.tool_name}</div>
                  <div className="text-[12px] text-ink-secondary">{h.result_summary}</div>
                  <div className="text-[10.5px] text-ink-muted">{h.created_at}</div>
                </div>
                <StatusPill color={h.approved ? 'mint' : 'peach'}>{h.approved ? 'Approved' : 'Blocked/Declined'}</StatusPill>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'voice' && (
        <div className="clay-card p-6 space-y-3 max-w-2xl">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-[16px] bg-lavender-tint text-lavender-dark flex items-center justify-center"><Mic size={22} /></div>
            <div>
              <h2 className="text-[17px] font-extrabold text-ink">Local Voice Assistant (Optional)</h2>
              <p className="text-[12.5px] text-ink-muted">whisper.cpp (STT) + Piper (TTS) + Ollama</p>
            </div>
          </div>
          <p className="text-[13.5px] text-ink-secondary leading-relaxed">
            LIFE OS never uses cloud speech recognition. To enable fully offline push-to-talk voice commands, install <code>whisper.cpp</code> and <code>piper</code> binaries locally on your machine and configure their paths in future releases. Until then, all AI chat, planning, RAG, and productivity modules work completely without voice models.
          </p>
          <StatusPill color="butter">Optional local setup required (whisper.cpp / Piper not detected)</StatusPill>
        </div>
      )}
    </div>
  );
}
