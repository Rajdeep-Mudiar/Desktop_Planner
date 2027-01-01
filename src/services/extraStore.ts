import { useMemo } from 'react';
import { useAppStore } from '@/stores/appStore';

/**
 * Synced JSON-backed storage hook using app_settings so every new module
 * works identically on Desktop & Mobile and syncs automatically via Wi-Fi Sync.
 */
export function useSyncedList<T>(settingKey: string, fallback: T[] = []): [T[], (next: T[]) => Promise<void>] {
  const { settings, setSetting } = useAppStore();

  const items = useMemo<T[]>(() => {
    const raw = settings[settingKey];
    if (!raw) return fallback;
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as T[]) : fallback;
    } catch {
      return fallback;
    }
  }, [settings[settingKey]]);

  const save = async (next: T[]) => {
    await setSetting(settingKey, JSON.stringify(next));
  };

  return [items, save];
}

export function useSyncedObject<T extends Record<string, unknown>>(
  settingKey: string,
  fallback: T,
): [T, (next: T) => Promise<void>] {
  const { settings, setSetting } = useAppStore();

  const value = useMemo<T>(() => {
    const raw = settings[settingKey];
    if (!raw) return fallback;
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? { ...fallback, ...parsed } : fallback;
    } catch {
      return fallback;
    }
  }, [settings[settingKey]]);

  const save = async (next: T) => {
    await setSetting(settingKey, JSON.stringify(next));
  };

  return [value, save];
}

export function uid(prefix = 'id'): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

// ---- Typed Interfaces for All Extended Modules ----

export interface Flashcard {
  id: string;
  deck: string;
  front: string;
  back: string;
  ease: number; // SM-2 ease factor (default 2.5)
  interval: number; // days
  reps: number;
  due_date: string; // YYYY-MM-DD
}

export interface RecurringRule {
  id: string;
  title: string;
  category: string;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  estimated_minutes?: number | null;
  frequency: 'daily' | 'weekdays' | 'weekly' | 'monthly';
  last_spawned_date: string;
}

export interface ChecklistTemplate {
  id: string;
  name: string;
  category: string;
  items: string[];
}

export interface ExamCountdown {
  id: string;
  subject: string;
  title: string;
  exam_date: string;
  topics: Array<{ id: string; title: string; done: boolean }>;
}

export interface ReadingItem {
  id: string;
  title: string;
  author: string;
  media_type: 'book' | 'paper' | 'course' | 'podcast' | 'video';
  status: 'want' | 'reading' | 'done';
  progress: number;
  total: number;
  rating: number; // 0-5
  note?: string;
}

export interface DecisionItem {
  id: string;
  title: string;
  context: string;
  pros: Array<{ text: string; weight: number }>;
  cons: Array<{ text: string; weight: number }>;
  confidence: number; // 0-100
  review_date: string;
  outcome?: string;
  created_at: string;
}

export interface WorkoutTemplate {
  id: string;
  name: string;
  exercises: Array<{ id: string; name: string; sets: number; reps: number; weight_kg: number; best_kg: number }>;
}

export interface WishlistItem {
  id: string;
  name: string;
  price_minor: number;
  wait_hours: number;
  added_at: string;
  status: 'waiting' | 'bought' | 'skipped';
}

export interface PersonEntry {
  id: string;
  name: string;
  relation: string;
  birthday?: string; // YYYY-MM-DD or MM-DD
  last_contact?: string; // YYYY-MM-DD
  gifts?: string;
  notes?: string;
}

export interface BragEntry {
  id: string;
  title: string;
  impact: string;
  category: string;
  date: string;
}

export interface JobApplication {
  id: string;
  company: string;
  role: string;
  stage: 'saved' | 'applied' | 'oa' | 'interview' | 'offer';
  location?: string;
  follow_up?: string;
  note?: string;
}

export interface DsaProblem {
  id: string;
  title: string;
  topic: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  link?: string;
  solved_date: string;
  next_review: string;
  stage: number; // 0->3d, 1->7d, 2->21d, 3->done
  note?: string;
}

export interface IdeaItem {
  id: string;
  text: string;
  created_at: string;
  archived?: boolean;
}

