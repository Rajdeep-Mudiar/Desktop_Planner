import {
  Archive,
  BarChart3,
  BookMarked,
  BookOpenText,
  Briefcase,
  Calendar,
  CalendarCheck,
  CheckSquare,
  Compass,
  Database,
  FileKey2,
  FileText,
  FolderKanban,
  GraduationCap,
  Grid3x3,
  HeartPulse,
  Home,
  LayoutDashboard,
  Lightbulb,
  Plane,
  Repeat,
  Settings,
  Smile,
  Sparkles,
  Target,
  Timer,
  Trophy,
  Users,
  Utensils,
  Wallet,
  type LucideIcon,
} from 'lucide-react';

export interface HubTabItem {
  id: string;
  label: string;
  to: string;
  icon: LucideIcon;
  countKey?: 'openTasks' | 'activeGoals' | 'activeProjects' | 'habits' | 'notes';
  keywords?: string[];
}

export interface HubGroup {
  id: 'home' | 'plan' | 'track' | 'study' | 'life' | 'system';
  label: string;
  subtitle: string;
  to: string;
  icon: LucideIcon;
  /** Routes that belong to this hub (highlights sidebar item & displays top tab bar) */
  matchPaths: string[];
  /** Tabs displayed in the horizontal pill bar above the page (empty when page has its own inner tabs) */
  tabs: HubTabItem[];
  /** Extra search targets for Ctrl+K jumping inside inner-tabbed hubs */
  searchTabs?: Array<{ label: string; to: string; icon: LucideIcon; keywords?: string[] }>;
}

export const HUB_GROUPS: HubGroup[] = [
  {
    id: 'home',
    label: 'Home',
    subtitle: 'Overview & Insights',
    to: '/',
    icon: Home,
    matchPaths: ['/', '/calendar', '/analytics', '/achievements'],
    tabs: [
      { id: 'dashboard', label: 'Dashboard', to: '/', icon: LayoutDashboard, keywords: ['overview', 'home', 'summary', 'today'] },
      { id: 'calendar', label: 'Calendar', to: '/calendar', icon: Calendar, keywords: ['events', 'schedule', 'time blocking', 'timeline'] },
      { id: 'analytics', label: 'Analytics', to: '/analytics', icon: BarChart3, keywords: ['reports', 'charts', 'stats', 'insights'] },
      { id: 'achievements', label: 'Achievements', to: '/achievements', icon: Trophy, keywords: ['xp', 'badges', 'level', 'rewards'] },
    ],
  },
  {
    id: 'plan',
    label: 'Plan',
    subtitle: 'Tasks & Focus',
    to: '/tasks',
    icon: CheckSquare,
    matchPaths: ['/tasks', '/goals', '/focus', '/projects'],
    tabs: [
      { id: 'tasks', label: 'Tasks', to: '/tasks', icon: CheckSquare, countKey: 'openTasks', keywords: ['todo', 'checklist', 'templates', 'recurring'] },
      { id: 'goals', label: 'Goals', to: '/goals', icon: Target, countKey: 'activeGoals', keywords: ['mountain', 'milestones', 'targets'] },
      { id: 'focus', label: 'Focus Mode', to: '/focus', icon: Timer, keywords: ['pomodoro', 'timer', 'deep work', 'ambient'] },
      { id: 'projects', label: 'Projects', to: '/projects', icon: FolderKanban, countKey: 'activeProjects', keywords: ['kanban', 'builds', 'roadmap'] },
    ],
  },
  {
    id: 'track',
    label: 'Track',
    subtitle: 'Daily Life & Wellness',
    to: '/habits',
    icon: HeartPulse,
    matchPaths: ['/habits', '/mood', '/journal', '/year-in-pixels', '/health', '/finance'],
    tabs: [
      { id: 'habits', label: 'Habits', to: '/habits', icon: Repeat, countKey: 'habits', keywords: ['streaks', 'routines', 'daily'] },
      { id: 'mood', label: 'Mood', to: '/mood', icon: Smile, keywords: ['emotions', 'check-in', 'energy', 'stress'] },
      { id: 'journal', label: 'Journal', to: '/journal', icon: BookOpenText, keywords: ['diary', 'reflection', 'private', 'notes'] },
      { id: 'pixels', label: 'Year in Pixels', to: '/year-in-pixels', icon: Grid3x3, keywords: ['pixels', 'mood grid', 'annual'] },
      { id: 'health', label: 'Health', to: '/health', icon: HeartPulse, keywords: ['water', 'sleep', 'exercise', 'workout', 'wellness'] },
      { id: 'finance', label: 'Finance', to: '/finance', icon: Wallet, keywords: ['money', 'budget', 'expenses', 'income', 'savings', 'bills', 'iou'] },
    ],
  },
  {
    id: 'study',
    label: 'Study & Growth',
    subtitle: 'Learning & Knowledge',
    to: '/learning',
    icon: GraduationCap,
    matchPaths: ['/learning', '/academics', '/attendance', '/career', '/notes'],
    tabs: [
      { id: 'learning', label: 'Learning', to: '/learning', icon: BookMarked, keywords: ['skills', 'courses', 'flashcards', 'reading'] },
      { id: 'academics', label: 'Academics', to: '/academics', icon: GraduationCap, keywords: ['subjects', 'gpa', 'exams', 'assignments'] },
      { id: 'attendance', label: 'Attendance', to: '/attendance', icon: CalendarCheck, keywords: ['present', 'absent', 'bunk', 'skip', 'classes', 'target'] },
      { id: 'career', label: 'Career & DSA', to: '/career', icon: Briefcase, keywords: ['jobs', 'internships', 'dsa', 'brag doc', 'wins'] },
      { id: 'notes', label: 'Notes', to: '/notes', icon: FileText, countKey: 'notes', keywords: ['knowledge', 'markdown', 'graph', 'wikilinks'] },
    ],
  },
  {
    id: 'life',
    label: 'Life Hub',
    subtitle: 'Ideas, Meals, Trips & Vault',
    to: '/life',
    icon: Compass,
    matchPaths: ['/life'],
    tabs: [], // LifeHubPage renders its own pill bar with live item counts
    searchTabs: [
      { label: 'Ideas', to: '/life?tab=ideas', icon: Lightbulb, keywords: ['brain dump', 'inbox'] },
      { label: 'Meals', to: '/life?tab=meals', icon: Utensils, keywords: ['food', 'grocery', 'dinner'] },
      { label: 'Trips', to: '/life?tab=trips', icon: Plane, keywords: ['travel', 'packing', 'itinerary'] },
      { label: 'People', to: '/life?tab=people', icon: Users, keywords: ['birthdays', 'friends', 'gifts'] },
      { label: 'Vault', to: '/life?tab=vault', icon: FileKey2, keywords: ['warranty', 'documents', 'expiry'] },
      { label: 'Vision', to: '/life?tab=vision', icon: Sparkles, keywords: ['vision board', 'quotes'] },
    ],
  },
  {
    id: 'system',
    label: 'System',
    subtitle: 'Settings & Data',
    to: '/settings',
    icon: Settings,
    matchPaths: ['/settings', '/data-manager', '/backup-manager'],
    tabs: [
      { id: 'settings', label: 'Settings', to: '/settings', icon: Settings, keywords: ['preferences', 'theme', 'appearance', 'sync', 'ai keys', 'privacy', 'lock'] },
      { id: 'data', label: 'Data Manager', to: '/data-manager', icon: Database, keywords: ['storage', 'export', 'database'] },
      { id: 'backups', label: 'Backups', to: '/backup-manager', icon: Archive, keywords: ['restore', 'snapshot', 'archive'] },
    ],
    searchTabs: [
      { label: 'Appearance', to: '/settings?tab=appearance', icon: Settings, keywords: ['theme', 'colors', 'avatar', 'font'] },
      { label: 'Wi-Fi Sync', to: '/settings?tab=sync', icon: Settings, keywords: ['pair', 'qr', 'desktop', 'mobile', 'sync'] },
      { label: 'AI Keys & Models', to: '/settings?tab=ai', icon: Sparkles, keywords: ['api key', 'gemini', 'openai', 'groq', 'openrouter'] },
      { label: 'Privacy & Lock', to: '/settings?tab=privacy', icon: Settings, keywords: ['pin', 'password', 'lock'] },
    ],
  },
];

