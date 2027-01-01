import React, { useCallback, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import {
  ShieldCheck,
  Database,
  Archive,
  Palette,
  Settings as SettingsIcon,
  Sparkles,
  Lock,
  Download,
  RotateCcw,
  FolderOpen,
  KeyRound,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Zap,
  RefreshCw,
  DownloadCloud,
  Wifi,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  Copy,
  Eye,
  EyeOff,
} from 'lucide-react';
import { api, formatBytes, isTauri } from '@/services/api';
import { triggerMobileUpdateModal, type MobileUpdateInfo } from '@/components/UpdateBanner';
import { useAppStore } from '@/stores/appStore';
import { PageHeader, SegmentedControl, StatusPill, ToggleRow, formatDisplayDate } from '@/components/ui/Clay';
import { SyncPanel } from '@/components/SyncPanel';

interface ApiKeyRow {
  id: string;
  provider: string;
  label: string;
  key_preview: string;
  base_url: string;
  model_name: string;
  priority: number;
  is_active: boolean;
  status: string;
  last_error: string;
  usage_count: number;
  last_used_at?: string | null;
  cooldown_until?: string | null;
}

const PROVIDER_PRESETS = [
  { id: 'gemini', name: 'Google Gemini', base_url: 'https://generativelanguage.googleapis.com/v1beta', model_name: 'gemini-2.5-flash' },
  { id: 'openrouter', name: 'OpenRouter', base_url: 'https://openrouter.ai/api/v1', model_name: 'meta-llama/llama-3.3-70b-instruct:free' },
  { id: 'groq', name: 'Groq', base_url: 'https://api.groq.com/openai/v1', model_name: 'openai/gpt-oss-20b' },
  { id: 'openai', name: 'OpenAI', base_url: 'https://api.openai.com/v1', model_name: 'gpt-4o-mini' },
  { id: 'custom', name: 'Custom (OpenAI-compatible)', base_url: '', model_name: '' },
];

export default function SettingsPage({ initialTab = 'general' }: { initialTab?: 'general' | 'appearance' | 'sync' | 'data' | 'backups' | 'ai' | 'privacy' }) {
  const { settings, setSetting, loadSettings, toast } = useAppStore();
  const location = useLocation();
  const [tab, setTab] = useState(initialTab);

  useEffect(() => {
    const paramTab = new URLSearchParams(location.search).get('tab');
    if (paramTab && ['general', 'appearance', 'sync', 'data', 'backups', 'ai', 'privacy'].includes(paramTab)) {
      setTab(paramTab as typeof tab);
    }
  }, [location.search]);
  const [storage, setStorage] = useState<{ data_root: string; db_path: string; db_size_bytes: number; backup_count: number; attachments_size_bytes: number; dpapi_active: boolean; app_lock_enabled: boolean; version: string } | null>(null);
  const [privacy, setPrivacy] = useState<Record<string, unknown> | null>(null);
  const [backups, setBackups] = useState<Array<{ id: string; file_path: string; size_bytes: number; encrypted: boolean; checksum_sha256: string; notes: string; created_at: string }>>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [audit, setAudit] = useState<Array<{ id: string; actor: string; action: string; entity_type: string; created_at: string }>>([]);
  const [apiKeys, setApiKeys] = useState<ApiKeyRow[]>([]);
  const [testingKeyId, setTestingKeyId] = useState<string | null>(null);
  const [formModels, setFormModels] = useState<string[]>([]);
  const [loadingFormModels, setLoadingFormModels] = useState(false);
  const [rowModels, setRowModels] = useState<Record<string, string[]>>({});
  const [loadingRowModels, setLoadingRowModels] = useState<string | null>(null);
  const [editingModel, setEditingModel] = useState<Record<string, string>>({});
  const [keyForm, setKeyForm] = useState({
    provider: 'gemini',
    label: '',
    api_key: '',
    base_url: 'https://generativelanguage.googleapis.com/v1beta',
    model_name: 'gemini-2.5-flash',
  });
  const [newDataDir, setNewDataDir] = useState('');
  const [bakPass, setBakPass] = useState('');
  const [restorePass, setRestorePass] = useState('');
  const [curPin, setCurPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateMsg, setUpdateMsg] = useState('');
  const [foundUpdate, setFoundUpdate] = useState<MobileUpdateInfo | null>(null);
  const [showApiKey, setShowApiKey] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [copiedPath, setCopiedPath] = useState(false);
  const [savedFlag, setSavedFlag] = useState(false);

  const savePref = async (key: string, value: string) => {
    await setSetting(key, value);
    setSavedFlag(true);
    window.setTimeout(() => setSavedFlag(false), 1800);
  };

  useEffect(() => { setTab(initialTab); }, [initialTab]);

  const loadSystem = useCallback(async () => {
    if (!isTauri()) return;
    const [st, pr, bk, cnt, aud, keys] = await Promise.all([
      api<typeof storage>('get_storage_summary').catch(() => null),
      api<Record<string, unknown>>('get_privacy_report').catch(() => null),
      api<typeof backups>('list_backups').catch(() => []),
      api<Record<string, number>>('get_table_counts').catch(() => ({})),
      api<typeof audit>('list_audit_logs', { limit: 40 }).catch(() => []),
      api<ApiKeyRow[]>('list_api_keys').catch(() => []),
    ]);
    setStorage(st);
    setPrivacy(pr);
    setBackups(bk);
    setCounts(cnt);
    setAudit(aud);
    setApiKeys(keys);
    if (st) setNewDataDir(st.data_root);
  }, []);

  useEffect(() => { void loadSystem(); }, [loadSystem]);

  return (
    <div className="space-y-4 sm:space-y-5 max-w-[1440px] mx-auto">
      <PageHeader
        title={tab === 'data' ? 'Data Manager' : tab === 'backups' ? 'Backups & Restore' : 'Settings'}
        subtitle={
          tab === 'data'
            ? 'Local storage paths, table counts, JSON & CSV exports'
            : tab === 'backups'
              ? 'Encrypted snapshots, checksum verification & safe restore'
              : 'Preferences, pastel clay themes, Wi-Fi sync, AI keys & privacy lock'
        }
      />

      {tab !== 'data' && tab !== 'backups' && (
        <div className="flex flex-nowrap overflow-x-auto no-scrollbar items-center gap-2 pr-4 sm:pr-0 pb-0.5 sm:flex-wrap">
          {[
            { id: 'general', label: 'General', icon: SettingsIcon },
            { id: 'appearance', label: 'Appearance', icon: Palette },
            { id: 'sync', label: 'Sync', icon: Wifi },
            { id: 'ai', label: 'AI Keys', icon: Sparkles },
            { id: 'privacy', label: 'Privacy & Lock', icon: ShieldCheck },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id as never)}
              className={`px-4 py-1.5 rounded-full text-[12.5px] font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${tab === t.id ? 'clay-btn-primary' : 'clay-btn-secondary'}`}
            >
              <t.icon size={14} /> {t.label}
            </button>
          ))}
        </div>
      )}

      {tab === 'general' && (
        <div className="clay-card p-5 sm:p-6 space-y-4 max-w-2xl">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[17px] font-extrabold text-ink">General Preferences</h2>
            {savedFlag && (
              <StatusPill color="mint" className="text-[11px]">
                <Check size={12} /> Saved
              </StatusPill>
            )}
          </div>
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[12px] font-bold text-ink-secondary mb-1">Display Name</label>
                <input
                  value={settings.user_name || ''}
                  onChange={(e) => void savePref('user_name', e.target.value)}
                  className="clay-input w-full h-10 px-3.5 text-[14px]"
                />
              </div>
              <div>
                <label className="block text-[12px] font-bold text-ink-secondary mb-1">Daily Water Target (ml)</label>
                <input
                  type="number"
                  value={settings.daily_water_target_ml || '2500'}
                  onChange={(e) => void savePref('daily_water_target_ml', e.target.value)}
                  className="clay-input w-full h-10 px-3.5 text-[14px] tabular-nums"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[12px] font-bold text-ink-secondary mb-1">Initial Planning Year</label>
                <input
                  type="number"
                  value={settings.planning_year || '2027'}
                  onChange={(e) => void savePref('planning_year', e.target.value)}
                  className="clay-input w-full h-10 px-3.5 text-[14px] tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[12px] font-bold text-ink-secondary mb-1">Currency Symbol</label>
                <input
                  value={settings.currency_symbol || '₹'}
                  onChange={(e) => void savePref('currency_symbol', e.target.value)}
                  className="clay-input w-full h-10 px-3.5 text-[14px]"
                />
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => {
                setSavedFlag(true);
                toast('Preferences saved!');
                window.setTimeout(() => setSavedFlag(false), 1800);
              }}
              className="clay-btn-primary px-5 py-2 text-[12.5px] font-bold inline-flex items-center gap-1.5"
            >
              <Check size={14} /> Save Changes
            </button>
          </div>

          <div className="space-y-2.5">
            <ToggleRow
              title="Enable Gamification (XP & Badges)"
              description="Hide or show Achievements in the sidebar"
              checked={settings.gamification_enabled !== 'false'}
              onChange={(next) => void savePref('gamification_enabled', String(next))}
            />
            <ToggleRow
              title="Auto-Check for Updates on Launch"
              description="Checks GitHub Releases only — sends zero personal data"
              checked={settings.auto_check_updates !== 'false'}
              onChange={(next) => void savePref('auto_check_updates', String(next))}
            />
          </div>

          <div className="p-4 rounded-[14px] bg-lavender-tint/45 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[13.5px] font-extrabold text-ink">LIFE OS Mobile v{storage?.version || '1.5.2'}</div>
              <div className="text-[12px] text-ink-muted mt-0.5">{updateMsg || 'Checks GitHub Releases for newer signed APKs'}</div>
            </div>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
              {foundUpdate && (
                <button
                  type="button"
                  onClick={() => triggerMobileUpdateModal(foundUpdate)}
                  className="clay-btn-primary px-4 py-2 text-[12.5px] font-bold inline-flex items-center justify-center gap-1.5 w-full sm:w-auto"
                >
                  <DownloadCloud size={14} /> Update v{foundUpdate.latest_version}
                </button>
              )}
              <button
                type="button"
                disabled={checkingUpdate}
                onClick={async () => {
                  setCheckingUpdate(true);
                  setUpdateMsg('Checking GitHub Releases...');
                  setFoundUpdate(null);
                  try {
                    const res = await api<MobileUpdateInfo>('check_mobile_update');
                    if (res.update_available && res.apk_url) {
                      setUpdateMsg(`Update v${res.latest_version} is ready to install!`);
                      setFoundUpdate(res);
                      triggerMobileUpdateModal(res);
                    } else if (res.latest_version && res.latest_version !== res.current_version && !res.apk_url) {
                      setUpdateMsg(`v${res.latest_version} exists, but no APK asset is attached yet.`);
                    } else {
                      setUpdateMsg('You are on the latest version!');
                      toast('You are already up to date!');
                    }
                  } catch (err) {
                    const msg = String(err);
                    setUpdateMsg(msg.includes('fetch') || msg.includes('Network') || msg.includes('Could not') ? 'Offline or unable to reach GitHub.' : msg);
                  } finally {
                    setCheckingUpdate(false);
                  }
                }}
                className="clay-btn-secondary px-4 py-2 text-[12.5px] font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-60 w-full sm:w-auto"
              >
                <DownloadCloud size={14} /> {checkingUpdate ? 'Checking...' : 'Check for Updates'}
              </button>
            </div>
          </div>

          <div className="space-y-1">
            <label className="block text-[11.5px] font-bold text-ink-muted">Data Root</label>
            <div className="flex items-center gap-2 p-2.5 rounded-[12px] bg-canvas-alt/70 border border-gray-200/70">
              <span className="font-mono text-[11.5px] text-ink-secondary flex-1 min-w-0 break-all sm:truncate">
                {storage?.data_root || 'App Local Storage'}
              </span>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard.writeText(storage?.data_root || '');
                  setCopiedPath(true);
                  toast('Data path copied');
                  window.setTimeout(() => setCopiedPath(false), 1600);
                }}
                aria-label="Copy data path"
                className="w-8 h-8 rounded-lg bg-white border border-gray-200 flex items-center justify-center text-ink-secondary hover:text-[#6B52D6] shrink-0"
              >
                {copiedPath ? <Check size={14} className="text-[#1F6B43]" /> : <Copy size={14} />}
              </button>
            </div>
          </div>
        </div>
      )}

      {tab === 'appearance' && (
        <div className="clay-card p-5 sm:p-6 space-y-5 max-w-2xl">
          <h2 className="text-[17px] font-extrabold text-ink">Theme &amp; Appearance</h2>
          <div>
            <label className="block text-[12.5px] font-bold text-ink-secondary mb-2">Sidebar &amp; Primary Accent</label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                { id: 'lavender', label: 'Lavender (Ref)', swatch: '#BFAFDF' },
                { id: 'peach', label: 'Soft Peach', swatch: '#F2B5A7' },
                { id: 'mint', label: 'Sage Mint', swatch: '#A9D9BE' },
                { id: 'sky', label: 'Pastel Sky', swatch: '#AECDF4' },
              ].map((t) => {
                const selected = (settings.theme_accent || 'lavender') === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => void setSetting('theme_accent', t.id)}
                    className={`relative p-3 rounded-[16px] text-left transition-all border-2 ${
                      selected
                        ? 'border-[#6B52D6] bg-lavender-tint/40 shadow-sm'
                        : 'border-gray-200/80 bg-canvas-alt/55 hover:bg-canvas-alt'
                    }`}
                  >
                    {selected && (
                      <span className="absolute top-2 right-2 w-5 h-5 rounded-full bg-[#6B52D6] text-white flex items-center justify-center shadow-sm">
                        <Check size={11} strokeWidth={3} />
                      </span>
                    )}
                    <div className="w-full h-9 rounded-[10px] mb-2" style={{ background: t.swatch, boxShadow: 'var(--shadow-clay-icon)' }} />
                    <div className="text-[12px] font-extrabold text-ink truncate">{t.label}</div>
                  </button>
                );
              })}
            </div>
          </div>
          <div>
            <label className="block text-[12.5px] font-bold text-ink-secondary mb-2">Sidebar &amp; Profile Avatar</label>
            <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
              {[
                { id: 'boy', label: 'Boy Planner', img: '/assets/avatar-boy.png' },
                { id: 'girl', label: 'Girl Planner', img: '/assets/avatar-girl.png' },
                { id: 'initial', label: 'Letter Initial', img: '' },
              ].map((av) => {
                const selected = (settings.profile_avatar || 'boy') === av.id;
                return (
                  <button
                    key={av.id}
                    type="button"
                    onClick={() => void setSetting('profile_avatar', av.id)}
                    className={`relative p-2.5 sm:p-3 rounded-[16px] text-center transition-all flex flex-col items-center gap-2 border-2 ${
                      selected
                        ? 'border-[#6B52D6] bg-lavender-tint/40 shadow-sm'
                        : 'border-gray-200/80 bg-canvas-alt/55 hover:bg-canvas-alt'
                    }`}
                  >
                    {selected && (
                      <span className="absolute top-1.5 right-1.5 w-4 h-4 rounded-full bg-[#6B52D6] text-white flex items-center justify-center shadow-sm">
                        <Check size={10} strokeWidth={3} />
                      </span>
                    )}
                    {av.img ? (
                      <img src={av.img} alt={av.label} className="w-11 h-11 sm:w-12 sm:h-12 rounded-[14px] object-cover shadow-sm" />
                    ) : (
                      <div
                        className="w-11 h-11 sm:w-12 sm:h-12 rounded-[14px] flex items-center justify-center text-[18px] font-extrabold text-white"
                        style={{ background: 'linear-gradient(145deg, #8B73E8, #6B52D6)' }}
                      >
                        {(settings.user_name || 'F').charAt(0).toUpperCase()}
                      </div>
                    )}
                    <span className="text-[11px] sm:text-[12px] font-extrabold text-ink leading-tight">{av.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
          <div>
            <label className="block text-[12.5px] font-bold text-ink-secondary mb-2">Font Scale</label>
            <SegmentedControl
              value={(settings.font_scale || 'default') as 'compact' | 'default' | 'large'}
              onChange={(sc) => void setSetting('font_scale', sc)}
              options={[
                { id: 'compact', label: 'Compact' },
                { id: 'default', label: 'Default' },
                { id: 'large', label: 'Large' },
              ]}
            />
          </div>
          <ToggleRow
            title="Reduced Motion"
            description="Disable spring animations including Goal Mountain climber"
            checked={settings.reduced_motion === 'true'}
            onChange={(next) => void setSetting('reduced_motion', String(next))}
          />
        </div>
      )}

      {tab === 'sync' && <SyncPanel mode="mobile" />}

      {tab === 'data' && (
        <div className="space-y-4">
          <div className="clay-card p-6 space-y-4">
            <h2 className="text-[17px] font-extrabold text-ink inline-flex items-center gap-2"><FolderOpen size={18} className="text-[#6B52D6]" /> Local Storage Directory</h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-[13px]">
              <div className="p-3.5 rounded-[14px] bg-canvas-alt/65">
                <div className="text-ink-muted font-bold text-[11.5px]">Database Size</div>
                <div className="text-[18px] font-extrabold text-ink mt-0.5">{formatBytes(storage?.db_size_bytes ?? 0)}</div>
              </div>
              <div className="p-3.5 rounded-[14px] bg-canvas-alt/65">
                <div className="text-ink-muted font-bold text-[11.5px]">Attachments</div>
                <div className="text-[18px] font-extrabold text-ink mt-0.5">{formatBytes(storage?.attachments_size_bytes ?? 0)}</div>
              </div>
              <div className="p-3.5 rounded-[14px] bg-canvas-alt/65">
                <div className="text-ink-muted font-bold text-[11.5px]">Stored Backups</div>
                <div className="text-[18px] font-extrabold text-ink mt-0.5">{storage?.backup_count ?? 0}</div>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <input value={newDataDir} onChange={(e) => setNewDataDir(e.target.value)} className="clay-input flex-1 px-3.5 py-2 text-[13px] font-mono w-full sm:w-auto sm:min-w-[260px]" />
              <button
                onClick={async () => {
                  try {
                    const out = await api<string>('relocate_data_directory', { newPath: newDataDir });
                    toast(`Data directory relocated to ${out}`);
                    await loadSystem();
                  } catch (err) {
                    toast(String(err), 'error');
                  }
                }}
                className="clay-btn-primary px-4 py-2 text-[13px] font-bold"
              >
                Move Data Directory
              </button>
              <button
                onClick={async () => {
                  const p = await api<string>('export_all_json');
                  toast(`Exported full JSON to ${p}`);
                }}
                className="clay-btn-secondary px-4 py-2 text-[13px] font-bold inline-flex items-center gap-1.5"
              >
                <Download size={14} /> Export All JSON
              </button>
            </div>
          </div>

          <div className="clay-card p-6">
            <h3 className="text-[15.5px] font-extrabold text-ink mb-3">SQLite Record Counts</h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {Object.entries(counts).map(([k, v]) => (
                <div key={k} className="p-3 rounded-[12px] bg-canvas-alt/60 flex items-center justify-between text-[12.5px] font-bold">
                  <span className="text-ink-secondary capitalize">{k.replace(/_/g, ' ')}</span>
                  <span className="text-ink tabular-nums">{v}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'backups' && (
        <div className="space-y-4">
          <div className="clay-card p-6 space-y-3.5 max-w-2xl">
            <h2 className="text-[17px] font-extrabold text-ink">Create Backup</h2>
            <ToggleRow
              title="Scheduled Auto-Backups"
              description="Keep last 7 local snapshots automatically whenever enabled"
              checked={settings.auto_backup_enabled === 'true'}
              onChange={(next) => void setSetting('auto_backup_enabled', String(next))}
            />
            <p className="text-[13px] text-ink-muted">Provide a passphrase to create an Argon2id + AES-256-GCM encrypted <code>.lifeosbak</code> snapshot, or leave blank for a plain SQLite backup.</p>
            <div className="flex flex-wrap gap-2.5">
              <input type="password" value={bakPass} onChange={(e) => setBakPass(e.target.value)} placeholder="Backup passphrase (optional but recommended)" className="clay-input flex-1 px-3.5 py-2 text-[13.5px] w-full sm:w-auto sm:min-w-[240px]" />
              <button
                onClick={async () => {
                  try {
                    const res = await api<{ encrypted: boolean; size_bytes: number }>('create_db_backup', { passphrase: bakPass || null, notes: 'Manual backup' });
                    toast(`${res.encrypted ? 'Encrypted' : 'Standard'} backup created (${formatBytes(res.size_bytes)})`);
                    setBakPass('');
                    await loadSystem();
                  } catch (err) {
                    toast(String(err), 'error');
                  }
                }}
                className="clay-btn-primary px-5 py-2 text-[13px] font-bold"
              >
                Create Snapshot
              </button>
            </div>
          </div>

          <div className="clay-card p-6 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-[16px] font-extrabold text-ink">Available Backups</h3>
              <input type="password" value={restorePass} onChange={(e) => setRestorePass(e.target.value)} placeholder="Restore passphrase (if encrypted)" className="clay-input px-3 py-1.5 text-[12.5px] w-64" />
            </div>
            {backups.length === 0 ? (
              <p className="text-[13px] text-ink-muted py-4">No backups created yet.</p>
            ) : (
              backups.map((b) => (
                <div key={b.id} className="p-3.5 rounded-[14px] bg-canvas-alt/65 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-[13px] font-extrabold text-ink truncate font-mono">{b.file_path}</div>
                    <div className="text-[11.5px] text-ink-muted mt-0.5">
                      {b.created_at} · {formatBytes(b.size_bytes)} · SHA256: {b.checksum_sha256.slice(0, 12)}...
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusPill color={b.encrypted ? 'mint' : 'butter'}>{b.encrypted ? 'Encrypted' : 'Plain SQLite'}</StatusPill>
                    <button
                      onClick={async () => {
                        try {
                          await api('restore_db_backup', { filePath: b.file_path, passphrase: restorePass || null });
                          toast('Backup restored! Safety snapshot saved.');
                          await loadSystem();
                          window.dispatchEvent(new CustomEvent('lifeos-data-changed'));
                        } catch (err) {
                          toast(String(err), 'error');
                        }
                      }}
                      className="clay-btn-secondary px-3 py-1.5 text-[12px] font-bold inline-flex items-center gap-1"
                    >
                      <RotateCcw size={13} /> Restore
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {tab === 'ai' && (
        <div className="space-y-4">
          {/* API Key Manager & Rotation Queue */}
          <div className="clay-card p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-[17px] font-extrabold text-ink inline-flex items-center gap-2"><KeyRound size={18} className="text-[#6B52D6]" /> API Keys &amp; Automatic Rotation</h2>
                <p className="text-[12.5px] text-ink-muted">Keys are stored securely on your device. If a key hits a rate limit or runs out of quota, LIFE OS automatically rotates to the next active key below.</p>
              </div>
              {apiKeys.length > 0 && (
                <button
                  onClick={async () => {
                    await api('reset_api_key_status', { id: null });
                    toast('All key statuses reset to Ready');
                    await loadSystem();
                  }}
                  className="clay-btn-secondary px-3.5 py-1.5 text-[12px] font-bold inline-flex items-center gap-1.5"
                >
                  <RefreshCw size={13} /> Reset All Statuses
                </button>
              )}
            </div>

            {/* Add Key Form */}
            <form
              className="p-4 rounded-[18px] bg-canvas-alt/60 space-y-3"
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await api('add_api_key', {
                    input: {
                      provider: keyForm.provider,
                      label: keyForm.label,
                      api_key: keyForm.api_key,
                      base_url: keyForm.base_url,
                      model_name: keyForm.model_name,
                      is_active: true,
                    },
                  });
                  toast('API key encrypted & added to rotation queue!');
                  setKeyForm({ ...keyForm, label: '', api_key: '' });
                  await loadSystem();
                } catch (err) {
                  toast(String(err), 'error');
                }
              }}
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[12px] font-bold text-ink-secondary mb-1">Provider</label>
                  <select
                    value={keyForm.provider}
                    onChange={(e) => {
                      const p = PROVIDER_PRESETS.find((x) => x.id === e.target.value) || PROVIDER_PRESETS[0];
                      setKeyForm({ ...keyForm, provider: p.id, base_url: p.base_url, model_name: p.model_name });
                      if (p.id === 'custom') setAdvancedOpen(true);
                    }}
                    className="clay-input w-full h-10 px-3 text-[13px] font-bold"
                  >
                    {PROVIDER_PRESETS.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-[12px] font-bold text-ink-secondary mb-1">Key Label</label>
                  <input
                    value={keyForm.label}
                    onChange={(e) => setKeyForm({ ...keyForm, label: e.target.value })}
                    placeholder="e.g., Gemini Key #1"
                    className="clay-input w-full h-10 px-3 text-[13px]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[12px] font-bold text-ink-secondary mb-1">API Key</label>
                <div className="relative flex items-center">
                  <input
                    required
                    type={showApiKey ? 'text' : 'password'}
                    value={keyForm.api_key}
                    onChange={(e) => setKeyForm({ ...keyForm, api_key: e.target.value })}
                    placeholder="Paste secret API key..."
                    className={`clay-input w-full h-10 pl-3 pr-20 text-[13px] ${keyForm.api_key ? 'font-mono' : ''}`}
                  />
                  <div className="absolute right-1.5 flex items-center gap-1">
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          const txt = await navigator.clipboard.readText();
                          if (txt) setKeyForm((prev) => ({ ...prev, api_key: txt.trim() }));
                        } catch {
                          toast('Clipboard paste unavailable', 'info');
                        }
                      }}
                      title="Paste API key"
                      aria-label="Paste API key"
                      className="w-7 h-7 rounded-lg hover:bg-white flex items-center justify-center text-ink-muted hover:text-[#6B52D6]"
                    >
                      <ClipboardPaste size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowApiKey((v) => !v)}
                      title={showApiKey ? 'Hide key' : 'Show key'}
                      aria-label={showApiKey ? 'Hide key' : 'Show key'}
                      className="w-7 h-7 rounded-lg hover:bg-white flex items-center justify-center text-ink-muted hover:text-[#6B52D6]"
                    >
                      {showApiKey ? <EyeOff size={14} /> : <Eye size={14} />}
                    </button>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-[12px] font-bold text-ink-secondary mb-1">Model</label>
                <div className="flex gap-2">
                  <input
                    required
                    list="add-key-models"
                    value={keyForm.model_name}
                    onChange={(e) => setKeyForm({ ...keyForm, model_name: e.target.value })}
                    placeholder="Select or type model ID"
                    className={`clay-input flex-1 min-w-0 h-10 px-3 text-[13px] ${keyForm.model_name ? 'font-mono' : ''}`}
                  />
                  <datalist id="add-key-models">
                    {formModels.map((m) => <option key={m} value={m} />)}
                  </datalist>
                  <button
                    type="button"
                    disabled={loadingFormModels || !keyForm.api_key.trim()}
                    onClick={async () => {
                      setLoadingFormModels(true);
                      try {
                        const list = await api<string[]>('fetch_provider_models_raw', {
                          provider: keyForm.provider,
                          baseUrl: keyForm.base_url,
                          apiKey: keyForm.api_key,
                        });
                        setFormModels(list);
                        if (list.length > 0 && !list.includes(keyForm.model_name)) {
                          setKeyForm((prev) => ({ ...prev, model_name: list[0] }));
                        }
                        toast(`Loaded ${list.length} live models!`);
                      } catch (err) {
                        toast(String(err), 'error');
                      } finally {
                        setLoadingFormModels(false);
                      }
                    }}
                    className="bg-white border border-gray-200 shadow-sm rounded-[14px] px-3 h-10 text-[12px] font-bold text-ink inline-flex items-center gap-1.5 shrink-0 hover:bg-lavender-tint/40 disabled:opacity-50 whitespace-nowrap"
                  >
                    <RefreshCw size={13} className={loadingFormModels ? 'animate-spin' : ''} />
                    {loadingFormModels ? 'Loading...' : 'Fetch Models'}
                  </button>
                </div>
              </div>

              {/* Collapsible Advanced Options (Base URL) */}
              <div>
                <button
                  type="button"
                  onClick={() => setAdvancedOpen((v) => !v)}
                  className="inline-flex items-center gap-1 text-[12px] font-bold text-ink-secondary hover:text-[#6B52D6]"
                >
                  {advancedOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                  Advanced Options
                </button>
                {(advancedOpen || keyForm.provider === 'custom') && (
                  <div className="mt-2">
                    <label className="block text-[12px] font-bold text-ink-secondary mb-1">Base URL (Endpoint)</label>
                    <input
                      required
                      value={keyForm.base_url}
                      onChange={(e) => setKeyForm({ ...keyForm, base_url: e.target.value })}
                      placeholder="https://api.example.com/v1"
                      className="clay-input w-full h-10 px-3 text-[12.5px] font-mono"
                    />
                  </div>
                )}
              </div>

              <button type="submit" className="clay-btn-primary w-full sm:w-auto px-5 py-2.5 text-[13px] font-bold inline-flex items-center justify-center gap-1.5">
                <Plus size={15} /> Add Key to Rotation
              </button>
              {formModels.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <span className="text-[11.5px] font-bold text-ink-muted">Live models from key:</span>
                  <select
                    value={keyForm.model_name}
                    onChange={(e) => setKeyForm({ ...keyForm, model_name: e.target.value })}
                    className="clay-input px-3 py-1 text-[12px] font-mono max-w-md"
                  >
                    {formModels.map((m) => <option key={m} value={m}>{m}</option>)}
                  </select>
                </div>
              )}
            </form>

            {/* Rotation Queue List */}
            {apiKeys.length === 0 ? (
              <div className="rounded-[16px] border border-dashed border-[rgba(107,82,214,0.28)] bg-canvas-alt/40 px-4 py-8 text-center space-y-2">
                <div className="w-10 h-10 rounded-[12px] bg-lavender-tint text-lavender-dark flex items-center justify-center mx-auto">
                  <KeyRound size={18} />
                </div>
                <p className="text-[13px] font-bold text-ink">No external API keys added</p>
                <p className="text-[12px] text-ink-muted">Add one or more keys above to enable automatic failover rotation.</p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {apiKeys.map((k, idx) => {
                  const statusColor = !k.is_active
                    ? 'lavender'
                    : k.status === 'active' || k.status === 'ready'
                    ? 'mint'
                    : k.status === 'rate_limited'
                    ? 'butter'
                    : 'peach';
                  return (
                    <div key={k.id} className={`p-3.5 rounded-[16px] flex flex-wrap items-center justify-between gap-3 ${k.is_active ? 'bg-canvas-alt/70' : 'bg-canvas-alt/35 opacity-70'}`}>
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="w-7 h-7 rounded-full bg-white text-[12px] font-extrabold text-[#5B43C4] flex items-center justify-center shadow-sm shrink-0">
                          {idx + 1}
                        </span>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[13.5px] font-extrabold text-ink">{k.label}</span>
                            <StatusPill color="sky">{k.provider}</StatusPill>
                            <StatusPill color={statusColor}>{!k.is_active ? 'disabled' : k.status.replace('_', ' ')}</StatusPill>
                          </div>
                          <div className="text-[11.5px] text-ink-muted font-mono truncate mt-0.5">
                            {k.key_preview} · {k.model_name} · used {k.usage_count}×
                          </div>
                          {k.last_error && (
                            <div className="text-[11px] text-[#A32D27] truncate max-w-lg mt-0.5">{k.last_error}</div>
                          )}
                          <div className="flex flex-wrap items-center gap-1.5 mt-2">
                            {rowModels[k.id] && rowModels[k.id].length > 0 ? (
                              <select
                                value={editingModel[k.id] ?? k.model_name}
                                onChange={(e) => setEditingModel((prev) => ({ ...prev, [k.id]: e.target.value }))}
                                className="clay-input px-2.5 py-1 text-[11.5px] font-mono max-w-xs"
                              >
                                {rowModels[k.id].map((m) => <option key={m} value={m}>{m}</option>)}
                              </select>
                            ) : (
                              <input
                                value={editingModel[k.id] ?? k.model_name}
                                onChange={(e) => setEditingModel((prev) => ({ ...prev, [k.id]: e.target.value }))}
                                className="clay-input px-2.5 py-1 text-[11.5px] font-mono w-56"
                                placeholder="Model ID"
                              />
                            )}
                            <button
                              type="button"
                              disabled={loadingRowModels === k.id}
                              onClick={async () => {
                                setLoadingRowModels(k.id);
                                try {
                                  const list = await api<string[]>('fetch_api_key_models', { id: k.id });
                                  setRowModels((p) => ({ ...p, [k.id]: list }));
                                  if (list.length > 0 && !list.includes(editingModel[k.id] ?? k.model_name)) {
                                    setEditingModel((p) => ({ ...p, [k.id]: list[0] }));
                                  }
                                  toast(`Found ${list.length} models on ${k.label}!`);
                                } catch (err) {
                                  toast(String(err), 'error');
                                } finally {
                                  setLoadingRowModels(null);
                                }
                              }}
                              className="clay-btn-secondary px-2.5 py-1 text-[11px] font-bold"
                            >
                              {loadingRowModels === k.id ? 'Fetching...' : 'Fetch Models'}
                            </button>
                            {(editingModel[k.id] !== undefined && editingModel[k.id] !== k.model_name) && (
                              <button
                                type="button"
                                onClick={async () => {
                                  await api('update_api_key', { id: k.id, modelName: editingModel[k.id] });
                                  await api('reset_api_key_status', { id: k.id });
                                  toast(`Updated model to ${editingModel[k.id]} & reset status`);
                                  await loadSystem();
                                }}
                                className="clay-btn-primary px-2.5 py-1 text-[11px] font-bold"
                              >
                                Save Model
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          onClick={async () => {
                            if (idx === 0) return;
                            const ids = apiKeys.map((x) => x.id);
                            [ids[idx - 1], ids[idx]] = [ids[idx], ids[idx - 1]];
                            await api('reorder_api_keys', { orderedIds: ids });
                            await loadSystem();
                          }}
                          disabled={idx === 0}
                          className="w-7 h-7 rounded-full bg-white flex items-center justify-center disabled:opacity-35"
                          title="Move up in rotation order"
                        >
                          <ArrowUp size={13} />
                        </button>
                        <button
                          onClick={async () => {
                            if (idx === apiKeys.length - 1) return;
                            const ids = apiKeys.map((x) => x.id);
                            [ids[idx + 1], ids[idx]] = [ids[idx], ids[idx + 1]];
                            await api('reorder_api_keys', { orderedIds: ids });
                            await loadSystem();
                          }}
                          disabled={idx === apiKeys.length - 1}
                          className="w-7 h-7 rounded-full bg-white flex items-center justify-center disabled:opacity-35"
                          title="Move down in rotation order"
                        >
                          <ArrowDown size={13} />
                        </button>
                        <button
                          disabled={testingKeyId === k.id}
                          onClick={async () => {
                            setTestingKeyId(k.id);
                            try {
                              const res = await api<{ ok: boolean; reply?: string; error?: string }>('test_api_key', { id: k.id });
                              toast(res.ok ? `${k.label} works! (${res.reply})` : `${k.label} failed: ${res.error}`, res.ok ? 'success' : 'error');
                              await loadSystem();
                            } catch (err) {
                              toast(String(err), 'error');
                            } finally {
                              setTestingKeyId(null);
                            }
                          }}
                          className="clay-btn-secondary px-2.5 py-1 text-[11.5px] font-bold inline-flex items-center gap-1"
                        >
                          <Zap size={12} /> {testingKeyId === k.id ? 'Testing...' : 'Test'}
                        </button>
                        <button
                          onClick={async () => {
                            await api('update_api_key', { id: k.id, isActive: !k.is_active });
                            await loadSystem();
                          }}
                          className="clay-btn-secondary px-2.5 py-1 text-[11.5px] font-bold"
                        >
                          {k.is_active ? 'Pause' : 'Enable'}
                        </button>
                        <button
                          onClick={async () => {
                            await api('delete_api_key', { id: k.id });
                            toast('API key removed');
                            await loadSystem();
                          }}
                          className="w-7 h-7 rounded-full hover:bg-[#FDE6E4] flex items-center justify-center text-[#A32D27]"
                          title="Delete key"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* AI Data Permissions */}
          <div className="clay-card p-5 sm:p-6 space-y-3 max-w-3xl">
            <h2 className="text-[17px] font-extrabold text-ink">AI Data Permissions</h2>
            <p className="text-[12.5px] text-ink-muted">Choose what LIFE OS AI is allowed to include as helpful context when you chat.</p>
            <div className="space-y-2">
              {[
                { key: 'ai_access_notes', label: 'Allow AI to reference non-excluded Notes' },
                { key: 'ai_access_finance', label: 'Allow AI Finance Analyst summaries' },
                { key: 'ai_access_journal', label: 'Allow AI to read journal entries marked AI-Allowed' },
                { key: 'ai_memory_enabled', label: 'Enable saved AI memory preferences' },
              ].map((opt) => (
                <ToggleRow
                  key={opt.key}
                  title={opt.label}
                  checked={settings[opt.key] === 'true'}
                  onChange={(next) => void setSetting(opt.key, String(next))}
                />
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'privacy' && (
        <div className="space-y-4">
          <div className="clay-card p-6 space-y-3">
            <h2 className="text-[17px] font-extrabold text-ink inline-flex items-center gap-2"><ShieldCheck size={18} className="text-[#1F6B43]" /> Privacy & Security Status</h2>
            <div className="flex flex-wrap gap-2">
              <StatusPill color="mint">Zero Telemetry</StatusPill>
              <StatusPill color="mint">No Cloud Sync</StatusPill>
              <StatusPill color="mint">Loopback-Only AI</StatusPill>
              <StatusPill color={storage?.dpapi_active ? 'mint' : 'butter'}>
                {storage?.dpapi_active ? 'Windows DPAPI Active' : 'Dev Key Protection'}
              </StatusPill>
              <StatusPill color={settings.journal_encrypt_at_rest !== 'false' ? 'mint' : 'peach'}>
                AES-256-GCM Journal Encryption
              </StatusPill>
            </div>
            <p className="text-[12.5px] text-ink-secondary leading-relaxed">{String(privacy?.note || '')}</p>
          </div>

          <div className="clay-card p-6 space-y-3 max-w-xl">
            <h3 className="text-[15.5px] font-extrabold text-ink inline-flex items-center gap-2"><Lock size={16} className="text-[#6B52D6]" /> App Lock Passphrase</h3>
            <p className="text-[12.5px] text-ink-muted">Hashed locally with Argon2id. Leave New Passphrase blank to disable app lock.</p>
            {storage?.app_lock_enabled && (
              <input type="password" value={curPin} onChange={(e) => setCurPin(e.target.value)} placeholder="Current passphrase" className="clay-input w-full px-3.5 py-2 text-[13.5px]" />
            )}
            <input type="password" value={newPin} onChange={(e) => setNewPin(e.target.value)} placeholder="New passphrase (min 4 chars)" className="clay-input w-full px-3.5 py-2 text-[13.5px]" />
            <button
              onClick={async () => {
                try {
                  await api('set_app_lock_passphrase', { currentPassphrase: curPin || null, newPassphrase: newPin });
                  setCurPin('');
                  setNewPin('');
                  toast(newPin.trim() ? 'App lock updated!' : 'App lock disabled');
                  await loadSettings();
                  await loadSystem();
                } catch (err) {
                  toast(String(err), 'error');
                }
              }}
              className="clay-btn-primary px-5 py-2 text-[13px] font-bold"
            >
              Save Passphrase
            </button>
          </div>

          <div className="clay-card p-5 space-y-2">
            <h3 className="text-[15.5px] font-extrabold text-ink">Local Audit Log</h3>
            <div className="space-y-1.5 max-h-60 overflow-y-auto">
              {audit.map((a) => (
                <div key={a.id} className="flex items-center justify-between text-[12px] p-2 rounded-[10px] bg-canvas-alt/55">
                  <span className="font-bold text-ink">{a.action} <span className="text-ink-muted font-normal">({a.actor} · {a.entity_type})</span></span>
                  <span className="text-ink-muted text-[11px] whitespace-nowrap shrink-0">{formatDisplayDate(a.created_at)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
