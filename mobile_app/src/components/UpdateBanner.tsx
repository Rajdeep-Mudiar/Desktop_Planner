import React, { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  AlertTriangle,
  DownloadCloud,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { api, formatBytes, isTauri } from '@/services/api';
import { useAppStore } from '@/stores/appStore';

export interface MobileUpdateInfo {
  current_version: string;
  latest_version: string;
  update_available: boolean;
  apk_url?: string | null;
  release_url?: string | null;
  release_notes?: string;
}

interface AndroidBridge {
  openExternal?: (url: string) => void;
  canNativeInstall?: () => boolean;
  downloadAndInstallApk?: (url: string) => void;
  cancelApkDownload?: () => void;
  installDownloadedApk?: () => void;
}

interface UpdateProgressEvent {
  state: 'downloading' | 'ready' | 'installing' | 'permission_required' | 'cancelled' | 'error';
  progress?: number;
  downloaded?: number;
  total?: number;
  message?: string;
}

const SKIP_WARNING_KEY = 'lifeos_skip_apk_warning';
export const OPEN_UPDATE_MODAL_EVENT = 'lifeos-open-update-modal';

function getAndroidBridge(): AndroidBridge | undefined {
  return (window as unknown as { LifeOsAndroid?: AndroidBridge }).LifeOsAndroid;
}

export function openExternalApkUrl(url: string) {
  const bridge = getAndroidBridge();
  if (bridge?.openExternal) {
    bridge.openExternal(url);
  } else {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
}

export function triggerMobileUpdateModal(info: MobileUpdateInfo) {
  window.dispatchEvent(new CustomEvent(OPEN_UPDATE_MODAL_EVENT, { detail: info }));
}

function readSkipWarning(): boolean {
  try {
    return window.localStorage.getItem(SKIP_WARNING_KEY) === 'true';
  } catch {
    return false;
  }
}

function saveSkipWarning(skip: boolean) {
  try {
    window.localStorage.setItem(SKIP_WARNING_KEY, String(skip));
  } catch {
    /* ignore storage errors */
  }
}

function WavyProgressBar({ progress }: { progress: number }) {
  const clamped = progress >= 0 ? Math.max(0, Math.min(100, progress)) : 40;
  return (
    <div className="relative h-5 w-full overflow-hidden rounded-full flex items-center" aria-label={`Downloading ${clamped}%`}>
      {/* Inactive straight track */}
      <div className="absolute inset-x-0 h-[3px] rounded-full bg-[#E6DDFB]" />
      {/* Active wavy stroke clipped smoothly to progress width */}
      <div
        className="relative h-full overflow-hidden transition-all duration-150 ease-out"
        style={{ width: `${clamped}%` }}
      >
        <svg
          className="update-wave-path h-full"
          style={{ width: 'calc(100% + 64px)', minWidth: 360 }}
          viewBox="0 0 360 20"
          preserveAspectRatio="none"
          fill="none"
        >
          <path
            d="M0 10 Q8 3, 16 10 T32 10 T48 10 T64 10 T80 10 T96 10 T112 10 T128 10 T144 10 T160 10 T176 10 T192 10 T208 10 T224 10 T240 10 T256 10 T272 10 T288 10 T304 10 T320 10 T336 10 T352 10 T368 10 T384 10 T400 10"
            stroke="#6B52D6"
            strokeWidth="3.5"
            strokeLinecap="round"
          />
        </svg>
      </div>
      {/* End dot indicator */}
      <span
        className="absolute right-0 w-2 h-2 rounded-full bg-[#9D8AE5]"
        aria-hidden="true"
      />
    </div>
  );
}

export function UpdateBanner() {
  const { settings, toast } = useAppStore();
  const prefersReducedMotion = useReducedMotion();
  const [update, setUpdate] = useState<MobileUpdateInfo | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [warningOpen, setWarningOpen] = useState(false);
  const [dontShowAgain, setDontShowAgain] = useState(false);

  const [phase, setPhase] = useState<'idle' | 'downloading' | 'installing' | 'permission_required' | 'error'>('idle');
  const [progress, setProgress] = useState(0);
  const [downloadedBytes, setDownloadedBytes] = useState(0);
  const [totalBytes, setTotalBytes] = useState(-1);
  const [statusMessage, setStatusMessage] = useState('');

  // Wire global native Android download progress callback
  useEffect(() => {
    const win = window as unknown as {
      __lifeOsUpdateCallback?: (payload: UpdateProgressEvent) => void;
    };
    win.__lifeOsUpdateCallback = (payload) => {
      if (!payload) return;
      if (payload.state === 'downloading') {
        setPhase('downloading');
        setProgress(typeof payload.progress === 'number' ? payload.progress : -1);
        setDownloadedBytes(payload.downloaded ?? 0);
        setTotalBytes(payload.total ?? -1);
        setStatusMessage('');
      } else if (payload.state === 'ready' || payload.state === 'installing') {
        setPhase('installing');
        setProgress(100);
        setStatusMessage('Opening Android installer…');
      } else if (payload.state === 'permission_required') {
        setPhase('permission_required');
        setStatusMessage(
          payload.message || "Allow 'Install unknown apps' for LIFE OS, then tap Install Now.",
        );
      } else if (payload.state === 'cancelled') {
        setPhase('idle');
        setProgress(0);
        setDownloadedBytes(0);
        setStatusMessage('');
      } else if (payload.state === 'error') {
        setPhase('error');
        setStatusMessage(payload.message || 'Download failed. Please try again.');
      }
    };
    return () => {
      delete win.__lifeOsUpdateCallback;
    };
  }, []);

  // Listen for manual "Check for Updates" triggers from Settings
  useEffect(() => {
    const onOpen = (ev: Event) => {
      const info = (ev as CustomEvent<MobileUpdateInfo>).detail;
      if (!info?.apk_url) return;
      setUpdate(info);
      setPhase('idle');
      setProgress(0);
      setStatusMessage('');
      setModalOpen(true);
    };
    window.addEventListener(OPEN_UPDATE_MODAL_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_UPDATE_MODAL_EVENT, onOpen);
  }, []);

  // Silent startup check
  useEffect(() => {
    if (!isTauri()) return;
    if (settings.auto_check_updates === 'false') return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const res = await api<MobileUpdateInfo>('check_mobile_update');
        if (!cancelled && res.update_available && res.apk_url) {
          setUpdate(res);
          setModalOpen(true);
        }
      } catch {
        // Offline or no newer APK yet — stay silent
      }
    }, 3200);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [settings.auto_check_updates]);

  const startDownload = useCallback(() => {
    if (!update?.apk_url) return;
    const bridge = getAndroidBridge();
    if (bridge?.downloadAndInstallApk) {
      setPhase('downloading');
      setProgress(0);
      setDownloadedBytes(0);
      setTotalBytes(-1);
      setStatusMessage('');
      bridge.downloadAndInstallApk(update.apk_url);
    } else {
      // Fallback for non-Android web preview
      openExternalApkUrl(update.apk_url);
      toast('Opening APK download in browser…', 'info');
    }
  }, [toast, update?.apk_url]);

  const handleDownloadClick = () => {
    if (readSkipWarning()) {
      startDownload();
    } else {
      setDontShowAgain(false);
      setWarningOpen(true);
    }
  };

  const handleConfirmWarning = () => {
    if (dontShowAgain) saveSkipWarning(true);
    setWarningOpen(false);
    startDownload();
  };

  const handleCancel = () => {
    if (phase === 'downloading') {
      getAndroidBridge()?.cancelApkDownload?.();
      setPhase('idle');
      setProgress(0);
      return;
    }
    setWarningOpen(false);
    setModalOpen(false);
  };

  if (!update || !update.apk_url) return null;

  return (
    <AnimatePresence>
      {modalOpen && (
        <motion.div
          key="update-backdrop"
          initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center p-0 sm:p-4"
          style={{ backgroundColor: 'rgba(35, 29, 54, 0.42)', backdropFilter: 'blur(4px)' }}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && phase !== 'downloading') {
              setModalOpen(false);
            }
          }}
        >
          {/* Main Update Sheet / Modal */}
          <motion.div
            key="update-sheet"
            initial={prefersReducedMotion ? false : { y: 44, opacity: 0, scale: 0.98 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { y: 44, opacity: 0, scale: 0.98 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            role="dialog"
            aria-modal="true"
            aria-label="Update available"
            className="w-full sm:max-w-[440px] max-h-[88vh] flex flex-col bg-white rounded-t-[28px] sm:rounded-[28px] p-6 pb-7"
            style={{
              background: 'linear-gradient(180deg, #FFFFFF 0%, #FBF7F3 100%)',
              boxShadow: '0 -10px 40px rgba(74, 58, 112, 0.24), inset 0 2px 2px #FFFFFF',
            }}
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-3 mb-4">
              <div className="flex items-center gap-3">
                <div
                  className="w-11 h-11 rounded-[15px] flex items-center justify-center shrink-0"
                  style={{
                    background: 'linear-gradient(145deg, #EFEAFD, #DDD3FB)',
                    color: '#4832A8',
                    boxShadow: 'var(--shadow-clay-icon)',
                  }}
                >
                  <Sparkles size={20} strokeWidth={2.3} />
                </div>
                <div>
                  <h2 className="text-[22px] font-extrabold text-ink leading-tight">
                    Update available!
                  </h2>
                  <div className="text-[13px] font-extrabold text-[#5B43C4] mt-0.5 tabular-nums">
                    Latest version : v{update.latest_version}
                  </div>
                  <div className="text-[12.5px] font-semibold text-ink-muted tabular-nums">
                    Current version : {update.current_version}
                  </div>
                </div>
              </div>
              {phase !== 'downloading' && (
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  aria-label="Close update dialog"
                  className="w-8 h-8 rounded-full flex items-center justify-center bg-canvas-alt text-ink-secondary hover:bg-lavender-tint"
                >
                  <X size={16} />
                </button>
              )}
            </div>

            {/* Release Notes */}
            <div className="flex-1 min-h-0 overflow-y-auto rounded-[20px] bg-white p-4 mb-4" style={{ boxShadow: 'var(--shadow-clay-inset)' }}>
              <div className="text-[13.5px] font-extrabold text-ink mb-2">
                What&apos;s new!
              </div>
              <div className="lifeos-prose text-[13px] text-ink-secondary leading-relaxed">
                <ReactMarkdown remarkPlugins={[remarkGfm]}>
                  {update.release_notes?.trim()
                    ? update.release_notes
                    : `LIFE OS **v${update.latest_version}** is ready with the latest improvements and fixes.`}
                </ReactMarkdown>
              </div>
            </div>

            {/* Status / Progress Area */}
            {phase === 'downloading' && (
              <div className="mb-4 space-y-2">
                <WavyProgressBar progress={progress} />
                <div className="flex items-center justify-between text-[12px] font-bold text-ink-secondary tabular-nums">
                  <span>Downloading update…</span>
                  <span>
                    {progress >= 0 ? `${progress}%` : ''}
                    {totalBytes > 0
                      ? ` · ${formatBytes(downloadedBytes)} / ${formatBytes(totalBytes)}`
                      : downloadedBytes > 0
                      ? ` · ${formatBytes(downloadedBytes)}`
                      : ''}
                  </span>
                </div>
              </div>
            )}

            {phase === 'installing' && (
              <div className="mb-4 p-3 rounded-[16px] bg-[#E6F6EC] text-[#1F6B43] text-[12.5px] font-bold flex items-center gap-2">
                <ShieldCheck size={16} className="shrink-0" />
                <span>{statusMessage || 'Ready! Confirm "Update" in the Android dialog.'}</span>
              </div>
            )}

            {phase === 'permission_required' && (
              <div className="mb-4 p-3.5 rounded-[16px] bg-[#FEF3D4] text-[#7A5205] text-[12.5px] font-bold space-y-2">
                <div className="flex items-start gap-2">
                  <AlertTriangle size={16} className="shrink-0 mt-0.5" />
                  <span>{statusMessage}</span>
                </div>
              </div>
            )}

            {phase === 'error' && (
              <div className="mb-4 p-3 rounded-[16px] bg-[#FCEBE3] text-[#8F3F24] text-[12.5px] font-bold flex items-start gap-2">
                <AlertTriangle size={16} className="shrink-0 mt-0.5" />
                <span>{statusMessage}</span>
              </div>
            )}

            {phase === 'idle' && (
              <p className="text-[12px] font-semibold text-ink-muted mb-4 leading-relaxed">
                Tap Download to get the latest version of LIFE OS directly from GitHub. All your local data stays safe.
              </p>
            )}

            {/* Action Buttons */}
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={handleCancel}
                className="clay-btn-secondary flex-1 py-2.5 text-[13.5px] font-bold rounded-full"
              >
                Cancel
              </button>

              {phase === 'idle' && (
                <button
                  type="button"
                  onClick={handleDownloadClick}
                  className="clay-btn-primary flex-1 py-2.5 text-[13.5px] font-bold rounded-full inline-flex items-center justify-center gap-1.5"
                >
                  <DownloadCloud size={15} /> Download
                </button>
              )}

              {phase === 'permission_required' && (
                <button
                  type="button"
                  onClick={() => getAndroidBridge()?.installDownloadedApk?.()}
                  className="clay-btn-primary flex-1 py-2.5 text-[13.5px] font-bold rounded-full"
                >
                  Install Now
                </button>
              )}

              {phase === 'installing' && (
                <button
                  type="button"
                  onClick={() => getAndroidBridge()?.installDownloadedApk?.()}
                  className="clay-btn-primary flex-1 py-2.5 text-[13.5px] font-bold rounded-full"
                >
                  Open Installer
                </button>
              )}

              {phase === 'error' && (
                <button
                  type="button"
                  onClick={startDownload}
                  className="clay-btn-primary flex-1 py-2.5 text-[13.5px] font-bold rounded-full"
                >
                  Retry
                </button>
              )}
            </div>
          </motion.div>

          {/* Direct-GitHub Download Warning Overlay */}
          <AnimatePresence>
            {warningOpen && (
              <motion.div
                key="warning-backdrop"
                initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0 }}
                transition={{ duration: 0.14 }}
                className="fixed inset-0 z-[80] flex items-center justify-center p-5"
                style={{ backgroundColor: 'rgba(35, 29, 54, 0.45)' }}
              >
                <motion.div
                  initial={prefersReducedMotion ? false : { scale: 0.94, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={prefersReducedMotion ? { opacity: 0 } : { scale: 0.94, opacity: 0 }}
                  transition={{ duration: 0.16 }}
                  role="alertdialog"
                  aria-modal="true"
                  aria-label="Download warning"
                  className="w-full max-w-[360px] clay-card p-6 space-y-4"
                  style={{ borderRadius: 24, background: '#FFFFFF' }}
                >
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-[12px] bg-[#FCEBE3] text-[#8F3F24] flex items-center justify-center shrink-0">
                      <AlertTriangle size={18} />
                    </div>
                    <h3 className="text-[19px] font-extrabold text-ink">Warning</h3>
                  </div>

                  <p className="text-[13.5px] font-semibold text-ink-secondary leading-relaxed">
                    You&apos;re about to download updates directly from GitHub. Unlike updates from app stores, these are not reviewed for security. Do you want to continue?
                  </p>

                  <label className="inline-flex items-center gap-2.5 text-[13px] font-bold text-ink cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={dontShowAgain}
                      onChange={(e) => setDontShowAgain(e.target.checked)}
                      className="w-4 h-4 rounded accent-[#6B52D6]"
                    />
                    <span>Do not show again</span>
                  </label>

                  <div className="flex items-center gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => setWarningOpen(false)}
                      className="clay-btn-secondary flex-1 py-2.5 text-[13.5px] font-bold rounded-full"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleConfirmWarning}
                      className="clay-btn-primary flex-1 py-2.5 text-[13.5px] font-bold rounded-full"
                    >
                      Download
                    </button>
                  </div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
