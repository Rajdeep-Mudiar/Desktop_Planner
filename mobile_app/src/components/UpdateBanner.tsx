import React, { useEffect, useState } from 'react';
import { DownloadCloud, Sparkles, X } from 'lucide-react';
import { api, isTauri } from '@/services/api';
import { useAppStore } from '@/stores/appStore';

export interface MobileUpdateInfo {
  current_version: string;
  latest_version: string;
  update_available: boolean;
  apk_url?: string | null;
  release_url?: string | null;
  release_notes?: string;
}

export function openExternalApkUrl(url: string) {
  const bridge = (window as unknown as { LifeOsAndroid?: { openExternal?: (u: string) => void } }).LifeOsAndroid;
  if (bridge?.openExternal) {
    bridge.openExternal(url);
  } else {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
}

export function UpdateBanner() {
  const { settings } = useAppStore();
  const [update, setUpdate] = useState<MobileUpdateInfo | null>(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (!isTauri()) return;
    if (settings.auto_check_updates === 'false') return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const res = await api<MobileUpdateInfo>('check_mobile_update');
        if (!cancelled && res.update_available && res.apk_url) {
          setUpdate(res);
          setDismissed(false);
        }
      } catch {
        // Offline or no mobile APK release published yet — stay silent
      }
    }, 3500);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [settings.auto_check_updates]);

  if (!update || !update.apk_url || dismissed) return null;

  return (
    <div
      className="fixed bottom-4 left-4 right-4 sm:left-5 sm:right-auto z-[55] sm:w-[340px] clay-card p-4"
      style={{
        borderRadius: 22,
        background: 'linear-gradient(155deg, #EFEAFD 0%, #FFFFFF 65%, #FCEBE3 100%)',
        boxShadow: '0 14px 32px -8px rgba(74, 58, 112, 0.28), inset 0 2px 2px #FFFFFF',
      }}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div
            className="w-9 h-9 rounded-[12px] bg-[#6B52D6] text-white flex items-center justify-center shrink-0"
            style={{ boxShadow: 'var(--shadow-clay-icon)' }}
          >
            <Sparkles size={17} />
          </div>
          <div>
            <div className="text-[13.5px] font-extrabold text-ink">
              Update Available · v{update.latest_version}
            </div>
            <div className="text-[11px] font-bold text-ink-muted">
              Your local data stays safe
            </div>
          </div>
        </div>
        <button
          onClick={() => setDismissed(true)}
          aria-label="Dismiss update notification"
          className="w-6 h-6 rounded-full flex items-center justify-center hover:bg-canvas-alt text-ink-muted"
        >
          <X size={14} />
        </button>
      </div>

      {update.release_notes && (
        <p className="text-[12px] text-ink-secondary mt-2.5 line-clamp-3 leading-relaxed">
          {update.release_notes}
        </p>
      )}

      <div className="mt-3 flex items-center justify-end gap-2">
        <button
          onClick={() => setDismissed(true)}
          className="clay-btn-secondary px-3.5 py-1.5 text-[12px] font-bold"
        >
          Later
        </button>
        <button
          onClick={() => {
            if (update.apk_url) openExternalApkUrl(update.apk_url);
          }}
          className="clay-btn-primary px-4 py-1.5 text-[12px] font-bold inline-flex items-center gap-1.5"
        >
          <DownloadCloud size={14} /> Update Now
        </button>
      </div>
    </div>
  );
}
