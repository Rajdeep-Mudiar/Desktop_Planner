# LIFE OS — Architecture (`ARCHITECTURE.md`)

## 1. High-Level Overview

LIFE OS is a **strictly local-first, offline-capable Windows desktop application** built with **Tauri 2 (Rust backend)** and **React 18 + TypeScript + Vite (frontend)**.

```text
┌──────────────────────────────────────────────────────────────────────┐
│                       Frontend (WebView2)                            │
│  React 18 · TypeScript · Tailwind CSS · Zustand · Framer Motion      │
│  Recharts · React Router · Lucide Icons · Local @fontsource Fonts    │
│                                                                      │
│  All mutations/queries go through typed IPC wrapper: src/services/   │
└───────────────────────────────┬──────────────────────────────────────┘
                                │ Tauri 2 IPC (invoke / events)
┌───────────────────────────────▼──────────────────────────────────────┐
│                         Rust Backend (src-tauri)                     │
│  commands/    Strongly typed Tauri commands with input validation    │
│  services/    Domain logic, streaks, XP, decimal-safe finance, RAG   │
│  database/    SQLite (rusqlite bundled) + versioned migrations       │
│  security/    AES-256-GCM encryption, Argon2id KDF, Windows DPAPI    │
│  ai/          Localhost-only Ollama client, model registry, tools    │
│  backup/      Encrypted .lifeosbak snapshots & safe restore          │
│  notifications/ Desktop reminders & background scheduler             │
└───────────────┬───────────────────────────────────────┬──────────────┘
                │                                       │
                ▼                                       ▼
┌───────────────────────────────┐     ┌────────────────────────────────┐
│   Configurable Data Directory │     │   Ollama (127.0.0.1:11434)     │
│   Default: D:\LIFE_OS_DATA\   │     │   Local models ONLY            │
│   - database/lifeos.db        │     │   (Cloud models filtered out)  │
│   - attachments/{images,...}  │     │   Chat, Code, Vision, Embed    │
│   - ai/{conversations,mem,emb}│     └────────────────────────────────┘
│   - notes/, exports/, backups/│
│   - settings/, logs/          │
└───────────────────────────────┘
```

## 2. Strict Local-First Guarantees

- **Zero cloud dependencies**: No Firebase, Supabase, MongoDB, OpenAI, Claude, Gemini, Sentry, analytics, or external CDNs.
- **No external fonts/assets**: Fonts (`Nunito`, `Plus Jakarta Sans`, `JetBrains Mono`) and 3D clay illustrations (`public/assets/*.png`) are bundled locally.
- **Loopback-only AI**: Rust `reqwest` client explicitly validates that the configured Ollama base URL resolves to loopback (`127.0.0.1`, `localhost`, or `::1`). Any non-loopback host is rejected at both config-save and request time.
- **Cloud model exclusion**: Installed Ollama models whose names end with `-cloud` or contain remote proxy metadata are automatically filtered out of the active local model registry.
- **Independent core**: If Ollama is stopped, unreachable, or missing, every non-AI module continues working seamlessly with clear, graceful status UI.

## 3. Data Directory Resolution

A tiny bootstrap pointer file (`data_root.json` in `%APPDATA%\LIFE_OS\`) stores the user-selected data directory path.
- Default (when `D:\` is writable): `D:\LIFE_OS_DATA\`
- Fallback (if `D:\` unavailable): `%LOCALAPPDATA%\LIFE_OS_DATA\`
- Users can relocate the data directory cleanly from **Settings → Data** (safe copy + verify + repoint).

Directory layout:
```text
LIFE_OS_DATA/
├── database/
│   └── lifeos.db
├── attachments/
│   ├── images/
│   ├── documents/
│   ├── journal/
│   └── notes/
├── ai/
│   ├── conversations/
│   ├── memory/
│   └── embeddings/
├── notes/
├── exports/
├── backups/
├── settings/
│   ├── key.dpapi
│   └── config.json
└── logs/
    └── lifeos.log
```

## 4. Module Architecture

All 19 primary workspace screens are lazy-loaded via `React.lazy` inside a unified `AppShell`:
- **Overview**: Dashboard (configurable widgets), Calendar (Year/Month/Week/Day/Agenda), Tasks (List/Kanban/Today/Upcoming/Overdue/Completed), Goals (with interactive **Goal Mountain**).
- **Personal Tracking**: Habits (binary + measurable, streaks, heatmap), Mood, Journal (Markdown, templates, autosave, AI permission flag), Year in Pixels (365/366-day interactive grid, multi-year), Health (Water, Sleep, Exercise, Weight, Mental Wellness), Finance (exact integer cents/paise math, budgets, savings goals, subscriptions, CSV import/export).
- **Growth**: Learning (Skills, Roadmaps, Courses, Study Logs), Academics (Semesters, Subjects, Assignments, Exams, Attendance), Projects (List/Kanban/Timeline), Notes (Nested folders, Markdown, `[[wikilinks]]`, backlinks, syntax highlighting), Focus Mode (Pomodoro, distraction log, fullscreen mode).
- **Insights**: Analytics & Reports (real DB aggregations + CSV/JSON/PDF export), Achievements (real activity-derived XP/levels/badges, optional toggle), AI Assistant (streaming chat, model registry, daily planner, goal coach, journal analyst, finance analyst, local RAG, controlled tool calling with approval queue & audit log, optional Voice Assistant setup/bridge).
- **System**: Settings (General, Appearance, Data, AI, Privacy, Notifications), Data Manager, Backup Manager.

## 5. Local AI & RAG Pipeline

1. **Model Registry**: Queries `http://127.0.0.1:11434/api/tags` and `/api/show` on demand; assigns default roles:
   - Primary Assistant: `qwen3:latest`
   - Coding Assistant: `qwen2.5-coder:7b`
   - Vision Assistant: `minicpm-v:latest`
   - Lightweight Fallback: `llama3.2:1b`
   - Embeddings: `nomic-embed-text:latest` (secondary: `mxbai-embed-large:latest`)
2. **RAG Indexing**:
   - Chunks permitted sources (notes, learning docs, project docs, and journal entries **only** if `ai_access_journal` is enabled) respecting excluded folders.
   - Calls local Ollama `/api/embeddings` using the active embedding model.
   - Stores vectors as little-endian `f32` BLOBs alongside `embedding_model` and `dimensions` in `document_chunks` + `embedding_metadata`.
   - Computes exact cosine similarity in Rust strictly within matching `(model, dimensions)` partitions so mixed embedding spaces never collide.
3. **Controlled Tool Calling**:
   - Read-only tools (`get_tasks`, `get_goals`, `get_habits`, `get_financial_summary`, `search_notes`, `get_calendar_events`, `search_knowledge`) execute via validated Rust service functions.
   - Mutating tools (`create_task`, `update_task`, `update_goal_progress`, `create_journal_entry`, `create_project`) **require explicit user confirmation** in the UI before executing, and every execution writes to `ai_tool_history` and `audit_logs`.
   - The LLM never generates or runs raw SQL.

## 6. Financial Math Precision

All monetary amounts are stored in SQLite as **64-bit signed integer minor units** (`amount_minor INTEGER`, e.g., cents/paise = `amount * 100`) paired with a currency code (default `INR` or user-configured in Settings). All additions, subtractions, budget percentages, and aggregations happen with exact integer arithmetic in Rust. Floating-point arithmetic is strictly forbidden for money storage and totals.
