import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Laptop,
  Link2Off,
  RefreshCw,
  Smartphone,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { api, isTauri } from '@/services/api';
import { useAppStore } from '@/stores/appStore';
import { StatusPill } from '@/components/ui/Clay';
import { QrCodeSvg } from '@/components/QrCodeSvg';

export interface SyncStatus {
  paired: boolean;
  peer_url: string;
  peer_name: string;
  device_name: string;
  last_sync_at: string;
  auto_sync: boolean;
  server_enabled: boolean;
  server_running: boolean;
  port: number;
  local_ips: string[];
  pairing_code: string;
  last_error?: string | null;
}

function formatCode(code: string): string {
  if (!code || code.length !== 6) return code || '------';
  return `${code.slice(0, 3)} ${code.slice(3)}`;
}

function formatSyncTime(iso: string): string {
  if (!iso) return 'Not synced yet';
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    const diffSec = Math.round((Date.now() - d.getTime()) / 1000);
    if (diffSec < 15) return 'Just now';
    if (diffSec < 60) return `${diffSec}s ago`;
    if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
    return d.toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export function SyncPanel({ mode = 'desktop' }: { mode?: 'desktop' | 'mobile' }) {
  const { settings, setSetting, toast } = useAppStore();
  const [status, setStatus] = useState<SyncStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [pairing, setPairing] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Mobile pairing inputs
  const [peerUrl, setPeerUrl] = useState('');
  const [codeInput, setCodeInput] = useState('');

  const loadStatus = useCallback(async () => {
    if (!isTauri()) return;
    setLoading(true);
    try {
      const st = await api<SyncStatus>('get_sync_status');
      setStatus(st);
      if (st.peer_url && !peerUrl) setPeerUrl(st.peer_url);
    } catch {
      /* ignore */
    } finally {
      setLoading(false);
    }
  }, [peerUrl]);

  useEffect(() => {
    void loadStatus();
    const h = () => void loadStatus();
    window.addEventListener('lifeos-sync-updated', h);
    return () => window.removeEventListener('lifeos-sync-updated', h);
  }, [loadStatus]);

  const copyText = (key: string, value: string) => {
    void navigator.clipboard.writeText(value);
    setCopiedKey(key);
    toast('Copied!');
    window.setTimeout(() => setCopiedKey(null), 1500);
  };

  const handleToggleServer = async () => {
    try {
      if (status?.server_running) {
        await api('stop_sync_server');
        toast('Wi-Fi sync receiver paused', 'info');
      } else {
        await api('start_sync_server');
        toast('Wi-Fi sync receiver started!');
      }
      await loadStatus();
    } catch (err) {
      toast(String(err), 'error');
    }
  };

  const handleRotateCode = async () => {
    try {
      await api<string>('rotate_pairing_code');
      toast('Generated new pairing code');
      await loadStatus();
    } catch (err) {
      toast(String(err), 'error');
    }
  };

  const handleUnpair = async () => {
    try {
      await api('unpair_sync_device');
      toast('Device unpaired', 'info');
      setCodeInput('');
      await loadStatus();
    } catch (err) {
      toast(String(err), 'error');
    }
  };

  const handlePairAndSync = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!peerUrl.trim() || !codeInput.trim()) return;
    setPairing(true);
    try {
      const res = await api<{ peer_name: string; stats: { applied_rows: number; deleted_rows: number } }>(
        'pair_sync_device',
        {
          peerUrl: peerUrl.trim(),
          code: codeInput.trim(),
          deviceName: 'LIFE OS Mobile',
        },
      );
      toast(
        `Paired with ${res.peer_name}! Synced ${res.stats.applied_rows} update${res.stats.applied_rows === 1 ? '' : 's'}.`,
      );
      setCodeInput('');
      window.dispatchEvent(new CustomEvent('lifeos-sync-updated'));
      window.dispatchEvent(new CustomEvent('lifeos-data-changed'));
      await loadStatus();
    } catch (err) {
      toast(String(err), 'error');
    } finally {
      setPairing(false);
    }
  };

  const handleSyncNow = async () => {
    setSyncing(true);
    try {
      const st = await api<{ applied_rows: number; deleted_rows: number; peer_name: string }>('sync_now');
      toast(
        st.applied_rows > 0 || st.deleted_rows > 0
          ? `Synced with ${st.peer_name} (${st.applied_rows} updated, ${st.deleted_rows} removed)`
          : `Everything is already up to date with ${st.peer_name}!`,
      );
      window.dispatchEvent(new CustomEvent('lifeos-sync-updated'));
      window.dispatchEvent(new CustomEvent('lifeos-data-changed'));
      await loadStatus();
    } catch (err) {
      toast(String(err), 'error');
    } finally {
      setSyncing(false);
    }
  };

  const primaryAddr = status?.local_ips?.[0]
    ? `${status.local_ips[0]}:${status.port || 47821}`
    : '';

  return (
    <div className="space-y-4 max-w-3xl">
      {/* Header Banner */}
      <div
        className="clay-tinted p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3.5 sm:gap-4"
        style={{ background: 'linear-gradient(135deg, #EFEAFD 0%, #FFFDFB 60%, #E6F6EC 100%)' }}
      >
        <div className="flex items-start sm:items-center gap-3.5 min-w-0">
          <div
            className="w-11 h-11 sm:w-12 sm:h-12 rounded-[15px] sm:rounded-[16px] flex items-center justify-center shrink-0"
            style={{ background: 'linear-gradient(145deg, #EFEAFD, #DDD3FB)', color: '#4832A8', boxShadow: 'var(--shadow-clay-icon)' }}
          >
            {mode === 'desktop' ? <Laptop size={21} /> : <Smartphone size={21} />}
          </div>
          <div className="min-w-0">
            <h2 className="text-[16.5px] sm:text-[17px] font-extrabold text-ink leading-tight">Local Wi-Fi Sync</h2>
            <p className="text-[12.5px] text-ink-secondary font-semibold leading-snug mt-0.5">
              Keep tasks, events, goals, habits, notes, journal, health, finance &amp; XP synced directly between your PC and phone — no cloud needed.
            </p>
          </div>
        </div>
        <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0 pt-2 border-t border-[rgba(60,48,92,0.06)] sm:pt-0 sm:border-t-0">
          <StatusPill
            color={
              mode === 'desktop'
                ? status?.server_running
                  ? 'mint'
                  : 'peach'
                : status?.paired
                ? 'mint'
                : 'butter'
            }
          >
            {mode === 'desktop' ? (
              status?.server_running ? (
                <>
                  <Wifi size={12} /> Listening on Wi-Fi
                </>
              ) : (
                <>
                  <WifiOff size={12} /> Paused
                </>
              )
            ) : status?.paired ? (
              <>
                <Wifi size={12} /> Paired
              </>
            ) : (
              'Not Paired'
            )}
          </StatusPill>
          <button
            type="button"
            onClick={() => void loadStatus()}
            disabled={loading}
            className="clay-btn-secondary w-8 h-8 rounded-full flex items-center justify-center"
            aria-label="Refresh sync status"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {mode === 'desktop' ? (
        <>
          {/* Desktop Host Details */}
          <div className="clay-card p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-[15.5px] font-extrabold text-ink">Pair Your Phone</h3>
                <p className="text-[12.5px] text-ink-muted">
                  Make sure both devices are on the same Wi-Fi network, then enter the address and 6-digit code in your mobile app.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleToggleServer()}
                className={status?.server_running ? 'clay-btn-secondary px-4 py-2 text-[12.5px] font-bold' : 'clay-btn-primary px-4 py-2 text-[12.5px] font-bold'}
              >
                {status?.server_running ? 'Pause Receiver' : 'Start Receiver'}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="p-4 rounded-[18px] bg-canvas-alt/80 space-y-2">
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-ink-muted">
                  Desktop Wi-Fi Address
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[16px] font-extrabold text-ink break-all">
                    {primaryAddr || `Port ${status?.port || 47821}`}
                  </span>
                  {primaryAddr && (
                    <button
                      type="button"
                      onClick={() => copyText('addr', primaryAddr)}
                      className="clay-btn-secondary px-2.5 py-1.5 text-[11.5px] font-bold inline-flex items-center gap-1 shrink-0"
                    >
                      {copiedKey === 'addr' ? <Check size={13} /> : <Copy size={13} />} Copy
                    </button>
                  )}
                </div>
                {status?.local_ips && status.local_ips.length > 1 && (
                  <div className="text-[11px] text-ink-muted font-mono">
                    Also try: {status.local_ips.slice(1).map((ip) => `${ip}:${status.port}`).join(', ')}
                  </div>
                )}
              </div>

              <div className="p-4 rounded-[18px] bg-[#EFEAFD]/80 space-y-2">
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#4832A8]">
                  6-Digit Pairing Code
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[24px] font-extrabold tracking-[0.14em] text-[#4832A8]">
                    {formatCode(status?.pairing_code || '')}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleRotateCode()}
                    className="clay-btn-secondary px-2.5 py-1.5 text-[11.5px] font-bold inline-flex items-center gap-1 shrink-0"
                  >
                    <RefreshCw size={12} /> New Code
                  </button>
                </div>
                <div className="text-[11px] text-[#5B43C4] font-semibold">
                  Changes automatically after each successful pairing.
                </div>
              </div>
            </div>

            {primaryAddr && status?.pairing_code && (
              <div className="p-4 rounded-[18px] bg-white border border-[rgba(107,82,214,0.16)] flex flex-col sm:flex-row items-center gap-4">
                <div className="p-2 rounded-[16px] bg-white shadow-sm border border-gray-100 shrink-0">
                  <QrCodeSvg
                    value={`lifeos-sync://pair?url=${encodeURIComponent(primaryAddr)}&code=${encodeURIComponent(status.pairing_code)}`}
                    size={136}
                  />
                </div>
                <div className="space-y-1.5 text-center sm:text-left min-w-0">
                  <div className="text-[14px] font-extrabold text-ink">Scan or Copy Pair Link</div>
                  <p className="text-[12px] text-ink-secondary">
                    Skip typing manually — copy this one-tap pair link or scan the QR code from your phone camera / LIFE OS Mobile.
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      copyText(
                        'pairlink',
                        `lifeos-sync://pair?url=${encodeURIComponent(primaryAddr)}&code=${encodeURIComponent(status.pairing_code)}`,
                      )
                    }
                    className="clay-btn-secondary px-3.5 py-1.5 text-[12px] font-bold inline-flex items-center gap-1.5"
                  >
                    {copiedKey === 'pairlink' ? <Check size={13} /> : <Copy size={13} />} Copy Pair Link
                  </button>
                </div>
              </div>
            )}

            {status?.last_error && (
              <div className="p-3 rounded-[14px] bg-peach-tint text-peach-dark text-[12.5px] font-bold">
                {status.last_error}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[rgba(60,48,92,0.08)]">
              <div className="space-y-0.5">
                <div className="text-[13px] font-extrabold text-ink">
                  {status?.paired
                    ? `Connected to ${status.peer_name || 'Mobile Device'}`
                    : 'Waiting for a mobile device to pair'}
                </div>
                <div className="text-[12px] text-ink-muted font-semibold">
                  Last synced: {formatSyncTime(status?.last_sync_at || '')}
                </div>
              </div>
              {status?.paired && (
                <button
                  type="button"
                  onClick={() => void handleUnpair()}
                  className="clay-btn-secondary px-3.5 py-1.5 text-[12px] font-bold text-[#A32D27] inline-flex items-center gap-1.5"
                >
                  <Link2Off size={13} /> Unpair Device
                </button>
              )}
            </div>
          </div>

          <div className="clay-card p-5 space-y-2">
            <h3 className="text-[14px] font-extrabold text-ink">How it works</h3>
            <ol className="text-[12.5px] text-ink-secondary space-y-1 list-decimal pl-5 font-semibold">
              <li>Keep your PC and phone on the same Wi-Fi (or phone hotspot).</li>
              <li>On your phone, open <strong>Settings → Sync</strong> and enter the address and 6-digit code above.</li>
              <li>From then on, anything you add, edit, or delete on either device syncs automatically!</li>
            </ol>
          </div>
        </>
      ) : (
        /* Mobile Client Panel */
        <div className="clay-card p-5 sm:p-6 space-y-5">
          {!status?.paired ? (
            <form onSubmit={handlePairAndSync} className="space-y-4">
              <div>
                <h3 className="text-[15.5px] font-extrabold text-ink">Connect to Your Desktop</h3>
                <p className="text-[12.5px] text-ink-muted">
                  Open <strong>Settings → Sync</strong> on your Windows PC to see your address and 6-digit code.
                </p>
              </div>
              <div>
                <label className="block text-[12px] font-bold text-ink-secondary mb-1">
                  Desktop Wi-Fi Address (or paste Pair Link)
                </label>
                <input
                  required
                  value={peerUrl}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val.toLowerCase().includes('lifeos-sync://')) {
                      try {
                        const parsed = new URL(val.trim());
                        const u = parsed.searchParams.get('url');
                        const c = parsed.searchParams.get('code');
                        if (u) setPeerUrl(u);
                        if (c) setCodeInput(c);
                        toast('Pair link parsed! Tap Pair & Sync Now.');
                        return;
                      } catch {
                        /* fall back to raw text */
                      }
                    }
                    setPeerUrl(val);
                  }}
                  placeholder="e.g., 192.168.1.42:47821 or paste link"
                  className="clay-input w-full px-3.5 py-2.5 text-[14px] font-mono"
                />
                <p className="text-[11px] font-semibold text-ink-muted mt-1">
                  Use a colon (<code>:</code>) before <code>47821</code> — or just enter the IP (like <code>192.168.31.83</code>).
                </p>
              </div>
              <div>
                <label className="block text-[12px] font-bold text-ink-secondary mb-1">
                  6-Digit Pairing Code
                </label>
                <input
                  required
                  inputMode="numeric"
                  maxLength={7}
                  value={codeInput}
                  onChange={(e) => setCodeInput(e.target.value)}
                  placeholder="e.g., 482 910"
                  className="clay-input w-full px-3.5 py-2.5 text-[18px] font-mono font-bold tracking-[0.18em]"
                />
              </div>
              <button
                type="submit"
                disabled={pairing || !peerUrl.trim() || !codeInput.trim()}
                className="clay-btn-primary w-full py-2.5 text-[14px] font-bold inline-flex items-center justify-center gap-2 disabled:opacity-60"
              >
                <RefreshCw size={15} className={pairing ? 'animate-spin' : ''} />
                {pairing ? 'Pairing & Syncing…' : 'Pair & Sync Now'}
              </button>
            </form>
          ) : (
            <div className="space-y-4">
              <div className="p-4 rounded-[18px] bg-[#E6F6EC]/70 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-[14.5px] font-extrabold text-[#1F6B43]">
                    Paired with {status.peer_name || 'LIFE OS Desktop'}
                  </div>
                  <div className="text-[12px] font-mono text-[#1F6B43]/80">{status.peer_url}</div>
                  <div className="text-[12px] font-semibold text-ink-secondary mt-1">
                    Last synced: {formatSyncTime(status.last_sync_at)}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={syncing}
                  onClick={() => void handleSyncNow()}
                  className="clay-btn-primary px-5 py-2.5 text-[13px] font-bold inline-flex items-center gap-2 disabled:opacity-60"
                >
                  <RefreshCw size={14} className={syncing ? 'animate-spin' : ''} />
                  {syncing ? 'Syncing…' : 'Sync Now'}
                </button>
              </div>

              <label className="flex items-center justify-between p-3.5 rounded-[14px] bg-canvas-alt/65 cursor-pointer">
                <div>
                  <div className="text-[13.5px] font-bold text-ink">Auto-Sync on Wi-Fi</div>
                  <div className="text-[11.5px] text-ink-muted">
                    Quietly sync changes whenever your PC is reachable on the same network
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={settings.sync_auto_enabled !== 'false'}
                  onChange={(e) => void setSetting('sync_auto_enabled', String(e.target.checked))}
                  className="w-4 h-4 accent-[#6B52D6]"
                />
              </label>

              {status.last_error && (
                <div className="p-3 rounded-[14px] bg-peach-tint text-peach-dark text-[12px] font-bold">
                  {status.last_error}
                </div>
              )}

              <div className="flex justify-end pt-2 border-t border-[rgba(60,48,92,0.08)]">
                <button
                  type="button"
                  onClick={() => void handleUnpair()}
                  className="clay-btn-secondary px-3.5 py-1.5 text-[12px] font-bold text-[#A32D27] inline-flex items-center gap-1.5"
                >
                  <Link2Off size={13} /> Unpair Desktop
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
