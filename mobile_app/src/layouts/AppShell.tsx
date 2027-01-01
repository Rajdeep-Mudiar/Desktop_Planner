import React, { useEffect, useRef, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { listen } from '@tauri-apps/api/event';
import {
  LayoutDashboard,
  Calendar,
  CheckSquare,
  Target,
  Repeat,
  Smile,
  BookOpenText,
  Grid3x3,
  HeartPulse,
  Wallet,
  GraduationCap,
  BookMarked,
  FolderKanban,
  FileText,
  Timer,
  BarChart3,
  Trophy,
  Sparkles,
  Settings,
  Database,
  Archive,
  Search,
  Plus,
  Bell,
  PanelLeftClose,
  PanelLeftOpen,
  Menu,
  X,
  ShieldCheck,
  Lock,
  Wifi,
  Briefcase,
  Compass,
  type LucideIcon,
} from 'lucide-react';
import { useAppStore } from '@/stores/appStore';
import { api, isTauri } from '@/services/api';
import { GlobalSearchModal, QuickAddModal, ToastStack, AppLockOverlay } from '@/components/GlobalOverlays';
import { UpdateBanner } from '@/components/UpdateBanner';

interface NavGroup {
  label: string;
  items: Array<{ to: string; label: string; icon: LucideIcon; badge?: string }>;
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'OVERVIEW',
    items: [
      { to: '/', label: 'Dashboard', icon: LayoutDashboard },
      { to: '/calendar', label: 'Calendar', icon: Calendar },
      { to: '/tasks', label: 'Tasks', icon: CheckSquare },
      { to: '/goals', label: 'Goals', icon: Target },
    ],
  },
  {
    label: 'TRACKING',
    items: [
      { to: '/habits', label: 'Habits', icon: Repeat },
      { to: '/mood', label: 'Mood', icon: Smile },
      { to: '/journal', label: 'Journal', icon: BookOpenText },
      { to: '/year-in-pixels', label: 'Year in Pixels', icon: Grid3x3 },
      { to: '/health', label: 'Health', icon: HeartPulse },
      { to: '/finance', label: 'Finance', icon: Wallet },
    ],
  },
  {
    label: 'GROWTH',
    items: [
      { to: '/learning', label: 'Learning', icon: BookMarked },
      { to: '/academics', label: 'Academics', icon: GraduationCap },
      { to: '/projects', label: 'Projects', icon: FolderKanban },
      { to: '/notes', label: 'Notes', icon: FileText },
      { to: '/focus', label: 'Focus Mode', icon: Timer },
      { to: '/career', label: 'Career & DSA', icon: Briefcase },
      { to: '/life', label: 'Life Hub', icon: Compass },
    ],
  },
  {
    label: 'INSIGHTS',
    items: [
      { to: '/analytics', label: 'Analytics', icon: BarChart3 },
      { to: '/achievements', label: 'Achievements', icon: Trophy },
      { to: '/ai-assistant', label: 'AI Assistant', icon: Sparkles },
    ],
  },
  {
    label: 'SYSTEM',
    items: [
      { to: '/settings', label: 'Settings', icon: Settings },
      { to: '/data-manager', label: 'Data Manager', icon: Database },
      { to: '/backup-manager', label: 'Backups', icon: Archive },
    ],
  },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const {
    settings,
    sidebarCollapsed,
    toggleSidebar,
    setQuickAddOpen,
    setSearchOpen,
    setLocked,
    toast,
  } = useAppStore();
  const navigate = useNavigate();
  const location = useLocation();
  const [notifOpen, setNotifOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifications, setNotifications] = useState<Array<{ id: string; title: string; body: string; is_read: boolean }>>([]);
  const [autoSyncing, setAutoSyncing] = useState(false);
  const applyingRemoteRef = useRef(false);
  const syncTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname]);

  // Silent bidirectional Wi-Fi auto-sync when paired with Desktop
  useEffect(() => {
    if (!isTauri()) return;
    let active = true;
    const runSilentSync = async () => {
      if (!active || settings.sync_auto_enabled === 'false') return;
      try {
        const st = await api<{ paired: boolean }>('get_sync_status');
        if (!st.paired) return;
        setAutoSyncing(true);
        const res = await api<{ applied_rows: number; deleted_rows: number }>('sync_now');
        if (res.applied_rows > 0 || res.deleted_rows > 0) {
          applyingRemoteRef.current = true;
          window.dispatchEvent(new CustomEvent('lifeos-data-changed'));
          window.setTimeout(() => { applyingRemoteRef.current = false; }, 400);
        }
        window.dispatchEvent(new CustomEvent('lifeos-sync-updated'));
      } catch {
        /* Desktop unreachable on current network — stay silent */
      } finally {
        if (active) setAutoSyncing(false);
      }
    };

    const initTimer = window.setTimeout(() => void runSilentSync(), 2000);
    const interval = window.setInterval(() => void runSilentSync(), 30000);

    const onLocalChange = () => {
      if (applyingRemoteRef.current) return;
      if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current);
      syncTimerRef.current = window.setTimeout(() => void runSilentSync(), 3000);
    };
    window.addEventListener('lifeos-data-changed', onLocalChange);

    let unlistenCompleted: (() => void) | undefined;
    listen('sync-completed', () => {
      window.dispatchEvent(new CustomEvent('lifeos-sync-updated'));
    }).then((fn) => { unlistenCompleted = fn; });

    return () => {
      active = false;
      window.clearTimeout(initTimer);
      window.clearInterval(interval);
      if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current);
      window.removeEventListener('lifeos-data-changed', onLocalChange);
      if (unlistenCompleted) unlistenCompleted();
    };
  }, [settings.sync_auto_enabled]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(true);
      } else if (
        (e.ctrlKey || e.metaKey) &&
        e.shiftKey &&
        (e.key.toLowerCase() === 'n' || e.code === 'Space')
      ) {
        e.preventDefault();
        setQuickAddOpen(true);
      } else if ((e.ctrlKey || e.metaKey) && e.key === '\\') {
        e.preventDefault();
        toggleSidebar();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'j') {
        e.preventDefault();
        navigate('/ai-assistant');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [navigate, setQuickAddOpen, setSearchOpen, toggleSidebar]);

  useEffect(() => {
    if (!notifOpen || !isTauri()) return;
    api<typeof notifications>('list_notifications').then(setNotifications).catch(() => {});
  }, [notifOpen]);

  // Lightweight local due-time reminder checker (fires once per task per session)
  useEffect(() => {
    if (!isTauri()) return;
    const checkReminders = async () => {
      try {
        const now = new Date();
        const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
        const curMin = now.getHours() * 60 + now.getMinutes();
        const tasks = await api<Array<{ id: string; title: string; status: string; due_date?: string | null; due_time?: string | null }>>('list_tasks');
        for (const t of tasks) {
          if (t.status === 'done' || t.due_date !== today || !t.due_time) continue;
          const parts = t.due_time.split(':').map(Number);
          if (parts.length < 2 || parts.some(Number.isNaN)) continue;
          const dueMin = parts[0] * 60 + parts[1];
          const diff = dueMin - curMin;
          if (diff >= -5 && diff <= 15) {
            const key = `lifeos_reminded_${today}_${t.id}`;
            if (sessionStorage.getItem(key)) continue;
            sessionStorage.setItem(key, '1');
            const label = diff <= 0 ? 'due now' : `due in ${diff} min`;
            toast(`Reminder: "${t.title}" is ${label}`, 'info');
            if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
              new Notification('LIFE OS Reminder', { body: `${t.title} (${label})` });
            }
          }
        }
      } catch {
        /* ignore background reminder errors */
      }
    };
    const init = window.setTimeout(() => void checkReminders(), 4000);
    const interval = window.setInterval(() => void checkReminders(), 60000);
    return () => {
      window.clearTimeout(init);
      window.clearInterval(interval);
    };
  }, [toast]);

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  const handleLock = async () => {
    try {
      await api('lock_app');
      setLocked(true);
    } catch (e) {
      toast(String(e), 'info');
    }
  };

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-canvas text-ink relative">
      {/* Mobile drawer backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-30 bg-[#231D36]/30 backdrop-blur-[2px] lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Pastel Lavender Clay Sidebar — slide-over drawer on mobile, minimizable on tablet/desktop */}
      <aside
        aria-hidden={!mobileMenuOpen && sidebarCollapsed}
        className={`clay-sidebar-bg h-full flex flex-col shrink-0 transition-all duration-200 overflow-hidden
          fixed inset-y-0 left-0 z-40 w-[264px] pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]
          ${mobileMenuOpen ? 'translate-x-0 opacity-100' : '-translate-x-full opacity-0 pointer-events-none'}
          lg:static lg:z-20 lg:translate-x-0 lg:pointer-events-auto lg:pt-0 lg:pb-0
          ${sidebarCollapsed ? 'lg:w-0 lg:opacity-0 lg:pointer-events-none' : 'lg:w-[244px] lg:opacity-100'}
        `}
        style={{ boxShadow: '6px 0 24px -10px rgba(74, 58, 112, 0.28)' }}
      >
        {/* Brand Row */}
        <div className="flex items-center justify-between px-4 pt-4 pb-3 min-w-[244px]">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src={settings.profile_avatar === 'girl' ? '/assets/avatar-girl.png' : '/assets/avatar-boy.png'}
              alt="LIFE OS"
              className="w-10 h-10 rounded-[13px] shrink-0 object-cover"
              style={{
                boxShadow: '0 6px 14px -3px rgba(58, 42, 102, 0.25)',
              }}
            />
            <div className="min-w-0">
              <div className="font-display font-extrabold text-[17px] leading-tight text-[#231D36] tracking-tight">LIFE OS</div>
              <div className="text-[11px] font-bold text-[#3D3163] opacity-85 truncate">Mobile OS</div>
            </div>
          </div>
          <button
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close navigation menu"
            className="w-8 h-8 rounded-full flex items-center justify-center text-[#261E3D] hover:bg-white/40 transition-colors shrink-0 lg:hidden"
          >
            <X size={18} />
          </button>
          <button
            onClick={toggleSidebar}
            aria-label="Minimize sidebar"
            title="Minimize sidebar (Ctrl+\)"
            className="hidden lg:flex w-7 h-7 rounded-full items-center justify-center text-[#261E3D] hover:bg-white/40 transition-colors shrink-0"
          >
            <PanelLeftClose size={16} />
          </button>
        </div>

        {/* Nav Groups */}
        <nav className="flex-1 overflow-y-auto px-2.5 pb-3 space-y-3 min-w-[244px]" aria-label="Main navigation">
          {NAV_GROUPS.map((group) => {
            const items =
              group.label === 'INSIGHTS'
                ? group.items.filter((i) => i.to !== '/achievements' || settings.gamification_enabled !== 'false')
                : group.items;
            return (
              <div key={group.label}>
                <div className="px-3 mb-1 text-[10.5px] font-extrabold tracking-wider text-[#3A2E5C]/75">
                  {group.label}
                </div>
                <div className="space-y-0.5">
                  {items.map((item) => (
                    <SidebarLink key={item.to} item={item} collapsed={false} active={location.pathname === item.to} />
                  ))}
                </div>
              </div>
            );
          })}
        </nav>

        {/* Bottom Local-Only Privacy Badge */}
        <div className="p-3 min-w-[244px]">
          <div
            className="rounded-[16px] flex items-center gap-2 text-[#231D36] px-3 py-2.5"
            style={{ background: 'rgba(255, 253, 251, 0.52)', boxShadow: 'inset 0 1px 2px rgba(255,255,255,0.8)' }}
            title="All data stays on this device. Zero telemetry."
          >
            <ShieldCheck size={17} className="text-[#1F6B43] shrink-0" />
            <div className="min-w-0 leading-tight">
              <div className="text-[11.5px] font-extrabold text-[#1F6B43]">Local Only</div>
              <div className="text-[10.5px] font-semibold text-[#3D3163] truncate">Offline Ready · {settings.planning_year || '2027'}</div>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 h-full pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
        {/* Top Bar */}
        <header className="h-[60px] sm:h-[68px] px-4 sm:px-6 flex items-center justify-between gap-2 sm:gap-3.5 shrink-0 bg-canvas/95 backdrop-blur-sm z-10 border-b border-[rgba(60,48,92,0.05)] sm:border-b-0">
          <div className="flex items-center gap-2 flex-1 min-w-0 max-w-lg">
            {/* Mobile Hamburger Button */}
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="w-9 h-9 sm:w-10 sm:h-10 rounded-full clay-btn-secondary flex items-center justify-center text-[#5B43C4] shrink-0 lg:hidden"
            >
              <Menu size={18} />
            </button>
            {sidebarCollapsed && (
              <motion.button
                type="button"
                whileHover={{ scale: 1.04 }}
                whileTap={{ scale: 0.95 }}
                onClick={toggleSidebar}
                aria-label="Show sidebar"
                title="Show sidebar (Ctrl+\)"
                className="hidden lg:flex w-10 h-10 rounded-full clay-btn-secondary items-center justify-center text-[#5B43C4] shrink-0"
              >
                <PanelLeftOpen size={18} />
              </motion.button>
            )}
            {/* Recessed Search Bar */}
            <button
              onClick={() => setSearchOpen(true)}
              className="clay-input h-9 sm:h-10 flex items-center gap-2 px-3 sm:px-4 flex-1 min-w-0 text-left text-[13px] sm:text-[13.5px] text-ink-muted hover:bg-white transition-colors"
            >
              <Search size={14} className="shrink-0" />
              <span className="flex-1 truncate sm:hidden">Search…</span>
              <span className="flex-1 truncate hidden sm:inline">Search LIFE OS...</span>
              <kbd className="hidden md:inline-block px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-white/80 text-ink-secondary">
                Ctrl+K
              </kbd>
            </button>
          </div>

          {/* Right Action Controls */}
          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            <motion.button
              type="button"
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.96 }}
              onClick={() => setQuickAddOpen(true)}
              className="clay-btn-primary w-9 h-9 sm:w-auto sm:h-10 inline-flex items-center justify-center gap-1.5 sm:px-4 text-[13px] font-bold shrink-0"
              title="Quick Capture (Ctrl+Shift+N)"
              aria-label="Quick Add"
            >
              <Plus size={16} strokeWidth={2.5} />
              <span className="hidden md:inline">Quick Add</span>
            </motion.button>

            <button
              onClick={() => navigate('/settings?tab=sync')}
              className={`w-9 h-9 sm:w-10 sm:h-10 rounded-full clay-btn-secondary flex items-center justify-center text-[#1F6B43] shrink-0 ${autoSyncing ? 'animate-pulse' : ''}`}
              title="Local Wi-Fi Sync"
              aria-label="Open Sync Settings"
            >
              <Wifi size={16} />
            </button>

            <button
              onClick={() => navigate('/ai-assistant')}
              className="w-9 h-9 sm:w-10 sm:h-10 rounded-full clay-btn-secondary flex items-center justify-center text-[#6B52D6] shrink-0"
              title="LIFE OS AI (Ctrl+J)"
              aria-label="Open AI Assistant"
            >
              <Sparkles size={16} />
            </button>

            <div className="relative">
              <button
                onClick={() => setNotifOpen((v) => !v)}
                className="w-9 h-9 sm:w-10 sm:h-10 rounded-full clay-btn-secondary flex items-center justify-center text-ink-secondary relative shrink-0"
                title="Notifications"
                aria-label="Notifications"
              >
                <Bell size={16} />
                {unreadCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full bg-[#D85A8B] text-white text-[10px] font-bold flex items-center justify-center">
                    {unreadCount}
                  </span>
                )}
              </button>
              {notifOpen && (
                <div className="fixed left-4 right-4 sm:left-auto sm:right-6 top-[68px] sm:w-80 clay-card p-4 z-50" style={{ borderRadius: 20 }}>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[14px] font-extrabold text-ink">Notifications</span>
                    <button
                      onClick={async () => {
                        await api('mark_notifications_read').catch(() => {});
                        setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
                      }}
                      className="text-[11.5px] font-bold text-[#6B52D6] hover:underline"
                    >
                      Mark all read
                    </button>
                  </div>
                  {notifications.length === 0 ? (
                    <p className="text-[12.5px] text-ink-muted py-4 text-center">You&apos;re all caught up!</p>
                  ) : (
                    <div className="space-y-2 max-h-60 overflow-y-auto">
                      {notifications.map((n) => (
                        <div key={n.id} className={`p-2.5 rounded-[12px] text-[12.5px] ${n.is_read ? 'bg-canvas-alt/60' : 'bg-lavender-tint'}`}>
                          <div className="font-bold text-ink">{n.title}</div>
                          {n.body && <div className="text-ink-secondary text-[11.5px] mt-0.5">{n.body}</div>}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {settings.app_lock_enabled === 'true' && (
              <button
                onClick={handleLock}
                className="w-10 h-10 rounded-full clay-btn-secondary flex items-center justify-center text-ink-secondary"
                title="Lock LIFE OS"
                aria-label="Lock LIFE OS"
              >
                <Lock size={16} />
              </button>
            )}

            <button
              onClick={() => navigate('/settings')}
              className="hidden sm:flex items-center gap-2 pl-1.5 pr-3 py-1 rounded-full clay-btn-secondary"
              title="Profile & Settings"
            >
              {settings.profile_avatar === 'boy' || settings.profile_avatar === 'girl' ? (
                <img
                  src={settings.profile_avatar === 'girl' ? '/assets/avatar-girl.png' : '/assets/avatar-boy.png'}
                  alt={settings.user_name || 'Profile'}
                  className="w-7 h-7 rounded-full object-cover"
                />
              ) : (
                <span
                  className="w-7 h-7 rounded-full flex items-center justify-center text-[12px] font-extrabold text-white"
                  style={{ background: 'linear-gradient(145deg, #8B73E8, #6B52D6)' }}
                >
                  {(settings.user_name || 'F').charAt(0).toUpperCase()}
                </span>
              )}
              <span className="text-[12.5px] font-extrabold text-ink max-w-[90px] truncate">
                {settings.user_name || 'Friend'}
              </span>
            </button>
          </div>
        </header>

        {/* Scrollable Workspace Content */}
        <main className="flex-1 overflow-y-auto overflow-x-hidden px-4 sm:px-6 pb-8 pt-2 sm:pt-1">
          {children}
        </main>
      </div>

      <GlobalSearchModal />
      <QuickAddModal />
      <ToastStack />
      <UpdateBanner />
      <AppLockOverlay />
    </div>
  );
}

function SidebarLink({
  item,
  collapsed,
  active,
}: {
  item: { to: string; label: string; icon: LucideIcon };
  collapsed: boolean;
  active: boolean;
}) {
  const Icon = item.icon;
  return (
    <NavLink
      to={item.to}
      title={collapsed ? item.label : undefined}
      className={`flex items-center gap-2.5 rounded-full transition-all duration-150 ${
        collapsed ? 'justify-center w-10 h-10 mx-auto' : 'px-3.5 py-2'
      } ${
        active
          ? 'bg-[#FFFDFB] text-[#5B43C4] font-extrabold'
          : 'text-[#261E3D] font-bold hover:bg-white/35'
      }`}
      style={active ? { boxShadow: '0 6px 14px -4px rgba(58, 42, 102, 0.22), inset 0 2px 2px #FFFFFF' } : undefined}
    >
      <Icon size={17} strokeWidth={active ? 2.4 : 2.1} />
      {!collapsed && <span className="text-[13px] truncate">{item.label}</span>}
    </NavLink>
  );
}
