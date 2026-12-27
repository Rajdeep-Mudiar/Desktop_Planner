# LIFE OS — Database Schema (`DATABASE_SCHEMA.md`)

Engine: **SQLite 3** (via `rusqlite` bundled) with `PRAGMA foreign_keys = ON;`, `PRAGMA journal_mode = WAL;`, `PRAGMA synchronous = NORMAL;`, and versioned SQL migrations in `src-tauri/migrations/`.

All timestamps are ISO-8601 UTC strings (`YYYY-MM-DDTHH:MM:SSZ`). All user-entered dates are `YYYY-MM-DD`. All financial values are stored in **minor units** (`INTEGER`) — never floats.

## Table Groups

### 1. System & Layout
- `schema_migrations` (`version`, `applied_at`)
- `app_settings` (`key` PK, `value`, `updated_at`)
- `dashboard_layouts` (`id` PK, `name`, `layout_json`, `is_active`, `updated_at`)
- `notifications` (`id` PK, `title`, `body`, `category`, `is_read`, `link_route`, `due_at`, `created_at`)
- `backups` (`id` PK, `file_path`, `size_bytes`, `encrypted`, `checksum_sha256`, `notes`, `created_at`)
- `audit_logs` (`id` PK, `actor`, `action`, `entity_type`, `entity_id`, `details_json`, `created_at`)

### 2. Goals & Tasks
- `goals` (`id`, `title`, `description`, `category`, `horizon` [annual/quarterly/monthly/weekly/long_term], `planning_year`, `start_date`, `target_date`, `progress` [0..100], `priority`, `status`, `notes`, `color`, `is_deleted`, `created_at`, `updated_at`)
- `goal_milestones` (`id`, `goal_id` FK, `title`, `description`, `target_date`, `completed`, `completed_at`, `sort_order`)
- `tasks` (`id`, `title`, `description`, `status` [todo/in_progress/done], `priority` [low/medium/high/urgent], `category`, `start_date`, `due_date`, `due_time`, `estimated_minutes`, `goal_id` FK, `project_id` FK, `roadmap_id` FK, `event_id` FK, `recurrence_rule`, `notes`, `is_deleted`, `completed_at`, `created_at`, `updated_at`)
- `task_subtasks` (`id`, `task_id` FK, `title`, `completed`, `sort_order`)
- `task_tags` (`id`, `task_id` FK, `tag`)
- `tags` (`id`, `name` UNIQUE, `color`) — unified tag registry

### 3. Calendar
- `event_recurrences` (`id`, `frequency` [daily/weekly/monthly/yearly], `interval_val`, `days_of_week`, `end_date`, `count`)
- `calendar_events` (`id`, `title`, `description`, `calendar_type` [personal/academic/professional/custom], `color`, `start_at`, `end_at`, `all_day`, `location`, `reminder_minutes`, `recurrence_id` FK, `parent_event_id` FK, `exception_date`, `is_deleted`, `created_at`, `updated_at`)

### 4. Habits
- `habits` (`id`, `name`, `description`, `category`, `habit_type` [binary/measurable], `target_value`, `unit`, `color`, `icon`, `reminder_time`, `goal_id` FK, `archived`, `created_at`, `updated_at`)
- `habit_schedules` (`id`, `habit_id` FK, `frequency` [daily/weekly/custom], `days_mask`, `target_per_week`)
- `habit_logs` (`id`, `habit_id` FK, `log_date`, `value`, `status` [completed/skipped/rest/missed], `note`, `created_at`, UNIQUE(`habit_id`, `log_date`))

### 5. Journal, Mood & Year in Pixels
- `journal_entries` (`id`, `entry_date`, `entry_type` [daily/morning/evening/gratitude/reflection], `title`, `content_enc` [AES-256-GCM or plain if lock disabled], `is_encrypted`, `mood`, `emotion_tags`, `highlights`, `lessons_learned`, `challenges`, `allow_ai`, `created_at`, `updated_at`)
- `mood_logs` (`id`, `log_date` UNIQUE, `mood_score` [1..5], `mood_label`, `productivity` [1..5], `energy` [1..5], `happiness` [1..5], `stress` [1..5], `note`, `tags`, `created_at`, `updated_at`) — powers both Mood Tracker and **Year in Pixels**!

### 6. Health & Wellness
- `water_logs` (`id`, `log_date`, `amount_ml`, `created_at`)
- `sleep_logs` (`id`, `log_date` UNIQUE, `bedtime`, `wake_time`, `duration_minutes`, `quality` [1..5], `note`, `created_at`)
- `exercise_logs` (`id`, `log_date`, `workout_type`, `duration_minutes`, `intensity`, `calories_est`, `note`, `created_at`)
- `weight_logs` (`id`, `log_date`, `weight_kg_x10` [integer tenths], `note`, `created_at`)

