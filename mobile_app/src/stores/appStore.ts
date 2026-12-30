import { create } from 'zustand';
import { api, isTauri } from '@/services/api';

export interface ToastAction {
  label: string;
  onClick: () => void | Promise<void>;
}

export interface ToastItem {
  id: string;
  message: string;
  tone: 'success' | 'error' | 'info';
  action?: ToastAction;
}

interface AppStore {
  settings: Record<string, string>;
  sidebarCollapsed: boolean;
  isLocked: boolean;
  quickAddOpen: boolean;
  searchOpen: boolean;
  toasts: ToastItem[];
  loadingSettings: boolean;
  loadSettings: () => Promise<void>;
  setSetting: (key: string, value: string) => Promise<void>;
  toggleSidebar: () => void;
  setLocked: (v: boolean) => void;
  setQuickAddOpen: (v: boolean) => void;
  setSearchOpen: (v: boolean) => void;
  toast: (message: string, tone?: 'success' | 'error' | 'info', action?: ToastAction) => void;
  dismissToast: (id: string) => void;
}

export const useAppStore = create<AppStore>((set, get) => ({
  settings: {
    user_name: 'Friend',
    planning_year: '2027',
    currency_symbol: '₹',
    theme_accent: 'lavender',
    font_scale: 'default',
    reduced_motion: 'false',
    gamification_enabled: 'true',
    ollama_url: 'http://127.0.0.1:11434',
  },
  sidebarCollapsed: false,
  isLocked: false,
  quickAddOpen: false,
  searchOpen: false,
  toasts: [],
  loadingSettings: false,

  loadSettings: async () => {
    if (!isTauri()) return;
    set({ loadingSettings: true });
    try {
      const s = await api<Record<string, string>>('get_all_settings');
      const collapsed = s.sidebar_collapsed === 'true';
      document.documentElement.dataset.accent = s.theme_accent || 'lavender';
      document.documentElement.dataset.fontScale = s.font_scale || 'default';
      document.documentElement.classList.toggle('reduced-motion', s.reduced_motion === 'true');
      set({ settings: s, sidebarCollapsed: collapsed, loadingSettings: false });
    } catch {
      set({ loadingSettings: false });
    }
  },

  setSetting: async (key, value) => {
    const next = { ...get().settings, [key]: value };
    set({ settings: next });
    if (key === 'theme_accent') document.documentElement.dataset.accent = value;
    if (key === 'font_scale') document.documentElement.dataset.fontScale = value;
    if (key === 'reduced_motion') document.documentElement.classList.toggle('reduced-motion', value === 'true');
    if (isTauri()) {
      await api('set_setting', { key, value });
    }
  },

  toggleSidebar: () => {
    const next = !get().sidebarCollapsed;
    set({ sidebarCollapsed: next });
    void get().setSetting('sidebar_collapsed', String(next));
  },

  setLocked: (v) => set({ isLocked: v }),
  setQuickAddOpen: (v) => set({ quickAddOpen: v }),
  setSearchOpen: (v) => set({ searchOpen: v }),

  toast: (message, tone = 'success', action) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    set((s) => ({ toasts: [...s.toasts.slice(-4), { id, message, tone, action }] }));
    window.setTimeout(() => get().dismissToast(id), action ? 5500 : 3400);
  },

  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));