export interface SplitExpense {
  id: string;
  person: string;
  description: string;
  amount_minor: number;
  direction: 'owed_to_me' | 'i_owe';
  date: string;
  settled: boolean;
}

export interface VaultDocument {
  id: string;
  title: string;
  doc_type: string;
  expiry_date: string;
  ref_note?: string;
}

export interface TripPlan {
  id: string;
  name: string;
  dates: string;
  budget_minor: number;
  spent_minor: number;
  itinerary: string;
  packing: Array<{ id: string; item: string; packed: boolean }>;
}

export interface VisionPin {
  id: string;
  title: string;
  quote: string;
  color: 'lavender' | 'peach' | 'mint' | 'butter' | 'blush' | 'sky';
  image_data?: string;
}

export interface PinnedCountdown {
  id: string;
  label: string;
  target_date: string;
  color: 'lavender' | 'peach' | 'mint' | 'butter' | 'blush' | 'sky';
}

export interface MealPlanItem {
  id: string;
  day: string;
  slot: 'Breakfast' | 'Lunch' | 'Dinner';
  meal: string;
  ingredients: string;
}

export interface GroceryItem {
  id: string;
  name: string;
  checked: boolean;
}

export interface CodeSnippet {
  id: string;
  title: string;
  language: string;
  code: string;
  tags: string;
}

export interface QuitHabit {
  id: string;
  name: string;
  start_date: string;
  saved_per_day_money: number;
  saved_per_day_minutes: number;
}

export interface RoutineDef {
  id: string;
  name: string;
  steps: Array<{ id: string; label: string; minutes: number }>;
}

export const ALL_SYNCED_EXTRA_KEYS = [
  'ext_flashcards_json',
  'ext_recurring_rules_json',
  'ext_templates_json',
  'ext_exams_json',
  'ext_reading_json',
  'ext_decisions_json',
  'ext_workouts_json',
  'ext_wishlist_json',
  'ext_people_json',
  'ext_brag_json',
  'ext_jobs_json',
  'ext_dsa_json',
  'ext_ideas_json',
  'ext_splits_json',
  'ext_vault_docs_json',
  'ext_trips_json',
  'ext_vision_pins_json',
  'ext_countdowns_json',
  'ext_meals_json',
  'ext_groceries_json',
  'ext_snippets_json',
  'ext_quit_habits_json',
  'ext_routines_json',
  'ext_sidebar_config_json',
  'ext_life_mode',
  'ext_backup_schedule_json',
] as const;

export const DEFAULT_CHECKLIST_TEMPLATES: ChecklistTemplate[] = [
  {
    id: 'tpl_sunday_reset',
    name: 'Sunday Reset',
    category: 'Personal',
    items: ['Clear overdue tasks', 'Plan Top 3 weekly goals', 'Review budget & upcoming bills', 'Tidy desk & study folder'],
  },
  {
    id: 'tpl_exam_prep',
    name: 'Exam Prep Sprint',
    category: 'Academics',
    items: ['Review syllabus checklist', 'Practice past year paper', 'Revise flashcards due today', 'Summarize weak formulas'],
  },
  {
    id: 'tpl_project_setup',
    name: 'Project Launch',
    category: 'Projects',
    items: ['Define MVP scope & deadline', 'Set up repo & README', 'Break into 5 concrete milestones', 'Ship first working demo'],
  },
];

export const DEFAULT_ROUTINES: RoutineDef[] = [
  {
    id: 'rt_morning',
    name: 'Morning Routine',
    steps: [
      { id: 's1', label: 'Drink a glass of water', minutes: 2 },
      { id: 's2', label: 'Stretch & quick movement', minutes: 8 },
      { id: 's3', label: 'Morning kickoff & Top 3', minutes: 5 },
      { id: 's4', label: 'Deep focus start', minutes: 10 },
    ],
  },
  {
    id: 'rt_night',
    name: 'Night Reset',
    steps: [
      { id: 's5', label: 'Clear desk & backpack', minutes: 5 },
      { id: 's6', label: 'Review tomorrow schedule', minutes: 5 },
      { id: 's7', label: 'Gratitude reflection', minutes: 5 },
    ],
  },
];
