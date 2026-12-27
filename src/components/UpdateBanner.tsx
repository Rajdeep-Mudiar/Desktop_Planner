import React, { useEffect, useState } from 'react';
import { DownloadCloud, Sparkles, X, RefreshCw } from 'lucide-react';
import { check, type Update } from '@tauri-apps/plugin-updater';
import { relaunch } from '@tauri-apps/plugin-process';
import { isTauri } from '@/services/api';
import { useAppStore } from '@/stores/appStore';
import { PastelBar } from '@/components/ui/Clay';

export function UpdateBanner() {
  const { settings, toast } = useAppStore();
  const [update, setUpdate] = useState<Update | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusText, setStatusText] = useState('');

  useEffect(() => {
    if (!isTauri()) return;
    if (settings.auto_check_updates === 'false') return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const res = await check();
        if (!cancelled && res) {
          setUpdate(res);
          setDismissed(false);
        }
      } catch {
        // Offline or no published release yet — stay completely silent
      }
    }, 3500);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [settings.auto_check_updates]);

  if (!update || dismissed) return null;

  const installUpdate = async () => {
    setInstalling(true);
    setProgress(5);
    setStatusText('Downloading update...');
    let total = 0;
    let downloaded = 0;
    try {
      await update.downloadAndInstall((event) => {
        if (event.event === 'Started') {
          total = event.data.contentLength || 0;
        } else if (event.event === 'Progress') {
          downloaded += event.data.chunkLength;
          if (total > 0) {
            setProgress(Math.min(98, Math.round((downloaded / total) * 100)));
          }
        } else if (event.event === 'Finished') {
          setProgress(100);
          setStatusText('Installing & restarting LIFE OS...');
        }
      });
      await relaunch();
    } catch (err) {
      setInstalling(false);
      setStatusText('');
      toast(`Update failed: ${String(err)}`, 'error');
    }
  };

  return (
    <div
      className="fixed bottom-5 left-5 z-[55] w-[340px] max-w-[calc(100vw-2.5rem)] clay-card p-4"
      style={{
        borderRadius: 22,
        background: 'linear-gradient(155deg, #EFEAFD 0%, #FFFFFF 65%, #FCEBE3 100%)',
        boxShadow: '0 14px 32px -8px rgba(74, 58, 112, 0.28), inset 0 2px 2px #FFFFFF',
      }}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-[12px] bg-[#6B52D6] text-white flex items-center justify-center shrink-0" style={{ boxShadow: 'var(--shadow-clay-icon)' }}>
            <Sparkles size={17} />
          </div>
          <div>
            <div className="text-[13.5px] font-extrabold text-ink">Update Available · v{update.version}</div>
            <div className="text-[11px] font-bold text-ink-muted">Your local data stays safe</div>
          </div>
        </div>
        {!installing && (
          <button
            onClick={() => setDismissed(true)}
            aria-label="Dismiss update notification"
            className="w-6 h-6 rounded-full flex items-center justify-center hover:bg-canvas-alt text-ink-muted"
          >
            <X size={14} />
          </button>
        )}
      </div>

      {update.body && (
        <p className="text-[12px] text-ink-secondary mt-2.5 line-clamp-3 leading-relaxed">
          {update.body}
        </p>
      )}

      {installing ? (
        <div className="mt-3 space-y-1.5">
          <div className="flex items-center justify-between text-[11.5px] font-bold text-[#5B43C4]">
            <span className="inline-flex items-center gap-1"><RefreshCw size={12} className="animate-spin" /> {statusText}</span>
            <span>{progress}%</span>
          </div>
          <PastelBar value={progress} color="lavender" height={8} />
        </div>
      ) : (
        <div className="mt-3 flex items-center justify-end gap-2">
          <button onClick={() => setDismissed(true)} className="clay-btn-secondary px-3.5 py-1.5 text-[12px] font-bold">
            Later
          </button>
          <button onClick={installUpdate} className="clay-btn-primary px-4 py-1.5 text-[12px] font-bold inline-flex items-center gap-1.5">
            <DownloadCloud size={14} /> Update Now
          </button>
        </div>
      )}
    </div>
  );
}
