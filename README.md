<div align="center">

<img src="public/assets/app-icon.png" alt="LIFE OS Logo" width="108" />

# LIFE OS

### Your Local-First Personal Operating System

A complete, privacy-focused **Windows desktop & Android mobile application** that brings together productivity, goals, habits, journaling, wellness, finance, academics, learning, projects, analytics, local Wi-Fi sync, and AI — running **offline-first** on your devices with **zero telemetry**.

**[Download Latest Windows & Android Apps →](https://rajdeep-mudiar.github.io/Desktop_Planner/)**

</div>

---

## Screenshots

<div align="center">
  <img src="images/app_ss/image.png" alt="LIFE OS Dashboard" width="96%" />
  <p><em>Personalized Dashboard — Live greeting, daily KPIs, Today / Tomorrow / All Open task tabs, and mini calendar.</em></p>
</div>

<div align="center">
  <img src="images/app_ss/image%20copy%203.png" alt="LIFE OS Goal Mountain" width="96%" />
  <p><em>Goal Mountain — Interactive progress visualization where your explorer climbs as milestones are completed.</em></p>
</div>

| Calendar | Task Manager |
| :---: | :---: |
| <img src="images/app_ss/image%20copy.png" alt="Calendar" /> | <img src="images/app_ss/image%20copy%202.png" alt="Task Manager" /> |
| **Habit Tracker** | **Mood Tracker** |
| <img src="images/app_ss/image%20copy%204.png" alt="Habit Tracker" /> | <img src="images/app_ss/image%20copy%205.png" alt="Mood Tracker" /> |
| **Private Journal** | **Year in Pixels (2027)** |
| <img src="images/app_ss/image%20copy%206.png" alt="Private Journal" /> | <img src="images/app_ss/image%20copy%207.png" alt="Year in Pixels" /> |
| **Health & Wellness** | **Personal Finance** |
| <img src="images/app_ss/image%20copy%208.png" alt="Health and Wellness" /> | <img src="images/app_ss/image%20copy%209.png" alt="Personal Finance" /> |

---

## Features

### Core Productivity
- **Dashboard** — Configurable widgets, live greeting & clock, KPI cards, **Today / Tomorrow / All Open** task tabs, mini calendar, and daily completion tracking.
- **Goals & Goal Mountain** — Annual, quarterly, monthly, and weekly goals across categories with milestones, notes, history, and an animated **Goal Mountain** tied to real progress.
- **Task Manager** — List & Kanban views, priorities, due dates, overdue quick-rescheduling with **Undo**, auto-saving creatable **Category** dropdown, tags, filters, linking to goals/projects, and upgraded **subtasks** (progress bar, collapsible toggle, multi-line paste, inline editing, drag-and-drop reorder, Promote to Task, time estimates with parent sync, Focus Mode launcher, and `+5 XP` completion prompt).
- **Calendar** — Month, Agenda, and Year views with clickable day drawers for full event & task CRUD, recurring series, and color-coded categories.
- **Habit Tracker** — Daily/weekly habits, streaks, best streak tracking, rest days (no punishment for breaks), weekly grid, and 28-day heatmaps.

### Personal Tracking
- **Mood Tracker** — Daily check-ins covering mood, productivity, energy, happiness, and stress, synced automatically to Year in Pixels.
- **Private Journal** — Markdown editor with Morning/Evening/Gratitude templates, **AES-256-GCM encryption**, and explicit per-entry local AI permission toggles.
- **Year in Pixels** — Full 365/366-day interactive grid across multiple years (`2026`, `2027`, `2028+`) with customizable metrics and click-to-edit daily records.
- **Health & Wellness** — Hydration tracker with editable targets, sleep logs, exercise/intensity/calorie tracking, exact tenth-kg weight logging, and **custom health trackers** (Steps, Meditation, Protein, Screen Breaks, or your own).
- **Personal Finance** — Exact **64-bit integer minor-unit arithmetic** (zero floating-point rounding errors), accounts, income/expenses, monthly budgets, savings goals, subscriptions, and CSV export.

### Knowledge & Growth
- **Notes & Knowledge** — Widened folder sidebar with note counts, **Pinned / Favorites** filters, hover rename/delete, **RAG indexing toggle & legend**, sort controls, Markdown toolbar (Bold, Italic, Heading, List, Code, `[[Wikilink]]`), **Edit / Split / Preview** modes, debounced autosave, word count, and collapsible **Backlinks & Linked Mentions**.
- **Learning & Skills** — Summary stat strip (total hours, weekly hours, active courses, study streak), hour-synced skill mastery bars (`+1h` quick-log & edit), courses (`%`, `-1` / `+1` lesson controls), and single-column session history formatted as `Xh Ym`.
- **Academics** — Semester filter, summary stats (overall attendance, total credits, upcoming deadlines), customizable target attendance % per subject with dynamic safe/warning colors, attendance **Undo**, and inline assignment/exam CRUD.
- **Projects** — Status & category filters, summary stats, Create/Edit modal with accent color picker & status dropdown, clickable status cycling pill, due date badges, exact task counts (`1 / 3 tasks · 33%`), and inline task editing & deletion.
- **Focus Mode** — Pomodoro, Deep Work, Short/Long Break, and **Custom (1–180m)** presets, **Round X of 4** cycle dots, auto-start breaks, offline Web Audio chime & desktop notifications, **Today's Focus** daily goal tracker, Task/Project/Learning Skill linking, and Enter-to-add timestamped distraction chips.

### Insights & Gamification
- **Analytics & Reports** — 3×3 KPI grid (including **Expenses**) with previous-period comparison deltas, persistent chart legends, clean empty states with quick navigation, **Tasks & Habits Trend**, **Focus Minutes**, **Mood & Sleep Trend**, **Learning Hours by Skill**, **Goals & Expenses Breakdown**, JSON/CSV exports, and clean `@media print` PDF styling.
- **Achievements & XP** — 30 real-activity badges across Productivity, Habits, Goals, Focus, Wellness, Knowledge, and Finance; level banner with rank title & XP progress %; `All / Unlocked / Locked` filter pills with counts; progress bars & unique muted category icons on locked badges; unlock dates; and a single-column **Recent XP Activity** feed.

### Cross-Device Local Wi-Fi Sync (Desktop ↔ Mobile)
- **Zero-Cloud Direct Sync** — Pair your Windows PC and Android phone once on the same Wi-Fi network using a local address and **6-digit pairing code** (**Settings → Sync**).
- **Full-App Sync** — Automatically syncs tasks, subtasks, calendar events, goals, milestones, habits, mood, journal, health & custom trackers, personal finance, notes, learning, academics, projects, focus sessions, and XP/achievements in both directions.
- **Smart Conflict & Deletion Handling** — Uses timestamp-based merging (newer edits win) and tracks deletions so removing an item on one device removes it on the other too.
- **Private & Encrypted in Transit** — Every sync payload is encrypted over your local Wi-Fi with your shared pairing key; private journal entries are re-encrypted locally on each device.
- **Automatic Background Sync** — Changes pushed from mobile update Desktop live; mobile quietly syncs on startup, a few seconds after local edits, and periodically whenever your PC is reachable (plus a one-tap **Sync Now** button).

### Desktop & Mobile Experience
- **Visual Identity** — Warm cream canvas, pastel lavender sidebar, tactile soft claymorphism cards, bundled `@fontsource` fonts, Lucide icons, and Boy / Girl / Initial profile avatar switcher.
- **Native Controls** — System tray & global shortcuts on Windows (`Ctrl+K` search, `Ctrl+Shift+N` quick add, `Ctrl+\` sidebar toggle, `Ctrl+J` AI Assistant), responsive drawer navigation & matching launcher icon on Android, and built-in one-click updates on both platforms.

---

## Local AI (`LIFE OS AI`)

- **Local-First by Default** — Connects strictly to localhost **Ollama** (`127.0.0.1:11434`). Cloud-tagged Ollama models (e.g. `gpt-oss:120b-cloud`) are automatically excluded, and **no automatic downloads** occur.
- **Specialized Modes** — Assistant, Daily Planner, Goal Coach, Journal Analyst (permission-gated), Finance Analyst (backed by real SQLite calculations), and Coding mode.
- **Local RAG & Memory** — Document chunking and vector search powered by `nomic-embed-text:latest` with per-folder RAG exclusion controls and source citations.
- **Controlled Tool Calling** — Supports batch task creation (`create_tasks`), goal updates, project creation, and schedule lookups with validation, audit history, and honest confirmation banners.
- **Optional Opt-In API Key Rotation** — Under **Settings → AI & RAG**, users may optionally add multiple encrypted API keys (**Gemini, OpenRouter, Groq, OpenAI, or custom OpenAI-compatible URLs**) with live **Fetch Models**, smart model sorting, and automatic failover rotation when a key hits rate limits.

### Default Local Model Registry

| Role | Default Model |
| :--- | :--- |
| Primary Assistant | `qwen3:latest` |
| Coding Assistant | `qwen2.5-coder:7b` |
| Vision Assistant | `minicpm-v:latest` |
| Lightweight Fallback | `llama3.2:1b` |
| Embeddings (RAG) | `nomic-embed-text:latest` |

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Desktop Shell** | Tauri 2, Rust, NSIS/MSI Updater, System Tray, Notifications |
| **Frontend** | React 18, TypeScript, Vite 6, Tailwind CSS, Zustand, React Router |
| **UI & Charts** | Lucide Icons, Framer Motion, Recharts, React Markdown (`remark-gfm`) |
| **Persistence & Sync** | SQLite 3 (`rusqlite` bundled), Migrations `001`–`007`, Local Wi-Fi Direct Sync, Exact Integer Finance |
| **Local AI & RAG** | Ollama (`127.0.0.1`), `nomic-embed-text`, Cosine Vector Search |
| **Testing** | Vitest, React Testing Library, Rust Unit Tests (`cargo test`) |

---

## Building from Source

### Prerequisites
- **Node.js 20+** and **npm**
- **Rust** (`x86_64-pc-windows-msvc`) + Visual Studio Build Tools & Windows SDK
- **Microsoft Edge WebView2 Runtime** (preinstalled on Windows 10/11)
- *(Optional)* **[Ollama](https://ollama.com)** running locally on `127.0.0.1:11434`

### Commands

```bash
# Install dependencies
npm install

# Run unit tests
npm test
cd src-tauri && cargo test --lib && cd ..

# Start desktop app in development mode
npm run tauri:dev

# Build production Windows executable & installer
npm run tauri:build
```

---

<div align="center">
  <sub>Built with care for calm, private, local-first productivity.</sub>
</div>