### 7. Personal Finance (Exact Integer Minor Units)
- `financial_accounts` (`id`, `name`, `account_type` [cash/bank/savings/credit/other], `currency`, `initial_balance_minor` INTEGER, `color`, `is_archived`, `created_at`)
- `transactions` (`id`, `account_id` FK, `tx_type` [income/expense/transfer], `category`, `amount_minor` INTEGER, `tx_date`, `merchant`, `note`, `is_recurring`, `recurrence_rule`, `is_subscription`, `next_due_date`, `created_at`, `updated_at`)
- `budgets` (`id`, `category`, `month_key` [YYYY-MM], `limit_minor` INTEGER, UNIQUE(`category`, `month_key`))
- `savings_goals` (`id`, `name`, `target_minor` INTEGER, `current_minor` INTEGER, `target_date`, `color`, `created_at`, `updated_at`)

### 8. Notes & Attachments
- `note_folders` (`id`, `name`, `parent_id` FK, `color`, `sort_order`, `exclude_from_rag`, `created_at`)
- `notes` (`id`, `folder_id` FK, `title`, `content`, `is_pinned`, `is_favorite`, `is_deleted`, `created_at`, `updated_at`)
- `note_tags` (`id`, `note_id` FK, `tag`)
- `note_links` (`id`, `source_note_id` FK, `target_note_id` FK, `UNIQUE(source, target)`)
- `note_revisions` (`id`, `note_id` FK, `title`, `content`, `created_at`)
- `attachments` (`id`, `entity_type`, `entity_id`, `file_name`, `stored_path`, `mime_type`, `size_bytes`, `created_at`)

### 9. Learning, Academics, Projects & Focus
- `skills` (`id`, `name`, `category`, `current_level` [0..100], `target_hours`, `notes`, `color`, `created_at`, `updated_at`)
- `learning_roadmaps` (`id`, `skill_id` FK, `title`, `description`, `progress`, `created_at`, `updated_at`)
- `courses` (`id`, `roadmap_id` FK, `title`, `platform`, `total_lessons`, `completed_lessons`, `status`, `url_note`, `created_at`)
- `learning_sessions` (`id`, `skill_id` FK, `course_id` FK, `session_date`, `duration_minutes`, `topic`, `notes`, `created_at`)
- `academic_subjects` (`id`, `semester`, `code`, `name`, `credits`, `instructor`, `attendance_attended`, `attendance_total`, `color`, `notes`, `created_at`)
- `assignments` (`id`, `subject_id` FK, `title`, `assignment_type` [assignment/exam/quiz/lab/project], `due_date`, `status`, `score`, `max_score`, `notes`, `created_at`)
- `attendance_records` (`id`, `subject_id` FK, `record_date`, `status` [present/absent/excused], `note`, `created_at`)
- `projects` (`id`, `name`, `description`, `category`, `status` [planning/active/paused/completed], `start_date`, `end_date`, `progress`, `goal_id` FK, `color`, `notes`, `created_at`, `updated_at`)
- `project_tasks` (`id`, `project_id` FK, `title`, `status` [todo/in_progress/done], `priority`, `due_date`, `sort_order`, `created_at`)
- `focus_sessions` (`id`, `task_id` FK, `project_id` FK, `session_type` [pomodoro/deep_work/short_break/long_break], `planned_minutes`, `actual_minutes`, `status` [completed/interrupted], `distraction_notes`, `started_at`, `ended_at`)

### 10. Gamification
- `achievements` (`id`, `code` UNIQUE, `title`, `description`, `category`, `xp_reward`, `icon`, `color`, `target_value`)
- `user_rewards` (`id`, `achievement_id` FK, `unlocked_at`, `source_info`)
- `xp_events` (`id`, `source_type`, `source_id`, `xp`, `created_at`)

### 11. Local AI & Vector RAG
- `ai_conversations` (`id`, `title`, `model`, `system_role`, `created_at`, `updated_at`)
- `ai_messages` (`id`, `conversation_id` FK, `role` [user/assistant/tool/system], `content`, `model`, `sources_json`, `tool_calls_json`, `created_at`)
- `ai_memory` (`id`, `key`, `content`, `category`, `enabled`, `created_at`, `updated_at`)
- `ai_tool_history` (`id`, `conversation_id` FK, `tool_name`, `arguments_json`, `approved`, `result_summary`, `created_at`)
- `embedding_metadata` (`id`, `model_name`, `dimensions`, `last_indexed_at`, `chunk_count`, UNIQUE(`model_name`))
- `document_chunks` (`id`, `source_type`, `source_id`, `source_title`, `folder_path`, `chunk_index`, `content`, `embedding_model`, `dimensions`, `embedding_blob`, `content_hash`, `updated_at`)
