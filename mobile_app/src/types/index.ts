export type PastelColor = 'lavender' | 'peach' | 'mint' | 'butter' | 'blush' | 'sky';

export const PASTEL_STYLES: Record<PastelColor, { tint: string; mid: string; accent: string; text: string; bar: string }> = {
  lavender: { tint: '#EFEAFD', mid: '#DDD3FB', accent: '#6B52D6', text: '#4832A8', bar: 'linear-gradient(90deg, #9B84F0, #6B52D6)' },
  peach: { tint: '#FCEBE3', mid: '#F9D5C4', accent: '#E07A57', text: '#8F3F24', bar: 'linear-gradient(90deg, #F2A58A, #E07A57)' },
  mint: { tint: '#E6F6EC', mid: '#C7ECD5', accent: '#3DA56D', text: '#1F6B43', bar: 'linear-gradient(90deg, #74C99A, #3DA56D)' },
  butter: { tint: '#FEF3D4', mid: '#FCE29F', accent: '#D89614', text: '#7A5205', bar: 'linear-gradient(90deg, #F8CA57, #D89614)' },
  blush: { tint: '#FCE8F0', mid: '#F7CEE0', accent: '#D85A8B', text: '#8D2E55', bar: 'linear-gradient(90deg, #ED8CB3, #D85A8B)' },
  sky: { tint: '#E8F2FE', mid: '#C9E0FC', accent: '#3B82D6', text: '#1E5394', bar: 'linear-gradient(90deg, #7CB1EE, #3B82D6)' },
};

export interface GoalMilestone {
  id: string;
  title: string;
  description: string;
  target_date?: string | null;
  completed: boolean;
  completed_at?: string | null;
  sort_order: number;
}

export interface Goal {
  id: string;
  title: string;
  description: string;
  category: string;
  horizon: string;
  planning_year: number;
  start_date?: string | null;
  target_date?: string | null;
  progress: number;
  priority: string;
  status: string;
  notes: string;
  color: PastelColor;
  created_at: string;
  updated_at: string;
  milestones: GoalMilestone[];
}

export interface TaskSubtask {
  id: string;
  title: string;
  completed: boolean;
  sort_order: number;
  estimated_minutes?: number | null;
}

export interface Task {
  id: string;
  title: string;
  description: string;
  status: 'todo' | 'in_progress' | 'done';
  priority: 'low' | 'medium' | 'high' | 'urgent';
  category: string;
  start_date?: string | null;
  due_date?: string | null;
  due_time?: string | null;
  estimated_minutes?: number | null;
  goal_id?: string | null;
  project_id?: string | null;
  roadmap_id?: string | null;
  event_id?: string | null;
  recurrence_rule?: string | null;
  notes: string;
  completed_at?: string | null;
  created_at: string;
  updated_at: string;
  subtasks: TaskSubtask[];
  tags: string[];
}

export interface CalendarEvent {
  id: string;
  title: string;
  description: string;
  calendar_type: string;
  color: PastelColor;
  start_at: string;
  end_at: string;
  all_day: boolean;
  location: string;
  reminder_minutes?: number | null;
  recurrence_frequency?: string | null;
}

export interface HabitLog {
  log_date: string;
  value: number;
  status: 'completed' | 'skipped' | 'rest' | 'missed';
  note: string;
}

export interface Habit {
  id: string;
  name: string;
  description: string;
  category: string;
  habit_type: 'binary' | 'measurable';
  target_value: number;
  unit: string;
  color: PastelColor;
  icon: string;
  reminder_time?: string | null;
  goal_id?: string | null;
  frequency: string;
  target_per_week: number;
  current_streak: number;
  best_streak: number;
  completion_rate_30d: number;
  logs: HabitLog[];
}

export interface JournalEntry {
  id: string;
  entry_date: string;
  entry_type: string;
  title: string;
  content: string;
  is_encrypted: boolean;
  mood: string;
  emotion_tags: string;
  highlights: string;
  lessons_learned: string;
  challenges: string;
  allow_ai: boolean;
  created_at: string;
  updated_at: string;
}

export interface MoodLog {
  id: string;
  log_date: string;
  mood_score: number;
  mood_label: string;
  productivity: number;
  energy: number;
  happiness: number;
  stress: number;
  note: string;
  tags: string;
}

export interface FinanceOverview {
  month_key: string;
  currency_symbol: string;
  total_balance_minor: number;
  monthly_income_minor: number;
  monthly_expense_minor: number;
  monthly_savings_minor: number;
  accounts: Array<{
    id: string;
    name: string;
    account_type: string;
    currency: string;
    initial_balance_minor: number;
    balance_minor: number;
    color: PastelColor;
  }>;
  transactions: Array<{
    id: string;
    account_id: string;
    tx_type: 'income' | 'expense' | 'transfer';
    category: string;
    amount_minor: number;
    tx_date: string;
    merchant: string;
    note: string;
    is_recurring: boolean;
    is_subscription: boolean;
    next_due_date?: string | null;
  }>;
  category_totals: Array<{ category: string; amount_minor: number }>;
  budgets: Array<{ id: string; category: string; month_key: string; limit_minor: number; spent_minor: number }>;
  savings_goals: Array<{ id: string; name: string; target_minor: number; current_minor: number; target_date?: string | null; color: PastelColor }>;
}

export interface NoteFolder {
  id: string;
  name: string;
  parent_id?: string | null;
  color: PastelColor;
  exclude_from_rag: boolean;
  note_count?: number;
}

export interface NoteItem {
  id: string;
  folder_id?: string | null;
  title: string;
  content: string;
  is_pinned: boolean;
  is_favorite: boolean;
  created_at: string;
  updated_at: string;
  backlinks: Array<{ id: string; title: string }>;
  tags: string[];
}

export interface ProjectItem {
  id: string;
  name: string;
  description: string;
  category: string;
  status: string;
  start_date?: string | null;
  end_date?: string | null;
  progress: number;
  goal_id?: string | null;
  color: PastelColor;
  notes: string;
  tasks: Array<{ id: string; title: string; status: string; priority: string; due_date?: string | null }>;
}

export interface OllamaModelInfo {
  name: string;
  size_bytes: number;
  modified_at: string;
  family: string;
  parameter_size: string;
  quantization: string;
  role: string;
  is_embedding: boolean;
  is_vision: boolean;
}

export interface OllamaStatus {
  available: boolean;
  url: string;
  models: OllamaModelInfo[];
  excluded_cloud_models: string[];
  error?: string | null;
}