export function getActiveHub(pathname: string): HubGroup | null {
  for (const hub of HUB_GROUPS) {
    if (hub.matchPaths.includes(pathname)) return hub;
  }
  return null;
}

export interface SearchNavItem {
  id: string;
  label: string;
  breadcrumb: string;
  to: string;
  icon: LucideIcon;
  keywords: string;
}

export function getAllSearchNavItems(gamificationEnabled: boolean): SearchNavItem[] {
  const items: SearchNavItem[] = [];
  for (const hub of HUB_GROUPS) {
    for (const tab of hub.tabs) {
      if (tab.to === '/achievements' && !gamificationEnabled) continue;
      items.push({
        id: `nav-${hub.id}-${tab.id}`,
        label: tab.label,
        breadcrumb: `${hub.label} → ${tab.label}`,
        to: tab.to,
        icon: tab.icon,
        keywords: [hub.label, hub.subtitle, tab.label, ...(tab.keywords || [])].join(' ').toLowerCase(),
      });
    }
    if (hub.searchTabs) {
      for (const sub of hub.searchTabs) {
        items.push({
          id: `sub-${hub.id}-${sub.label}`,
          label: sub.label,
          breadcrumb: `${hub.label} → ${sub.label}`,
          to: sub.to,
          icon: sub.icon,
          keywords: [hub.label, sub.label, ...(sub.keywords || [])].join(' ').toLowerCase(),
        });
      }
    }
  }
  items.push({
    id: 'nav-ai-assistant',
    label: 'AI Assistant',
    breadcrumb: 'Top Bar → AI Assistant',
    to: '/ai-assistant',
    icon: Sparkles,
    keywords: 'ai assistant chat memory coach planner spark',
  });
  return items;
}
